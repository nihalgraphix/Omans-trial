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
