import type {
  AppNotification,
  ChatMessage,
  Conversation,
  Order,
  PaymentRecord,
  UserProfile,
} from '../types';

export const QUICK_REACTION_EMOJIS = ['👍', '✅', '❤️', '🙏', '📦'] as const;
export const COMPOSER_QUICK_EMOJIS = [
  '👍',
  '✅',
  '🙏',
  '📦',
  '🚚',
  '🧾',
  '💰',
  '⭐',
  '👋',
  '😊',
  '⚡',
  '📍',
] as const;

export const MAX_CHAT_IMAGE_DATA_URL_CHARS = 120_000;

export const ADMIN_QUICK_REPLIES = [
  'Order approved and scheduled for dispatch.',
  'Please confirm cash payment handover with our driver.',
  'Fresh stock has arrived and is ready for wholesale ordering.',
  'Your updated invoice is ready in the Invoices tab.',
  'Sending you the updated price sheet and dispatch details shortly.',
] as const;

export const SHOP_QUICK_REPLIES = [
  'Please share the delivery ETA for our active order.',
  'Could you confirm availability for a bulk restock?',
  'Please share the updated invoice copy for our records.',
  'Payment is ready for handover at the shop counter.',
] as const;

export const ADMIN_TEAM_ASSIGNEES = [
  'Dispatch Desk',
  'Accounts & Billing',
  'Sales Support',
] as const;

export type ChatMessageFilter = 'all' | 'pinned' | 'orders' | 'media';
export type AdminThreadFilter = 'all' | 'open' | 'unread' | 'closed' | 'bookmarked' | 'blocked';

export interface MessageDateGroup {
  dateKey: string;
  label: string;
  messages: ChatMessage[];
}

export interface ShopActivityFeedItem {
  id: string;
  kind: 'orders' | 'message' | 'payment' | 'registered';
  title: string;
  subtitle: string;
  timestamp?: string;
}

export interface TextSegment {
  type: 'text' | 'url' | 'email';
  value: string;
  href?: string;
}

export function toggleReactionMap(
  existing: Record<string, string[]> | undefined,
  emoji: string,
  uid: string
): Record<string, string[]> {
  const next: Record<string, string[]> = {};
  if (existing) {
    Object.entries(existing).forEach(([k, list]) => {
      if (Array.isArray(list) && list.length > 0) {
        next[k] = [...list];
      }
    });
  }
  const current = next[emoji] ?? [];
  if (current.includes(uid)) {
    const filtered = current.filter((id) => id !== uid);
    if (filtered.length === 0) {
      delete next[emoji];
    } else {
      next[emoji] = filtered;
    }
  } else {
    next[emoji] = [...current, uid];
  }
  return next;
}

