import { AppNotification } from '../types';

export type NotificationTab = 'inbox' | 'general' | 'archived';

export interface PartitionedNotifications {
  inbox: AppNotification[];
  general: AppNotification[];
  archived: AppNotification[];
  unreadCount: number;
  inboxUnreadCount: number;
}

const CATEGORY_LABELS: Record<AppNotification['category'], string> = {
  order: 'Orders',
  chat: 'Messages',
  payment: 'Payments',
  shop: 'Shop Account',
  inventory: 'Inventory',
  delivery: 'Delivery',
  system: 'System',
};

export function getNotificationCategoryLabel(
  category: AppNotification['category'],
): string {
  return CATEGORY_LABELS[category] ?? 'Updates';
}

export function formatRelativeTime(isoDate: string, nowMs = Date.now()): string {
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return 'Just now';

  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 45) return 'Just now';

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return diffMin === 1 ? '1 min ago' : `${diffMin} mins ago`;
  }

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return diffHours === 1 ? '1 hour ago' : `${diffHours} hours ago`;
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays <= 7) {
    return diffDays === 1 ? '1 day ago' : `${diffDays} days ago`;
  }

  return new Date(parsed).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

export function partitionNotifications(
  notifications: AppNotification[],
): PartitionedNotifications {
  const archived: AppNotification[] = [];
  const general: AppNotification[] = [];
  const inbox: AppNotification[] = [];

  for (const notif of notifications) {
    if (notif.archived) {
      archived.push(notif);
      continue;
    }
    general.push(notif);
    if (
      !notif.read ||
      notif.category === 'order' ||
      notif.category === 'chat' ||
      notif.category === 'shop'
    ) {
      inbox.push(notif);
    }
  }

  const unreadCount = general.filter((n) => !n.read).length;
  const inboxUnreadCount = inbox.filter((n) => !n.read).length;

  return {
    inbox,
    general,
    archived,
    unreadCount,
    inboxUnreadCount,
  };
}

export function extractOrderReference(notif: AppNotification): string | null {
  const combined = `${notif.title} ${notif.body}`;
  const match = combined.match(/\b(OM-[A-Z0-9-]{3,16}|#[A-Z0-9-]{4,14})\b/i);
  if (!match) return null;
  return match[1].startsWith('#') ? match[1] : `#${match[1]}`;
}

export interface NotificationDestination {
  tab: string;
  chatShopId?: string;
  sectionLabel: string;
}

/**
 * Maps any notification category to the exact valid navigation tab for Executive Admin or Shop users.
 */
export function resolveNotificationDestination(
  notif: Pick<AppNotification, 'category' | 'referenceId' | 'title' | 'body'>,
  isSuperAdmin: boolean
): NotificationDestination {
  switch (notif.category) {
    case 'chat':
      return {
        tab: 'messages',
        chatShopId: isSuperAdmin && notif.referenceId ? notif.referenceId : undefined,
        sectionLabel: 'Messages',
      };
    case 'order':
      return {
        tab: isSuperAdmin ? 'orders' : 'shop-orders',
        sectionLabel: 'Orders',
      };
    case 'payment':
      return {
        tab: isSuperAdmin ? 'payments' : 'shop-dues',
        sectionLabel: isSuperAdmin ? 'Payments & Collections' : 'Pending Dues',
      };
    case 'shop':
      return {
        tab: isSuperAdmin ? 'shops' : 'shop-profile',
        sectionLabel: isSuperAdmin ? 'Registered Shops' : 'Shop Profile',
      };
    case 'inventory':
      return {
        tab: isSuperAdmin ? 'inventory' : 'shop-products',
        sectionLabel: isSuperAdmin ? 'Inventory' : 'Catalog',
      };
    case 'delivery':
      return {
        tab: isSuperAdmin ? 'routes' : 'shop-orders',
        sectionLabel: isSuperAdmin ? 'Delivery Routes' : 'Orders',
      };
    case 'system':
    default:
      return {
        tab: isSuperAdmin ? 'system-settings' : 'shop-dashboard',
        sectionLabel: isSuperAdmin ? 'System Settings' : 'Dashboard',
      };
  }
}

export type NotificationToastType = 'info' | 'success' | 'warning' | 'error';

/**
 * Infers the semantic banner style (info, success, warning, error) for a live notification.
 */
export function resolveNotificationToastType(
  notif: Pick<AppNotification, 'category' | 'title' | 'body'>
): NotificationToastType {
  const raw = `${notif.title || ''} ${notif.body || ''}`.toLowerCase();

  // Scrub negated or resolved phrases so messages like "no overdue balance"
  // or "alert cleared" never trigger false error/warning popups.
  const sanitized = raw
    .replace(/\b(no|not|without|zero|cleared|resolved)\s+(overdue|cancelled|canceled|rejected|failed|failure|declined|errors?|alerts?|warnings?|blocked|denied|out of stock)\b/g, ' ')
    .replace(/\b(alert|warning|error|issue|flag)\s+(cleared|resolved|removed|fixed)\b/g, ' ');

  if (
    /\b(cancel(?:led|ed)?|reject(?:ed)?|fail(?:ed|ure)?|declin(?:ed)?|overdue|deleted|error|denied|blocked|out of stock)\b/.test(
      sanitized
    )
  ) {
    return 'error';
  }

  // Positive / resolved outcomes take precedence over neutral words like "amendment" or "stock"
  if (
    /\b(paid|settled|delivered|approved|confirmed|received|verified|completed|success(?:fully)?|dispatched|restocked|replenished|back in stock)\b/.test(
      sanitized
    )
  ) {
    return 'success';
  }

  // Routine new incoming orders mentioning "pending approval/review" should appear as info, not warning
  const withoutRoutinePending =
    notif.category === 'order' && /\bnew order\b/.test(sanitized)
      ? sanitized.replace(/\bpending(?:\s+(?:approval|review|confirmation))?\b/g, ' ')
      : sanitized;

  if (
    /\b(low stock|minimum stock|alert|pending|amend(?:ment)?|expir(?:e|ed|ing)|warn(?:ing)?|due soon|reminder|insufficient)\b/.test(
      withoutRoutinePending
    )
  ) {
    return 'warning';
  }

  if (notif.category === 'payment') return 'success';
  if (notif.category === 'inventory') {
    return /\b(low|below|critical|shortage|reorder|deplet(?:ed|ing))\b/.test(sanitized)
      ? 'warning'
      : 'info';
  }
  return 'info';
}

