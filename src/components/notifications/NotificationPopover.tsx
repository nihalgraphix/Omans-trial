import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { LIQUID_SPRING } from '../../utils/liquidMotion';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  Bell,
  BellOff,
  Check,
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
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [osNotifPermission, setOsNotifPermission] =
    useState<BrowserNotificationPermissionState>(() => getBrowserNotificationPermission());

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
          setOpen((v) => {
            if (v) setSettingsMode(false);
            return !v;
          });
        }}
        aria-label="Notifications"
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`relative w-[34px] h-[34px] min-h-[34px] min-w-[34px] md:w-10 md:h-10 md:min-h-[40px] md:min-w-[40px] flex items-center justify-center rounded-full md:rounded-xl md:border md:border-[#E9EBEF] md:dark:border-[#30333A] bg-transparent md:bg-white md:dark:bg-[#191B20] hover:bg-white dark:hover:bg-[#232730] md:hover:border-[var(--accent)] transition-colors ${
          open
            ? 'md:border-[var(--accent)] ring-2 ring-[var(--accent-soft)] text-[var(--accent)] bg-white dark:bg-[#232730]'
            : 'text-[#0B0B0D] dark:text-white'
        }`}
      >
        <Bell className="w-[15px] h-[15px] md:w-4 md:h-4" />
        {partitioned.unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 md:-top-1 md:-right-1 min-w-[16px] h-[16px] md:min-w-[18px] md:h-[18px] px-1 rounded-full bg-[#0B0B0D] dark:bg-white md:bg-[var(--accent)] text-white dark:text-[#0B0B0D] md:text-[var(--accent-foreground)] text-[9px] md:text-[10px] font-mono-num font-bold flex items-center justify-center shadow-xs">
            {partitioned.unreadCount > 99 ? '99+' : partitioned.unreadCount}
          </span>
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
          <div className="relative max-h-[calc(100dvh-8.25rem)] sm:max-h-[82vh] flex flex-col rounded-[26px] md:rounded-2xl bg-white dark:bg-[#15171C] border border-[#E9EBEF] dark:border-[#2A2E37] shadow-2xl overflow-hidden">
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
              <div className="px-5 border-b border-[#ECEDF1] dark:border-[#2C2F37] flex items-center justify-between gap-2">
                <div className="flex items-center gap-4" role="tablist" aria-label="Notification categories">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'inbox'}
                    onClick={() => setActiveTab('inbox')}
                    className={`relative pb-3 text-[13px] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      activeTab === 'inbox'
                        ? 'font-semibold text-[var(--accent)]'
                        : 'font-medium text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
                    }`}
                  >
                    <span>Inbox</span>
                    <span
                      className={`min-w-[20px] h-[20px] px-1.5 rounded-full text-[11px] font-mono-num font-semibold inline-flex items-center justify-center ${
                        activeTab === 'inbox' || partitioned.inboxUnreadCount > 0
                          ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                          : 'bg-[#F0F1F4] dark:bg-[#262931] text-[#6B7280] dark:text-[#A1A5AE]'
                      }`}
                    >
                      {partitioned.inboxUnreadCount > 0
                        ? partitioned.inboxUnreadCount
                        : partitioned.inbox.length}
                    </span>
                    {activeTab === 'inbox' && (
                      <span className="absolute left-0 right-0 -bottom-px h-[2px] rounded-full bg-[var(--accent)]" />
                    )}
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'general'}
                    onClick={() => setActiveTab('general')}
                    className={`relative pb-3 text-[13px] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      activeTab === 'general'
                        ? 'font-semibold text-[var(--accent)]'
                        : 'font-medium text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
                    }`}
                  >
                    <span>General</span>
                    <span className="min-w-[22px] h-[20px] px-1.5 rounded-full bg-[#F0F1F4] dark:bg-[#262931] text-[#6B7280] dark:text-[#A1A5AE] text-[11px] font-mono-num font-medium inline-flex items-center justify-center">
                      {partitioned.general.length}
                    </span>
                    {activeTab === 'general' && (
                      <span className="absolute left-0 right-0 -bottom-px h-[2px] rounded-full bg-[var(--accent)]" />
                    )}
                  </button>

                  <span
                    aria-hidden="true"
                    className="h-3.5 w-px bg-[#E5E7EB] dark:bg-[#30333A] mb-3"
                  />

                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'archived'}
                    onClick={() => setActiveTab('archived')}
                    className={`relative pb-3 text-[13px] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      activeTab === 'archived'
                        ? 'font-semibold text-[var(--accent)]'
                        : 'font-medium text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
                    }`}
                  >
                    <span>Archived</span>
                    {partitioned.archived.length > 0 && (
                      <span className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-[#F0F1F4] dark:bg-[#262931] text-[#6B7280] dark:text-[#A1A5AE] text-[11px] font-mono-num font-medium inline-flex items-center justify-center">
                        {partitioned.archived.length}
                      </span>
                    )}
                    {activeTab === 'archived' && (
                      <span className="absolute left-0 right-0 -bottom-px h-[2px] rounded-full bg-[var(--accent)]" />
                    )}
                  </button>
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
              <div className="max-h-[410px] overflow-y-auto divide-y divide-[#ECEDF1] dark:divide-[#2B2E36]">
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

                  return (
                    <div
                      key={notif.id}
                      className="px-5 py-3.5 hover:bg-[#F7F8FA] dark:hover:bg-[#20232B] transition-colors group"
                    >
                      <div className="flex items-start gap-3">
                        {/* Avatar / Category Icon */}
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
                            <div className="w-9 h-9 rounded-full bg-[#F2F4F7] dark:bg-[#252831] text-[#4B5563] dark:text-[#D1D5DB] flex items-center justify-center">
                              {renderCategoryIcon(notif.category)}
                            </div>
                          )}
                          {!notif.read && !notif.archived && (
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
                            onClick={() => handleOpenNotification(notif)}
                            className="text-left block w-full"
                          >
                            <p className="text-[13px] leading-[1.38] text-[#17191C] dark:text-[#F5F5F5]">
                              <span className="font-semibold">{notif.title}</span>
                              {notif.body && (
                                <span className="text-[#5C6370] dark:text-[#A5AAB4] font-normal">
                                  {' '}
                                  — {notif.body}
                                </span>
                              )}
                            </p>
                          </button>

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
                          {!notif.read && !notif.archived ? (
                            <span
                              aria-label="Unread"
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
                              onClick={() => void deleteNotification(notif.id)}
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
              <div className="px-5 py-2.5 border-t border-[#ECEDF1] dark:border-[#2C2F37] bg-[#FAFBFD] dark:bg-[#15171C] flex items-center justify-between gap-2">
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
    </div>
  );
}
