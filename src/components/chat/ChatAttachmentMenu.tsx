import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Camera,
  Check,
  FileAudio,
  FileText,
  Film,
  Image as ImageIcon,
  Mic,
  Plus,
  Search,
  Send,
  Square,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { Modal } from '../ui/Primitives';
import { LiquidSegmentedControl } from '../ui/LiquidBento';
import type { ChatAttachmentType } from '../../types';
import {
  PRESET_WHOLESALE_STICKERS,
  MAX_CHAT_MEDIA_DATA_URL_CHARS,
  MAX_CHAT_VOICE_DATA_URL_CHARS,
  MAX_VOICE_NOTE_SECONDS,
  VOICE_NOTE_AUDIO_BITRATE,
  buildVoiceNoteFilename,
  compressChatImageFile,
  compressStickerImageFile,
  formatBytesSize,
  formatDurationSeconds,
  pickSupportedAudioMimeType,
  serializeChatAttachmentPayload,
  type ChatAttachmentMenuActionId,
  type StickerAttachmentPayload,
} from '../../utils/chatUtils';
import { getCustomStickersStorageKey } from '../../utils/userPersistence';
import { MAX_MULTI_IMAGES_PER_SEND } from '../../utils/chatActions';

export interface PendingChatAttachment {
  id?: string;
  name: string;
  type: ChatAttachmentType;
  url?: string;
  sizeBytes?: number;
  mime?: string;
}

export interface SendRichAttachmentParams {
  text: string;
  attachmentName: string;
  attachmentType: ChatAttachmentType;
  attachmentUrl?: string;
}

function readCustomStickers(userUid?: string | null): StickerAttachmentPayload[] {
  try {
    const raw =
      localStorage.getItem(getCustomStickersStorageKey(userUid)) ??
      (userUid ? localStorage.getItem(getCustomStickersStorageKey(null)) : null);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StickerAttachmentPayload[]) : [];
  } catch {
    return [];
  }
}

function saveCustomStickers(list: StickerAttachmentPayload[], userUid?: string | null): void {
  try {
    localStorage.setItem(getCustomStickersStorageKey(userUid), JSON.stringify(list.slice(0, 12)));
  } catch {
    // Ignore quota errors
  }
}

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });
}

function extractVideoPoster(file: File): Promise<{ posterUrl?: string; durationSec?: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    let settled = false;
    const finish = (res: { posterUrl?: string; durationSec?: number }) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(res);
    };
    const timer = window.setTimeout(() => finish({}), 2500);
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.onloadeddata = () => {
      const durationSec = Number.isFinite(video.duration) ? video.duration : undefined;
      try {
        video.currentTime = Math.min(0.4, (video.duration || 0) / 3);
      } catch {
        window.clearTimeout(timer);
        finish({ durationSec });
      }
    };
    video.onseeked = () => {
      window.clearTimeout(timer);
      const durationSec = Number.isFinite(video.duration) ? video.duration : undefined;
      try {
        const w = Math.min(480, Math.max(160, video.videoWidth || 320));
        const ratio = video.videoHeight && video.videoWidth ? video.videoHeight / video.videoWidth : 0.6;
        const h = Math.max(90, Math.round(w * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, w, h);
          finish({ posterUrl: canvas.toDataURL('image/jpeg', 0.65), durationSec });
          return;
        }
      } catch {
        // Fallback without poster
      }
      finish({ durationSec });
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      finish({});
    };
    video.src = url;
  });
}

// Custom crisp vector icons matching the exact reference attachment menu
function MenuIconDocument() {
  return (
    <svg viewBox="0 0 24 24" className="w-[19px] h-[19px] shrink-0" aria-hidden="true">
      <path
        d="M6 2.75A2.25 2.25 0 0 0 3.75 5v14A2.25 2.25 0 0 0 6 21.25h12A2.25 2.25 0 0 0 20.25 19V8.6a2.25 2.25 0 0 0-.66-1.59l-3.6-3.6a2.25 2.25 0 0 0-1.59-.66H6Z"
        fill="#7F66FF"
      />
      <path d="M14.25 3v4.25c0 .97.78 1.75 1.75 1.75h4.25" fill="#A694FF" />
      <rect x="7.5" y="12" width="9" height="1.75" rx="0.875" fill="#1F2224" />
      <rect x="7.5" y="15.5" width="6.5" height="1.75" rx="0.875" fill="#1F2224" />
    </svg>
  );
}

function MenuIconPhotosVideos() {
  return (
    <svg viewBox="0 0 24 24" className="w-[19px] h-[19px] shrink-0" aria-hidden="true">
      <rect x="6" y="3.5" width="14.5" height="14.5" rx="2.5" fill="#007BFC" />
      <path
        d="M4.5 7.5A2.25 2.25 0 0 0 3.25 9.5v9A2.25 2.25 0 0 0 5.5 20.75h9a2.25 2.25 0 0 0 2-1.25H6.5a2 2 0 0 1-2-2V7.5Z"
        fill="#0060C9"
      />
      <circle cx="10.2" cy="8.2" r="1.4" fill="#1F2224" />
      <path
        d="M7.6 15.6 10.6 12l2.1 2.2 2.4-3.1 3.7 4.5H7.6Z"
        fill="#1F2224"
      />
    </svg>
  );
}

