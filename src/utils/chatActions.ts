import type { ChatAttachmentType, ChatMessage } from '../types';

export const MAX_MULTI_IMAGES_PER_SEND = 10;

export interface ChatAttachmentInput {
  name: string;
  type: ChatAttachmentType;
  url?: string;
}

export interface OutgoingChatPayload {
  text: string;
  attachmentName?: string;
  attachmentType?: ChatAttachmentType;
  attachmentUrl?: string;
}

export type ChatMessageKind =
  | 'voice'
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'poll'
  | 'event'
  | 'contact'
  | 'sticker'
  | 'text';

export interface DownloadableChatMedia {
  messageId: string;
  url: string;
  filename: string;
  kind: ChatMessageKind;
}

/**
 * Classifies a ChatMessage into a user-facing media/message kind.
 */
export function getChatMessageKind(msg: Pick<ChatMessage, 'attachmentType' | 'attachmentName' | 'text'>): ChatMessageKind {
  switch (msg.attachmentType) {
    case 'image':
    case 'camera':
      return 'image';
    case 'video':
      return 'video';
    case 'audio': {
      const name = (msg.attachmentName || '').toLowerCase();
      const text = (msg.text || '').trim().toLowerCase();
      if (name.startsWith('voice-note') || /^voice message(?:\s*\(\d+:\d{2}\))?$/i.test(text)) {
        return 'voice';
      }
      return 'audio';
    }
    case 'pdf':
    case 'document':
      return 'document';
    case 'poll':
      return 'poll';
    case 'event':
      return 'event';
    case 'contact':
      return 'contact';
    case 'sticker':
      return 'sticker';
    default:
      return 'text';
  }
}

/**
 * Builds one Firestore message payload per attachment (keeping each doc compact)
 * while attaching the optional caption to the first message.
 */
export function computeOutgoingChatPayloads(params: {
  text: string;
  attachments?: ChatAttachmentInput[];
}): { payloads: OutgoingChatPayload[]; lastMessagePreview: string } {
  const cleanText = params.text.trim().slice(0, 2000);
  const items = (params.attachments ?? []).filter((a) => Boolean(a?.name));

  if (items.length === 0) {
    if (!cleanText) {
      return { payloads: [], lastMessagePreview: '' };
    }
    return {
      payloads: [{ text: cleanText }],
      lastMessagePreview: cleanText.slice(0, 180),
    };
  }

  const payloads: OutgoingChatPayload[] = items.map((att, idx) => {
    const isFirst = idx === 0;
    const isImage = att.type === 'image' || att.type === 'camera';
    const fallbackLabel = isImage
      ? items.length > 1
        ? `Photo ${idx + 1} of ${items.length}: ${att.name}`
        : `Photo: ${att.name}`
      : `Shared attachment: ${att.name}`;
    return {
      text: isFirst && cleanText ? cleanText : fallbackLabel.slice(0, 2000),
      attachmentName: att.name,
      attachmentType: att.type,
      attachmentUrl: att.url,
    };
  });

  const allImages = items.every((a) => a.type === 'image' || a.type === 'camera');
  let lastMessagePreview = '';
  if (cleanText) {
    lastMessagePreview = allImages && items.length > 1
      ? `${cleanText.slice(0, 150)} (${items.length} photos)`
      : cleanText.slice(0, 180);
  } else if (allImages) {
    lastMessagePreview = items.length > 1 ? `📷 ${items.length} photos` : '📷 Photo';
  } else {
    lastMessagePreview = `📎 ${items[0].name}`.slice(0, 180);
  }

  return { payloads, lastMessagePreview };
}

/**
 * Returns true if the message contains an inline downloadable data URL.
 */
export function isChatMessageDownloadable(msg: Pick<ChatMessage, 'attachmentUrl'>): boolean {
  if (!msg.attachmentUrl) return false;
  return /^data:(image|audio|video|application\/pdf|application\/octet-stream|text\/)/i.test(
    msg.attachmentUrl
  );
}

/**
 * Builds a clean download filename for an attachment message.
 */
export function getChatDownloadFilename(
  msg: Pick<ChatMessage, 'id' | 'attachmentName' | 'attachmentType' | 'attachmentUrl'>
): string {
  const raw = (msg.attachmentName || '').trim();
  const safe = raw.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim();
  if (safe) return safe;

  const mimeMatch = msg.attachmentUrl?.match(/^data:([^;,]+)/i);
  const mime = mimeMatch ? mimeMatch[1].toLowerCase() : '';
  let ext = 'bin';
  if (mime.includes('jpeg') || mime.includes('jpg')) ext = 'jpg';
  else if (mime.includes('png')) ext = 'png';
  else if (mime.includes('webp')) ext = 'webp';
  else if (mime.includes('webm')) ext = 'webm';
  else if (mime.includes('ogg')) ext = 'ogg';
  else if (mime.includes('mp4') || mime.includes('m4a')) ext = msg.attachmentType === 'video' ? 'mp4' : 'm4a';
  else if (mime.includes('mpeg') || mime.includes('mp3')) ext = 'mp3';
  else if (mime.includes('pdf')) ext = 'pdf';

  const prefix =
    msg.attachmentType === 'image' || msg.attachmentType === 'camera'
      ? 'photo'
      : msg.attachmentType === 'audio'
      ? 'voice'
      : msg.attachmentType === 'video'
      ? 'video'
      : 'attachment';

  return `${prefix}-${msg.id.slice(-6) || 'file'}.${ext}`;
}

