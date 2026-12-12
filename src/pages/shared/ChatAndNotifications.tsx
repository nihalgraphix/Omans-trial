import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Check,
  CheckCheck,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  Paperclip,
  Search,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { EmptyState, SectionHeader, UserAvatar } from '../../components/ui/Primitives';

export function MessagesView({ initialShopId }: { initialShopId?: string | null }) {
  const {
    currentUser,
    isSuperAdmin,
    settings,
    users,
    orders,
    conversations,
    messagesByConversation,
    sendChatMessage,
    markConversationRead,
    subscribeToConversation,
  } = useApp();

  const shops = useMemo(() => users.filter((u) => u.role !== 'super_admin'), [users]);
  const adminUser = useMemo(() => users.find((u) => u.role === 'super_admin'), [users]);

  const [selectedShopId, setSelectedShopId] = useState<string>(() => {
    if (!isSuperAdmin && currentUser) return currentUser.uid;
    return initialShopId || conversations[0]?.shopId || shops[0]?.uid || '';
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [linkedOrder, setLinkedOrder] = useState('');
  const [attachment, setAttachment] = useState<{ name: string; type: 'image' | 'pdf' } | null>(null);
  const [sending, setSending] = useState(false);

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

  // Resolve live Admin & Shop avatars (zero PII exposure; Admin public avatar comes from settings/site for shops)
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
  const filteredMessages = useMemo(() => {
    if (!searchQuery.trim()) return rawMessages;
    const q = searchQuery.toLowerCase();
    return rawMessages.filter(
      (m) => m.text.toLowerCase().includes(q) || m.orderNumber?.toLowerCase().includes(q)
    );
  }, [rawMessages, searchQuery]);

  const relevantOrders = useMemo(
    () => orders.filter((o) => o.shopId === activeShopId).slice(0, 12),
    [orders, activeShopId]
  );

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() && !attachment) return;
    if (!activeShopId) return;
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
      });
      setDraft('');
      setLinkedOrder('');
      setAttachment(null);
    } finally {
      setSending(false);
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    setAttachment({ name: file.name, type: isPdf ? 'pdf' : 'image' });
    e.target.value = '';
  };

  return (
    <div>
      <SectionHeader
        title="Messages"
        description={
          isSuperAdmin
            ? 'Direct real-time conversations with registered shops. Attach order references and documents.'
            : 'Private direct channel with the wholesale administrator. Shop-to-shop messaging is disabled.'
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[560px]">
        {isSuperAdmin && (
          <div className="lg:col-span-4 card-shell p-4 flex flex-col gap-3">
            <div className="text-xs font-semibold text-[#858B95] px-1">Shop Conversations</div>
            <div className="space-y-1.5 overflow-y-auto max-h-[480px]">
              {shops.map((shop) => {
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
                    {conv && conv.unreadByAdmin > 0 && (
                      <span className="text-[11px] font-mono-num font-semibold text-[var(--accent)] shrink-0">
                        {conv.unreadByAdmin} new
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div
          className={`${
            isSuperAdmin ? 'lg:col-span-8' : 'lg:col-span-12'
          } card-shell flex flex-col overflow-hidden`}
        >
          {/* Chat Header with Counterpart Profile Photo */}
          <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#E9EBEF] dark:border-[#30333A] flex flex-wrap items-center justify-between gap-3">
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
                      : 'Real-time encrypted channel'
                    : `${adminRoleTitle} · ${settings.brandName} Private Desk`}
                </p>
              </div>
            </div>
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-[#858B95] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search messages..."
                aria-label="Search messages"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#22252B]"
              />
            </div>
          </div>

          {/* Message Stream with Sender Profile Pictures */}
          <div className="flex-1 p-4 sm:p-5 space-y-4 overflow-y-auto max-h-[420px]">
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
                  {isSuperAdmin ? `Start chatting with ${shopDisplayName}` : `Direct line to ${adminDisplayName}`}
                </p>
                <p className="text-xs text-[#858B95]">
                  No messages yet. Send a message below to begin.
                </p>
              </div>
            ) : (
              filteredMessages.map((msg) => {
                const isMine = msg.senderUid === currentUser?.uid;
                const isAdminSender = msg.senderRole === 'super_admin';
                const senderAvatar = isAdminSender ? adminAvatarUrl : shopAvatarUrl;
                const senderDisplayName = isAdminSender
                  ? settings.adminDisplayName || msg.senderName
                  : isSuperAdmin
                  ? activeShop?.shopName || activeShop?.fullName || msg.senderName
                  : currentUser?.shopName || currentUser?.fullName || msg.senderName;

                return (
                  <div
                    key={msg.id}
                    className={`flex items-end gap-2.5 ${isMine ? 'flex-row-reverse' : 'flex-row'}`}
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
                      className={`flex flex-col max-w-[78%] sm:max-w-[72%] ${
                        isMine ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        className={`rounded-2xl px-4 py-2.5 text-sm space-y-1.5 ${
                          isMine
                            ? 'bg-[var(--accent)] text-[var(--accent-foreground)] rounded-br-md'
                            : 'bg-[#F7F8FA] dark:bg-[#22252B] text-[#17191C] dark:text-[#F5F5F5] rounded-bl-md'
                        }`}
                      >
                        {msg.orderNumber && (
                          <div
                            className={`text-[11px] font-mono-num font-semibold ${
                              isMine ? 'opacity-85' : 'text-[var(--accent)]'
                            }`}
                          >
                            Ref: {msg.orderNumber}
                          </div>
                        )}
                        <p className="leading-relaxed whitespace-pre-wrap break-words">{msg.text}</p>
                        {msg.attachmentName && (
                          <div
                            className={`flex items-center gap-1.5 text-xs pt-1 ${
                              isMine ? 'opacity-90' : 'text-[#858B95]'
                            }`}
                          >
                            {msg.attachmentType === 'pdf' ? (
                              <FileText className="w-3.5 h-3.5" />
                            ) : (
                              <ImageIcon className="w-3.5 h-3.5" />
                            )}
                            <span>{msg.attachmentName}</span>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-[#858B95] mt-1 px-1">
                        <span>{senderDisplayName}</span>
                        <span>·</span>
                        <span>
                          {new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {isMine &&
                          (msg.read ? (
                            <CheckCheck className="w-3.5 h-3.5 text-[var(--accent)]" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          ))}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <form
            onSubmit={handleSend}
            className="p-4 border-t border-[#E9EBEF] dark:border-[#30333A] space-y-2.5 bg-[#F7F8FA]/60 dark:bg-[#101114]/40"
          >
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

              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] cursor-pointer hover:border-[var(--accent)]">
                <Paperclip className="w-3.5 h-3.5" />
                <span>Attach Image / PDF</span>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={handleFilePick}
                  className="hidden"
                />
              </label>

              {attachment && (
                <span className="text-xs text-[var(--accent)] font-medium">
                  Attached: {attachment.name}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Type your message..."
                aria-label="Message text"
                className="flex-1 px-4 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              />
              <button
                type="submit"
                disabled={sending || (!draft.trim() && !attachment)}
                className="px-4 py-2.5 rounded-xl text-sm font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] hover:opacity-95 disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>Send</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export function NotificationsView() {
  const {
    isSuperAdmin,
    settings,
    users,
    orders,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
  } = useApp();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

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

  const visible = useMemo(
    () => (filter === 'unread' ? notifications.filter((n) => !n.read) : notifications),
    [filter, notifications]
  );

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div>
      <SectionHeader
        title="Notifications"
        description={`${unreadCount} unread notifications synced in real time.`}
        actions={
          <div className="flex items-center gap-2">
            <div className="inline-flex p-1 rounded-xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A]">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                  filter === 'all' ? 'bg-[#17191C] text-white dark:bg-white dark:text-[#101114]' : 'text-[#858B95]'
                }`}
              >
                All ({notifications.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('unread')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                  filter === 'unread' ? 'bg-[#17191C] text-white dark:bg-white dark:text-[#101114]' : 'text-[#858B95]'
                }`}
              >
                Unread ({unreadCount})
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
          title="All caught up"
          description="Real-time order updates, cash payment receipts, stock alerts, and chat messages will appear here."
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

            return (
              <div
                key={notif.id}
                className={`p-5 flex items-start justify-between gap-4 transition-colors ${
                  notif.read ? 'opacity-75' : 'bg-[var(--accent-soft)]/30'
                }`}
              >
                <div className="flex items-start gap-3.5">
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
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold">{notif.title}</h3>
                      <span className="text-xs text-[#858B95]">·</span>
                      <span className="text-xs text-[#858B95] capitalize">{notif.category}</span>
                      {!notif.read && (
                        <>
                          <span className="text-xs text-[#858B95]">·</span>
                          <span className="text-xs font-semibold text-[var(--accent)]">Unread</span>
                        </>
                      )}
                    </div>
                    <p className="text-sm text-[#858B95] dark:text-[#A1A5AE] mt-1">{notif.body}</p>
                    <p className="text-xs text-[#858B95] mt-1.5 font-mono-num">
                      {new Date(notif.createdAt).toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {!notif.read && (
                    <button
                      type="button"
                      onClick={() => void markNotificationRead(notif.id)}
                      aria-label={`Mark "${notif.title}" as read`}
                      className="p-2 rounded-xl text-[#858B95] hover:text-[var(--accent)] hover:bg-white dark:hover:bg-[#22252B]"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void deleteNotification(notif.id)}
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
    </div>
  );
}
