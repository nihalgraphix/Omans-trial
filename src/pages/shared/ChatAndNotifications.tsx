import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  Bell,
  Check,
  CheckCheck,
  Copy,
  Edit3,
  FileText,
  Image as ImageIcon,
  Megaphone,
  MessageSquare,
  Paperclip,
  Pin,
  PinOff,
  Reply,
  Search,
  Send,
  ShieldCheck,
  Smile,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import type { AppNotification, ChatMessage } from '../../types';
import {
  ADMIN_QUICK_REPLIES,
  compressChatImageFile,
  filterChatMessages,
  groupMessagesByDate,
  QUICK_REACTION_EMOJIS,
  SHOP_QUICK_REPLIES,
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
import { AdminMessagesDesk } from '../../components/admin/AdminMessagesDesk';

export function MessagesView({
  initialShopId,
  onNavigate,
  onOpenLedger,
}: {
  initialShopId?: string | null;
  onNavigate?: (tab: string) => void;
  onOpenLedger?: (shopId: string) => void;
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
        onNavigate={onNavigate}
        onOpenLedger={onOpenLedger}
        sendChatMessage={sendChatMessage}
        editChatMessage={editChatMessage}
        deleteChatMessage={deleteChatMessage}
        togglePinChatMessage={togglePinChatMessage}
        toggleReactChatMessage={toggleReactChatMessage}
        broadcastChatMessage={broadcastChatMessage}
        markConversationRead={markConversationRead}
        updateConversationMeta={updateConversationMeta}
        subscribeToConversation={subscribeToConversation}
        notifyToast={notifyToast}
      />
    );
  }

  return (
    <ShopMessagesViewInner initialShopId={initialShopId} />
  );
}

