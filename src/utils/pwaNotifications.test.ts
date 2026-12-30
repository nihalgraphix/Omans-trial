import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectNewlyArrivedNotifications,
  computeUnreadBadgeCount,
  DEFAULT_NOTIFICATION_SETTINGS,
  evaluateNotificationDelivery,
  resolveNotificationSettings,
  shouldSurfaceNotificationToUser,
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

test('computeUnreadBadgeCount sums unread notifications and unread messages safely', () => {
  assert.equal(computeUnreadBadgeCount({ unreadNotifications: 3, unreadMessages: 2 }), 5);
  assert.equal(computeUnreadBadgeCount({ unreadNotifications: -4, unreadMessages: 1.8 }), 1);
  assert.equal(computeUnreadBadgeCount({ unreadNotifications: 0, unreadMessages: 0 }), 0);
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
