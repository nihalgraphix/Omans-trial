import type { AppNotification, Conversation, NotificationSettings, UserProfile } from '../types';
import { resolveNotificationDestination } from './notifications';

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  inAppToasts: true,
  osPushEnabled: true,
  orders: true,
  payments: true,
  chat: true,
  inventory: true,
  system: true,
};

export function resolveNotificationSettings(
  settings?: Partial<NotificationSettings> | null
): NotificationSettings {
  return {
    inAppToasts: settings?.inAppToasts !== false,
    osPushEnabled: settings?.osPushEnabled !== false,
    orders: settings?.orders !== false,
    payments: settings?.payments !== false,
    chat: settings?.chat !== false,
    inventory: settings?.inventory !== false,
    system: settings?.system !== false,
  };
}

export function isCategoryAllowedByNotificationSettings(
  category: AppNotification['category'],
  prefs?: Partial<NotificationSettings> | null
): boolean {
  const resolved = resolveNotificationSettings(prefs);
  switch (category) {
    case 'order':
    case 'delivery':
      return resolved.orders;
    case 'payment':
      return resolved.payments;
    case 'chat':
      return resolved.chat;
    case 'inventory':
      return resolved.inventory;
    case 'shop':
    case 'system':
    default:
      return resolved.system;
  }
}

export function evaluateNotificationDelivery(
  notif: Pick<AppNotification, 'category'>,
  prefs?: Partial<NotificationSettings> | null
): { showToast: boolean; showOsPush: boolean } {
  const resolved = resolveNotificationSettings(prefs);
  if (!isCategoryAllowedByNotificationSettings(notif.category, resolved)) {
    return { showToast: false, showOsPush: false };
  }
  return {
    showToast: resolved.inAppToasts,
    showOsPush: resolved.osPushEnabled,
  };
}

export interface BadgeInputs {
  unreadNotifications: number;
  unreadMessages: number;
  activeAlerts?: number;
}

export function computeUnreadBadgeCount(inputs: BadgeInputs): number {
  const n = Math.max(0, Math.floor(Number(inputs.unreadNotifications) || 0));
  const m = Math.max(0, Math.floor(Number(inputs.unreadMessages) || 0));
  const a = Math.max(0, Math.floor(Number(inputs.activeAlerts) || 0));
  return n + m + a;
}

/**
 * Formats the browser tab/app window title with a clean unread badge count
 * so users see a live badge even in browsers without navigator.setAppBadge().
 */
export function formatBadgedDocumentTitle(baseTitle: string, totalUnread: number): string {
  const cleanBase = String(baseTitle || "Oman's — Foods & Beverages & Business Management")
    .replace(/^\(\d+\+?\)\s+/, '')
    .trim();
  const safeCount = Math.max(0, Math.floor(Number(totalUnread) || 0));
  if (safeCount <= 0) return cleanBase;
  const label = safeCount > 99 ? '99+' : String(safeCount);
  return `(${label}) ${cleanBase}`;
}

export function collectNewlyArrivedNotifications(
  knownIds: Set<string>,
  notifications: AppNotification[],
  baselineHydrated: boolean,
  options?: { maxAgeMs?: number; nowMs?: number }
): { newUnread: AppNotification[]; nextKnownIds: Set<string> } {
  const nextKnownIds = new Set<string>(notifications.map((n) => n.id));
  if (!baselineHydrated) {
    return { newUnread: [], nextKnownIds };
  }
  const maxAgeMs = options?.maxAgeMs;
  const nowMs = options?.nowMs ?? Date.now();
  const newUnread = notifications.filter((n) => {
    if (n.archived || n.read || knownIds.has(n.id)) return false;
    if (typeof maxAgeMs === 'number' && Number.isFinite(maxAgeMs) && maxAgeMs > 0 && n.createdAt) {
      const createdMs = Date.parse(n.createdAt);
      if (Number.isFinite(createdMs) && nowMs - createdMs > maxAgeMs) {
        return false;
      }
    }
    return true;
  });
  return { newUnread, nextKnownIds };
}

export interface IncomingMessageAlert {
  shopId: string;
  shopName: string;
  unreadCount: number;
  preview: string;
}

/**
 * Detects conversations whose unread message counter increased since the last snapshot.
 * Skips the initial hydrated baseline so existing unread threads never spam on reload.
 */
export function collectNewlyArrivedMessageAlerts(
  prevCounts: Record<string, number>,
  conversations: Array<
    Pick<Conversation, 'shopId' | 'shopName' | 'unreadByAdmin' | 'unreadByShop' | 'lastMessage' | 'mutedByAdmin'>
  >,
  isSuperAdmin: boolean,
  baselineReady: boolean
): { alerts: IncomingMessageAlert[]; nextCounts: Record<string, number> } {
  const nextCounts: Record<string, number> = {};
  const alerts: IncomingMessageAlert[] = [];

  for (const conv of conversations) {
    const count = Math.max(
      0,
      Math.floor(Number(isSuperAdmin ? conv.unreadByAdmin : conv.unreadByShop) || 0)
    );
    nextCounts[conv.shopId] = count;
    if (!baselineReady) continue;
    if (isSuperAdmin && conv.mutedByAdmin) continue;
    const previous = prevCounts[conv.shopId] ?? 0;
    if (count > previous) {
      alerts.push({
        shopId: conv.shopId,
        shopName: conv.shopName || 'Message',
        unreadCount: count,
        preview: conv.lastMessage || 'New message received',
      });
    }
  }

  return { alerts, nextCounts };
}

