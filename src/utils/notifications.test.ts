import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractOrderReference,
  formatRelativeTime,
  getNotificationCategoryLabel,
  partitionNotifications,
} from './notifications';
import { AppNotification } from '../types';

const makeNotif = (overrides: Partial<AppNotification>): AppNotification => ({
  id: 'n1',
  recipientUid: 'u1',
  recipientRole: 'super_admin',
  title: 'New Order OM-2041',
  body: 'Fresh Mart placed an order for ₹2,400',
  category: 'order',
  read: false,
  createdAt: '2026-12-12T10:00:00.000Z',
  ...overrides,
});

test('formatRelativeTime renders clean human-readable relative strings', () => {
  const now = Date.parse('2026-12-12T12:00:00.000Z');
  assert.equal(formatRelativeTime('2026-12-12T11:59:30.000Z', now), 'Just now');
  assert.equal(formatRelativeTime('2026-12-12T11:59:00.000Z', now), '1 min ago');
  assert.equal(formatRelativeTime('2026-12-12T11:24:00.000Z', now), '36 mins ago');
  assert.equal(formatRelativeTime('2026-12-12T11:00:00.000Z', now), '1 hour ago');
  assert.equal(formatRelativeTime('2026-12-12T10:00:00.000Z', now), '2 hours ago');
  assert.equal(formatRelativeTime('2026-12-11T12:00:00.000Z', now), '1 day ago');
  assert.equal(formatRelativeTime('2026-12-09T12:00:00.000Z', now), '3 days ago');
  assert.equal(formatRelativeTime('not-a-date', now), 'Just now');
});

test('getNotificationCategoryLabel maps categories to clean display labels', () => {
  assert.equal(getNotificationCategoryLabel('order'), 'Orders');
  assert.equal(getNotificationCategoryLabel('chat'), 'Messages');
  assert.equal(getNotificationCategoryLabel('payment'), 'Payments');
  assert.equal(getNotificationCategoryLabel('shop'), 'Shop Account');
  assert.equal(getNotificationCategoryLabel('inventory'), 'Inventory');
  assert.equal(getNotificationCategoryLabel('delivery'), 'Delivery');
  assert.equal(getNotificationCategoryLabel('system'), 'System');
});

test('partitionNotifications separates Inbox, General, and Archived cleanly', () => {
  const items: AppNotification[] = [
    makeNotif({ id: 'n1', category: 'order', read: false }),
    makeNotif({ id: 'n2', category: 'chat', read: true }),
    makeNotif({ id: 'n3', category: 'inventory', read: true }),
    makeNotif({ id: 'n4', category: 'payment', read: false }),
    makeNotif({ id: 'n5', category: 'order', read: false, archived: true }),
  ];

  const result = partitionNotifications(items);

  assert.deepEqual(
    result.archived.map((n) => n.id),
    ['n5'],
  );
  assert.deepEqual(
    result.general.map((n) => n.id),
    ['n1', 'n2', 'n3', 'n4'],
  );
  // Inbox includes unread items + direct order/chat/shop items (excluding archived)
  assert.deepEqual(
    result.inbox.map((n) => n.id),
    ['n1', 'n2', 'n4'],
  );
  // Archived unread items do not inflate live unread counts
  assert.equal(result.unreadCount, 2);
  assert.equal(result.inboxUnreadCount, 2);
});

test('extractOrderReference extracts order codes from notification text', () => {
  assert.equal(
    extractOrderReference(makeNotif({ title: 'Order OM-2041 Approved', body: '' })),
    '#OM-2041',
  );
  assert.equal(
    extractOrderReference(makeNotif({ title: 'New Message', body: 'Regarding #OM-8812' })),
    '#OM-8812',
  );
  assert.equal(
    extractOrderReference(makeNotif({ title: 'Low Stock Alert', body: 'Masala Pack is low' })),
    null,
  );
});
