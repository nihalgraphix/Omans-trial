import test from 'node:test';
import assert from 'node:assert/strict';
import type { ChatMessage, Conversation, Order, PaymentRecord, UserProfile } from '../types';
import {
  buildShopActivityFeed,
  buildVoiceNoteFilename,
  buildVoiceNoteLabel,
  computeAdminThreadFilterCounts,
  filterAndSortAdminConversations,
  filterChatMessages,
  formatBytesSize,
  formatChatBubbleTimestamp,
  formatChatDateLabel,
  formatCompactChatTime,
  formatDurationSeconds,
  formatRelativeContactTime,
  generateWaveformBars,
  getAudioFileExtensionFromMime,
  getEmojiReactionEntries,
  getEventRsvpStats,
  getPollStats,
  groupMessagesByDate,
  isVoiceNoteAttachment,
  parseChatAttachmentPayload,
  parseMessageTextSegments,
  parseVoiceNoteDurationSec,
  pickSupportedAudioMimeType,
  serializeChatAttachmentPayload,
  togglePollVoteMap,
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

const SAMPLE_SHOPS: UserProfile[] = [
  {
    uid: 's1',
    email: 'al-noor@example.com',
    fullName: 'Farhan Khan',
    shopName: 'Al-Noor Hypermarket',
    ownerName: 'Farhan Khan',
    phone: '+91 98765 00001',
    role: 'vip_shop',
    businessTitle: 'VIP Wholesale Shop',
    accountStatus: 'active',
    profileComplete: true,
    creditLimit: 50000,
    createdAt: '2026-12-03T10:00:00.000Z',
    updatedAt: '2026-12-12T10:00:00.000Z',
  },
  {
    uid: 's2',
    email: 'spicebazaar@example.com',
    fullName: 'Meera Nair',
    shopName: 'Spice Bazaar Traders',
    ownerName: 'Meera Nair',
    phone: '+91 98765 00002',
    role: 'shop',
    businessTitle: 'Registered Shop',
    accountStatus: 'active',
    profileComplete: true,
    creditLimit: 25000,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-12T10:00:00.000Z',
  },
  {
    uid: 's3',
    email: 'blocked@example.com',
    fullName: 'Ramesh Rao',
    shopName: 'Metro Grocers',
    ownerName: 'Ramesh Rao',
    phone: '+91 98765 00003',
    role: 'shop',
    businessTitle: 'Registered Shop',
    accountStatus: 'suspended',
    profileComplete: true,
    creditLimit: 0,
    createdAt: '2026-11-20T10:00:00.000Z',
    updatedAt: '2026-12-10T10:00:00.000Z',
  },
];

const SAMPLE_CONVS: Conversation[] = [
  {
    id: 's1',
    shopId: 's1',
    shopName: 'Al-Noor Hypermarket',
    lastMessage: 'We need 40 cartons of cardamom',
    unreadByAdmin: 3,
    unreadByShop: 0,
    status: 'open',
    bookmarked: true,
    updatedAt: '2026-12-12T11:52:00.000Z',
  },
  {
    id: 's2',
    shopId: 's2',
    shopName: 'Spice Bazaar Traders',
    lastMessage: 'Invoice settled, thank you!',
    unreadByAdmin: 0,
    unreadByShop: 0,
    status: 'closed',
    bookmarked: false,
    updatedAt: '2026-12-11T16:20:00.000Z',
  },
  {
    id: 's3',
    shopId: 's3',
    shopName: 'Metro Grocers',
    lastMessage: 'Please call back',
    unreadByAdmin: 0,
    unreadByShop: 0,
    status: 'open',
    blocked: true,
    updatedAt: '2026-12-10T09:10:00.000Z',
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

  await t.test('formats relative contact times and compact sidebar timestamps', () => {
    const refNow = new Date('2026-12-12T12:00:00.000Z');
    assert.equal(formatRelativeContactTime('2026-12-12T11:59:30.000Z', refNow), 'Just now');
    assert.equal(formatRelativeContactTime('2026-12-12T11:45:00.000Z', refNow), '15 min ago');
    assert.equal(formatRelativeContactTime('2026-12-12T11:00:00.000Z', refNow), '1 hr ago');
    assert.equal(formatRelativeContactTime('2026-12-03T12:00:00.000Z', refNow), '9 Days ago');
    assert.equal(formatCompactChatTime('2026-12-11T10:00:00.000Z', refNow), 'Yesterday');
    assert.match(formatChatBubbleTimestamp('2026-12-12T10:15:00.000Z', refNow), /^today, \d{2}:\d{2}$/);
    assert.match(formatChatBubbleTimestamp('2026-12-11T10:15:00.000Z', refNow), /^yesterday, \d{2}:\d{2}$/);
    assert.equal(formatChatBubbleTimestamp('invalid-date', refNow), '');
  });

  await t.test('tokenizes URLs and emails inside message bodies cleanly', () => {
    const segs = parseMessageTextSegments(
      'Check https://omans.example/catalog/12, or email sales@omans.example.'
    );
    assert.deepEqual(segs, [
      { type: 'text', value: 'Check ' },
      { type: 'url', value: 'https://omans.example/catalog/12', href: 'https://omans.example/catalog/12' },
      { type: 'text', value: ',' },
      { type: 'text', value: ' or email ' },
      { type: 'email', value: 'sales@omans.example', href: 'mailto:sales@omans.example' },
      { type: 'text', value: '.' },
    ]);
  });

  await t.test('filters, counts, and sorts admin shop threads accurately', () => {
    const counts = computeAdminThreadFilterCounts(SAMPLE_SHOPS, SAMPLE_CONVS);
    assert.deepEqual(counts, {
      all: 3,
      open: 2,
      unread: 1,
      closed: 1,
      bookmarked: 1,
      blocked: 1,
    });

    const unreadOnly = filterAndSortAdminConversations(SAMPLE_SHOPS, SAMPLE_CONVS, {
      filter: 'unread',
    });
    assert.deepEqual(
      unreadOnly.map((s) => s.uid),
      ['s1']
    );

    const closedOnly = filterAndSortAdminConversations(SAMPLE_SHOPS, SAMPLE_CONVS, {
      filter: 'closed',
    });
    assert.deepEqual(
      closedOnly.map((s) => s.uid),
      ['s2']
    );

    const blockedOnly = filterAndSortAdminConversations(SAMPLE_SHOPS, SAMPLE_CONVS, {
      filter: 'blocked',
    });
    assert.deepEqual(
      blockedOnly.map((s) => s.uid),
      ['s3']
    );

    const byMessageSearch = filterAndSortAdminConversations(SAMPLE_SHOPS, SAMPLE_CONVS, {
      query: 'cardamom',
    });
    assert.deepEqual(
      byMessageSearch.map((s) => s.uid),
      ['s1']
    );
  });

  await t.test('builds per-shop activity feed from real orders, messages, payments, and signup', () => {
    const refNow = new Date('2026-12-12T12:00:00.000Z');
    const orders: Order[] = [
      {
        id: 'o1',
        orderNumber: 'OM-2001',
        shopId: 's1',
        shopName: 'Al-Noor Hypermarket',
        deliveryAddress: 'MG Road',
        status: 'Pending',
        items: [],
        subtotal: 5000,
        discountTotal: 0,
        deliveryCharge: 0,
        grandTotal: 5000,
        costOfGoods: 3800,
        cashReceived: 0,
        outstandingBalance: 5000,
        paymentStatus: 'Unpaid',
        statusHistory: [],
        createdAt: '2026-12-12T11:59:40.000Z',
        updatedAt: '2026-12-12T11:59:40.000Z',
      },
    ];
    const payments: PaymentRecord[] = [
      {
        id: 'p1',
        receiptNumber: 'RCP-101',
        shopId: 's1',
        shopName: 'Al-Noor Hypermarket',
        amount: 12500,
        method: 'Cash Collection',
        source: 'online',
        idempotencyKey: 'k1',
        createdAt: '2026-12-11T12:00:00.000Z',
      },
    ];

    const feed = buildShopActivityFeed({
      shop: SAMPLE_SHOPS[0],
      orders,
      payments,
      notifications: [],
      conversation: SAMPLE_CONVS[0],
      currencySymbol: '₹',
      referenceNow: refNow,
    });

    assert.equal(feed.length, 4);
    assert.equal(feed[0].title, '1 Order Pending');
    assert.equal(feed[0].subtitle, 'Just now');
    assert.equal(feed[1].title, '3 Unread Messages');
    assert.equal(feed[2].title, 'Payment ₹12,500');
    assert.equal(feed[3].title, 'Shop Registered');
    assert.equal(feed[3].subtitle, '9 Days ago');
  });

  await t.test('serializes and parses structured chat payloads safely', () => {
    const pollUrl = serializeChatAttachmentPayload({
      kind: 'poll',
      question: 'Best morning dispatch slot?',
      options: ['7 AM', '9 AM', '11 AM'],
      allowMultiple: false,
    });
    const parsedPoll = parseChatAttachmentPayload(pollUrl);
    assert.equal(parsedPoll?.kind, 'poll');
    if (parsedPoll?.kind === 'poll') {
      assert.equal(parsedPoll.question, 'Best morning dispatch slot?');
      assert.deepEqual(parsedPoll.options, ['7 AM', '9 AM', '11 AM']);
      assert.equal(parsedPoll.allowMultiple, false);
    }

    const contactUrl = serializeChatAttachmentPayload({
      kind: 'contact',
      name: 'Dispatch Desk',
      phone: '+91 98765 43210',
      org: 'Omans HQ',
    });
    const parsedContact = parseChatAttachmentPayload(contactUrl);
    assert.equal(parsedContact?.kind, 'contact');

    assert.equal(parseChatAttachmentPayload('data:image/png;base64,abc'), null);
    assert.equal(parseChatAttachmentPayload('omans-chat://poll/not-json'), null);

    // Single-choice poll voting clears prior option for same user while keeping emoji reactions
    const baseReactions = { '👍': ['u1'], 'poll:0': ['u1', 'admin'] };
    const switched = togglePollVoteMap(baseReactions, 1, 'u1', false);
    assert.deepEqual(switched['👍'], ['u1']);
    assert.deepEqual(switched['poll:0'], ['admin']);
    assert.deepEqual(switched['poll:1'], ['u1']);

    // Multi-choice poll voting accumulates options cleanly
    const multi1 = togglePollVoteMap(undefined, 0, 'u1', true);
    const multi2 = togglePollVoteMap(multi1, 2, 'u1', true);
    const stats = getPollStats(multi2, 3, 'u1');
    assert.deepEqual(stats.counts, [1, 0, 1]);
    assert.deepEqual(stats.votedByMe, [true, false, true]);
    assert.equal(stats.totalVotes, 2);

    // Poll & RSVP keys are hidden from emoji reaction strip
    const withRsvp = { ...switched, 'rsvp:going': ['u1'] };
    assert.deepEqual(getEmojiReactionEntries(withRsvp), [['👍', ['u1']]]);
    assert.deepEqual(getEventRsvpStats(withRsvp, 'u1'), { goingCount: 1, goingByMe: true });

    assert.equal(formatBytesSize(512), '512 B');
    assert.equal(formatBytesSize(1536), '1.5 KB');
    assert.equal(formatBytesSize(2 * 1024 * 1024), '2.0 MB');
    assert.equal(formatDurationSeconds(75), '1:15');
  });

  await t.test('handles voice note naming, MIME fallback, duration parsing, and deterministic waveforms', () => {
    assert.equal(
      pickSupportedAudioMimeType((m) => m === 'audio/ogg;codecs=opus'),
      'audio/ogg;codecs=opus'
    );
    assert.equal(
      pickSupportedAudioMimeType((m) => m === 'audio/mp4'),
      'audio/mp4'
    );
    assert.equal(pickSupportedAudioMimeType(() => false), '');

    assert.equal(getAudioFileExtensionFromMime('audio/webm;codecs=opus'), 'webm');
    assert.equal(getAudioFileExtensionFromMime('audio/ogg;codecs=opus'), 'ogg');
    assert.equal(getAudioFileExtensionFromMime('audio/mp4'), 'm4a');

    assert.equal(buildVoiceNoteFilename(12, 'audio/webm;codecs=opus'), 'voice-note-0-12.webm');
    assert.equal(buildVoiceNoteFilename(0, 'audio/mp4'), 'voice-note-0-01.m4a');
    assert.equal(buildVoiceNoteLabel(12), 'Voice message (0:12)');
    assert.equal(buildVoiceNoteLabel(75), 'Voice message (1:15)');

    assert.equal(isVoiceNoteAttachment('voice-note-0-12.webm', 'Voice message (0:12)'), true);
    assert.equal(isVoiceNoteAttachment('song.mp3', 'Check this jingle'), false);
    assert.equal(parseVoiceNoteDurationSec('voice-note-0-18.webm', 'Voice message (0:18)'), 18);
    assert.equal(parseVoiceNoteDurationSec('voice-note-1-05.m4a', undefined), 65);
    assert.equal(parseVoiceNoteDurationSec('clip.mp3', 'Audio file'), undefined);

    const waveA = generateWaveformBars('msg-123', 24);
    const waveB = generateWaveformBars('msg-123', 24);
    const waveC = generateWaveformBars('msg-999', 24);
    assert.equal(waveA.length, 24);
    assert.deepEqual(waveA, waveB);
    assert.notDeepEqual(waveA, waveC);
    assert.ok(waveA.every((h) => h >= 0.18 && h <= 1));
  });
});
