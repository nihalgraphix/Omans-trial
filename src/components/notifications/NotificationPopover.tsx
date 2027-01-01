import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { LIQUID_EASE, LIQUID_SPRING } from '../../utils/liquidMotion';
import { handleLandscapeRailWheel } from '../../utils/scrollRail';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  CreditCard,
  LogIn,
  MessageSquare,
  Package,
  Paperclip,
  Settings,
  Store,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { AppNotification } from '../../types';
import { UserAvatar } from '../ui/Primitives';
import { ConfirmDeleteModal } from '../ui/ConfirmDeleteModal';
import { NotificationGlyphBadge } from './NotificationGlyphBadge';
import { resolveEffectiveAvatarUrl } from '../../utils/profileUtils';
import {
  extractOrderReference,
  formatRelativeTime,
  getNotificationCategoryLabel,
  NotificationTab,
  partitionNotifications,
  resolveNotificationDestination,
} from '../../utils/notifications';
import {
  closeDeliveredOsNotifications,
  getBrowserNotificationPermission,
  requestPwaNotificationPermission,
  type BrowserNotificationPermissionState,
} from '../../utils/pwaNotifications';

interface NotificationPopoverProps {
  onNavigate: (tab: string) => void;
  onOpenChat?: (shopId: string) => void;
  onRequireSignIn: () => void;
}

