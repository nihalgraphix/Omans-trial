import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bell,
  Check,
  CheckCheck,
  CheckSquare,
  ChevronDown,
  Copy,
  Download,
  Edit3,
  MessageSquare,
  Mic,
  MoreHorizontal,
  Package,
  Pin,
  PinOff,
  Plus,
  Reply,
  Search,
  ShieldCheck,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { LiquidSegmentedControl } from '../../components/ui/LiquidBento';
import { handleLandscapeRailWheel } from '../../utils/scrollRail';
import { NotificationGlyphBadge } from '../../components/notifications/NotificationGlyphBadge';
import { LIQUID_EASE, LIQUID_SPRING } from '../../utils/liquidMotion';
import type { AppNotification, ChatMessage } from '../../types';
import {
  filterChatMessages,
  formatChatBubbleTimestamp,
  getEmojiReactionEntries,
  groupMessagesByDate,
  QUICK_REACTION_EMOJIS,
  type ChatMessageFilter,
} from '../../utils/chatUtils';
import { formatCurrency } from '../../utils/accounting';
import {
  formatRelativeTime,
  getNotificationCategoryLabel,
  partitionNotifications,
  resolveNotificationDestination,
} from '../../utils/notifications';
import { EmptyState, Modal, SectionHeader, UserAvatar } from '../../components/ui/Primitives';
import { ConfirmDeleteModal } from '../../components/ui/ConfirmDeleteModal';
import { BulkActionBar, SelectToggleButton, SelectionCheckbox } from '../../components/ui/BulkActionBar';
import {
  clearSelection,
  getSelectedVisibleIds,
  getSelectionState,
  pruneSelection,
  runBulkDelete,
  toggleSelectAllVisible,
  toggleSelectionId,
} from '../../utils/bulkSelection';
import { AdminMessagesDesk } from '../../components/admin/AdminMessagesDesk';
import {
  ChatAttachmentModalsAndPickers,
  PendingAttachmentPreviewBar,
  type PendingChatAttachment,
  type SendRichAttachmentParams,
} from '../../components/chat/ChatAttachmentMenu';
import {
  ChatAttachmentMessageContent,
  shouldRenderFallbackMessageText,
} from '../../components/chat/ChatAttachmentMessageContent';
import {
  InlineVoiceRecorderBar,
  type VoiceNotePayload,
} from '../../components/chat/InlineVoiceRecorder';
import { HoldableMessageWrapper } from '../../components/chat/HoldableMessageWrapper';
import { MessageActionPanel } from '../../components/chat/MessageActionPanel';
import { MultiSelectActionBar } from '../../components/chat/MultiSelectActionBar';
import {
  buildMultiMessageCopyText,
  collectDownloadableMedia,
  computeOutgoingChatPayloads,
  getChatDownloadFilename,
  getDeletableSelectedMessages,
  MAX_MULTI_IMAGES_PER_SEND,
  toggleMessageSelection,
  triggerMediaDownload,
} from '../../utils/chatActions';
import { resolveEffectiveAvatarUrl } from '../../utils/profileUtils';

export function MessagesView({
  initialShopId,
  onBack,
  onNavigate,
  onOpenLedger,
  onChatThreadOpenChange,
}: {
  initialShopId?: string | null;
  onBack?: () => void;
  onNavigate?: (tab: string) => void;
  onOpenLedger?: (shopId: string) => void;
  onChatThreadOpenChange?: (isOpen: boolean) => void;
}) {
  const {
    currentUser,
    isSuperAdmin,
    settings,
    users,
    orders,
    payments,
    shopLedgers,
    notifications,
    conversations,
    messagesByConversation,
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
  } = useApp();

  const shops = useMemo(() => users.filter((u) => u.role !== 'super_admin'), [users]);

  if (isSuperAdmin) {
    return (
      <AdminMessagesDesk
        currentUser={currentUser}
        settings={settings}
        shops={shops}
        orders={orders}
        payments={payments}
        shopLedgers={shopLedgers}
        notifications={notifications}
        conversations={conversations}
        messagesByConversation={messagesByConversation}
        initialShopId={initialShopId}
        onBack={onBack}
        onNavigate={onNavigate}
        onOpenLedger={onOpenLedger}
        onChatThreadOpenChange={onChatThreadOpenChange}
        sendChatMessage={sendChatMessage}
        editChatMessage={editChatMessage}
        deleteChatMessage={deleteChatMessage}
        togglePinChatMessage={togglePinChatMessage}
        toggleReactChatMessage={toggleReactChatMessage}
        votePollOption={votePollOption}
        broadcastChatMessage={broadcastChatMessage}
        markConversationRead={markConversationRead}
        updateConversationMeta={updateConversationMeta}
        subscribeToConversation={subscribeToConversation}
        notifyToast={notifyToast}
      />
    );
  }

  return <ShopMessagesViewInner onBack={onBack} />;
}

