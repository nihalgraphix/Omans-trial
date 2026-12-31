import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectNewlyArrivedMessageAlerts,
  collectNewlyArrivedNotifications,
  computeUnreadBadgeCount,
  DEFAULT_NOTIFICATION_SETTINGS,
  evaluateNotificationDelivery,
  formatBadgedDocumentTitle,
  resolveNotificationSettings,
  shouldSurfaceNotificationToUser,
  shouldTriggerOsAlertForToast,
} from './pwaNotifications';
import type { AppNotification } from '../types';

const makeNotif = (overrides: Partial<AppNotification> = {}): AppNotification => ({
  id: 'n1',
  recipientUid: 'u1',
  recipientRole: 'shop',
  title: 'Order Approved',
  body: 'Your order is confirmed.',
  category: 'order',
  read: false,
  createdAt: '2026-12-16T08:00:00.000Z',
  ...overrides,
});

test('computeUnreadBadgeCount sums unread notifications, messages, and active alerts safely', () => {
  assert.equal(computeUnreadBadgeCount({ unreadNotifications: 3, unreadMessages: 2 }), 5);
  assert.equal(computeUnreadBadgeCount({ unreadNotifications: 3, unreadMessages: 2, activeAlerts: 4 }), 9);
  assert.equal(computeUnreadBadgeCount({ unreadNotifications: -4, unreadMessages: 1.8, activeAlerts: -2 }), 1);
  assert.equal(computeUnreadBadgeCount({ unreadNotifications: 0, unreadMessages: 0, activeAlerts: 0 }), 0);
});

test('formatBadgedDocumentTitle prefixes unread count without stacking and caps at 99+', () => {
  assert.equal(formatBadgedDocumentTitle("Oman's — Foods", 0), "Oman's — Foods");
  assert.equal(formatBadgedDocumentTitle("Oman's — Foods", 4), "(4) Oman's — Foods");
  assert.equal(formatBadgedDocumentTitle("(4) Oman's — Foods", 12), "(12) Oman's — Foods");
  assert.equal(formatBadgedDocumentTitle("Oman's — Foods", 145), "(99+) Oman's — Foods");
  assert.equal(formatBadgedDocumentTitle("(99+) Oman's — Foods", 0), "Oman's — Foods");
});

test('collectNewlyArrivedNotifications skips initial hydration snapshot and captures subsequent arrivals', () => {
  const initial = [makeNotif({ id: 'n1' }), makeNotif({ id: 'n2' })];
  const step1 = collectNewlyArrivedNotifications(new Set(), initial, false);
  assert.equal(step1.newUnread.length, 0);
  assert.deepEqual(Array.from(step1.nextKnownIds), ['n1', 'n2']);

  const updated = [
    ...initial,
    makeNotif({ id: 'n3', read: false }),
    makeNotif({ id: 'n4', read: true }),
    makeNotif({ id: 'n5', read: false, archived: true }),
  ];
  const step2 = collectNewlyArrivedNotifications(step1.nextKnownIds, updated, true);
  assert.deepEqual(
    step2.newUnread.map((n) => n.id),
    ['n3']
  );

  const nowMs = Date.parse('2026-12-16T09:00:00.000Z');
  const mixed = [
    makeNotif({ id: 'stale', createdAt: '2026-12-15T08:00:00.000Z' }),
    makeNotif({ id: 'fresh', createdAt: '2026-12-16T08:58:00.000Z' }),
  ];
  const step3 = collectNewlyArrivedNotifications(new Set(), mixed, true, {
    maxAgeMs: 10 * 60 * 1000,
    nowMs,
  });
  assert.deepEqual(
    step3.newUnread.map((n) => n.id),
    ['fresh']
  );
  assert.deepEqual(Array.from(step3.nextKnownIds), ['stale', 'fresh']);
});

