import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellRing,
  CreditCard,
  Inbox,
  MessageSquare,
  Package,
  Send,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import type { NotificationSettings } from '../../types';
import {
  getBrowserNotificationPermission,
  requestPwaNotificationPermission,
  resolveNotificationSettings,
  showPwaOsNotification,
  type BrowserNotificationPermissionState,
} from '../../utils/pwaNotifications';

function AccentSwitch({
  checked,
  disabled,
  label,
  onClick,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`relative inline-flex h-[30px] w-[52px] shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 disabled:opacity-40 disabled:cursor-not-allowed ${
        checked ? 'bg-[var(--accent)]' : 'bg-[#E2E5EB] dark:bg-[#353944]'
      }`}
    >
      <span
        className={`inline-block h-[24px] w-[24px] transform rounded-full bg-white shadow-[0_2px_6px_rgba(15,23,42,0.18)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          checked ? 'translate-x-[25px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}

function SettingLine({
  icon,
  title,
  description,
  trailing,
  showDivider = false,
}: {
  icon: React.ReactNode;
  title: string;
  description?: string;
  trailing: React.ReactNode;
  showDivider?: boolean;
}) {
  return (
    <div className="relative flex items-center justify-between gap-3 px-4 py-3.5">
      {showDivider && (
        <span
          aria-hidden="true"
          className="absolute top-0 left-[64px] right-4 h-px bg-[#F0F1F4] dark:bg-white/[0.06]"
        />
      )}
      <div className="flex items-center gap-3.5 min-w-0">
        <span className="w-9 h-9 rounded-[12px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
          {icon}
        </span>
        <div className="min-w-0">
          <div className="text-[14px] font-medium tracking-[-0.01em] text-[#0B0B0D] dark:text-[#F5F6F8] truncate">
            {title}
          </div>
          {description && (
            <div className="text-[11.5px] text-[#7A818D] dark:text-[#9CA3AF] truncate">
              {description}
            </div>
          )}
        </div>
      </div>
      <div className="shrink-0">{trailing}</div>
    </div>
  );
}

function PermissionLabel(state: BrowserNotificationPermissionState): string {
  switch (state) {
    case 'granted':
      return 'Allowed on this device';
    case 'denied':
      return 'Blocked in browser settings';
    case 'unsupported':
      return 'Not supported by this browser';
    default:
      return 'Tap enable for device alerts';
  }
}

export function NotificationSettingsPanel({
  onOpenInbox,
}: {
  onOpenInbox?: () => void;
}) {
  const { settings, updateSiteSettings, notifyToast, isSuperAdmin } = useApp();
  const prefs = resolveNotificationSettings(settings.notificationSettings);
  const [permission, setPermission] = useState<BrowserNotificationPermissionState>(() =>
    getBrowserNotificationPermission()
  );
  const [requesting, setRequesting] = useState(false);
  const [savingKey, setSavingKey] = useState<keyof NotificationSettings | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    setPermission(getBrowserNotificationPermission());
  }, []);

  const togglePref = async (key: keyof NotificationSettings) => {
    setSavingKey(key);
    try {
      const next: NotificationSettings = {
        ...prefs,
        [key]: !prefs[key],
      };
      await updateSiteSettings({ notificationSettings: next });
    } finally {
      setSavingKey(null);
    }
  };

  const handleEnableBrowserAlerts = async () => {
    setRequesting(true);
    try {
      const result = await requestPwaNotificationPermission();
      setPermission(result);
      if (result === 'granted') {
        notifyToast('success', 'Device notifications enabled.');
      } else if (result === 'denied') {
        notifyToast('warning', 'Notifications are blocked. Allow them in browser settings.');
      }
    } finally {
      setRequesting(false);
    }
  };

  const handleSendTest = async () => {
    setTesting(true);
    try {
      notifyToast('info', 'This is a live test alert using your current settings.', {
        title: settings.brandName || 'Notification Test',
      });
      if (prefs.osPushEnabled && permission === 'granted') {
        await showPwaOsNotification(
          {
            id: `test-${Date.now()}`,
            recipientUid: 'admin',
            recipientRole: 'super_admin',
            title: `${settings.brandName || "Oman's"} · Test Alert`,
            body: 'Notifications are active and working on this device.',
            category: 'system',
            read: false,
            createdAt: new Date().toISOString(),
          },
          isSuperAdmin
        );
      }
    } finally {
      setTesting(false);
    }
  };

  const categoryRows: Array<{
    key: keyof NotificationSettings;
    title: string;
    description: string;
    icon: React.ReactNode;
  }> = [
    {
      key: 'orders',
      title: 'Orders & Delivery',
      description: 'New orders, approvals, dispatches',
      icon: <ShoppingBag className="w-[18px] h-[18px]" strokeWidth={1.8} />,
    },
    {
      key: 'payments',
      title: 'Payments & Dues',
      description: 'Collections, receipts, settlements',
      icon: <CreditCard className="w-[18px] h-[18px]" strokeWidth={1.8} />,
    },
    {
      key: 'chat',
      title: 'Messages & Chat',
      description: 'Direct replies from registered shops',
      icon: <MessageSquare className="w-[18px] h-[18px]" strokeWidth={1.8} />,
    },
    {
      key: 'inventory',
      title: 'Inventory & Low Stock',
      description: 'Minimum stock alerts and empty SKUs',
      icon: <Package className="w-[18px] h-[18px]" strokeWidth={1.8} />,
    },
    {
      key: 'system',
      title: 'Shop & System Updates',
      description: 'New registrations and system notices',
      icon: <ShieldCheck className="w-[18px] h-[18px]" strokeWidth={1.8} />,
    },
  ];

  const enabledCategoryCount = categoryRows.filter((row) => prefs[row.key]).length;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h2 className="px-1.5 text-[13px] font-bold tracking-[-0.01em] text-[#525866] dark:text-[#9CA3AF]">
          Delivery Channels
        </h2>
        <div className="rounded-[24px] bg-white dark:bg-[#191B20] shadow-[0_2px_14px_rgba(15,23,42,0.04)] dark:shadow-none border border-[#EFF0F3] dark:border-white/[0.06] overflow-hidden">
          <SettingLine
            icon={<Smartphone className="w-[18px] h-[18px]" strokeWidth={1.8} />}
            title="Device Permission"
            description={PermissionLabel(permission)}
            trailing={
              permission === 'granted' ? (
                <span className="text-[12px] font-semibold text-[var(--accent)] pr-1">
                  Allowed
                </span>
              ) : permission === 'denied' || permission === 'unsupported' ? (
                <span className="text-[12px] font-medium text-[#8E96A4] pr-1">
                  {permission === 'denied' ? 'Blocked' : 'Unavailable'}
                </span>
              ) : (
                <button
                  type="button"
                  disabled={requesting}
                  onClick={() => void handleEnableBrowserAlerts()}
                  className="h-8 px-3.5 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-[12px] font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  {requesting ? 'Enabling...' : 'Enable'}
                </button>
              )
            }
          />
          <SettingLine
            showDivider
            icon={<BellRing className="w-[18px] h-[18px]" strokeWidth={1.8} />}
            title="In-App Live Banners"
            description="Floating alerts while browsing"
            trailing={
              <AccentSwitch
                checked={prefs.inAppToasts}
                disabled={savingKey === 'inAppToasts'}
                label="In-app live notification banners"
                onClick={() => void togglePref('inAppToasts')}
              />
            }
          />
          <SettingLine
            showDivider
            icon={<Bell className="w-[18px] h-[18px]" strokeWidth={1.8} />}
            title="Device Push Alerts"
            description="System notification popups"
            trailing={
              <AccentSwitch
                checked={prefs.osPushEnabled}
                disabled={savingKey === 'osPushEnabled'}
                label="Device push notifications"
                onClick={() => void togglePref('osPushEnabled')}
              />
            }
          />
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between px-1.5">
          <h2 className="text-[13px] font-bold tracking-[-0.01em] text-[#525866] dark:text-[#9CA3AF]">
            Alert Categories
          </h2>
          <span className="text-[12px] font-mono-num text-[#7A818D] dark:text-[#9CA3AF]">
            {enabledCategoryCount}/{categoryRows.length} active
          </span>
        </div>
        <div className="rounded-[24px] bg-white dark:bg-[#191B20] shadow-[0_2px_14px_rgba(15,23,42,0.04)] dark:shadow-none border border-[#EFF0F3] dark:border-white/[0.06] overflow-hidden">
          {categoryRows.map((row, idx) => (
            <SettingLine
              key={row.key}
              showDivider={idx > 0}
              icon={row.icon}
              title={row.title}
              description={row.description}
              trailing={
                <AccentSwitch
                  checked={prefs[row.key]}
                  disabled={savingKey === row.key}
                  label={row.title}
                  onClick={() => void togglePref(row.key)}
                />
              }
            />
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5 px-1">
        <button
          type="button"
          disabled={testing}
          onClick={() => void handleSendTest()}
          className="h-10 px-4 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold inline-flex items-center gap-2 hover:opacity-90 disabled:opacity-50"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{testing ? 'Sending...' : 'Send Test Alert'}</span>
        </button>

        {onOpenInbox && (
          <button
            type="button"
            onClick={onOpenInbox}
            className="h-10 px-4 rounded-full bg-white dark:bg-[#191B20] border border-[#E6E8EE] dark:border-white/10 text-xs font-semibold text-[#374151] dark:text-[#E5E7EB] inline-flex items-center gap-2 hover:bg-[#F5F6F8] dark:hover:bg-[#232730]"
          >
            <Inbox className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Open Inbox</span>
          </button>
        )}
      </div>
    </div>
  );
}