export function NotificationPopover({
  onNavigate,
  onOpenChat,
  onRequireSignIn,
}: NotificationPopoverProps) {
  const {
    isSignedIn,
    isSuperAdmin,
    currentUser,
    settings,
    users,
    orders,
    notifications,
    notificationsHydrated,
    markNotificationRead,
    markAllNotificationsRead,
    archiveNotification,
    deleteNotification,
    adminUpdateOrderStatus,
    adminUpdateShop,
    completeShopProfile,
    notifyToast,
  } = useApp();

  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<NotificationTab>('inbox');
  const [settingsMode, setSettingsMode] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [deletingNotif, setDeletingNotif] = useState<AppNotification | null>(null);
  const [osNotifPermission, setOsNotifPermission] =
    useState<BrowserNotificationPermissionState>(() => getBrowserNotificationPermission());
  const [orderBounceSeq, setOrderBounceSeq] = useState(0);
  const [showOrderHalo, setShowOrderHalo] = useState(false);
  const [justSeenUnreadIds, setJustSeenUnreadIds] = useState<Set<string>>(() => new Set());
  const seenOrderNotifIdsRef = useRef<Set<string> | null>(null);

  const handleEnableOsAlerts = async () => {
    const next = await requestPwaNotificationPermission();
    setOsNotifPermission(next);
    if (next === 'granted') {
      notifyToast('success', 'App alerts and badge notifications enabled.');
    } else if (next === 'denied') {
      notifyToast('info', 'Browser blocked alerts. Enable Notifications in site/app settings.');
    }
  };

  const containerRef = useRef<HTMLDivElement>(null);

  const partitioned = useMemo(
    () => partitionNotifications(notifications),
    [notifications]
  );

  useEffect(() => {
    const syncPermission = () => {
      setOsNotifPermission(getBrowserNotificationPermission());
    };
    if (open) syncPermission();
    window.addEventListener('focus', syncPermission);
    document.addEventListener('visibilitychange', syncPermission);
    return () => {
      window.removeEventListener('focus', syncPermission);
      document.removeEventListener('visibilitychange', syncPermission);
    };
  }, [open]);

  // Trigger smooth bounce animation when a real-time order notification arrives
  useEffect(() => {
    if (!notificationsHydrated) {
      seenOrderNotifIdsRef.current = null;
      return;
    }

    const unreadOrderIds = notifications
      .filter((n) => n.category === 'order' && !n.read && !n.archived)
      .map((n) => n.id);

    if (seenOrderNotifIdsRef.current === null) {
      seenOrderNotifIdsRef.current = new Set(unreadOrderIds);
      return;
    }

    const seen = seenOrderNotifIdsRef.current;
    let arrived = false;
    for (const id of unreadOrderIds) {
      if (!seen.has(id)) {
        arrived = true;
        seen.add(id);
      }
    }

    if (arrived) {
      setOrderBounceSeq((n) => n + 1);
      setShowOrderHalo(true);
    }
  }, [notifications, notificationsHydrated]);

  useEffect(() => {
    const onOrderArrived = () => {
      setOrderBounceSeq((n) => n + 1);
      setShowOrderHalo(true);
    };
    window.addEventListener('omans:order-notification-arrived', onOrderArrived);
    return () => {
      window.removeEventListener('omans:order-notification-arrived', onOrderArrived);
    };
  }, []);

  useEffect(() => {
    if (!showOrderHalo) return;
    const timer = window.setTimeout(() => setShowOrderHalo(false), 1150);
    return () => window.clearTimeout(timer);
  }, [showOrderHalo, orderBounceSeq]);

  const usersByUid = useMemo(() => {
    const map: Record<string, (typeof users)[number]> = {};
    users.forEach((u) => {
      map[u.uid] = u;
    });
    return map;
  }, [users]);

  const ordersById = useMemo(() => {
    const map: Record<string, (typeof orders)[number]> = {};
    orders.forEach((o) => {
      map[o.id] = o;
      map[o.orderNumber] = o;
    });
    return map;
  }, [orders]);

  // Close on outside click & Escape
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSettingsMode(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setSettingsMode(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const visibleList = useMemo(() => {
    if (activeTab === 'inbox') return partitioned.inbox;
    if (activeTab === 'general') return partitioned.general;
    return partitioned.archived;
  }, [activeTab, partitioned]);

  const handleOpenNotification = (notif: AppNotification) => {
    if (!notif.read && isSignedIn) {
      void markNotificationRead(notif.id);
    }
    void closeDeliveredOsNotifications(notif.id);
    setOpen(false);
    setSettingsMode(false);

    const dest = resolveNotificationDestination(notif, isSuperAdmin);
    if (dest.chatShopId && onOpenChat) {
      onOpenChat(dest.chatShopId);
      return;
    }
    onNavigate(dest.tab);
  };

  const handleOrderDecision = async (
    notif: AppNotification,
    orderId: string,
    status: 'Approved' | 'Rejected'
  ) => {
    setBusyId(notif.id);
    try {
      await adminUpdateOrderStatus(orderId, status);
      if (!notif.read) {
        await markNotificationRead(notif.id);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleShopDecision = async (
    notif: AppNotification,
    shopUid: string,
    accountStatus: 'active' | 'suspended'
  ) => {
    setBusyId(notif.id);
    try {
      await adminUpdateShop(shopUid, { accountStatus });
      if (!notif.read) {
        await markNotificationRead(notif.id);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleShopPref = async (
    key: 'notifyOrders' | 'notifyPayments' | 'notifyChat'
  ) => {
    if (!currentUser || isSuperAdmin) return;
    setSavingPrefs(true);
    try {
      const nextVal = !(currentUser[key] ?? true);
      await completeShopProfile({ [key]: nextVal });
      notifyToast('success', 'Notification preference updated.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const renderCategoryIcon = (category: AppNotification['category']) => {
    switch (category) {
      case 'chat':
        return <MessageSquare className="w-4 h-4" />;
      case 'payment':
        return <CreditCard className="w-4 h-4" />;
      case 'shop':
        return <Store className="w-4 h-4" />;
      case 'delivery':
        return <Truck className="w-4 h-4" />;
      case 'inventory':
      case 'order':
        return <Package className="w-4 h-4" />;
      default:
        return <Bell className="w-4 h-4" />;
    }
  };

  const getReferenceLinkLabel = (
    notif: AppNotification,
    matchedOrder?: (typeof orders)[number]
  ): string | null => {
    if (matchedOrder) {
      return `Order #${matchedOrder.orderNumber} · ₹${matchedOrder.grandTotal.toLocaleString('en-IN')}`;
    }
    const extracted = extractOrderReference(notif);
    if (extracted) {
      return `Order ${extracted}`;
    }
    if (notif.category === 'payment') return isSuperAdmin ? 'Open Payments & Collections' : 'Open Pending Dues';
    if (notif.category === 'chat') return 'Open Direct Message';
    if (notif.category === 'delivery') return isSuperAdmin ? 'Open Delivery Routes' : 'Track Order Delivery';
    if (notif.category === 'inventory') return isSuperAdmin ? 'Open Inventory' : 'Browse Catalog';
    if (notif.category === 'shop') return isSuperAdmin ? 'Open Registered Shops' : 'Open Shop Profile';
    if (notif.category === 'system') return isSuperAdmin ? 'Open System Settings' : 'Open Dashboard';
    return null;
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) {
            if (isSignedIn && partitioned.unreadCount > 0) {
              const unreadIds = new Set(
                notifications.filter((n) => !n.read && !n.archived).map((n) => n.id)
              );
              setJustSeenUnreadIds(unreadIds);
              void markAllNotificationsRead();
            }
            void closeDeliveredOsNotifications();
          } else {
            setSettingsMode(false);
            setJustSeenUnreadIds(new Set());
          }
        }}
        aria-label="Notifications"
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`relative w-[36px] h-[36px] min-h-[36px] min-w-[36px] md:w-[38px] md:h-[38px] md:min-h-[38px] md:min-w-[38px] flex items-center justify-center rounded-full border transition-colors duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          open
            ? 'bg-[#ECEEF2] dark:bg-white/[0.12] border-black/[0.08] dark:border-white/[0.14] text-[#111827] dark:text-white'
            : 'bg-[#F4F5F7] dark:bg-white/[0.06] border-black/[0.04] dark:border-white/[0.06] hover:bg-[#ECEEEF] dark:hover:bg-white/[0.1] text-[#3F4550] dark:text-[#E5E7EB] hover:text-[#111827] dark:hover:text-white'
        }`}
      >
        <AnimatePresence>
          {showOrderHalo && (
            <motion.span
              key={`halo-${orderBounceSeq}`}
              aria-hidden="true"
              initial={{ scale: 0.9, opacity: 0.65 }}
              animate={{ scale: 1.65, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.95, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-[var(--accent)]"
            />
          )}
        </AnimatePresence>
        <motion.span
          key={`bell-${orderBounceSeq}`}
          data-order-bounce={orderBounceSeq > 0 ? orderBounceSeq : undefined}
          initial={false}
          animate={
            orderBounceSeq > 0
              ? {
                  y: [0, -5, 1, -2.5, 0],
                  rotate: [0, -15, 13, -8, 5, 0],
                  scale: [1, 1.16, 0.96, 1.07, 1],
                }
              : { y: 0, rotate: 0, scale: 1 }
          }
          transition={{
            duration: 0.85,
            times: [0, 0.24, 0.48, 0.72, 1],
            ease: [0.22, 1, 0.36, 1],
          }}
          style={{ transformOrigin: 'top center' }}
          className="inline-flex items-center justify-center"
        >
          <Bell strokeWidth={1.7} className="w-[16px] h-[16px] md:w-[17px] md:h-[17px]" />
        </motion.span>
        {partitioned.unreadCount > 0 && (
          <motion.span
            key={`badge-${partitioned.unreadCount}-${orderBounceSeq}`}
            initial={orderBounceSeq > 0 ? { scale: 0.75, y: 2 } : false}
            animate={
              orderBounceSeq > 0
                ? { scale: [0.75, 1.32, 0.92, 1.08, 1], y: [2, -3, 0, -1, 0] }
                : { scale: 1, y: 0 }
            }
            transition={{ duration: 0.68, ease: [0.22, 1, 0.36, 1] }}
            className="absolute -top-0.5 -right-0.5 md:-top-1 md:-right-1 min-w-[16px] h-[16px] md:min-w-[18px] md:h-[18px] px-1 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-[9px] md:text-[10px] font-mono-num font-bold flex items-center justify-center shadow-xs ring-2 ring-white dark:ring-[#14161B]"
          >
            {partitioned.unreadCount > 99 ? '99+' : partitioned.unreadCount}
          </motion.span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            data-lenis-prevent
            role="dialog"
            aria-label="Notifications panel"
            initial={{ opacity: 0, scale: 0.94, y: -10, filter: 'blur(6px)' }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 0.95, y: -8, filter: 'blur(4px)' }}
            transition={LIQUID_SPRING}
            style={{ transformOrigin: 'top right' }}
            className="fixed left-3 right-3 top-[64px] sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-3 sm:w-[416px] sm:max-w-[416px] z-50"
          >
          {/* Notification popover container */}
          <div className="relative max-h-[calc(100dvh-8.25rem)] sm:max-h-[82vh] flex flex-col rounded-[26px] md:rounded-2xl liquid-glass-panel overflow-hidden">
            {/* Header */}
            <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[#17191C] dark:text-[#F5F5F5]">
                {settingsMode ? 'Notification Preferences' : 'Notifications'}
              </h2>
              {settingsMode ? (
                <button
                  type="button"
                  onClick={() => setSettingsMode(false)}
                  className="text-xs font-medium text-[#6B7280] dark:text-[#A1A5AE] hover:text-[#17191C] dark:hover:text-white inline-flex items-center gap-1 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Done</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!isSignedIn || partitioned.unreadCount === 0}
                  onClick={() => void markAllNotificationsRead()}
                  className="text-xs font-medium text-[#858B95] hover:text-[#17191C] dark:hover:text-white disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                >
                  Mark all as read
                </button>
              )}
            </div>

            {/* Tabs + Settings Gear Bar */}
            {!settingsMode && (
              <div className="px-5 pb-3 flex items-center justify-between gap-2">
                <div
                  data-lenis-prevent
                  onWheel={handleLandscapeRailWheel}
                  className="landscape-scroll-rail inline-flex flex-nowrap items-center max-w-full min-w-0 p-1 rounded-full bg-[#E8EAEE]/85 dark:bg-[#1B1E25]/85 backdrop-blur-md border border-black/[0.04] dark:border-white/[0.06] shadow-[inset_0_1px_2px_rgba(15,23,42,0.06)] gap-0.5 overflow-x-auto"
                  role="tablist"
                  aria-label="Notification categories"
                >
                  {(
                    [
                      {
                        id: 'inbox',
                        label: 'Inbox',
                        count:
                          partitioned.inboxUnreadCount > 0
                            ? partitioned.inboxUnreadCount
                            : partitioned.inbox.length,
                      },
                      { id: 'general', label: 'General', count: partitioned.general.length },
                      { id: 'archived', label: 'Archived', count: partitioned.archived.length },
                    ] as const
                  ).map((t) => {
                    const isActive = activeTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setActiveTab(t.id)}
                        className={`relative snap-start shrink-0 px-3 py-1.5 text-[12px] rounded-full inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          isActive
                            ? 'font-semibold text-[var(--accent-foreground)]'
                            : 'font-medium text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#0B0B0D] dark:hover:text-white'
                        }`}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="notif-popover-tab-pill"
                            transition={LIQUID_SPRING}
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 rounded-full bg-[var(--accent)] shadow-xs"
                          />
                        )}
                        <span className="relative z-10">{t.label}</span>
                        {(t.id !== 'archived' || t.count > 0) && (
                          <span
                            className={`relative z-10 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-mono-num font-semibold inline-flex items-center justify-center ${
                              isActive
                                ? 'bg-white/20 text-[var(--accent-foreground)]'
                                : 'bg-white dark:bg-[#2A2E37] text-[#6B7280] dark:text-[#A1A5AE]'
                            }`}
                          >
                            {t.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setSettingsMode(true)}
                  aria-label="Notification preferences"
                  title="Notification preferences"
                  className="mb-2.5 p-1.5 rounded-lg text-[#858B95] hover:text-[#17191C] dark:hover:text-white hover:bg-[#F4F5F7] dark:hover:bg-[#24272F] transition-colors shrink-0"
                >
                  <Settings className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Body: Preferences Mode OR Notification Feed */}
            {settingsMode ? (
              <div className="p-5 space-y-4">
                {!isSignedIn ? (
                  <div className="text-center py-4 space-y-3">
                    <div className="w-10 h-10 rounded-full bg-[#F4F5F7] dark:bg-[#24272F] mx-auto flex items-center justify-center text-[#858B95]">
                      <Bell className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#17191C] dark:text-white">
                        Sign in to customize alerts
                      </p>
                      <p className="text-xs text-[#858B95] mt-1">
                        Choose which order, payment, and message notifications you receive.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        setSettingsMode(false);
                        onRequireSignIn();
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Sign In</span>
                    </button>
                  </div>
                ) : isSuperAdmin ? (
                  <div className="space-y-3">
                    <p className="text-xs text-[#858B95] leading-relaxed">
                      Executive Admin automatically receives real-time alerts for incoming shop orders, new shop registrations, direct messages, and cash collections.
                    </p>
                    <div className="divide-y divide-[#ECEDF1] dark:divide-[#2C2F37] rounded-xl border border-[#ECEDF1] dark:border-[#2C2F37] px-3.5">
                      {[
                        { label: 'Incoming Shop Orders', detail: 'Instant approval alerts in Inbox' },
                        { label: 'New Shop Accounts', detail: 'Approve or suspend from popover' },
                        { label: 'Direct Shop Messages', detail: 'Live message thread alerts' },
                      ].map((row) => (
                        <div key={row.label} className="py-2.5 flex items-center justify-between gap-3">
                          <div>
                            <div className="text-xs font-semibold text-[#17191C] dark:text-white">
                              {row.label}
                            </div>
                            <div className="text-[11px] text-[#858B95]">{row.detail}</div>
                          </div>
                          <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                            Active
                          </span>
                        </div>
                      ))}
                    </div>
                    {osNotifPermission !== 'unsupported' && (
                      <div className="p-3 rounded-xl border border-[#ECEDF1] dark:border-[#2C2F37] flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#17191C] dark:text-white">
                            Device App Alerts &amp; Badge
                          </div>
                          <div className="text-[11px] text-[#858B95]">
                            {osNotifPermission === 'granted'
                              ? 'OS push alerts & app badge active'
                              : osNotifPermission === 'denied'
                              ? 'Blocked in browser/app site settings'
                              : 'Show banner alerts when app is installed'}
                          </div>
                        </div>
                        {osNotifPermission === 'default' ? (
                          <button
                            type="button"
                            onClick={() => void handleEnableOsAlerts()}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] whitespace-nowrap shrink-0"
                          >
                            Enable
                          </button>
                        ) : (
                          <span
                            className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                              osNotifPermission === 'granted'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {osNotifPermission === 'granted' ? 'Enabled' : 'Blocked'}
                          </span>
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        setSettingsMode(false);
                        onNavigate('admin-profile');
                      }}
                      className="w-full py-2.5 px-3.5 rounded-xl border border-[#E6E8EE] dark:border-[#30333A] text-xs font-semibold hover:border-[var(--accent)] transition-colors flex items-center justify-between"
                    >
                      <span>Open Executive Profile & Branding</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-xs text-[#858B95]">
                      Control which live updates appear in your {settings.brandName} notification tray.
                    </p>
                    {(
                      [
                        {
                          key: 'notifyOrders',
                          label: 'Order & Dispatch Updates',
                          desc: 'Approvals, packing, and delivery status changes',
                        },
                        {
                          key: 'notifyPayments',
                          label: 'Payment & Ledger Receipts',
                          desc: 'Confirmed cash collections and balance updates',
                        },
                        {
                          key: 'notifyChat',
                          label: 'Direct Messages',
                          desc: 'Replies and broadcasts from the executive team',
                        },
                      ] as const
                    ).map((pref) => {
                      const enabled = currentUser?.[pref.key] ?? true;
                      return (
                        <button
                          key={pref.key}
                          type="button"
                          disabled={savingPrefs}
                          onClick={() => void handleToggleShopPref(pref.key)}
                          role="switch"
                          aria-checked={enabled}
                          className="w-full p-3 rounded-xl border border-[#ECEDF1] dark:border-[#2C2F37] hover:border-[#D7DBE3] dark:hover:border-[#3B3F4A] flex items-center justify-between gap-3 text-left transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#17191C] dark:text-white">
                              {pref.label}
                            </div>
                            <div className="text-[11px] text-[#858B95] mt-0.5">{pref.desc}</div>
                          </div>
                          <span
                            className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                              enabled
                                ? 'bg-[var(--accent)] justify-end'
                                : 'bg-[#D8DCE3] dark:bg-[#353942] justify-start'
                            }`}
                          >
                            <span className="w-4 h-4 rounded-full bg-white shadow-sm block" />
                          </span>
                        </button>
                      );
                    })}
                    {osNotifPermission !== 'unsupported' && (
                      <div className="p-3 rounded-xl border border-[#ECEDF1] dark:border-[#2C2F37] flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#17191C] dark:text-white">
                            Device App Alerts &amp; Badge
                          </div>
                          <div className="text-[11px] text-[#858B95]">
                            {osNotifPermission === 'granted'
                              ? 'OS notifications & badge icon enabled'
                              : osNotifPermission === 'denied'
                              ? 'Blocked in browser site settings'
                              : 'Receive OS alerts & unread badge counts'}
                          </div>
                        </div>
                        {osNotifPermission === 'default' ? (
                          <button
                            type="button"
                            onClick={() => void handleEnableOsAlerts()}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] whitespace-nowrap shrink-0"
                          >
                            Enable
                          </button>
                        ) : (
                          <span
                            className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                              osNotifPermission === 'granted'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {osNotifPermission === 'granted' ? 'Enabled' : 'Blocked'}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : !isSignedIn ? (
              <div className="px-6 py-10 text-center space-y-3">
                <div className="w-11 h-11 rounded-full bg-[#F4F5F7] dark:bg-[#24272F] mx-auto flex items-center justify-center text-[#858B95]">
                  <Bell className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#17191C] dark:text-white">
                    Live notifications await
                  </p>
                  <p className="text-xs text-[#858B95] mt-1 max-w-[260px] mx-auto leading-relaxed">
                    Sign in to track real-time order approvals, delivery dispatches, payment receipts, and direct messages.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onRequireSignIn();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </button>
              </div>
            ) : visibleList.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-2.5">
                <div className="w-11 h-11 rounded-full bg-[#F4F5F7] dark:bg-[#24272F] mx-auto flex items-center justify-center text-[#858B95]">
                  {activeTab === 'archived' ? (
                    <Archive className="w-5 h-5" />
                  ) : (
                    <BellOff className="w-5 h-5" />
                  )}
                </div>
                <p className="text-sm font-semibold text-[#17191C] dark:text-white">
                  {activeTab === 'archived'
                    ? 'No archived notifications'
                    : activeTab === 'inbox'
                    ? 'Inbox is all caught up'
                    : 'No notifications yet'}
                </p>
                <p className="text-xs text-[#858B95] max-w-[250px] mx-auto leading-relaxed">
                  {activeTab === 'archived'
                    ? 'Notifications you archive will stay tucked away here until you restore or delete them.'
                    : 'Order updates, cash payment receipts, and messages will appear here in real time.'}
                </p>
              </div>
            ) : (
              <div className="max-h-[430px] overflow-y-auto p-2.5 sm:p-0 space-y-2 sm:space-y-0 sm:divide-y divide-[#ECEDF1] dark:divide-[#2B2E36]">
                {visibleList.slice(0, 25).map((notif) => {
                  const matchedOrder = notif.referenceId
                    ? ordersById[notif.referenceId]
                    : undefined;
                  const matchedShop =
                    isSuperAdmin && notif.referenceId
                      ? usersByUid[notif.referenceId] ||
                        (matchedOrder ? usersByUid[matchedOrder.shopId] : undefined)
                      : undefined;

                  const canApproveOrder =
                    isSuperAdmin &&
                    !notif.archived &&
                    notif.category === 'order' &&
                    matchedOrder &&
                    matchedOrder.status === 'Pending';

                  const canApproveShop =
                    isSuperAdmin &&
                    !notif.archived &&
                    notif.category === 'shop' &&
                    matchedShop &&
                    matchedShop.accountStatus === 'pending';

                  const refLinkLabel = getReferenceLinkLabel(notif, matchedOrder);
                  const isBusy = busyId === notif.id;
                  const isExpanded = expandedId === notif.id;

                  return (
                    <div
                      key={notif.id}
                      className={`rounded-[28px] sm:rounded-none border border-black/[0.04] dark:border-white/[0.06] sm:border-0 bg-white dark:bg-[#1E2129] sm:bg-transparent sm:dark:bg-transparent shadow-[0_6px_18px_-10px_rgba(15,23,42,0.14)] sm:shadow-none px-3.5 py-2.5 sm:px-5 sm:py-3.5 hover:bg-[#F7F8FA] dark:hover:bg-[#20232B] transition-all group ${
                        isExpanded ? 'rounded-[22px]' : ''
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        {/* Avatar / Glowing Category Icon */}
                        <div className="relative shrink-0 mt-0.5">
                          {isSuperAdmin && matchedShop ? (
                            <UserAvatar
                              src={resolveEffectiveAvatarUrl(matchedShop)}
                              name={matchedShop.shopName || matchedShop.fullName}
                              fallbackName={matchedShop.fullName}
                              size="md"
                            />
                          ) : !isSuperAdmin && settings.adminAvatarUrl ? (
                            <UserAvatar
                              src={settings.adminAvatarUrl}
                              name={settings.adminDisplayName || settings.brandName}
                              size="md"
                              tone="accent"
                            />
                          ) : (
                            <NotificationGlyphBadge category={notif.category} size="sm" />
                          )}
                          {(!notif.read || justSeenUnreadIds.has(notif.id)) && !notif.archived && (
                            <span
                              aria-hidden="true"
                              className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#191B20]"
                            />
                          )}
                        </div>

                        {/* Content */}
                        <div className="flex-1 min-w-0">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() => {
                              setExpandedId((prev) => (prev === notif.id ? null : notif.id));
                              if (!notif.read) {
                                void markNotificationRead(notif.id);
                              }
                            }}
                            className="text-left block w-full"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[13.5px] font-bold text-[#0B0B0D] dark:text-[#F5F5F5] truncate">
                                {notif.title}
                              </span>
                              <motion.span
                                animate={{ rotate: isExpanded ? 180 : 0 }}
                                transition={LIQUID_SPRING}
                                aria-hidden="true"
                                className="text-[#9CA3AF] shrink-0"
                              >
                                <ChevronDown className="w-3.5 h-3.5" />
                              </motion.span>
                            </div>
                            {!isExpanded && notif.body && (
                              <p className="text-[12px] text-[#6B7280] dark:text-[#A5AAB4] truncate mt-0.5">
                                {notif.body}
                              </p>
                            )}
                          </button>

                          <AnimatePresence initial={false}>
                            {isExpanded && (
                              <motion.div
                                key="pop-expand"
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{ duration: 0.2, ease: LIQUID_EASE }}
                                className="overflow-hidden"
                              >
                                <p className="text-[12.5px] leading-relaxed text-[#374151] dark:text-[#D1D5DB] pt-1.5 pb-1">
                                  {notif.body}
                                </p>
                                <div className="pt-1 pb-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenNotification(notif)}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-90"
                                  >
                                    <span>Open notification</span>
                                    <ArrowRight className="w-3 h-3" />
                                  </button>
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>

                          <div className="mt-1 flex items-center gap-1.5 text-[11.5px] text-[#858B95]">
                            <span>{formatRelativeTime(notif.createdAt)}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {matchedShop?.shopName ||
                                getNotificationCategoryLabel(notif.category)}
                            </span>
                          </div>

                          {/* Contextual Inline Action Buttons (Approve / Reject) */}
                          {canApproveOrder && matchedOrder && (
                            <div className="mt-2.5 flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleOrderDecision(notif, matchedOrder.id, 'Rejected')
                                }
                                className="px-3.5 py-1.5 rounded-lg text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#17191C] dark:text-[#F5F5F5] hover:border-red-400 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-50 transition-colors"
                              >
                                Decline
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleOrderDecision(notif, matchedOrder.id, 'Approved')
                                }
                                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 disabled:opacity-50 transition-opacity"
                              >
                                Approve
                              </button>
                            </div>
                          )}

                          {canApproveShop && matchedShop && (
                            <div className="mt-2.5 flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleShopDecision(notif, matchedShop.uid, 'suspended')
                                }
                                className="px-3.5 py-1.5 rounded-lg text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#17191C] dark:text-[#F5F5F5] hover:border-red-400 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-50 transition-colors"
                              >
                                Decline
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleShopDecision(notif, matchedShop.uid, 'active')
                                }
                                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 disabled:opacity-50 transition-opacity"
                              >
                                Accept
                              </button>
                            </div>
                          )}

                          {/* Paperclip / Order Reference Link */}
                          {!canApproveOrder && !canApproveShop && refLinkLabel && (
                            <button
                              type="button"
                              onClick={() => handleOpenNotification(notif)}
                              className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#525866] dark:text-[#B4B9C3] hover:text-[var(--accent)] transition-colors"
                            >
                              <Paperclip className="w-3.5 h-3.5 text-[#858B95]" />
                              <span className="truncate max-w-[240px]">{refLinkLabel}</span>
                            </button>
                          )}
                        </div>

                        {/* Right Column: Unread Dot + Subtle Row Actions */}
                        <div className="flex flex-col items-end justify-between gap-2 shrink-0 pt-1">
                          {(!notif.read || justSeenUnreadIds.has(notif.id)) && !notif.archived ? (
                            <span
                              aria-label="New"
                              className="w-2 h-2 rounded-full bg-[var(--accent)]"
                            />
                          ) : (
                            <span className="w-2 h-2" aria-hidden="true" />
                          )}

                          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                            {!notif.read && !notif.archived && (
                              <button
                                type="button"
                                onClick={() => void markNotificationRead(notif.id)}
                                title="Mark as read"
                                aria-label={`Mark "${notif.title}" as read`}
                                className="p-1 rounded-md text-[#858B95] hover:text-[var(--accent)] hover:bg-white dark:hover:bg-[#2A2D36]"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                void archiveNotification(notif.id, !notif.archived)
                              }
                              title={notif.archived ? 'Restore to Inbox' : 'Archive'}
                              aria-label={
                                notif.archived
                                  ? `Restore "${notif.title}"`
                                  : `Archive "${notif.title}"`
                              }
                              className="p-1 rounded-md text-[#858B95] hover:text-[#17191C] dark:hover:text-white hover:bg-white dark:hover:bg-[#2A2D36]"
                            >
                              {notif.archived ? (
                                <ArchiveRestore className="w-3.5 h-3.5" />
                              ) : (
                                <Archive className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingNotif(notif)}
                              title="Delete"
                              aria-label={`Delete "${notif.title}"`}
                              className="p-1 rounded-md text-[#858B95] hover:text-red-600 hover:bg-white dark:hover:bg-[#2A2D36]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Footer */}
            {!settingsMode && isSignedIn && (
              <div className="px-5 py-2.5 border-t border-black/[0.06] dark:border-white/[0.08] bg-white/50 dark:bg-white/[0.02] flex items-center justify-between gap-2">
                {osNotifPermission === 'default' ? (
                  <button
                    type="button"
                    onClick={() => void handleEnableOsAlerts()}
                    className="text-[11.5px] font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                  >
                    Enable App Alerts
                  </button>
                ) : (
                  <span className="text-[11.5px] text-[#858B95]">
                    {partitioned.unreadCount > 0
                      ? `${partitioned.unreadCount} unread`
                      : 'All caught up'}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onNavigate('notifications');
                  }}
                  className="text-xs font-semibold text-[#17191C] dark:text-[#F5F5F5] hover:text-[var(--accent)] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <span>View all notifications</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDeleteModal
        open={!!deletingNotif}
        title="Delete Notification"
        itemName={deletingNotif?.title}
        description="This permanently removes this notification from your inbox."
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