function MenuIconCamera() {
  return (
    <svg viewBox="0 0 24 24" className="w-[19px] h-[19px] shrink-0" aria-hidden="true">
      <path
        d="M9.3 4.25A1.75 1.75 0 0 0 7.75 5.2l-.7 1.3H5A2.75 2.75 0 0 0 2.25 9.25v8A2.75 2.75 0 0 0 5 20h14a2.75 2.75 0 0 0 2.75-2.75v-8A2.75 2.75 0 0 0 19 6.5h-2.05l-.7-1.3a1.75 1.75 0 0 0-1.55-.95H9.3Z"
        fill="#FF2E74"
      />
      <circle cx="12" cy="13" r="3.4" fill="#1F2224" />
      <circle cx="17.6" cy="9.4" r="0.9" fill="#1F2224" />
    </svg>
  );
}

function MenuIconAudio() {
  return (
    <svg viewBox="0 0 24 24" className="w-[19px] h-[19px] shrink-0" aria-hidden="true">
      <path
        d="M12 3.5a7.5 7.5 0 0 0-7.5 7.5v5a3.5 3.5 0 0 0 3.5 3.5h.75A1.75 1.75 0 0 0 10.5 17.75v-3.5a1.75 1.75 0 0 0-1.75-1.75H6.5V11a5.5 5.5 0 1 1 11 0v1.5h-2.25a1.75 1.75 0 0 0-1.75 1.75v3.5A1.75 1.75 0 0 0 15.25 19.5H16a3.5 3.5 0 0 0 3.5-3.5v-5A7.5 7.5 0 0 0 12 3.5Z"
        fill="#FA6533"
      />
    </svg>
  );
}

function MenuIconContact() {
  return (
    <svg viewBox="0 0 24 24" className="w-[19px] h-[19px] shrink-0" aria-hidden="true">
      <circle cx="12" cy="7.75" r="3.75" fill="#009DE2" />
      <path
        d="M4.5 19.25c0-3.35 3.35-5.75 7.5-5.75s7.5 2.4 7.5 5.75a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1Z"
        fill="#009DE2"
      />
    </svg>
  );
}

function MenuIconPoll() {
  return (
    <svg viewBox="0 0 24 24" className="w-[19px] h-[19px] shrink-0" aria-hidden="true">
      <rect x="4" y="4.5" width="10.5" height="3.2" rx="1.6" fill="#FFBC38" />
      <rect x="4" y="10.4" width="16" height="3.2" rx="1.6" fill="#FFBC38" />
      <rect x="4" y="16.3" width="6.5" height="3.2" rx="1.6" fill="#FFBC38" />
    </svg>
  );
}

function MenuIconEvent() {
  return (
    <svg viewBox="0 0 24 24" className="w-[19px] h-[19px] shrink-0" aria-hidden="true">
      <path
        d="M6.75 2.5a1 1 0 0 1 1 1V5h8.5V3.5a1 1 0 1 1 2 0V5h.5A2.75 2.75 0 0 1 21.5 7.75v10.5A2.75 2.75 0 0 1 18.75 21H5.25a2.75 2.75 0 0 1-2.75-2.75V7.75A2.75 2.75 0 0 1 5.25 5h.5V3.5a1 1 0 0 1 1-1Z"
        fill="#FF2E74"
      />
      <rect x="2.5" y="8.2" width="19" height="1.6" fill="#1F2224" />
      <circle cx="8" cy="13" r="1.15" fill="#1F2224" />
      <circle cx="12" cy="13" r="1.15" fill="#1F2224" />
      <circle cx="16" cy="13" r="1.15" fill="#1F2224" />
      <circle cx="8" cy="16.7" r="1.15" fill="#1F2224" />
      <circle cx="12" cy="16.7" r="1.15" fill="#1F2224" />
    </svg>
  );
}