export function formatChatDateLabel(isoDate: string, referenceNow: Date = new Date()): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 'Recent';
  const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const todayStart = new Date(
    referenceNow.getFullYear(),
    referenceNow.getMonth(),
    referenceNow.getDate()
  ).getTime();
  const diffDays = Math.round((todayStart - dayStart) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatCompactChatTime(isoDate?: string, referenceNow: Date = new Date()): string {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const todayStart = new Date(
    referenceNow.getFullYear(),
    referenceNow.getMonth(),
    referenceNow.getDate()
  ).getTime();
  const diffDays = Math.round((todayStart - dayStart) / 86_400_000);
  if (diffDays === 0) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  if (diffDays === 1) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export function formatMessageFooterTime(isoDate?: string): string {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatChatBubbleTimestamp(
  isoDate?: string,
  referenceNow: Date = new Date()
): string {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  const timePart = d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const todayStart = new Date(
    referenceNow.getFullYear(),
    referenceNow.getMonth(),
    referenceNow.getDate()
  ).getTime();
  const diffDays = Math.round((todayStart - dayStart) / 86_400_000);
  if (diffDays === 0) return `today, ${timePart}`;
  if (diffDays === 1) return `yesterday, ${timePart}`;
  const datePart = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  return `${datePart}, ${timePart}`;
}

export function formatRelativeContactTime(
  isoDate?: string,
  referenceNow: Date = new Date()
): string {
  if (!isoDate) return 'No contact yet';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 'Recently';
  const diffMs = Math.max(0, referenceNow.getTime() - d.getTime());
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hr${diffHr === 1 ? '' : 's'} ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays} Day${diffDays === 1 ? '' : 's'} ago`;
  const diffMonths = Math.floor(diffDays / 30);
  return `${diffMonths} mo${diffMonths === 1 ? '' : 's'} ago`;
}

export function parseMessageTextSegments(text: string): TextSegment[] {
  if (!text) return [];
  const tokenRegex = /(https?:\/\/[^\s]+|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g;
  const segments: TextSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    // Strip trailing punctuation like '.' or ',' from URLs
    const trimmed = raw.replace(/[.,;:!?)]+$/, '');
    const trailing = raw.slice(trimmed.length);
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      segments.push({ type: 'url', value: trimmed, href: trimmed });
    } else {
      segments.push({ type: 'email', value: trimmed, href: `mailto:${trimmed}` });
    }
    if (trailing) {
      segments.push({ type: 'text', value: trailing });
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return segments;
}

export function groupMessagesByDate(
  messages: ChatMessage[],
  referenceNow: Date = new Date()
): MessageDateGroup[] {
  const groups: MessageDateGroup[] = [];
  for (const msg of messages) {
    const d = new Date(msg.createdAt);
    const key = Number.isNaN(d.getTime())
      ? 'unknown'
      : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const last = groups[groups.length - 1];
    if (last && last.dateKey === key) {
      last.messages.push(msg);
    } else {
      groups.push({
        dateKey: key,
        label: formatChatDateLabel(msg.createdAt, referenceNow),
        messages: [msg],
      });
    }
  }
  return groups;
}

export function filterChatMessages(
  messages: ChatMessage[],
  options: { query?: string; filter?: ChatMessageFilter }
): ChatMessage[] {
  const q = (options.query || '').trim().toLowerCase();
  const filter = options.filter || 'all';
  return messages.filter((m) => {
    if (filter === 'pinned' && !m.pinned) return false;
    if (filter === 'orders' && !m.orderNumber) return false;
    if (filter === 'media' && !m.attachmentName && !m.attachmentUrl) return false;
    if (!q) return true;
    return (
      m.text.toLowerCase().includes(q) ||
      (m.orderNumber || '').toLowerCase().includes(q) ||
      (m.attachmentName || '').toLowerCase().includes(q) ||
      (m.replyToText || '').toLowerCase().includes(q)
    );
  });
}

export function filterAndSortAdminConversations(
  shops: UserProfile[],
  conversations: Conversation[],
  options: { query?: string; filter?: AdminThreadFilter }
): UserProfile[] {
  const convByShop = new Map(conversations.map((c) => [c.shopId, c]));
  const q = (options.query || '').trim().toLowerCase();
  const filter = options.filter || 'all';

  return [...shops]
    .filter((shop) => {
      const conv = convByShop.get(shop.uid);
      const status = conv?.status || 'open';
      const isUnread = (conv?.unreadByAdmin ?? 0) > 0;
      const isBookmarked = Boolean(conv?.bookmarked);
      const isBlocked = Boolean(conv?.blocked);

      if (filter === 'open' && status === 'closed') return false;
      if (filter === 'closed' && status !== 'closed') return false;
      if (filter === 'unread' && !isUnread) return false;
      if (filter === 'bookmarked' && !isBookmarked) return false;
      if (filter === 'blocked' && !isBlocked) return false;

      if (!q) return true;
      return (
        (shop.shopName || '').toLowerCase().includes(q) ||
        shop.fullName.toLowerCase().includes(q) ||
        (shop.ownerName || '').toLowerCase().includes(q) ||
        (shop.email || '').toLowerCase().includes(q) ||
        (shop.phone || '').toLowerCase().includes(q) ||
        (conv?.lastMessage || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const ca = convByShop.get(a.uid);
      const cb = convByShop.get(b.uid);
      const ua = ca?.unreadByAdmin ?? 0;
      const ub = cb?.unreadByAdmin ?? 0;
      if (ua !== ub) return ub - ua;
      const ba = ca?.bookmarked ? 1 : 0;
      const bb = cb?.bookmarked ? 1 : 0;
      if (ba !== bb) return bb - ba;
      const ta = ca?.updatedAt ? new Date(ca.updatedAt).getTime() : 0;
      const tb = cb?.updatedAt ? new Date(cb.updatedAt).getTime() : 0;
      if (ta !== tb) return tb - ta;
      return (a.shopName || a.fullName).localeCompare(b.shopName || b.fullName);
    });
}

export function computeAdminThreadFilterCounts(
  shops: UserProfile[],
  conversations: Conversation[]
): Record<AdminThreadFilter, number> {
  const convByShop = new Map(conversations.map((c) => [c.shopId, c]));
  let open = 0;
  let unread = 0;
  let closed = 0;
  let bookmarked = 0;
  let blocked = 0;

  for (const shop of shops) {
    const conv = convByShop.get(shop.uid);
    if ((conv?.status || 'open') === 'closed') {
      closed++;
    } else {
      open++;
    }
    if ((conv?.unreadByAdmin ?? 0) > 0) unread++;
    if (conv?.bookmarked) bookmarked++;
    if (conv?.blocked) blocked++;
  }

  return {
    all: shops.length,
    open,
    unread,
    closed,
    bookmarked,
    blocked,
  };
}

export function buildShopActivityFeed(params: {
  shop?: UserProfile;
  orders: Order[];
  payments: PaymentRecord[];
  notifications: AppNotification[];
  conversation?: Conversation;
  currencySymbol?: string;
  referenceNow?: Date;
}): ShopActivityFeedItem[] {
  const { shop, orders, payments, conversation, currencySymbol = '₹', referenceNow = new Date() } =
    params;
  if (!shop) return [];

  const items: ShopActivityFeedItem[] = [];
  const shopOrders = orders.filter((o) => o.shopId === shop.uid);
  const pendingOrders = shopOrders.filter(
    (o) => o.status === 'Pending' || o.status === 'Approved' || o.status === 'Amendment Requested'
  );

  if (pendingOrders.length > 0) {
    const latestOrder = [...pendingOrders].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )[0];
    items.push({
      id: `pending-orders-${shop.uid}`,
      kind: 'orders',
      title: `${pendingOrders.length} Order${pendingOrders.length === 1 ? '' : 's'} Pending`,
      subtitle: formatRelativeContactTime(latestOrder.createdAt, referenceNow),
      timestamp: latestOrder.createdAt,
    });
  }

  if (conversation?.updatedAt) {
    items.push({
      id: `last-msg-${shop.uid}`,
      kind: 'message',
      title:
        conversation.unreadByAdmin > 0
          ? `${conversation.unreadByAdmin} Unread Message${conversation.unreadByAdmin === 1 ? '' : 's'}`
          : 'Last Message',
      subtitle: formatRelativeContactTime(conversation.updatedAt, referenceNow),
      timestamp: conversation.updatedAt,
    });
  }

  const shopPayments = payments
    .filter((p) => p.shopId === shop.uid)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  if (shopPayments.length > 0) {
    const latestPayment = shopPayments[0];
    items.push({
      id: `last-pay-${latestPayment.id}`,
      kind: 'payment',
      title: `Payment ${currencySymbol}${latestPayment.amount.toLocaleString('en-IN')}`,
      subtitle: formatRelativeContactTime(latestPayment.createdAt, referenceNow),
      timestamp: latestPayment.createdAt,
    });
  }

  if (shop.createdAt) {
    items.push({
      id: `registered-${shop.uid}`,
      kind: 'registered',
      title: 'Shop Registered',
      subtitle: formatRelativeContactTime(shop.createdAt, referenceNow),
      timestamp: shop.createdAt,
    });
  }

  return items.slice(0, 4);
}

export function compressChatImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('File is not an image.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read attached image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 880;
        const scale = Math.min(1, maxDim / Math.max(1, img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        if (dataUrl.length > MAX_CHAT_IMAGE_DATA_URL_CHARS) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.52);
        }
        if (dataUrl.length > MAX_CHAT_IMAGE_DATA_URL_CHARS) {
          reject(new Error('Image is too large even after compression. Choose a smaller photo.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const MAX_CHAT_MEDIA_DATA_URL_CHARS = 180_000;
export const MAX_CHAT_VOICE_DATA_URL_CHARS = 220_000;
export const MAX_VOICE_NOTE_SECONDS = 45;
export const VOICE_NOTE_AUDIO_BITRATE = 24_000;
export const MAX_CHAT_STICKER_DATA_URL_CHARS = 65_000;

export type ChatAttachmentMenuActionId =
  | 'document'
  | 'photos_videos'
  | 'camera'
  | 'audio'
  | 'contact'
  | 'poll'
  | 'event'
  | 'sticker';

export interface ContactAttachmentPayload {
  kind: 'contact';
  name: string;
  phone: string;
  org?: string;
  email?: string;
}

export interface PollAttachmentPayload {
  kind: 'poll';
  question: string;
  options: string[];
  allowMultiple: boolean;
}

export interface EventAttachmentPayload {
  kind: 'event';
  title: string;
  date: string;
  time?: string;
  location?: string;
  notes?: string;
}

export interface StickerAttachmentPayload {
  kind: 'sticker';
  id: string;
  label: string;
  emoji?: string;
  imageUrl?: string;
  accent?: string;
}

export interface FileMetaAttachmentPayload {
  kind: 'filemeta';
  mediaType: 'document' | 'audio' | 'video';
  name: string;
  sizeBytes: number;
  mime?: string;
  durationSec?: number;
  posterUrl?: string;
}

export type ChatStructuredPayload =
  | ContactAttachmentPayload
  | PollAttachmentPayload
  | EventAttachmentPayload
  | StickerAttachmentPayload
  | FileMetaAttachmentPayload;

const CHAT_PAYLOAD_PREFIX = 'omans-chat://';

export function serializeChatAttachmentPayload(payload: ChatStructuredPayload): string {
  return `${CHAT_PAYLOAD_PREFIX}${payload.kind}/${JSON.stringify(payload)}`;
}

export function parseChatAttachmentPayload(url?: string): ChatStructuredPayload | null {
  if (!url || !url.startsWith(CHAT_PAYLOAD_PREFIX)) return null;
  const rest = url.slice(CHAT_PAYLOAD_PREFIX.length);
  const slashIdx = rest.indexOf('/');
  if (slashIdx === -1) return null;
  const jsonPart = rest.slice(slashIdx + 1);
  try {
    const parsed = JSON.parse(jsonPart) as Partial<ChatStructuredPayload>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.kind !== 'string') return null;
    if (
      parsed.kind === 'contact' &&
      typeof parsed.name === 'string' &&
      typeof parsed.phone === 'string'
    ) {
      return parsed as ContactAttachmentPayload;
    }
    if (
      parsed.kind === 'poll' &&
      typeof parsed.question === 'string' &&
      Array.isArray(parsed.options)
    ) {
      return parsed as PollAttachmentPayload;
    }
    if (
      parsed.kind === 'event' &&
      typeof parsed.title === 'string' &&
      typeof parsed.date === 'string'
    ) {
      return parsed as EventAttachmentPayload;
    }
    if (
      parsed.kind === 'sticker' &&
      typeof parsed.id === 'string' &&
      typeof parsed.label === 'string'
    ) {
      return parsed as StickerAttachmentPayload;
    }
    if (
      parsed.kind === 'filemeta' &&
      typeof parsed.name === 'string' &&
      typeof parsed.sizeBytes === 'number'
    ) {
      return parsed as FileMetaAttachmentPayload;
    }
    return null;
  } catch {
    return null;
  }
}

export function togglePollVoteMap(
  existing: Record<string, string[]> | undefined,
  optionIndex: number,
  uid: string,
  allowMultiple: boolean
): Record<string, string[]> {
  const next: Record<string, string[]> = {};
  if (existing) {
    Object.entries(existing).forEach(([k, list]) => {
      if (Array.isArray(list) && list.length > 0) {
        next[k] = [...list];
      }
    });
  }
  const targetKey = `poll:${optionIndex}`;
  const currentForOption = next[targetKey] ?? [];
  const alreadyVotedTarget = currentForOption.includes(uid);

  if (!allowMultiple) {
    Object.keys(next).forEach((key) => {
      if (key.startsWith('poll:')) {
        const filtered = next[key].filter((id) => id !== uid);
        if (filtered.length === 0) {
          delete next[key];
        } else {
          next[key] = filtered;
        }
      }
    });
    if (!alreadyVotedTarget) {
      next[targetKey] = [...(next[targetKey] ?? []), uid];
    }
    return next;
  }

  if (alreadyVotedTarget) {
    const filtered = currentForOption.filter((id) => id !== uid);
    if (filtered.length === 0) {
      delete next[targetKey];
    } else {
      next[targetKey] = filtered;
    }
  } else {
    next[targetKey] = [...currentForOption, uid];
  }
  return next;
}

export function getPollStats(
  reactions: Record<string, string[]> | undefined,
  optionCount: number,
  currentUid?: string
): {
  counts: number[];
  votedByMe: boolean[];
  totalVotes: number;
} {
  const counts: number[] = [];
  const votedByMe: boolean[] = [];
  let totalVotes = 0;

  for (let i = 0; i < optionCount; i++) {
    const voters = Array.isArray(reactions?.[`poll:${i}`]) ? reactions![`poll:${i}`] : [];
    counts.push(voters.length);
    totalVotes += voters.length;
    votedByMe.push(Boolean(currentUid && voters.includes(currentUid)));
  }

  return { counts, votedByMe, totalVotes };
}

export function getEventRsvpStats(
  reactions: Record<string, string[]> | undefined,
  currentUid?: string
): { goingCount: number; goingByMe: boolean } {
  const goingList = Array.isArray(reactions?.['rsvp:going']) ? reactions!['rsvp:going'] : [];
  return {
    goingCount: goingList.length,
    goingByMe: Boolean(currentUid && goingList.includes(currentUid)),
  };
}

export function getEmojiReactionEntries(
  reactions: Record<string, string[]> | undefined
): [string, string[]][] {
  if (!reactions) return [];
  return Object.entries(reactions).filter(
    ([key, uids]) =>
      !key.startsWith('poll:') &&
      !key.startsWith('rsvp:') &&
      Array.isArray(uids) &&
      uids.length > 0
  );
}

export function formatBytesSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function formatDurationSeconds(sec?: number): string {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec < 0) return '';
  const rounded = Math.round(sec);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function pickSupportedAudioMimeType(
  isTypeSupported?: (mime: string) => boolean
): string {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  const checker =
    isTypeSupported ||
    (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
      ? (m: string) => MediaRecorder.isTypeSupported(m)
      : null);
  if (!checker) return '';
  for (const mime of candidates) {
    try {
      if (checker(mime)) return mime;
    } catch {
      // Ignore unsupported mime check errors
    }
  }
  return '';
}

export function getAudioFileExtensionFromMime(mime?: string): string {
  const lower = (mime || '').toLowerCase();
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('mp4') || lower.includes('m4a') || lower.includes('aac')) return 'm4a';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  if (lower.includes('wav')) return 'wav';
  return 'webm';
}

export function buildVoiceNoteFilename(durationSec: number, mime?: string): string {
  const safeDur = Math.max(1, Math.round(durationSec || 0));
  const formatted = formatDurationSeconds(safeDur).replace(':', '-');
  return `voice-note-${formatted}.${getAudioFileExtensionFromMime(mime)}`;
}

export function buildVoiceNoteLabel(durationSec: number): string {
  const formatted = formatDurationSeconds(Math.max(1, Math.round(durationSec || 0)));
  return formatted ? `Voice message (${formatted})` : 'Voice message';
}

export function isVoiceNoteAttachment(attachmentName?: string, text?: string): boolean {
  const name = (attachmentName || '').toLowerCase();
  if (name.startsWith('voice-note-')) return true;
  if (/^voice message(?:\s*\(\d+:\d{2}\))?$/i.test((text || '').trim())) return true;
  return false;
}

export function parseVoiceNoteDurationSec(attachmentName?: string, text?: string): number | undefined {
  const textMatch = (text || '').match(/\((\d+):([0-5]\d)\)/);
  if (textMatch) {
    return Number(textMatch[1]) * 60 + Number(textMatch[2]);
  }
  const nameMatch = (attachmentName || '').match(/voice-note-(\d+)[-:]([0-5]\d)/i);
  if (nameMatch) {
    return Number(nameMatch[1]) * 60 + Number(nameMatch[2]);
  }
  return undefined;
}

export function generateWaveformBars(seed: string, count = 28): number[] {
  const safeSeed = seed || 'voice';
  let hash = 2166136261;
  for (let i = 0; i < safeSeed.length; i++) {
    hash ^= safeSeed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    hash ^= i + 0x9e3779b9;
    hash = Math.imul(hash, 16777619);
    const norm = ((hash >>> 0) % 1000) / 1000;
    // Shape envelope slightly louder in middle, softer at ends
    const envelope = 0.65 + 0.35 * Math.sin((i / Math.max(1, count - 1)) * Math.PI);
    const height = Math.max(0.18, Math.min(1, (0.24 + norm * 0.76) * envelope));
    bars.push(Number(height.toFixed(3)));
  }
  return bars;
}

export function compressStickerImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Sticker file must be an image.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read sticker image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid sticker image.'));
      img.onload = () => {
        const size = 240;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas not supported.'));
          return;
        }
        const scale = Math.min(size / Math.max(1, img.width), size / Math.max(1, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        let dataUrl = canvas.toDataURL('image/webp', 0.8);
        if (dataUrl.length > MAX_CHAT_STICKER_DATA_URL_CHARS) {
          dataUrl = canvas.toDataURL('image/webp', 0.55);
        }
        if (dataUrl.length > MAX_CHAT_STICKER_DATA_URL_CHARS) {
          reject(new Error('Sticker image is too large. Please pick a smaller image.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const PRESET_WHOLESALE_STICKERS: StickerAttachmentPayload[] = [
  { kind: 'sticker', id: 'order-confirmed', label: 'Order Confirmed', emoji: '📦', accent: '#10B981' },
  { kind: 'sticker', id: 'on-the-way', label: 'Out for Delivery', emoji: '🚚', accent: '#007BFC' },
  { kind: 'sticker', id: 'paid-thanks', label: 'Payment Received', emoji: '💰', accent: '#FFBC38' },
  { kind: 'sticker', id: 'fresh-stock', label: 'Fresh Stock In', emoji: '✨', accent: '#7F66FF' },
  { kind: 'sticker', id: 'urgent-note', label: 'Priority Dispatch', emoji: '⚡', accent: '#F96B2F' },
  { kind: 'sticker', id: 'approved', label: 'Approved!', emoji: '✅', accent: '#00D98B' },
  { kind: 'sticker', id: 'namaste', label: 'Thank You!', emoji: '🙏', accent: '#FF2E74' },
  { kind: 'sticker', id: 'top-shop', label: 'VIP Partner', emoji: '⭐', accent: '#009DE2' },
];