export function shouldTriggerOsAlertForToast(params: {
  type: 'info' | 'success' | 'warning' | 'error';
  hasNotificationId?: boolean;
  explicitOsAlert?: boolean;
  isDocumentHidden?: boolean;
}): boolean {
  if (params.hasNotificationId) return false;
  if (params.explicitOsAlert === false) return false;
  if (params.explicitOsAlert === true) return true;
  return (params.type === 'warning' || params.type === 'error') && Boolean(params.isDocumentHidden);
}

export function shouldSurfaceNotificationToUser(
  notif: AppNotification,
  user: Pick<UserProfile, 'role' | 'notifyOrders' | 'notifyPayments' | 'notifyChat'> | null
): boolean {
  if (!user) return false;
  if (user.role === 'super_admin') return true;
  if (notif.category === 'order' || notif.category === 'delivery') {
    return user.notifyOrders !== false;
  }
  if (notif.category === 'payment') {
    return user.notifyPayments !== false;
  }
  if (notif.category === 'chat') {
    return user.notifyChat !== false;
  }
  return true;
}

export async function syncNavigatorAppBadge(
  totalUnread: number,
  baseDocumentTitle?: string
): Promise<boolean> {
  const safeCount = Math.max(0, Math.floor(Number(totalUnread) || 0));

  if (typeof document !== 'undefined') {
    const base = baseDocumentTitle || document.title;
    document.title = formatBadgedDocumentTitle(base, safeCount);
  }

  if (typeof navigator === 'undefined') return false;

  // Mirror badge count to the active service worker for installed PWAs
  try {
    const controller = navigator.serviceWorker?.controller;
    if (controller) {
      controller.postMessage({ type: 'SYNC_APP_BADGE', count: safeCount });
    }
  } catch {
    // Ignore SW messaging failures
  }

  const nav = navigator as Navigator & {
    setAppBadge?: (count?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (safeCount > 0 && typeof nav.setAppBadge === 'function') {
      await nav.setAppBadge(safeCount);
      return true;
    }
    if (safeCount <= 0 && typeof nav.clearAppBadge === 'function') {
      await nav.clearAppBadge();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function closeDeliveredOsNotifications(notificationId?: string): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    if (!registration || typeof registration.getNotifications !== 'function') return;
    const shown = await registration.getNotifications();
    for (const item of shown) {
      const id = (item.data as { notificationId?: string } | null)?.notificationId;
      if (!notificationId || id === notificationId) {
        item.close();
      }
    }
  } catch {
    // Ignore unsupported Notification API contexts
  }
}

export type BrowserNotificationPermissionState = NotificationPermission | 'unsupported';

export function getBrowserNotificationPermission(): BrowserNotificationPermissionState {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestPwaNotificationPermission(): Promise<BrowserNotificationPermissionState> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    if (Notification.permission === 'granted') return 'granted';
    if (Notification.permission === 'denied') return 'denied';
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export interface PwaAlertPayload {
  id: string;
  title: string;
  body: string;
  tag?: string;
  tab?: string;
  chatShopId?: string;
  notificationId?: string;
  urgent?: boolean;
}

export async function showPwaOsAlert(alert: PwaAlertPayload): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'granted') return false;

  const title = alert.title || "Oman's Foods & Beverages";
  const body = alert.body || 'New update received';
  const targetUrl = alert.chatShopId
    ? `/?tab=${encodeURIComponent(alert.tab || 'messages')}&chatShopId=${encodeURIComponent(alert.chatShopId)}`
    : alert.tab
    ? `/?tab=${encodeURIComponent(alert.tab)}`
    : '/';

  const options: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: alert.tag || `omans-alert-${alert.id}`,
    renotify: Boolean(alert.urgent),
    requireInteraction: Boolean(alert.urgent),
    vibrate: alert.urgent ? [180, 90, 180] : undefined,
    data: {
      url: targetUrl,
      tab: alert.tab || '',
      chatShopId: alert.chatShopId || '',
      notificationId: alert.notificationId || '',
    },
  };

  if ('serviceWorker' in navigator) {
    try {
      const reg =
        (await navigator.serviceWorker.getRegistration()) ||
        (await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<undefined>((resolve) => window.setTimeout(() => resolve(undefined), 1200)),
        ]));
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    } catch {
      // Fall through to window Notification constructor
    }
  }

  try {
    new Notification(title, {
      body: options.body,
      icon: options.icon,
      badge: options.badge,
      tag: options.tag,
    });
    return true;
  } catch {
    return false;
  }
}

export async function showPwaOsNotification(
  notif: AppNotification,
  isSuperAdmin: boolean,
  options?: { urgent?: boolean }
): Promise<boolean> {
  const destination = resolveNotificationDestination(notif, isSuperAdmin);
  const urgent =
    options?.urgent ??
    (notif.category === 'order' || notif.category === 'inventory' || notif.category === 'payment');
  return showPwaOsAlert({
    id: notif.id,
    title: notif.title || "Oman's Foods & Beverages",
    body: notif.body || 'New update received',
    tag: `omans-${notif.category}-${notif.id}`,
    tab: destination.tab,
    chatShopId: destination.chatShopId,
    notificationId: notif.id,
    urgent,
  });
}
