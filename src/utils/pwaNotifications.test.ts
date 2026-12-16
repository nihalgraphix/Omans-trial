import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectNewlyArrivedNotifications,
  computeUnreadBadgeCount,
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
