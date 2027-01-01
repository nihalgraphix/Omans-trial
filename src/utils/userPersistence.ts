import type {
  AppNotification,
  AuditLog,
  CartItem,
  ChatMessage,
  Conversation,
  DeliveryRoute,
  Expense,
  OfflineSale,
  Order,
  PaymentRecord,
  ShopLedgerEntry,
  StockMovement,
  UserProfile,
} from '../types';

export const USER_PERSISTENCE_PREFIX = 'omans_user_data_v1_';
export const CUSTOM_STICKERS_STORAGE_KEY = 'omans_chat_custom_stickers_v1';
export const MAX_USER_SNAPSHOT_CHARS = 1_200_000;
const MAX_MESSAGE_INLINE_ATTACHMENT_CHARS = 45_000;

export interface UserWorkspaceSnapshot {
  version: 1;
  uid: string;
  updatedAt: number;
  profile: UserProfile;
  cart: CartItem[];
  orders: Order[];
  payments: PaymentRecord[];
  shopLedgers: ShopLedgerEntry[];
  conversations: Conversation[];
  messagesByConversation: Record<string, ChatMessage[]>;
  notifications: AppNotification[];
  users?: UserProfile[];
  stockMovements?: StockMovement[];
  offlineSales?: OfflineSale[];
  expenses?: Expense[];
  deliveryRoutes?: DeliveryRoute[];
  auditLogs?: AuditLog[];
  lastActiveTab?: string;
}

export function getUserSnapshotStorageKey(uid: string): string {
  return `${USER_PERSISTENCE_PREFIX}${uid}`;
}

export function getCustomStickersStorageKey(uid?: string | null): string {
  return uid ? `${CUSTOM_STICKERS_STORAGE_KEY}_${uid}` : CUSTOM_STICKERS_STORAGE_KEY;
}

function sanitizeAvatarForSnapshot(avatar?: string): string | undefined {
  if (!avatar || typeof avatar !== 'string') return avatar;
  if (avatar.startsWith('data:') && avatar.length > 120_000) {
    return '';
  }
  return avatar;
}

function trimMessagesForBudget(
  messagesByConv: Record<string, ChatMessage[]>,
  stripLargeAttachments: boolean
): Record<string, ChatMessage[]> {
  const out: Record<string, ChatMessage[]> = {};
  for (const [convId, list] of Object.entries(messagesByConv)) {
    if (!Array.isArray(list)) continue;
    out[convId] = list.slice(-100).map((m) => {
      if (
        stripLargeAttachments &&
        typeof m.attachmentUrl === 'string' &&
        m.attachmentUrl.startsWith('data:') &&
        m.attachmentUrl.length > MAX_MESSAGE_INLINE_ATTACHMENT_CHARS
      ) {
        return { ...m, attachmentUrl: '' };
      }
      return m;
    });
  }
  return out;
}

export function serializeUserDataSnapshot(
  input: Omit<UserWorkspaceSnapshot, 'version' | 'updatedAt'> & { updatedAt?: number }
): string {
  const isAdmin = input.profile.role === 'super_admin';
  const payload: UserWorkspaceSnapshot = {
    version: 1,
    uid: input.uid,
    updatedAt: input.updatedAt ?? Date.now(),
    profile: {
      ...input.profile,
      avatarUrl: sanitizeAvatarForSnapshot(input.profile.avatarUrl),
    },
    cart: input.cart.filter((c) => c && typeof c.productId === 'string' && c.quantity > 0),
    orders: input.orders.slice(0, 200),
    payments: input.payments.slice(0, 200),
    shopLedgers: input.shopLedgers.slice(0, 250),
    conversations: input.conversations.slice(0, 100),
    messagesByConversation: trimMessagesForBudget(input.messagesByConversation, false),
    notifications: input.notifications.slice(0, 100),
    ...(typeof input.lastActiveTab === 'string' && input.lastActiveTab.trim()
      ? { lastActiveTab: input.lastActiveTab.trim() }
      : {}),
    ...(isAdmin
      ? {
          users: (input.users ?? []).slice(0, 150).map((u) => ({
            ...u,
            avatarUrl: sanitizeAvatarForSnapshot(u.avatarUrl),
          })),
          stockMovements: (input.stockMovements ?? []).slice(0, 150),
          offlineSales: (input.offlineSales ?? []).slice(0, 150),
          expenses: (input.expenses ?? []).slice(0, 150),
          deliveryRoutes: (input.deliveryRoutes ?? []).slice(0, 80),
          auditLogs: (input.auditLogs ?? []).slice(0, 100),
        }
      : {}),
  };

  let raw = JSON.stringify(payload);
  if (raw.length <= MAX_USER_SNAPSHOT_CHARS) {
    return raw;
  }

  // Budget fallback 1: strip large inline media attachments in cached messages & avatars
  const compact: UserWorkspaceSnapshot = {
    ...payload,
    profile: {
      ...payload.profile,
      avatarUrl: payload.profile.avatarUrl?.startsWith('data:') ? '' : payload.profile.avatarUrl,
    },
    messagesByConversation: trimMessagesForBudget(input.messagesByConversation, true),
    users: payload.users?.map((u) => ({
      ...u,
      avatarUrl: u.avatarUrl?.startsWith('data:') ? '' : u.avatarUrl,
    })),
  };

  raw = JSON.stringify(compact);
  if (raw.length <= MAX_USER_SNAPSHOT_CHARS) {
    return raw;
  }

  // Budget fallback 2: trim secondary logs/messages while always keeping profile, cart, savedLists, and recent orders
  return JSON.stringify({
    ...compact,
    orders: compact.orders.slice(0, 80),
    payments: compact.payments.slice(0, 80),
    shopLedgers: compact.shopLedgers.slice(0, 100),
    messagesByConversation: {},
    auditLogs: undefined,
  });
}