function ShopMessagesViewInner({ onBack }: { onBack?: () => void }) {
  const {
    currentUser,
    settings,
    users,
    orders,
    products,
    conversations,
    messagesByConversation,
    sendChatMessage,
    editChatMessage,
    deleteChatMessage,
    togglePinChatMessage,
    toggleReactChatMessage,
    votePollOption,
    markConversationRead,
    subscribeToConversation,
    notifyToast,
  } = useApp();

  const adminUser = useMemo(() => users.find((u) => u.role === 'super_admin'), [users]);
  const activeShopId = currentUser?.uid || '';

  // Header search & filter drawer toggle
  const [searchToolsOpen, setSearchToolsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [threadFilter, setThreadFilter] = useState<ChatMessageFilter>('all');
  const [contextCardDismissed, setContextCardDismissed] = useState(false);

  // Composer state
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<PendingChatAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [voiceRecorderOpen, setVoiceRecorderOpen] = useState(false);
  const [sending, setSending] = useState(false);

  // Message interactions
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

  const streamEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const mediaPickerTriggerRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setReplyingTo(null);
    setReactionPickerMsgId(null);
    setActionPanelMsg(null);
    setSelectMode(false);
    setSelectedMsgIds(new Set());
    setAttachments([]);
    setShowPinnedList(false);
    setAttachMenuOpen(false);
    setVoiceRecorderOpen(false);
  }, [activeShopId]);

  const adminAvatarUrl =
    resolveEffectiveAvatarUrl(adminUser, settings.adminAvatarUrl) || settings.adminAvatarUrl;
  const adminDisplayName =
    settings.adminDisplayName || `${settings.brandName || 'Wholesale'} Support`;
  const adminRoleTitle = settings.adminTitle || 'Support & Dispatch';

  const shopDisplayName = currentUser?.shopName || currentUser?.fullName || 'Shop';

  const activeConversation = useMemo(
    () => conversations.find((c) => c.shopId === activeShopId),
    [conversations, activeShopId]
  );
  const activeUnreadCount = activeConversation ? activeConversation.unreadByShop : 0;

  useEffect(() => {
    if (activeShopId) {
      subscribeToConversation(activeShopId);
    }
  }, [activeShopId, subscribeToConversation]);

  useEffect(() => {
    if (activeShopId && activeUnreadCount > 0) {
      void markConversationRead(activeShopId);
    }
  }, [activeShopId, activeUnreadCount, markConversationRead]);

  const rawMessages = messagesByConversation[activeShopId] ?? [];

  const pinnedMessages = useMemo(
    () => rawMessages.filter((m) => Boolean(m.pinned)),
    [rawMessages]
  );

  const filteredMessages = useMemo(
    () => filterChatMessages(rawMessages, { query: searchQuery, filter: threadFilter }),
    [rawMessages, searchQuery, threadFilter]
  );

  const groupedMessages = useMemo(
    () => groupMessagesByDate(filteredMessages),
    [filteredMessages]
  );

  useEffect(() => {
    if (!searchQuery.trim() && threadFilter === 'all') {
      streamEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [rawMessages.length, activeShopId, searchQuery, threadFilter]);

  const relevantOrders = useMemo(
    () =>
      orders
        .filter((o) => o.shopId === activeShopId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 15),
    [orders, activeShopId]
  );

  const ordersByNumber = useMemo(() => {
    const map: Record<string, (typeof orders)[number]> = {};
    orders.forEach((o) => {
      map[o.orderNumber] = o;
    });
    return map;
  }, [orders]);

  const productsById = useMemo(() => {
    const map: Record<string, (typeof products)[number]> = {};
    products.forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [products]);

  const latestActiveOrder = useMemo(() => {
    return (
      relevantOrders.find(
        (o) => o.status === 'Pending' || o.status === 'Approved' || o.status === 'Amendment Requested'
      ) || relevantOrders[0]
    );
  }, [relevantOrders]);

  const mediaCount = useMemo(
    () => rawMessages.filter((m) => Boolean(m.attachmentName || m.attachmentUrl)).length,
    [rawMessages]
  );
  const orderRefCount = useMemo(
    () => rawMessages.filter((m) => Boolean(m.orderNumber)).length,
    [rawMessages]
  );

  const jumpToMessage = (messageId: string) => {
    setThreadFilter('all');
    setSearchQuery('');
    setShowPinnedList(false);
    window.setTimeout(() => {
      const el = document.getElementById(`chat-msg-${messageId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedMsgId(messageId);
        window.setTimeout(() => setHighlightedMsgId(null), 1800);
      }
    }, 60);
  };

  const selectedMessages = useMemo(
    () => rawMessages.filter((m) => selectedMsgIds.has(m.id)),
    [rawMessages, selectedMsgIds]
  );

  const deletableSelectedMessages = useMemo(
    () =>
      getDeletableSelectedMessages(selectedMessages, {
        isSuperAdmin: false,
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
      m.senderRole === 'super_admin' ? adminDisplayName : shopDisplayName
    );
    await handleCopyText(text);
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
    if ((!draft.trim() && attachments.length === 0) || !activeShopId || sending) return;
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
          shopId: activeShopId,
          shopName: currentUser?.shopName || 'Wholesale Shop',
          text: p.text,
          attachmentName: p.attachmentName,
          attachmentType: p.attachmentType,
          attachmentUrl: p.attachmentUrl,
          replyToId: i === 0 ? replyingTo?.id : undefined,
          replyToSender:
            i === 0 && replyingTo
              ? replyingTo.senderRole === 'super_admin'
                ? adminDisplayName
                : shopDisplayName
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
    if (!activeShopId) return;
    await sendChatMessage({
      shopId: activeShopId,
      shopName: currentUser?.shopName || 'Wholesale Shop',
      text: rich.text,
      attachmentName: rich.attachmentName,
      attachmentType: rich.attachmentType,
      attachmentUrl: rich.attachmentUrl,
      replyToId: replyingTo?.id,
      replyToSender: replyingTo
        ? replyingTo.senderRole === 'super_admin'
          ? adminDisplayName
          : shopDisplayName
        : undefined,
      replyToText: replyingTo?.text,
    });
    setReplyingTo(null);
  };

  const shopDirectoryContacts = useMemo(() => {
    const list: { id: string; name: string; org?: string; phone: string; email?: string }[] = [];
    if (adminUser?.phone || settings.contactPhone) {
      list.push({
        id: 'admin-desk',
        name: adminDisplayName,
        org: settings.brandName || 'Wholesale Dispatch',
        phone: adminUser?.phone || settings.contactPhone,
        email: adminUser?.email || settings.contactEmail,
      });
    }
    if (currentUser?.phone) {
      list.push({
        id: currentUser.uid,
        name: currentUser.ownerName || currentUser.fullName,
        org: currentUser.shopName || 'My Shop',
        phone: currentUser.phone,
        email: currentUser.email,
      });
    }
    return list;
  }, [adminUser, adminDisplayName, currentUser, settings.brandName, settings.contactEmail, settings.contactPhone]);

  const handleSendVoiceNote = async (voice: VoiceNotePayload) => {
    if (!activeShopId) return;
    setAttachmentError(null);
    await handleSendImmediateAttachment(voice);
  };

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notifyToast('info', 'Message copied to clipboard.');
    } catch {
      notifyToast('error', 'Unable to access clipboard.');
    }
  };

  const openEditMessage = (msg: ChatMessage) => {
    setEditingMsg(msg);
    setEditingMsgText(msg.text);
  };

  const handleSaveEditMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMsg || !activeShopId || !editingMsgText.trim()) return;
    setSavingMsgEdit(true);
    try {
      await editChatMessage(activeShopId, editingMsg.id, editingMsgText.trim());
      setEditingMsg(null);
    } finally {
      setSavingMsgEdit(false);
    }
  };

  const toolsExpanded = searchToolsOpen || Boolean(searchQuery.trim()) || threadFilter !== 'all';

  return (
    <div
      data-lenis-prevent
      className="w-full max-w-4xl mx-auto flex-1 h-full min-h-0 rounded-none border-0 md:flex-none md:h-[calc(100dvh-9rem)] md:max-h-[660px] md:min-h-[360px] flex flex-col bg-[#F7F8FA] dark:bg-[#101114] md:rounded-2xl md:border md:border-[#E9EBEF] md:dark:border-[#30333A] md:shadow-sm overflow-hidden"
    >
      {/* Top Chat Bar matching clean centered mobile chat aesthetic */}
      <div className="shrink-0 bg-white dark:bg-[#191B20] border-b border-[#E9EBEF] dark:border-[#30333A]">
        <div className="h-[54px] sm:h-14 px-3 sm:px-5 flex items-center justify-between gap-2.5 w-full">
          {/* Left slot: back button on mobile (< md) + single contact avatar */}
          <div className="flex items-center gap-2.5 shrink-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back to shop"
                className="md:hidden w-10 h-10 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#22252B] flex items-center justify-center text-[#17191C] dark:text-[#F5F5F5] transition-colors"
              >
                <ArrowLeft className="w-[18px] h-[18px]" />
              </button>
            )}
            <UserAvatar
              src={adminAvatarUrl}
              name={adminDisplayName}
              fallbackName={settings.brandName}
              size="md"
              tone="accent"
            />
          </div>

          {/* Center slot: Contact identity + quiet online status */}
          <div className="flex-1 min-w-0 text-left px-1">
            <div className="inline-flex items-center justify-start gap-1 max-w-full">
              <h2 className="text-[15px] sm:text-base font-semibold tracking-tight text-[#17191C] dark:text-[#F5F5F5] truncate">
                {adminDisplayName}
              </h2>
              <ShieldCheck
                className="w-3.5 h-3.5 text-[var(--accent)] shrink-0"
                aria-label="Verified Desk"
              />
            </div>
            <p className="text-[11px] text-[#858B95] dark:text-[#A1A5AE] truncate leading-tight">
              online · {adminRoleTitle}
            </p>
          </div>

          {/* Right slot: Search/filter toggle button */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchToolsOpen((v) => !v)}
              aria-label={toolsExpanded ? 'Close message filters' : 'Search or filter messages'}
              aria-expanded={toolsExpanded}
              title="Search & filter messages"
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                toolsExpanded
                  ? 'border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#22252B] text-[#525866] dark:text-[#A1A5AE] hover:text-[#17191C] dark:hover:text-white'
              }`}
            >
              {toolsExpanded ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Collapsible Search & Filter Toolbar */}
        {toolsExpanded && (
          <div className="px-3.5 sm:px-6 pb-3 pt-1 border-t border-[#F0F1F5] dark:border-[#262932] max-w-4xl mx-auto w-full space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#858B95] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search messages or order #..."
                  aria-label="Search messages"
                  className="w-full pl-8 pr-8 py-1.5 text-base sm:text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#858B95] hover:text-[#17191C] dark:hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div
                data-lenis-prevent
                onWheel={handleLandscapeRailWheel}
                className="landscape-scroll-rail flex items-center flex-nowrap justify-start gap-2 max-w-full min-w-0 overflow-x-auto"
              >
                <LiquidSegmentedControl<ChatMessageFilter>
                  size="sm"
                  ariaLabel="Filter messages"
                  value={threadFilter}
                  onChange={setThreadFilter}
                  options={[
                    { id: 'all', label: `All (${rawMessages.length})` },
                    { id: 'pinned', label: `Pinned (${pinnedMessages.length})` },
                    { id: 'orders', label: `Orders (${orderRefCount})` },
                    { id: 'media', label: `Media (${mediaCount})` },
                  ]}
                />
                {(searchQuery || threadFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setThreadFilter('all');
                    }}
                    className="text-xs font-medium text-[var(--accent)] hover:underline whitespace-nowrap"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Scrollable Chat Stream */}
      <div
        data-lenis-prevent
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-5 py-3 sm:py-4"
      >
        <div className="max-w-3xl mx-auto w-full space-y-4">
          {/* Pinned Message Card OR Active Order Reference Card (matches clean white product card below header in reference) */}
          {pinnedMessages.length > 0 ? (
            <div className="rounded-[20px] bg-white dark:bg-[#191B20] border border-[#EAECEF] dark:border-[#30333A] shadow-[0_4px_16px_rgba(16,17,20,0.04)] p-3">
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => jumpToMessage(pinnedMessages[pinnedMessages.length - 1].id)}
                  className="flex items-center gap-3 text-left min-w-0 flex-1 hover:opacity-85"
                >
                  <div className="w-11 h-11 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                    <Pin className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#17191C] dark:text-[#F5F5F5] truncate">
                      {pinnedMessages[pinnedMessages.length - 1].text}
                    </div>
                    <div className="text-[11px] text-[#858B95] font-mono-num mt-0.5">
                      Pinned{pinnedMessages.length > 1 ? ` (${pinnedMessages.length})` : ''} ·{' '}
                      {formatChatBubbleTimestamp(pinnedMessages[pinnedMessages.length - 1].createdAt)}
                    </div>
                  </div>
                </button>
                {pinnedMessages.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setShowPinnedList((v) => !v)}
                    className="text-[11px] font-medium text-[#858B95] hover:text-[#17191C] dark:hover:text-white whitespace-nowrap px-2 py-1"
                  >
                    {showPinnedList ? 'Hide' : 'View all'}
                  </button>
                )}
              </div>
              {showPinnedList && pinnedMessages.length > 1 && (
                <div className="mt-2.5 pt-2.5 border-t border-[#E9EBEF] dark:border-[#30333A] space-y-1.5 max-h-32 overflow-y-auto">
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
                        onClick={() => void togglePinChatMessage(activeShopId, pm.id, false)}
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
          ) : (
            latestActiveOrder &&
            !contextCardDismissed && (
              <div className="rounded-[20px] bg-white dark:bg-[#191B20] border border-[#EAECEF] dark:border-[#30333A] shadow-[0_4px_16px_rgba(16,17,20,0.04)] p-2.5 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setDraft((prev) =>
                      (prev.trim()
                        ? `${prev.trim()} ${latestActiveOrder.orderNumber}`
                        : `${latestActiveOrder.orderNumber} `
                      ).slice(0, 2000)
                    );
                    composerRef.current?.focus();
                  }}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left hover:opacity-90"
                  title="Tap to insert this order number in your message"
                >
                  {(() => {
                    const firstItem = latestActiveOrder.items[0];
                    const firstProd = firstItem ? productsById[firstItem.productId] : undefined;
                    if (firstProd?.imageUrl) {
                      return (
                        <img
                          src={firstProd.imageUrl}
                          alt={firstItem?.productName || latestActiveOrder.orderNumber}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-2xl object-cover border border-[#E9EBEF] dark:border-[#30333A] shrink-0"
                        />
                      );
                    }
                    return (
                      <div className="w-12 h-12 rounded-2xl bg-[#F7F8FA] dark:bg-[#22252B] border border-[#E9EBEF] dark:border-[#30333A] flex items-center justify-center text-[#858B95] shrink-0">
                        <Package className="w-5 h-5" />
                      </div>
                    );
                  })()}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs sm:text-sm font-medium text-[#17191C] dark:text-[#F5F5F5] truncate">
                      Order {latestActiveOrder.orderNumber} · {latestActiveOrder.status}
                    </div>
                    <div className="text-sm font-semibold font-mono-num text-[#17191C] dark:text-[#F5F5F5] mt-0.5">
                      {formatCurrency(latestActiveOrder.grandTotal, settings.currencySymbol)}
                    </div>
                    <div className="text-[11px] text-[#858B95] font-mono-num">
                      {formatChatBubbleTimestamp(latestActiveOrder.createdAt)}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setContextCardDismissed(true)}
                  aria-label="Hide order card"
                  className="p-2 text-[#858B95] hover:text-[#17191C] dark:hover:text-white shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )
          )}

          {/* Conversation Stream */}
          {filteredMessages.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center py-14 text-[#858B95] gap-2.5">
              <MessageSquare className="w-9 h-9 text-[var(--accent)] opacity-80" />
              <p className="text-sm font-medium text-[#17191C] dark:text-[#F5F5F5]">
                {rawMessages.length > 0
                  ? 'No messages match this filter'
                  : `Direct line to ${adminDisplayName}`}
              </p>
              <p className="text-xs text-[#858B95] max-w-xs">
                {rawMessages.length > 0
                  ? 'Try clearing your search or switching back to All messages.'
                  : 'Ask about order dispatch, stock availability, or share an invoice photo below.'}
              </p>
            </div>
          ) : (
            groupedMessages.map((group) => (
              <div key={group.dateKey} className="space-y-3.5">
                <div className="flex items-center justify-center">
                  <span className="text-[11px] font-medium text-[#858B95] select-none px-2.5 py-0.5">
                    {group.label}
                  </span>
                </div>

                {group.messages.map((msg) => {
                  const isMine = msg.senderUid === currentUser?.uid;
                  const linkedOrderObj = msg.orderNumber ? ordersByNumber[msg.orderNumber] : undefined;
                  const reactionsEntries = getEmojiReactionEntries(msg.reactions);
                  const isHighlighted = highlightedMsgId === msg.id;
                  const bubbleTime = formatChatBubbleTimestamp(msg.createdAt);

                  return (
                    <HoldableMessageWrapper
                      id={`chat-msg-${msg.id}`}
                      key={msg.id}
                      align={isMine ? 'right' : 'left'}
                      selectMode={selectMode}
                      selected={selectedMsgIds.has(msg.id)}
                      highlighted={isHighlighted}
                      onLongPress={() => setActionPanelMsg(msg)}
                      onToggleSelect={() =>
                        setSelectedMsgIds((prev) => toggleMessageSelection(prev, msg.id))
                      }
                    >
                      <div
                        className={`max-w-[85%] sm:max-w-[72%] rounded-[20px] px-4 py-3 text-[14px] space-y-2 ${
                          isMine
                            ? 'bg-[#211E1C] dark:bg-[var(--accent)] text-white dark:text-[var(--accent-foreground)] rounded-br-[6px] shadow-[0_2px_10px_rgba(16,17,20,0.08)]'
                            : 'bg-white dark:bg-[#191B20] text-[#17191C] dark:text-[#F5F5F5] border border-[#EAECEF] dark:border-[#30333A] rounded-bl-[6px] shadow-[0_2px_10px_rgba(16,17,20,0.04)]'
                        }`}
                      >
                        {/* Quoted Reply Context */}
                        {msg.replyToId && msg.replyToText && (
                          <button
                            type="button"
                            onClick={() => jumpToMessage(msg.replyToId!)}
                            className={`w-full text-left rounded-xl px-2.5 py-1.5 text-xs transition-opacity hover:opacity-90 ${
                              isMine
                                ? 'bg-white/10 text-current'
                                : 'bg-[#F7F8FA] dark:bg-[#22252B] border border-[#E9EBEF] dark:border-[#30333A]'
                            }`}
                          >
                            <div className="flex items-center gap-1 font-semibold text-[11px] opacity-85">
                              <Reply className="w-3 h-3 shrink-0" />
                              <span className="truncate">{msg.replyToSender || 'Replied message'}</span>
                            </div>
                            <p className="truncate opacity-80 mt-0.5">{msg.replyToText}</p>
                          </button>
                        )}

                        {/* Linked Order Reference Card */}
                        {msg.orderNumber && (
                          <div
                            className={`text-[11px] font-mono-num flex flex-wrap items-center gap-1.5 rounded-xl px-2.5 py-1.5 ${
                              isMine
                                ? 'bg-white/10 text-white/95'
                                : 'bg-[#F7F8FA] dark:bg-[#22252B] text-[var(--accent)]'
                            }`}
                          >
                            <Package className="w-3 h-3 shrink-0" />
                            <span className="font-semibold">Ref: {msg.orderNumber}</span>
                            {linkedOrderObj && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{linkedOrderObj.status}</span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {formatCurrency(linkedOrderObj.grandTotal, settings.currencySymbol)}
                                </span>
                              </>
                            )}
                          </div>
                        )}

                        {/* Rich Attachment Content (Document, Photo, Camera, Video, Audio, Contact, Poll, Event, Sticker) */}
                        <ChatAttachmentMessageContent
                          msg={msg}
                          isMineBubble={isMine}
                          currentUid={currentUser?.uid}
                          onOpenLightbox={(img) => {
                            if (selectMode) {
                              setSelectedMsgIds((prev) => toggleMessageSelection(prev, msg.id));
                            } else {
                              setLightboxImage(img);
                            }
                          }}
                          onVotePoll={(optionIndex, allowMultiple) =>
                            void votePollOption(activeShopId, msg.id, optionIndex, allowMultiple)
                          }
                          onToggleEventRsvp={() =>
                            void toggleReactChatMessage(activeShopId, msg.id, 'rsvp:going')
                          }
                          onCopyText={(val, label) => {
                            void navigator.clipboard.writeText(val).then(() => {
                              notifyToast('info', label || 'Copied to clipboard.');
                            });
                          }}
                        />

                        {shouldRenderFallbackMessageText(msg) && (
                          <p className="leading-relaxed whitespace-pre-wrap break-words">{msg.text}</p>
                        )}

                        {/* Inline Muted Timestamp Inside Bubble (matching reference) */}
                        <div
                          className={`flex items-center gap-1.5 text-[11px] font-mono-num pt-0.5 ${
                            isMine
                              ? 'justify-between text-white/60 dark:text-[var(--accent-foreground)]/70'
                              : 'justify-start text-[#858B95] dark:text-[#A1A5AE]'
                          }`}
                        >
                          <span>
                            {bubbleTime}
                            {msg.editedAt ? ' · edited' : ''}
                            {msg.pinned ? ' · pinned' : ''}
                          </span>
                          {isMine &&
                            (msg.read ? (
                              <CheckCheck className="w-3.5 h-3.5 shrink-0" aria-label="Read" />
                            ) : (
                              <Check className="w-3.5 h-3.5 shrink-0" aria-label="Sent" />
                            ))}
                        </div>
                      </div>

                      {/* Active Emoji Reactions */}
                      {reactionsEntries.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 mt-1 px-1">
                          {reactionsEntries.map(([emoji, uids]) => {
                            const reacted = Boolean(currentUser && uids.includes(currentUser.uid));
                            return (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => void toggleReactChatMessage(activeShopId, msg.id, emoji)}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-lg border transition-colors ${
                                  reacted
                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                                    : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#17191C] dark:text-[#F5F5F5]'
                                }`}
                              >
                                <span>{emoji}</span>
                                <span className="text-[11px] font-mono-num">{uids.length}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Reaction Picker Popover */}
                      {reactionPickerMsgId === msg.id && (
                        <div className="mt-1 inline-flex items-center gap-1 px-2 py-1 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] shadow-md">
                          {QUICK_REACTION_EMOJIS.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => {
                                void toggleReactChatMessage(activeShopId, msg.id, emoji);
                                setReactionPickerMsgId(null);
                              }}
                              aria-label={`React with ${emoji}`}
                              className="w-7 h-7 rounded-lg hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] flex items-center justify-center text-sm"
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Subtle Bubble Action Strip */}
                      <div className="flex items-center gap-1 text-[#858B95] mt-1 px-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingTo(msg);
                            composerRef.current?.focus();
                          }}
                          aria-label="Reply to message"
                          title="Reply"
                          className="p-1 rounded hover:text-[var(--accent)] transition-colors"
                        >
                          <Reply className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setReactionPickerMsgId((cur) => (cur === msg.id ? null : msg.id))
                          }
                          aria-label="React to message"
                          title="Add reaction"
                          className="p-1 rounded hover:text-[var(--accent)] transition-colors"
                        >
                          <Smile className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void togglePinChatMessage(activeShopId, msg.id, !msg.pinned)
                          }
                          aria-label={msg.pinned ? 'Unpin message' : 'Pin message'}
                          title={msg.pinned ? 'Unpin message' : 'Pin message'}
                          className={`p-1 rounded transition-colors ${
                            msg.pinned ? 'text-[var(--accent)]' : 'hover:text-[var(--accent)]'
                          }`}
                        >
                          {msg.pinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyText(msg.text)}
                          aria-label="Copy message"
                          title="Copy text"
                          className="p-1 rounded hover:text-[#17191C] dark:hover:text-white transition-colors"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        {isMine && (
                          <button
                            type="button"
                            onClick={() => openEditMessage(msg)}
                            aria-label="Edit message"
                            title="Edit message"
                            className="p-1 rounded hover:text-[var(--accent)] transition-colors"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => enterSelectModeWith(msg.id)}
                          aria-label="Select messages"
                          title="Select"
                          className="p-1 rounded hover:text-[var(--accent)] transition-colors"
                        >
                          <CheckSquare className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setActionPanelMsg(msg)}
                          aria-label="More options"
                          title="More options"
                          className="p-1 rounded hover:text-[var(--accent)] transition-colors"
                        >
                          <MoreHorizontal className="w-3 h-3" />
                        </button>
                        {isMine && (
                          <button
                            type="button"
                            onClick={() => setDeletingMsg(msg)}
                            aria-label="Delete message"
                            title="Delete message"
                            className="p-1 rounded hover:text-red-500 transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </HoldableMessageWrapper>
                  );
                })}
              </div>
            ))
          )}
          <div ref={streamEndRef} />
        </div>
      </div>

      {/* Bottom Floating Composer OR Multi-Select Action Bar */}
      {selectMode ? (
        <div className="shrink-0 px-2.5 sm:px-5 pt-1.5 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))] sm:pb-3.5 bg-[#F7F8FA] dark:bg-[#101114]">
          <div className="max-w-3xl mx-auto w-full">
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
        </div>
      ) : (
        <form
          onSubmit={handleSend}
          className="shrink-0 px-2.5 sm:px-5 pt-1.5 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))] sm:pb-3.5 bg-gradient-to-t from-[#F7F8FA] via-[#F7F8FA] to-[#F7F8FA]/80 dark:from-[#101114] dark:via-[#101114] dark:to-[#101114]/80"
        >
          <div className="max-w-3xl mx-auto w-full space-y-2">
            {/* Active Reply Preview Bar */}
            {replyingTo && (
              <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A] text-xs shadow-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--accent)] flex items-center gap-1">
                    <Reply className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Replying to{' '}
                      {replyingTo.senderRole === 'super_admin' ? adminDisplayName : shopDisplayName}
                    </span>
                  </div>
                  <p className="text-[#858B95] truncate mt-0.5">{replyingTo.text}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setReplyingTo(null)}
                  aria-label="Cancel reply"
                  className="p-1 rounded-lg text-[#858B95] hover:text-[#17191C] dark:hover:text-white shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Pending Attachment Preview */}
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
                className="px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300"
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
                availableContacts={shopDirectoryContacts}
                defaultEventLocation={currentUser?.deliveryAddress || settings.businessAddress}
                userUid={currentUser?.uid}
                notifyToast={notifyToast}
                mediaPickerTriggerRef={mediaPickerTriggerRef}
              />

              {voiceRecorderOpen ? (
                <InlineVoiceRecorderBar
                  resetKey={activeShopId}
                  disabled={sending}
                  onCancel={() => setVoiceRecorderOpen(false)}
                  onSend={handleSendVoiceNote}
                  onError={(msg) => setAttachmentError(msg)}
                />
              ) : (
                <>
                  <button
                    type="button"
                    data-testid="chat-attach-button"
                    onClick={() => {
                      setAttachMenuOpen((v) => !v);
                    }}
                    aria-label="Attach document, photo, camera, audio, contact, poll, event, or sticker"
                    aria-expanded={attachMenuOpen}
                    title="Attach files & media"
                    className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-all ${
                      attachMenuOpen || attachments.length > 0
                        ? 'bg-[var(--accent-soft)] border border-[var(--accent)] text-[var(--accent)]'
                        : 'border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)]'
                    }`}
                  >
                    <Plus
                      className={`w-5 h-5 transition-transform duration-200 ${
                        attachMenuOpen ? 'rotate-45' : 'rotate-0'
                      }`}
                      strokeWidth={2}
                    />
                  </button>

                  <div className="flex-1 min-w-0 flex items-center gap-0.5 rounded-full border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] pl-4 pr-1.5 py-0.5 min-h-[44px] focus-within:border-[var(--accent)] transition-colors">
                    <div className="flex-1 min-w-0 relative flex items-center">
                      <textarea
                        ref={composerRef}
                        rows={1}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value.slice(0, 2000))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void submitMessage();
                          }
                        }}
                        placeholder="Message..."
                        aria-label="Message text"
                        className="w-full bg-transparent border-0 py-2 text-base sm:text-sm text-[#17191C] dark:text-[#F5F5F5] placeholder:text-[#8E939E] resize-none min-h-[40px] max-h-24 focus:outline-none leading-snug"
                      />
                      {draft.length > 1600 && (
                        <span className="absolute right-1 bottom-0.5 text-[10px] font-mono-num text-[#858B95]">
                          {draft.length}/2000
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      data-testid="chat-voice-record-button"
                      onClick={() => {
                        setAttachMenuOpen(false);
                        setAttachmentError(null);
                        setVoiceRecorderOpen(true);
                      }}
                      aria-label="Record voice message"
                      title="Record voice message"
                      className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors text-[#374151] dark:text-[#C5CAD3] hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <Mic className="w-[18px] h-[18px]" />
                    </button>
                  </div>

                  <button
                    type="submit"
                    aria-label="Send message"
                    title="Send message"
                    disabled={sending || (!draft.trim() && attachments.length === 0)}
                    className="h-11 min-w-[54px] px-4 rounded-full bg-[#17191C] dark:bg-[var(--accent)] text-white dark:text-[var(--accent-foreground)] hover:opacity-90 disabled:opacity-45 flex items-center justify-center shrink-0 transition-opacity shadow-xs"
                  >
                    <ArrowUp className="w-[18px] h-[18px]" strokeWidth={2.4} />
                  </button>
                </>
              )}
            </div>
          </div>
        </form>
      )}

      {/* Image Preview Lightbox */}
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
              className="w-full px-3.5 py-2.5 text-base sm:text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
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

      {/* Hold / Context Menu Action Panel */}
      <MessageActionPanel
        message={actionPanelMsg}
        senderLabel={
          actionPanelMsg?.senderRole === 'super_admin' ? adminDisplayName : shopDisplayName
        }
        currentUid={currentUser?.uid}
        canEdit={Boolean(actionPanelMsg && actionPanelMsg.senderUid === currentUser?.uid)}
        canDelete={Boolean(actionPanelMsg && actionPanelMsg.senderUid === currentUser?.uid)}
        canPin
        onClose={() => setActionPanelMsg(null)}
        onReact={(emoji) => {
          if (actionPanelMsg && activeShopId) {
            void toggleReactChatMessage(activeShopId, actionPanelMsg.id, emoji);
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
            void handleCopyText(actionPanelMsg.text);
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
          if (actionPanelMsg && activeShopId) {
            void togglePinChatMessage(
              activeShopId,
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
          if (deletingMsg && activeShopId) {
            await deleteChatMessage(activeShopId, deletingMsg.id);
          }
        }}
      />

      {/* Bulk Delete Selected Messages Confirmation */}
      <ConfirmDeleteModal
        open={bulkDeleteConfirmOpen}
        title={`Delete ${deletableSelectedMessages.length} Message${
          deletableSelectedMessages.length === 1 ? '' : 's'
        }`}
        description="This permanently removes your selected messages (text, voice notes, and images) from this conversation."
        confirmLabel="Delete Selected"
        onCancel={() => setBulkDeleteConfirmOpen(false)}
        onConfirm={async () => {
          if (!activeShopId) return;
          for (const msg of deletableSelectedMessages) {
            await deleteChatMessage(activeShopId, msg.id);
          }
          setBulkDeleteConfirmOpen(false);
          exitSelectMode();
        }}
      />
    </div>
  );
}

export function NotificationsView({
  onNavigate,
  onOpenChat,
}: {
  onNavigate?: (tab: string) => void;
  onOpenChat?: (shopId: string) => void;
} = {}) {
  const {
    isSuperAdmin,
    settings,
    users,
    orders,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    archiveNotification,
    deleteNotification,
    notifyToast,
  } = useApp();
  const [filter, setFilter] = useState<'inbox' | 'general' | 'unread' | 'archived'>('inbox');
  const [deletingNotif, setDeletingNotif] = useState<AppNotification | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => clearSelection());
  const [bulkDeleteNotifs, setBulkDeleteNotifs] = useState<AppNotification[] | null>(null);
  const [expandedNotifId, setExpandedNotifId] = useState<string | null>(null);

  const toggleExpandMobile = (notif: AppNotification) => {
    setExpandedNotifId((prev) => {
      const next = prev === notif.id ? null : notif.id;
      if (next && !notif.read) {
        void markNotificationRead(notif.id);
      }
      return next;
    });
  };

  const handleOpenNotification = (notif: AppNotification) => {
    if (!notif.read) {
      void markNotificationRead(notif.id);
    }
    const dest = resolveNotificationDestination(notif, isSuperAdmin);
    if (dest.chatShopId && onOpenChat) {
      onOpenChat(dest.chatShopId);
      return;
    }
    onNavigate?.(dest.tab);
  };

  const usersByUid = useMemo(() => {
    const map: Record<string, (typeof users)[number]> = {};
    users.forEach((u) => {
      map[u.uid] = u;
    });
    return map;
  }, [users]);

  const orderShopById = useMemo(() => {
    const map: Record<string, string> = {};
    orders.forEach((o) => {
      map[o.id] = o.shopId;
    });
    return map;
  }, [orders]);

  const partitioned = useMemo(
    () => partitionNotifications(notifications),
    [notifications]
  );

  const visible = useMemo(() => {
    if (filter === 'inbox') return partitioned.inbox;
    if (filter === 'unread') return partitioned.general.filter((n) => !n.read);
    if (filter === 'archived') return partitioned.archived;
    return partitioned.general;
  }, [filter, partitioned]);

  const unreadCount = partitioned.unreadCount;
  const visibleIds = useMemo(() => visible.map((n) => n.id), [visible]);
  const selection = useMemo(
    () => getSelectionState(selectedIds, visibleIds),
    [selectedIds, visibleIds]
  );

  useEffect(() => {
    setSelectedIds((prev) => pruneSelection(prev, visibleIds));
  }, [visibleIds]);

  useEffect(() => {
    if (visible.length === 0) setSelectMode(false);
  }, [visible.length]);

  const requestBulkDelete = () => {
    const ids = getSelectedVisibleIds(selectedIds, visibleIds);
    const target = visible.filter((n) => ids.includes(n.id));
    if (target.length > 0) setBulkDeleteNotifs(target);
  };

  return (
    <div>
      <SectionHeader
        title="Notifications"
        description={`${unreadCount} unread notifications synced in real time.`}
        actions={
          <div className="flex flex-wrap items-center gap-2 max-w-full min-w-0">
            <div
              data-lenis-prevent
              onWheel={handleLandscapeRailWheel}
              className="landscape-scroll-rail max-w-full min-w-0 overflow-x-auto -mx-1 px-1"
            >
              <LiquidSegmentedControl
                value={filter}
                onChange={setFilter}
                variant="accent"
                options={[
                  { id: 'inbox', label: `Inbox (${partitioned.inbox.length})` },
                  { id: 'general', label: `General (${partitioned.general.length})` },
                  { id: 'unread', label: `Unread (${unreadCount})` },
                  { id: 'archived', label: `Archived (${partitioned.archived.length})` },
                ]}
              />
            </div>
            {visible.length > 0 && (
              <SelectToggleButton
                active={selectMode || selection.count > 0}
                label="Select"
                onToggle={() => {
                  if (selectMode || selection.count > 0) {
                    setSelectMode(false);
                    setSelectedIds(clearSelection());
                  } else {
                    setSelectMode(true);
                  }
                }}
              />
            )}
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllNotificationsRead()}
                className="px-4 py-2 rounded-full text-xs font-semibold bg-[#F4F5F6] dark:bg-[#17191D] hover:bg-[#ECEEEF] dark:hover:bg-[#232730] text-[#0B0B0D] dark:text-white transition-colors"
              >
                Mark all as read
              </button>
            )}
          </div>
        }
      />

      {visible.length > 0 && (selectMode || selection.count > 0) && (
        <div className="mb-3 space-y-2">
          {selection.count === 0 && (
            <div className="flex items-center justify-between px-1 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              <span>Select notifications to delete in bulk.</span>
              <button
                type="button"
                onClick={() =>
                  setSelectedIds((prev) => toggleSelectAllVisible(prev, visibleIds))
                }
                className="font-semibold text-[var(--accent)] hover:underline"
              >
                Select all ({visibleIds.length})
              </button>
            </div>
          )}
          <BulkActionBar
            selectedCount={selection.count}
            totalVisibleCount={visibleIds.length}
            allVisibleSelected={selection.allVisibleSelected}
            itemLabel="notification"
            onToggleSelectAll={() =>
              setSelectedIds((prev) => toggleSelectAllVisible(prev, visibleIds))
            }
            onClear={() => setSelectedIds(clearSelection())}
            onDeleteSelected={requestBulkDelete}
          />
        </div>
      )}

      {visible.length === 0 ? (
        <EmptyState
          title={filter === 'archived' ? 'No archived notifications' : 'All caught up'}
          description={
            filter === 'archived'
              ? 'Archived notifications stay here until you restore or permanently delete them.'
              : 'Real-time order updates, cash payment receipts, stock alerts, and chat messages will appear here.'
          }
        />
      ) : (
        <div className="space-y-3 md:space-y-2.5">
          {visible.map((notif) => {
            const matchedShop =
              isSuperAdmin && notif.referenceId
                ? usersByUid[notif.referenceId] ||
                  (orderShopById[notif.referenceId]
                    ? usersByUid[orderShopById[notif.referenceId]]
                    : undefined)
                : undefined;

            const dest = resolveNotificationDestination(notif, isSuperAdmin);
            const isExpanded = expandedNotifId === notif.id;

            return (
              <React.Fragment key={notif.id}>
                {/* Mobile Pill-Shaped Tap-to-Expand Notification Card */}
                <motion.div
                  layout
                  transition={LIQUID_SPRING}
                  className={`md:hidden overflow-hidden border transition-colors ${
                    isExpanded
                      ? 'rounded-[26px] bg-white dark:bg-[#191C22] border-black/[0.06] dark:border-white/[0.1] shadow-[0_12px_30px_-14px_rgba(15,23,42,0.18)]'
                      : notif.read || notif.archived
                      ? 'rounded-[36px] bg-white/90 dark:bg-[#17191D]/90 border-black/[0.04] dark:border-white/[0.06] shadow-[0_6px_18px_-10px_rgba(15,23,42,0.12)]'
                      : 'rounded-[36px] bg-white dark:bg-[#1B1E25] border-black/[0.06] dark:border-white/[0.1] shadow-[0_10px_24px_-12px_rgba(15,23,42,0.16)]'
                  }`}
                >
                  <div className="w-full px-3.5 py-3 flex items-center gap-2.5 text-left">
                    {(selectMode || selection.count > 0) && (
                      <SelectionCheckbox
                        size="sm"
                        checked={selectedIds.has(notif.id)}
                        ariaLabel={`Select notification "${notif.title}"`}
                        onChange={() =>
                          setSelectedIds((prev) => toggleSelectionId(prev, notif.id))
                        }
                      />
                    )}
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        selectMode || selection.count > 0
                          ? setSelectedIds((prev) => toggleSelectionId(prev, notif.id))
                          : toggleExpandMobile(notif)
                      }
                      className="flex-1 min-w-0 flex items-center gap-3 text-left active:scale-[0.99] transition-transform"
                    >
                      <NotificationGlyphBadge category={notif.category} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-[14.5px] font-bold tracking-[-0.015em] text-[#0B0B0D] dark:text-white truncate">
                          {notif.title}
                        </h3>
                        {!notif.read && !notif.archived && (
                          <span
                            aria-label="Unread"
                            className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0"
                          />
                        )}
                      </div>
                      <p className="text-[12.5px] text-[#6B7280] dark:text-[#9CA3AF] truncate mt-0.5">
                        {notif.body}
                      </p>
                    </div>
                    <motion.span
                      animate={{ rotate: isExpanded ? 180 : 0 }}
                      transition={LIQUID_SPRING}
                      className="text-[#9CA3AF] shrink-0 pr-0.5"
                      aria-hidden="true"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </motion.span>
                    </button>
                  </div>

                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        key="notif-expanded-body"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.24, ease: LIQUID_EASE }}
                        className="overflow-hidden"
                      >
                        <div className="px-4 pb-4 pt-1 border-t border-[#F0F1F4] dark:border-white/[0.06] space-y-3">
                          <p className="text-[13px] leading-relaxed text-[#374151] dark:text-[#D1D5DB] pt-2">
                            {notif.body}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#7A818D] dark:text-[#9CA3AF]">
                            <span className="px-2 py-0.5 rounded-full bg-[#F4F5F6] dark:bg-[#232730] font-semibold">
                              {getNotificationCategoryLabel(notif.category)}
                            </span>
                            <span className="font-mono-num">
                              {formatRelativeTime(notif.createdAt)} · {new Date(notif.createdAt).toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => handleOpenNotification(notif)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-90 transition-opacity"
                            >
                              <span>Open {dest.sectionLabel}</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void archiveNotification(notif.id, !notif.archived)}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-full text-xs font-semibold bg-[#F4F5F6] dark:bg-[#232730] text-[#374151] dark:text-[#E5E7EB]"
                            >
                              {notif.archived ? (
                                <>
                                  <ArchiveRestore className="w-3.5 h-3.5" />
                                  <span>Restore</span>
                                </>
                              ) : (
                                <>
                                  <Archive className="w-3.5 h-3.5" />
                                  <span>Archive</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingNotif(notif)}
                              aria-label={`Delete "${notif.title}"`}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#FEE2E2]/80 dark:bg-red-500/15 text-red-600 dark:text-red-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>

                {/* Desktop Full-Width Notification Row */}
                <div
                  className={`hidden md:flex rounded-[22px] p-4 sm:p-5 items-start justify-between gap-4 transition-colors group ${
                    selectedIds.has(notif.id)
                      ? 'bg-[#E2E6EC] dark:bg-[#232833] border border-[var(--accent)]/40'
                      : notif.read || notif.archived
                        ? 'bg-[#EAECEF] dark:bg-[#1C1F26] border border-[#DFE3E8] dark:border-white/[0.08] opacity-85 hover:bg-[#E2E5EA] dark:hover:bg-[#22262E]'
                        : 'bg-[#EAECEF] dark:bg-[#1C1F26] border border-[#DFE3E8] dark:border-white/[0.08] ring-1 ring-[var(--accent)]/20 hover:bg-[#E2E5EA] dark:hover:bg-[#22262E]'
                  }`}
                >
                  {(selectMode || selection.count > 0) && (
                    <SelectionCheckbox
                      checked={selectedIds.has(notif.id)}
                      ariaLabel={`Select notification "${notif.title}"`}
                      className="mt-1.5"
                      onChange={() =>
                        setSelectedIds((prev) => toggleSelectionId(prev, notif.id))
                      }
                    />
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      selectMode || selection.count > 0
                        ? setSelectedIds((prev) => toggleSelectionId(prev, notif.id))
                        : handleOpenNotification(notif)
                    }
                    className="flex items-start gap-3.5 text-left flex-1 min-w-0 cursor-pointer"
                  >
                  {isSuperAdmin && matchedShop ? (
                    <UserAvatar
                      src={resolveEffectiveAvatarUrl(matchedShop)}
                      name={matchedShop.shopName || matchedShop.fullName}
                      fallbackName={matchedShop.fullName}
                      size="md"
                      className="mt-0.5"
                    />
                  ) : !isSuperAdmin && settings.adminAvatarUrl ? (
                    <UserAvatar
                      src={settings.adminAvatarUrl}
                      name={settings.adminDisplayName || settings.brandName}
                      size="md"
                      tone="accent"
                      className="mt-0.5"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-[#F7F8FA] dark:bg-[#22252B] flex items-center justify-center text-[var(--accent)] shrink-0 mt-0.5">
                      {notif.category === 'chat' ? (
                        <MessageSquare className="w-4 h-4" />
                      ) : (
                        <Bell className="w-4 h-4" />
                      )}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold group-hover:text-[var(--accent)] transition-colors">
                        {notif.title}
                      </h3>
                      <span className="text-xs text-[#858B95]">·</span>
                      <span className="text-xs text-[#858B95]">
                        {getNotificationCategoryLabel(notif.category)}
                      </span>
                      {!notif.read && !notif.archived && (
                        <>
                          <span className="text-xs text-[#858B95]">·</span>
                          <span className="text-xs font-semibold text-[var(--accent)]">Unread</span>
                        </>
                      )}
                    </div>
                    <p className="text-sm text-[#858B95] dark:text-[#A1A5AE] mt-1">{notif.body}</p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#858B95] mt-1.5">
                      <span>
                        {formatRelativeTime(notif.createdAt)} ·{' '}
                        <span className="font-mono-num">
                          {new Date(notif.createdAt).toLocaleString('en-IN')}
                        </span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--accent)]">
                        <span>Open {dest.sectionLabel}</span>
                        <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  {!notif.read && !notif.archived && (
                    <button
                      type="button"
                      onClick={() => void markNotificationRead(notif.id)}
                      title="Mark as read"
                      aria-label={`Mark "${notif.title}" as read`}
                      className="p-2 rounded-xl text-[#858B95] hover:text-[var(--accent)] hover:bg-white dark:hover:bg-[#22252B]"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void archiveNotification(notif.id, !notif.archived)}
                    title={notif.archived ? 'Restore notification' : 'Archive notification'}
                    aria-label={
                      notif.archived
                        ? `Restore "${notif.title}"`
                        : `Archive "${notif.title}"`
                    }
                    className="p-2 rounded-xl text-[#858B95] hover:text-[#17191C] dark:hover:text-white hover:bg-white dark:hover:bg-[#22252B]"
                  >
                    {notif.archived ? (
                      <ArchiveRestore className="w-4 h-4" />
                    ) : (
                      <Archive className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingNotif(notif)}
                    title="Delete notification"
                    aria-label={`Delete "${notif.title}"`}
                    className="p-2 rounded-xl text-[#858B95] hover:text-red-600 hover:bg-white dark:hover:bg-[#22252B]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              </React.Fragment>
            );
          })}
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deletingNotif || bulkDeleteNotifs)}
        title={
          bulkDeleteNotifs && bulkDeleteNotifs.length > 1
            ? 'Delete Selected Notifications'
            : 'Delete Notification'
        }
        itemName={
          deletingNotif?.title ||
          (bulkDeleteNotifs?.length === 1 ? bulkDeleteNotifs[0].title : undefined)
        }
        itemCount={bulkDeleteNotifs?.length}
        itemPreview={bulkDeleteNotifs?.map((n) => n.title)}
        description={
          bulkDeleteNotifs && bulkDeleteNotifs.length > 1
            ? 'All selected notifications will be permanently removed from your feed.'
            : 'This permanently removes this notification from your feed.'
        }
        confirmLabel={
          bulkDeleteNotifs && bulkDeleteNotifs.length > 1
            ? `Delete ${bulkDeleteNotifs.length} Notifications`
            : 'Delete Notification'
        }
        onCancel={() => {
          setDeletingNotif(null);
          setBulkDeleteNotifs(null);
        }}
        onConfirm={async () => {
          if (bulkDeleteNotifs && bulkDeleteNotifs.length > 0) {
            const res = await runBulkDelete(
              bulkDeleteNotifs.map((n) => n.id),
              (id) => deleteNotification(id)
            );
            setSelectedIds(clearSelection());
            setSelectMode(false);
            if (res.failed > 0) {
              notifyToast('error', `Deleted ${res.succeeded}, failed to delete ${res.failed}.`);
            } else {
              notifyToast('success', `Deleted ${res.succeeded} notification${res.succeeded === 1 ? '' : 's'}.`);
            }
            return;
          }
          if (deletingNotif) {
            await deleteNotification(deletingNotif.id);
          }
        }}
      />
    </div>
  );
}
