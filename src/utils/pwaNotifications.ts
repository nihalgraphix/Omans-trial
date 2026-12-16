import type { AppNotification, UserProfile } from '../types';
import { resolveNotificationDestination } from './notifications';

export interface BadgeInputs {
  unreadNotifications: number;
  unreadMessages: number;
}

export function computeUnreadBadgeCount(inputs: BadgeInputs): number {
  const n = Math.max(0, Math.floor(Number(inputs.unreadNotifications) || 0));
  const m = Math.max(0, Math.floor(Number(inputs.unreadMessages) || 0));
  return n + m;
}

export function collectNewlyArrivedNotifications(
  knownIds: Set<string>,
  notifications: AppNotification[],
  baselineHydrated: boolean
): { newUnread: AppNotification[]; nextKnownIds: Set<string> } {
  const nextKnownIds = new Set<string>(notifications.map((n) => n.id));
  if (!baselineHydrated) {
    return { newUnread: [], nextKnownIds };
  }
  const newUnread = notifications.filter(
    (n) => !n.archived && !n.read && !knownIds.has(n.id)
  );
  return { newUnread, nextKnownIds };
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

export async function syncNavigatorAppBadge(totalUnread: number): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    setAppBadge?: (count?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (totalUnread > 0 && typeof nav.setAppBadge === 'function') {
      await nav.setAppBadge(totalUnread);
      return true;
    }
    if (totalUnread <= 0 && typeof nav.clearAppBadge === 'function') {
      await nav.clearAppBadge();
      return true;
    }
    return false;
  } catch {
    return false;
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

export async function showPwaOsNotification(
  notif: AppNotification,
  isSuperAdmin: boolean
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'granted') return false;

  const destination = resolveNotificationDestination(notif, isSuperAdmin);
  const title = notif.title || "Oman's Foods & Beverages";
  const body = notif.body || 'New update received';
  const targetUrl = destination.chatShopId
    ? `/?tab=${encodeURIComponent(destination.tab)}&chatShopId=${encodeURIComponent(destination.chatShopId)}`
    : `/?tab=${encodeURIComponent(destination.tab)}`;

  const payload = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: `omans-${notif.category}-${notif.id}`,
    renotify: false,
    data: {
      url: targetUrl,
      tab: destination.tab,
      chatShopId: destination.chatShopId || '',
      notificationId: notif.id,
    },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, payload);
        return true;
      }
    }
    new Notification(title, {
      body: payload.body,
      icon: payload.icon,
      tag: payload.tag,
    });
    return true;
  } catch {
    return false;
  }
}