export function parseUserDataSnapshot(
  raw: string | null | undefined,
  expectedUid?: string
): UserWorkspaceSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<UserWorkspaceSnapshot> | null;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return null;
    if (typeof parsed.uid !== 'string' || !parsed.uid.trim()) return null;
    if (expectedUid && parsed.uid !== expectedUid) return null;
    if (!parsed.profile || typeof parsed.profile !== 'object' || parsed.profile.uid !== parsed.uid) {
      return null;
    }

    return {
      version: 1,
      uid: parsed.uid,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
      profile: parsed.profile as UserProfile,
      cart: Array.isArray(parsed.cart)
        ? parsed.cart.filter(
            (i): i is CartItem =>
              Boolean(i && typeof i.productId === 'string' && typeof i.quantity === 'number' && i.quantity > 0)
          )
        : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      shopLedgers: Array.isArray(parsed.shopLedgers) ? parsed.shopLedgers : [],
      conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
      messagesByConversation:
        parsed.messagesByConversation && typeof parsed.messagesByConversation === 'object'
          ? parsed.messagesByConversation
          : {},
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      users: Array.isArray(parsed.users) ? parsed.users : undefined,
      stockMovements: Array.isArray(parsed.stockMovements) ? parsed.stockMovements : undefined,
      offlineSales: Array.isArray(parsed.offlineSales) ? parsed.offlineSales : undefined,
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : undefined,
      deliveryRoutes: Array.isArray(parsed.deliveryRoutes) ? parsed.deliveryRoutes : undefined,
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : undefined,
      lastActiveTab: typeof parsed.lastActiveTab === 'string' ? parsed.lastActiveTab : undefined,
    };
  } catch {
    return null;
  }
}

export function readUserDataSnapshot(uid?: string | null): UserWorkspaceSnapshot | null {
  if (!uid || typeof window === 'undefined') return null;
  try {
    return parseUserDataSnapshot(window.localStorage.getItem(getUserSnapshotStorageKey(uid)), uid);
  } catch {
    return null;
  }
}

export function preserveSnapshotArraysIfUnconfirmed(
  existing: UserWorkspaceSnapshot | null,
  incoming: Omit<UserWorkspaceSnapshot, 'version' | 'updatedAt'> & { updatedAt?: number },
  serverConfirmed?: Record<string, boolean>
): Omit<UserWorkspaceSnapshot, 'version' | 'updatedAt'> & { updatedAt?: number } {
  if (!existing || !serverConfirmed) return incoming;
  const pickArray = <T>(key: string, nextVal: T[] | undefined, prevVal: T[] | undefined): T[] => {
    if (nextVal && nextVal.length > 0) return nextVal;
    if (!serverConfirmed[key] && prevVal && prevVal.length > 0) return prevVal;
    return nextVal ?? [];
  };
  const pickOptionalArray = <T>(
    key: string,
    nextVal: T[] | undefined,
    prevVal: T[] | undefined
  ): T[] | undefined => {
    if (nextVal === undefined) return prevVal;
    if (nextVal.length > 0) return nextVal;
    if (!serverConfirmed[key] && prevVal && prevVal.length > 0) return prevVal;
    return nextVal;
  };
  const hasIncomingMessages = Object.values(incoming.messagesByConversation).some(
    (list) => Array.isArray(list) && list.length > 0
  );
  const mergedMessages: Record<string, ChatMessage[]> = hasIncomingMessages
    ? { ...existing.messagesByConversation, ...incoming.messagesByConversation }
    : Object.keys(existing.messagesByConversation).length > 0
    ? (() => {
        const nextMap: Record<string, ChatMessage[]> = { ...existing.messagesByConversation };
        for (const [convId, list] of Object.entries(incoming.messagesByConversation)) {
          if (list.length > 0 || serverConfirmed[`messages_${convId}`]) {
            nextMap[convId] = list;
          }
        }
        return nextMap;
      })()
    : incoming.messagesByConversation;

  return {
    ...incoming,
    cart: pickArray('cart', incoming.cart, existing.cart),
    orders:
      incoming.orders.length > 0
        ? incoming.orders
        : !serverConfirmed.orders && !serverConfirmed.adminOrders && !serverConfirmed.groupOrders && existing.orders.length > 0
        ? existing.orders
        : incoming.orders,
    payments: pickArray('payments', incoming.payments, existing.payments),
    shopLedgers: pickArray('ledgers', incoming.shopLedgers, existing.shopLedgers),
    conversations: pickArray('conversations', incoming.conversations, existing.conversations),
    messagesByConversation: mergedMessages,
    notifications: pickArray('notifications', incoming.notifications, existing.notifications),
    users: pickOptionalArray('users', incoming.users, existing.users),
    stockMovements: pickOptionalArray('stockMovements', incoming.stockMovements, existing.stockMovements),
    offlineSales: pickOptionalArray('offlineSales', incoming.offlineSales, existing.offlineSales),
    expenses: pickOptionalArray('expenses', incoming.expenses, existing.expenses),
    deliveryRoutes: pickOptionalArray('deliveryRoutes', incoming.deliveryRoutes, existing.deliveryRoutes),
    auditLogs: pickOptionalArray('auditLogs', incoming.auditLogs, existing.auditLogs),
  };
}

