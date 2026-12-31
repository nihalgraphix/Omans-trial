import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowUp,
  Ban,
  Bell,
  Bookmark,
  Check,
  CheckCheck,
  CheckSquare,
  ChevronDown,
  Clock,
  Copy,
  Download,
  Edit3,
  FileText,
  Flag,
  FolderCheck,
  FolderOpen,
  Info,
  ListFilter,
  Mail,
  MapPin,
  Megaphone,
  MessageSquare,
  MessageSquareText,
  Mic,
  MoreHorizontal,
  Package,
  Paperclip,
  Pencil,
  Phone,
  Pin,
  PinOff,
  Plus,
  Receipt,
  Reply,
  Search,
  Settings,
  Smile,
  Trash2,
  UserCheck,
  UserPlus,
  UserRound,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AppNotification,
  ChatAttachmentType,
  ChatMessage,
  Conversation,
  Order,
  PaymentRecord,
  ShopLedgerEntry,
  SiteSettings,
  UserProfile,
} from '../../types';
import {
  ADMIN_TEAM_ASSIGNEES,
  buildShopActivityFeed,
  computeAdminThreadFilterCounts,
  filterAndSortAdminConversations,
  filterChatMessages,
  formatCompactChatTime,
  formatMessageFooterTime,
  formatRelativeContactTime,
  getEmojiReactionEntries,
  groupMessagesByDate,
  parseMessageTextSegments,
  QUICK_REACTION_EMOJIS,
  type AdminThreadFilter,
  type ChatMessageFilter,
} from '../../utils/chatUtils';
import { buildChronologicalLedger, formatCurrency } from '../../utils/accounting';
import { resolveOrderCoordinates } from '../../utils/mapLocation';
import { OrderDeliveryRouteMap } from '../maps/DetailedMapViews';
import { Modal, UserAvatar } from '../ui/Primitives';
import { ConfirmDeleteModal } from '../ui/ConfirmDeleteModal';
import {
  ChatAttachmentModalsAndPickers,
  PendingAttachmentPreviewBar,
  type PendingChatAttachment,
  type SendRichAttachmentParams,
} from '../chat/ChatAttachmentMenu';
import {
  ChatAttachmentMessageContent,
  shouldRenderFallbackMessageText,
} from '../chat/ChatAttachmentMessageContent';
import {
  InlineVoiceRecorderBar,
  type VoiceNotePayload,
} from '../chat/InlineVoiceRecorder';
import { HoldableMessageWrapper } from '../chat/HoldableMessageWrapper';
import { MessageActionPanel } from '../chat/MessageActionPanel';
import { MultiSelectActionBar } from '../chat/MultiSelectActionBar';
import {
  BroadcastImagesPicker,
  type BroadcastImageItem,
} from '../chat/BroadcastImagesPicker';
import {
  buildMultiMessageCopyText,
  collectDownloadableMedia,
  computeOutgoingChatPayloads,
  getChatDownloadFilename,
  getDeletableSelectedMessages,
  MAX_MULTI_IMAGES_PER_SEND,
  toggleMessageSelection,
  triggerMediaDownload,
  type ChatAttachmentInput,
} from '../../utils/chatActions';
import { resolveEffectiveAvatarUrl } from '../../utils/profileUtils';
import { AnimatedSelect } from '../ui/AnimatedSelect';

export interface AdminMessagesDeskProps {
  currentUser: UserProfile | null;
  settings: SiteSettings;
  shops: UserProfile[];
  orders: Order[];
  payments: PaymentRecord[];
  shopLedgers: ShopLedgerEntry[];
  notifications: AppNotification[];
  conversations: Conversation[];
  messagesByConversation: Record<string, ChatMessage[]>;
  initialShopId?: string | null;
  onBack?: () => void;
  onNavigate?: (tab: string) => void;
  onOpenLedger?: (shopId: string) => void;
  onChatThreadOpenChange?: (isOpen: boolean) => void;
  sendChatMessage: (params: {
    shopId: string;
    shopName: string;
    text: string;
    orderNumber?: string;
    attachmentName?: string;
    attachmentType?: ChatAttachmentType;
    attachmentUrl?: string;
    replyToId?: string;
    replyToSender?: string;
    replyToText?: string;
  }) => Promise<void>;
  editChatMessage: (shopId: string, messageId: string, newText: string) => Promise<void>;
  deleteChatMessage: (shopId: string, messageId: string) => Promise<void>;
  togglePinChatMessage: (shopId: string, messageId: string, pinned: boolean) => Promise<void>;
  toggleReactChatMessage: (shopId: string, messageId: string, emoji: string) => Promise<void>;
  votePollOption: (
    shopId: string,
    messageId: string,
    optionIndex: number,
    allowMultiple: boolean
  ) => Promise<void>;
  broadcastChatMessage: (params: {
    shopIds: string[];
    text: string;
    attachments?: ChatAttachmentInput[];
  }) => Promise<number>;
  markConversationRead: (shopId: string) => Promise<void>;
  updateConversationMeta: (
    shopId: string,
    patch: Partial<
      Pick<
        Conversation,
        | 'status'
        | 'assignedToName'
        | 'bookmarked'
        | 'mutedByAdmin'
        | 'flagged'
        | 'flagReason'
        | 'blocked'
        | 'adminNote'
      >
    >
  ) => Promise<void>;
  subscribeToConversation: (shopId: string) => void;
  notifyToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

const THREAD_FILTER_OPTIONS: { key: AdminThreadFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'unread', label: 'Unread' },
  { key: 'closed', label: 'Closed' },
  { key: 'bookmarked', label: 'Bookmarked' },
  { key: 'blocked', label: 'Blocked' },
];