test('collectNewlyArrivedMessageAlerts detects unread increases after baseline and skips muted admin threads', () => {
  const convs = [
    { shopId: 's1', shopName: 'Alpha Mart', unreadByAdmin: 1, unreadByShop: 0, lastMessage: 'Hi!' },
    { shopId: 's2', shopName: 'Muted Mart', unreadByAdmin: 2, unreadByShop: 0, lastMessage: 'Ping', mutedByAdmin: true },
  ];
  const baseline = collectNewlyArrivedMessageAlerts({}, convs, true, false);
  assert.equal(baseline.alerts.length, 0);

  const next = collectNewlyArrivedMessageAlerts(
    baseline.nextCounts,
    [
      { ...convs[0], unreadByAdmin: 2, lastMessage: 'Order ready?' },
      { ...convs[1], unreadByAdmin: 3, lastMessage: 'Still muted' },
    ],
    true,
    true
  );
  assert.deepEqual(next.alerts, [
    { shopId: 's1', shopName: 'Alpha Mart', unreadCount: 2, preview: 'Order ready?' },
  ]);
});

test('shouldTriggerOsAlertForToast gates OS alerts cleanly to prevent duplicate notifications', () => {
  assert.equal(
    shouldTriggerOsAlertForToast({ type: 'warning', hasNotificationId: true, isDocumentHidden: true }),
    false
  );
  assert.equal(
    shouldTriggerOsAlertForToast({ type: 'warning', isDocumentHidden: true }),
    true
  );
  assert.equal(
    shouldTriggerOsAlertForToast({ type: 'info', isDocumentHidden: true }),
    false
  );
  assert.equal(
    shouldTriggerOsAlertForToast({ type: 'success', explicitOsAlert: true, isDocumentHidden: false }),
    true
  );
  assert.equal(
    shouldTriggerOsAlertForToast({ type: 'error', explicitOsAlert: false, isDocumentHidden: true }),
    false
  );
});

test('shouldSurfaceNotificationToUser respects shop alert preferences while keeping super_admin enabled', () => {
  assert.equal(
    shouldSurfaceNotificationToUser(makeNotif({ category: 'order' }), {
      role: 'shop',
      notifyOrders: false,
      notifyPayments: true,
      notifyChat: true,
    }),
    false
  );
  assert.equal(
    shouldSurfaceNotificationToUser(makeNotif({ category: 'payment' }), {
      role: 'shop',
      notifyOrders: false,
      notifyPayments: true,
      notifyChat: true,
    }),
    true
  );
  assert.equal(
    shouldSurfaceNotificationToUser(makeNotif({ category: 'inventory' }), {
      role: 'super_admin',
      notifyOrders: false,
      notifyPayments: false,
      notifyChat: false,
    }),
    true
  );
});

test('resolveNotificationSettings defaults unset flags to enabled', () => {
  assert.deepEqual(resolveNotificationSettings(undefined), DEFAULT_NOTIFICATION_SETTINGS);
  assert.deepEqual(resolveNotificationSettings({ orders: false, osPushEnabled: false }), {
    ...DEFAULT_NOTIFICATION_SETTINGS,
    orders: false,
    osPushEnabled: false,
  });
});

test('evaluateNotificationDelivery applies category and channel toggles', () => {
  assert.deepEqual(
    evaluateNotificationDelivery(makeNotif({ category: 'order' }), {
      orders: false,
      inAppToasts: true,
      osPushEnabled: true,
    }),
    { showToast: false, showOsPush: false }
  );
  assert.deepEqual(
    evaluateNotificationDelivery(makeNotif({ category: 'delivery' }), {
      orders: false,
    }),
    { showToast: false, showOsPush: false }
  );
  assert.deepEqual(
    evaluateNotificationDelivery(makeNotif({ category: 'payment' }), {
      payments: true,
      inAppToasts: true,
      osPushEnabled: false,
    }),
    { showToast: true, showOsPush: false }
  );
  assert.deepEqual(
    evaluateNotificationDelivery(makeNotif({ category: 'inventory' }), {
      inventory: false,
    }),
    { showToast: false, showOsPush: false }
  );
  assert.deepEqual(
    evaluateNotificationDelivery(makeNotif({ category: 'shop' }), {
      system: false,
    }),
    { showToast: false, showOsPush: false }
  );
});