function ShopMessagesViewInner({ initialShopId }: { initialShopId?: string | null }) {
  const {
    currentUser,
    isSuperAdmin,
    settings,
    users,
    orders,
    conversations,
    messagesByConversation,
    sendChatMessage,
    editChatMessage,
    deleteChatMessage,
    togglePinChatMessage,
    toggleReactChatMessage,
    broadcastChatMessage,
    markConversationRead,
    subscribeToConversation,
    notifyToast,
  } = useApp();

  const shops = useMemo(() => users.filter((u) => u.role !== 'super_admin'), [users]);
  const adminUser = useMemo(() => users.find((u) => u.role === 'super_admin'), [users]);

  const [selectedShopId, setSelectedShopId] = useState<string>(() => {
    if (!isSuperAdmin && currentUser) return currentUser.uid;
    return initialShopId || conversations[0]?.shopId || shops[0]?.uid || '';
  });

  // Sidebar search & unread filter (Super Admin)
  const [shopSearch, setShopSearch] = useState('');
  const [sidebarFilter, setSidebarFilter] = useState<'all' | 'unread'>('all');

  // Thread search & category filter
  const [searchQuery, setSearchQuery] = useState('');
  const [threadFilter, setThreadFilter] = useState<ChatMessageFilter>('all');

  // Composer state
  const [draft, setDraft] = useState('');
  const [linkedOrder, setLinkedOrder] = useState('');
  const [attachment, setAttachment] = useState<{
    name: string;
    type: 'image' | 'pdf';
    url?: string;
  } | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [showQuickReplies, setShowQuickReplies] = useState(false);
  const [sending, setSending] = useState(false);

  // Message interactions
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState<string | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [showPinnedList, setShowPinnedList] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [editingMsgText, setEditingMsgText] = useState('');
  const [savingMsgEdit, setSavingMsgEdit] = useState(false);
  const [deletingMsg, setDeletingMsg] = useState<ChatMessage | null>(null);

  // Admin Broadcast modal
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastText, setBroadcastText] = useState('');
  const [broadcastShopIds, setBroadcastShopIds] = useState<string[]>([]);
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  const streamEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (isSuperAdmin && initialShopId) {
      setSelectedShopId(initialShopId);
    }
  }, [isSuperAdmin, initialShopId]);

  useEffect(() => {
    if (isSuperAdmin && !selectedShopId && (conversations[0]?.shopId || shops[0]?.uid)) {
      setSelectedShopId(conversations[0]?.shopId || shops[0]?.uid || '');
    }
  }, [isSuperAdmin, selectedShopId, conversations, shops]);

  const activeShopId = isSuperAdmin ? selectedShopId : currentUser?.uid || '';
  const activeShop = useMemo(
    () => shops.find((s) => s.uid === activeShopId),
    [shops, activeShopId]
  );

  // Reset per-thread transient composer state when switching threads
  useEffect(() => {
    setReplyingTo(null);
    setReactionPickerMsgId(null);
    setShowPinnedList(false);
  }, [activeShopId]);

  const adminAvatarUrl = isSuperAdmin
    ? currentUser?.avatarUrl || adminUser?.avatarUrl || settings.adminAvatarUrl
    : settings.adminAvatarUrl;
  const adminDisplayName = isSuperAdmin
    ? currentUser?.fullName || settings.adminDisplayName || 'Super Administrator'
    : settings.adminDisplayName || `${settings.brandName} Admin Desk`;
  const adminRoleTitle = isSuperAdmin
    ? currentUser?.businessTitle || 'Super Administrator'
    : settings.adminTitle || 'Support & Dispatch';

  const shopAvatarUrl = isSuperAdmin ? activeShop?.avatarUrl : currentUser?.avatarUrl;
  const shopDisplayName = isSuperAdmin
    ? activeShop?.shopName ||
      activeShop?.fullName ||
      conversations.find((c) => c.shopId === activeShopId)?.shopName ||
      'Select a shop'
    : currentUser?.shopName || currentUser?.fullName || 'Shop';

  const activeConversation = useMemo(
    () => conversations.find((c) => c.shopId === activeShopId),
    [conversations, activeShopId]
  );
  const activeUnreadCount = activeConversation
    ? isSuperAdmin
      ? activeConversation.unreadByAdmin
      : activeConversation.unreadByShop
    : 0;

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

  // Auto-scroll to latest message when new messages arrive in unfiltered view
  useEffect(() => {
    if (!searchQuery.trim() && threadFilter === 'all') {
      streamEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [rawMessages.length, activeShopId, searchQuery, threadFilter]);

  const relevantOrders = useMemo(
    () => orders.filter((o) => o.shopId === activeShopId).slice(0, 15),
    [orders, activeShopId]
  );

  const ordersByNumber = useMemo(() => {
    const map: Record<string, (typeof orders)[number]> = {};
    orders.forEach((o) => {
      map[o.orderNumber] = o;
    });
    return map;
  }, [orders]);

  // Sorted & filtered shop list for Executive Admin sidebar
  const sortedFilteredShops = useMemo(() => {
    const convByShop = new Map(conversations.map((c) => [c.shopId, c]));
    const q = shopSearch.trim().toLowerCase();
    return [...shops]
      .filter((s) => {
        const conv = convByShop.get(s.uid);
        if (sidebarFilter === 'unread' && !(conv && conv.unreadByAdmin > 0)) return false;
        if (!q) return true;
        return (
          (s.shopName || '').toLowerCase().includes(q) ||
          s.fullName.toLowerCase().includes(q) ||
          (s.phone || '').toLowerCase().includes(q) ||
          (conv?.lastMessage || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const ca = convByShop.get(a.uid);
        const cb = convByShop.get(b.uid);
        const ua = ca?.unreadByAdmin ?? 0;
        const ub = cb?.unreadByAdmin ?? 0;
        if (ua !== ub) return ub - ua;
        const ta = ca?.updatedAt ? new Date(ca.updatedAt).getTime() : 0;
        const tb = cb?.updatedAt ? new Date(cb.updatedAt).getTime() : 0;
        return tb - ta;
      });
  }, [shops, conversations, shopSearch, sidebarFilter]);

  const totalUnreadShops = useMemo(
    () => conversations.filter((c) => c.unreadByAdmin > 0).length,
    [conversations]
  );

  const quickReplies = isSuperAdmin ? ADMIN_QUICK_REPLIES : SHOP_QUICK_REPLIES;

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

  const submitMessage = async () => {
    if ((!draft.trim() && !attachment) || !activeShopId || sending) return;
    setSending(true);
    try {
      const targetShop = shops.find((s) => s.uid === activeShopId);
      await sendChatMessage({
        shopId: activeShopId,
        shopName: targetShop?.shopName || currentUser?.shopName || 'Wholesale Shop',
        text: draft.trim() || `Shared attachment: ${attachment?.name}`,
        orderNumber: linkedOrder || undefined,
        attachmentName: attachment?.name,
        attachmentType: attachment?.type,
        attachmentUrl: attachment?.url,
        replyToId: replyingTo?.id,
        replyToSender: replyingTo
          ? replyingTo.senderRole === 'super_admin'
            ? adminDisplayName
            : shopDisplayName
          : undefined,
        replyToText: replyingTo?.text,
      });
      setDraft('');
      setLinkedOrder('');
      setAttachment(null);
      setAttachmentError(null);
      setReplyingTo(null);
      setShowQuickReplies(false);
    } finally {
      setSending(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitMessage();
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAttachmentError(null);
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (isPdf) {
      setAttachment({ name: file.name, type: 'pdf' });
      return;
    }
    try {
      const dataUrl = await compressChatImageFile(file);
      setAttachment({ name: file.name, type: 'image', url: dataUrl });
    } catch (err) {
      setAttachmentError(err instanceof Error ? err.message : 'Unable to attach image.');
    }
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

  const openBroadcastModal = () => {
    setBroadcastShopIds(shops.filter((s) => s.accountStatus === 'active').map((s) => s.uid));
    setBroadcastText('');
    setBroadcastOpen(true);
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastText.trim() || broadcastShopIds.length === 0) return;
    setSendingBroadcast(true);
    try {
      const count = await broadcastChatMessage({
        shopIds: broadcastShopIds,
        text: broadcastText.trim(),
      });
      if (count > 0) {
        setBroadcastOpen(false);
        setBroadcastText('');
      }
    } finally {
      setSendingBroadcast(false);
    }
  };

  const mediaCount = useMemo(
    () => rawMessages.filter((m) => Boolean(m.attachmentName || m.attachmentUrl)).length,
    [rawMessages]
  );
  const orderRefCount = useMemo(
    () => rawMessages.filter((m) => Boolean(m.orderNumber)).length,
    [rawMessages]
  );

  return (
    <div>
      <SectionHeader
        title="Messages"
        description={
          isSuperAdmin
            ? 'Direct real-time conversations with registered shops — reply, pin key terms, react, share photos, or broadcast updates.'
            : 'Private direct channel with the wholesale administrator. Reply, react, pin important notes, and attach order references or photos.'
        }
        actions={
          isSuperAdmin && shops.length > 0 ? (
            <button
              type="button"
              onClick={openBroadcastModal}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 whitespace-nowrap"
            >
              <Megaphone className="w-3.5 h-3.5" />
              <span>Broadcast to Shops</span>
            </button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[600px]">
        {isSuperAdmin && (
          <div className="lg:col-span-4 card-shell p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="text-xs font-semibold text-[#858B95]">
                Shop Conversations ({shops.length})
              </div>
              <div className="inline-flex p-0.5 rounded-lg bg-[#F7F8FA] dark:bg-[#101114] border border-[#E9EBEF] dark:border-[#30333A]">
                <button
                  type="button"
                  onClick={() => setSidebarFilter('all')}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors ${
                    sidebarFilter === 'all'
                      ? 'bg-white dark:bg-[#191B20] text-[#17191C] dark:text-white shadow-xs'
                      : 'text-[#858B95]'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarFilter('unread')}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors ${
                    sidebarFilter === 'unread'
                      ? 'bg-white dark:bg-[#191B20] text-[#17191C] dark:text-white shadow-xs'
                      : 'text-[#858B95]'
                  }`}
                >
                  Unread ({totalUnreadShops})
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#858B95] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={shopSearch}
                onChange={(e) => setShopSearch(e.target.value)}
                placeholder="Filter shops or recent text..."
                aria-label="Filter shop conversations"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114]"
              />
            </div>

            <div className="space-y-1.5 overflow-y-auto max-h-[500px] pr-0.5">
              {sortedFilteredShops.length === 0 ? (
                <p className="text-xs text-[#858B95] text-center py-8">
                  {sidebarFilter === 'unread' ? 'No unread shop threads.' : 'No matching shops found.'}
                </p>
              ) : (
                sortedFilteredShops.map((shop) => {
                  const conv = conversations.find((c) => c.shopId === shop.uid);
                  const active = activeShopId === shop.uid;
                  return (
                    <button
                      key={shop.uid}
                      type="button"
                      onClick={() => setSelectedShopId(shop.uid)}
                      className={`w-full text-left p-2.5 rounded-xl transition-colors flex items-center justify-between gap-2.5 ${
                        active
                          ? 'bg-[var(--accent-soft)] text-[#17191C] dark:text-white'
                          : 'hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar
                          src={shop.avatarUrl}
                          name={shop.shopName || shop.fullName}
                          fallbackName={shop.fullName}
                          size="md"
                          tone={active ? 'accent' : 'neutral'}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">
                            {shop.shopName || shop.fullName}
                          </div>
                          <p className="text-xs text-[#858B95] truncate mt-0.5">
                            {conv?.lastMessage || shop.ownerName || shop.fullName || 'Start conversation'}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-0.5 shrink-0">
                        {conv?.updatedAt && (
                          <span className="text-[10px] font-mono-num text-[#858B95]">
                            {new Date(conv.updatedAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        )}
                        {conv && conv.unreadByAdmin > 0 && (
                          <span className="text-[11px] font-mono-num font-semibold text-[var(--accent)]">
                            {conv.unreadByAdmin} new
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        <div
          className={`${
            isSuperAdmin ? 'lg:col-span-8' : 'lg:col-span-12'
          } card-shell flex flex-col overflow-hidden`}
        >
          {/* Chat Header */}
          <div className="px-4 sm:px-5 py-3.5 border-b border-[#E9EBEF] dark:border-[#30333A] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {isSuperAdmin ? (
                  <UserAvatar
                    src={activeShop?.avatarUrl}
                    name={shopDisplayName}
                    fallbackName={activeShop?.fullName}
                    size="md"
                    tone="dark"
                  />
                ) : (
                  <UserAvatar
                    src={adminAvatarUrl}
                    name={adminDisplayName}
                    fallbackName={settings.brandName}
                    size="md"
                    tone="accent"
                  />
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-sm sm:text-base font-semibold truncate">
                      {isSuperAdmin ? shopDisplayName : adminDisplayName}
                    </h2>
                    {!isSuperAdmin && (
                      <ShieldCheck
                        className="w-4 h-4 text-[var(--accent)] shrink-0"
                        aria-label="Verified Administrator"
                      />
                    )}
                  </div>
                  <p className="text-xs text-[#858B95] truncate">
                    {isSuperAdmin
                      ? activeShop
                        ? `${activeShop.ownerName || activeShop.fullName}${activeShop.phone ? ` · ${activeShop.phone}` : ''} · ${activeShop.businessTitle}`
                        : 'Direct wholesale thread'
                      : `${adminRoleTitle} · ${settings.brandName} Private Desk`}
                  </p>
                </div>
              </div>

              <div className="relative w-full sm:w-52">
                <Search className="w-3.5 h-3.5 text-[#858B95] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search in thread..."
                  aria-label="Search messages"
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#22252B]"
                />
              </div>
            </div>

            {/* Thread Filter Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F7F8FA] dark:bg-[#101114] border border-[#E9EBEF] dark:border-[#30333A]">
                {(
                  [
                    { key: 'all', label: `All (${rawMessages.length})` },
                    { key: 'pinned', label: `Pinned (${pinnedMessages.length})` },
                    { key: 'orders', label: `Orders (${orderRefCount})` },
                    { key: 'media', label: `Media (${mediaCount})` },
                  ] as { key: ChatMessageFilter; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setThreadFilter(tab.key)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-lg transition-colors whitespace-nowrap ${
                      threadFilter === tab.key
                        ? 'bg-white dark:bg-[#191B20] text-[#17191C] dark:text-white shadow-xs'
                        : 'text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              {(searchQuery || threadFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setThreadFilter('all');
                  }}
                  className="text-xs text-[var(--accent)] hover:underline"
                >
                  Reset filters
                </button>
              )}
            </div>
          </div>

          {/* Pinned Messages Banner */}
          {pinnedMessages.length > 0 && (
            <div className="px-4 sm:px-5 py-2.5 border-b border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/85 dark:bg-[#101114]/60">
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => jumpToMessage(pinnedMessages[pinnedMessages.length - 1].id)}
                  className="flex items-center gap-2 text-left min-w-0 flex-1 hover:opacity-80"
                >
                  <Pin className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-[var(--accent)]">
                      Pinned Message{pinnedMessages.length > 1 ? `s (${pinnedMessages.length})` : ''}
                    </div>
                    <p className="text-xs text-[#17191C] dark:text-[#F5F5F5] truncate">
                      {pinnedMessages[pinnedMessages.length - 1].text}
                    </p>
                  </div>
                </button>
                {pinnedMessages.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setShowPinnedList((v) => !v)}
                    className="text-[11px] font-medium text-[#858B95] hover:text-[#17191C] dark:hover:text-white whitespace-nowrap"
                  >
                    {showPinnedList ? 'Hide list' : 'View all'}
                  </button>
                )}
              </div>
              {showPinnedList && pinnedMessages.length > 1 && (
                <div className="mt-2 pt-2 border-t border-[#E9EBEF] dark:border-[#30333A] space-y-1.5 max-h-32 overflow-y-auto">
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
          )}

          {/* Message Stream */}
          <div className="flex-1 p-4 sm:p-5 space-y-5 overflow-y-auto max-h-[450px]">
            {filteredMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12 text-[#858B95] gap-2.5">
                {!isSuperAdmin ? (
                  <UserAvatar
                    src={adminAvatarUrl}
                    name={adminDisplayName}
                    fallbackName={settings.brandName}
                    size="lg"
                    tone="accent"
                  />
                ) : (
                  <UserAvatar
                    src={activeShop?.avatarUrl}
                    name={shopDisplayName}
                    fallbackName={activeShop?.fullName}
                    size="lg"
                  />
                )}
                <p className="text-sm font-medium text-[#17191C] dark:text-[#F5F5F5]">
                  {rawMessages.length > 0
                    ? 'No messages match this filter'
                    : isSuperAdmin
                    ? `Start chatting with ${shopDisplayName}`
                    : `Direct line to ${adminDisplayName}`}
                </p>
                <p className="text-xs text-[#858B95]">
                  {rawMessages.length > 0
                    ? 'Try clearing your search or switching back to All messages.'
                    : 'Send a message, attach a photo, or pick a quick reply below.'}
                </p>
              </div>
            ) : (
              groupedMessages.map((group) => (
                <div key={group.dateKey} className="space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="h-px flex-1 bg-[#E9EBEF] dark:bg-[#30333A]" />
                    <span className="text-[11px] font-medium text-[#858B95] select-none">
                      {group.label}
                    </span>
                    <div className="h-px flex-1 bg-[#E9EBEF] dark:bg-[#30333A]" />
                  </div>

                  {group.messages.map((msg) => {
                    const isMine = msg.senderUid === currentUser?.uid;
                    const isAdminSender = msg.senderRole === 'super_admin';
                    const senderAvatar = isAdminSender ? adminAvatarUrl : shopAvatarUrl;
                    const senderDisplayName = isAdminSender
                      ? settings.adminDisplayName || msg.senderName
                      : isSuperAdmin
                      ? activeShop?.shopName || activeShop?.fullName || msg.senderName
                      : currentUser?.shopName || currentUser?.fullName || msg.senderName;
                    const linkedOrderObj = msg.orderNumber ? ordersByNumber[msg.orderNumber] : undefined;
                    const reactionsEntries = Object.entries(msg.reactions || {}).filter(
                      ([, uids]) => Array.isArray(uids) && uids.length > 0
                    );
                    const isHighlighted = highlightedMsgId === msg.id;

                    return (
                      <div
                        id={`chat-msg-${msg.id}`}
                        key={msg.id}
                        className={`flex items-end gap-2.5 rounded-2xl transition-colors ${
                          isMine ? 'flex-row-reverse' : 'flex-row'
                        } ${isHighlighted ? 'bg-[var(--accent-soft)] p-2 -mx-2' : ''}`}
                      >
                        <UserAvatar
                          src={senderAvatar}
                          name={senderDisplayName}
                          fallbackName={msg.senderName}
                          size="sm"
                          tone={isAdminSender ? 'accent' : 'neutral'}
                          className="mb-5"
                        />
                        <div
                          className={`flex flex-col max-w-[82%] sm:max-w-[74%] ${
                            isMine ? 'items-end' : 'items-start'
                          }`}
                        >
                          <div
                            className={`rounded-2xl px-4 py-2.5 text-sm space-y-2 ${
                              isMine
                                ? 'bg-[var(--accent)] text-[var(--accent-foreground)] rounded-br-md'
                                : 'bg-[#F7F8FA] dark:bg-[#22252B] text-[#17191C] dark:text-[#F5F5F5] rounded-bl-md'
                            }`}
                          >
                            {/* Quoted Reply Context */}
                            {msg.replyToId && msg.replyToText && (
                              <button
                                type="button"
                                onClick={() => jumpToMessage(msg.replyToId!)}
                                className={`w-full text-left rounded-xl px-2.5 py-1.5 text-xs transition-opacity hover:opacity-90 ${
                                  isMine
                                    ? 'bg-black/15 text-current'
                                    : 'bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A]'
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
                                className={`text-[11px] font-mono-num flex flex-wrap items-center gap-1.5 ${
                                  isMine ? 'opacity-90' : 'text-[var(--accent)]'
                                }`}
                              >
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

                            {/* Inline Image Attachment */}
                            {msg.attachmentUrl && msg.attachmentType === 'image' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxImage({
                                    url: msg.attachmentUrl!,
                                    name: msg.attachmentName || 'Shared image',
                                  })
                                }
                                className="block rounded-xl overflow-hidden border border-black/10 max-w-[260px] hover:opacity-95 transition-opacity"
                                aria-label={`Preview image ${msg.attachmentName || 'attachment'}`}
                              >
                                <img
                                  src={msg.attachmentUrl}
                                  alt={msg.attachmentName || 'Shared image'}
                                  referrerPolicy="no-referrer"
                                  className="w-full max-h-52 object-cover"
                                />
                              </button>
                            )}

                            <p className="leading-relaxed whitespace-pre-wrap break-words">{msg.text}</p>

                            {/* Non-image / filename meta */}
                            {msg.attachmentName && !msg.attachmentUrl && (
                              <div
                                className={`flex items-center gap-1.5 text-xs pt-0.5 ${
                                  isMine ? 'opacity-90' : 'text-[#858B95]'
                                }`}
                              >
                                {msg.attachmentType === 'pdf' ? (
                                  <FileText className="w-3.5 h-3.5" />
                                ) : (
                                  <ImageIcon className="w-3.5 h-3.5" />
                                )}
                                <span className="truncate">{msg.attachmentName}</span>
                              </div>
                            )}
                          </div>

                          {/* Active Emoji Reactions */}
                          {reactionsEntries.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 mt-1 px-0.5">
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

                          {/* Footer: Metadata + Action Controls */}
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#858B95] mt-1 px-1">
                            <span>{senderDisplayName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num">
                              {new Date(msg.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {msg.editedAt && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Edited</span>
                              </>
                            )}
                            {msg.pinned && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[var(--accent)] font-medium">Pinned</span>
                              </>
                            )}
                            {isMine &&
                              (msg.read ? (
                                <CheckCheck className="w-3.5 h-3.5 text-[var(--accent)]" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              ))}

                            <span aria-hidden="true">·</span>

                            <button
                              type="button"
                              onClick={() => {
                                setReplyingTo(msg);
                                composerRef.current?.focus();
                              }}
                              aria-label="Reply to message"
                              title="Reply"
                              className="p-0.5 rounded hover:text-[var(--accent)] transition-colors"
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
                              className="p-0.5 rounded hover:text-[var(--accent)] transition-colors"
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
                              className={`p-0.5 rounded transition-colors ${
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
                              className="p-0.5 rounded hover:text-[#17191C] dark:hover:text-white transition-colors"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                            {isMine && (
                              <button
                                type="button"
                                onClick={() => openEditMessage(msg)}
                                aria-label="Edit message"
                                title="Edit message"
                                className="p-0.5 rounded hover:text-[var(--accent)] transition-colors"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                            )}
                            {(isMine || isSuperAdmin) && (
                              <button
                                type="button"
                                onClick={() => setDeletingMsg(msg)}
                                aria-label="Delete message"
                                title="Delete message"
                                className="p-0.5 rounded hover:text-red-500 transition-colors"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))
            )}
            <div ref={streamEndRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSend}
            className="p-4 border-t border-[#E9EBEF] dark:border-[#30333A] space-y-2.5 bg-[#F7F8FA]/60 dark:bg-[#101114]/40"
          >
            {/* Active Reply Preview Bar */}
            {replyingTo && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A] text-xs">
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

            {/* Quick Replies Drawer */}
            {showQuickReplies && (
              <div className="flex flex-wrap gap-1.5">
                {quickReplies.map((tpl) => (
                  <button
                    key={tpl}
                    type="button"
                    onClick={() => {
                      setDraft((prev) => (prev.trim() ? `${prev.trim()} ${tpl}` : tpl));
                      setShowQuickReplies(false);
                      composerRef.current?.focus();
                    }}
                    className="px-2.5 py-1.5 text-xs text-left rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] transition-colors"
                  >
                    {tpl}
                  </button>
                ))}
              </div>
            )}

            {/* Pending Attachment Preview */}
            {attachment && (
              <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A]">
                <div className="flex items-center gap-2.5 min-w-0">
                  {attachment.url && attachment.type === 'image' ? (
                    <img
                      src={attachment.url}
                      alt={attachment.name}
                      className="w-10 h-10 rounded-lg object-cover border border-[#E9EBEF] dark:border-[#30333A] shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-medium truncate">{attachment.name}</div>
                    <div className="text-[11px] text-[#858B95]">
                      {attachment.type === 'image' ? 'Image ready to send' : 'Document reference'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachment(null)}
                  aria-label="Remove attachment"
                  className="p-1.5 rounded-lg text-[#858B95] hover:text-red-500"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {attachmentError && (
              <div
                role="alert"
                className="px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300"
              >
                {attachmentError}
              </div>
            )}

            {/* Toolbar Row */}
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={linkedOrder}
                onChange={(e) => setLinkedOrder(e.target.value)}
                aria-label="Link order to message"
                className="px-3 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              >
                <option value="">Link order (optional)</option>
                {relevantOrders.map((o) => (
                  <option key={o.id} value={o.orderNumber}>
                    {o.orderNumber} ({o.status})
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] cursor-pointer hover:border-[var(--accent)] whitespace-nowrap">
                <Paperclip className="w-3.5 h-3.5" />
                <span>Photo / PDF</span>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => void handleFilePick(e)}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() => setShowQuickReplies((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-xl border transition-colors whitespace-nowrap ${
                  showQuickReplies
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                    : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Quick Replies</span>
              </button>
            </div>

            {/* Textarea + Send */}
            <div className="flex items-end gap-2">
              <div className="flex-1 relative">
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
                  placeholder="Write a message... (Enter to send, Shift+Enter for new line)"
                  aria-label="Message text"
                  className="w-full px-4 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] resize-none min-h-[44px] max-h-32"
                />
                {draft.length > 1600 && (
                  <span className="absolute right-2.5 bottom-1.5 text-[10px] font-mono-num text-[#858B95]">
                    {draft.length}/2000
                  </span>
                )}
              </div>
              <button
                type="submit"
                disabled={sending || (!draft.trim() && !attachment)}
                className="px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] hover:opacity-95 disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>Send</span>
              </button>
            </div>
          </form>
        </div>
      </div>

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
              className="max-h-[70vh] w-auto rounded-xl object-contain border border-[#E9EBEF] dark:border-[#30333A]"
            />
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
                <span aria-hidden="true" className="text-[#858B95]">·</span>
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
                      <span className="font-medium truncate">{shop.shopName || shop.fullName}</span>
                    </div>
                    <span className="text-[11px] text-[#858B95] capitalize shrink-0">
                      {shop.accountStatus}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">
              Broadcast Message
            </label>
            <textarea
              rows={4}
              required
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
              disabled={sendingBroadcast || !broadcastText.trim() || broadcastShopIds.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] disabled:opacity-50"
            >
              <Megaphone className="w-3.5 h-3.5" />
              <span>
                {sendingBroadcast
                  ? 'Sending...'
                  : `Send to ${broadcastShopIds.length} Shop${broadcastShopIds.length === 1 ? '' : 's'}`}
              </span>
            </button>
          </div>
        </form>
      </Modal>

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
  } = useApp();
  const [filter, setFilter] = useState<'inbox' | 'general' | 'unread' | 'archived'>('inbox');
  const [deletingNotif, setDeletingNotif] = useState<AppNotification | null>(null);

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

  return (
    <div>
      <SectionHeader
        title="Notifications"
        description={`${unreadCount} unread notifications synced in real time.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 rounded-xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A]">
              <button
                type="button"
                onClick={() => setFilter('inbox')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                  filter === 'inbox' ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'text-[#858B95]'
                }`}
              >
                Inbox ({partitioned.inbox.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('general')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                  filter === 'general' ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'text-[#858B95]'
                }`}
              >
                General ({partitioned.general.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('unread')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                  filter === 'unread' ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'text-[#858B95]'
                }`}
              >
                Unread ({unreadCount})
              </button>
              <button
                type="button"
                onClick={() => setFilter('archived')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                  filter === 'archived' ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'text-[#858B95]'
                }`}
              >
                Archived ({partitioned.archived.length})
              </button>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllNotificationsRead()}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]"
              >
                Mark all as read
              </button>
            )}
          </div>
        }
      />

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
        <div className="card-shell divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
          {visible.map((notif) => {
            const matchedShop =
              isSuperAdmin && notif.referenceId
                ? usersByUid[notif.referenceId] ||
                  (orderShopById[notif.referenceId]
                    ? usersByUid[orderShopById[notif.referenceId]]
                    : undefined)
                : undefined;

            const dest = resolveNotificationDestination(notif, isSuperAdmin);

            return (
              <div
                key={notif.id}
                className={`p-5 flex items-start justify-between gap-4 transition-colors hover:bg-[#F7F8FA]/80 dark:hover:bg-[#20232B]/70 group ${
                  notif.read || notif.archived ? 'opacity-85' : 'bg-[var(--accent-soft)]/30'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleOpenNotification(notif)}
                  className="flex items-start gap-3.5 text-left flex-1 min-w-0 cursor-pointer"
                >
                  {isSuperAdmin && matchedShop ? (
                    <UserAvatar
                      src={matchedShop.avatarUrl}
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
            );
          })}
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deletingNotif)}
        title="Delete Notification"
        itemName={deletingNotif?.title}
        description="This permanently removes this notification from your feed."
        confirmLabel="Delete Notification"
        onCancel={() => setDeletingNotif(null)}
        onConfirm={async () => {
          if (deletingNotif) {
            await deleteNotification(deletingNotif.id);
          }
        }}
      />
    </div>
  );
}