export function AdminMessagesDesk({
  currentUser,
  settings,
  shops,
  orders,
  payments,
  shopLedgers,
  notifications,
  conversations,
  messagesByConversation,
  initialShopId,
  onBack,
  onNavigate,
  onOpenLedger,
  onChatThreadOpenChange,
  sendChatMessage,
  editChatMessage,
  deleteChatMessage,
  togglePinChatMessage,
  toggleReactChatMessage,
  votePollOption,
  broadcastChatMessage,
  markConversationRead,
  updateConversationMeta,
  subscribeToConversation,
  notifyToast,
}: AdminMessagesDeskProps) {
  const [selectedShopId, setSelectedShopId] = useState<string>(() => {
    return initialShopId || conversations[0]?.shopId || shops[0]?.uid || '';
  });

  // Mobile responsive view control
  const [mobilePane, setMobilePane] = useState<'list' | 'chat'>(() =>
    initialShopId ? 'chat' : 'list'
  );
  const [inspectorOpenMobile, setInspectorOpenMobile] = useState(false);

  // Left pane filter & search
  const [threadFilter, setThreadFilter] = useState<AdminThreadFilter>('all');
  const [filterDropdownOpen, setFilterDropdownOpen] = useState(false);
  const [shopSearch, setShopSearch] = useState('');

  // Center pane search & category filter
  const [inThreadSearchOpen, setInThreadSearchOpen] = useState(false);
  const [messageSearch, setMessageSearch] = useState('');
  const [messageCategory, setMessageCategory] = useState<ChatMessageFilter>('all');
  const [assigneeMenuOpen, setAssigneeMenuOpen] = useState(false);

  // Composer state
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<PendingChatAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [voiceRecorderOpen, setVoiceRecorderOpen] = useState(false);
  const [sending, setSending] = useState(false);

  // Message interaction state
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState<string | null>(null);
  const [actionPanelMsg, setActionPanelMsg] = useState<ChatMessage | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<Set<string>>(() => new Set());
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [showPinnedList, setShowPinnedList] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [editingMsgText, setEditingMsgText] = useState('');
  const [savingMsgEdit, setSavingMsgEdit] = useState(false);
  const [deletingMsg, setDeletingMsg] = useState<ChatMessage | null>(null);

  // Right inspector state
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [showOpenOrdersPreview, setShowOpenOrdersPreview] = useState(false);
  const [showInspectorMap, setShowInspectorMap] = useState(false);
  const [flagModalOpen, setFlagModalOpen] = useState(false);
  const [flagReasonDraft, setFlagReasonDraft] = useState('');
  const [blockConfirmOpen, setBlockConfirmOpen] = useState(false);

  // Broadcast modal state
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastText, setBroadcastText] = useState('');
  const [broadcastImages, setBroadcastImages] = useState<BroadcastImageItem[]>([]);
  const [broadcastShopIds, setBroadcastShopIds] = useState<string[]>([]);
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  const streamEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const mediaPickerTriggerRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (initialShopId) {
      setSelectedShopId(initialShopId);
      setMobilePane('chat');
    }
  }, [initialShopId]);

  useEffect(() => {
    onChatThreadOpenChange?.(mobilePane === 'chat' && Boolean(selectedShopId));
  }, [mobilePane, selectedShopId, onChatThreadOpenChange]);

  useEffect(() => {
    return () => {
      onChatThreadOpenChange?.(false);
    };
  }, [onChatThreadOpenChange]);

  useEffect(() => {
    if (!selectedShopId && (conversations[0]?.shopId || shops[0]?.uid)) {
      setSelectedShopId(conversations[0]?.shopId || shops[0]?.uid || '');
    }
  }, [selectedShopId, conversations, shops]);

  const activeShop = useMemo(
    () => shops.find((s) => s.uid === selectedShopId),
    [shops, selectedShopId]
  );

  const activeConversation = useMemo(
    () => conversations.find((c) => c.shopId === selectedShopId),
    [conversations, selectedShopId]
  );

  // Reset per-thread transient UI state when switching conversations
  useEffect(() => {
    setReplyingTo(null);
    setReactionPickerMsgId(null);
    setActionPanelMsg(null);
    setSelectMode(false);
    setSelectedMsgIds(new Set());
    setAttachments([]);
    setShowPinnedList(false);
    setAssigneeMenuOpen(false);
    setAttachMenuOpen(false);
    setVoiceRecorderOpen(false);
    setEditingNote(false);
    setShowOpenOrdersPreview(false);
    setShowInspectorMap(false);
    setNoteDraft(activeConversation?.adminNote || '');
  }, [selectedShopId, activeConversation?.adminNote]);

  useEffect(() => {
    if (selectedShopId) {
      subscribeToConversation(selectedShopId);
    }
  }, [selectedShopId, subscribeToConversation]);

  const activeUnreadCount = activeConversation?.unreadByAdmin ?? 0;

  useEffect(() => {
    if (selectedShopId && activeUnreadCount > 0) {
      void markConversationRead(selectedShopId);
    }
  }, [selectedShopId, activeUnreadCount, markConversationRead]);

  const rawMessages = messagesByConversation[selectedShopId] ?? [];

  const pinnedMessages = useMemo(
    () => rawMessages.filter((m) => Boolean(m.pinned)),
    [rawMessages]
  );

  const filteredMessages = useMemo(
    () => filterChatMessages(rawMessages, { query: messageSearch, filter: messageCategory }),
    [rawMessages, messageSearch, messageCategory]
  );

  const groupedMessages = useMemo(
    () => groupMessagesByDate(filteredMessages),
    [filteredMessages]
  );

  useEffect(() => {
    if (!messageSearch.trim() && messageCategory === 'all') {
      streamEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [rawMessages.length, selectedShopId, messageSearch, messageCategory]);

  const filterCounts = useMemo(
    () => computeAdminThreadFilterCounts(shops, conversations),
    [shops, conversations]
  );

  const visibleShops = useMemo(
    () =>
      filterAndSortAdminConversations(shops, conversations, {
        query: shopSearch,
        filter: threadFilter,
      }),
    [shops, conversations, shopSearch, threadFilter]
  );

  const convByShop = useMemo(
    () => new Map(conversations.map((c) => [c.shopId, c])),
    [conversations]
  );

  const shopOrders = useMemo(
    () =>
      orders
        .filter((o) => o.shopId === selectedShopId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [orders, selectedShopId]
  );

  const openShopOrders = useMemo(
    () =>
      shopOrders.filter(
        (o) =>
          o.status === 'Pending' ||
          o.status === 'Approved' ||
          o.status === 'Amendment Requested'
      ),
    [shopOrders]
  );

  const ordersByNumber = useMemo(() => {
    const map: Record<string, Order> = {};
    orders.forEach((o) => {
      map[o.orderNumber] = o;
    });
    return map;
  }, [orders]);

  const activeLedgerSummary = useMemo(() => {
    if (!selectedShopId) return null;
    const entries = shopLedgers.filter((e) => e.shopId === selectedShopId);
    if (entries.length > 0) {
      return buildChronologicalLedger(entries).closingBalance;
    }
    return shopOrders.reduce((sum, o) => sum + (o.outstandingBalance || 0), 0);
  }, [selectedShopId, shopLedgers, shopOrders]);

  const activityFeed = useMemo(
    () =>
      buildShopActivityFeed({
        shop: activeShop,
        orders,
        payments,
        notifications,
        conversation: activeConversation,
        currencySymbol: settings.currencySymbol,
      }),
    [activeShop, orders, payments, notifications, activeConversation, settings.currencySymbol]
  );

  const companyLabel = settings.brandName || 'Company';
  const adminDisplayName =
    currentUser?.fullName || settings.adminDisplayName || 'Super Administrator';
  const activeShopName =
    activeShop?.shopName ||
    activeShop?.fullName ||
    activeConversation?.shopName ||
    'Select a shop';

  const threadStatus = activeConversation?.blocked
    ? 'Blocked'
    : activeConversation?.status === 'closed'
    ? 'Closed'
    : activeUnreadCount > 0 || rawMessages.length <= 2
    ? 'New'
    : 'Open';

  const mediaCount = useMemo(
    () => rawMessages.filter((m) => Boolean(m.attachmentName || m.attachmentUrl)).length,
    [rawMessages]
  );
  const orderRefCount = useMemo(
    () => rawMessages.filter((m) => Boolean(m.orderNumber)).length,
    [rawMessages]
  );

  const assigneeOptions = useMemo(() => {
    const list = [adminDisplayName, ...ADMIN_TEAM_ASSIGNEES];
    return Array.from(new Set(list));
  }, [adminDisplayName]);

  const jumpToMessage = (messageId: string) => {
    setMessageCategory('all');
    setMessageSearch('');
    setShowPinnedList(false);
    window.setTimeout(() => {
      const el = document.getElementById(`admin-chat-msg-${messageId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedMsgId(messageId);
        window.setTimeout(() => setHighlightedMsgId(null), 1800);
      }
    }, 60);
  };

  const handleCopy = async (value: string, label = 'Copied to clipboard.') => {
    try {
      await navigator.clipboard.writeText(value);
      notifyToast('info', label);
    } catch {
      notifyToast('error', 'Unable to access clipboard.');
    }
  };

  const selectedMessages = useMemo(
    () => rawMessages.filter((m) => selectedMsgIds.has(m.id)),
    [rawMessages, selectedMsgIds]
  );

  const deletableSelectedMessages = useMemo(
    () =>
      getDeletableSelectedMessages(selectedMessages, {
        isSuperAdmin: true,
        currentUid: currentUser?.uid,
      }),
    [selectedMessages, currentUser?.uid]
  );

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedMsgIds(new Set());
  };

  const enterSelectModeWith = (msgId: string) => {
    setSelectMode(true);
    setSelectedMsgIds(new Set([msgId]));
  };

  const handleToggleSelectAllVisible = () => {
    const visibleIds = filteredMessages.map((m) => m.id);
    if (visibleIds.length > 0 && selectedMessages.length >= visibleIds.length) {
      setSelectedMsgIds(new Set());
    } else {
      setSelectedMsgIds(new Set(visibleIds));
    }
  };

  const handleCopySelectedMessages = async () => {
    if (selectedMessages.length === 0) return;
    const text = buildMultiMessageCopyText(selectedMessages, (m) =>
      m.senderRole === 'super_admin' ? companyLabel : activeShopName
    );
    await handleCopy(
      text,
      `Copied ${selectedMessages.length} message${selectedMessages.length === 1 ? '' : 's'}.`
    );
  };

  const handleDownloadSelectedMedia = () => {
    const media = collectDownloadableMedia(selectedMessages);
    if (media.length === 0) return;
    media.forEach((item, idx) => {
      window.setTimeout(() => {
        triggerMediaDownload(item.url, item.filename);
      }, idx * 180);
    });
    notifyToast(
      'info',
      `Downloading ${media.length} file${media.length === 1 ? '' : 's'}.`
    );
  };

  const submitMessage = async () => {
    if ((!draft.trim() && attachments.length === 0) || !selectedShopId || sending) return;
    if (activeConversation?.blocked) {
      notifyToast('error', 'Unblock this shop before sending new messages.');
      return;
    }
    const { payloads } = computeOutgoingChatPayloads({
      text: draft,
      attachments: attachments.map((a) => ({ name: a.name, type: a.type, url: a.url })),
    });
    if (payloads.length === 0) return;
    setSending(true);
    try {
      for (let i = 0; i < payloads.length; i++) {
        const p = payloads[i];
        await sendChatMessage({
          shopId: selectedShopId,
          shopName: activeShopName,
          text: p.text,
          attachmentName: p.attachmentName,
          attachmentType: p.attachmentType,
          attachmentUrl: p.attachmentUrl,
          replyToId: i === 0 ? replyingTo?.id : undefined,
          replyToSender:
            i === 0 && replyingTo
              ? replyingTo.senderRole === 'super_admin'
                ? companyLabel
                : activeShopName
              : undefined,
          replyToText: i === 0 ? replyingTo?.text : undefined,
        });
      }
      setDraft('');
      setAttachments([]);
      setAttachmentError(null);
      setReplyingTo(null);
      setAttachMenuOpen(false);
    } finally {
      setSending(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitMessage();
  };

  const handleSendImmediateAttachment = async (rich: SendRichAttachmentParams) => {
    if (!selectedShopId) return;
    if (activeConversation?.blocked) {
      notifyToast('error', 'Unblock this shop before sending new messages.');
      return;
    }
    await sendChatMessage({
      shopId: selectedShopId,
      shopName: activeShopName,
      text: rich.text,
      attachmentName: rich.attachmentName,
      attachmentType: rich.attachmentType,
      attachmentUrl: rich.attachmentUrl,
      replyToId: replyingTo?.id,
      replyToSender: replyingTo
        ? replyingTo.senderRole === 'super_admin'
          ? companyLabel
          : activeShopName
        : undefined,
      replyToText: replyingTo?.text,
    });
    setReplyingTo(null);
  };

  const adminDirectoryContacts = useMemo(() => {
    const list: { id: string; name: string; org?: string; phone: string; email?: string }[] = [];
    if (currentUser?.phone || settings.contactPhone) {
      list.push({
        id: 'admin-self',
        name: adminDisplayName,
        org: settings.brandName || 'Headquarters',
        phone: currentUser?.phone || settings.contactPhone,
        email: currentUser?.email || settings.contactEmail,
      });
    }
    shops.forEach((s) => {
      if (s.phone) {
        list.push({
          id: s.uid,
          name: s.shopName || s.fullName,
          org: s.ownerName || s.businessTitle,
          phone: s.phone,
          email: s.email,
        });
      }
    });
    return list;
  }, [adminDisplayName, currentUser, settings.brandName, settings.contactEmail, settings.contactPhone, shops]);

  const handleSendVoiceNote = async (voice: VoiceNotePayload) => {
    if (!selectedShopId) return;
    if (activeConversation?.blocked) {
      notifyToast('error', 'Unblock this shop before sending new messages.');
      throw new Error('Unblock this shop before sending voice messages.');
    }
    setAttachmentError(null);
    await handleSendImmediateAttachment(voice);
  };

  const handleToggleClosed = async () => {
    if (!selectedShopId) return;
    const nextStatus = activeConversation?.status === 'closed' ? 'open' : 'closed';
    await updateConversationMeta(selectedShopId, { status: nextStatus });
    notifyToast(
      'success',
      nextStatus === 'closed' ? 'Conversation moved to Closed.' : 'Conversation reopened.'
    );
  };

  const handleAssign = async (assignee: string) => {
    if (!selectedShopId) return;
    setAssigneeMenuOpen(false);
    await updateConversationMeta(selectedShopId, { assignedToName: assignee });
    notifyToast(
      'info',
      assignee ? `Assigned conversation to ${assignee}.` : 'Conversation unassigned.'
    );
  };

  const handleToggleBookmark = async () => {
    if (!selectedShopId) return;
    const nextVal = !activeConversation?.bookmarked;
    await updateConversationMeta(selectedShopId, { bookmarked: nextVal });
    notifyToast('info', nextVal ? 'Conversation bookmarked.' : 'Bookmark removed.');
  };

  const handleToggleMute = async () => {
    if (!selectedShopId) return;
    const nextMuted = !activeConversation?.mutedByAdmin;
    await updateConversationMeta(selectedShopId, { mutedByAdmin: nextMuted });
    notifyToast(
      'info',
      nextMuted ? 'Notifications muted for this shop.' : 'Notifications enabled for this shop.'
    );
  };

  const handleSaveAdminNote = async () => {
    if (!selectedShopId) return;
    setSavingNote(true);
    try {
      await updateConversationMeta(selectedShopId, { adminNote: noteDraft.trim().slice(0, 600) });
      setEditingNote(false);
      notifyToast('success', 'Internal shop note saved.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleSaveFlag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedShopId) return;
    await updateConversationMeta(selectedShopId, {
      flagged: true,
      flagReason: flagReasonDraft.trim().slice(0, 300) || 'Flagged for admin follow-up',
    });
    setFlagModalOpen(false);
    setFlagReasonDraft('');
    notifyToast('info', 'Conversation flagged for review.');
  };

  const handleClearFlag = async () => {
    if (!selectedShopId) return;
    await updateConversationMeta(selectedShopId, { flagged: false, flagReason: '' });
    notifyToast('info', 'Flag cleared.');
  };

  const handleToggleBlock = async () => {
    if (!selectedShopId) return;
    const nextBlocked = !activeConversation?.blocked;
    await updateConversationMeta(selectedShopId, { blocked: nextBlocked });
    setBlockConfirmOpen(false);
    notifyToast(
      nextBlocked ? 'info' : 'success',
      nextBlocked ? `${activeShopName} messaging blocked.` : `${activeShopName} unblocked.`
    );
  };

  const openBroadcastModal = (preselectSingleShop?: string) => {
    if (preselectSingleShop) {
      setBroadcastShopIds([preselectSingleShop]);
    } else {
      setBroadcastShopIds(shops.filter((s) => s.accountStatus === 'active').map((s) => s.uid));
    }
    setBroadcastText('');
    setBroadcastImages([]);
    setBroadcastOpen(true);
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      (!broadcastText.trim() && broadcastImages.length === 0) ||
      broadcastShopIds.length === 0
    ) {
      return;
    }
    setSendingBroadcast(true);
    try {
      const count = await broadcastChatMessage({
        shopIds: broadcastShopIds,
        text: broadcastText.trim(),
        attachments: broadcastImages.map((img) => ({
          name: img.name,
          type: 'image' as const,
          url: img.url,
        })),
      });
      if (count > 0) {
        setBroadcastOpen(false);
        setBroadcastText('');
        setBroadcastImages([]);
      }
    } finally {
      setSendingBroadcast(false);
    }
  };

  const openEditMessage = (msg: ChatMessage) => {
    setEditingMsg(msg);
    setEditingMsgText(msg.text);
  };

  const handleSaveEditMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMsg || !selectedShopId || !editingMsgText.trim()) return;
    setSavingMsgEdit(true);
    try {
      await editChatMessage(selectedShopId, editingMsg.id, editingMsgText.trim());
      setEditingMsg(null);
    } finally {
      setSavingMsgEdit(false);
    }
  };

  const renderMessageText = (text: string) => {
    const segments = parseMessageTextSegments(text);
    return segments.map((seg, i) => {
      if (seg.type === 'url' || seg.type === 'email') {
        return (
          <a
            key={`${seg.value}-${i}`}
            href={seg.href}
            target={seg.type === 'url' ? '_blank' : undefined}
            rel={seg.type === 'url' ? 'noopener noreferrer' : undefined}
            className="text-[var(--accent)] underline underline-offset-2 hover:opacity-80 break-all"
          >
            {seg.value}
          </a>
        );
      }
      return <React.Fragment key={i}>{seg.value}</React.Fragment>;
    });
  };

  const shopStatusLabel = activeConversation?.blocked
    ? 'Blocked'
    : activeShop?.accountStatus === 'active'
    ? 'Active'
    : activeShop?.accountStatus === 'pending'
    ? 'Pending'
    : activeShop?.accountStatus === 'suspended'
    ? 'Suspended'
    : 'Inactive';

  const shopStatusTone = activeConversation?.blocked
    ? 'text-red-600 dark:text-red-400'
    : activeShop?.accountStatus === 'active'
    ? 'text-emerald-600 dark:text-emerald-400'
    : activeShop?.accountStatus === 'pending'
    ? 'text-amber-600 dark:text-amber-400'
    : 'text-red-600 dark:text-red-400';

  const shopStatusDot = activeConversation?.blocked
    ? 'bg-red-500'
    : activeShop?.accountStatus === 'active'
    ? 'bg-emerald-500'
    : activeShop?.accountStatus === 'pending'
    ? 'bg-amber-500'
    : 'bg-red-500';

  const InspectorBody = () => {
    if (!activeShop) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-xs text-[#858B95]">
          Select a shop conversation to inspect account details, orders, and controls.
        </div>
      );
    }

    const contactDetail = activeShop.email || activeShop.phone || activeShop.businessTitle;

    return (
      <div
        data-lenis-prevent
        className="flex flex-col flex-1 min-h-0 h-full overflow-y-auto overscroll-contain"
      >
        {/* Top Shop Contact Header & Profile Details */}
        <div className="px-4 pt-4 pb-3">
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar
              src={resolveEffectiveAvatarUrl(activeShop)}
              name={activeShopName}
              fallbackName={activeShop.fullName}
              size="md"
              tone="neutral"
            />
            <div className="min-w-0 flex-1">
              <h3 className="text-[14px] font-semibold text-[#17191C] dark:text-[#F5F6F8] truncate">
                {activeShopName}
              </h3>
              {(activeShop.ownerName || activeShop.fullName) && (
                <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] truncate">
                  {activeShop.ownerName || activeShop.fullName}
                  {activeShop.businessTitle ? ` · ${activeShop.businessTitle}` : ''}
                </p>
              )}
            </div>
          </div>

          <div className="mt-2.5 space-y-1 text-xs">
            {contactDetail && (
              <button
                type="button"
                onClick={() => void handleCopy(contactDetail, 'Contact copied to clipboard.')}
                title="Click to copy contact"
                className="w-full inline-flex items-center gap-2 text-left text-[#525866] dark:text-[#9CA3AF] hover:text-[var(--accent)]"
              >
                <span className="w-5 h-5 rounded-md bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <Mail className="w-3 h-3" />
                </span>
                <span className="truncate">{contactDetail}</span>
              </button>
            )}
            {activeShop.phone && activeShop.phone !== contactDetail && (
              <button
                type="button"
                onClick={() => activeShop.phone && void handleCopy(activeShop.phone, `Copied phone: ${activeShop.phone}`)}
                title="Click to copy phone"
                className="w-full inline-flex items-center gap-2 text-left text-[#525866] dark:text-[#9CA3AF] hover:text-[var(--accent)]"
              >
                <span className="w-5 h-5 rounded-md bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <Phone className="w-3 h-3" />
                </span>
                <span className="font-mono-num truncate">{activeShop.phone}</span>
              </button>
            )}
            {(activeShop.deliveryAddress || activeShop.shopAddress) && (
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2 text-[#525866] dark:text-[#9CA3AF]">
                  <div className="flex items-start gap-2 min-w-0">
                    <span className="w-5 h-5 rounded-md bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0 mt-0.5">
                      <MapPin className="w-3 h-3" />
                    </span>
                    <span className="text-[11px] leading-snug line-clamp-2">
                      {activeShop.deliveryAddress || activeShop.shopAddress}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowInspectorMap((v) => !v)}
                    className="shrink-0 text-[11px] font-semibold text-[var(--accent)] hover:underline mt-0.5"
                  >
                    {showInspectorMap ? 'Hide Map' : 'Gate Map'}
                  </button>
                </div>
                {showInspectorMap && (() => {
                  const depot = {
                    lat: settings.depotLat,
                    lng: settings.depotLng,
                    label: settings.brandName,
                  };
                  const resolved = resolveOrderCoordinates({}, activeShop, depot);
                  return (
                    <div className="pt-1">
                      <OrderDeliveryRouteMap
                        target={{
                          lat: resolved.lat,
                          lng: resolved.lng,
                          label: activeShopName,
                          subtitle: activeShop.businessTitle,
                          address: activeShop.deliveryAddress || activeShop.shopAddress,
                          pinSource: resolved.source,
                        }}
                        depot={depot}
                        accentColor={settings.accentColor}
                        heightClass="h-44"
                        compact
                      />
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          {/* 3-Control Quick Action Row (matching reference) */}
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void handleCopy(
                  activeShop.phone || activeShop.email,
                  activeShop.phone ? `Copied phone: ${activeShop.phone}` : `Copied email: ${activeShop.email}`
                )
              }
              aria-label="Copy shop contact"
              title={activeShop.phone ? `Copy ${activeShop.phone}` : 'Copy email'}
              className="w-9 h-9 rounded-xl border border-[#E6E8EC] dark:border-[#2E323C] bg-[#F8F9FB] dark:bg-[#1E2128] hover:border-[var(--accent)] flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0 transition-colors"
            >
              <Phone className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setNoteDraft(activeConversation?.adminNote || '');
                setEditingNote((v) => !v);
              }}
              aria-label="Edit internal shop note"
              title="Edit internal admin note"
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                editingNote || activeConversation?.adminNote
                  ? 'border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border border-[#E6E8EC] dark:border-[#2E323C] bg-[#F8F9FB] dark:bg-[#1E2128] hover:border-[var(--accent)] text-[#525866] dark:text-[#9CA3AF]'
              }`}
            >
              <Pencil className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (onOpenLedger) {
                  onOpenLedger(activeShop.uid);
                } else {
                  void handleToggleMute();
                }
              }}
              className="flex-1 h-9 px-3.5 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 transition-opacity whitespace-nowrap"
            >
              {onOpenLedger
                ? 'View Payments'
                : activeConversation?.mutedByAdmin
                ? 'Unmute Thread'
                : 'Mute Thread'}
            </button>
          </div>

          {/* Internal Admin Note Editor / Preview */}
          {(editingNote || activeConversation?.adminNote) && (
            <div className="mt-3 rounded-xl bg-[#F7F8FA] dark:bg-[#1C1F26] border border-[#E9EBEF] dark:border-[#2C303A] p-3">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-[11px] font-semibold text-[#525866] dark:text-[#A1A5AE]">
                  Internal Admin Note
                </span>
                {!editingNote && (
                  <button
                    type="button"
                    onClick={() => setEditingNote(true)}
                    className="text-[11px] font-medium text-[var(--accent)] hover:underline"
                  >
                    Edit
                  </button>
                )}
              </div>
              {editingNote ? (
                <div className="space-y-2">
                  <textarea
                    rows={2}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value.slice(0, 600))}
                    placeholder="Private delivery terms, credit notes, preferred call window..."
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E7EB] dark:border-[#303440] bg-white dark:bg-[#14161B] resize-none"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingNote(false)}
                      className="px-2.5 py-1 text-[11px] rounded-lg border border-[#E5E7EB] dark:border-[#303440] text-[#6B7280]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={savingNote}
                      onClick={() => void handleSaveAdminNote()}
                      className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] disabled:opacity-50"
                    >
                      {savingNote ? 'Saving...' : 'Save Note'}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#374151] dark:text-[#D1D5DB] leading-relaxed whitespace-pre-wrap">
                  {activeConversation?.adminNote}
                </p>
              )}
            </div>
          )}
        </div>

        {/* 4 Key Metric Rows (matching reference visual rhythm) */}
        <div className="px-4 pb-3 space-y-1.5">
          {/* Status */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F8F9FB] dark:bg-[#1B1E25]">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-emerald-100/90 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <UserCheck className="w-3.5 h-3.5" />
              </span>
              <span className="text-xs font-medium text-[#525866] dark:text-[#A1A5AE]">Status:</span>
            </div>
            <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${shopStatusTone}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${shopStatusDot}`} />
              {shopStatusLabel}
            </span>
          </div>

          {/* Open Orders */}
          <div>
            <button
              type="button"
              onClick={() => setShowOpenOrdersPreview((v) => !v)}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F8F9FB] dark:bg-[#1B1E25] hover:bg-[#F1F3F6] dark:hover:bg-[#22262F] transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-6 h-6 rounded-lg bg-indigo-100/90 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <Package className="w-3.5 h-3.5" />
                </span>
                <span className="text-xs font-medium text-[#525866] dark:text-[#A1A5AE]">
                  Open Orders:
                </span>
              </div>
              <span className="text-xs font-semibold font-mono-num text-[#17191C] dark:text-[#F5F6F8]">
                {openShopOrders.length}
              </span>
            </button>
            {showOpenOrdersPreview && (
              <div className="mt-1.5 px-3 py-2 rounded-xl border border-[#EAECEF] dark:border-[#2A2E38] bg-white dark:bg-[#14161B] space-y-1.5">
                {openShopOrders.length === 0 ? (
                  <p className="text-[11px] text-[#858B95]">No pending or open orders right now.</p>
                ) : (
                  openShopOrders.slice(0, 3).map((ord) => (
                    <div
                      key={ord.id}
                      className="flex items-center justify-between gap-2 text-[11px]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setDraft((prev) =>
                            (prev.trim() ? `${prev.trim()} ${ord.orderNumber}` : `${ord.orderNumber} `).slice(
                              0,
                              2000
                            )
                          );
                          setInspectorOpenMobile(false);
                          composerRef.current?.focus();
                        }}
                        className="font-mono-num font-semibold text-[var(--accent)] hover:underline truncate"
                      >
                        {ord.orderNumber}
                      </button>
                      <span className="text-[#6B7280] dark:text-[#9CA3AF] truncate">{ord.status}</span>
                      <span className="font-mono-num font-medium text-[#17191C] dark:text-white shrink-0">
                        {formatCurrency(ord.grandTotal, settings.currencySymbol)}
                      </span>
                    </div>
                  ))
                )}
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('orders')}
                    className="pt-1 text-[11px] font-semibold text-[var(--accent)] hover:underline"
                  >
                    Manage all orders →
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Last Contact */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F8F9FB] dark:bg-[#1B1E25]">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-rose-100/80 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Clock className="w-3.5 h-3.5" />
              </span>
              <span className="text-xs font-medium text-[#525866] dark:text-[#A1A5AE]">
                Last Contact
              </span>
            </div>
            <span className="text-xs font-medium font-mono-num text-[#17191C] dark:text-[#F5F6F8] truncate">
              {formatRelativeContactTime(activeConversation?.updatedAt)}
            </span>
          </div>

          {/* Balance Due & Tenure */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F8F9FB] dark:bg-[#1B1E25]">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-amber-100/90 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Wallet className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#525866] dark:text-[#A1A5AE]">
                  Balance Due
                </div>
                {activeShop.createdAt && (
                  <div className="text-[10px] text-[#8B919C]">
                    Joined {formatRelativeContactTime(activeShop.createdAt)}
                  </div>
                )}
              </div>
            </div>
            <span
              className={`text-xs font-semibold font-mono-num shrink-0 ${
                (activeLedgerSummary ?? 0) > 0
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {formatCurrency(activeLedgerSummary ?? 0, settings.currencySymbol)}
            </span>
          </div>
        </div>

        {/* Notifications / Shop Activity Section */}
        <div className="px-4 py-3 border-t border-[#F0F1F4] dark:border-[#23262E]">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#17191C] dark:text-[#F5F6F8] mb-2.5">
            <Bell className="w-3.5 h-3.5 text-[#525866] dark:text-[#9CA3AF]" />
            <span>Notifications</span>
          </div>
          {activityFeed.length === 0 ? (
            <p className="text-xs text-[#858B95]">No recent shop activity yet.</p>
          ) : (
            <div className="space-y-2">
              {activityFeed.map((item) => {
                const iconBg =
                  item.kind === 'orders'
                    ? 'bg-[#F3F4F6] dark:bg-[#22252E] text-[#4B5563] dark:text-[#D1D5DB]'
                    : item.kind === 'message'
                    ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400'
                    : item.kind === 'payment'
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
                    : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400';

                return (
                  <div key={item.id} className="flex items-start gap-2.5">
                    <span
                      className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${iconBg}`}
                    >
                      {item.kind === 'orders' ? (
                        <FileText className="w-3.5 h-3.5" />
                      ) : item.kind === 'message' ? (
                        <MessageSquare className="w-3.5 h-3.5" />
                      ) : item.kind === 'payment' ? (
                        <Receipt className="w-3.5 h-3.5" />
                      ) : (
                        <UserRound className="w-3.5 h-3.5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#17191C] dark:text-[#F5F6F8] truncate">
                        {item.title}
                      </div>
                      <div className="text-[10.5px] font-mono-num text-[#8B919C]">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* User Settings Section (matching reference) */}
        <div className="px-4 py-3 border-t border-[#F0F1F4] dark:border-[#23262E] space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#17191C] dark:text-[#F5F6F8]">
            <Settings className="w-3.5 h-3.5 text-[#525866] dark:text-[#9CA3AF]" />
            <span>User Settings</span>
          </div>

          {/* Notifications Toggle */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <Bell className="w-3.5 h-3.5" />
              </span>
              <span className="text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Notifications
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-label="Toggle notifications for this shop"
              aria-checked={!activeConversation?.mutedByAdmin}
              onClick={() => void handleToggleMute()}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                !activeConversation?.mutedByAdmin
                  ? 'bg-emerald-500'
                  : 'bg-[#D1D5DB] dark:bg-[#374151]'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                  !activeConversation?.mutedByAdmin ? 'translate-x-4.5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Report / Flag */}
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => {
                if (activeConversation?.flagged) {
                  void handleClearFlag();
                } else {
                  setFlagReasonDraft(activeConversation?.flagReason || '');
                  setFlagModalOpen(true);
                }
              }}
              className="w-full flex items-center justify-between gap-2 py-1 rounded-lg hover:bg-[#F7F8FA] dark:hover:bg-[#1E2128] transition-colors text-left"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Flag className="w-3.5 h-3.5" />
                </span>
                <span className="text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                  {activeConversation?.flagged ? 'Flagged (Click to clear)' : 'Report'}
                </span>
              </div>
              {activeConversation?.flagged && (
                <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                  Active
                </span>
              )}
            </button>
            {activeConversation?.flagged && activeConversation.flagReason && (
              <p className="pl-9 text-[11px] text-amber-700 dark:text-amber-300 leading-snug">
                {activeConversation.flagReason}
              </p>
            )}
          </div>

          {/* Block / Unblock */}
          <button
            type="button"
            onClick={() => setBlockConfirmOpen(true)}
            className="w-full flex items-center justify-between gap-2 py-1 rounded-lg hover:bg-[#F7F8FA] dark:hover:bg-[#1E2128] transition-colors text-left"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Ban className="w-3.5 h-3.5" />
              </span>
              <span
                className={`text-xs font-medium ${
                  activeConversation?.blocked
                    ? 'text-red-600 dark:text-red-400 font-semibold'
                    : 'text-[#374151] dark:text-[#D1D5DB]'
                }`}
              >
                {activeConversation?.blocked ? 'Unblock Shop' : 'Block'}
              </span>
            </div>
            {activeConversation?.blocked && (
              <span className="text-[10px] font-semibold text-red-600 dark:text-red-400">
                Blocked
              </span>
            )}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      data-lenis-prevent
      className="w-full max-w-none flex-1 h-full min-h-0 flex flex-col"
    >
      {/* Full-Bleed 3-Column Messaging Desk filling main/header-to-dock bounds */}
      <div className="w-full h-full flex-1 min-h-0 bg-white dark:bg-[#16181D] rounded-none border-0 border-b md:border-b-0 border-[#E9EBEF] dark:border-[#262932] overflow-hidden flex flex-col lg:flex-row">
        {/* COLUMN 1: Left Thread Sidebar */}
        <aside
          aria-label="Shop conversations"
          className={`${
            mobilePane === 'chat' ? 'hidden lg:flex' : 'flex'
          } w-full lg:w-[276px] xl:w-[292px] shrink-0 lg:border-r border-[#E9EBEF] dark:border-[#262932] flex-col bg-white dark:bg-[#16181D] h-full min-h-0`}
        >
          {/* Left Header: Filter Dropdown + Broadcast Trigger */}
          <div className="h-14 px-3 sm:px-4 border-b border-[#E9EBEF] dark:border-[#262932] flex items-center justify-between gap-2 shrink-0 relative">
            <div className="relative flex items-center gap-2">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  aria-label="Back to dashboard"
                  className="md:hidden w-9 h-9 rounded-xl border border-[#E6E8EC] dark:border-[#2E323C] bg-[#F8F9FB] dark:bg-[#1E2128] flex items-center justify-center text-[#17191C] dark:text-[#F5F6F8] shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setFilterDropdownOpen((v) => !v)}
                aria-expanded={filterDropdownOpen}
                aria-label="Filter conversations"
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#17191C] dark:text-[#F5F6F8] hover:text-[var(--accent)] transition-colors py-1"
              >
                <ListFilter className="w-4 h-4" />
                <span>
                  {THREAD_FILTER_OPTIONS.find((f) => f.key === threadFilter)?.label || 'All'}
                </span>
                <motion.span
                  aria-hidden="true"
                  animate={{ rotate: filterDropdownOpen ? 180 : 0 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                  className="inline-flex items-center"
                >
                  <ChevronDown className="w-3.5 h-3.5 text-[#858B95]" />
                </motion.span>
              </button>

              <AnimatePresence>
                {filterDropdownOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => setFilterDropdownOpen(false)}
                    />
                    <motion.div
                      initial={{ opacity: 0, scale: 0.955, y: -8, filter: 'blur(3px)' }}
                      animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
                      exit={{ opacity: 0, scale: 0.965, y: -6, filter: 'blur(2px)' }}
                      transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.72 }}
                      style={{ transformOrigin: 'top left' }}
                      className="dropdown-glass-panel absolute left-0 top-full mt-2 w-52 rounded-2xl p-1.5 z-30 space-y-0.5"
                    >
                      {THREAD_FILTER_OPTIONS.map((opt, idx) => {
                        const active = threadFilter === opt.key;
                        return (
                          <motion.button
                            key={opt.key}
                            type="button"
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{
                              duration: 0.18,
                              delay: Math.min(idx * 0.018, 0.12),
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            onClick={() => {
                              setThreadFilter(opt.key);
                              setFilterDropdownOpen(false);
                            }}
                            className={`w-full px-2.5 py-2 rounded-xl text-xs flex items-center justify-between gap-2 transition-colors ${
                              active
                                ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                                : 'text-[#374151] dark:text-[#D1D5DB] hover:bg-black/[0.045] dark:hover:bg-white/[0.08] font-medium'
                            }`}
                          >
                            <span>{opt.label}</span>
                            <span className="font-mono-num text-[11px] opacity-80">
                              {filterCounts[opt.key]}
                            </span>
                          </motion.button>
                        );
                      })}
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>

            {shops.length > 0 && (
              <button
                type="button"
                onClick={() => openBroadcastModal()}
                title="Broadcast to multiple shops"
                aria-label="Broadcast message to shops"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                <Megaphone className="w-3.5 h-3.5" />
                <span>Broadcast</span>
              </button>
            )}
          </div>

          {/* Search Input */}
          <div className="px-3.5 py-3 shrink-0">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[#9AA0AA] absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={shopSearch}
                onChange={(e) => setShopSearch(e.target.value)}
                placeholder="Search by chats and people"
                aria-label="Search by chats and people"
                className="w-full pl-8 pr-7 py-2 text-xs rounded-xl bg-[#F4F5F7] dark:bg-[#1E2128] border border-transparent focus:border-[var(--accent)] focus:bg-white dark:focus:bg-[#16181D] text-[#17191C] dark:text-[#F5F6F8] placeholder:text-[#9AA0AA] outline-none transition-colors"
              />
              {shopSearch && (
                <button
                  type="button"
                  onClick={() => setShopSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2 p-0.5 text-[#858B95] hover:text-[#17191C] dark:hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Scrollable Thread Rows */}
          <div
            data-lenis-prevent
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-[#F2F3F6] dark:divide-[#20232B]"
          >
            {visibleShops.length === 0 ? (
              <div className="px-4 py-12 text-center space-y-1">
                <p className="text-xs font-medium text-[#525866] dark:text-[#A1A5AE]">
                  No conversations found
                </p>
                <p className="text-[11px] text-[#8B919C]">
                  {shopSearch
                    ? 'Try a different shop name or keyword.'
                    : 'Switch filter above to view other threads.'}
                </p>
              </div>
            ) : (
              visibleShops.map((shop) => {
                const conv = convByShop.get(shop.uid);
                const isSelected = selectedShopId === shop.uid;
                const unread = conv?.unreadByAdmin ?? 0;
                const timeStr = formatCompactChatTime(conv?.updatedAt);
                const dotColor = conv?.blocked
                  ? 'bg-red-500'
                  : shop.accountStatus === 'active'
                  ? 'bg-emerald-500'
                  : shop.accountStatus === 'pending'
                  ? 'bg-amber-500'
                  : 'bg-[#9CA3AF]';

                return (
                  <div
                    key={shop.uid}
                    className={`relative flex items-center transition-colors ${
                      isSelected
                        ? 'bg-[var(--accent-soft)]'
                        : 'hover:bg-[#F8F9FB] dark:hover:bg-[#1D2028]'
                    }`}
                  >
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 inset-y-0 w-[3px] bg-[var(--accent)]"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedShopId(shop.uid);
                        setMobilePane('chat');
                      }}
                      className="flex-1 min-w-0 text-left px-3.5 py-3 flex items-center gap-3"
                    >
                      <div className="relative shrink-0">
                        <UserAvatar
                          src={resolveEffectiveAvatarUrl(shop)}
                          name={shop.shopName || shop.fullName}
                          fallbackName={shop.fullName}
                          size="md"
                          tone={isSelected ? 'accent' : 'neutral'}
                        />
                        <span
                          aria-hidden="true"
                          className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-[#16181D] ${dotColor}`}
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-semibold text-[#17191C] dark:text-[#F5F6F8] truncate">
                            {shop.shopName || shop.fullName}
                          </span>
                          {timeStr && (
                            <span className="text-[11px] font-mono-num text-[#8B919C] shrink-0">
                              {timeStr}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <p className="text-xs text-[#7B818C] dark:text-[#9CA3AF] truncate">
                            {conv?.lastMessage || shop.ownerName || shop.fullName || 'Start a message'}
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            {conv?.bookmarked && (
                              <Bookmark className="w-3 h-3 text-[var(--accent)] fill-current" />
                            )}
                            {conv?.status === 'closed' && unread === 0 && (
                              <span className="text-[10px] font-medium text-[#8B919C]">Closed</span>
                            )}
                            {unread > 0 && (
                              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#17191C] dark:bg-[var(--accent)] text-white dark:text-[var(--accent-foreground)] text-[10.5px] font-mono-num font-semibold flex items-center justify-center">
                                {unread}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedShopId(shop.uid);
                        setInspectorOpenMobile(true);
                      }}
                      aria-label={`View details for ${shop.shopName || shop.fullName}`}
                      title="Shop details"
                      className="xl:hidden mr-2.5 w-9 h-9 rounded-full border border-[#E6E8EC] dark:border-[#2E323C] bg-white dark:bg-[#1E2128] text-[#525866] dark:text-[#A1A5AE] hover:text-[var(--accent)] hover:border-[var(--accent)] flex items-center justify-center shrink-0 transition-colors"
                    >
                      <Info className="w-4 h-4" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* COLUMN 2: Center Live Conversation Canvas */}
        <section
          aria-label="Conversation thread"
          className={`${
            mobilePane === 'list' ? 'hidden lg:flex' : 'flex'
          } flex-1 min-w-0 min-h-0 flex-col bg-white dark:bg-[#16181D] h-full overflow-hidden`}
        >
          {/* Row 1: Thread Status & Shop Details Header */}
          <div className="h-14 px-3.5 sm:px-5 border-b border-[#E9EBEF] dark:border-[#262932] flex items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobilePane('list')}
                aria-label="Back to conversations"
                className="lg:hidden w-9 h-9 rounded-xl border border-[#E6E8EC] dark:border-[#2E323C] bg-[#F8F9FB] dark:bg-[#1E2128] flex items-center justify-center text-[#17191C] dark:text-[#F5F6F8] shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              {activeShop ? (
                <button
                  type="button"
                  onClick={() => setInspectorOpenMobile(true)}
                  aria-label={`Open details for ${activeShopName}`}
                  className="xl:pointer-events-none flex items-center gap-2 min-w-0 text-left hover:opacity-85 transition-opacity"
                >
                  <UserAvatar
                    src={resolveEffectiveAvatarUrl(activeShop)}
                    name={activeShopName}
                    fallbackName={activeShop.fullName}
                    size="sm"
                    tone="accent"
                    className="xl:hidden"
                  />
                  <div className="min-w-0">
                    <h2 className="text-[13px] sm:text-sm font-semibold text-[#17191C] dark:text-[#F5F6F8] truncate">
                      {activeShopName}
                    </h2>
                    <p className="text-[10.5px] text-[#8B919C] truncate leading-tight">
                      {threadStatus} · {shopStatusLabel}
                    </p>
                  </div>
                </button>
              ) : (
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquareText className="w-4 h-4 text-[#17191C] dark:text-[#F5F6F8] shrink-0" />
                  <h2 className="text-sm font-semibold text-[#17191C] dark:text-[#F5F6F8] shrink-0">
                    {threadStatus}
                  </h2>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {inThreadSearchOpen ? (
                <div className="flex items-center gap-1.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#858B95] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={messageSearch}
                      onChange={(e) => setMessageSearch(e.target.value)}
                      placeholder="Search thread..."
                      aria-label="Search in conversation"
                      autoFocus
                      className="w-32 sm:w-44 pl-7 pr-2.5 py-1 text-xs rounded-lg border border-[#E6E8EC] dark:border-[#2E323C] bg-[#F7F8FA] dark:bg-[#1E2128] outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <AnimatedSelect
                    value={messageCategory}
                    onChange={(e) => setMessageCategory(e.target.value as ChatMessageFilter)}
                    aria-label="Filter thread messages"
                    className="px-2 py-1 text-xs rounded-lg border border-[#E6E8EC] dark:border-[#2E323C] bg-white dark:bg-[#1E2128]"
                  >
                    <option value="all">All ({rawMessages.length})</option>
                    <option value="pinned">Pinned ({pinnedMessages.length})</option>
                    <option value="orders">Orders ({orderRefCount})</option>
                    <option value="media">Media ({mediaCount})</option>
                  </AnimatedSelect>
                  <button
                    type="button"
                    onClick={() => {
                      setInThreadSearchOpen(false);
                      setMessageSearch('');
                      setMessageCategory('all');
                    }}
                    aria-label="Close thread search"
                    className="p-1.5 rounded-lg text-[#858B95] hover:text-[#17191C] dark:hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setInThreadSearchOpen(true)}
                  aria-label="Search messages in this thread"
                  title="Search or filter messages"
                  className="p-2 rounded-lg text-[#6B7280] hover:text-[#17191C] dark:hover:text-white hover:bg-[#F4F5F7] dark:hover:bg-[#22252E] transition-colors"
                >
                  <Search className="w-4 h-4" />
                </button>
              )}

              {activeShop && (
                <button
                  type="button"
                  onClick={() => setInspectorOpenMobile(true)}
                  aria-label="Open shop details panel"
                  title="Shop details & settings"
                  className="xl:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E6E8EC] dark:border-[#2E323C] bg-[#F8F9FB] dark:bg-[#1E2128] text-xs font-semibold text-[#17191C] dark:text-[#F5F6F8] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors whitespace-nowrap"
                >
                  <Info className="w-3.5 h-3.5" />
                  <span>Details</span>
                </button>
              )}
            </div>
          </div>

          {/* Row 2: Action Sub-Bar (Move to Closed | Assignee | Add/Broadcast | Bookmark) */}
          {activeShop && (
            <div className="px-4 sm:px-5 py-2.5 border-b border-[#E9EBEF] dark:border-[#262932] flex flex-wrap items-center justify-between gap-2 shrink-0 bg-white dark:bg-[#16181D]">
              <button
                type="button"
                onClick={() => void handleToggleClosed()}
                className="inline-flex items-center gap-2 text-xs font-medium text-[#374151] dark:text-[#D1D5DB] hover:text-[var(--accent)] transition-colors"
              >
                {activeConversation?.status === 'closed' ? (
                  <>
                    <FolderOpen className="w-4 h-4 text-[var(--accent)]" />
                    <span>Reopen Chat</span>
                  </>
                ) : (
                  <>
                    <FolderCheck className="w-4 h-4 text-[#525866] dark:text-[#9CA3AF]" />
                    <span>Move to Closed</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-3">
                {/* Assignee Selector */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setAssigneeMenuOpen((v) => !v)}
                    aria-expanded={assigneeMenuOpen}
                    className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors ${
                      activeConversation?.assignedToName
                        ? 'text-[#17191C] dark:text-[#F5F6F8]'
                        : 'text-amber-500 dark:text-amber-400'
                    }`}
                  >
                    <UserRound className="w-3.5 h-3.5" />
                    <span className="max-w-[130px] truncate">
                      {activeConversation?.assignedToName || 'Not assigned'}
                    </span>
                  </button>

                  {assigneeMenuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => setAssigneeMenuOpen(false)}
                      />
                      <div className="absolute right-0 top-full mt-1.5 w-48 rounded-xl bg-white dark:bg-[#1B1E26] border border-[#E6E8EC] dark:border-[#2E323C] shadow-xl py-1.5 z-30">
                        <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#8B919C]">
                          Assign Thread
                        </div>
                        {assigneeOptions.map((person) => (
                          <button
                            key={person}
                            type="button"
                            onClick={() => void handleAssign(person)}
                            className={`w-full px-3 py-1.5 text-xs text-left flex items-center justify-between hover:bg-[#F7F8FA] dark:hover:bg-[#232730] ${
                              activeConversation?.assignedToName === person
                                ? 'text-[var(--accent)] font-semibold'
                                : 'text-[#374151] dark:text-[#D1D5DB]'
                            }`}
                          >
                            <span className="truncate">{person}</span>
                            {activeConversation?.assignedToName === person && (
                              <Check className="w-3.5 h-3.5 shrink-0" />
                            )}
                          </button>
                        ))}
                        {activeConversation?.assignedToName && (
                          <button
                            type="button"
                            onClick={() => void handleAssign('')}
                            className="w-full px-3 py-1.5 text-xs text-left text-amber-600 dark:text-amber-400 hover:bg-[#F7F8FA] dark:hover:bg-[#232730] border-t border-[#F0F1F4] dark:border-[#262932] mt-1 pt-1.5"
                          >
                            Unassign
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {/* Add to Broadcast / Multi-Shop Message */}
                <button
                  type="button"
                  onClick={() => openBroadcastModal(activeShop.uid)}
                  aria-label="Send multi-shop broadcast including this shop"
                  title="Broadcast including this shop"
                  className="p-1 rounded-lg text-[#6B7280] hover:text-[var(--accent)] transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                </button>

                {/* Bookmark Thread */}
                <button
                  type="button"
                  onClick={() => void handleToggleBookmark()}
                  aria-label={
                    activeConversation?.bookmarked ? 'Remove bookmark' : 'Bookmark conversation'
                  }
                  title={activeConversation?.bookmarked ? 'Remove bookmark' : 'Bookmark thread'}
                  className={`p-1 rounded-lg transition-colors ${
                    activeConversation?.bookmarked
                      ? 'text-[var(--accent)]'
                      : 'text-[#6B7280] hover:text-[#17191C] dark:hover:text-white'
                  }`}
                >
                  <Bookmark
                    className={`w-4 h-4 ${activeConversation?.bookmarked ? 'fill-current' : ''}`}
                  />
                </button>
              </div>
            </div>
          )}

          {/* Pinned Messages Slim Strip */}
          {pinnedMessages.length > 0 && (
            <div className="px-4 sm:px-5 py-2 border-b border-[#E9EBEF] dark:border-[#262932] bg-[#F8F9FB] dark:bg-[#1B1E25] shrink-0">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => jumpToMessage(pinnedMessages[pinnedMessages.length - 1].id)}
                  className="flex items-center gap-2 text-left min-w-0 flex-1 hover:opacity-80"
                >
                  <Pin className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                  <span className="text-[11px] font-semibold text-[var(--accent)] shrink-0">
                    Pinned{pinnedMessages.length > 1 ? ` (${pinnedMessages.length})` : ''}:
                  </span>
                  <span className="text-xs text-[#374151] dark:text-[#D1D5DB] truncate">
                    {pinnedMessages[pinnedMessages.length - 1].text}
                  </span>
                </button>
                {pinnedMessages.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setShowPinnedList((v) => !v)}
                    className="text-[11px] font-medium text-[#858B95] hover:text-[#17191C] dark:hover:text-white shrink-0"
                  >
                    {showPinnedList ? 'Hide' : 'View all'}
                  </button>
                )}
              </div>
              {showPinnedList && pinnedMessages.length > 1 && (
                <div className="mt-2 pt-2 border-t border-[#E9EBEF] dark:border-[#2A2D35] space-y-1.5 max-h-28 overflow-y-auto">
                  {pinnedMessages.map((pm) => (
                    <div key={pm.id} className="flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => jumpToMessage(pm.id)}
                        className="text-left truncate flex-1 hover:text-[var(--accent)]"
                      >
                        {pm.text}
                      </button>
                      <button
                        type="button"
                        onClick={() => void togglePinChatMessage(selectedShopId, pm.id, false)}
                        aria-label="Unpin message"
                        className="p-1 text-[#858B95] hover:text-red-500 shrink-0"
                      >
                        <PinOff className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Message Timeline Canvas */}
          <div
            data-lenis-prevent
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 sm:px-5 py-3.5 sm:py-4 space-y-4"
          >
            {!activeShop ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12 gap-2 text-[#858B95]">
                <MessageSquareText className="w-9 h-9 opacity-40" />
                <p className="text-sm font-medium text-[#17191C] dark:text-[#F5F6F8]">
                  No shop selected
                </p>
                <p className="text-xs max-w-xs">
                  Choose a registered shop from the left list to view messages, linked orders, and
                  account details.
                </p>
              </div>
            ) : filteredMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12 gap-2.5 text-[#858B95]">
                <MessageSquareText className="w-9 h-9 text-[var(--accent)] opacity-80" />
                <p className="text-sm font-semibold text-[#17191C] dark:text-[#F5F6F8]">
                  {rawMessages.length > 0
                    ? 'No messages match your search'
                    : `Start a conversation with ${activeShopName}`}
                </p>
                <p className="text-xs max-w-xs">
                  {rawMessages.length > 0
                    ? 'Clear the filter or search text above to see the full conversation.'
                    : 'Send a direct update, attach a photo or document, or use + to insert a quick reply or order summary.'}
                </p>
              </div>
            ) : (
              groupedMessages.map((group) => (
                <div key={group.dateKey} className="space-y-5">
                  <div className="flex items-center gap-3">
                    <div className="h-px flex-1 bg-[#F0F1F4] dark:bg-[#23262E]" />
                    <span className="text-[11px] font-medium text-[#9298A3] select-none">
                      {group.label}
                    </span>
                    <div className="h-px flex-1 bg-[#F0F1F4] dark:bg-[#23262E]" />
                  </div>

                  {group.messages.map((msg) => {
                    const isCompanyMsg = msg.senderRole === 'super_admin';
                    const isMine = msg.senderUid === currentUser?.uid || isCompanyMsg;
                    const linkedOrderObj = msg.orderNumber
                      ? ordersByNumber[msg.orderNumber]
                      : undefined;
                    const reactionsEntries = getEmojiReactionEntries(msg.reactions);
                    const isHighlighted = highlightedMsgId === msg.id;
                    const bubbleTopTime = new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    });
                    const footerTime = formatMessageFooterTime(msg.createdAt);

                    return (
                      <HoldableMessageWrapper
                        id={`admin-chat-msg-${msg.id}`}
                        key={msg.id}
                        align={isCompanyMsg ? 'right' : 'left'}
                        selectMode={selectMode}
                        selected={selectedMsgIds.has(msg.id)}
                        highlighted={isHighlighted}
                        onLongPress={() => setActionPanelMsg(msg)}
                        onToggleSelect={() =>
                          setSelectedMsgIds((prev) => toggleMessageSelection(prev, msg.id))
                        }
                      >
                        <div
                          className={`flex flex-col ${
                            isCompanyMsg
                              ? 'items-end max-w-[86%] sm:max-w-[78%]'
                              : 'items-start max-w-[86%] sm:max-w-[76%]'
                          }`}
                        >
                            {/* Message Bubble Card (Modeled directly on reference) */}
                            <div
                              className={`w-full rounded-2xl px-4 py-3 text-[13.5px] space-y-2.5 ${
                                isCompanyMsg
                                  ? 'bg-[#F3F4F6] dark:bg-[#20232B] border border-[#E8EAEE] dark:border-[#2C303A] text-[#1F242B] dark:text-[#EEF0F4] rounded-br-sm'
                                  : 'bg-[#E6FAEE] dark:bg-emerald-950/35 border border-emerald-200/50 dark:border-emerald-800/40 text-[#1B2420] dark:text-[#ECFDF5] rounded-bl-sm'
                              }`}
                            >
                              {/* Top Bubble Header Row */}
                              <div className="flex items-center justify-between gap-4">
                                <span className="text-[13px] font-semibold text-[#17191C] dark:text-white truncate">
                                  {isCompanyMsg ? companyLabel : activeShopName}
                                </span>
                                {isCompanyMsg ? (
                                  <span
                                    title={msg.read ? 'Read by shop' : 'Delivered'}
                                    className="inline-flex items-center shrink-0"
                                  >
                                    {msg.read ? (
                                      <CheckCheck className="w-4 h-4 text-emerald-500" />
                                    ) : (
                                      <CheckCheck className="w-4 h-4 text-emerald-500/75" />
                                    )}
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-mono-num text-[#68707A] dark:text-[#9CA3AF] shrink-0">
                                    {bubbleTopTime}
                                  </span>
                                )}
                              </div>

                              {/* Quoted Reply */}
                              {msg.replyToId && msg.replyToText && (
                                <button
                                  type="button"
                                  onClick={() => jumpToMessage(msg.replyToId!)}
                                  className="w-full text-left rounded-xl px-2.5 py-1.5 text-xs bg-white/80 dark:bg-[#16181D]/80 border border-black/5 dark:border-white/10 hover:opacity-90"
                                >
                                  <div className="flex items-center gap-1 font-semibold text-[11px] text-[var(--accent)]">
                                    <Reply className="w-3 h-3 shrink-0" />
                                    <span className="truncate">
                                      {msg.replyToSender || 'Replied message'}
                                    </span>
                                  </div>
                                  <p className="truncate text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
                                    {msg.replyToText}
                                  </p>
                                </button>
                              )}

                              {/* Rich Attachment Content */}
                              <ChatAttachmentMessageContent
                                msg={msg}
                                isMineBubble={isCompanyMsg}
                                currentUid={currentUser?.uid}
                                onOpenLightbox={(img) => {
                                  if (selectMode) {
                                    setSelectedMsgIds((prev) => toggleMessageSelection(prev, msg.id));
                                  } else {
                                    setLightboxImage(img);
                                  }
                                }}
                                onVotePoll={(optionIndex, allowMultiple) =>
                                  void votePollOption(
                                    selectedShopId,
                                    msg.id,
                                    optionIndex,
                                    allowMultiple
                                  )
                                }
                                onToggleEventRsvp={() =>
                                  void toggleReactChatMessage(
                                    selectedShopId,
                                    msg.id,
                                    'rsvp:going'
                                  )
                                }
                                onCopyText={(val, label) => void handleCopy(val, label)}
                              />

                              {/* Message Body with Linkified URLs/Emails */}
                              {shouldRenderFallbackMessageText(msg) && (
                                <p className="leading-relaxed whitespace-pre-wrap break-words">
                                  {renderMessageText(msg.text)}
                                </p>
                              )}

                              {/* Order Reference Chips */}
                              {msg.orderNumber && (
                                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (onNavigate) onNavigate('orders');
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white dark:bg-[#16181D] border border-[#E5E7EB] dark:border-[#323642] text-xs font-medium text-[#17191C] dark:text-[#F5F6F8] hover:border-[var(--accent)] transition-colors shadow-2xs"
                                  >
                                    <Paperclip className="w-3 h-3 text-[#6B7280]" />
                                    <span className="font-mono-num">{msg.orderNumber}</span>
                                    {linkedOrderObj && (
                                      <span className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                                        · {linkedOrderObj.status}
                                      </span>
                                    )}
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Emoji Reactions Row */}
                            {reactionsEntries.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1 mt-1 px-0.5">
                                {reactionsEntries.map(([emoji, uids]) => {
                                  const reacted = Boolean(
                                    currentUser && uids.includes(currentUser.uid)
                                  );
                                  return (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={() =>
                                        void toggleReactChatMessage(selectedShopId, msg.id, emoji)
                                      }
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full border transition-colors ${
                                        reacted
                                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                                          : 'border-[#E6E8EC] dark:border-[#2E323C] bg-white dark:bg-[#1A1D24]'
                                      }`}
                                    >
                                      <span>{emoji}</span>
                                      <span className="text-[10.5px] font-mono-num">
                                        {uids.length}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            {/* Reaction Picker Popover */}
                            {reactionPickerMsgId === msg.id && (
                              <div className="mt-1 inline-flex items-center gap-1 px-2 py-1 rounded-xl border border-[#E6E8EC] dark:border-[#2E323C] bg-white dark:bg-[#1A1D24] shadow-md">
                                {QUICK_REACTION_EMOJIS.map((emoji) => (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => {
                                      void toggleReactChatMessage(selectedShopId, msg.id, emoji);
                                      setReactionPickerMsgId(null);
                                    }}
                                    aria-label={`React with ${emoji}`}
                                    className="w-7 h-7 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#252933] flex items-center justify-center text-sm"
                                  >
                                    {emoji}
                                  </button>
                                ))}
                              </div>
                            )}

                            {/* Quiet Message Sent / Received Footer + Hover Actions */}
                            <div
                              className={`flex flex-wrap items-center gap-2 mt-1 px-0.5 text-[10.5px] text-[#9298A3] ${
                                isCompanyMsg ? 'flex-row-reverse justify-start' : 'justify-start'
                              }`}
                            >
                              <span className="font-mono-num">
                                {isCompanyMsg ? 'Message Sent' : 'Message Received'}{' '}
                                <strong className="font-semibold text-[#525866] dark:text-[#A1A5AE]">
                                  {footerTime}
                                </strong>
                              </span>
                              {msg.editedAt && <span>· Edited</span>}
                              {msg.pinned && (
                                <span className="text-[var(--accent)] font-medium">· Pinned</span>
                              )}

                              <div className="inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyingTo(msg);
                                    composerRef.current?.focus();
                                  }}
                                  aria-label="Reply"
                                  title="Reply"
                                  className="p-0.5 rounded hover:text-[var(--accent)]"
                                >
                                  <Reply className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setReactionPickerMsgId((cur) =>
                                      cur === msg.id ? null : msg.id
                                    )
                                  }
                                  aria-label="React"
                                  title="React"
                                  className="p-0.5 rounded hover:text-[var(--accent)]"
                                >
                                  <Smile className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void togglePinChatMessage(selectedShopId, msg.id, !msg.pinned)
                                  }
                                  aria-label={msg.pinned ? 'Unpin' : 'Pin'}
                                  title={msg.pinned ? 'Unpin' : 'Pin'}
                                  className={`p-0.5 rounded ${
                                    msg.pinned ? 'text-[var(--accent)]' : 'hover:text-[var(--accent)]'
                                  }`}
                                >
                                  {msg.pinned ? (
                                    <PinOff className="w-3 h-3" />
                                  ) : (
                                    <Pin className="w-3 h-3" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleCopy(msg.text, 'Message copied.')}
                                  aria-label="Copy"
                                  title="Copy"
                                  className="p-0.5 rounded hover:text-[#17191C] dark:hover:text-white"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                                {isMine && (
                                  <button
                                    type="button"
                                    onClick={() => openEditMessage(msg)}
                                    aria-label="Edit"
                                    title="Edit"
                                    className="p-0.5 rounded hover:text-[var(--accent)]"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => enterSelectModeWith(msg.id)}
                                  aria-label="Select messages"
                                  title="Select"
                                  className="p-0.5 rounded hover:text-[var(--accent)]"
                                >
                                  <CheckSquare className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setActionPanelMsg(msg)}
                                  aria-label="More options"
                                  title="More options"
                                  className="p-0.5 rounded hover:text-[var(--accent)]"
                                >
                                  <MoreHorizontal className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingMsg(msg)}
                                  aria-label="Delete"
                                  title="Delete"
                                  className="p-0.5 rounded hover:text-red-500"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                      </HoldableMessageWrapper>
                    );
                  })}
                </div>
              ))
            )}
            <div ref={streamEndRef} />
          </div>

          {/* Bottom Composer Dock OR Multi-Select Action Bar */}
          {selectMode ? (
            <div className="px-3 sm:px-5 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))] sm:py-3 border-t border-[#E9EBEF] dark:border-[#262932] bg-white dark:bg-[#16181D] shrink-0">
              <MultiSelectActionBar
                selectedMessages={selectedMessages}
                totalVisibleCount={filteredMessages.length}
                deletableCount={deletableSelectedMessages.length}
                onCancel={exitSelectMode}
                onToggleSelectAll={handleToggleSelectAllVisible}
                onCopySelected={() => void handleCopySelectedMessages()}
                onDownloadSelected={handleDownloadSelectedMedia}
                onDeleteSelected={() => setBulkDeleteConfirmOpen(true)}
              />
            </div>
          ) : (
            <form
              onSubmit={handleSend}
              className="px-3 sm:px-5 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))] sm:py-3 border-t border-[#E9EBEF] dark:border-[#262932] bg-white dark:bg-[#16181D] space-y-2 shrink-0"
            >
              {/* Blocked Banner */}
              {activeConversation?.blocked && (
                <div className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300">
                  <span className="font-medium">
                    This shop is blocked. Unblock to resume sending messages.
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleToggleBlock()}
                    className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-semibold hover:opacity-90 shrink-0"
                  >
                    Unblock
                  </button>
                </div>
              )}

              {/* Reply Strip */}
              {replyingTo && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#F4F5F7] dark:bg-[#1E2128] text-xs max-w-full">
                    <Reply className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                    <span className="truncate max-w-[220px] text-[#374151] dark:text-[#D1D5DB]">
                      {replyingTo.text}
                    </span>
                    <button
                      type="button"
                      onClick={() => setReplyingTo(null)}
                      aria-label="Cancel reply"
                      className="text-[#858B95] hover:text-red-500"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {attachments.length > 0 && (
                <PendingAttachmentPreviewBar
                  attachments={attachments}
                  onClear={() => setAttachments([])}
                  onRemoveAt={(idx) =>
                    setAttachments((prev) => prev.filter((_, i) => i !== idx))
                  }
                  onAddMore={() => mediaPickerTriggerRef.current?.()}
                />
              )}

              {attachmentError && (
                <div
                  role="alert"
                  className="px-3 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300"
                >
                  {attachmentError}
                </div>
              )}

              {/* Reference Chat Input Bar: [ (+) ]  [ Message... (Mic) ]  [ (Send) ] */}
              <div className="flex items-end gap-2 relative">
                <ChatAttachmentModalsAndPickers
                  menuOpen={attachMenuOpen}
                  onCloseMenu={() => setAttachMenuOpen(false)}
                  onStageAttachment={(att) =>
                    setAttachments((prev) =>
                      att.type === 'image' || att.type === 'camera'
                        ? [...prev.filter((a) => a.type === 'image' || a.type === 'camera'), att].slice(
                            0,
                            MAX_MULTI_IMAGES_PER_SEND
                          )
                        : [att]
                    )
                  }
                  onStageAttachments={(atts) =>
                    setAttachments((prev) => {
                      const existingImages = prev.filter(
                        (a) => a.type === 'image' || a.type === 'camera'
                      );
                      return [...existingImages, ...atts].slice(0, MAX_MULTI_IMAGES_PER_SEND);
                    })
                  }
                  onSendImmediate={handleSendImmediateAttachment}
                  onAttachmentError={setAttachmentError}
                  availableContacts={adminDirectoryContacts}
                  defaultEventLocation={activeShop?.deliveryAddress || settings.businessAddress}
                  userUid={currentUser?.uid}
                  notifyToast={notifyToast}
                  mediaPickerTriggerRef={mediaPickerTriggerRef}
                />

                {voiceRecorderOpen ? (
                  <InlineVoiceRecorderBar
                    resetKey={selectedShopId}
                    disabled={sending || !activeShop || Boolean(activeConversation?.blocked)}
                    onCancel={() => setVoiceRecorderOpen(false)}
                    onSend={handleSendVoiceNote}
                    onError={(msg) => setAttachmentError(msg)}
                  />
                ) : (
                  <>
                    {/* Left Standalone Circular + Button -> Opens 8-item WhatsApp Attachment Popup */}
                    <button
                      type="button"
                      data-testid="chat-attach-button"
                      disabled={!activeShop || Boolean(activeConversation?.blocked)}
                      onClick={() => {
                        setAttachMenuOpen((v) => !v);
                      }}
                      aria-label="Attach document, photo, camera, audio, contact, poll, event, or sticker"
                      aria-expanded={attachMenuOpen}
                      title="Attach files & media"
                      className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-all disabled:opacity-40 ${
                        attachMenuOpen || attachments.length > 0
                          ? 'bg-[var(--accent-soft)] border border-[var(--accent)] text-[var(--accent)]'
                          : 'bg-[#F4F5F7] dark:bg-[#22252B] border border-[#E6E8EC] dark:border-[#2E323C] text-[#17191C] dark:text-[#F5F6F8] hover:border-[var(--accent)]'
                      }`}
                    >
                      <Plus
                        className={`w-5 h-5 transition-transform duration-200 ${
                          attachMenuOpen ? 'rotate-45' : 'rotate-0'
                        }`}
                        strokeWidth={2}
                      />
                    </button>

                    {/* Center Rounded Message Pill + Inline Voice Record Mic */}
                    <div className="flex-1 min-w-0 flex items-center gap-0.5 rounded-full bg-[#F4F5F7] dark:bg-[#22252B] border border-[#E6E8EC] dark:border-[#2E323C] pl-4 pr-1.5 py-0.5 min-h-[44px] focus-within:border-[var(--accent)] focus-within:bg-white dark:focus-within:bg-[#191B20] transition-colors">
                      <textarea
                        ref={composerRef}
                        rows={1}
                        disabled={!activeShop || Boolean(activeConversation?.blocked)}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value.slice(0, 2000))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void submitMessage();
                          }
                        }}
                        placeholder={
                          activeConversation?.blocked
                            ? 'Messaging paused while shop is blocked'
                            : 'Message...'
                        }
                        aria-label="Type your message"
                        className="flex-1 min-w-0 w-full py-2 text-base sm:text-sm bg-transparent border-0 text-[#17191C] dark:text-[#F5F6F8] placeholder:text-[#8E939E] resize-none min-h-[40px] max-h-24 outline-none disabled:opacity-50 leading-snug"
                      />

                      <button
                        type="button"
                        data-testid="chat-voice-record-button"
                        disabled={!activeShop || Boolean(activeConversation?.blocked)}
                        onClick={() => {
                          setAttachMenuOpen(false);
                          setAttachmentError(null);
                          setVoiceRecorderOpen(true);
                        }}
                        aria-label="Record voice message"
                        title="Record voice message"
                        className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors disabled:opacity-40 text-[#374151] dark:text-[#C5CAD3] hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Mic className="w-[18px] h-[18px]" />
                      </button>
                    </div>

                    {/* Right Dark Capsule Send Button */}
                    <button
                      type="submit"
                      disabled={
                        sending ||
                        !activeShop ||
                        Boolean(activeConversation?.blocked) ||
                        (!draft.trim() && attachments.length === 0)
                      }
                      aria-label="Send message"
                      title="Send message"
                      className="h-11 min-w-[54px] px-4 rounded-full bg-[#17191C] dark:bg-[var(--accent)] text-white dark:text-[var(--accent-foreground)] hover:opacity-90 disabled:opacity-45 flex items-center justify-center shrink-0 transition-opacity shadow-xs"
                    >
                      <ArrowUp className="w-[18px] h-[18px]" strokeWidth={2.4} />
                    </button>
                  </>
                )}
              </div>
            </form>
          )}
        </section>

        {/* COLUMN 3: Right Shop & Contact Inspector (Desktop xl+) */}
        <aside
          aria-label="Shop details and settings"
          className="hidden xl:flex xl:w-[300px] 2xl:w-[320px] shrink-0 border-l border-[#E9EBEF] dark:border-[#262932] flex-col bg-white dark:bg-[#16181D] h-full min-h-0"
        >
          <div className="h-14 px-4 border-b border-[#E9EBEF] dark:border-[#262932] flex items-center justify-between shrink-0">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#6B7280] dark:text-[#9CA3AF]">
              Shop Details
            </span>
          </div>
          <InspectorBody />
        </aside>
      </div>

      {/* Tablet / Mobile Slide-Over Inspector Drawer (< xl) */}
      {inspectorOpenMobile && (
        <div data-lenis-prevent className="xl:hidden fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            onClick={() => setInspectorOpenMobile(false)}
          />
          <div className="relative z-10 w-full max-w-[340px] bg-white dark:bg-[#16181D] h-full shadow-2xl border-l border-[#E9EBEF] dark:border-[#262932] flex flex-col">
            <div className="h-14 px-4 border-b border-[#E9EBEF] dark:border-[#262932] flex items-center justify-between shrink-0">
              <span className="text-sm font-semibold text-[#17191C] dark:text-[#F5F6F8]">
                Shop Details
              </span>
              <button
                type="button"
                onClick={() => setInspectorOpenMobile(false)}
                aria-label="Close shop details"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#6B7280] hover:bg-[#F4F5F7] dark:hover:bg-[#22252E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <InspectorBody />
            </div>
          </div>
        </div>
      )}

      {/* Image Lightbox Modal */}
      <Modal
        open={Boolean(lightboxImage)}
        onClose={() => setLightboxImage(null)}
        title={lightboxImage?.name || 'Image Preview'}
        maxWidth="max-w-3xl"
      >
        {lightboxImage && (
          <div className="flex flex-col items-center gap-3">
            <img
              src={lightboxImage.url}
              alt={lightboxImage.name}
              referrerPolicy="no-referrer"
              className="max-h-[68vh] w-auto rounded-xl object-contain border border-[#E9EBEF] dark:border-[#30333A]"
            />
            <button
              type="button"
              onClick={() => triggerMediaDownload(lightboxImage.url, lightboxImage.name || 'image.jpg')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold hover:opacity-90 transition-opacity"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Image</span>
            </button>
          </div>
        )}
      </Modal>

      {/* Edit Message Modal */}
      <Modal
        open={Boolean(editingMsg)}
        onClose={() => setEditingMsg(null)}
        title="Edit Message"
        subtitle="Update your sent message text."
        maxWidth="max-w-md"
      >
        {editingMsg && (
          <form onSubmit={handleSaveEditMessage} className="space-y-4">
            <textarea
              rows={3}
              required
              value={editingMsgText}
              onChange={(e) => setEditingMsgText(e.target.value)}
              aria-label="Edit message text"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingMsg(null)}
                className="px-4 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingMsgEdit || !editingMsgText.trim()}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] disabled:opacity-50"
              >
                {savingMsgEdit ? 'Saving...' : 'Save Message'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Flag / Report Conversation Modal */}
      <Modal
        open={flagModalOpen}
        onClose={() => setFlagModalOpen(false)}
        title="Report / Flag Conversation"
        subtitle={`Add an internal reason for flagging ${activeShopName}.`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveFlag} className="space-y-4">
          <textarea
            rows={3}
            value={flagReasonDraft}
            onChange={(e) => setFlagReasonDraft(e.target.value.slice(0, 300))}
            placeholder="e.g. Payment dispute on invoice, urgent dispatch follow-up needed..."
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFlagModalOpen(false)}
              className="px-4 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-amber-600 text-white hover:opacity-95"
            >
              Flag Thread
            </button>
          </div>
        </form>
      </Modal>

      {/* Block / Unblock Confirmation Modal */}
      <Modal
        open={blockConfirmOpen}
        onClose={() => setBlockConfirmOpen(false)}
        title={activeConversation?.blocked ? 'Unblock Shop Messaging' : 'Block Shop Messaging'}
        subtitle={
          activeConversation?.blocked
            ? `Re-enable direct messages with ${activeShopName}?`
            : `Pause direct messages with ${activeShopName}? You can unblock at any time.`
        }
        maxWidth="max-w-sm"
      >
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setBlockConfirmOpen(false)}
            className="px-4 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleToggleBlock()}
            className={`px-4 py-2 text-xs font-semibold rounded-xl text-white ${
              activeConversation?.blocked ? 'bg-emerald-600' : 'bg-red-600'
            }`}
          >
            {activeConversation?.blocked ? 'Unblock Shop' : 'Block Shop'}
          </button>
        </div>
      </Modal>

      {/* Admin Broadcast Modal */}
      <Modal
        open={broadcastOpen}
        onClose={() => setBroadcastOpen(false)}
        title="Broadcast Message to Shops"
        subtitle="Send an update, price notice, or dispatch schedule directly to multiple shop threads at once."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSendBroadcast} className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#858B95]">
                Recipients ({broadcastShopIds.length}/{shops.length} selected)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBroadcastShopIds(shops.map((s) => s.uid))}
                  className="text-[var(--accent)] hover:underline"
                >
                  Select All
                </button>
                <span aria-hidden="true" className="text-[#858B95]">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => setBroadcastShopIds([])}
                  className="text-[#858B95] hover:text-[#17191C] dark:hover:text-white"
                >
                  Clear
                </button>
              </div>
            </div>
            <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
              {shops.map((shop) => {
                const checked = broadcastShopIds.includes(shop.uid);
                return (
                  <label
                    key={shop.uid}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[#E9EBEF] dark:border-[#30333A]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setBroadcastShopIds((prev) =>
                            prev.includes(shop.uid)
                              ? prev.filter((id) => id !== shop.uid)
                              : [...prev, shop.uid]
                          )
                        }
                        className="rounded"
                      />
                      <span className="font-medium truncate">
                        {shop.shopName || shop.fullName}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#858B95] capitalize shrink-0">
                      {shop.accountStatus}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <BroadcastImagesPicker
            images={broadcastImages}
            onChange={setBroadcastImages}
            onError={(msg) => notifyToast('error', msg)}
            disabled={sendingBroadcast}
          />

          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">
              Broadcast Message{broadcastImages.length > 0 ? ' (optional caption)' : ''}
            </label>
            <textarea
              rows={4}
              required={broadcastImages.length === 0}
              value={broadcastText}
              onChange={(e) => setBroadcastText(e.target.value.slice(0, 2000))}
              placeholder="e.g. Fresh stock of spices and edible oils has arrived. Place orders before 4 PM for tomorrow morning dispatch."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setBroadcastOpen(false)}
              className="px-4 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                sendingBroadcast ||
                (!broadcastText.trim() && broadcastImages.length === 0) ||
                broadcastShopIds.length === 0
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] disabled:opacity-50"
            >
              <Megaphone className="w-3.5 h-3.5" />
              <span>
                {sendingBroadcast
                  ? 'Sending...'
                  : `Send${broadcastImages.length > 0 ? ` (${broadcastImages.length} img)` : ''} to ${
                      broadcastShopIds.length
                    } Shop${broadcastShopIds.length === 1 ? '' : 's'}`}
              </span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Hold / Context Menu Action Panel */}
      <MessageActionPanel
        message={actionPanelMsg}
        senderLabel={
          actionPanelMsg?.senderRole === 'super_admin' ? companyLabel : activeShopName
        }
        currentUid={currentUser?.uid}
        canEdit={Boolean(
          actionPanelMsg &&
            (actionPanelMsg.senderUid === currentUser?.uid ||
              actionPanelMsg.senderRole === 'super_admin')
        )}
        canDelete={Boolean(actionPanelMsg)}
        canPin
        onClose={() => setActionPanelMsg(null)}
        onReact={(emoji) => {
          if (actionPanelMsg && selectedShopId) {
            void toggleReactChatMessage(selectedShopId, actionPanelMsg.id, emoji);
          }
        }}
        onReply={() => {
          if (actionPanelMsg) {
            setReplyingTo(actionPanelMsg);
            composerRef.current?.focus();
          }
        }}
        onCopy={() => {
          if (actionPanelMsg) {
            void handleCopy(actionPanelMsg.text, 'Message copied.');
          }
        }}
        onDownload={() => {
          if (actionPanelMsg?.attachmentUrl) {
            triggerMediaDownload(
              actionPanelMsg.attachmentUrl,
              getChatDownloadFilename(actionPanelMsg)
            );
          }
        }}
        onTogglePin={() => {
          if (actionPanelMsg && selectedShopId) {
            void togglePinChatMessage(
              selectedShopId,
              actionPanelMsg.id,
              !actionPanelMsg.pinned
            );
          }
        }}
        onSelect={() => {
          if (actionPanelMsg) {
            enterSelectModeWith(actionPanelMsg.id);
          }
        }}
        onEdit={() => {
          if (actionPanelMsg) {
            openEditMessage(actionPanelMsg);
          }
        }}
        onDelete={() => {
          if (actionPanelMsg) {
            setDeletingMsg(actionPanelMsg);
          }
        }}
      />

      {/* Delete Message Confirmation */}
      <ConfirmDeleteModal
        open={Boolean(deletingMsg)}
        title="Delete Message"
        itemName={deletingMsg ? deletingMsg.text.slice(0, 60) : undefined}
        description="This permanently removes the message from this conversation."
        confirmLabel="Delete Message"
        onCancel={() => setDeletingMsg(null)}
        onConfirm={async () => {
          if (deletingMsg && selectedShopId) {
            await deleteChatMessage(selectedShopId, deletingMsg.id);
          }
        }}
      />

      {/* Bulk Delete Selected Messages Confirmation */}
      <ConfirmDeleteModal
        open={bulkDeleteConfirmOpen}
        title={`Delete ${deletableSelectedMessages.length} Message${
          deletableSelectedMessages.length === 1 ? '' : 's'
        }`}
        description="This permanently removes all selected messages (text, voice notes, and images) from this conversation."
        confirmLabel="Delete Selected"
        onCancel={() => setBulkDeleteConfirmOpen(false)}
        onConfirm={async () => {
          if (!selectedShopId) return;
          for (const msg of deletableSelectedMessages) {
            await deleteChatMessage(selectedShopId, msg.id);
          }
          setBulkDeleteConfirmOpen(false);
          exitSelectMode();
        }}
      />
    </div>
  );
}