/**
 * Immutable toggle helper for multi-message selection.
 */
export function toggleMessageSelection(current: Set<string>, messageId: string): Set<string> {
  const next = new Set(current);
  if (next.has(messageId)) {
    next.delete(messageId);
  } else {
    next.add(messageId);
  }
  return next;
}

/**
 * Formats multiple selected messages (text, voice, image, etc.) into readable plain text for clipboard copy.
 */
export function buildMultiMessageCopyText(
  messages: ChatMessage[],
  resolveSenderName?: (msg: ChatMessage) => string
): string {
  const sorted = [...messages].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
  if (sorted.length === 1) {
    return sorted[0].text;
  }
  return sorted
    .map((msg) => {
      const sender = resolveSenderName ? resolveSenderName(msg) : msg.senderName || 'User';
      const kind = getChatMessageKind(msg);
      const tag =
        kind === 'voice'
          ? '[Voice] '
          : kind === 'image'
          ? '[Photo] '
          : kind === 'video'
          ? '[Video] '
          : kind === 'document'
          ? '[Document] '
          : '';
      return `${sender}: ${tag}${msg.text}`;
    })
    .join('\n');
}

/**
 * Extracts all inline downloadable media attachments from a selected message list.
 */
export function collectDownloadableMedia(messages: ChatMessage[]): DownloadableChatMedia[] {
  const result: DownloadableChatMedia[] = [];
  for (const msg of messages) {
    if (!isChatMessageDownloadable(msg) || !msg.attachmentUrl) continue;
    result.push({
      messageId: msg.id,
      url: msg.attachmentUrl,
      filename: getChatDownloadFilename(msg),
      kind: getChatMessageKind(msg),
    });
  }
  return result;
}

/**
 * Returns only the selected messages the active user is permitted to delete (matches firestore.rules).
 */
export function getDeletableSelectedMessages(
  messages: ChatMessage[],
  opts: { isSuperAdmin: boolean; currentUid?: string | null }
): ChatMessage[] {
  if (opts.isSuperAdmin) return messages;
  if (!opts.currentUid) return [];
  return messages.filter((m) => m.senderUid === opts.currentUid);
}

/**
 * Counts selected messages grouped into text / image / voice / other categories.
 */
export function summarizeSelectedMessageKinds(messages: ChatMessage[]): {
  total: number;
  text: number;
  image: number;
  voice: number;
  other: number;
} {
  let text = 0;
  let image = 0;
  let voice = 0;
  let other = 0;
  for (const msg of messages) {
    const kind = getChatMessageKind(msg);
    if (kind === 'text') text++;
    else if (kind === 'image') image++;
    else if (kind === 'voice' || kind === 'audio') voice++;
    else other++;
  }
  return { total: messages.length, text, image, voice, other };
}

/**
 * Computes Firestore batch chunk size given how many writes each shop requires,
 * staying safely below Firestore's 500 writes/batch limit.
 */
export function computeBroadcastShopChunkSize(writesPerShop: number, maxOpsPerBatch = 400): number {
  const safeWrites = Math.max(1, writesPerShop);
  return Math.max(1, Math.floor(maxOpsPerBatch / safeWrites));
}

/**
 * Generates deterministic smooth fallback equalizer heights for animated voice recording
 * when a browser lacks AnalyserNode frequency data or microphone audio is momentarily flat.
 */
export function computeAnimatedWaveHeights(
  barCount: number,
  phaseRad: number,
  energy = 0.45
): number[] {
  const clampedEnergy = Math.max(0.18, Math.min(1, energy));
  const out: number[] = [];
  for (let i = 0; i < barCount; i++) {
    const norm = barCount > 1 ? i / (barCount - 1) : 0.5;
    const envelope = Math.sin(norm * Math.PI) * 0.65 + 0.35;
    const wave =
      Math.sin(phaseRad + i * 0.55) * 0.35 +
      Math.cos(phaseRad * 1.4 - i * 0.32) * 0.25 +
      0.4;
    const value = Math.max(0.16, Math.min(1, wave * envelope * clampedEnergy + 0.14));
    out.push(Number(value.toFixed(3)));
  }
  return out;
}

/**
 * Triggers a browser download for a data URL attachment without opening a popup window.
 */
export function triggerMediaDownload(url: string, filename: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
