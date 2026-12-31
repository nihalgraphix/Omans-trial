import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChatMessage } from '../types';
import {
  buildMultiMessageCopyText,
  collectDownloadableMedia,
  computeAnimatedWaveHeights,
  computeBroadcastShopChunkSize,
  computeOutgoingChatPayloads,
  getChatDownloadFilename,
  getChatMessageKind,
  getDeletableSelectedMessages,
  isChatMessageDownloadable,
  summarizeSelectedMessageKinds,
  toggleMessageSelection,
} from './chatActions';

function makeMsg(overrides: Partial<ChatMessage>): ChatMessage {
  return {
    id: overrides.id ?? 'msg-1',
    senderUid: overrides.senderUid ?? 'u-1',
    senderRole: overrides.senderRole ?? 'shop',
    senderName: overrides.senderName ?? 'Alpha Mart',
    text: overrides.text ?? 'Hello',
    read: false,
    createdAt: overrides.createdAt ?? '2026-01-01T10:00:00.000Z',
    ...overrides,
  };
}

test('computeOutgoingChatPayloads handles text-only messages', () => {
  const res = computeOutgoingChatPayloads({ text: '  Restock alert  ' });
  assert.equal(res.payloads.length, 1);
  assert.equal(res.payloads[0].text, 'Restock alert');
  assert.equal(res.lastMessagePreview, 'Restock alert');
});

test('computeOutgoingChatPayloads handles multiple images with optional caption', () => {
  const res = computeOutgoingChatPayloads({
    text: 'New arrivals today',
    attachments: [
      { name: 'spices.jpg', type: 'image', url: 'data:image/jpeg;base64,AAA' },
      { name: 'oil.jpg', type: 'image', url: 'data:image/jpeg;base64,BBB' },
      { name: 'rice.jpg', type: 'image', url: 'data:image/jpeg;base64,CCC' },
    ],
  });
  assert.equal(res.payloads.length, 3);
  assert.equal(res.payloads[0].text, 'New arrivals today');
  assert.equal(res.payloads[0].attachmentName, 'spices.jpg');
  assert.equal(res.payloads[1].text, 'Photo 2 of 3: oil.jpg');
  assert.equal(res.payloads[2].text, 'Photo 3 of 3: rice.jpg');
  assert.equal(res.lastMessagePreview, 'New arrivals today (3 photos)');
});

test('computeOutgoingChatPayloads handles multiple images without text', () => {
  const res = computeOutgoingChatPayloads({
    text: '',
    attachments: [
      { name: 'a.jpg', type: 'image', url: 'data:image/jpeg;base64,1' },
      { name: 'b.jpg', type: 'image', url: 'data:image/jpeg;base64,2' },
    ],
  });
  assert.equal(res.payloads.length, 2);
  assert.equal(res.payloads[0].text, 'Photo 1 of 2: a.jpg');
  assert.equal(res.lastMessagePreview, '📷 2 photos');
});

test('computeBroadcastShopChunkSize stays safely below Firestore 500-op batch limit', () => {
  assert.equal(computeBroadcastShopChunkSize(3), 133);
  assert.equal(computeBroadcastShopChunkSize(12), 33);
  assert.equal(computeBroadcastShopChunkSize(1000), 1);
});

test('getChatMessageKind distinguishes voice, image, document, and text', () => {
  assert.equal(getChatMessageKind(makeMsg({ text: 'Hi' })), 'text');
  assert.equal(
    getChatMessageKind(makeMsg({ attachmentType: 'image', attachmentName: 'pic.jpg' })),
    'image'
  );
  assert.equal(
    getChatMessageKind(
      makeMsg({ attachmentType: 'audio', attachmentName: 'voice-note-0-05.webm', text: 'Voice message (0:05)' })
    ),
    'voice'
  );
  assert.equal(
    getChatMessageKind(makeMsg({ attachmentType: 'pdf', attachmentName: 'inv.pdf' })),
    'document'
  );
});

test('selection, copy, download, and delete-permission helpers work across text/voice/image', () => {
  const m1 = makeMsg({ id: 'm1', senderUid: 'shop-1', senderName: 'Shop A', text: 'Order ready?' });
  const m2 = makeMsg({
    id: 'm2',
    senderUid: 'admin-1',
    senderRole: 'super_admin',
    senderName: 'Admin',
    text: 'Voice message (0:06)',
    attachmentType: 'audio',
    attachmentName: 'voice-note-0-06.webm',
    attachmentUrl: 'data:audio/webm;base64,AUD',
    createdAt: '2026-01-01T10:01:00.000Z',
  });
  const m3 = makeMsg({
    id: 'm3',
    senderUid: 'shop-1',
    senderName: 'Shop A',
    text: 'Photo: shelf.jpg',
    attachmentType: 'image',
    attachmentName: 'shelf.jpg',
    attachmentUrl: 'data:image/jpeg;base64,IMG',
    createdAt: '2026-01-01T10:02:00.000Z',
  });

  let selected = new Set<string>();
  selected = toggleMessageSelection(selected, 'm1');
  selected = toggleMessageSelection(selected, 'm2');
  selected = toggleMessageSelection(selected, 'm3');
  assert.equal(selected.size, 3);
  selected = toggleMessageSelection(selected, 'm2');
  assert.equal(selected.has('m2'), false);
  selected = toggleMessageSelection(selected, 'm2');

  const picked = [m1, m2, m3];
  const summary = summarizeSelectedMessageKinds(picked);
  assert.deepEqual(summary, { total: 3, text: 1, image: 1, voice: 1, other: 0 });

  const copyText = buildMultiMessageCopyText(picked);
  assert.equal(
    copyText,
    'Shop A: Order ready?\nAdmin: [Voice] Voice message (0:06)\nShop A: [Photo] Photo: shelf.jpg'
  );

  assert.equal(isChatMessageDownloadable(m1), false);
  assert.equal(isChatMessageDownloadable(m2), true);
  assert.equal(getChatDownloadFilename(m3), 'shelf.jpg');
  assert.equal(collectDownloadableMedia(picked).length, 2);

  assert.equal(getDeletableSelectedMessages(picked, { isSuperAdmin: true, currentUid: 'admin-1' }).length, 3);
  assert.equal(getDeletableSelectedMessages(picked, { isSuperAdmin: false, currentUid: 'shop-1' }).length, 2);
});

test('computeAnimatedWaveHeights produces bounded smooth waveform bars', () => {
  const bars = computeAnimatedWaveHeights(24, 1.2, 0.7);
  assert.equal(bars.length, 24);
  for (const h of bars) {
    assert.ok(h >= 0.16 && h <= 1, `Expected bounded height, got ${h}`);
  }
});
