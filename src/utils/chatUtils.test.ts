import test from 'node:test';
import assert from 'node:assert/strict';
import type { ChatMessage } from '../types';
import {
  filterChatMessages,
  formatChatDateLabel,
  groupMessagesByDate,
  toggleReactionMap,
} from './chatUtils';

const SAMPLE_MSGS: ChatMessage[] = [
  {
    id: 'm1',
    senderUid: 'u1',
    senderRole: 'shop',
    senderName: 'Alpha Mart',
    text: 'Please confirm order dispatch',
    orderNumber: 'OM-1001',
    pinned: true,
    read: true,
    createdAt: '2026-12-11T09:00:00.000Z',
  },
  {
    id: 'm2',
    senderUid: 'admin',
    senderRole: 'super_admin',
    senderName: 'Admin',
    text: 'Receipt photo attached',
    attachmentName: 'receipt.jpg',
    attachmentType: 'image',
    attachmentUrl: 'data:image/jpeg;base64,abc',
    read: true,
    createdAt: '2026-12-12T10:15:00.000Z',
  },
  {
    id: 'm3',
    senderUid: 'u1',
    senderRole: 'shop',
    senderName: 'Alpha Mart',
    text: 'Thanks!',
    read: false,
    createdAt: '2026-12-12T11:30:00.000Z',
  },
];

test('Chat utilities', async (t) => {
  await t.test('toggles emoji reactions per user cleanly and prunes empty keys', () => {
    const added = toggleReactionMap(undefined, '👍', 'u1');
    assert.deepEqual(added, { '👍': ['u1'] });

    const second = toggleReactionMap(added, '👍', 'admin');
    assert.deepEqual(second, { '👍': ['u1', 'admin'] });

    const removedOne = toggleReactionMap(second, '👍', 'u1');
    assert.deepEqual(removedOne, { '👍': ['admin'] });

    const removedAll = toggleReactionMap(removedOne, '👍', 'admin');
    assert.deepEqual(removedAll, {});
  });

  await t.test('groups messages by calendar day with Today and Yesterday labels', () => {
    const refNow = new Date('2026-12-12T15:00:00.000Z');
    assert.equal(formatChatDateLabel('2026-12-12T08:00:00.000Z', refNow), 'Today');
    assert.equal(formatChatDateLabel('2026-12-11T08:00:00.000Z', refNow), 'Yesterday');

    const groups = groupMessagesByDate(SAMPLE_MSGS, refNow);
    assert.equal(groups.length, 2);
    assert.equal(groups[0].label, 'Yesterday');
    assert.equal(groups[0].messages.length, 1);
    assert.equal(groups[1].label, 'Today');
    assert.equal(groups[1].messages.length, 2);
  });

  await t.test('filters messages by pinned, orders, media, and search query', () => {
    assert.equal(filterChatMessages(SAMPLE_MSGS, { filter: 'pinned' }).length, 1);
    assert.equal(filterChatMessages(SAMPLE_MSGS, { filter: 'orders' }).length, 1);
    assert.equal(filterChatMessages(SAMPLE_MSGS, { filter: 'media' }).length, 1);
    assert.equal(filterChatMessages(SAMPLE_MSGS, { query: 'OM-1001' }).length, 1);
    assert.equal(filterChatMessages(SAMPLE_MSGS, { query: 'receipt' }).length, 1);
  });
});
