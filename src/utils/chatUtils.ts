import type { ChatMessage } from '../types';

export const QUICK_REACTION_EMOJIS = ['👍', '✅', '❤️', '🙏', '📦'] as const;
export const MAX_CHAT_IMAGE_DATA_URL_CHARS = 120_000;

export const ADMIN_QUICK_REPLIES = [
  'Order approved and scheduled for dispatch.',
  'Please confirm cash payment handover with our driver.',
  'Fresh stock has arrived and is ready for wholesale ordering.',
  'Your updated invoice is ready in the Invoices tab.',
] as const;

export const SHOP_QUICK_REPLIES = [
  'Please share the delivery ETA for our active order.',
  'Could you confirm availability for a bulk restock?',
  'Please share the updated invoice copy for our records.',
  'Payment is ready for handover at the shop counter.',
] as const;

export type ChatMessageFilter = 'all' | 'pinned' | 'orders' | 'media';

export interface MessageDateGroup {
  dateKey: string;
  label: string;
  messages: ChatMessage[];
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