function MenuIconSticker() {
  return (
    <svg viewBox="0 0 24 24" className="w-[19px] h-[19px] shrink-0" aria-hidden="true">
      <path
        d="M12 2.75a9.25 9.25 0 0 0 0 18.5h1.85a2 2 0 0 0 1.42-.59l5.39-5.39a2 2 0 0 0 .59-1.42V12A9.25 9.25 0 0 0 12 2.75Z"
        fill="#00D98B"
      />
      <path d="M14.5 21.1V16a1.5 1.5 0 0 1 1.5-1.5h5.1" fill="#00A86B" />
      <path
        d="M12 8.2v7.6M8.2 12h7.6"
        stroke="#1F2224"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

const MENU_ITEMS: {
  id: ChatAttachmentMenuActionId;
  label: string;
  renderIcon: () => React.ReactNode;
}[] = [
  { id: 'document', label: 'Document', renderIcon: MenuIconDocument },
  { id: 'photos_videos', label: 'Photos & videos', renderIcon: MenuIconPhotosVideos },
  { id: 'camera', label: 'Camera', renderIcon: MenuIconCamera },
  { id: 'audio', label: 'Audio', renderIcon: MenuIconAudio },
  { id: 'contact', label: 'Contact', renderIcon: MenuIconContact },
  { id: 'poll', label: 'Poll', renderIcon: MenuIconPoll },
  { id: 'event', label: 'Event', renderIcon: MenuIconEvent },
  { id: 'sticker', label: 'New sticker', renderIcon: MenuIconSticker },
];

export function ChatAttachmentPopup({
  open,
  onClose,
  onSelectAction,
}: {
  open: boolean;
  onClose: () => void;
  onSelectAction: (action: ChatAttachmentMenuActionId) => void;
}) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <div className="fixed inset-0 z-30" aria-hidden="true" onClick={onClose} />
          <motion.div
            role="menu"
            aria-label="Chat attachments menu"
            data-testid="chat-attachment-popup"
            initial={{ opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.93, y: 8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: 'bottom left' }}
            className="absolute bottom-full left-0 mb-2.5 z-40 w-[216px] rounded-[20px] bg-[#222526] border border-white/[0.08] p-2 shadow-[0_14px_38px_rgba(0,0,0,0.48)] select-none"
          >
            <div className="flex flex-col gap-0.5">
              {MENU_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  onClick={() => onSelectAction(item.id)}
                  className="w-full flex items-center gap-3.5 px-3 py-2.5 rounded-[12px] text-left text-[14.5px] font-normal tracking-[-0.005em] text-[#F2F4F5] hover:bg-[#35383A] focus-visible:bg-[#35383A] focus-visible:outline-none active:bg-[#3D4144] transition-colors cursor-pointer"
                >
                  {item.renderIcon()}
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

export function PendingAttachmentPreviewBar({
  attachment,
  attachments,
  onClear,
  onRemoveAt,
  onAddMore,
}: {
  attachment?: PendingChatAttachment;
  attachments?: PendingChatAttachment[];
  onClear: () => void;
  onRemoveAt?: (index: number) => void;
  onAddMore?: () => void;
}) {
  const list = attachments && attachments.length > 0 ? attachments : attachment ? [attachment] : [];
  if (list.length === 0) return null;

  const isMultiImage =
    list.length > 1 &&
    list.every(
      (item) => (item.type === 'image' || item.type === 'camera') && item.url?.startsWith('data:image/')
    );

  if (isMultiImage) {
    return (
      <div className="px-3 py-2.5 rounded-2xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#17191C] dark:text-[#F5F6F8]">
            {list.length} photos ready to send
          </span>
          <div className="flex items-center gap-2">
            {onAddMore && list.length < MAX_MULTI_IMAGES_PER_SEND && (
              <button
                type="button"
                onClick={onAddMore}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] hover:underline"
              >
                <Plus className="w-3 h-3" />
                <span>Add more</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClear}
              className="text-[11px] font-medium text-[#858B95] hover:text-red-500 transition-colors"
            >
              Clear all
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 landscape-scroll-rail">
          {list.map((item, idx) => (
            <div
              key={item.id || `${item.name}-${idx}`}
              className="relative w-14 h-14 rounded-xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] shrink-0"
            >
              <img
                src={item.url}
                alt={item.name}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => (onRemoveAt ? onRemoveAt(idx) : onClear())}
                aria-label={`Remove ${item.name}`}
                className="absolute top-0.5 right-0.5 w-4.5 h-4.5 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-red-600 transition-colors"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const single = list[0];
  const canAddMoreImages =
    Boolean(onAddMore) && (single.type === 'image' || single.type === 'camera');

  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-2xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A]">
      <div className="flex items-center gap-2.5 min-w-0">
        {single.url &&
        (single.type === 'image' || single.type === 'camera') &&
        single.url.startsWith('data:image/') ? (
          <img
            src={single.url}
            alt={single.name}
            className="w-10 h-10 rounded-lg object-cover border border-[#E9EBEF] dark:border-[#30333A] shrink-0"
          />
        ) : (
          <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
            {single.type === 'video' ? (
              <Film className="w-4 h-4" />
            ) : single.type === 'audio' ? (
              <FileAudio className="w-4 h-4" />
            ) : single.type === 'image' || single.type === 'camera' ? (
              <ImageIcon className="w-4 h-4" />
            ) : (
              <FileText className="w-4 h-4" />
            )}
          </div>
        )}
        <div className="min-w-0">
          <div className="text-xs font-medium truncate">{single.name}</div>
          <div className="text-[11px] text-[#858B95]">
            {single.type === 'camera'
              ? 'Captured photo ready to send'
              : single.type === 'image'
              ? 'Image ready to send'
              : single.type === 'video'
              ? `Video ready${single.sizeBytes ? ` · ${formatBytesSize(single.sizeBytes)}` : ''}`
              : single.type === 'audio'
              ? `Audio ready${single.sizeBytes ? ` · ${formatBytesSize(single.sizeBytes)}` : ''}`
              : `Document ready${single.sizeBytes ? ` · ${formatBytesSize(single.sizeBytes)}` : ''}`}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {canAddMoreImages && (
          <button
            type="button"
            onClick={onAddMore}
            aria-label="Add more photos"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-medium hover:opacity-85 transition-opacity"
          >
            <Plus className="w-3 h-3" />
            <span className="hidden sm:inline">Add</span>
          </button>
        )}
        <button
          type="button"
          onClick={onClear}
          aria-label="Remove attachment"
          className="p-1.5 rounded-lg text-[#858B95] hover:text-red-500"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export function ChatAttachmentModalsAndPickers({
  menuOpen,
  onCloseMenu,
  onStageAttachment,
  onStageAttachments,
  onSendImmediate,
  onAttachmentError,
  availableContacts,
  defaultEventLocation,
  userUid,
  notifyToast,
  mediaPickerTriggerRef,
}: {
  menuOpen: boolean;
  onCloseMenu: () => void;
  onStageAttachment: (att: PendingChatAttachment) => void;
  onStageAttachments?: (atts: PendingChatAttachment[]) => void;
  onSendImmediate: (params: SendRichAttachmentParams) => Promise<void>;
  onAttachmentError: (msg: string | null) => void;
  availableContacts: { id: string; name: string; org?: string; phone: string; email?: string }[];
  defaultEventLocation?: string;
  userUid?: string | null;
  notifyToast: (type: 'success' | 'error' | 'info', message: string) => void;
  mediaPickerTriggerRef?: React.MutableRefObject<(() => void) | null>;
}) {
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const cameraFallbackInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const stickerInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [audioModalOpen, setAudioModalOpen] = useState(false);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [stickerModalOpen, setStickerModalOpen] = useState(false);

  // Camera state
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(null);

  // Audio recording state
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartedAtRef = useRef<number>(0);
  const recordSecondsRef = useRef<number>(0);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [audioRecorderError, setAudioRecorderError] = useState<string | null>(null);
  const [recordedAudioDataUrl, setRecordedAudioDataUrl] = useState<string | null>(null);
  const [recordedAudioName, setRecordedAudioName] = useState('voice-note-0-01.webm');

  // Contact state
  const [contactSearch, setContactSearch] = useState('');
  const [contactTab, setContactTab] = useState<'directory' | 'custom'>('directory');
  const [customContactName, setCustomContactName] = useState('');
  const [customContactOrg, setCustomContactOrg] = useState('');
  const [customContactPhone, setCustomContactPhone] = useState('');
  const [customContactEmail, setCustomContactEmail] = useState('');

  // Poll state
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollAllowMultiple, setPollAllowMultiple] = useState(true);
  const [submittingRich, setSubmittingRich] = useState(false);

  // Event state
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [eventTime, setEventTime] = useState('10:00');
  const [eventLocation, setEventLocation] = useState(defaultEventLocation || '');
  const [eventNotes, setEventNotes] = useState('');

  // Sticker state (scoped per signed-in user UID and persisted across sign-out/sign-in)
  const [customStickers, setCustomStickers] = useState<StickerAttachmentPayload[]>(() =>
    readCustomStickers(userUid)
  );

  useEffect(() => {
    setCustomStickers(readCustomStickers(userUid));
  }, [userUid]);

  // Stop live camera stream helper
  const stopCameraStream = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  };

  useEffect(() => {
    if (!cameraModalOpen) {
      stopCameraStream();
      setCapturedPhotoUrl(null);
      setCameraError(null);
      return;
    }
    let cancelled = false;
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Live camera preview is unavailable here. Use Upload / Device Camera below.');
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        mediaStreamRef.current = stream;
        if (videoPreviewRef.current) {
          videoPreviewRef.current.srcObject = stream;
          void videoPreviewRef.current.play().catch(() => {});
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCameraError(
            'Camera permission declined or no webcam detected. Choose or snap a photo from your device instead.'
          );
        }
      });

    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [cameraModalOpen]);

  // Cleanup audio recorder on close
  const stopAudioRecording = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingAudio(false);
  };

  useEffect(() => {
    if (!audioModalOpen) {
      stopAudioRecording();
      setRecordedAudioDataUrl(null);
      setRecordSeconds(0);
      setAudioRecorderError(null);
    }
  }, [audioModalOpen]);

  const handleMenuSelect = (action: ChatAttachmentMenuActionId) => {
    onCloseMenu();
    onAttachmentError(null);
    switch (action) {
      case 'document':
        docInputRef.current?.click();
        break;
      case 'photos_videos':
        mediaInputRef.current?.click();
        break;
      case 'camera':
        setCameraModalOpen(true);
        break;
      case 'audio':
        setAudioModalOpen(true);
        break;
      case 'contact':
        setContactSearch('');
        setContactModalOpen(true);
        break;
      case 'poll':
        setPollQuestion('');
        setPollOptions(['', '']);
        setPollAllowMultiple(true);
        setPollModalOpen(true);
        break;
      case 'event':
        setEventTitle('');
        setEventDate(new Date().toISOString().slice(0, 10));
        setEventTime('10:00');
        setEventLocation(defaultEventLocation || '');
        setEventNotes('');
        setEventModalOpen(true);
        break;
      case 'sticker':
        setStickerModalOpen(true);
        break;
    }
  };

  const handleDocumentPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onAttachmentError(null);
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    try {
      if (file.size <= 120_000) {
        const dataUrl = await readFileAsDataUrl(file);
        if (dataUrl.length <= MAX_CHAT_MEDIA_DATA_URL_CHARS) {
          onStageAttachment({
            name: file.name,
            type: isPdf ? 'pdf' : 'document',
            url: dataUrl,
            sizeBytes: file.size,
            mime: file.type,
          });
          return;
        }
      }
      const metaUrl = serializeChatAttachmentPayload({
        kind: 'filemeta',
        mediaType: 'document',
        name: file.name,
        sizeBytes: file.size,
        mime: file.type || (isPdf ? 'application/pdf' : 'application/octet-stream'),
      });
      onStageAttachment({
        name: file.name,
        type: isPdf ? 'pdf' : 'document',
        url: metaUrl,
        sizeBytes: file.size,
        mime: file.type,
      });
    } catch (err) {
      onAttachmentError(err instanceof Error ? err.message : 'Unable to attach document.');
    }
  };

  useEffect(() => {
    if (mediaPickerTriggerRef) {
      mediaPickerTriggerRef.current = () => mediaInputRef.current?.click();
      return () => {
        mediaPickerTriggerRef.current = null;
      };
    }
    return undefined;
  }, [mediaPickerTriggerRef]);

  const handlePhotoOrVideoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    onAttachmentError(null);

    const firstFile = files[0];
    if (firstFile.type.startsWith('video/')) {
      try {
        const { posterUrl, durationSec } = await extractVideoPoster(firstFile);
        if (firstFile.size <= 120_000) {
          const dataUrl = await readFileAsDataUrl(firstFile);
          if (dataUrl.length <= MAX_CHAT_MEDIA_DATA_URL_CHARS) {
            onStageAttachment({
              id: `att-${Date.now()}-0`,
              name: firstFile.name,
              type: 'video',
              url: dataUrl,
              sizeBytes: firstFile.size,
              mime: firstFile.type,
            });
            return;
          }
        }
        const metaUrl = serializeChatAttachmentPayload({
          kind: 'filemeta',
          mediaType: 'video',
          name: firstFile.name,
          sizeBytes: firstFile.size,
          mime: firstFile.type,
          durationSec,
          posterUrl,
        });
        onStageAttachment({
          id: `att-${Date.now()}-0`,
          name: firstFile.name,
          type: 'video',
          url: metaUrl,
          sizeBytes: firstFile.size,
          mime: firstFile.type,
        });
      } catch (err) {
        onAttachmentError(err instanceof Error ? err.message : 'Unable to attach video.');
      }
      return;
    }

    const imageFiles = files.filter((f) => f.type.startsWith('image/')).slice(0, MAX_MULTI_IMAGES_PER_SEND);
    if (imageFiles.length === 0) {
      onAttachmentError('Please select valid image or video files.');
      return;
    }
    if (files.length > MAX_MULTI_IMAGES_PER_SEND) {
      onAttachmentError(`Up to ${MAX_MULTI_IMAGES_PER_SEND} photos can be sent at once.`);
    }

    const staged: PendingChatAttachment[] = [];
    for (let i = 0; i < imageFiles.length; i++) {
      const file = imageFiles[i];
      try {
        const dataUrl = await compressChatImageFile(file);
        staged.push({
          id: `att-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          type: 'image',
          url: dataUrl,
          sizeBytes: file.size,
          mime: file.type,
        });
      } catch (err) {
        onAttachmentError(
          err instanceof Error ? err.message : `Unable to attach "${file.name}".`
        );
      }
    }

    if (staged.length === 0) return;
    if (onStageAttachments) {
      onStageAttachments(staged);
    } else {
      onStageAttachment(staged[0]);
    }
  };

  const handleCameraSnapshot = () => {
    const video = videoPreviewRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const maxDim = 880;
    const scale = Math.min(1, maxDim / Math.max(1, video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    setCapturedPhotoUrl(dataUrl);
  };

  const handleCameraFallbackFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressChatImageFile(file);
      setCapturedPhotoUrl(dataUrl);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Unable to process photo.');
    }
  };

  const handleStartAudioRecording = async () => {
    setAudioRecorderError(null);
    setRecordedAudioDataUrl(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      setAudioRecorderError('Microphone recording is unavailable here. Upload an audio file below instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      const mimeType = pickSupportedAudioMimeType();
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, {
          audioBitsPerSecond: VOICE_NOTE_AUDIO_BITRATE,
          ...(mimeType ? { mimeType } : {}),
        });
      } catch {
        recorder = new MediaRecorder(stream);
      }
      const resolvedMime = recorder.mimeType || mimeType || 'audio/webm';
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const elapsed = Math.max(
          1,
          Math.round(
            Math.max(
              recordSecondsRef.current,
              recordStartedAtRef.current > 0
                ? (Date.now() - recordStartedAtRef.current) / 1000
                : 1
            )
          )
        );
        const blob = new Blob(audioChunksRef.current, { type: resolvedMime });
        if (blob.size < 120) {
          setAudioRecorderError('Recording was too short. Please speak for at least 1 second.');
          return;
        }
        const dataUrl = await readFileAsDataUrl(blob);
        if (dataUrl.length <= MAX_CHAT_VOICE_DATA_URL_CHARS) {
          setRecordedAudioDataUrl(dataUrl);
          setRecordedAudioName(buildVoiceNoteFilename(elapsed, resolvedMime));
        } else {
          setAudioRecorderError(
            `Voice clip exceeded inline size limit. Record a shorter clip under ${MAX_VOICE_NOTE_SECONDS} seconds.`
          );
        }
      };
      mediaRecorderRef.current = recorder;
      recordStartedAtRef.current = Date.now();
      recordSecondsRef.current = 0;
      recorder.start(250);
      setRecordSeconds(0);
      setIsRecordingAudio(true);
      recordTimerRef.current = window.setInterval(() => {
        const next = Math.min(
          MAX_VOICE_NOTE_SECONDS,
          Math.floor((Date.now() - recordStartedAtRef.current) / 1000)
        );
        recordSecondsRef.current = next;
        setRecordSeconds(next);
        if (next >= MAX_VOICE_NOTE_SECONDS) {
          stopAudioRecording();
        }
      }, 250);
    } catch {
      setAudioRecorderError('Microphone permission denied or unavailable. Choose an audio file below instead.');
    }
  };

  const handleAudioFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size <= 130_000) {
        const dataUrl = await readFileAsDataUrl(file);
        if (dataUrl.length <= MAX_CHAT_MEDIA_DATA_URL_CHARS) {
          onStageAttachment({
            name: file.name,
            type: 'audio',
            url: dataUrl,
            sizeBytes: file.size,
            mime: file.type,
          });
          setAudioModalOpen(false);
          return;
        }
      }
      const metaUrl = serializeChatAttachmentPayload({
        kind: 'filemeta',
        mediaType: 'audio',
        name: file.name,
        sizeBytes: file.size,
        mime: file.type || 'audio/mpeg',
      });
      onStageAttachment({
        name: file.name,
        type: 'audio',
        url: metaUrl,
        sizeBytes: file.size,
        mime: file.type,
      });
      setAudioModalOpen(false);
    } catch (err) {
      setAudioRecorderError(err instanceof Error ? err.message : 'Unable to attach audio file.');
    }
  };

  const handleSendContact = async (c: {
    name: string;
    phone: string;
    org?: string;
    email?: string;
  }) => {
    if (!c.name.trim() || !c.phone.trim() || submittingRich) return;
    setSubmittingRich(true);
    try {
      const payloadUrl = serializeChatAttachmentPayload({
        kind: 'contact',
        name: c.name.trim(),
        phone: c.phone.trim(),
        org: c.org?.trim() || undefined,
        email: c.email?.trim() || undefined,
      });
      await onSendImmediate({
        text: `Contact: ${c.name.trim()} (${c.phone.trim()})`,
        attachmentName: `${c.name.trim()}.vcf`,
        attachmentType: 'contact',
        attachmentUrl: payloadUrl,
      });
      setContactModalOpen(false);
      setCustomContactName('');
      setCustomContactOrg('');
      setCustomContactPhone('');
      setCustomContactEmail('');
    } finally {
      setSubmittingRich(false);
    }
  };

  const handleSendPoll = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = pollQuestion.trim();
    const opts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!q || opts.length < 2 || submittingRich) return;
    setSubmittingRich(true);
    try {
      const payloadUrl = serializeChatAttachmentPayload({
        kind: 'poll',
        question: q,
        options: opts,
        allowMultiple: pollAllowMultiple,
      });
      await onSendImmediate({
        text: `Poll: ${q}`,
        attachmentName: q.slice(0, 60),
        attachmentType: 'poll',
        attachmentUrl: payloadUrl,
      });
      setPollModalOpen(false);
    } finally {
      setSubmittingRich(false);
    }
  };

  const handleSendEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = eventTitle.trim();
    if (!title || !eventDate || submittingRich) return;
    setSubmittingRich(true);
    try {
      const payloadUrl = serializeChatAttachmentPayload({
        kind: 'event',
        title,
        date: eventDate,
        time: eventTime || undefined,
        location: eventLocation.trim() || undefined,
        notes: eventNotes.trim() || undefined,
      });
      await onSendImmediate({
        text: `Event: ${title} (${eventDate}${eventTime ? ` · ${eventTime}` : ''})`,
        attachmentName: title.slice(0, 60),
        attachmentType: 'event',
        attachmentUrl: payloadUrl,
      });
      setEventModalOpen(false);
    } finally {
      setSubmittingRich(false);
    }
  };

  const handleSendSticker = async (sticker: StickerAttachmentPayload) => {
    if (submittingRich) return;
    setSubmittingRich(true);
    try {
      const payloadUrl = serializeChatAttachmentPayload(sticker);
      await onSendImmediate({
        text: `${sticker.emoji ? `${sticker.emoji} ` : ''}${sticker.label}`,
        attachmentName: sticker.label,
        attachmentType: 'sticker',
        attachmentUrl: payloadUrl,
      });
      setStickerModalOpen(false);
    } finally {
      setSubmittingRich(false);
    }
  };

  const handleCreateCustomSticker = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const imageUrl = await compressStickerImageFile(file);
      const created: StickerAttachmentPayload = {
        kind: 'sticker',
        id: `custom-${Date.now()}`,
        label: file.name.replace(/\.[^.]+$/, '').slice(0, 24) || 'Custom Sticker',
        imageUrl,
      };
      const updated = [created, ...customStickers].slice(0, 12);
      setCustomStickers(updated);
      saveCustomStickers(updated, userUid);
      notifyToast('success', 'Custom sticker saved.');
    } catch (err) {
      notifyToast('error', err instanceof Error ? err.message : 'Unable to create sticker.');
    }
  };

  const filteredContacts = availableContacts.filter((c) => {
    const q = contactSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      (c.org || '').toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      (c.email || '').toLowerCase().includes(q)
    );
  });

  return (
    <>
      <ChatAttachmentPopup
        open={menuOpen}
        onClose={onCloseMenu}
        onSelectAction={handleMenuSelect}
      />

      {/* Hidden File Pickers */}
      <input
        ref={docInputRef}
        type="file"
        accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip"
        onChange={(e) => void handleDocumentPick(e)}
        className="hidden"
      />
      <input
        ref={mediaInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        onChange={(e) => void handlePhotoOrVideoPick(e)}
        className="hidden"
      />
      <input
        ref={cameraFallbackInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handleCameraFallbackFile(e)}
        className="hidden"
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*"
        onChange={(e) => void handleAudioFilePick(e)}
        className="hidden"
      />
      <input
        ref={stickerInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleCreateCustomSticker(e)}
        className="hidden"
      />

      {/* 3. Camera Modal */}
      <Modal
        open={cameraModalOpen}
        onClose={() => setCameraModalOpen(false)}
        title="Camera"
        subtitle="Capture a photo directly or choose one from your device."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          {capturedPhotoUrl ? (
            <div className="rounded-2xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] bg-black/5">
              <img
                src={capturedPhotoUrl}
                alt="Captured camera preview"
                className="w-full max-h-72 object-contain mx-auto"
              />
            </div>
          ) : cameraError ? (
            <div className="rounded-2xl border border-dashed border-[#D6DBE3] dark:border-[#30333A] p-6 text-center space-y-3 bg-[#F7F8FA] dark:bg-[#101114]">
              <Camera className="w-9 h-9 mx-auto text-[#FF2E74]" />
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">{cameraError}</p>
              <button
                type="button"
                onClick={() => cameraFallbackInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Choose / Capture Photo</span>
              </button>
            </div>
          ) : (
            <div className="rounded-2xl overflow-hidden bg-black relative">
              <video
                ref={videoPreviewRef}
                playsInline
                muted
                className="w-full max-h-72 object-cover"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => cameraFallbackInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Photo</span>
            </button>

            <div className="flex items-center gap-2">
              {capturedPhotoUrl ? (
                <>
                  <button
                    type="button"
                    onClick={() => setCapturedPhotoUrl(null)}
                    className="px-3.5 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                  >
                    Retake
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onStageAttachment({
                        name: `camera-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.jpg`,
                        type: 'camera',
                        url: capturedPhotoUrl,
                      });
                      setCameraModalOpen(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Attach Photo</span>
                  </button>
                </>
              ) : (
                !cameraError && (
                  <button
                    type="button"
                    onClick={handleCameraSnapshot}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#FF2E74] text-white"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Snap Photo</span>
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      </Modal>

      {/* 4. Audio Modal */}
      <Modal
        open={audioModalOpen}
        onClose={() => setAudioModalOpen(false)}
        title="Share Audio"
        subtitle="Record a quick voice clip or attach an audio file."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Mic className={`w-4 h-4 ${isRecordingAudio ? 'text-red-500 animate-pulse' : 'text-[#FA6533]'}`} />
                <span>Voice Recording</span>
              </div>
              <span className="text-xs font-mono-num text-[#858B95]">
                {formatDurationSeconds(recordSeconds) || '0:00'} / {formatDurationSeconds(MAX_VOICE_NOTE_SECONDS)}
              </span>
            </div>

            {audioRecorderError && (
              <p className="text-xs text-red-600 dark:text-red-400">{audioRecorderError}</p>
            )}

            {recordedAudioDataUrl ? (
              <div className="space-y-2.5">
                <audio controls src={recordedAudioDataUrl} className="w-full h-9" />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRecordedAudioDataUrl(null)}
                    className="px-3 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onStageAttachment({
                        name: recordedAudioName,
                        type: 'audio',
                        url: recordedAudioDataUrl,
                      });
                      setAudioModalOpen(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Attach Audio</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                {isRecordingAudio ? (
                  <button
                    type="button"
                    onClick={stopAudioRecording}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-red-600 text-white"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Stop Recording</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleStartAudioRecording()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#FA6533] text-white"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>Record Voice Clip</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-xs text-[#858B95]">Or select an MP3 / WAV / M4A file:</span>
            <button
              type="button"
              onClick={() => audioInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
            >
              <FileAudio className="w-3.5 h-3.5 text-[#FA6533]" />
              <span>Browse Audio File</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* 5. Contact Modal */}
      <Modal
        open={contactModalOpen}
        onClose={() => setContactModalOpen(false)}
        title="Share Contact"
        subtitle="Send a wholesale shop, dispatch, or custom contact card."
        maxWidth="max-w-md"
      >
        <div className="space-y-3.5">
          <LiquidSegmentedControl<'directory' | 'custom'>
            value={contactTab}
            onChange={setContactTab}
            size="sm"
            ariaLabel="Contact source"
            options={[
              { id: 'directory', label: `Directory (${availableContacts.length})` },
              { id: 'custom', label: 'Custom Contact' },
            ]}
          />

          {contactTab === 'directory' ? (
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#858B95] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={contactSearch}
                  onChange={(e) => setContactSearch(e.target.value)}
                  placeholder="Search contacts..."
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                />
              </div>
              <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                {filteredContacts.length === 0 ? (
                  <p className="text-xs text-[#858B95] py-4 text-center">
                    No directory contacts matched. Switch to Custom Contact to enter details.
                  </p>
                ) : (
                  filteredContacts.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      disabled={submittingRich}
                      onClick={() => void handleSendContact(c)}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] hover:border-[#009DE2] bg-white dark:bg-[#101114] text-left transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{c.name}</div>
                        <div className="text-[11px] text-[#858B95] truncate">
                          {c.org ? `${c.org} · ` : ''}
                          {c.phone}
                        </div>
                      </div>
                      <Send className="w-3.5 h-3.5 text-[#009DE2] shrink-0" />
                    </button>
                  ))
                )}
              </div>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendContact({
                  name: customContactName,
                  org: customContactOrg,
                  phone: customContactPhone,
                  email: customContactEmail,
                });
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={customContactName}
                  onChange={(e) => setCustomContactName(e.target.value)}
                  placeholder="e.g. Rajesh Nair"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-[#858B95] mb-1">Phone Number *</label>
                  <input
                    type="tel"
                    required
                    value={customContactPhone}
                    onChange={(e) => setCustomContactPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#858B95] mb-1">Role / Shop</label>
                  <input
                    type="text"
                    value={customContactOrg}
                    onChange={(e) => setCustomContactOrg(e.target.value)}
                    placeholder="Dispatch Supervisor"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Email (optional)</label>
                <input
                  type="email"
                  value={customContactEmail}
                  onChange={(e) => setCustomContactEmail(e.target.value)}
                  placeholder="contact@example.com"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setContactModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingRich || !customContactName.trim() || !customContactPhone.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#009DE2] text-white disabled:opacity-50"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Send Contact</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </Modal>

      {/* 6. Poll Modal */}
      <Modal
        open={pollModalOpen}
        onClose={() => setPollModalOpen(false)}
        title="Create Poll"
        subtitle="Ask a quick question with clickable live voting options."
        maxWidth="max-w-md"
      >
        <form onSubmit={(e) => void handleSendPoll(e)} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Question *</label>
            <input
              type="text"
              required
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value.slice(0, 140))}
              placeholder="e.g. Preferred delivery window tomorrow?"
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#858B95]">Options (2–5) *</label>
            {pollOptions.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  required={idx < 2}
                  value={opt}
                  onChange={(e) =>
                    setPollOptions((prev) =>
                      prev.map((v, i) => (i === idx ? e.target.value.slice(0, 80) : v))
                    )
                  }
                  placeholder={`Option ${idx + 1}`}
                  className="flex-1 px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                />
                {pollOptions.length > 2 && (
                  <button
                    type="button"
                    aria-label={`Remove option ${idx + 1}`}
                    onClick={() => setPollOptions((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-2 rounded-lg text-[#858B95] hover:text-red-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
            {pollOptions.length < 5 && (
              <button
                type="button"
                onClick={() => setPollOptions((prev) => [...prev, ''])}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add option</span>
              </button>
            )}
          </div>

          <label className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[#F7F8FA] dark:bg-[#101114] border border-[#E9EBEF] dark:border-[#30333A] cursor-pointer">
            <span className="text-xs font-medium">Allow multiple answers</span>
            <input
              type="checkbox"
              checked={pollAllowMultiple}
              onChange={(e) => setPollAllowMultiple(e.target.checked)}
              className="rounded"
            />
          </label>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setPollModalOpen(false)}
              className="px-4 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                submittingRich ||
                !pollQuestion.trim() ||
                pollOptions.filter((o) => o.trim()).length < 2
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#FFBC38] text-[#17191C] disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send Poll</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* 7. Event Modal */}
      <Modal
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        title="Create Event"
        subtitle="Schedule a delivery visit, stock inspection, or payment meetup."
        maxWidth="max-w-md"
      >
        <form onSubmit={(e) => void handleSendEvent(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Event Name *</label>
            <input
              type="text"
              required
              value={eventTitle}
              onChange={(e) => setEventTitle(e.target.value.slice(0, 100))}
              placeholder="e.g. Wholesale Restock & Audit Visit"
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Date *</label>
              <input
                type="date"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Time</label>
              <input
                type="time"
                value={eventTime}
                onChange={(e) => setEventTime(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Location</label>
            <input
              type="text"
              value={eventLocation}
              onChange={(e) => setEventLocation(e.target.value.slice(0, 140))}
              placeholder="Chakkaraparambu Road, Cochin"
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Notes (optional)</label>
            <textarea
              rows={2}
              value={eventNotes}
              onChange={(e) => setEventNotes(e.target.value.slice(0, 240))}
              placeholder="Bring monthly invoice ledger or delivery confirmation..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] resize-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEventModalOpen(false)}
              className="px-4 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingRich || !eventTitle.trim() || !eventDate}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#FF2E74] text-white disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send Event</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* 8. New Sticker Modal */}
      <Modal
        open={stickerModalOpen}
        onClose={() => setStickerModalOpen(false)}
        title="New Sticker"
        subtitle="Pick a wholesale sticker to send immediately or upload your own."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#858B95] uppercase tracking-wider">
              Quick Stickers
            </span>
            <button
              type="button"
              onClick={() => stickerInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#00D98B] text-[#111827] hover:opacity-95"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create from Image</span>
            </button>
          </div>

          {customStickers.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[#858B95]">Your Custom Stickers</div>
              <div className="grid grid-cols-3 gap-2">
                {customStickers.map((stk) => (
                  <button
                    key={stk.id}
                    type="button"
                    disabled={submittingRich}
                    onClick={() => void handleSendSticker(stk)}
                    className="p-2 rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114] hover:border-[#00D98B] flex flex-col items-center gap-1 transition-colors"
                  >
                    {stk.imageUrl && (
                      <img
                        src={stk.imageUrl}
                        alt={stk.label}
                        className="w-16 h-16 object-contain rounded-xl"
                      />
                    )}
                    <span className="text-[11px] font-medium truncate w-full text-center">
                      {stk.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {PRESET_WHOLESALE_STICKERS.map((stk) => (
              <button
                key={stk.id}
                type="button"
                disabled={submittingRich}
                onClick={() => void handleSendSticker(stk)}
                className="p-2.5 rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114] hover:border-[#00D98B] flex flex-col items-center gap-1.5 transition-all hover:scale-[1.03]"
              >
                <span
                  className="w-11 h-11 rounded-2xl flex items-center justify-center text-2xl"
                  style={{ backgroundColor: `${stk.accent || '#00D98B'}20` }}
                >
                  {stk.emoji}
                </span>
                <span className="text-[11px] font-semibold text-center leading-tight">
                  {stk.label}
                </span>
              </button>
            ))}
          </div>
        </div>
      </Modal>
    </>
  );
}