const snapshotParseCache = new Map<string, { raw: string; parsed: UserWorkspaceSnapshot }>();

export function writeUserDataSnapshot(
  input: Omit<UserWorkspaceSnapshot, 'version' | 'updatedAt'> & { updatedAt?: number },
  options?: { serverConfirmed?: Record<string, boolean> }
): void {
  if (!input.uid || typeof window === 'undefined') return;
  try {
    const key = getUserSnapshotStorageKey(input.uid);
    const currentRaw = window.localStorage.getItem(key);
    let existing: UserWorkspaceSnapshot | null = null;
    if (currentRaw) {
      const hit = snapshotParseCache.get(key);
      if (hit && hit.raw === currentRaw) {
        existing = hit.parsed;
      } else {
        existing = parseUserDataSnapshot(currentRaw, input.uid);
        if (existing) {
          snapshotParseCache.set(key, { raw: currentRaw, parsed: existing });
        }
      }
    }
    const mergedInput = preserveSnapshotArraysIfUnconfirmed(
      existing,
      input,
      options?.serverConfirmed
    );
    const mergedTab = mergedInput.lastActiveTab ?? existing?.lastActiveTab;
    const finalPayload: Omit<UserWorkspaceSnapshot, 'version' | 'updatedAt'> & {
      updatedAt: number;
    } = {
      ...mergedInput,
      lastActiveTab: mergedTab,
      updatedAt: mergedInput.updatedAt ?? Date.now(),
    };
    const serialized = serializeUserDataSnapshot(finalPayload);
    window.localStorage.setItem(key, serialized);
    snapshotParseCache.set(key, {
      raw: serialized,
      parsed: { version: 1, ...finalPayload },
    });
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function updateUserSnapshotTab(uid: string | null | undefined, tab: string): void {
  if (!uid || !tab.trim() || typeof window === 'undefined') return;
  try {
    const existing = readUserDataSnapshot(uid);
    if (!existing) return;
    if (existing.lastActiveTab === tab) return;
    window.localStorage.setItem(
      getUserSnapshotStorageKey(uid),
      serializeUserDataSnapshot({
        ...existing,
        lastActiveTab: tab,
        updatedAt: Date.now(),
      })
    );
  } catch {
    // Ignore storage restrictions
  }
}

/**
 * Merges a user's persisted cloud/account cart with any temporary items added right before sign-in,
 * preserving saved quantities without wiping pre-existing items.
 */
export function mergeCartItems(savedCart: CartItem[], guestCart: CartItem[]): CartItem[] {
  if (guestCart.length === 0) return savedCart;
  if (savedCart.length === 0) return guestCart;
  const map = new Map<string, number>();
  for (const item of savedCart) {
    if (item.productId && item.quantity > 0) {
      map.set(item.productId, item.quantity);
    }
  }
  for (const item of guestCart) {
    if (!item.productId || item.quantity <= 0) continue;
    const prev = map.get(item.productId) ?? 0;
    map.set(item.productId, Math.max(prev, item.quantity));
  }
  return Array.from(map.entries()).map(([productId, quantity]) => ({ productId, quantity }));
}

/**
 * Prevents an initial empty Firestore local-cache emission (`fromCache: true`) from wiping
 * a signed-in user's hydrated snapshot data before live server confirmation arrives.
 */
export function shouldPreserveHydratedRecordsOnCacheEmpty(params: {
  snapEmpty: boolean;
  fromCache: boolean;
  hasServerConfirmed: boolean;
  currentCount: number;
}): boolean {
  return (
    params.snapEmpty &&
    params.fromCache &&
    !params.hasServerConfirmed &&
    params.currentCount > 0
  );
}

/**
 * Prevents one empty admin order listener from wiping hydrated orders before
 * BOTH `/adminOrders` and collectionGroup `orders` have returned server data.
 */
export function shouldFlushAdminOrdersMerge(params: {
  mergedCount: number;
  currentCount: number;
  adminOrdersConfirmed: boolean;
  groupOrdersConfirmed: boolean;
}): boolean {
  if (params.mergedCount > 0) return true;
  if (params.currentCount === 0) return true;
  return params.adminOrdersConfirmed && params.groupOrdersConfirmed;
}
