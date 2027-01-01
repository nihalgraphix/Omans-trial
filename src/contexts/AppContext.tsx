import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  createUserWithEmailAndPassword,
  getAdditionalUserInfo,
  GoogleAuthProvider,
  linkWithPopup,
  onAuthStateChanged,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../firebase/config';
import { validateProductImageUrl } from '../utils/productImage';
import { filterCustomHeroSlides } from '../utils/heroSlides';
import { togglePollVoteMap, toggleReactionMap } from '../utils/chatUtils';
import {
  computeBroadcastShopChunkSize,
  computeOutgoingChatPayloads,
  type ChatAttachmentInput,
} from '../utils/chatActions';
import {
  applyOfflineDueCollection,
  setOfflineSaleCashReceived,
  validateAndBuildOfflineSaleItems,
} from '../utils/offlineSales';
import {
  cacheRemoteAvatarDataUrl,
  extractGooglePhotoUrl,
  isGoogleHostedPhotoUrl,
  readCachedGooglePhotoUrl,
  resolveEffectiveAvatarUrl,
  resolveProfileAvatarSaveState,
  writeCachedGooglePhotoUrl,
} from '../utils/profileUtils';
import {
  DEFAULT_DEPOT_ADDRESS,
  DEFAULT_MAP_COORDS,
  resolveDepotDefaults,
} from '../utils/mapLocation';
import {
  appendCashHistoryEntry,
  buildSingleOrderPaymentState,
} from '../utils/paymentFolders';
import type {
  AppNotification,
  AuditLog,
  CartItem,
  Category,
  ChatAttachmentType,
  ChatMessage,
  Conversation,
  DeliveryRoute,
  Expense,
  OfflineSale,
  Order,
  OrderStatus,
  PaymentMethod,
  PaymentRecord,
  Product,
  ShopLedgerEntry,
  SiteSettings,
  StockMovement,
  UserProfile,
  UserRole,
} from '../types';
import { ROLE_CONFIGS, SUPER_ADMIN_EMAIL } from '../types';
import { DEFAULT_SITE_SETTINGS } from '../data/defaults';
import {
  ACCENT_CACHE_KEY,
  applyAccentTokensToDocument,
  normalizeHexColor,
} from '../utils/themeColor';
import {
  playCartAddSound,
  playCheckoutSuccessSound,
  primeAudioContext,
} from '../utils/soundFeedback';
import {
  collectNewlyArrivedMessageAlerts,
  collectNewlyArrivedNotifications,
  computeUnreadBadgeCount,
  evaluateNotificationDelivery,
  shouldSurfaceNotificationToUser,
  shouldTriggerOsAlertForToast,
  showPwaOsAlert,
  showPwaOsNotification,
  syncNavigatorAppBadge,
} from '../utils/pwaNotifications';
import { buildExecutiveLowStockDigest } from '../utils/lowStockAlerts';
import {
  resolveNotificationDestination,
  resolveNotificationToastType,
} from '../utils/notifications';
import {
  normalizeBrandTagline,
  readCachedBrandIdentity,
  resolveBrandLogoUrl,
  writeCachedBrandIdentity,
} from '../utils/brandLogo';
import {
  readCachedSiteSettings,
  readLastSessionUid,
  readPublicCatalogCache,
  writeCachedSiteSettings,
  writeLastSessionRole,
  writeLastSessionUid,
  writePublicCatalogCache,
} from '../utils/publicCatalogCache';
import { normalizeProductPayload } from '../utils/productValidation';
import {
  mergeCartItems,
  readUserDataSnapshot,
  shouldFlushAdminOrdersMerge,
  shouldPreserveHydratedRecordsOnCacheEmpty,
  writeUserDataSnapshot,
} from '../utils/userPersistence';
import {
  buildBackupFilename,
  buildBackupPayload,
  chunkArray,
  DailyAutoBackupState,
  FullBackupPayload,
  getLocalDateKey,
  readAutoBackupState,
  shouldTriggerDailyAutoBackup,
  triggerJsonFileDownload,
  writeAutoBackupState,
} from '../utils/backup';
import {
  collectLocalStorageKeysToClear,
  DEFAULT_SYSTEM_RESET_OPTIONS,
  shouldDeleteUserOnReset,
  type SystemResetOptions,
  type SystemResetResult,
} from '../utils/systemReset';
import { clearAppCachesSafely } from '../utils/cacheManager';
import {
  formatStorageBytes,
  measureJsonBytes,
  partitionAuditLogsForCleanup,
  partitionHeroSlidesForCleanup,
  partitionNotificationsForAutoCleanup,
  partitionNotificationsForCleanup,
  readAutoJunkCleanupState,
  shouldTriggerAutoJunkCleanup,
  writeAutoJunkCleanupState,
  type AutoJunkCleanupState,
  type JunkCategoryId,
} from '../utils/storageAnalytics';
import {
  applyOrderPayment,
  buildPaymentRecordItems,
  getOrderPaymentCollectionState,
  hasDuplicateIdempotencyKey,
  roundMoney,
  setOrderCashReceived,
} from '../utils/accounting';
import {
  applyReturnToStock,
  buildOrderLineItems,
  canShopEditOrCancelOrder,
  canShopRequestAmendment,
  deductReservedStock,
  isStorefrontStockEnforced,
  MAX_UNRESTRICTED_ORDER_QTY,
  releaseReservedStock,
  reserveProductStock,
} from '../utils/inventory';
import {
  recalculateOfflineSaleValues,
  recalculateOrderAfterPaymentsChange,
  recalculateOrderItemsTotals,
} from '../utils/recordEdits';
import { computeOrderStatusTransitionFlags } from '../utils/orderStatusTransition';
import { ToastBar, type ToastItem, type ToastType } from '../components/ToastBar';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

function deepStripUndefinedValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => deepStripUndefinedValue(item));
  }
  if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = deepStripUndefinedValue(v);
      }
    }
    return out;
  }
  return value;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  return deepStripUndefinedValue(obj) as T;
}

function isValidFirestoreDocId(id: unknown): id is string {
  return typeof id === 'string' && id.trim().length > 0 && !id.includes('/');
}

function extractReadableErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    const raw = err.message.trim();
    if (raw.startsWith('{') && raw.endsWith('}')) {
      try {
        const parsed = JSON.parse(raw) as { error?: string };
        if (parsed.error && typeof parsed.error === 'string') {
          return parsed.error;
        }
      } catch {
        // Fall through to raw message
      }
    }
    return raw;
  }
  return fallback;
}

function formatAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email & Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Email/Password). Use Google Sign-In or enable Email/Password in Firebase Console.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email address or password. Please check your credentials and try again.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Sign In instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment before trying again.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Allow popups for this site or open the app directly in a new browser tab, then try again.';
    case 'auth/unauthorized-domain':
      return `This domain (${typeof window !== 'undefined' ? window.location.hostname : 'current host'}) is not listed in Firebase Authentication → Settings → Authorized domains.`;
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in popup was closed before completion.';
    case 'auth/network-request-failed':
      return 'Network error while contacting Firebase Authentication. Check your internet connection and try again.';
    default:
      return err instanceof Error
        ? err.message
        : `Authentication failed${code ? ` (${code})` : ''}. Please try again.`;
  }
}

export interface AppContextValue {
  authReady: boolean;
  catalogReady: boolean;
  isSignedIn: boolean;
  pendingVerificationEmail: string | null;
  currentUser: UserProfile | null;
  isSuperAdmin: boolean;
  theme: 'light' | 'dark';
  toggleTheme: () => void;

  // Data
  settings: SiteSettings;
  users: UserProfile[];
  categories: Category[];
  products: Product[];
  orders: Order[];
  stockMovements: StockMovement[];
  payments: PaymentRecord[];
  shopLedgers: ShopLedgerEntry[];
  offlineSales: OfflineSale[];
  expenses: Expense[];
  deliveryRoutes: DeliveryRoute[];
  conversations: Conversation[];
  messagesByConversation: Record<string, ChatMessage[]>;
  notifications: AppNotification[];
  notificationsHydrated: boolean;
  auditLogs: AuditLog[];

  // Cart (Shop — persisted per-user in /users/{uid}/cart)
  cart: CartItem[];
  addToCart: (productId: string, qty?: number) => void;
  updateCartQty: (productId: string, qty: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  saveShoppingList: (name: string, items: CartItem[]) => Promise<void>;
  updateShoppingList: (listId: string, name: string, items?: CartItem[]) => Promise<void>;
  deleteShoppingList: (listId: string) => Promise<void>;

  // Auth Actions (Google + Email/Password)
  signInWithGoogle: () => Promise<void>;
  syncGoogleProfilePhoto: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (fullName: string, email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshEmailVerification: () => Promise<boolean>;
  logout: () => Promise<void>;
  completeShopProfile: (profileData: Partial<UserProfile>) => Promise<void>;

  // Core Business Actions
  placeOrder: (params: {
    deliveryAddress: string;
    deliveryLat?: number;
    deliveryLng?: number;
    notes?: string;
    itemsOverride?: CartItem[];
  }) => Promise<Order>;
  updatePendingOrder: (
    orderId: string,
    updates: {
      items?: CartItem[];
      notes?: string;
      deliveryAddress?: string;
      deliveryLat?: number;
      deliveryLng?: number;
      cancel?: boolean;
    }
  ) => Promise<void>;
  requestOrderAmendment: (orderId: string, note: string) => Promise<void>;
  adminUpdateOrderStatus: (
    orderId: string,
    nextStatus: OrderStatus,
    note?: string,
    extra?: { driverName?: string; routeId?: string; recipientName?: string }
  ) => Promise<void>;
  adminEditOrder: (
    orderId: string,
    updates: {
      items?: Order['items'];
      deliveryAddress?: string;
      deliveryLat?: number;
      deliveryLng?: number;
      shopPhone?: string;
      notes?: string;
      status?: OrderStatus;
    }
  ) => Promise<void>;
  adminDeleteOrder: (orderId: string) => Promise<void>;
  recordCashPayment: (params: {
    shopId: string;
    orderId?: string;
    amount: number;
    method: PaymentMethod;
    collectedBy?: string;
    notes?: string;
    idempotencyKey?: string;
  }) => Promise<boolean>;
  updateOrderCashReceived: (params: {
    shopId: string;
    orderId: string;
    totalCashReceived: number;
    method: PaymentMethod;
    collectedBy?: string;
    notes?: string;
    idempotencyKey?: string;
  }) => Promise<boolean>;
  updatePaymentRecord: (
    paymentId: string,
    shopId: string,
    updates: {
      amount: number;
      method: PaymentMethod;
      collectedBy?: string;
      notes?: string;
    }
  ) => Promise<void>;
  deletePaymentRecord: (paymentId: string, shopId: string) => Promise<void>;
  addManualLedgerAdjustment: (params: {
    shopId: string;
    entryType: ShopLedgerEntry['entryType'];
    description: string;
    debit: number;
    credit: number;
  }) => Promise<void>;
  updateLedgerEntry: (
    entryId: string,
    shopId: string,
    updates: {
      entryType: ShopLedgerEntry['entryType'];
      description: string;
      debit: number;
      credit: number;
    }
  ) => Promise<void>;
  deleteLedgerEntry: (entryId: string, shopId: string) => Promise<void>;

  // Catalog & Inventory
  saveProduct: (product: Partial<Product> & { name: string; sku?: string; categoryId?: string }) => Promise<boolean>;
  deleteOrArchiveProduct: (productId: string, hardDelete?: boolean) => Promise<void>;
  adjustProductStock: (params: {
    productId: string;
    type: 'purchase' | 'damage' | 'expiry' | 'return' | 'adjustment';
    quantity: number;
    note: string;
  }) => Promise<void>;
  updateProductMinStock: (productId: string, minStockLevel: number) => Promise<void>;
  applyGlobalMinStockToAllProducts: (minStockLevel: number) => Promise<void>;
  updateStockMovement: (
    movementId: string,
    updates: { note?: string; referenceId?: string }
  ) => Promise<void>;
  deleteStockMovement: (movementId: string) => Promise<void>;
  saveCategory: (category: { id?: string; name: string; description?: string; imageUrl?: string; active?: boolean }) => Promise<boolean>;
  deleteCategory: (categoryId: string) => Promise<void>;

  // Offline & Expenses
  createOfflineSale: (params: {
    customerName: string;
    customerPhone?: string;
    items: { productId: string; quantity: number; unitPrice: number }[];
    discount: number;
    cashReceived: number;
    paymentMethod: string;
    notes?: string;
  }) => Promise<boolean>;
  recordOfflineSaleCollection: (params: {
    saleId: string;
    amount: number;
    method?: string;
    collectedBy?: string;
    notes?: string;
  }) => Promise<boolean>;
  updateOfflineSaleCashReceived: (params: {
    saleId: string;
    totalCashReceived: number;
    method?: string;
    collectedBy?: string;
    notes?: string;
  }) => Promise<boolean>;
  updateOfflineSale: (
    saleId: string,
    updates: {
      customerName: string;
      customerPhone?: string;
      discount: number;
      cashReceived: number;
      paymentMethod: string;
      notes?: string;
    }
  ) => Promise<void>;
  reverseOfflineSale: (saleId: string, reason: string) => Promise<void>;
  deleteOfflineSale: (saleId: string) => Promise<void>;
  createExpense: (params: {
    category: string;
    amount: number;
    description: string;
    paymentMethod: string;
    source: 'online' | 'offline' | 'shared';
  }) => Promise<void>;
  updateExpense: (
    expenseId: string,
    updates: {
      category: string;
      amount: number;
      description: string;
      paymentMethod: string;
      source: 'online' | 'offline' | 'shared';
      reversed?: boolean;
    }
  ) => Promise<void>;
  reverseExpense: (expenseId: string, reason: string) => Promise<void>;
  deleteExpense: (expenseId: string) => Promise<void>;

  // Shops & Roles
  adminUpdateShop: (
    uid: string,
    updates: Partial<UserProfile> & { roleChangeNote?: string }
  ) => Promise<void>;
  adminDeleteShop: (uid: string) => Promise<void>;

  // Delivery Routes
  saveDeliveryRoute: (route: DeliveryRoute) => Promise<void>;
  deleteDeliveryRoute: (routeId: string) => Promise<void>;
  updateRouteSettlement: (
    routeId: string,
    settlement: {
      actualDistanceKm: number;
      routeExpenses: number;
      actualCashCollected: number;
      settlementNotes: string;
      status: DeliveryRoute['status'];
    }
  ) => Promise<void>;

  // Chat, Notifications, Settings, Backup
  sendChatMessage: (params: {
    shopId: string;
    shopName: string;
    text: string;
    orderNumber?: string;
    attachmentName?: string;
    attachmentType?: ChatAttachmentType;
    attachmentUrl?: string;
    replyToId?: string;
    replyToSender?: string;
    replyToText?: string;
  }) => Promise<void>;
  editChatMessage: (shopId: string, messageId: string, newText: string) => Promise<void>;
  deleteChatMessage: (shopId: string, messageId: string) => Promise<void>;
  togglePinChatMessage: (shopId: string, messageId: string, pinned: boolean) => Promise<void>;
  toggleReactChatMessage: (shopId: string, messageId: string, emoji: string) => Promise<void>;
  votePollOption: (
    shopId: string,
    messageId: string,
    optionIndex: number,
    allowMultiple: boolean
  ) => Promise<void>;
  broadcastChatMessage: (params: {
    shopIds: string[];
    text: string;
    attachments?: ChatAttachmentInput[];
  }) => Promise<number>;
  markConversationRead: (shopId: string) => Promise<void>;
  updateConversationMeta: (
    shopId: string,
    patch: Partial<
      Pick<
        Conversation,
        | 'status'
        | 'assignedToName'
        | 'bookmarked'
        | 'mutedByAdmin'
        | 'flagged'
        | 'flagReason'
        | 'blocked'
        | 'adminNote'
      >
    >
  ) => Promise<void>;
  markNotificationRead: (notifId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  archiveNotification: (notifId: string, archived: boolean) => Promise<void>;
  deleteNotification: (notifId: string) => Promise<void>;
  updateSiteSettings: (updates: Partial<SiteSettings>) => Promise<void>;
  subscribeToConversation: (shopId: string) => void;
  exportFullBackupJson: () => string;
  autoBackupState: DailyAutoBackupState;
  setAutoBackupEnabled: (enabled: boolean) => void;
  downloadFullBackupJson: (kind?: 'manual' | 'auto') => Promise<{ filename: string; totalRecords: number } | null>;
  restoreFullBackupJson: (
    backup: FullBackupPayload,
    options?: {
      mode?: 'merge' | 'replace';
      onProgress?: (progress: { completed: number; total: number; stage: string }) => void;
    }
  ) => Promise<{ ok: boolean; restoredCount: number; deletedCount: number; error?: string }>;
  resetAndDeleteAllData: (
    options?: Partial<SystemResetOptions> & {
      onProgress?: (progress: { completed: number; total: number; stage: string }) => void;
    }
  ) => Promise<SystemResetResult>;
  autoJunkState: AutoJunkCleanupState;
  setAutoJunkEnabled: (enabled: boolean) => void;
  purgeSystemJunkFiles: (
    categories: JunkCategoryId[],
    options?: { silent?: boolean; autoRecentMode?: boolean }
  ) => Promise<{
    ok: boolean;
    removedItems: number;
    freedBytes: number;
    byCategory: Record<JunkCategoryId, { items: number; bytes: number }>;
    error?: string;
  }>;
  notifyToast: (
    type: ToastType,
    message: string,
    options?: {
      title?: string;
      durationMs?: number;
      notificationId?: string;
      bounce?: boolean;
      osAlert?: boolean;
      onClick?: () => void;
    }
  ) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const initialOfflineSession = useMemo(() => {
    if (typeof navigator === 'undefined' || navigator.onLine !== false) return null;
    const uid = readLastSessionUid();
    if (!uid) return null;
    const snap = readUserDataSnapshot(uid);
    if (!snap || snap.uid !== uid || !snap.profile) return null;
    return snap;
  }, []);
  const initialOfflineIsAdmin = Boolean(
    initialOfflineSession &&
      initialOfflineSession.profile.role === 'super_admin' &&
      initialOfflineSession.profile.email?.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase()
  );

  const [authReady, setAuthReady] = useState<boolean>(() => Boolean(initialOfflineSession));
  const [firebaseUid, setFirebaseUid] = useState<string | null>(
    () => initialOfflineSession?.uid ?? null
  );
  const [firebaseEmail, setFirebaseEmail] = useState<string | null>(
    () => initialOfflineSession?.profile.email ?? null
  );
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);

  // Live Cloud Firestore state (synchronously hydrated from local cache for instant first paint)
  const initialPublicCatalog = useMemo(() => readPublicCatalogCache(), []);
  const [settings, setSettings] = useState<SiteSettings>(() => {
    if (typeof window !== 'undefined') {
      const cachedSite = readCachedSiteSettings() as Partial<SiteSettings> | null;
      const cachedBrand = readCachedBrandIdentity();
      const cachedAccent = window.localStorage.getItem(ACCENT_CACHE_KEY);
      const accent = cachedAccent || cachedSite?.accentColor || cachedBrand?.accentColor;
      if (cachedSite || cachedBrand || accent) {
        return {
          ...DEFAULT_SITE_SETTINGS,
          ...(cachedSite || {}),
          ...(cachedBrand?.brandName ? { brandName: cachedBrand.brandName } : {}),
          ...(cachedBrand?.tagline ? { tagline: normalizeBrandTagline(cachedBrand.tagline) } : {}),
          logoUrl: resolveBrandLogoUrl(cachedSite?.logoUrl || cachedBrand?.logoUrl),
          ...(accent ? { accentColor: normalizeHexColor(accent) } : {}),
        };
      }
    }
    return DEFAULT_SITE_SETTINGS;
  });
  const [users, setUsers] = useState<UserProfile[]>(() =>
    initialOfflineIsAdmin ? initialOfflineSession?.users ?? [] : []
  );
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(
    () => initialOfflineSession?.profile ?? null
  );
  const [categories, setCategories] = useState<Category[]>(
    () => initialPublicCatalog?.categories || []
  );
  const [products, setProducts] = useState<Product[]>(
    () => initialPublicCatalog?.products || []
  );
  const [catalogReady, setCatalogReady] = useState<boolean>(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
    return Boolean(initialPublicCatalog && initialPublicCatalog.products.length > 0);
  });
  const publicCatalogRef = useRef<{ categories: Category[]; products: Product[] }>({
    categories: initialPublicCatalog?.categories || [],
    products: initialPublicCatalog?.products || [],
  });
  const [orders, setOrders] = useState<Order[]>(() => initialOfflineSession?.orders ?? []);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>(() =>
    initialOfflineIsAdmin ? initialOfflineSession?.stockMovements ?? [] : []
  );
  const [payments, setPayments] = useState<PaymentRecord[]>(
    () => initialOfflineSession?.payments ?? []
  );
  const [shopLedgers, setShopLedgers] = useState<ShopLedgerEntry[]>(
    () => initialOfflineSession?.shopLedgers ?? []
  );
  const [offlineSales, setOfflineSales] = useState<OfflineSale[]>(() =>
    initialOfflineIsAdmin ? initialOfflineSession?.offlineSales ?? [] : []
  );
  const [expenses, setExpenses] = useState<Expense[]>(() =>
    initialOfflineIsAdmin ? initialOfflineSession?.expenses ?? [] : []
  );
  const [deliveryRoutes, setDeliveryRoutes] = useState<DeliveryRoute[]>(() =>
    initialOfflineIsAdmin ? initialOfflineSession?.deliveryRoutes ?? [] : []
  );
  const [conversations, setConversations] = useState<Conversation[]>(
    () => initialOfflineSession?.conversations ?? []
  );
  const [messagesByConversation, setMessagesByConversation] = useState<
    Record<string, ChatMessage[]>
  >(() => initialOfflineSession?.messagesByConversation ?? {});
  const [notifications, setNotifications] = useState<AppNotification[]>(
    () => initialOfflineSession?.notifications ?? []
  );
  const [notificationsHydrated, setNotificationsHydrated] = useState(false);
  const knownNotifIdsRef = useRef<Set<string>>(new Set());
  const notifBaselineReadyRef = useRef(false);
  const prevConvUnreadRef = useRef<Record<string, number>>({});
  const convBaselineReadyRef = useRef(false);
  const baseDocumentTitleRef = useRef<string>(
    typeof document !== 'undefined' && document.title
      ? document.title.replace(/^\(\d+\+?\)\s+/, '').trim()
      : "Oman's — Foods & Beverages & Business Management"
  );
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(() =>
    initialOfflineIsAdmin ? initialOfflineSession?.auditLogs ?? [] : []
  );
  const [activeConvSub, setActiveConvSub] = useState<string | null>(null);
  const suppressNextBrandCacheRef = useRef(false);
  const [settingsHydrated, setSettingsHydrated] = useState(false);
  const legacyDepotNeedsMigrationRef = useRef(false);

  const [cart, setCart] = useState<CartItem[]>(() => initialOfflineSession?.cart ?? []);
  const firebaseUidRef = useRef<string | null>(null);
  firebaseUidRef.current = firebaseUid;
  const ordersRef = useRef<Order[]>(orders);
  ordersRef.current = orders;
  const serverConfirmedRef = useRef<Record<string, boolean>>({});
  const bootstrapInFlightRef = useRef<Record<string, Promise<void>>>({});
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const markNotificationReadRef = useRef<(notifId: string) => Promise<void>>(async () => {});
  const [autoBackupState, setAutoBackupState] = useState<DailyAutoBackupState>(() =>
    readAutoBackupState()
  );
  const [autoJunkState, setAutoJunkState] = useState<AutoJunkCleanupState>(() =>
    readAutoJunkCleanupState()
  );
  const autoJunkInFlightRef = useRef(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    const saved = window.localStorage.getItem('verve_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const notifyToast = useCallback(
    (
      type: ToastType,
      message: string,
      options?: {
        title?: string;
        durationMs?: number;
        notificationId?: string;
        bounce?: boolean;
        osAlert?: boolean;
        onClick?: () => void;
      }
    ) => {
      const id = makeId('toast');
      setToasts((prev) => {
        if (
          options?.notificationId &&
          prev.some((t) => t.notificationId === options.notificationId)
        ) {
          return prev;
        }
        return [
          ...prev.slice(-3),
          {
            id,
            type,
            title: options?.title,
            message,
            durationMs: options?.durationMs,
            notificationId: options?.notificationId,
            bounce: options?.bounce,
            onClick: options?.onClick,
          },
        ];
      });

      if (
        typeof document !== 'undefined' &&
        shouldTriggerOsAlertForToast({
          type,
          hasNotificationId: Boolean(options?.notificationId),
          explicitOsAlert: options?.osAlert,
          isDocumentHidden: document.visibilityState === 'hidden',
        })
      ) {
        void showPwaOsAlert({
          id,
          title: options?.title || "Oman's Foods & Beverages",
          body: message,
          tag: `omans-toast-${type}-${id}`,
          urgent: type === 'error' || type === 'warning',
        });
      }
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearSessionState = useCallback(() => {
    serverConfirmedRef.current = {};
    firebaseUidRef.current = null;
    setFirebaseUid(null);
    setFirebaseEmail(null);
    setPendingVerificationEmail(null);
    setCurrentUser(null);
    setUsers([]);
    setOrders([]);
    setStockMovements([]);
    setPayments([]);
    setShopLedgers([]);
    setOfflineSales([]);
    setExpenses([]);
    setDeliveryRoutes([]);
    setConversations([]);
    setMessagesByConversation({});
    setNotifications([]);
    setNotificationsHydrated(false);
    knownNotifIdsRef.current = new Set();
    notifBaselineReadyRef.current = false;
    prevConvUnreadRef.current = {};
    convBaselineReadyRef.current = false;
    void syncNavigatorAppBadge(0, baseDocumentTitleRef.current);
    setAuditLogs([]);
    setCart([]);
    setActiveConvSub(null);
  }, []);

  // Theme & Accent Sync
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('verve_theme', theme);
  }, [theme]);

  useEffect(() => {
    applyAccentTokensToDocument(settings.accentColor);
  }, [settings.accentColor]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  // Startup cleanup & immediate live site settings subscription (no blocking wait for auth)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem('verve_guest_cart');
      } catch {
        // ignore storage errors
      }
    }
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      void testFirestoreConnection();
    }

    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'site'),
      (snap) => {
        if (snap.exists()) {
          const raw = snap.data() as SiteSettings;
          const rawName = (raw.brandName || '').trim();
          const normalizedBrand =
            !rawName ||
            rawName.toLowerCase() === 'verve wholesale' ||
            rawName.toLowerCase() === 'omans'
              ? "Oman's"
              : raw.brandName;
          const normalizedFooter = raw.footerText
            ? raw.footerText
                .replace(/verve wholesale(\s+distribution)?/gi, "Oman's Foods & Beverages")
                .replace(/\bOMANS\b/gi, "Oman's")
                .replace(/f(oo|od)d\s+products/gi, 'Foods & Beverages')
            : DEFAULT_SITE_SETTINGS.footerText;
          const depotResolved = resolveDepotDefaults({
            businessAddress: raw.businessAddress,
            depotLat: raw.depotLat,
            depotLng: raw.depotLng,
          });
          legacyDepotNeedsMigrationRef.current = depotResolved.migratedFromLegacy;
          const nextSettings: SiteSettings = {
            ...DEFAULT_SITE_SETTINGS,
            ...raw,
            brandName: normalizedBrand,
            tagline: normalizeBrandTagline(raw.tagline),
            logoUrl: resolveBrandLogoUrl(raw.logoUrl),
            footerText: normalizedFooter,
            businessAddress: depotResolved.businessAddress,
            depotLat: depotResolved.depotLat,
            depotLng: depotResolved.depotLng,
            heroSlides: filterCustomHeroSlides(raw.heroSlides),
          };
          setSettings(nextSettings);
          writeCachedSiteSettings(nextSettings as unknown as Record<string, unknown>);
          if (suppressNextBrandCacheRef.current) {
            suppressNextBrandCacheRef.current = false;
          } else {
            writeCachedBrandIdentity({
              logoUrl: nextSettings.logoUrl,
              brandName: nextSettings.brandName,
              tagline: nextSettings.tagline,
              accentColor: nextSettings.accentColor,
            });
          }
        }
        setSettingsHydrated(true);
      },
      () => {
        setSettingsHydrated(true);
      }
    );

    return unsubSettings;
  }, []);

  const latestOAuthPhotoRef = useRef<string>('');

  const bootstrapVerifiedUser = useCallback(
    async (fbUser: FirebaseUser, extraGooglePhoto?: string) => {
      const existingFlight = bootstrapInFlightRef.current[fbUser.uid];
      if (existingFlight) {
        await existingFlight;
        return;
      }

      const task = (async () => {
        const isPrimaryAdminEmail =
          fbUser.email?.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();

        if (isPrimaryAdminEmail && !fbUser.emailVerified) {
          setFirebaseUid(null);
          setFirebaseEmail(fbUser.email);
          setCurrentUser(null);
          setPendingVerificationEmail(fbUser.email || 'your email');
          setAuthReady(true);
          return;
        }

        const pendingGuestCart =
          !firebaseUidRef.current && cartRef.current.length > 0 ? [...cartRef.current] : [];

        setPendingVerificationEmail(null);
        firebaseUidRef.current = fbUser.uid;
        setFirebaseUid(fbUser.uid);
        setFirebaseEmail(fbUser.email);

        // Immediately restore any persisted per-UID workspace snapshot before live Firestore sync finishes
        const cachedSnapshot = readUserDataSnapshot(fbUser.uid);
        if (cachedSnapshot && cachedSnapshot.uid === fbUser.uid) {
          setCurrentUser(cachedSnapshot.profile);
          setCart(mergeCartItems(cachedSnapshot.cart, pendingGuestCart));
          setOrders(cachedSnapshot.orders);
          setPayments(cachedSnapshot.payments);
          setShopLedgers(cachedSnapshot.shopLedgers);
          setConversations(cachedSnapshot.conversations);
          setMessagesByConversation(cachedSnapshot.messagesByConversation);
          setNotifications(cachedSnapshot.notifications);
          if (isPrimaryAdminEmail && cachedSnapshot.profile.role === 'super_admin') {
            if (cachedSnapshot.users) setUsers(cachedSnapshot.users);
            if (cachedSnapshot.stockMovements) setStockMovements(cachedSnapshot.stockMovements);
            if (cachedSnapshot.offlineSales) setOfflineSales(cachedSnapshot.offlineSales);
            if (cachedSnapshot.expenses) setExpenses(cachedSnapshot.expenses);
            if (cachedSnapshot.deliveryRoutes) setDeliveryRoutes(cachedSnapshot.deliveryRoutes);
            if (cachedSnapshot.auditLogs) setAuditLogs(cachedSnapshot.auditLogs);
          }
          writeLastSessionRole(
            cachedSnapshot.profile.role === 'super_admin' ? 'super_admin' : 'shop'
          );
          writeLastSessionUid(fbUser.uid);
          // Immediately unblock the app UI with the cached workspace while live Firestore syncs in the background
          setAuthReady(true);
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            return;
          }
        }

        try {
          const userRef = doc(db, 'users', fbUser.uid);
          const readProfileDoc = async () => {
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
              return getDocFromCache(userRef).catch(() => getDoc(userRef));
            }
            try {
              return await getDoc(userRef);
            } catch (readErr) {
              const msg = readErr instanceof Error ? readErr.message.toLowerCase() : String(readErr).toLowerCase();
              const isTransient =
                msg.includes('offline') ||
                msg.includes('unavailable') ||
                msg.includes('deadline') ||
                msg.includes('network') ||
                msg.includes('unauthenticated');
              if (isTransient) {
                await new Promise((resolve) => setTimeout(resolve, 400));
                try {
                  return await getDoc(userRef);
                } catch (retryErr) {
                  return getDocFromCache(userRef).catch(() => {
                    throw retryErr;
                  });
                }
              }
              return getDocFromCache(userRef).catch(() => {
                throw readErr;
              });
            }
          };
          const snap = await readProfileDoc();
          const now = new Date().toISOString();
          const cachedPhoto = readCachedGooglePhotoUrl(fbUser.uid);
          let googlePhoto = extractGooglePhotoUrl(
            fbUser,
            extraGooglePhoto || latestOAuthPhotoRef.current || cachedPhoto,
            { preferFallback: Boolean(extraGooglePhoto || latestOAuthPhotoRef.current) }
          );
          if (
            !googlePhoto &&
            typeof navigator !== 'undefined' &&
            navigator.onLine &&
            fbUser.providerData?.some((p) => p?.providerId === 'google.com')
          ) {
            // Refresh Google avatar in the background without blocking startup
            void fbUser
              .reload()
              .then(() => {
                const refreshedPhoto = extractGooglePhotoUrl(
                  auth.currentUser || fbUser,
                  extraGooglePhoto || latestOAuthPhotoRef.current || cachedPhoto
                );
                if (refreshedPhoto) {
                  latestOAuthPhotoRef.current = refreshedPhoto;
                  writeCachedGooglePhotoUrl(fbUser.uid, refreshedPhoto);
                  void cacheRemoteAvatarDataUrl(refreshedPhoto, fbUser.uid);
                }
              })
              .catch(() => {});
          }
          if (googlePhoto) {
            latestOAuthPhotoRef.current = googlePhoto;
            writeCachedGooglePhotoUrl(fbUser.uid, googlePhoto);
            void cacheRemoteAvatarDataUrl(googlePhoto, fbUser.uid);
          }
          const safeGooglePhoto = googlePhoto && googlePhoto.length <= 4096 ? googlePhoto : '';
          const safeAvatarUrl = googlePhoto && googlePhoto.length <= 160000 ? googlePhoto : '';
          const isDesignatedAdmin =
            fbUser.email?.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase() &&
            fbUser.emailVerified;

          if (!snap.exists()) {
            const newProfile: UserProfile = isDesignatedAdmin
              ? {
                  uid: fbUser.uid,
                  email: (fbUser.email || SUPER_ADMIN_EMAIL).toLowerCase(),
                  fullName: fbUser.displayName || 'Super Admin',
                  role: 'super_admin',
                  businessTitle: 'Super Administrator',
                  accountStatus: 'active',
                  profileComplete: true,
                  shopName: "Oman's HQ",
                  deliveryAddress: DEFAULT_DEPOT_ADDRESS,
                  deliveryLat: DEFAULT_MAP_COORDS.lat,
                  deliveryLng: DEFAULT_MAP_COORDS.lng,
                  creditLimit: 0,
                  avatarUrl: safeAvatarUrl,
                  googlePhotoUrl: safeGooglePhoto,
                  avatarCustomized: false,
                  createdAt: now,
                  updatedAt: now,
                }
              : {
                  uid: fbUser.uid,
                  email: fbUser.email || '',
                  fullName: fbUser.displayName || 'Shop Owner',
                  role: 'shop',
                  businessTitle: 'Registered Shop',
                  accountStatus: 'active',
                  profileComplete: false,
                  creditLimit: 0,
                  avatarUrl: safeAvatarUrl,
                  googlePhotoUrl: safeGooglePhoto,
                  avatarCustomized: false,
                  notifyOrders: true,
                  notifyPayments: true,
                  notifyChat: true,
                  createdAt: now,
                  updatedAt: now,
                };
            await setDoc(userRef, newProfile);
            setCurrentUser(newProfile);
            writeLastSessionRole(newProfile.role === 'super_admin' ? 'super_admin' : 'shop');
            writeLastSessionUid(fbUser.uid);

            if (!isDesignatedAdmin) {
              try {
                const notifId = makeId('notif');
                await setDoc(doc(db, 'adminNotifications', notifId), {
                  id: notifId,
                  recipientUid: 'super_admin',
                  recipientRole: 'super_admin',
                  title: 'New Shop Registration',
                  body: `${newProfile.fullName} (${newProfile.email}) registered as a wholesale shop.`,
                  category: 'shop',
                  referenceId: fbUser.uid,
                  read: false,
                  createdAt: now,
                });
              } catch {
                // Non-blocking admin registration alert
              }
            }
          } else {
            const loadedProfile = snap.data() as UserProfile;
            let finalProfile = loadedProfile;
            const hasCustomWebAvatar = Boolean(
              loadedProfile.avatarCustomized &&
                loadedProfile.avatarUrl?.trim() &&
                !isGoogleHostedPhotoUrl(loadedProfile.avatarUrl)
            );
            if (!googlePhoto && loadedProfile.googlePhotoUrl) {
              writeCachedGooglePhotoUrl(fbUser.uid, loadedProfile.googlePhotoUrl);
              void cacheRemoteAvatarDataUrl(loadedProfile.googlePhotoUrl, fbUser.uid);
            }
            const adminDepotResolved = isDesignatedAdmin
              ? resolveDepotDefaults({
                  businessAddress: loadedProfile.deliveryAddress,
                  depotLat: loadedProfile.deliveryLat,
                  depotLng: loadedProfile.deliveryLng,
                })
              : null;
            const adminLocationPatch: Partial<UserProfile> =
              adminDepotResolved &&
              (adminDepotResolved.migratedFromLegacy ||
                !loadedProfile.deliveryAddress?.trim() ||
                typeof loadedProfile.deliveryLat !== 'number' ||
                typeof loadedProfile.deliveryLng !== 'number')
                ? {
                    deliveryAddress: adminDepotResolved.businessAddress,
                    deliveryLat: adminDepotResolved.depotLat,
                    deliveryLng: adminDepotResolved.depotLng,
                  }
                : {};

            if (
              safeGooglePhoto &&
              ((!hasCustomWebAvatar &&
                (loadedProfile.avatarUrl !== safeAvatarUrl || Boolean(loadedProfile.avatarCustomized))) ||
                loadedProfile.googlePhotoUrl !== safeGooglePhoto)
            ) {
              const patch: Partial<UserProfile> = {
                googlePhotoUrl: safeGooglePhoto,
                ...(!hasCustomWebAvatar ? { avatarUrl: safeAvatarUrl, avatarCustomized: false } : {}),
                ...adminLocationPatch,
                updatedAt: now,
              };
              finalProfile = { ...loadedProfile, ...patch };
              void updateDoc(userRef, patch).catch(() => {
                // Non-blocking Google profile photo sync
              });
            } else if (
              (loadedProfile.googlePhotoUrl &&
                loadedProfile.googlePhotoUrl.length <= 4096 &&
                !hasCustomWebAvatar &&
                (loadedProfile.avatarUrl !== loadedProfile.googlePhotoUrl ||
                  Boolean(loadedProfile.avatarCustomized))) ||
              Object.keys(adminLocationPatch).length > 0
            ) {
              const patch: Partial<UserProfile> = {
                ...(loadedProfile.googlePhotoUrl &&
                loadedProfile.googlePhotoUrl.length <= 4096 &&
                !hasCustomWebAvatar
                  ? {
                      avatarUrl: loadedProfile.googlePhotoUrl,
                      avatarCustomized: false,
                    }
                  : {}),
                ...adminLocationPatch,
                updatedAt: now,
              };
              finalProfile = { ...loadedProfile, ...patch };
              void updateDoc(userRef, patch).catch(() => {
                // Non-blocking Google profile photo sync
              });
            }
            setCurrentUser(finalProfile);
            writeLastSessionRole(finalProfile.role === 'super_admin' ? 'super_admin' : 'shop');
            writeLastSessionUid(fbUser.uid);
          }

          // Unblock the UI before running optional guest cart merge
          setAuthReady(true);

          // Preserve any guest cart items added right before signing in without overwriting saved account cart
          if (pendingGuestCart.length > 0 && !isDesignatedAdmin) {
            void (async () => {
              try {
                const savedCartSnap = await getDocs(collection(db, 'users', fbUser.uid, 'cart'));
                const savedCart = savedCartSnap.docs.map((d) => {
                  const row = d.data() as { productId: string; quantity: number };
                  return { productId: row.productId, quantity: row.quantity };
                });
                const merged = mergeCartItems(savedCart, pendingGuestCart);
                const batch = writeBatch(db);
                merged.forEach((item) => {
                  batch.set(doc(db, 'users', fbUser.uid, 'cart', item.productId), {
                    productId: item.productId,
                    quantity: item.quantity,
                    updatedAt: now,
                  });
                });
                await batch.commit();
                setCart(merged);
              } catch {
                // Non-blocking cart merge
              }
            })();
          }
        } catch (err) {
          console.error('Auth profile bootstrap error:', err);
          if (!cachedSnapshot?.profile) {
            const rawMsg = err instanceof Error ? err.message : String(err);
            const lowerMsg = rawMsg.toLowerCase();
            if (lowerMsg.includes('permission') || lowerMsg.includes('insufficient')) {
              notifyToast('error', 'Account profile access was denied by Cloud Firestore rules. Please try signing in again.');
            } else if (lowerMsg.includes('offline') || lowerMsg.includes('unavailable')) {
              notifyToast('error', 'Could not reach Cloud Firestore while loading your profile. Check your connection and try again.');
            } else {
              notifyToast('error', 'Failed to load account profile from Cloud Firestore.');
            }
          }
        } finally {
          setAuthReady(true);
        }
      })();

      bootstrapInFlightRef.current[fbUser.uid] = task;
      try {
        await task;
      } finally {
        if (bootstrapInFlightRef.current[fbUser.uid] === task) {
          delete bootstrapInFlightRef.current[fbUser.uid];
        }
      }
    },
    [notifyToast]
  );

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        writeLastSessionRole(null);
        writeLastSessionUid(null);
        clearSessionState();
        setAuthReady(true);
        return;
      }
      await bootstrapVerifiedUser(fbUser);
    });
    return unsub;
  }, [bootstrapVerifiedUser, clearSessionState]);

  const isSuperAdmin = Boolean(
    firebaseUid &&
      currentUser?.role === 'super_admin' &&
      firebaseEmail?.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase()
  );

  const isSignedIn = Boolean(firebaseUid && currentUser && !pendingVerificationEmail);

  // Public Storefront Catalog Listeners (attach immediately on mount without waiting for authReady)
  useEffect(() => {
    const unsubs: (() => void)[] = [];

    const catQuery = isSuperAdmin
      ? query(collection(db, 'categories'), limit(100))
      : query(collection(db, 'categories'), where('active', '==', true), limit(100));

    unsubs.push(
      onSnapshot(
        catQuery,
        (snap) => {
          if (
            snap.empty &&
            snap.metadata.fromCache &&
            publicCatalogRef.current.categories.length > 0
          ) {
            return;
          }
          const nextCategories = snap.docs.map((d) => d.data() as Category);
          setCategories(nextCategories);
          if (nextCategories.length > 0 || !snap.metadata.fromCache) {
            publicCatalogRef.current.categories = nextCategories;
            writePublicCatalogCache(publicCatalogRef.current);
          }
        },
        (err) => console.warn('Public categories listener warning:', err)
      )
    );

    const prodQuery = isSuperAdmin
      ? query(collection(db, 'products'), limit(200))
      : query(collection(db, 'products'), where('enabled', '==', true), limit(200));

    unsubs.push(
      onSnapshot(
        prodQuery,
        (snap) => {
          if (
            snap.empty &&
            snap.metadata.fromCache &&
            publicCatalogRef.current.products.length > 0
          ) {
            setCatalogReady(true);
            return;
          }
          const nextProducts = snap.docs.map((d) => d.data() as Product);
          setProducts(nextProducts);
          setCatalogReady(true);
          if (nextProducts.length > 0 || !snap.metadata.fromCache) {
            publicCatalogRef.current.products = nextProducts;
            writePublicCatalogCache(publicCatalogRef.current);
          }
        },
        (err) => {
          console.warn('Public products listener warning:', err);
          setCatalogReady(true);
        }
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [isSuperAdmin]);

  // Live Cloud Firestore Listeners (strictly isolated per-user subcollections)
  useEffect(() => {
    if (!authReady || !firebaseUid || !currentUser || pendingVerificationEmail) return;

    serverConfirmedRef.current = {};
    setNotificationsHydrated(false);
    knownNotifIdsRef.current = new Set();
    notifBaselineReadyRef.current = false;
    const unsubs: (() => void)[] = [];

    const markConfirmed = (key: string, fromCache: boolean) => {
      if (!fromCache) {
        serverConfirmedRef.current[key] = true;
      }
    };

    // Own user profile listener
    unsubs.push(
      onSnapshot(
        doc(db, 'users', firebaseUid),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as UserProfile;
            const liveGooglePhoto = extractGooglePhotoUrl(
              auth.currentUser,
              latestOAuthPhotoRef.current || readCachedGooglePhotoUrl(firebaseUid),
              { preferFallback: Boolean(latestOAuthPhotoRef.current) }
            );
            const hasCustomWebAvatar = Boolean(
              data.avatarCustomized &&
                data.avatarUrl?.trim() &&
                !isGoogleHostedPhotoUrl(data.avatarUrl)
            );
            if (liveGooglePhoto) {
              writeCachedGooglePhotoUrl(firebaseUid, liveGooglePhoto);
              void cacheRemoteAvatarDataUrl(liveGooglePhoto, firebaseUid);
              const needsGoogleFieldUpdate = data.googlePhotoUrl !== liveGooglePhoto;
              const needsAvatarFieldUpdate =
                !hasCustomWebAvatar &&
                (data.avatarUrl !== liveGooglePhoto || Boolean(data.avatarCustomized));
              if (needsGoogleFieldUpdate || needsAvatarFieldUpdate) {
                setCurrentUser({
                  ...data,
                  googlePhotoUrl: liveGooglePhoto,
                  ...(!hasCustomWebAvatar
                    ? { avatarUrl: liveGooglePhoto, avatarCustomized: false }
                    : {}),
                });
                return;
              }
            }
            setCurrentUser(data);
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, `users/${firebaseUid}`)
      )
    );

    if (isSuperAdmin) {
      // Super Admin: aggregates across all users' isolated subcollections via collectionGroup
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), limit(200)),
          (snap) => {
            markConfirmed('users', snap.metadata.fromCache);
            setUsers((prev) =>
              shouldPreserveHydratedRecordsOnCacheEmpty({
                snapEmpty: snap.empty,
                fromCache: snap.metadata.fromCache,
                hasServerConfirmed: Boolean(serverConfirmedRef.current.users),
                currentCount: prev.length,
              })
                ? prev
                : snap.docs.map((d) => d.data() as UserProfile)
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );

      // Super Admin: listens directly to /adminOrders AND merges with users/*/orders fallback
      const adminOrdersMap = new Map<string, Order>();
      const groupOrdersMap = new Map<string, Order>();
      const flushAdminOrders = () => {
        const merged = new Map<string, Order>();
        groupOrdersMap.forEach((ord, id) => merged.set(id, ord));
        adminOrdersMap.forEach((ord, id) => {
          const prev = merged.get(id);
          if (!prev || (ord.updatedAt || '') >= (prev.updatedAt || '')) {
            merged.set(id, ord);
          }
        });
        if (
          !shouldFlushAdminOrdersMerge({
            mergedCount: merged.size,
            currentCount: ordersRef.current.length,
            adminOrdersConfirmed: Boolean(serverConfirmedRef.current.adminOrders),
            groupOrdersConfirmed: Boolean(serverConfirmedRef.current.groupOrders),
          })
        ) {
          return;
        }
        setOrders(
          Array.from(merged.values())
            .map((ord) => {
              const rawStatus = ord.status as string;
              if (rawStatus === 'Processing' || rawStatus === 'Packed' || rawStatus === 'Dispatched') {
                return { ...ord, status: 'Approved' as OrderStatus };
              }
              return ord;
            })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        );
      };

      unsubs.push(
        onSnapshot(
          query(collection(db, 'adminOrders'), limit(250)),
          (snap) => {
            markConfirmed('adminOrders', snap.metadata.fromCache);
            if (
              shouldPreserveHydratedRecordsOnCacheEmpty({
                snapEmpty: snap.empty,
                fromCache: snap.metadata.fromCache,
                hasServerConfirmed: Boolean(serverConfirmedRef.current.adminOrders),
                currentCount: ordersRef.current.length,
              })
            ) {
              return;
            }
            adminOrdersMap.clear();
            snap.docs.forEach((d) => {
              const ord = d.data() as Order;
              adminOrdersMap.set(ord.id, ord);
            });
            flushAdminOrders();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'adminOrders')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collectionGroup(db, 'orders'), limit(250)),
          (snap) => {
            markConfirmed('groupOrders', snap.metadata.fromCache);
            if (
              shouldPreserveHydratedRecordsOnCacheEmpty({
                snapEmpty: snap.empty,
                fromCache: snap.metadata.fromCache,
                hasServerConfirmed: Boolean(serverConfirmedRef.current.groupOrders),
                currentCount: ordersRef.current.length,
              })
            ) {
              return;
            }
            groupOrdersMap.clear();
            snap.docs.forEach((d) => {
              const ord = d.data() as Order;
              groupOrdersMap.set(ord.id, ord);
            });
            flushAdminOrders();
          },
          (err) => {
            console.warn('collectionGroup orders fallback listener warning:', err);
          }
        )
      );

      unsubs.push(
        onSnapshot(
          query(collectionGroup(db, 'payments'), limit(250)),
          (snap) => {
            markConfirmed('payments', snap.metadata.fromCache);
            setPayments((prev) =>
              shouldPreserveHydratedRecordsOnCacheEmpty({
                snapEmpty: snap.empty,
                fromCache: snap.metadata.fromCache,
                hasServerConfirmed: Boolean(serverConfirmedRef.current.payments),
                currentCount: prev.length,
              })
                ? prev
                : snap.docs
                    .map((d) => d.data() as PaymentRecord)
                    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users/*/payments')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collectionGroup(db, 'ledgers'), limit(300)),
          (snap) => {
            markConfirmed('ledgers', snap.metadata.fromCache);
            setShopLedgers((prev) =>
              shouldPreserveHydratedRecordsOnCacheEmpty({
                snapEmpty: snap.empty,
                fromCache: snap.metadata.fromCache,
                hasServerConfirmed: Boolean(serverConfirmedRef.current.ledgers),
                currentCount: prev.length,
              })
                ? prev
                : snap.docs.map((d) => d.data() as ShopLedgerEntry)
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users/*/ledgers')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collectionGroup(db, 'conversations'), limit(100)),
          (snap) => {
            markConfirmed('conversations', snap.metadata.fromCache);
            setConversations((prev) =>
              shouldPreserveHydratedRecordsOnCacheEmpty({
                snapEmpty: snap.empty,
                fromCache: snap.metadata.fromCache,
                hasServerConfirmed: Boolean(serverConfirmedRef.current.conversations),
                currentCount: prev.length,
              })
                ? prev
                : snap.docs
                    .map((d) => d.data() as Conversation)
                    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users/*/conversations')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'adminNotifications'), limit(100)),
          (snap) => {
            markConfirmed('notifications', snap.metadata.fromCache);
            setNotifications((prev) =>
              shouldPreserveHydratedRecordsOnCacheEmpty({
                snapEmpty: snap.empty,
                fromCache: snap.metadata.fromCache,
                hasServerConfirmed: Boolean(serverConfirmedRef.current.notifications),
                currentCount: prev.length,
              })
                ? prev
                : snap.docs
                    .map((d) => ({ ...(d.data() as AppNotification), id: d.id }))
                    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
            );
            // Do not lock in an empty baseline from an offline/initial cache snapshot;
            // otherwise the subsequent server snapshot replays every old unread alert as a live popup.
            if (!snap.metadata.fromCache || !snap.empty) {
              setNotificationsHydrated(true);
            }
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'adminNotifications')
        )
      );

      // Admin-only operational collections
      unsubs.push(
        onSnapshot(
          query(collection(db, 'offlineSales'), limit(200)),
          (snap) => {
            markConfirmed('offlineSales', snap.metadata.fromCache);
            setOfflineSales((prev) =>
              shouldPreserveHydratedRecordsOnCacheEmpty({
                snapEmpty: snap.empty,
                fromCache: snap.metadata.fromCache,
                hasServerConfirmed: Boolean(serverConfirmedRef.current.offlineSales),
                currentCount: prev.length,
              })
                ? prev
                : snap.docs
                    .map((d) => d.data() as OfflineSale)
                    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'offlineSales')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'expenses'), limit(200)),
          (snap) => {
            markConfirmed('expenses', snap.metadata.fromCache);
            setExpenses((prev) =>
              shouldPreserveHydratedRecordsOnCacheEmpty({
                snapEmpty: snap.empty,
                fromCache: snap.metadata.fromCache,
                hasServerConfirmed: Boolean(serverConfirmedRef.current.expenses),
                currentCount: prev.length,
              })
                ? prev
                : snap.docs
                    .map((d) => d.data() as Expense)
                    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'expenses')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'deliveryRoutes'), limit(100)),
          (snap) => {
            markConfirmed('deliveryRoutes', snap.metadata.fromCache);
            setDeliveryRoutes((prev) =>
              shouldPreserveHydratedRecordsOnCacheEmpty({
                snapEmpty: snap.empty,
                fromCache: snap.metadata.fromCache,
                hasServerConfirmed: Boolean(serverConfirmedRef.current.deliveryRoutes),
                currentCount: prev.length,
              })
                ? prev
                : snap.docs
                    .map((d) => d.data() as DeliveryRoute)
                    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'deliveryRoutes')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'stockMovements'), limit(200)),
          (snap) => {
            markConfirmed('stockMovements', snap.metadata.fromCache);
            setStockMovements((prev) =>
              shouldPreserveHydratedRecordsOnCacheEmpty({
                snapEmpty: snap.empty,
                fromCache: snap.metadata.fromCache,
                hasServerConfirmed: Boolean(serverConfirmedRef.current.stockMovements),
                currentCount: prev.length,
              })
                ? prev
                : snap.docs
                    .map((d) => d.data() as StockMovement)
                    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'stockMovements')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'auditLogs'), limit(150)),
          (snap) => {
            markConfirmed('auditLogs', snap.metadata.fromCache);
            setAuditLogs((prev) =>
              shouldPreserveHydratedRecordsOnCacheEmpty({
                snapEmpty: snap.empty,
                fromCache: snap.metadata.fromCache,
                hasServerConfirmed: Boolean(serverConfirmedRef.current.auditLogs),
                currentCount: prev.length,
              })
                ? prev
                : snap.docs
                    .map((d) => ({ ...(d.data() as AuditLog), id: d.id }))
                    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
        )
      );
    } else {
      // Shop User: reads ONLY from their own dedicated /users/{uid}/* subcollections
      setUsers([currentUser]);

      unsubs.push(
        onSnapshot(
          query(collection(db, 'users', firebaseUid, 'cart'), limit(100)),
          (snap) => {
            markConfirmed('cart', snap.metadata.fromCache);
            setCart((prev) =>
              shouldPreserveHydratedRecordsOnCacheEmpty({
                snapEmpty: snap.empty,
                fromCache: snap.metadata.fromCache,
                hasServerConfirmed: Boolean(serverConfirmedRef.current.cart),
                currentCount: prev.length,
              })
                ? prev
                : snap.docs.map((d) => {
                    const data = d.data() as { productId: string; quantity: number };
                    return { productId: data.productId, quantity: data.quantity };
                  })
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `users/${firebaseUid}/cart`)
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'users', firebaseUid, 'orders'), limit(150)),
          (snap) => {
            markConfirmed('orders', snap.metadata.fromCache);
            setOrders((prev) =>
              shouldPreserveHydratedRecordsOnCacheEmpty({
                snapEmpty: snap.empty,
                fromCache: snap.metadata.fromCache,
                hasServerConfirmed: Boolean(serverConfirmedRef.current.orders),
                currentCount: prev.length,
              })
                ? prev
                : snap.docs
                    .map((d) => {
                      const ord = d.data() as Order;
                      const rawStatus = ord.status as string;
                      if (rawStatus === 'Processing' || rawStatus === 'Packed' || rawStatus === 'Dispatched') {
                        return { ...ord, status: 'Approved' as OrderStatus };
                      }
                      return ord;
                    })
                    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `users/${firebaseUid}/orders`)
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'users', firebaseUid, 'payments'), limit(150)),
          (snap) => {
            markConfirmed('payments', snap.metadata.fromCache);
            setPayments((prev) =>
              shouldPreserveHydratedRecordsOnCacheEmpty({
                snapEmpty: snap.empty,
                fromCache: snap.metadata.fromCache,
                hasServerConfirmed: Boolean(serverConfirmedRef.current.payments),
                currentCount: prev.length,
              })
                ? prev
                : snap.docs
                    .map((d) => d.data() as PaymentRecord)
                    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `users/${firebaseUid}/payments`)
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'users', firebaseUid, 'ledgers'), limit(200)),
          (snap) => {
            markConfirmed('ledgers', snap.metadata.fromCache);
            setShopLedgers((prev) =>
              shouldPreserveHydratedRecordsOnCacheEmpty({
                snapEmpty: snap.empty,
                fromCache: snap.metadata.fromCache,
                hasServerConfirmed: Boolean(serverConfirmedRef.current.ledgers),
                currentCount: prev.length,
              })
                ? prev
                : snap.docs.map((d) => d.data() as ShopLedgerEntry)
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `users/${firebaseUid}/ledgers`)
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'users', firebaseUid, 'conversations'), limit(5)),
          (snap) => {
            markConfirmed('conversations', snap.metadata.fromCache);
            setConversations((prev) =>
              shouldPreserveHydratedRecordsOnCacheEmpty({
                snapEmpty: snap.empty,
                fromCache: snap.metadata.fromCache,
                hasServerConfirmed: Boolean(serverConfirmedRef.current.conversations),
                currentCount: prev.length,
              })
                ? prev
                : snap.docs
                    .map((d) => d.data() as Conversation)
                    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
            );
          },
          (err) =>
            handleFirestoreError(err, OperationType.LIST, `users/${firebaseUid}/conversations`)
        )
      );

      // Pre-load shop's own messages automatically upon sign-in (even before visiting Messages tab)
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users', firebaseUid, 'messages'), limit(150)),
          (snap) => {
            markConfirmed(`messages_${firebaseUid}`, snap.metadata.fromCache);
            setMessagesByConversation((prev) => {
              const existing = prev[firebaseUid] ?? [];
              if (
                shouldPreserveHydratedRecordsOnCacheEmpty({
                  snapEmpty: snap.empty,
                  fromCache: snap.metadata.fromCache,
                  hasServerConfirmed: Boolean(serverConfirmedRef.current[`messages_${firebaseUid}`]),
                  currentCount: existing.length,
                })
              ) {
                return prev;
              }
              const msgs = snap.docs
                .map((d) => d.data() as ChatMessage)
                .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
              return { ...prev, [firebaseUid]: msgs };
            });
          },
          (err) =>
            handleFirestoreError(err, OperationType.LIST, `users/${firebaseUid}/messages`)
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'users', firebaseUid, 'notifications'), limit(100)),
          (snap) => {
            markConfirmed('notifications', snap.metadata.fromCache);
            setNotifications((prev) =>
              shouldPreserveHydratedRecordsOnCacheEmpty({
                snapEmpty: snap.empty,
                fromCache: snap.metadata.fromCache,
                hasServerConfirmed: Boolean(serverConfirmedRef.current.notifications),
                currentCount: prev.length,
              })
                ? prev
                : snap.docs
                    .map((d) => ({ ...(d.data() as AppNotification), id: d.id }))
                    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
            );
            if (!snap.metadata.fromCache || !snap.empty) {
              setNotificationsHydrated(true);
            }
          },
          (err) =>
            handleFirestoreError(err, OperationType.LIST, `users/${firebaseUid}/notifications`)
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUid, currentUser?.uid, isSuperAdmin, pendingVerificationEmail]);

  // Persist signed-in user's workspace snapshot per UID (debounced so rapid startup
  // snapshots never block the main thread with repeated synchronous JSON.stringify writes).
  useEffect(() => {
    if (!authReady || !firebaseUid || !currentUser || pendingVerificationEmail) return;
    if (currentUser.uid !== firebaseUid) return;

    const flushSnapshot = () => {
      writeUserDataSnapshot(
        {
          uid: firebaseUid,
          profile: currentUser,
          cart,
          orders,
          payments,
          shopLedgers,
          conversations,
          messagesByConversation,
          notifications,
          ...(isSuperAdmin
            ? {
                users,
                stockMovements,
                offlineSales,
                expenses,
                deliveryRoutes,
                auditLogs,
              }
            : {}),
        },
        { serverConfirmed: serverConfirmedRef.current }
      );
    };

    let idleId: number | null = null;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const cancelScheduled = () => {
      window.clearTimeout(timer);
      if (idleId !== null && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleId);
        idleId = null;
      }
    };
    const timer = window.setTimeout(() => {
      if (typeof win.requestIdleCallback === 'function') {
        idleId = win.requestIdleCallback(
          () => {
            idleId = null;
            flushSnapshot();
          },
          { timeout: 2500 }
        );
      } else {
        flushSnapshot();
      }
    }, 1500);
    const onPageHide = () => {
      cancelScheduled();
      flushSnapshot();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        cancelScheduled();
        flushSnapshot();
      }
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelScheduled();
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    authReady,
    firebaseUid,
    currentUser,
    pendingVerificationEmail,
    isSuperAdmin,
    cart,
    orders,
    payments,
    shopLedgers,
    conversations,
    messagesByConversation,
    notifications,
    users,
    stockMovements,
    offlineSales,
    expenses,
    deliveryRoutes,
    auditLogs,
  ]);

  // Sync PWA App Badge Bubble + Tab Title + Dispatch Real-Time OS Notifications & Alerts
  useEffect(() => {
    if (!authReady || !firebaseUid || !currentUser || pendingVerificationEmail) {
      void syncNavigatorAppBadge(0, baseDocumentTitleRef.current);
      return;
    }

    const unreadNotifications = notifications.filter((n) => !n.archived && !n.read).length;
    const unreadMessages = isSuperAdmin
      ? conversations.reduce((sum, c) => sum + (Number(c.unreadByAdmin) || 0), 0)
      : conversations.reduce((sum, c) => sum + (Number(c.unreadByShop) || 0), 0);

    const totalBadge = computeUnreadBadgeCount({
      unreadNotifications,
      unreadMessages,
      activeAlerts: 0,
    });
    void syncNavigatorAppBadge(totalBadge, baseDocumentTitleRef.current);

    const handleResyncBadge = () => {
      void syncNavigatorAppBadge(totalBadge, baseDocumentTitleRef.current);
    };
    window.addEventListener('focus', handleResyncBadge);
    document.addEventListener('visibilitychange', handleResyncBadge);

    // Real-time OS alert when unread chat message counters increase
    if (conversations.length > 0 || convBaselineReadyRef.current) {
      const { alerts: messageAlerts, nextCounts } = collectNewlyArrivedMessageAlerts(
        prevConvUnreadRef.current,
        conversations,
        isSuperAdmin,
        convBaselineReadyRef.current
      );
      prevConvUnreadRef.current = nextCounts;
      if (!convBaselineReadyRef.current) {
        convBaselineReadyRef.current = true;
      } else {
        const chatAllowed = isSuperAdmin
          ? settings.notificationSettings?.chat !== false &&
            settings.notificationSettings?.osPushEnabled !== false
          : currentUser.notifyChat !== false;
        if (chatAllowed) {
          for (const msgAlert of messageAlerts.slice(0, 2)) {
            void showPwaOsAlert({
              id: `msg-${msgAlert.shopId}-${msgAlert.unreadCount}`,
              title: `New message · ${msgAlert.shopName}`,
              body: msgAlert.preview,
              tag: `omans-chat-${msgAlert.shopId}`,
              tab: 'messages',
              chatShopId: msgAlert.shopId,
              urgent: true,
            });
          }
        }
      }
    }

    if (notificationsHydrated) {
      const { newUnread, nextKnownIds } = collectNewlyArrivedNotifications(
        knownNotifIdsRef.current,
        notifications,
        notifBaselineReadyRef.current,
        { maxAgeMs: 60 * 60 * 1000 }
      );
      knownNotifIdsRef.current = nextKnownIds;

      if (!notifBaselineReadyRef.current) {
        notifBaselineReadyRef.current = true;
      } else {
        for (const notif of newUnread.slice(0, 3)) {
          if (!shouldSurfaceNotificationToUser(notif, currentUser)) continue;
          const delivery = isSuperAdmin
            ? evaluateNotificationDelivery(notif, settings.notificationSettings)
            : { showToast: true, showOsPush: true };
          if (!delivery.showToast && !delivery.showOsPush) continue;

          const destination = resolveNotificationDestination(notif, isSuperAdmin);
          const toastType = resolveNotificationToastType(notif);
          const isOrderNotif = notif.category === 'order';
          if (isOrderNotif && typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('omans:order-notification-arrived', {
                detail: { id: notif.id, orderId: notif.referenceId || null },
              })
            );
          }
          if (delivery.showToast) {
            notifyToast(toastType, notif.body || 'New update received', {
              title: notif.title || "Oman's Foods & Beverages",
              durationMs: 6000,
              notificationId: notif.id,
              bounce: isOrderNotif,
              onClick: () => {
                void markNotificationReadRef.current(notif.id);
                window.dispatchEvent(
                  new CustomEvent('omans:open-notification', {
                    detail: {
                      tab: destination.tab,
                      chatShopId: destination.chatShopId || null,
                      notificationId: notif.id,
                    },
                  })
                );
              },
            });
          }
          if (delivery.showOsPush) {
            void showPwaOsNotification(notif, isSuperAdmin, {
              urgent:
                isOrderNotif ||
                notif.category === 'inventory' ||
                notif.category === 'payment' ||
                toastType === 'warning' ||
                toastType === 'error',
            });
          }
        }
      }
    }

    return () => {
      window.removeEventListener('focus', handleResyncBadge);
      document.removeEventListener('visibilitychange', handleResyncBadge);
    };
  }, [
    authReady,
    firebaseUid,
    currentUser,
    pendingVerificationEmail,
    isSuperAdmin,
    notifications,
    notificationsHydrated,
    conversations,
    products,
    settings,
    notifyToast,
  ]);

  // Active Per-User Chat Messages Subcollection Listener (for Admin thread switching & explicit shop view)
  useEffect(() => {
    if (!firebaseUid || !activeConvSub || pendingVerificationEmail) return;
    if (!isSuperAdmin && activeConvSub !== firebaseUid) return;
    const msgRef = query(
      collection(db, 'users', activeConvSub, 'messages'),
      limit(150)
    );
    const key = `messages_${activeConvSub}`;
    const unsub = onSnapshot(
      msgRef,
      (snap) => {
        if (!snap.metadata.fromCache) {
          serverConfirmedRef.current[key] = true;
        }
        setMessagesByConversation((prev) => {
          const existing = prev[activeConvSub] ?? [];
          if (
            shouldPreserveHydratedRecordsOnCacheEmpty({
              snapEmpty: snap.empty,
              fromCache: snap.metadata.fromCache,
              hasServerConfirmed: Boolean(serverConfirmedRef.current[key]),
              currentCount: existing.length,
            })
          ) {
            return prev;
          }
          const msgs = snap.docs
            .map((d) => d.data() as ChatMessage)
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
          return { ...prev, [activeConvSub]: msgs };
        });
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, `users/${activeConvSub}/messages`)
    );
    return unsub;
  }, [firebaseUid, isSuperAdmin, activeConvSub, pendingVerificationEmail]);

  const productsByIdRef = useRef<Record<string, Product>>({});
  useEffect(() => {
    const rec: Record<string, Product> = {};
    products.forEach((p) => {
      rec[p.id] = p;
    });
    productsByIdRef.current = rec;
  }, [products]);

  const cartRef = useRef<CartItem[]>(cart);
  cartRef.current = cart;

  const settingsRef = useRef<SiteSettings>(settings);
  settingsRef.current = settings;

  const appendAudit = useCallback(
    async (action: string, entityType: string, details: string, entityId?: string) => {
      if (!currentUser) return;
      const log: AuditLog = stripUndefined({
        id: makeId('aud'),
        actorUid: currentUser.uid,
        actorName: currentUser.fullName,
        action,
        entityType,
        entityId,
        details,
        createdAt: new Date().toISOString(),
      });
      try {
        await setDoc(doc(db, 'auditLogs', log.id), log);
      } catch (err) {
        console.error('Audit log write error:', err);
      }
    },
    [currentUser]
  );

  // --- Auth Actions (Google + Email/Password) ---
  const signInWithGoogle = useCallback(async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const extraInfo = getAdditionalUserInfo(cred);
      let rawOAuthPic =
        extraInfo?.profile && typeof (extraInfo.profile as { picture?: unknown }).picture === 'string'
          ? String((extraInfo.profile as { picture?: string }).picture)
          : '';
      const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
      if (oauthCred?.accessToken && (!rawOAuthPic || rawOAuthPic !== cred.user.photoURL)) {
        try {
          const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${oauthCred.accessToken}` },
          });
          if (res.ok) {
            const info = (await res.json()) as { picture?: string };
            if (info?.picture) {
              rawOAuthPic = info.picture;
            }
          }
        } catch {
          // ignore OAuth userinfo fallback fetch error
        }
      }
      const detectedPhoto = extractGooglePhotoUrl(cred.user, rawOAuthPic, {
        preferFallback: Boolean(rawOAuthPic),
      });
      if (detectedPhoto) {
        latestOAuthPhotoRef.current = detectedPhoto;
        writeCachedGooglePhotoUrl(cred.user.uid, detectedPhoto);
        void cacheRemoteAvatarDataUrl(detectedPhoto, cred.user.uid);
        if (cred.user.photoURL !== detectedPhoto) {
          await updateProfile(cred.user, { photoURL: detectedPhoto }).catch(() => {});
        }
      }
      await bootstrapVerifiedUser(cred.user, detectedPhoto);
      notifyToast('success', 'Signed in with Google.');
    } catch (err) {
      const msg = formatAuthError(err);
      notifyToast('error', msg);
      throw new Error(msg);
    }
  }, [bootstrapVerifiedUser, notifyToast]);

  const syncGoogleProfilePhoto = useCallback(async () => {
    const fbUser = auth.currentUser;
    if (!fbUser || !currentUser) {
      notifyToast('error', 'Please sign in first.');
      return;
    }
    try {
      const hasGoogleProvider = fbUser.providerData?.some((p) => p?.providerId === 'google.com');
      const cred = hasGoogleProvider
        ? await reauthenticateWithPopup(fbUser, googleProvider)
        : await linkWithPopup(fbUser, googleProvider);
      const extraInfo = getAdditionalUserInfo(cred);
      let rawOAuthPic =
        extraInfo?.profile && typeof (extraInfo.profile as { picture?: unknown }).picture === 'string'
          ? String((extraInfo.profile as { picture?: string }).picture)
          : '';
      const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
      if (oauthCred?.accessToken) {
        try {
          const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${oauthCred.accessToken}` },
          });
          if (res.ok) {
            const info = (await res.json()) as { picture?: string };
            if (info?.picture) {
              rawOAuthPic = info.picture;
            }
          }
        } catch {
          // fallback to Firebase user/profile picture
        }
      }
      const detectedPhoto = extractGooglePhotoUrl(cred.user, rawOAuthPic, {
        preferFallback: Boolean(rawOAuthPic),
      });
      if (!detectedPhoto) {
        notifyToast('info', 'No Google profile photo is configured on this Google account.');
        return;
      }
      latestOAuthPhotoRef.current = detectedPhoto;
      writeCachedGooglePhotoUrl(fbUser.uid, detectedPhoto);
      void cacheRemoteAvatarDataUrl(detectedPhoto, fbUser.uid);
      if (cred.user.photoURL !== detectedPhoto) {
        await updateProfile(cred.user, { photoURL: detectedPhoto }).catch(() => {});
      }
      const now = new Date().toISOString();
      await updateDoc(doc(db, 'users', fbUser.uid), {
        avatarUrl: detectedPhoto,
        googlePhotoUrl: detectedPhoto,
        avatarCustomized: false,
        updatedAt: now,
      });
      setCurrentUser((prev) =>
        prev
          ? {
              ...prev,
              avatarUrl: detectedPhoto,
              googlePhotoUrl: detectedPhoto,
              avatarCustomized: false,
              updatedAt: now,
            }
          : prev
      );
      if (isSuperAdmin) {
        const nextSettings: SiteSettings = {
          ...settings,
          adminAvatarUrl: detectedPhoto,
          updatedAt: now,
        };
        await setDoc(doc(db, 'settings', 'site'), stripUndefined(nextSettings as unknown as Record<string, unknown>), { merge: true }).catch(() => {});
        setSettings(nextSettings);
      }
      notifyToast('success', 'Google profile photo synced.');
    } catch (err) {
      const msg = formatAuthError(err);
      notifyToast('error', msg);
    }
  }, [currentUser, isSuperAdmin, notifyToast, settings]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        const isPrimaryAdminEmail =
          (cred.user.email || email.trim()).toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
        if (isPrimaryAdminEmail && !cred.user.emailVerified) {
          setPendingVerificationEmail(cred.user.email || email.trim());
          notifyToast('info', 'Please verify your administrator email address to unlock the Admin Panel.');
        } else {
          await bootstrapVerifiedUser(cred.user);
          notifyToast('success', 'Signed in cleanly.');
        }
      } catch (err) {
        const msg = formatAuthError(err);
        notifyToast('error', msg);
        throw new Error(msg);
      }
    },
    [bootstrapVerifiedUser, notifyToast]
  );

  const signUpWithEmail = useCallback(
    async (fullName: string, email: string, password: string) => {
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (fullName.trim()) {
          await updateProfile(cred.user, { displayName: fullName.trim() });
        }
        const isPrimaryAdminEmail =
          (cred.user.email || email.trim()).toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
        if (isPrimaryAdminEmail) {
          await sendEmailVerification(cred.user);
          setPendingVerificationEmail(cred.user.email || email.trim());
          notifyToast('success', 'Admin account created! Check your inbox for the verification link.');
        } else {
          await bootstrapVerifiedUser(cred.user);
          notifyToast('success', 'Account created! Complete your shop details to start ordering.');
        }
      } catch (err) {
        const msg = formatAuthError(err);
        notifyToast('error', msg);
        throw new Error(msg);
      }
    },
    [bootstrapVerifiedUser, notifyToast]
  );

  const sendPasswordReset = useCallback(
    async (email: string) => {
      try {
        await sendPasswordResetEmail(auth, email.trim());
        notifyToast('success', 'Password reset email sent. Check your inbox.');
      } catch (err) {
        const msg = formatAuthError(err);
        notifyToast('error', msg);
        throw new Error(msg);
      }
    },
    [notifyToast]
  );

  const resendVerificationEmail = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) return;
    try {
      await sendEmailVerification(user);
      notifyToast('success', 'Verification link re-sent. Please check your inbox and spam folder.');
    } catch (err) {
      notifyToast('error', formatAuthError(err));
    }
  }, [notifyToast]);

  const refreshEmailVerification = useCallback(async (): Promise<boolean> => {
    const user = auth.currentUser;
    if (!user) return false;
    try {
      await user.reload();
      await user.getIdToken(true);
      if (user.emailVerified) {
        await bootstrapVerifiedUser(user);
        notifyToast('success', 'Email verified! Loading your workspace.');
        return true;
      }
      notifyToast('info', 'Email is not verified yet. Please click the link in your inbox first.');
      return false;
    } catch (err) {
      notifyToast('error', formatAuthError(err));
      return false;
    }
  }, [bootstrapVerifiedUser, notifyToast]);

  const logout = useCallback(async () => {
    await signOut(auth);
    clearSessionState();
    notifyToast('info', 'Signed out cleanly.');
  }, [clearSessionState, notifyToast]);

  const completeShopProfile = useCallback(
    async (profileData: Partial<UserProfile>) => {
      if (!currentUser) return;
      const now = new Date().toISOString();
      const safeFullName = (profileData.fullName ?? currentUser.fullName ?? '').trim() || currentUser.fullName || 'Account User';
      const avatarState = resolveProfileAvatarSaveState({
        currentAvatarUrl: currentUser.avatarUrl,
        currentGooglePhotoUrl: currentUser.googlePhotoUrl,
        currentAvatarCustomized: currentUser.avatarCustomized,
        incomingAvatarUrl: profileData.avatarUrl,
        incomingGooglePhotoUrl: profileData.googlePhotoUrl,
        incomingAvatarCustomized: profileData.avatarCustomized,
        authGooglePhotoUrl: extractGooglePhotoUrl(
          auth.currentUser,
          latestOAuthPhotoRef.current || readCachedGooglePhotoUrl(currentUser.uid)
        ),
      });
      const nextAvatarUrl = avatarState.avatarUrl;
      const googlePhoto = avatarState.googlePhotoUrl;
      const avatarCustomized = avatarState.avatarCustomized;

      const updated: UserProfile = {
        ...currentUser,
        ...profileData,
        fullName: safeFullName,
        avatarUrl: nextAvatarUrl,
        googlePhotoUrl: googlePhoto,
        avatarCustomized,
        profileComplete: true,
        updatedAt: now,
      };
      try {
        await updateDoc(doc(db, 'users', currentUser.uid), {
          fullName: safeFullName,
          shopName: (updated.shopName || '').trim(),
          ownerName: (updated.ownerName || safeFullName).trim(),
          phone: (updated.phone || '').trim(),
          contactPerson: (updated.contactPerson || safeFullName).trim(),
          shopAddress: (updated.shopAddress || '').trim(),
          deliveryAddress: (updated.deliveryAddress || '').trim(),
          deliveryLat: updated.deliveryLat ?? settings.depotLat ?? DEFAULT_MAP_COORDS.lat,
          deliveryLng: updated.deliveryLng ?? settings.depotLng ?? DEFAULT_MAP_COORDS.lng,
          gstNumber: (updated.gstNumber || '').trim(),
          businessReg: (updated.businessReg || '').trim(),
          avatarUrl: nextAvatarUrl,
          googlePhotoUrl: googlePhoto,
          avatarCustomized,
          profileComplete: true,
          notifyOrders: updated.notifyOrders ?? true,
          notifyPayments: updated.notifyPayments ?? true,
          notifyChat: updated.notifyChat ?? true,
          updatedAt: now,
        });
        setCurrentUser(updated);
        if (isSuperAdmin) {
          const syncedSettings: SiteSettings = {
            ...settings,
            adminDisplayName: safeFullName,
            adminAvatarUrl: (updated.avatarUrl || '').trim(),
            adminTitle: (updated.businessTitle || 'Super Administrator').trim().slice(0, 64),
            updatedAt: now,
          };
          try {
            await setDoc(
              doc(db, 'settings', 'site'),
              stripUndefined(syncedSettings as unknown as Record<string, unknown>),
              { merge: true }
            );
            setSettings(syncedSettings);
          } catch {
            // Non-blocking public admin profile sync
          }
        }
        if (auth.currentUser && safeFullName && auth.currentUser.displayName !== safeFullName) {
          try {
            await updateProfile(auth.currentUser, { displayName: safeFullName });
          } catch {
            // Non-blocking Firebase Auth display name sync
          }
        }
        notifyToast('success', 'Profile details and map location saved.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.uid}`);
      }
    },
    [currentUser, isSuperAdmin, notifyToast, settings]
  );

  // Mirror Super Admin's existing avatar/name & default Cochin depot to public settings/site once hydrated
  const adminMirrorSyncedRef = useRef<string>('');
  useEffect(() => {
    if (!settingsHydrated || !authReady || !isSuperAdmin || !currentUser || pendingVerificationEmail) {
      return;
    }
    const desiredName = (currentUser.fullName || '').trim();
    const desiredAvatar = resolveEffectiveAvatarUrl(
      currentUser,
      extractGooglePhotoUrl(
        auth.currentUser,
        latestOAuthPhotoRef.current || readCachedGooglePhotoUrl(currentUser.uid),
        { preferFallback: Boolean(latestOAuthPhotoRef.current) }
      )
    );
    const desiredTitle = (currentUser.businessTitle || 'Super Administrator').trim().slice(0, 64);
    const needsDepotMigration = legacyDepotNeedsMigrationRef.current;
    const needsSync =
      needsDepotMigration ||
      (desiredName && (settings.adminDisplayName || '') !== desiredName) ||
      (desiredAvatar && desiredAvatar !== (settings.adminAvatarUrl || '')) ||
      (desiredTitle && (settings.adminTitle || '') !== desiredTitle);
    const sig = `${desiredName}|${desiredAvatar.slice(0, 48)}|${desiredAvatar.length}|${desiredTitle}|${settings.adminAvatarUrl || ''}|${needsDepotMigration ? 'm' : 'ok'}`;
    if (!needsSync || adminMirrorSyncedRef.current === sig) {
      return;
    }
    adminMirrorSyncedRef.current = sig;
    const next: SiteSettings = {
      ...settings,
      adminDisplayName: desiredName || settings.adminDisplayName || 'Super Administrator',
      adminAvatarUrl: desiredAvatar || settings.adminAvatarUrl || '',
      adminTitle: desiredTitle,
      businessAddress: settings.businessAddress || DEFAULT_DEPOT_ADDRESS,
      depotLat: settings.depotLat ?? DEFAULT_MAP_COORDS.lat,
      depotLng: settings.depotLng ?? DEFAULT_MAP_COORDS.lng,
      updatedAt: new Date().toISOString(),
    };
    legacyDepotNeedsMigrationRef.current = false;
    void setDoc(
      doc(db, 'settings', 'site'),
      stripUndefined(next as unknown as Record<string, unknown>),
      { merge: true }
    )
      .then(() => setSettings(next))
      .catch(() => {
        // Ignore transient sync error; next profile save will retry
      });
  }, [settingsHydrated, authReady, isSuperAdmin, currentUser, pendingVerificationEmail, settings]);

  // --- Per-User Persisted Cart (/users/{uid}/cart/{productId}); guest browsing stays strictly unsaved ---
  const setTemporaryGuestCart = (next: CartItem[]) => {
    setCart(next);
  };

  const addToCart = useCallback(
    (productId: string, qty = 1) => {
      primeAudioContext();
      const prod = productsByIdRef.current[productId];
      if (!prod || prod.archived || !prod.enabled) {
        notifyToast('error', 'This product is currently unavailable.');
        return;
      }
      const enforceStock = isStorefrontStockEnforced(settingsRef.current);
      if (enforceStock && prod.availableStock <= 0) {
        notifyToast('error', 'This product is currently out of stock.');
        return;
      }
      const existing = cartRef.current.find((i) => i.productId === productId);
      const maxAllowed = enforceStock ? prod.availableStock : MAX_UNRESTRICTED_ORDER_QTY;
      const nextQty = Math.min(maxAllowed, Math.max(1, (existing?.quantity ?? 0) + Math.max(1, Math.floor(qty))));
      const nextCart = existing
        ? cartRef.current.map((i) => (i.productId === productId ? { ...i, quantity: nextQty } : i))
        : [...cartRef.current, { productId, quantity: nextQty }];
      if (!firebaseUid) {
        setTemporaryGuestCart(nextCart);
        playCartAddSound();
        notifyToast('info', `Added ${prod.name} temporarily — sign in to save your data and place orders.`);
        return;
      }
      cartRef.current = nextCart;
      setCart(nextCart);
      const now = new Date().toISOString();
      setDoc(doc(db, 'users', firebaseUid, 'cart', productId), {
        productId,
        quantity: nextQty,
        updatedAt: now,
      }).catch((err) =>
        handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUid}/cart/${productId}`)
      );
      playCartAddSound();
      notifyToast('success', `Added ${prod.name} to cart.`);
    },
    [firebaseUid, notifyToast]
  );

  const updateCartQty = useCallback(
    (productId: string, qty: number) => {
      const enforceStock = isStorefrontStockEnforced(settingsRef.current);
      const prod = productsByIdRef.current[productId];
      const normalized = Math.floor(qty);
      if (!firebaseUid) {
        if (normalized <= 0 || (enforceStock && prod && prod.availableStock <= 0)) {
          setTemporaryGuestCart(cartRef.current.filter((i) => i.productId !== productId));
          return;
        }
        const maxAllowed = prod ? (enforceStock ? prod.availableStock : MAX_UNRESTRICTED_ORDER_QTY) : MAX_UNRESTRICTED_ORDER_QTY;
        const capped = Math.max(1, Math.min(maxAllowed, normalized));
        setTemporaryGuestCart(
          cartRef.current.map((i) => (i.productId === productId ? { ...i, quantity: capped } : i))
        );
        return;
      }
      if (normalized <= 0 || (enforceStock && prod && prod.availableStock <= 0)) {
        const nextCart = cartRef.current.filter((i) => i.productId !== productId);
        cartRef.current = nextCart;
        setCart(nextCart);
        deleteDoc(doc(db, 'users', firebaseUid, 'cart', productId)).catch((err) =>
          handleFirestoreError(err, OperationType.DELETE, `users/${firebaseUid}/cart/${productId}`)
        );
        return;
      }
      const maxAllowed = prod ? (enforceStock ? prod.availableStock : MAX_UNRESTRICTED_ORDER_QTY) : MAX_UNRESTRICTED_ORDER_QTY;
      const capped = Math.max(1, Math.min(maxAllowed, normalized));
      const existing = cartRef.current.find((i) => i.productId === productId);
      const nextCart = existing
        ? cartRef.current.map((i) => (i.productId === productId ? { ...i, quantity: capped } : i))
        : [...cartRef.current, { productId, quantity: capped }];
      cartRef.current = nextCart;
      setCart(nextCart);
      setDoc(doc(db, 'users', firebaseUid, 'cart', productId), {
        productId,
        quantity: capped,
        updatedAt: new Date().toISOString(),
      }).catch((err) =>
        handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUid}/cart/${productId}`)
      );
    },
    [firebaseUid]
  );

  const removeFromCart = useCallback(
    (productId: string) => {
      if (!firebaseUid) {
        setTemporaryGuestCart(cartRef.current.filter((i) => i.productId !== productId));
        return;
      }
      const nextCart = cartRef.current.filter((i) => i.productId !== productId);
      cartRef.current = nextCart;
      setCart(nextCart);
      deleteDoc(doc(db, 'users', firebaseUid, 'cart', productId)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, `users/${firebaseUid}/cart/${productId}`)
      );
    },
    [firebaseUid]
  );

  const clearCart = useCallback(() => {
    if (!firebaseUid) {
      setTemporaryGuestCart([]);
      return;
    }
    if (cartRef.current.length === 0) return;
    const prevCart = [...cartRef.current];
    cartRef.current = [];
    setCart([]);
    const batch = writeBatch(db);
    prevCart.forEach((item) => {
      batch.delete(doc(db, 'users', firebaseUid, 'cart', item.productId));
    });
    batch.commit().catch((err) =>
      handleFirestoreError(err, OperationType.DELETE, `users/${firebaseUid}/cart`)
    );
  }, [firebaseUid]);

  const saveShoppingList = useCallback(
    async (name: string, items: CartItem[]) => {
      if (!currentUser || !firebaseUid) return;
      const cleanName = name.trim().slice(0, 60);
      if (!cleanName || items.length === 0) return;
      const now = new Date().toISOString();
      const existingLists = currentUser.savedLists ?? [];
      const newEntry = {
        id: makeId('list'),
        name: cleanName,
        items: items.map((i) => ({ productId: i.productId, quantity: Math.max(1, Math.floor(i.quantity)) })),
        createdAt: now,
      };
      const nextLists = [newEntry, ...existingLists].slice(0, 15);
      try {
        await updateDoc(doc(db, 'users', firebaseUid), {
          savedLists: nextLists,
          updatedAt: now,
        });
        setCurrentUser((prev) =>
          prev ? { ...prev, savedLists: nextLists, updatedAt: now } : prev
        );
        notifyToast('success', `Saved reorder template "${cleanName}".`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUid}`);
      }
    },
    [currentUser, firebaseUid, notifyToast]
  );

  const updateShoppingList = useCallback(
    async (listId: string, name: string, items?: CartItem[]) => {
      if (!currentUser || !firebaseUid) return;
      const cleanName = name.trim().slice(0, 60);
      if (!cleanName) return;
      const now = new Date().toISOString();
      const nextLists = (currentUser.savedLists ?? []).map((l) => {
        if (l.id !== listId) return l;
        return {
          ...l,
          name: cleanName,
          items: items
            ? items
                .filter((i) => i.quantity > 0)
                .map((i) => ({ productId: i.productId, quantity: Math.max(1, Math.floor(i.quantity)) }))
            : l.items,
        };
      });
      try {
        await updateDoc(doc(db, 'users', firebaseUid), {
          savedLists: nextLists,
          updatedAt: now,
        });
        setCurrentUser((prev) =>
          prev ? { ...prev, savedLists: nextLists, updatedAt: now } : prev
        );
        notifyToast('success', `Updated saved list "${cleanName}".`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUid}`);
      }
    },
    [currentUser, firebaseUid, notifyToast]
  );

  const deleteShoppingList = useCallback(
    async (listId: string) => {
      if (!currentUser || !firebaseUid) return;
      const now = new Date().toISOString();
      const nextLists = (currentUser.savedLists ?? []).filter((l) => l.id !== listId);
      try {
        await updateDoc(doc(db, 'users', firebaseUid), {
          savedLists: nextLists,
          updatedAt: now,
        });
        setCurrentUser((prev) =>
          prev ? { ...prev, savedLists: nextLists, updatedAt: now } : prev
        );
        notifyToast('info', 'Removed saved reorder template.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUid}`);
      }
    },
    [currentUser, firebaseUid, notifyToast]
  );

  // --- Order Placement (Transaction-Safe Stock Reservation into /users/{uid}/orders) ---
  const placeOrder = useCallback(
    async (params: {
      deliveryAddress: string;
      deliveryLat?: number;
      deliveryLng?: number;
      notes?: string;
      itemsOverride?: CartItem[];
    }): Promise<Order> => {
      if (!currentUser) throw new Error('Please sign in first.');
      if (!isSuperAdmin && currentUser.accountStatus !== 'active') {
        throw new Error('Your shop account is not active. Please contact the administrator.');
      }
      const targetItems = params.itemsOverride ?? cart;
      if (targetItems.length === 0) throw new Error('Your cart is empty.');

      // Prime audio synchronously before entering async Firestore transaction
      primeAudioContext();

      const now = new Date().toISOString();
      const orderId = makeId('ord');
      const orderNumber = `ORD-${Math.floor(1050 + Math.random() * 8900)}`;

      try {
        let reservedAnyStock = false;
        const createdOrder = await runTransaction(db, async (tx) => {
          const siteSnap = await tx.get(doc(db, 'settings', 'site'));
          const liveSettings = siteSnap.exists()
            ? (siteSnap.data() as Partial<SiteSettings>)
            : settingsRef.current;
          const liveEnforceStock = isStorefrontStockEnforced(liveSettings);

          const loadedProducts: Record<string, Product> = {};
          for (const ci of targetItems) {
            const pRef = doc(db, 'products', ci.productId);
            const snap = await tx.get(pRef);
            if (!snap.exists()) throw new Error('Product no longer exists.');
            loadedProducts[ci.productId] = snap.data() as Product;
          }

          const built = buildOrderLineItems(targetItems, loadedProducts, currentUser);
          for (const ci of targetItems) {
            const res = reserveProductStock(loadedProducts[ci.productId], ci.quantity, {
              enforceStock: liveEnforceStock,
            });
            if (res.reservedDelta > 0) {
              reservedAnyStock = true;
              tx.update(doc(db, 'products', ci.productId), {
                availableStock: res.updatedProduct.availableStock,
                reservedStock: res.updatedProduct.reservedStock,
                updatedAt: now,
              });
            }
          }

          const newOrder: Order = {
            id: orderId,
            orderNumber,
            shopId: currentUser.uid,
            shopName: currentUser.shopName || currentUser.fullName,
            shopPhone: currentUser.phone || '',
            deliveryAddress: params.deliveryAddress,
            deliveryLat: params.deliveryLat ?? currentUser.deliveryLat ?? settings.depotLat ?? DEFAULT_MAP_COORDS.lat,
            deliveryLng: params.deliveryLng ?? currentUser.deliveryLng ?? settings.depotLng ?? DEFAULT_MAP_COORDS.lng,
            status: 'Pending',
            items: built.items,
            subtotal: built.subtotal,
            discountTotal: built.discountTotal,
            deliveryCharge: 0,
            grandTotal: built.grandTotal,
            costOfGoods: built.costOfGoods,
            cashReceived: 0,
            outstandingBalance: built.grandTotal,
            paymentStatus: 'Unpaid',
            notes: params.notes || '',
            statusHistory: [{ status: 'Pending', timestamp: now, actor: currentUser.fullName }],
            createdAt: now,
            updatedAt: now,
          };

          tx.set(doc(db, 'users', currentUser.uid, 'orders', orderId), newOrder);
          tx.set(doc(db, 'adminOrders', orderId), newOrder);

          const notifId = makeId('notif');
          tx.set(doc(db, 'adminNotifications', notifId), {
            id: notifId,
            recipientUid: 'super_admin',
            recipientRole: 'super_admin',
            title: `New Order ${orderNumber}`,
            body: `${newOrder.shopName} submitted order ${orderNumber} (${settings.currencySymbol}${newOrder.grandTotal.toLocaleString('en-IN')}).`,
            category: 'order',
            referenceId: orderId,
            read: false,
            createdAt: now,
          });
          return newOrder;
        });

        if (!params.itemsOverride) {
          clearCart();
        }
        playCheckoutSuccessSound();
        notifyToast(
          'success',
          reservedAnyStock
            ? `Order ${orderNumber} submitted and inventory reserved.`
            : `Order ${orderNumber} submitted.`
        );
        return createdOrder;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Order placement failed.';
        notifyToast('error', msg);
        throw err;
      }
    },
    [cart, clearCart, currentUser, settings.currencySymbol, notifyToast]
  );

  const updatePendingOrder = useCallback(
    async (
      orderId: string,
      updates: {
        items?: CartItem[];
        notes?: string;
        deliveryAddress?: string;
        deliveryLat?: number;
        deliveryLng?: number;
        cancel?: boolean;
      }
    ) => {
      if (!currentUser) return;
      const order = orders.find((o) => o.id === orderId);
      if (!order) return;
      if (!isSuperAdmin && !canShopEditOrCancelOrder(order.status)) {
        notifyToast('error', 'Approved orders cannot be directly modified. Submit an amendment request.');
        return;
      }
      const now = new Date().toISOString();
      const orderRef = doc(db, 'users', order.shopId, 'orders', orderId);
      const adminOrderRef = doc(db, 'adminOrders', orderId);

      if (updates.cancel) {
        try {
          await runTransaction(db, async (tx) => {
            for (const line of order.items) {
              const pRef = doc(db, 'products', line.productId);
              const snap = await tx.get(pRef);
              if (snap.exists()) {
                const released = releaseReservedStock(snap.data() as Product, line.quantity);
                tx.update(pRef, {
                  availableStock: released.availableStock,
                  reservedStock: released.reservedStock,
                  updatedAt: now,
                });
              }
            }
            const cancelPatch = {
              status: 'Cancelled' as OrderStatus,
              outstandingBalance: 0,
              statusHistory: [
                ...order.statusHistory,
                { status: 'Cancelled' as OrderStatus, timestamp: now, actor: currentUser.fullName, note: 'Cancelled before approval' },
              ],
              updatedAt: now,
            };
            tx.update(orderRef, cancelPatch);
            tx.update(adminOrderRef, cancelPatch);
          });
          notifyToast('info', `Order ${order.orderNumber} cancelled and reserved stock released.`);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${order.shopId}/orders/${orderId}`);
        }
        return;
      }

      const patch: Record<string, unknown> = { updatedAt: now };
      if (updates.notes !== undefined) patch.notes = updates.notes;
      if (updates.deliveryAddress !== undefined && updates.deliveryAddress.trim()) {
        patch.deliveryAddress = updates.deliveryAddress.trim();
      }
      if (typeof updates.deliveryLat === 'number' && Number.isFinite(updates.deliveryLat)) {
        patch.deliveryLat = updates.deliveryLat;
      }
      if (typeof updates.deliveryLng === 'number' && Number.isFinite(updates.deliveryLng)) {
        patch.deliveryLng = updates.deliveryLng;
      }

      if (Object.keys(patch).length > 1) {
        try {
          const batch = writeBatch(db);
          batch.update(orderRef, patch);
          batch.update(adminOrderRef, patch);
          await batch.commit();
          notifyToast('success', 'Pending order delivery details updated.');
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${order.shopId}/orders/${orderId}`);
        }
      }
    },
    [currentUser, isSuperAdmin, notifyToast, orders]
  );

  const requestOrderAmendment = useCallback(
    async (orderId: string, note: string) => {
      if (!currentUser) return;
      const order = orders.find((o) => o.id === orderId);
      if (!order || !canShopRequestAmendment(order.status)) {
        notifyToast('error', 'Amendment request is not available for this order stage.');
        return;
      }
      const now = new Date().toISOString();
      const nextHistory = [
        ...order.statusHistory,
        { status: 'Amendment Requested' as OrderStatus, timestamp: now, actor: currentUser.fullName, note },
      ];
      try {
        const batch = writeBatch(db);
        const amendPatch = {
          status: 'Amendment Requested',
          amendmentNote: note,
          statusHistory: nextHistory,
          updatedAt: now,
        };
        batch.update(doc(db, 'users', order.shopId, 'orders', orderId), amendPatch);
        batch.update(doc(db, 'adminOrders', orderId), amendPatch);
        const notifId = makeId('notif');
        batch.set(doc(db, 'adminNotifications', notifId), {
          id: notifId,
          recipientUid: 'super_admin',
          recipientRole: 'super_admin',
          title: `Amendment Requested: ${order.orderNumber}`,
          body: `${order.shopName}: ${note}`,
          category: 'order',
          referenceId: orderId,
          read: false,
          createdAt: now,
        });
        await batch.commit();
        notifyToast('success', `Amendment request submitted for ${order.orderNumber}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${order.shopId}/orders/${orderId}`);
      }
    },
    [currentUser, notifyToast, orders]
  );

  const adminUpdateOrderStatus = useCallback(
    async (
      orderId: string,
      nextStatus: OrderStatus,
      note?: string,
      extra?: { driverName?: string; routeId?: string; recipientName?: string }
    ) => {
      if (!isSuperAdmin || !currentUser) return;
      const order = orders.find((o) => o.id === orderId);
      if (!order) return;

      const now = new Date().toISOString();
      const {
        wasRecognized,
        isNowApproved,
        isNowDelivered,
        isNowRejectedOrCancelled,
        isNowReturned,
        clearsOutstanding,
      } = computeOrderStatusTransitionFlags(order.status, nextStatus, order.statusHistory);

      const nextHistory = [
        ...order.statusHistory,
        stripUndefined({ status: nextStatus, timestamp: now, actor: currentUser.fullName, note }),
      ];

      const nextOrder: Order = stripUndefined({
        ...order,
        status: nextStatus,
        rejectionReason: nextStatus === 'Rejected' ? note || 'Rejected by administrator' : order.rejectionReason,
        outstandingBalance: clearsOutstanding ? 0 : order.outstandingBalance,
        driverName: extra?.driverName ?? order.driverName,
        routeId: extra?.routeId ?? order.routeId,
        deliveryProof:
          nextStatus === 'Delivered'
            ? stripUndefined({
                recipientName: extra?.recipientName?.trim() || order.shopName,
                deliveredAt: now,
                remarks: note,
              })
            : order.deliveryProof,
        statusHistory: nextHistory,
        updatedAt: now,
      });

      const shopNotif: AppNotification = {
        id: makeId('notif'),
        recipientUid: order.shopId,
        recipientRole: 'shop',
        title: `Order ${order.orderNumber}: ${nextStatus}`,
        body: note
          ? `${order.orderNumber} is now ${nextStatus}. ${note}`
          : `Your order ${order.orderNumber} moved to ${nextStatus}.`,
        category: 'order',
        referenceId: orderId,
        read: false,
        createdAt: now,
      };

      const ledgerEntry: ShopLedgerEntry | null = isNowApproved
        ? {
            id: makeId('led'),
            shopId: order.shopId,
            shopName: order.shopName,
            entryType: 'order_debit',
            referenceId: order.orderNumber,
            description: `Approved Wholesale Order ${order.orderNumber}`,
            debit: order.grandTotal,
            credit: 0,
            createdAt: now,
          }
        : isNowReturned
        ? {
            id: makeId('led'),
            shopId: order.shopId,
            shopName: order.shopName,
            entryType: 'return_adjustment',
            referenceId: order.orderNumber,
            description: `Return Credit for ${order.orderNumber}`,
            debit: 0,
            credit: order.grandTotal,
            createdAt: now,
          }
        : wasRecognized && isNowRejectedOrCancelled
        ? {
            id: makeId('led'),
            shopId: order.shopId,
            shopName: order.shopName,
            entryType: 'return_adjustment',
            referenceId: order.orderNumber,
            description: `Cancelled Order Reversal ${order.orderNumber}`,
            debit: 0,
            credit: order.grandTotal,
            createdAt: now,
          }
        : null;

      try {
        await runTransaction(db, async (tx) => {
          // Firestore requires ALL reads to execute BEFORE ANY writes in a transaction.
          const productUpdates: {
            ref: ReturnType<typeof doc>;
            availableStock: number;
            reservedStock: number;
            returnedStock: number;
          }[] = [];

          if (isNowRejectedOrCancelled || isNowDelivered || isNowReturned) {
            // Aggregate quantities per productId in case an order has duplicate product lines
            const qtyByProductId = new Map<string, number>();
            for (const line of order.items) {
              const qty = Math.max(0, Number(line.quantity) || 0);
              if (!line.productId || qty <= 0) continue;
              qtyByProductId.set(line.productId, (qtyByProductId.get(line.productId) || 0) + qty);
            }

            // 1. Read all product documents first
            const reads = await Promise.all(
              Array.from(qtyByProductId.entries()).map(async ([productId, qty]) => {
                const pRef = doc(db, 'products', productId);
                const snap = await tx.get(pRef);
                return { pRef, snap, qty };
              })
            );

            // 2. Compute safe stock transitions in memory
            for (const { pRef, snap, qty } of reads) {
              if (!snap.exists()) continue;
              const prod = snap.data() as Product;
              let updatedProd = prod;
              if (isNowRejectedOrCancelled) {
                updatedProd = releaseReservedStock(prod, qty);
              } else if (isNowDelivered) {
                if (prod.reservedStock >= qty) {
                  updatedProd = deductReservedStock(prod, qty);
                } else {
                  const shortfall = qty - Math.max(0, prod.reservedStock);
                  updatedProd = {
                    ...prod,
                    reservedStock: 0,
                    availableStock: Math.max(0, prod.availableStock - shortfall),
                  };
                }
              } else if (isNowReturned) {
                updatedProd = applyReturnToStock(prod, qty, true);
              }
              productUpdates.push({
                ref: pRef,
                availableStock: Math.max(0, updatedProd.availableStock),
                reservedStock: Math.max(0, updatedProd.reservedStock),
                returnedStock: Math.max(0, updatedProd.returnedStock ?? 0),
              });
            }
          }

          // 3. Perform all writes only after all reads have completed
          for (const upd of productUpdates) {
            tx.update(upd.ref, {
              availableStock: upd.availableStock,
              reservedStock: upd.reservedStock,
              returnedStock: upd.returnedStock,
              updatedAt: now,
            });
          }

          tx.set(doc(db, 'users', order.shopId, 'orders', orderId), nextOrder);
          tx.set(doc(db, 'adminOrders', orderId), nextOrder);
          if (ledgerEntry) {
            tx.set(doc(db, 'users', order.shopId, 'ledgers', ledgerEntry.id), ledgerEntry);
          }
          tx.set(doc(db, 'users', order.shopId, 'notifications', shopNotif.id), shopNotif);
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${order.shopId}/orders/${orderId}`);
        return;
      }

      await appendAudit(`ORDER_${nextStatus.toUpperCase()}`, 'Order', `${order.orderNumber} -> ${nextStatus}`, orderId);
      notifyToast('success', `Order ${order.orderNumber} updated to ${nextStatus}.`);
    },
    [appendAudit, currentUser, isSuperAdmin, notifyToast, orders]
  );

  // --- Single-RCP Order Cash Received (replaces previous total & appends history on one RCP) ---
  const updateOrderCashReceived = useCallback(
    async (params: {
      shopId: string;
      orderId: string;
      totalCashReceived: number;
      method: PaymentMethod;
      collectedBy?: string;
      notes?: string;
      idempotencyKey?: string;
    }): Promise<boolean> => {
      if (!isSuperAdmin || !currentUser) return false;
      const order = orders.find((o) => o.id === params.orderId);
      if (!order) {
        notifyToast('error', 'Order record not found.');
        return false;
      }

      const prevReceived = roundMoney(Math.min(order.grandTotal, Math.max(0, Number(order.cashReceived) || 0)));
      let updatedOrderPatch: {
        cashReceived: number;
        outstandingBalance: number;
        paymentStatus: 'Unpaid' | 'Partial' | 'Paid';
        delta: number;
      };
      try {
        updatedOrderPatch = setOrderCashReceived(order, params.totalCashReceived);
      } catch (err) {
        notifyToast('error', err instanceof Error ? err.message : 'Invalid cash received amount.');
        return false;
      }

      if (Math.abs(updatedOrderPatch.delta) <= 0.009) {
        notifyToast('info', 'Cash received is already set to this amount.');
        return false;
      }

      if (params.idempotencyKey && hasDuplicateIdempotencyKey(payments, params.idempotencyKey)) {
        notifyToast('info', 'Payment update already recorded (duplicate prevented).');
        return false;
      }

      const shop = users.find((u) => u.uid === params.shopId);
      const shopDisplayName = shop?.shopName || shop?.fullName || order.shopName || 'Shop';
      const now = new Date().toISOString();
      const autoNote = `Cash updated from ${settings.currencySymbol}${prevReceived.toLocaleString('en-IN')} to ${settings.currencySymbol}${updatedOrderPatch.cashReceived.toLocaleString('en-IN')}`;
      const historyNote = params.notes?.trim() ? params.notes.trim() : autoNote;

      const singleState = buildSingleOrderPaymentState({
        existingPayments: payments,
        orderId: order.id,
        orderNumber: order.orderNumber,
        shopId: params.shopId,
        shopName: shopDisplayName,
        orderTotal: roundMoney(order.grandTotal),
        items: buildPaymentRecordItems(order.items),
        prevReceived,
        nextTotal: updatedOrderPatch.cashReceived,
        method: params.method,
        collectedBy: params.collectedBy?.trim() || currentUser.fullName,
        notes: historyNote,
        idempotencyKey: params.idempotencyKey,
        now,
        makeId,
        makeReceiptNumber: () => `RCP-${Math.floor(5100 + Math.random() * 4800)}`,
      });

      const { paymentDoc, receiptNumber, duplicatePaymentsToDelete, collectionState } = singleState;

      const nextOrderDoc: Order = stripUndefined({
        ...order,
        cashReceived: updatedOrderPatch.cashReceived,
        outstandingBalance: updatedOrderPatch.outstandingBalance,
        paymentStatus: updatedOrderPatch.paymentStatus,
        updatedAt: now,
      });

      try {
        const batch = writeBatch(db);
        // Upsert the single canonical RCP document (preserves original receiptNumber & cashHistory)
        batch.set(doc(db, 'users', params.shopId, 'payments', paymentDoc.id), paymentDoc);

        // Merge away any legacy duplicate RCP docs for this same order
        const duplicateReceiptNumbers = new Set<string>();
        for (const dup of duplicatePaymentsToDelete) {
          duplicateReceiptNumbers.add(dup.receiptNumber);
          batch.delete(doc(db, 'users', params.shopId, 'payments', dup.id));
        }

        // Remove cash_credit ledger rows tied to deleted legacy duplicate receipt numbers
        if (duplicateReceiptNumbers.size > 0) {
          shopLedgers
            .filter(
              (l) =>
                l.shopId === params.shopId &&
                l.entryType === 'cash_credit' &&
                l.referenceId &&
                duplicateReceiptNumbers.has(l.referenceId) &&
                l.referenceId !== receiptNumber
            )
            .forEach((l) => batch.delete(doc(db, 'users', params.shopId, 'ledgers', l.id)));
        }

        // Keep exactly one cash_credit ledger entry synchronized with this order's single RCP
        const matchingLedgers = shopLedgers.filter(
          (l) =>
            l.shopId === params.shopId &&
            l.entryType === 'cash_credit' &&
            l.referenceId === receiptNumber
        );
        const ledgerDescription = `Cash Received ${settings.currencySymbol}${updatedOrderPatch.cashReceived} (${receiptNumber}) for ${order.orderNumber} (${collectionState.status})`;
        if (matchingLedgers.length > 0) {
          batch.set(doc(db, 'users', params.shopId, 'ledgers', matchingLedgers[0].id), {
            ...matchingLedgers[0],
            description: ledgerDescription,
            debit: 0,
            credit: updatedOrderPatch.cashReceived,
          });
          matchingLedgers.slice(1).forEach((extra) => {
            batch.delete(doc(db, 'users', params.shopId, 'ledgers', extra.id));
          });
        } else if (updatedOrderPatch.cashReceived > 0) {
          const ledgerEntry: ShopLedgerEntry = {
            id: makeId('led'),
            shopId: params.shopId,
            shopName: shopDisplayName,
            entryType: 'cash_credit',
            referenceId: receiptNumber,
            description: ledgerDescription,
            debit: 0,
            credit: updatedOrderPatch.cashReceived,
            createdAt: now,
          };
          batch.set(doc(db, 'users', params.shopId, 'ledgers', ledgerEntry.id), ledgerEntry);
        }

        const shopNotif: AppNotification = {
          id: makeId('notif'),
          recipientUid: params.shopId,
          recipientRole: 'shop',
          title: `Payment ${collectionState.status} (${order.orderNumber})`,
          body: collectionState.isFullyConfirmed
            ? `Total cash received for ${order.orderNumber} (${receiptNumber}) updated to ${settings.currencySymbol}${updatedOrderPatch.cashReceived.toLocaleString('en-IN')}. Order is now Completed.`
            : `Total cash received for ${order.orderNumber} (${receiptNumber}) updated to ${settings.currencySymbol}${updatedOrderPatch.cashReceived.toLocaleString('en-IN')}. Pending balance: ${settings.currencySymbol}${collectionState.remaining.toLocaleString('en-IN')}.`,
          category: 'payment',
          referenceId: order.id,
          read: false,
          createdAt: now,
        };

        batch.set(doc(db, 'users', params.shopId, 'notifications', shopNotif.id), shopNotif);
        batch.update(doc(db, 'users', params.shopId, 'orders', order.id), {
          cashReceived: updatedOrderPatch.cashReceived,
          outstandingBalance: updatedOrderPatch.outstandingBalance,
          paymentStatus: updatedOrderPatch.paymentStatus,
          updatedAt: now,
        });
        batch.set(doc(db, 'adminOrders', order.id), nextOrderDoc);
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${params.shopId}/payments`);
        return false;
      }

      await appendAudit(
        updatedOrderPatch.delta > 0 ? 'PAYMENT_RECORDED' : 'PAYMENT_EDITED',
        'Payment',
        `${order.orderNumber} (${receiptNumber}): ${autoNote} [${collectionState.status}]`,
        paymentDoc.id
      );
      notifyToast(
        'success',
        collectionState.isFullyConfirmed
          ? `${order.orderNumber} (${receiptNumber}) cash set to ${settings.currencySymbol}${updatedOrderPatch.cashReceived.toLocaleString('en-IN')} — Completed.`
          : `${order.orderNumber} (${receiptNumber}) cash set to ${settings.currencySymbol}${updatedOrderPatch.cashReceived.toLocaleString('en-IN')} · Due ${settings.currencySymbol}${collectionState.remaining.toLocaleString('en-IN')}.`
      );
      return true;
    },
    [appendAudit, currentUser, isSuperAdmin, notifyToast, orders, payments, settings.currencySymbol, shopLedgers, users]
  );

  // --- Idempotent Cash Collection (order payments delegate to single-RCP upsert) ---
  const recordCashPayment = useCallback(
    async (params: {
      shopId: string;
      orderId?: string;
      amount: number;
      method: PaymentMethod;
      collectedBy?: string;
      notes?: string;
      idempotencyKey?: string;
    }): Promise<boolean> => {
      if (!isSuperAdmin || !currentUser) return false;
      const numericAmount = roundMoney(Number(params.amount));
      if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        notifyToast('error', 'Please enter a confirmed payment amount greater than zero.');
        return false;
      }

      const order = params.orderId ? orders.find((o) => o.id === params.orderId) : undefined;
      if (order) {
        let updatedOrderPatch: Pick<Order, 'cashReceived' | 'outstandingBalance' | 'paymentStatus'>;
        try {
          updatedOrderPatch = applyOrderPayment(order, numericAmount);
        } catch (err) {
          notifyToast('error', err instanceof Error ? err.message : 'Invalid payment amount.');
          return false;
        }
        return updateOrderCashReceived({
          shopId: params.shopId,
          orderId: order.id,
          totalCashReceived: updatedOrderPatch.cashReceived,
          method: params.method,
          collectedBy: params.collectedBy,
          notes: params.notes,
          idempotencyKey: params.idempotencyKey,
        });
      }

      const idemKey = params.idempotencyKey || makeId('idem');
      if (hasDuplicateIdempotencyKey(payments, idemKey)) {
        notifyToast('info', 'Payment already recorded (duplicate prevented).');
        return false;
      }
      const shop = users.find((u) => u.uid === params.shopId);
      const now = new Date().toISOString();
      const receiptNumber = `RCP-${Math.floor(5100 + Math.random() * 4800)}`;
      const collector = params.collectedBy?.trim() || currentUser.fullName;
      const cleanNotes = params.notes?.trim() || '';

      const paymentDoc: PaymentRecord = stripUndefined({
        id: makeId('pay'),
        receiptNumber,
        shopId: params.shopId,
        shopName: shop?.shopName || shop?.fullName || 'Shop',
        collectionStatus: 'Completed' as const,
        amount: numericAmount,
        method: params.method,
        source: 'online' as const,
        collectedBy: collector,
        notes: cleanNotes,
        cashHistory: [
          stripUndefined({
            id: makeId('pch'),
            amount: numericAmount,
            previousAmount: 0,
            delta: numericAmount,
            method: params.method,
            collectedBy: collector,
            notes: cleanNotes || 'Account cash settlement',
            updatedAt: now,
          }),
        ],
        idempotencyKey: idemKey,
        createdAt: now,
        updatedAt: now,
      });

      const ledgerEntry: ShopLedgerEntry = {
        id: makeId('led'),
        shopId: params.shopId,
        shopName: paymentDoc.shopName,
        entryType: 'cash_credit',
        referenceId: receiptNumber,
        description: `Account Cash Settlement ${receiptNumber}`,
        debit: 0,
        credit: paymentDoc.amount,
        createdAt: now,
      };

      const shopNotif: AppNotification = {
        id: makeId('notif'),
        recipientUid: params.shopId,
        recipientRole: 'shop',
        title: `Payment Recorded (${receiptNumber})`,
        body: `Cash receipt of ${settings.currencySymbol}${paymentDoc.amount.toLocaleString('en-IN')} has been credited to your account.`,
        category: 'payment',
        referenceId: paymentDoc.id,
        read: false,
        createdAt: now,
      };

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'users', params.shopId, 'payments', paymentDoc.id), paymentDoc);
        batch.set(doc(db, 'users', params.shopId, 'ledgers', ledgerEntry.id), ledgerEntry);
        batch.set(doc(db, 'users', params.shopId, 'notifications', shopNotif.id), shopNotif);
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${params.shopId}/payments`);
        return false;
      }

      await appendAudit(
        'PAYMENT_RECORDED',
        'Payment',
        `Confirmed ${settings.currencySymbol}${paymentDoc.amount} (${receiptNumber}) for ${paymentDoc.shopName}`,
        paymentDoc.id
      );
      notifyToast('success', `Cash receipt ${receiptNumber} recorded.`);
      return true;
    },
    [appendAudit, currentUser, isSuperAdmin, notifyToast, orders, payments, settings.currencySymbol, updateOrderCashReceived, users]
  );

  const addManualLedgerAdjustment = useCallback(
    async (params: {
      shopId: string;
      entryType: ShopLedgerEntry['entryType'];
      description: string;
      debit: number;
      credit: number;
    }) => {
      if (!isSuperAdmin) return;
      const shop = users.find((u) => u.uid === params.shopId);
      const entry: ShopLedgerEntry = {
        id: makeId('led'),
        shopId: params.shopId,
        shopName: shop?.shopName || shop?.fullName || 'Shop',
        entryType: params.entryType,
        description: params.description,
        debit: roundMoney(params.debit),
        credit: roundMoney(params.credit),
        createdAt: new Date().toISOString(),
      };
      try {
        await setDoc(doc(db, 'users', params.shopId, 'ledgers', entry.id), entry);
        await appendAudit('LEDGER_ADJUSTMENT', 'ShopLedger', `${entry.shopName}: ${entry.description}`, entry.id);
        notifyToast('success', 'Ledger adjustment posted.');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${params.shopId}/ledgers/${entry.id}`);
      }
    },
    [appendAudit, isSuperAdmin, notifyToast, users]
  );

  // --- Shared Catalog: Products & Categories ---
  const saveProduct = useCallback(
    async (input: Partial<Product> & { name: string; sku?: string; categoryId?: string }): Promise<boolean> => {
      if (!isSuperAdmin) {
        notifyToast('error', 'Only administrators can add or edit products.');
        return false;
      }
      const now = new Date().toISOString();
      const existing = input.id ? products.find((p) => p.id === input.id) : undefined;
      const rawImageUrl = input.imageUrl !== undefined ? input.imageUrl : (existing?.imageUrl ?? '');
      const imgCheck = validateProductImageUrl(rawImageUrl);
      if (!imgCheck.valid) {
        notifyToast('error', imgCheck.error || 'Invalid product image.');
        return false;
      }

      const normalized = normalizeProductPayload({
        input,
        existing,
        categories,
        id: existing?.id || makeId('prod'),
        nowIso: now,
        normalizedImageUrl: imgCheck.normalized,
      });
      if (!normalized.ok) {
        notifyToast('error', 'error' in normalized ? normalized.error : 'Invalid product details.');
        return false;
      }
      const prod = normalized.product;
      const isBrowserOffline = typeof navigator !== 'undefined' && !navigator.onLine;

      try {
        const writePromise = setDoc(doc(db, 'products', prod.id), prod);
        let queuedOffline = isBrowserOffline;

        if (!isBrowserOffline) {
          const outcome = await Promise.race([
            writePromise.then(() => 'synced' as const),
            new Promise<'timeout'>((resolve) => window.setTimeout(() => resolve('timeout'), 8000)),
          ]);
          if (outcome === 'timeout') {
            queuedOffline = true;
            writePromise.catch((lateErr) => {
              console.warn('Deferred product sync warning:', lateErr);
            });
          }
        } else {
          writePromise.catch((lateErr) => {
            console.warn('Offline queued product sync warning:', lateErr);
          });
        }

        // Reflect immediately in UI state and public offline cache so offline reloads show the product
        setProducts((prev) => {
          const next = existing
            ? prev.map((p) => (p.id === prod.id ? prod : p))
            : [prod, ...prev];
          publicCatalogRef.current.products = next;
          writePublicCatalogCache(publicCatalogRef.current);
          return next;
        });

        // Audit logging is non-blocking so a secondary log glitch never breaks saving a product
        if (!queuedOffline) {
          void appendAudit(
            existing ? 'PRODUCT_UPDATED' : 'PRODUCT_CREATED',
            'Product',
            `${prod.sku} — ${prod.name}`,
            prod.id
          ).catch((auditErr) => console.warn('Product audit log skipped:', auditErr));
        }

        if (queuedOffline) {
          notifyToast('info', `Saved ${prod.name} offline — it will sync when back online.`);
        } else {
          notifyToast('success', existing ? `Updated ${prod.name}.` : `Created ${prod.name}.`);
        }
        return true;
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : String(err);
        const lower = rawMsg.toLowerCase();
        console.error('Failed to save product:', err);
        if (lower.includes('permission') || lower.includes('insufficient')) {
          notifyToast('error', 'Permission denied while saving product. Please sign in as Super Admin and retry.');
        } else if (lower.includes('quota')) {
          notifyToast('error', 'Database daily quota exceeded. Please try again after quota resets.');
        } else if (lower.includes('invalid') || lower.includes('unsupported')) {
          notifyToast('error', 'Some product fields could not be saved. Please check your entries and retry.');
        } else {
          notifyToast('error', `Could not save ${prod.name}. Please check your connection and try again.`);
        }
        return false;
      }
    },
    [appendAudit, categories, isSuperAdmin, notifyToast, products]
  );

  const deleteOrArchiveProduct = useCallback(
    async (productId: string, hardDelete = false) => {
      if (!isSuperAdmin) return;
      const target = products.find((p) => p.id === productId);
      if (!target) return;
      try {
        if (hardDelete) {
          await deleteDoc(doc(db, 'products', productId));
        } else {
          await updateDoc(doc(db, 'products', productId), {
            archived: true,
            enabled: false,
            updatedAt: new Date().toISOString(),
          });
        }
        await appendAudit(hardDelete ? 'PRODUCT_DELETED' : 'PRODUCT_ARCHIVED', 'Product', target.name, productId);
        notifyToast('info', hardDelete ? `Deleted ${target.name}.` : `Archived ${target.name}.`);
      } catch (err) {
        handleFirestoreError(err, hardDelete ? OperationType.DELETE : OperationType.UPDATE, `products/${productId}`);
      }
    },
    [appendAudit, isSuperAdmin, notifyToast, products]
  );

  const adjustProductStock = useCallback(
    async (params: {
      productId: string;
      type: 'purchase' | 'damage' | 'expiry' | 'return' | 'adjustment';
      quantity: number;
      note: string;
    }) => {
      if (!isSuperAdmin || !currentUser) return;
      const prod = products.find((p) => p.id === params.productId);
      if (!prod) return;
      const now = new Date().toISOString();
      let nextAvail = prod.availableStock;
      let nextDamaged = prod.damagedStock ?? 0;
      let nextExpired = prod.expiredStock ?? 0;
      let nextReturned = prod.returnedStock ?? 0;

      if (params.type === 'purchase' || params.type === 'adjustment') {
        nextAvail = Math.max(0, nextAvail + params.quantity);
      } else if (params.type === 'damage') {
        const amt = Math.min(nextAvail, Math.abs(params.quantity));
        nextAvail -= amt;
        nextDamaged += amt;
      } else if (params.type === 'expiry') {
        const amt = Math.min(nextAvail, Math.abs(params.quantity));
        nextAvail -= amt;
        nextExpired += amt;
      } else if (params.type === 'return') {
        const amt = Math.abs(params.quantity);
        nextAvail += amt;
        nextReturned += amt;
      }

      const movement: StockMovement = {
        id: makeId('mov'),
        productId: prod.id,
        productName: prod.name,
        type: params.type,
        quantityDelta: params.quantity,
        note: params.note,
        actorUid: currentUser.uid,
        createdAt: now,
      };

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'products', prod.id), {
          availableStock: nextAvail,
          damagedStock: nextDamaged,
          expiredStock: nextExpired,
          returnedStock: nextReturned,
          updatedAt: now,
        });
        batch.set(doc(db, 'stockMovements', movement.id), movement);
        await batch.commit();
        await appendAudit('STOCK_ADJUSTED', 'Inventory', `${prod.sku} (${params.type} ${params.quantity}): ${params.note}`, prod.id);
        notifyToast('success', `Stock updated for ${prod.name}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `products/${prod.id}`);
      }
    },
    [appendAudit, currentUser, isSuperAdmin, notifyToast, products]
  );

  const updateProductMinStock = useCallback(
    async (productId: string, minStockLevel: number) => {
      if (!isSuperAdmin || !currentUser) return;
      const prod = products.find((p) => p.id === productId);
      if (!prod) return;
      const nextMin = Math.max(0, Math.min(100000, Math.round(Number(minStockLevel) || 0)));
      const now = new Date().toISOString();
      try {
        await updateDoc(doc(db, 'products', prod.id), {
          minStockLevel: nextMin,
          updatedAt: now,
        });
        await appendAudit(
          'MIN_STOCK_UPDATED',
          'Inventory',
          `Updated low-stock alert threshold for ${prod.name} (${prod.sku}) from ${prod.minStockLevel} to ${nextMin}`,
          prod.id
        );
        notifyToast('success', `Alert threshold for ${prod.name} set to ${nextMin}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `products/${prod.id}`);
      }
    },
    [appendAudit, currentUser, isSuperAdmin, notifyToast, products]
  );

  const applyGlobalMinStockToAllProducts = useCallback(
    async (minStockLevel: number) => {
      if (!isSuperAdmin || !currentUser) return;
      const activeProds = products.filter((p) => !p.archived);
      if (activeProds.length === 0) return;
      const nextMin = Math.max(0, Math.min(100000, Math.round(Number(minStockLevel) || 0)));
      const now = new Date().toISOString();
      try {
        const chunks = chunkArray(activeProds, 300);
        for (const chunk of chunks) {
          const batch = writeBatch(db);
          for (const p of chunk) {
            batch.update(doc(db, 'products', p.id), {
              minStockLevel: nextMin,
              updatedAt: now,
            });
          }
          await batch.commit();
        }
        await appendAudit(
          'BULK_MIN_STOCK_UPDATED',
          'Inventory',
          `Applied low-stock threshold of ${nextMin} units to ${activeProds.length} active products`
        );
        notifyToast('success', `Updated alert threshold to ${nextMin} across ${activeProds.length} products.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'products');
      }
    },
    [appendAudit, currentUser, isSuperAdmin, notifyToast, products]
  );

  const saveCategory = useCallback(
    async (input: { id?: string; name: string; description?: string; imageUrl?: string; active?: boolean }): Promise<boolean> => {
      if (!isSuperAdmin) return false;
      const now = new Date().toISOString();
      const existing = input.id ? categories.find((c) => c.id === input.id) : undefined;
      const rawImageUrl = input.imageUrl !== undefined ? input.imageUrl : (existing?.imageUrl ?? '');
      const imgCheck = validateProductImageUrl(rawImageUrl);
      if (!imgCheck.valid) {
        notifyToast('error', imgCheck.error || 'Invalid category icon image.');
        return false;
      }
      const slugBase = input.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'category';
      const cat: Category = {
        id: existing?.id || makeId('cat'),
        name: input.name.trim(),
        slug: slugBase.slice(0, 80),
        description: (input.description ?? existing?.description ?? '').trim().slice(0, 300),
        imageUrl: imgCheck.normalized,
        active: input.active ?? existing?.active ?? true,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      try {
        await setDoc(doc(db, 'categories', cat.id), cat);
        await appendAudit(existing ? 'CATEGORY_UPDATED' : 'CATEGORY_CREATED', 'Category', cat.name, cat.id);
        notifyToast('success', `Category "${cat.name}" saved.`);
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `categories/${cat.id}`);
        return false;
      }
    },
    [appendAudit, categories, isSuperAdmin, notifyToast]
  );

  const deleteCategory = useCallback(
    async (categoryId: string) => {
      if (!isSuperAdmin) return;
      try {
        await deleteDoc(doc(db, 'categories', categoryId));
        notifyToast('info', 'Category removed.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `categories/${categoryId}`);
      }
    },
    [isSuperAdmin, notifyToast]
  );

  // --- Offline Sales & Expenses ---
  const createOfflineSale = useCallback(
    async (params: {
      customerName: string;
      customerPhone?: string;
      items: { productId: string; quantity: number; unitPrice: number }[];
      discount: number;
      cashReceived: number;
      paymentMethod: string;
      notes?: string;
    }): Promise<boolean> => {
      if (!isSuperAdmin) return false;
      const cleanCustomer = params.customerName.trim();
      if (!cleanCustomer) {
        notifyToast('error', 'Please enter a shop or customer name.');
        return false;
      }

      const validation = validateAndBuildOfflineSaleItems(
        params.items.map((it, idx) => ({
          rowId: `item-${idx}`,
          productId: it.productId,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
        })),
        products
      );

      if (!validation.valid) {
        notifyToast('error', validation.error);
        return false;
      }

      const now = new Date().toISOString();
      const lineItems = validation.items;
      const subtotal = validation.subtotal;
      const costOfGoods = validation.costOfGoods;
      const discount = roundMoney(Math.min(subtotal, Math.max(0, Number(params.discount) || 0)));
      const grandTotal = roundMoney(Math.max(0, subtotal - discount));
      const cashReceived = roundMoney(
        Math.min(grandTotal, Math.max(0, Number(params.cashReceived) || 0))
      );
      const outstandingBalance = roundMoney(Math.max(0, grandTotal - cashReceived));
      const paymentStatus =
        outstandingBalance <= 0.01 && grandTotal > 0
          ? 'Paid'
          : cashReceived > 0
          ? 'Partial'
          : 'Unpaid';

      const initialCollectionHistory =
        cashReceived > 0
          ? [
              {
                id: makeId('ofc'),
                receiptNumber: `OFC-${Math.floor(1000 + Math.random() * 8999)}`,
                amount: cashReceived,
                method: params.paymentMethod || 'Cash Counter',
                collectedBy: currentUser?.fullName || 'Executive Admin',
                notes: 'Initial payment received at sale',
                createdAt: now,
              },
            ]
          : [];

      const sale: OfflineSale = {
        id: makeId('off'),
        transactionId: `OFF-${Math.floor(3100 + Math.random() * 6800)}`,
        customerName: cleanCustomer,
        customerPhone: params.customerPhone?.trim() || '',
        items: lineItems,
        subtotal,
        discount,
        grandTotal,
        costOfGoods,
        cashReceived,
        outstandingBalance,
        paymentStatus,
        paymentMethod: params.paymentMethod,
        collectionHistory: initialCollectionHistory,
        reversed: false,
        notes: params.notes?.trim() || '',
        createdAt: now,
      };

      // Aggregate total quantity deducted per productId so batch updates never collide
      const deductedByProduct = new Map<string, number>();
      lineItems.forEach((line) => {
        deductedByProduct.set(
          line.productId,
          (deductedByProduct.get(line.productId) || 0) + line.quantity
        );
      });

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'offlineSales', sale.id), sale);
        deductedByProduct.forEach((deductQty, productId) => {
          const prod = products.find((p) => p.id === productId);
          if (prod) {
            batch.update(doc(db, 'products', prod.id), {
              availableStock: Math.max(0, prod.availableStock - deductQty),
              updatedAt: now,
            });
          }
        });
        await batch.commit();
        await appendAudit(
          'OFFLINE_SALE_CREATED',
          'OfflineSale',
          `${sale.transactionId} — ${sale.customerName} (${lineItems.length} product${lineItems.length === 1 ? '' : 's'}, ${settings.currencySymbol}${sale.grandTotal}${outstandingBalance > 0 ? `, due ${settings.currencySymbol}${outstandingBalance}` : ''})`,
          sale.id
        );
        notifyToast(
          'success',
          outstandingBalance > 0
            ? `Offline sale ${sale.transactionId} recorded. Remaining due (${settings.currencySymbol}${outstandingBalance}) added to Offline Collections.`
            : `Offline sale ${sale.transactionId} recorded (${lineItems.length} product${lineItems.length === 1 ? '' : 's'}).`
        );
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `offlineSales/${sale.id}`);
        return false;
      }
    },
    [settings.currencySymbol, appendAudit, currentUser?.fullName, isSuperAdmin, notifyToast, products]
  );

  const recordOfflineSaleCollection = useCallback(
    async (params: {
      saleId: string;
      amount: number;
      method?: string;
      collectedBy?: string;
      notes?: string;
    }): Promise<boolean> => {
      if (!isSuperAdmin) return false;
      const existing = offlineSales.find((s) => s.id === params.saleId);
      if (!existing) {
        notifyToast('error', 'Offline sale record not found.');
        return false;
      }

      const now = new Date().toISOString();
      const result = applyOfflineDueCollection(existing, params.amount, {
        id: makeId('ofc'),
        receiptNumber: `OFC-${Math.floor(1000 + Math.random() * 8999)}`,
        method: params.method || 'Offline Cash Collection',
        collectedBy: params.collectedBy?.trim() || currentUser?.fullName || 'Executive Admin',
        notes: params.notes,
        createdAt: now,
      });

      if (!result.valid) {
        notifyToast('error', result.error);
        return false;
      }

      try {
        await updateDoc(
          doc(db, 'offlineSales', existing.id),
          stripUndefined({
            cashReceived: result.cashReceived,
            outstandingBalance: result.outstandingBalance,
            paymentStatus: result.paymentStatus,
            collectionHistory: result.collectionHistory,
            updatedAt: now,
          })
        );
        await appendAudit(
          'OFFLINE_DUE_COLLECTED',
          'OfflineSale',
          `Collected ${settings.currencySymbol}${result.entry.amount} on ${existing.transactionId} (${existing.customerName}) · Receipt ${result.entry.receiptNumber}`,
          existing.id
        );
        notifyToast(
          'success',
          result.outstandingBalance <= 0.01
            ? `Full offline due settled for ${existing.customerName} (${result.entry.receiptNumber}).`
            : `Collected ${settings.currencySymbol}${result.entry.amount} from ${existing.customerName}. Remaining due: ${settings.currencySymbol}${result.outstandingBalance}.`
        );
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `offlineSales/${existing.id}`);
        return false;
      }
    },
    [appendAudit, currentUser?.fullName, isSuperAdmin, notifyToast, offlineSales, settings.currencySymbol]
  );

  const updateOfflineSaleCashReceived = useCallback(
    async (params: {
      saleId: string;
      totalCashReceived: number;
      method?: string;
      collectedBy?: string;
      notes?: string;
    }): Promise<boolean> => {
      if (!isSuperAdmin) return false;
      const existing = offlineSales.find((s) => s.id === params.saleId);
      if (!existing) {
        notifyToast('error', 'Offline sale record not found.');
        return false;
      }

      const now = new Date().toISOString();
      const result = setOfflineSaleCashReceived(existing, params.totalCashReceived, {
        id: makeId('ofc'),
        receiptNumber: `OFC-${Math.floor(1000 + Math.random() * 8999)}`,
        method: params.method || 'Offline Cash Collection',
        collectedBy: params.collectedBy?.trim() || currentUser?.fullName || 'Executive Admin',
        notes: params.notes,
        createdAt: now,
      });

      if (!result.valid) {
        notifyToast(result.error === 'Cash received amount is unchanged.' ? 'info' : 'error', result.error);
        return false;
      }

      try {
        await updateDoc(
          doc(db, 'offlineSales', existing.id),
          stripUndefined({
            cashReceived: result.cashReceived,
            outstandingBalance: result.outstandingBalance,
            paymentStatus: result.paymentStatus,
            collectionHistory: result.collectionHistory,
            updatedAt: now,
          })
        );
        await appendAudit(
          'OFFLINE_DUE_UPDATED',
          'OfflineSale',
          `Set cash received to ${settings.currencySymbol}${result.cashReceived} (change ${result.delta >= 0 ? '+' : ''}${settings.currencySymbol}${result.delta}) on ${existing.transactionId} (${existing.customerName})`,
          existing.id
        );
        notifyToast(
          'success',
          result.outstandingBalance <= 0.01
            ? `Cash received set to ${settings.currencySymbol}${result.cashReceived} — ${existing.customerName} fully settled.`
            : `Cash received set to ${settings.currencySymbol}${result.cashReceived} for ${existing.customerName}. Remaining due: ${settings.currencySymbol}${result.outstandingBalance}.`
        );
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `offlineSales/${existing.id}`);
        return false;
      }
    },
    [appendAudit, currentUser?.fullName, isSuperAdmin, notifyToast, offlineSales, settings.currencySymbol]
  );

  const reverseOfflineSale = useCallback(
    async (saleId: string, reason: string) => {
      if (!isSuperAdmin) return;
      const sale = offlineSales.find((s) => s.id === saleId);
      if (!sale || sale.reversed) return;
      const now = new Date().toISOString();
      const updatedNotes = `${sale.notes ? `${sale.notes} | ` : ''}REVERSED: ${reason}`;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'offlineSales', saleId), { reversed: true, notes: updatedNotes, updatedAt: now });
        sale.items.forEach((line) => {
          const prod = products.find((p) => p.id === line.productId);
          if (prod) {
            batch.update(doc(db, 'products', prod.id), {
              availableStock: prod.availableStock + line.quantity,
              updatedAt: now,
            });
          }
        });
        await batch.commit();
        await appendAudit('OFFLINE_SALE_REVERSED', 'OfflineSale', `${sale.transactionId} reversed: ${reason}`, saleId);
        notifyToast('info', `Offline sale ${sale.transactionId} reversed with audit log.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `offlineSales/${saleId}`);
      }
    },
    [appendAudit, isSuperAdmin, notifyToast, offlineSales, products]
  );

  const createExpense = useCallback(
    async (params: {
      category: string;
      amount: number;
      description: string;
      paymentMethod: string;
      source: 'online' | 'offline' | 'shared';
    }) => {
      if (!isSuperAdmin) return;
      const now = new Date().toISOString();
      const exp: Expense = {
        id: makeId('exp'),
        transactionId: `EXP-${Math.floor(8100 + Math.random() * 1800)}`,
        category: params.category,
        amount: roundMoney(params.amount),
        description: params.description.trim(),
        paymentMethod: params.paymentMethod,
        source: params.source,
        reversed: false,
        createdAt: now,
      };
      try {
        await setDoc(doc(db, 'expenses', exp.id), exp);
        await appendAudit(
          'EXPENSE_CREATED',
          'Expense',
          `${exp.transactionId} (${exp.category}): ${settings.currencySymbol}${exp.amount}`,
          exp.id
        );
        notifyToast('success', `Expense ${exp.transactionId} logged.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `expenses/${exp.id}`);
      }
    },
    [settings.currencySymbol, appendAudit, isSuperAdmin, notifyToast]
  );

  const reverseExpense = useCallback(
    async (expenseId: string, reason: string) => {
      if (!isSuperAdmin) return;
      const exp = expenses.find((e) => e.id === expenseId);
      if (!exp || exp.reversed) return;
      const now = new Date().toISOString();
      const nextDesc = `${exp.description} [REVERSED: ${reason}]`;
      try {
        await updateDoc(doc(db, 'expenses', expenseId), { reversed: true, description: nextDesc, updatedAt: now });
        await appendAudit('EXPENSE_REVERSED', 'Expense', `${exp.transactionId} reversed: ${reason}`, expenseId);
        notifyToast('info', `Expense ${exp.transactionId} reversed cleanly.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `expenses/${expenseId}`);
      }
    },
    [appendAudit, expenses, isSuperAdmin, notifyToast]
  );

  // --- Shop Management & Title/Role Changes ---
  const adminUpdateShop = useCallback(
    async (uid: string, updates: Partial<UserProfile> & { roleChangeNote?: string }) => {
      if (!isSuperAdmin || !currentUser) return;
      const target = users.find((u) => u.uid === uid);
      if (!target) return;
      if (target.role === 'super_admin') {
        notifyToast('error', 'The Super Administrator account is protected against demotion.');
        return;
      }
      if (updates.role === 'super_admin') {
        notifyToast('error', 'Only one Super Administrator is permitted in this system.');
        return;
      }

      const now = new Date().toISOString();
      const nextRole: UserRole = updates.role ?? target.role;
      const nextTitle = updates.businessTitle ?? ROLE_CONFIGS[nextRole]?.title ?? target.businessTitle;
      const roleChanged = nextRole !== target.role || nextTitle !== target.businessTitle;
      const nextHistory = roleChanged
        ? [
            ...(target.roleHistory ?? []),
            stripUndefined({
              fromRole: target.role,
              toRole: nextRole,
              fromTitle: target.businessTitle,
              toTitle: nextTitle,
              changedBy: currentUser.fullName,
              changedAt: now,
              note: updates.roleChangeNote,
            }),
          ]
        : target.roleHistory ?? [];

      const { roleChangeNote: _ignore, ...cleanUpdates } = updates;
      const merged: UserProfile = stripUndefined({
        ...target,
        ...cleanUpdates,
        role: nextRole,
        businessTitle: nextTitle,
        roleHistory: nextHistory,
        updatedAt: now,
      });

      try {
        await setDoc(doc(db, 'users', uid), merged);
        await appendAudit(
          roleChanged ? 'SHOP_TITLE_CHANGED' : 'SHOP_UPDATED',
          'User',
          `${merged.shopName || merged.fullName} -> ${merged.businessTitle} (${merged.accountStatus})`,
          uid
        );
        notifyToast('success', `Updated ${merged.shopName || merged.fullName}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      }
    },
    [appendAudit, currentUser, isSuperAdmin, notifyToast, users]
  );

  // --- Delivery Routes ---
  const saveDeliveryRoute = useCallback(
    async (route: DeliveryRoute) => {
      if (!isSuperAdmin) return;
      try {
        await setDoc(doc(db, 'deliveryRoutes', route.id), stripUndefined({ ...route }));
        await appendAudit('ROUTE_SAVED', 'DeliveryRoute', `${route.routeName} (${route.stops.length} stops)`, route.id);
        notifyToast('success', `Delivery route "${route.routeName}" saved.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `deliveryRoutes/${route.id}`);
      }
    },
    [appendAudit, isSuperAdmin, notifyToast]
  );

  const updateRouteSettlement = useCallback(
    async (
      routeId: string,
      settlement: {
        actualDistanceKm: number;
        routeExpenses: number;
        actualCashCollected: number;
        settlementNotes: string;
        status: DeliveryRoute['status'];
      }
    ) => {
      if (!isSuperAdmin) return;
      const now = new Date().toISOString();
      try {
        await updateDoc(doc(db, 'deliveryRoutes', routeId), {
          ...settlement,
          settlementDate: now,
          updatedAt: now,
        });
        await appendAudit(
          'ROUTE_SETTLED',
          'DeliveryRoute',
          `Driver cash settled: ${settings.currencySymbol}${settlement.actualCashCollected}`,
          routeId
        );
        notifyToast('success', 'Driver trip settlement recorded.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `deliveryRoutes/${routeId}`);
      }
    },
    [settings.currencySymbol, appendAudit, isSuperAdmin, notifyToast]
  );

  // --- Per-User Direct Chat & Notifications ---
  const subscribeToConversation = useCallback((shopId: string) => {
    setActiveConvSub(shopId);
  }, []);

  const sendChatMessage = useCallback(
    async (params: {
      shopId: string;
      shopName: string;
      text: string;
      orderNumber?: string;
      attachmentName?: string;
      attachmentType?: ChatAttachmentType;
      attachmentUrl?: string;
      replyToId?: string;
      replyToSender?: string;
      replyToText?: string;
    }) => {
      if (!currentUser) return;
      const targetShopId = isSuperAdmin ? params.shopId : currentUser.uid;
      const now = new Date().toISOString();
      const msg: ChatMessage = stripUndefined({
        id: makeId('msg'),
        senderUid: currentUser.uid,
        senderRole: (isSuperAdmin ? 'super_admin' : 'shop') as ChatMessage['senderRole'],
        senderName: isSuperAdmin ? currentUser.fullName : currentUser.shopName || currentUser.fullName,
        text: params.text.trim(),
        orderNumber: params.orderNumber || undefined,
        attachmentName: params.attachmentName || undefined,
        attachmentType: params.attachmentType,
        attachmentUrl: params.attachmentUrl || undefined,
        replyToId: params.replyToId || undefined,
        replyToSender: params.replyToSender || undefined,
        replyToText: params.replyToText ? params.replyToText.slice(0, 180) : undefined,
        pinned: false,
        read: false,
        createdAt: now,
      });

      const isImageMsg = msg.attachmentType === 'image' || msg.attachmentType === 'camera';
      const lastMsgPreview =
        isImageMsg && msg.text.startsWith('Photo')
          ? `📷 ${msg.attachmentName || 'Photo'}`
          : msg.text;
      const existingConv = conversations.find((c) => c.id === targetShopId);
      const nextConv: Conversation = stripUndefined({
        ...(existingConv ?? {}),
        id: targetShopId,
        shopId: targetShopId,
        shopName: params.shopName || existingConv?.shopName || currentUser.shopName || 'Shop',
        lastMessage: lastMsgPreview.slice(0, 180),
        unreadByAdmin: isSuperAdmin ? 0 : (existingConv?.unreadByAdmin ?? 0) + 1,
        unreadByShop: isSuperAdmin ? (existingConv?.unreadByShop ?? 0) + 1 : 0,
        ...(isSuperAdmin ? { status: existingConv?.status === 'closed' ? 'open' : existingConv?.status } : {}),
        updatedAt: now,
      });

      const notif: AppNotification = {
        id: makeId('notif'),
        recipientUid: isSuperAdmin ? targetShopId : 'super_admin',
        recipientRole: isSuperAdmin ? 'shop' : 'super_admin',
        title: `New Message from ${msg.senderName}`,
        body: msg.text.slice(0, 140),
        category: 'chat',
        referenceId: targetShopId,
        read: false,
        createdAt: now,
      };

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'users', targetShopId, 'conversations', targetShopId), nextConv);
        batch.set(doc(db, 'users', targetShopId, 'messages', msg.id), msg);
        if (isSuperAdmin) {
          batch.set(doc(db, 'users', targetShopId, 'notifications', notif.id), notif);
        } else {
          batch.set(doc(db, 'adminNotifications', notif.id), notif);
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${targetShopId}/messages/${msg.id}`);
      }
    },
    [conversations, currentUser, isSuperAdmin]
  );

  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;

  const markConversationRead = useCallback(
    async (shopId: string) => {
      const conv = conversationsRef.current.find((c) => c.id === shopId);
      if (!conv) return;
      const alreadyRead = isSuperAdmin ? conv.unreadByAdmin === 0 : conv.unreadByShop === 0;
      if (alreadyRead) return;
      const updated = isSuperAdmin ? { ...conv, unreadByAdmin: 0 } : { ...conv, unreadByShop: 0 };
      try {
        await setDoc(doc(db, 'users', shopId, 'conversations', shopId), updated);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${shopId}/conversations/${shopId}`);
      }
    },
    [isSuperAdmin]
  );

  const updateConversationMeta = useCallback(
    async (
      shopId: string,
      patch: Partial<
        Pick<
          Conversation,
          | 'status'
          | 'assignedToName'
          | 'bookmarked'
          | 'mutedByAdmin'
          | 'flagged'
          | 'flagReason'
          | 'blocked'
          | 'adminNote'
        >
      >
    ) => {
      if (!currentUser || !isSuperAdmin || !shopId) return;
      const existing = conversationsRef.current.find((c) => c.id === shopId);
      const shop = users.find((u) => u.uid === shopId);
      const now = new Date().toISOString();
      const merged: Conversation = stripUndefined({
        ...(existing ?? {}),
        id: shopId,
        shopId,
        shopName: existing?.shopName || shop?.shopName || shop?.fullName || 'Wholesale Shop',
        lastMessage: existing?.lastMessage ?? '',
        unreadByAdmin: existing?.unreadByAdmin ?? 0,
        unreadByShop: existing?.unreadByShop ?? 0,
        updatedAt: existing?.updatedAt || now,
        ...patch,
      });
      try {
        await setDoc(doc(db, 'users', shopId, 'conversations', shopId), merged);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${shopId}/conversations/${shopId}`);
      }
    },
    [currentUser, isSuperAdmin, users]
  );

  const markNotificationRead = useCallback(
    async (notifId: string) => {
      if (!currentUser || !notifId) return;
      // Optimistically mark read immediately so bell, sidebar, tab title, and app badges clear instantly
      let changed = false;
      setNotifications((prev) =>
        prev.map((n) => {
          if (n.id === notifId && !n.read) {
            changed = true;
            return { ...n, read: true };
          }
          return n;
        })
      );
      if (!changed) return;
      const pathRef = isSuperAdmin
        ? doc(db, 'adminNotifications', notifId)
        : doc(db, 'users', currentUser.uid, 'notifications', notifId);
      try {
        await updateDoc(pathRef, { read: true });
      } catch (err) {
        setNotifications((prev) =>
          prev.map((n) => (n.id === notifId ? { ...n, read: false } : n))
        );
        handleFirestoreError(err, OperationType.UPDATE, pathRef.path);
      }
    },
    [currentUser, isSuperAdmin]
  );
  markNotificationReadRef.current = markNotificationRead;

  const markAllNotificationsRead = useCallback(async () => {
    if (!currentUser) return;
    const unread = notifications.filter((n) => !n.read && !n.archived);
    if (unread.length === 0) return;
    const unreadIds = new Set(unread.map((n) => n.id));
    // Optimistically clear all unread badges immediately before waiting on network
    setNotifications((prev) =>
      prev.map((n) => (unreadIds.has(n.id) ? { ...n, read: true } : n))
    );
    try {
      const batch = writeBatch(db);
      unread.forEach((n) => {
        const ref = isSuperAdmin
          ? doc(db, 'adminNotifications', n.id)
          : doc(db, 'users', currentUser.uid, 'notifications', n.id);
        batch.update(ref, { read: true });
      });
      await batch.commit();
    } catch (err) {
      setNotifications((prev) =>
        prev.map((n) => (unreadIds.has(n.id) ? { ...n, read: false } : n))
      );
      handleFirestoreError(err, OperationType.UPDATE, isSuperAdmin ? 'adminNotifications' : `users/${currentUser.uid}/notifications`);
    }
  }, [currentUser, isSuperAdmin, notifications]);

  const archiveNotification = useCallback(
    async (notifId: string, archived: boolean) => {
      if (!currentUser) return;
      const previous = notifications.find((n) => n.id === notifId);
      setNotifications((prev) =>
        prev.map((n) =>
          n.id === notifId ? { ...n, archived, ...(archived ? { read: true } : {}) } : n
        )
      );
      const pathRef = isSuperAdmin
        ? doc(db, 'adminNotifications', notifId)
        : doc(db, 'users', currentUser.uid, 'notifications', notifId);
      try {
        await updateDoc(pathRef, archived ? { archived: true, read: true } : { archived: false });
      } catch (err) {
        if (previous) {
          setNotifications((prev) => prev.map((n) => (n.id === notifId ? previous : n)));
        }
        handleFirestoreError(err, OperationType.UPDATE, pathRef.path);
      }
    },
    [currentUser, isSuperAdmin, notifications]
  );

  const deleteNotification = useCallback(
    async (notifId: string) => {
      if (!currentUser) return;
      const previousList = notifications;
      setNotifications((prev) => prev.filter((n) => n.id !== notifId));
      const pathRef = isSuperAdmin
        ? doc(db, 'adminNotifications', notifId)
        : doc(db, 'users', currentUser.uid, 'notifications', notifId);
      try {
        await deleteDoc(pathRef);
      } catch (err) {
        setNotifications(previousList);
        handleFirestoreError(err, OperationType.DELETE, pathRef.path);
      }
    },
    [currentUser, isSuperAdmin, notifications]
  );

  const updateSiteSettings = useCallback(
    async (updates: Partial<SiteSettings>) => {
      if (!isSuperAdmin) return;
      const next: SiteSettings = {
        ...settings,
        ...updates,
        accentColor: normalizeHexColor(updates.accentColor ?? settings.accentColor),
        updatedAt: new Date().toISOString(),
      };
      try {
        await setDoc(doc(db, 'settings', 'site'), stripUndefined(next as unknown as Record<string, unknown>));
        setSettings(next);
        writeCachedBrandIdentity({
          logoUrl: next.logoUrl,
          brandName: next.brandName,
          tagline: next.tagline,
          accentColor: next.accentColor,
        });
        const onlyLowStock = Object.keys(updates).length === 1 && 'lowStockConfig' in updates;
        await appendAudit(
          'SETTINGS_UPDATED',
          'Settings',
          onlyLowStock
            ? `Updated low-stock alert thresholds (${next.lowStockConfig?.mode === 'global' ? `global ${next.lowStockConfig.globalThreshold}` : 'per-product'})`
            : `Updated website configuration (${next.brandName})`
        );
        notifyToast(
          'success',
          onlyLowStock ? 'Low-stock alert rules saved.' : 'Website customization saved and applied.'
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'settings/site');
      }
    },
    [settings, appendAudit, isSuperAdmin, notifyToast]
  );

  const exportFullBackupJson = useCallback(() => {
    const payload = buildBackupPayload({
      settings,
      users,
      categories,
      products,
      orders,
      payments,
      shopLedgers,
      stockMovements,
      offlineSales,
      expenses,
      deliveryRoutes,
      conversations,
      messagesByConversation,
      notifications,
      auditLogs,
    });
    return JSON.stringify(payload, null, 2);
  }, [
    settings,
    users,
    categories,
    products,
    orders,
    payments,
    shopLedgers,
    stockMovements,
    offlineSales,
    expenses,
    deliveryRoutes,
    conversations,
    messagesByConversation,
    notifications,
    auditLogs,
  ]);

  const setAutoBackupEnabled = useCallback(
    (enabled: boolean) => {
      setAutoBackupState((prev) => {
        const next: DailyAutoBackupState = { ...prev, enabled };
        writeAutoBackupState(next);
        return next;
      });
      notifyToast(
        'info',
        enabled
          ? 'Automatic daily JSON backup enabled for this browser.'
          : 'Automatic daily JSON backup paused.'
      );
    },
    [notifyToast]
  );

  const backupInFlightRef = useRef(false);

  const downloadFullBackupJson = useCallback(
    async (kind: 'manual' | 'auto' = 'manual') => {
      if (!isSuperAdmin || backupInFlightRef.current) return null;
      backupInFlightRef.current = true;
      try {
        // Hydrate any unloaded conversation message threads so the backup is truly complete
        const allMessages: Record<string, ChatMessage[]> = { ...messagesByConversation };
        for (const conv of conversations) {
          if (!allMessages[conv.id]) {
            try {
              const snap = await getDocs(
                query(
                  collection(db, 'users', conv.id, 'messages'),
                  orderBy('createdAt', 'asc'),
                  limit(300)
                )
              );
              const list = snap.docs.map((d) => d.data() as ChatMessage);
              if (list.length > 0) {
                allMessages[conv.id] = list;
              }
            } catch {
              // Skip unreadable thread gracefully without blocking backup
            }
          }
        }

        const now = new Date();
        const payload = buildBackupPayload({
          settings,
          users,
          categories,
          products,
          orders,
          payments,
          shopLedgers,
          stockMovements,
          offlineSales,
          expenses,
          deliveryRoutes,
          conversations,
          messagesByConversation: allMessages,
          notifications,
          auditLogs,
          exportedAt: now.toISOString(),
        });

        const json = JSON.stringify(payload, null, 2);
        const filename = buildBackupFilename(kind, now);
        triggerJsonFileDownload(json, filename);

        const todayKey = getLocalDateKey(now);
        const nowIso = now.toISOString();
        setAutoBackupState((prev) => {
          const next: DailyAutoBackupState = {
            ...prev,
            ...(kind === 'auto'
              ? { lastAutoBackupDate: todayKey, lastAutoBackupAt: nowIso }
              : { lastManualBackupAt: nowIso }),
            lastFilename: filename,
          };
          writeAutoBackupState(next);
          return next;
        });

        const totalRecords = Object.values(payload.counts).reduce((sum, n) => sum + n, 0);
        notifyToast(
          'success',
          kind === 'auto'
            ? `Daily automatic backup downloaded (${filename}).`
            : `Full JSON backup downloaded (${totalRecords} records).`
        );
        return { filename, totalRecords };
      } catch (err) {
        notifyToast(
          'error',
          err instanceof Error ? err.message : 'Failed to generate backup JSON.'
        );
        return null;
      } finally {
        backupInFlightRef.current = false;
      }
    },
    [
      isSuperAdmin,
      messagesByConversation,
      conversations,
      settings,
      users,
      categories,
      products,
      orders,
      payments,
      shopLedgers,
      stockMovements,
      offlineSales,
      expenses,
      deliveryRoutes,
      notifications,
      auditLogs,
      notifyToast,
    ]
  );

  // Automatic Daily JSON Backup Download in Executive Admin's Browser
  const downloadBackupRef = useRef(downloadFullBackupJson);
  downloadBackupRef.current = downloadFullBackupJson;

  useEffect(() => {
    if (!authReady || !isSignedIn || !isSuperAdmin || !autoBackupState.enabled) {
      return;
    }

    const checkAndRunDailyBackup = () => {
      const latest = readAutoBackupState();
      if (!shouldTriggerDailyAutoBackup(latest)) return;
      void downloadBackupRef.current('auto');
    };

    // Wait briefly after Super Admin login so Firestore subscriptions hydrate before downloading
    const initialTimer = window.setTimeout(checkAndRunDailyBackup, 4000);
    // Periodic local clock check (zero Firestore reads unless a new calendar day has begun)
    const intervalId = window.setInterval(checkAndRunDailyBackup, 15 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        checkAndRunDailyBackup();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [authReady, isSignedIn, isSuperAdmin, autoBackupState.enabled]);

  const restoreFullBackupJson = useCallback(
    async (
      backup: FullBackupPayload,
      options?: {
        mode?: 'merge' | 'replace';
        onProgress?: (progress: { completed: number; total: number; stage: string }) => void;
      }
    ): Promise<{ ok: boolean; restoredCount: number; deletedCount: number; error?: string }> => {
      if (!isSuperAdmin || !currentUser) {
        return {
          ok: false,
          restoredCount: 0,
          deletedCount: 0,
          error: 'Only the Executive Admin can restore database backups.',
        };
      }

      const mode = options?.mode ?? 'merge';
      type BatchOp =
        | { type: 'set'; ref: ReturnType<typeof doc>; data: Record<string, unknown>; stage: string }
        | { type: 'delete'; ref: ReturnType<typeof doc>; stage: string };

      const ops: BatchOp[] = [];
      let deletedCount = 0;

      try {
        // 1. Site Settings & Brand Identity
        if (backup.settings) {
          const restoredSettings: SiteSettings = {
            ...DEFAULT_SITE_SETTINGS,
            ...backup.settings,
            accentColor: normalizeHexColor(
              backup.settings.accentColor || DEFAULT_SITE_SETTINGS.accentColor
            ),
            updatedAt: new Date().toISOString(),
          };
          ops.push({
            type: 'set',
            ref: doc(db, 'settings', 'site'),
            data: stripUndefined(restoredSettings as unknown as Record<string, unknown>),
            stage: 'Website settings & logo',
          });
        }

        // 2. Users / Shop Accounts (never overwrite Super Admin's own email/role with non-admin)
        const allowedUserKeys = new Set([
          'uid', 'email', 'fullName', 'role', 'businessTitle', 'accountStatus',
          'profileComplete', 'shopName', 'ownerName', 'phone', 'contactPerson',
          'shopAddress', 'deliveryAddress', 'deliveryLat', 'deliveryLng',
          'gstNumber', 'businessReg', 'creditLimit', 'avatarUrl',
          'notifyOrders', 'notifyPayments', 'notifyChat',
          'customPrices', 'roleHistory', 'savedLists', 'createdAt', 'updatedAt',
        ]);
        for (const u of backup.users) {
          if (!u.uid) continue;
          const isSelfAdmin = u.uid === currentUser.uid;
          const cleanUser: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(u as unknown as Record<string, unknown>)) {
            if (allowedUserKeys.has(k) && v !== undefined) {
              cleanUser[k] = v;
            }
          }
          if (isSelfAdmin) {
            cleanUser.role = 'super_admin';
            cleanUser.email = SUPER_ADMIN_EMAIL;
          } else if (cleanUser.role === 'super_admin' && cleanUser.email !== SUPER_ADMIN_EMAIL) {
            cleanUser.role = 'shop';
          }
          if (typeof cleanUser.createdAt !== 'string') cleanUser.createdAt = new Date().toISOString();
          if (typeof cleanUser.updatedAt !== 'string') cleanUser.updatedAt = new Date().toISOString();
          if (typeof cleanUser.profileComplete !== 'boolean') cleanUser.profileComplete = true;
          if (typeof cleanUser.accountStatus !== 'string') cleanUser.accountStatus = 'active';
          if (typeof cleanUser.businessTitle !== 'string') cleanUser.businessTitle = 'Shop Owner';
          if (typeof cleanUser.fullName !== 'string') cleanUser.fullName = 'Shop Account';
          if (typeof cleanUser.email !== 'string') cleanUser.email = '';

          ops.push({
            type: 'set',
            ref: doc(db, 'users', u.uid),
            data: cleanUser,
            stage: 'Shop accounts',
          });
        }

        // 3. Categories
        const allowedCategoryKeys = new Set([
          'id', 'name', 'slug', 'description', 'imageUrl', 'active', 'createdAt', 'updatedAt',
        ]);
        for (const cat of backup.categories) {
          if (!cat.id) continue;
          const cleanCat: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(cat as unknown as Record<string, unknown>)) {
            if (allowedCategoryKeys.has(k) && v !== undefined) {
              cleanCat[k] = v;
            }
          }
          if (typeof cleanCat.active !== 'boolean') cleanCat.active = true;
          if (typeof cleanCat.slug !== 'string') {
            cleanCat.slug = String(cleanCat.name || cat.id).toLowerCase().replace(/[^a-z0-9]+/g, '-');
          }
          if (typeof cleanCat.createdAt !== 'string') cleanCat.createdAt = new Date().toISOString();
          if (typeof cleanCat.updatedAt !== 'string') cleanCat.updatedAt = new Date().toISOString();
          ops.push({
            type: 'set',
            ref: doc(db, 'categories', cat.id),
            data: cleanCat,
            stage: 'Categories',
          });
        }

        // 4. Products
        for (const prod of backup.products) {
          if (!prod.id) continue;
          ops.push({
            type: 'set',
            ref: doc(db, 'products', prod.id),
            data: stripUndefined(prod as unknown as Record<string, unknown>),
            stage: 'Products & inventory',
          });
        }

        // 5. Orders (restored to BOTH users/{shopId}/orders/{id} AND adminOrders/{id})
        for (const ord of backup.orders) {
          if (!ord.id || !ord.shopId || !Array.isArray(ord.items) || ord.items.length === 0) continue;
          const cleanOrder = stripUndefined(ord as unknown as Record<string, unknown>);
          ops.push({
            type: 'set',
            ref: doc(db, 'users', ord.shopId, 'orders', ord.id),
            data: cleanOrder,
            stage: 'Orders',
          });
          ops.push({
            type: 'set',
            ref: doc(db, 'adminOrders', ord.id),
            data: cleanOrder,
            stage: 'Orders',
          });
        }

        // 6. Payments
        const allowedPaymentKeys = new Set([
          'id', 'receiptNumber', 'shopId', 'shopName', 'orderId', 'orderNumber',
          'items', 'orderTotal', 'cumulativeCashReceived', 'remainingBalance', 'collectionStatus',
          'amount', 'method', 'source', 'collectedBy', 'notes', 'cashHistory', 'idempotencyKey', 'createdAt', 'updatedAt',
        ]);
        for (const pay of backup.payments) {
          if (!pay.id || !pay.shopId || typeof pay.amount !== 'number' || pay.amount < 0) continue;
          const cleanPay: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(pay as unknown as Record<string, unknown>)) {
            if (allowedPaymentKeys.has(k) && v !== undefined) {
              cleanPay[k] = v;
            }
          }
          if (typeof cleanPay.idempotencyKey !== 'string') cleanPay.idempotencyKey = `restore-${pay.id}`;
          if (typeof cleanPay.source !== 'string') cleanPay.source = 'online';
          if (typeof cleanPay.method !== 'string') cleanPay.method = 'Cash Collection';
          ops.push({
            type: 'set',
            ref: doc(db, 'users', pay.shopId, 'payments', pay.id),
            data: cleanPay,
            stage: 'Payments & collections',
          });
        }

        // 7. Shop Ledgers
        for (const entry of backup.shopLedgers) {
          if (!entry.id || !entry.shopId) continue;
          ops.push({
            type: 'set',
            ref: doc(db, 'users', entry.shopId, 'ledgers', entry.id),
            data: stripUndefined(entry as unknown as Record<string, unknown>),
            stage: 'Shop ledgers',
          });
        }

        // 8. Stock Movements
        for (const mv of backup.stockMovements) {
          if (!mv.id || !mv.productId) continue;
          ops.push({
            type: 'set',
            ref: doc(db, 'stockMovements', mv.id),
            data: stripUndefined(mv as unknown as Record<string, unknown>),
            stage: 'Stock movements',
          });
        }

        // 9. Offline Sales
        for (const sale of backup.offlineSales) {
          if (!sale.id) continue;
          const cleanSale = stripUndefined({
            ...sale,
            reversed: Boolean(sale.reversed),
          } as unknown as Record<string, unknown>);
          ops.push({
            type: 'set',
            ref: doc(db, 'offlineSales', sale.id),
            data: cleanSale,
            stage: 'Offline sales',
          });
        }

        // 10. Expenses
        for (const exp of backup.expenses) {
          if (!exp.id || typeof exp.amount !== 'number' || exp.amount <= 0) continue;
          ops.push({
            type: 'set',
            ref: doc(db, 'expenses', exp.id),
            data: stripUndefined(exp as unknown as Record<string, unknown>),
            stage: 'Expenses',
          });
        }

        // 11. Delivery Routes
        for (const rt of backup.deliveryRoutes) {
          if (!rt.id) continue;
          ops.push({
            type: 'set',
            ref: doc(db, 'deliveryRoutes', rt.id),
            data: stripUndefined(rt as unknown as Record<string, unknown>),
            stage: 'Delivery routes',
          });
        }

        // 12. Conversations
        const allowedConvKeys = new Set([
          'id', 'shopId', 'shopName', 'lastMessage', 'unreadByAdmin', 'unreadByShop', 'updatedAt',
        ]);
        for (const conv of backup.conversations) {
          const sid = conv.shopId || conv.id;
          if (!sid) continue;
          const cleanConv: Record<string, unknown> = {
            id: sid,
            shopId: sid,
            shopName: conv.shopName || 'Shop',
            lastMessage: conv.lastMessage || '',
            unreadByAdmin: typeof conv.unreadByAdmin === 'number' ? conv.unreadByAdmin : 0,
            unreadByShop: typeof conv.unreadByShop === 'number' ? conv.unreadByShop : 0,
            updatedAt: conv.updatedAt || new Date().toISOString(),
          };
          for (const k of Object.keys(cleanConv)) {
            if (!allowedConvKeys.has(k)) delete cleanConv[k];
          }
          ops.push({
            type: 'set',
            ref: doc(db, 'users', sid, 'conversations', sid),
            data: cleanConv,
            stage: 'Conversations',
          });
        }

        // 13. Chat Messages (only create missing messages to respect strict update rules)
        const allowedMsgKeys = new Set([
          'id', 'senderUid', 'senderRole', 'senderName', 'text', 'orderNumber',
          'attachmentName', 'attachmentType', 'attachmentUrl',
          'replyToId', 'replyToSender', 'replyToText',
          'pinned', 'reactions', 'editedAt', 'read', 'createdAt',
        ]);
        for (const [shopId, msgList] of Object.entries(backup.messagesByConversation || {})) {
          if (!shopId || !Array.isArray(msgList)) continue;
          const existingIds = new Set((messagesByConversation[shopId] || []).map((m) => m.id));
          for (const msg of msgList) {
            if (!msg.id || !msg.text || existingIds.has(msg.id)) continue;
            const cleanMsg: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(msg as unknown as Record<string, unknown>)) {
              if (allowedMsgKeys.has(k) && v !== undefined) {
                cleanMsg[k] = v;
              }
            }
            if (typeof cleanMsg.read !== 'boolean') cleanMsg.read = true;
            if (typeof cleanMsg.text === 'string' && cleanMsg.text.length > 2000) {
              cleanMsg.text = cleanMsg.text.slice(0, 2000);
            }
            ops.push({
              type: 'set',
              ref: doc(db, 'users', shopId, 'messages', msg.id),
              data: cleanMsg,
              stage: 'Messages',
            });
          }
        }

        // 14. Admin Notifications (skip already-existing docs to avoid strict update-only-read rule)
        const existingNotifIds = new Set(notifications.map((n) => n.id));
        for (const notif of backup.notifications) {
          if (!notif.id || notif.recipientRole !== 'super_admin' || existingNotifIds.has(notif.id)) {
            continue;
          }
          ops.push({
            type: 'set',
            ref: doc(db, 'adminNotifications', notif.id),
            data: stripUndefined({
              ...notif,
              read: Boolean(notif.read),
            } as unknown as Record<string, unknown>),
            stage: 'Notifications',
          });
        }

        // 15. Audit Logs (append-only: only create logs not already present)
        const existingLogIds = new Set(auditLogs.map((l) => l.id));
        for (const log of backup.auditLogs) {
          if (!log.id || existingLogIds.has(log.id)) continue;
          ops.push({
            type: 'set',
            ref: doc(db, 'auditLogs', log.id),
            data: stripUndefined(log as unknown as Record<string, unknown>),
            stage: 'Audit logs',
          });
        }

        // Optional Replace Mode: remove stray/corrupted operational records not present in the backup
        if (mode === 'replace') {
          const backupCatIds = new Set(backup.categories.map((c) => c.id));
          categories.forEach((c) => {
            if (!backupCatIds.has(c.id)) {
              ops.push({ type: 'delete', ref: doc(db, 'categories', c.id), stage: 'Cleaning stray categories' });
              deletedCount++;
            }
          });

          const backupProdIds = new Set(backup.products.map((p) => p.id));
          products.forEach((p) => {
            if (!backupProdIds.has(p.id)) {
              ops.push({ type: 'delete', ref: doc(db, 'products', p.id), stage: 'Cleaning stray products' });
              deletedCount++;
            }
          });

          const backupOrderIds = new Set(backup.orders.map((o) => o.id));
          orders.forEach((o) => {
            if (!backupOrderIds.has(o.id)) {
              ops.push({ type: 'delete', ref: doc(db, 'adminOrders', o.id), stage: 'Cleaning stray orders' });
              ops.push({ type: 'delete', ref: doc(db, 'users', o.shopId, 'orders', o.id), stage: 'Cleaning stray orders' });
              deletedCount++;
            }
          });

          const backupPayIds = new Set(backup.payments.map((p) => p.id));
          payments.forEach((p) => {
            if (!backupPayIds.has(p.id)) {
              ops.push({ type: 'delete', ref: doc(db, 'users', p.shopId, 'payments', p.id), stage: 'Cleaning stray payments' });
              deletedCount++;
            }
          });

          const backupLedgerIds = new Set(backup.shopLedgers.map((l) => l.id));
          shopLedgers.forEach((l) => {
            if (!backupLedgerIds.has(l.id)) {
              ops.push({ type: 'delete', ref: doc(db, 'users', l.shopId, 'ledgers', l.id), stage: 'Cleaning stray ledgers' });
              deletedCount++;
            }
          });

          const backupMoveIds = new Set(backup.stockMovements.map((m) => m.id));
          stockMovements.forEach((m) => {
            if (!backupMoveIds.has(m.id)) {
              ops.push({ type: 'delete', ref: doc(db, 'stockMovements', m.id), stage: 'Cleaning stray stock logs' });
              deletedCount++;
            }
          });

          const backupOfflineIds = new Set(backup.offlineSales.map((s) => s.id));
          offlineSales.forEach((s) => {
            if (!backupOfflineIds.has(s.id)) {
              ops.push({ type: 'delete', ref: doc(db, 'offlineSales', s.id), stage: 'Cleaning stray offline sales' });
              deletedCount++;
            }
          });

          const backupExpIds = new Set(backup.expenses.map((e) => e.id));
          expenses.forEach((e) => {
            if (!backupExpIds.has(e.id)) {
              ops.push({ type: 'delete', ref: doc(db, 'expenses', e.id), stage: 'Cleaning stray expenses' });
              deletedCount++;
            }
          });

          const backupRouteIds = new Set(backup.deliveryRoutes.map((r) => r.id));
          deliveryRoutes.forEach((r) => {
            if (!backupRouteIds.has(r.id)) {
              ops.push({ type: 'delete', ref: doc(db, 'deliveryRoutes', r.id), stage: 'Cleaning stray routes' });
              deletedCount++;
            }
          });
        }

        const totalOps = ops.length;
        const batches = chunkArray(ops, 300);
        let completed = 0;

        for (const chunk of batches) {
          const batch = writeBatch(db);
          for (const op of chunk) {
            if (op.type === 'set') {
              batch.set(op.ref, op.data);
            } else {
              batch.delete(op.ref);
            }
          }
          await batch.commit();
          completed += chunk.length;
          options?.onProgress?.({
            completed,
            total: totalOps,
            stage: chunk[chunk.length - 1]?.stage || 'Restoring data',
          });
        }

        // Immediately sync local brand cache if settings were restored
        if (backup.settings) {
          const nextSettings: SiteSettings = {
            ...DEFAULT_SITE_SETTINGS,
            ...backup.settings,
            accentColor: normalizeHexColor(
              backup.settings.accentColor || DEFAULT_SITE_SETTINGS.accentColor
            ),
            updatedAt: new Date().toISOString(),
          };
          setSettings(nextSettings);
          writeCachedBrandIdentity({
            logoUrl: nextSettings.logoUrl,
            brandName: nextSettings.brandName,
            tagline: nextSettings.tagline,
            accentColor: nextSettings.accentColor,
          });
        }

        const restoredCount = ops.filter((o) => o.type === 'set').length;
        await appendAudit(
          'BACKUP_RESTORED',
          'Backup',
          `Restored ${restoredCount} records from backup (${mode} mode${deletedCount > 0 ? `, cleared ${deletedCount} stray records` : ''})`
        );
        notifyToast(
          'success',
          `Backup restored cleanly (${restoredCount} records written${deletedCount > 0 ? `, ${deletedCount} removed` : ''}).`
        );
        return { ok: true, restoredCount, deletedCount };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Backup restore failed.';
        notifyToast('error', `Restore failed: ${message}`);
        return { ok: false, restoredCount: 0, deletedCount: 0, error: message };
      }
    },
    [
      isSuperAdmin,
      currentUser,
      messagesByConversation,
      notifications,
      auditLogs,
      categories,
      products,
      orders,
      payments,
      shopLedgers,
      stockMovements,
      offlineSales,
      expenses,
      deliveryRoutes,
      appendAudit,
      notifyToast,
    ]
  );

  const resetAndDeleteAllData = useCallback(
    async (
      options?: Partial<SystemResetOptions> & {
        onProgress?: (progress: { completed: number; total: number; stage: string }) => void;
      }
    ): Promise<SystemResetResult> => {
      if (!isSuperAdmin || !currentUser) {
        return {
          ok: false,
          deletedCount: 0,
          settingsReset: false,
          error: 'Only the Executive Admin can reset and delete platform data.',
        };
      }

      const opts: SystemResetOptions = {
        ...DEFAULT_SYSTEM_RESET_OPTIONS,
        ...options,
      };

      type ResetOp =
        | { type: 'delete'; ref: ReturnType<typeof doc>; stage: string }
        | { type: 'set'; ref: ReturnType<typeof doc>; data: Record<string, unknown>; stage: string };

      let backupFilename: string | undefined;

      try {
        // Optional safety step: export a full JSON backup before deleting anything
        if (opts.downloadBackupFirst) {
          options?.onProgress?.({ completed: 0, total: 1, stage: 'Downloading safety JSON backup...' });
          const backupRes = await downloadFullBackupJson('manual');
          if (backupRes?.filename) {
            backupFilename = backupRes.filename;
          }
        }

        options?.onProgress?.({ completed: 0, total: 1, stage: 'Scanning live database collections...' });

        const ops: ResetOp[] = [];

        // 1. Scan all users & their isolated subcollections (orders, payments, ledgers, notifications, conversations, messages, cart)
        const usersSnap = await getDocs(collection(db, 'users'));
        const userSubcollections: Array<{ name: string; stage: string }> = [
          { name: 'orders', stage: 'Deleting shop orders' },
          { name: 'payments', stage: 'Deleting cash payment receipts' },
          { name: 'ledgers', stage: 'Deleting shop account ledgers' },
          { name: 'notifications', stage: 'Deleting shop notifications' },
          { name: 'messages', stage: 'Deleting chat messages' },
          { name: 'conversations', stage: 'Deleting conversation threads' },
          { name: 'cart', stage: 'Clearing saved shopping carts' },
        ];

        for (const userDoc of usersSnap.docs) {
          const uid = userDoc.id;
          const subSnaps = await Promise.all(
            userSubcollections.map((sub) =>
              getDocs(collection(db, 'users', uid, sub.name)).then((snap) => ({
                snap,
                stage: sub.stage,
              }))
            )
          );
          for (const { snap, stage } of subSnaps) {
            snap.docs.forEach((d) => {
              ops.push({ type: 'delete', ref: d.ref, stage });
            });
          }
        }

        // 2. Scan all top-level operational collections
        const topLevelCollections: Array<{ name: string; stage: string }> = [
          { name: 'adminOrders', stage: 'Deleting central order queue' },
          { name: 'adminNotifications', stage: 'Deleting executive notifications' },
          { name: 'categories', stage: 'Deleting product categories' },
          { name: 'products', stage: 'Deleting product catalog' },
          { name: 'stockMovements', stage: 'Deleting inventory stock logs' },
          { name: 'offlineSales', stage: 'Deleting offline wholesale sales' },
          { name: 'expenses', stage: 'Deleting expense records' },
          { name: 'deliveryRoutes', stage: 'Deleting delivery routes' },
          { name: 'auditLogs', stage: 'Clearing activity & audit logs' },
        ];

        const topSnaps = await Promise.all(
          topLevelCollections.map((colDef) =>
            getDocs(collection(db, colDef.name)).then((snap) => ({
              snap,
              stage: colDef.stage,
            }))
          )
        );
        for (const { snap, stage } of topSnaps) {
          snap.docs.forEach((d) => {
            ops.push({ type: 'delete', ref: d.ref, stage });
          });
        }

        // 3. Delete registered shop accounts (strictly preserving Executive Admin / super_admin accounts)
        if (opts.deleteShopAccounts) {
          for (const userDoc of usersSnap.docs) {
            const data = userDoc.data() as Partial<UserProfile>;
            if (
              shouldDeleteUserOnReset(
                { uid: userDoc.id, role: data.role, email: data.email },
                currentUser.uid,
                SUPER_ADMIN_EMAIL
              )
            ) {
              ops.push({
                type: 'delete',
                ref: userDoc.ref,
                stage: 'Removing registered shop accounts',
              });
            }
          }
        }

        const deletedCount = ops.filter((o) => o.type === 'delete').length;

        // 4. Optionally reset Website Customization & System Settings back to factory defaults
        const nowIso = new Date().toISOString();
        const resetSettingsPayload: SiteSettings = {
          ...DEFAULT_SITE_SETTINGS,
          updatedAt: nowIso,
        };
        if (opts.resetWebSettings) {
          ops.push({
            type: 'set',
            ref: doc(db, 'settings', 'site'),
            data: stripUndefined(resetSettingsPayload as unknown as Record<string, unknown>),
            stage: 'Resetting website settings & branding',
          });
        }

        // 5. Commit all writes in safe 300-op batches
        const totalOps = Math.max(ops.length, 1);
        const batches = chunkArray(ops, 300);
        let completed = 0;

        for (const chunk of batches) {
          const batch = writeBatch(db);
          for (const op of chunk) {
            if (op.type === 'delete') {
              batch.delete(op.ref);
            } else {
              batch.set(op.ref, op.data);
            }
          }
          await batch.commit();
          completed += chunk.length;
          options?.onProgress?.({
            completed,
            total: totalOps,
            stage: chunk[chunk.length - 1]?.stage || 'Finalizing reset',
          });
        }

        // 6. Clean up local client state and cached browser storage
        serverConfirmedRef.current = {};
        publicCatalogRef.current = { categories: [], products: [] };
        setCategories([]);
        setProducts([]);
        setCatalogReady(true);
        setOrders([]);
        setPayments([]);
        setShopLedgers([]);
        setStockMovements([]);
        setOfflineSales([]);
        setExpenses([]);
        setDeliveryRoutes([]);
        setConversations([]);
        setMessagesByConversation({});
        setNotifications([]);
        setAuditLogs([]);
        setCart([]);
        if (opts.deleteShopAccounts) {
          setUsers((prev) =>
            prev.filter((u) => u.uid === currentUser.uid || u.role === 'super_admin')
          );
        }

        try {
          const allLocalKeys: string[] = [];
          for (let i = 0; i < window.localStorage.length; i++) {
            const key = window.localStorage.key(i);
            if (key) allLocalKeys.push(key);
          }
          const keysToClear = collectLocalStorageKeysToClear(allLocalKeys, {
            resetWebSettings: opts.resetWebSettings,
          });
          keysToClear.forEach((k) => window.localStorage.removeItem(k));
          if (opts.resetWebSettings) {
            window.localStorage.removeItem(ACCENT_CACHE_KEY);
          }
        } catch {
          // Ignore storage restrictions
        }

        if (opts.resetWebSettings) {
          setSettings(resetSettingsPayload);
          applyAccentTokensToDocument(resetSettingsPayload.accentColor);
          writeCachedBrandIdentity({
            logoUrl: resetSettingsPayload.logoUrl,
            brandName: resetSettingsPayload.brandName,
            tagline: resetSettingsPayload.tagline,
            accentColor: resetSettingsPayload.accentColor,
          });
        }

        notifyToast(
          'success',
          `System reset complete: ${deletedCount} records deleted${
            opts.resetWebSettings ? ' and web settings restored to defaults' : ''
          }.`
        );

        return {
          ok: true,
          deletedCount,
          settingsReset: opts.resetWebSettings,
          backupFilename,
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to reset platform data.';
        notifyToast('error', `Reset failed: ${message}`);
        return {
          ok: false,
          deletedCount: 0,
          settingsReset: false,
          backupFilename,
          error: message,
        };
      }
    },
    [isSuperAdmin, currentUser, downloadFullBackupJson, notifyToast]
  );

  const setAutoJunkEnabled = useCallback((enabled: boolean) => {
    setAutoJunkState((prev) => {
      const next: AutoJunkCleanupState = { ...prev, enabled };
      writeAutoJunkCleanupState(next);
      return next;
    });
  }, []);

  const purgeSystemJunkFiles = useCallback(
    async (
      categories: JunkCategoryId[],
      options?: { silent?: boolean; autoRecentMode?: boolean }
    ) => {
      const byCategory: Record<JunkCategoryId, { items: number; bytes: number }> = {
        browser_cache: { items: 0, bytes: 0 },
        stale_notifications: { items: 0, bytes: 0 },
        old_audit_logs: { items: 0, bytes: 0 },
        inactive_hero_slides: { items: 0, bytes: 0 },
      };

      if (!isSuperAdmin || !currentUser) {
        return {
          ok: false,
          removedItems: 0,
          freedBytes: 0,
          byCategory,
          error: 'Only the Executive Admin can remove system junk files.',
        };
      }

      const selected = new Set<JunkCategoryId>(categories);
      if (selected.size === 0) {
        return { ok: true, removedItems: 0, freedBytes: 0, byCategory };
      }

      const categoryErrors: string[] = [];

      // 1. Notifications cleanup (autoRecentMode preserves unread alerts + newest 15 recent read alerts)
      if (selected.has('stale_notifications')) {
        try {
          const { removable } = options?.autoRecentMode
            ? partitionNotificationsForAutoCleanup(notifications)
            : partitionNotificationsForCleanup(notifications);
          const validRemovable = removable.filter((n) => isValidFirestoreDocId(n.id));
          if (validRemovable.length > 0) {
            const chunks = chunkArray(validRemovable, 300);
            for (const chunk of chunks) {
              const batch = writeBatch(db);
              for (const notif of chunk) {
                batch.delete(doc(db, 'adminNotifications', notif.id));
              }
              await batch.commit();
              for (const notif of chunk) {
                byCategory.stale_notifications.items += 1;
                byCategory.stale_notifications.bytes += measureJsonBytes(notif);
              }
            }
          }
        } catch (err) {
          const detail = extractReadableErrorMessage(err, 'Permission or network error');
          console.error('Junk cleanup error (adminNotifications):', err);
          categoryErrors.push(`Notifications: ${detail}`);
        }
      }

      // 2. Old & Excess Activity Logs (isolated collection batch, preserving newest 25)
      if (selected.has('old_audit_logs')) {
        try {
          const { removable } = partitionAuditLogsForCleanup(auditLogs);
          const validRemovable = removable.filter((l) => isValidFirestoreDocId(l.id));
          if (validRemovable.length > 0) {
            const chunks = chunkArray(validRemovable, 300);
            for (const chunk of chunks) {
              const batch = writeBatch(db);
              for (const log of chunk) {
                batch.delete(doc(db, 'auditLogs', log.id));
              }
              await batch.commit();
              for (const log of chunk) {
                byCategory.old_audit_logs.items += 1;
                byCategory.old_audit_logs.bytes += measureJsonBytes(log);
              }
            }
          }
        } catch (err) {
          const detail = extractReadableErrorMessage(err, 'Permission or network error');
          console.error('Junk cleanup error (auditLogs):', err);
          categoryErrors.push(`Activity logs: ${detail}`);
        }
      }

      // 3. Disabled / Inactive Hero Banner Slides (direct Firestore update without cache/audit side effects)
      if (selected.has('inactive_hero_slides')) {
        try {
          const { inactive, active } = partitionHeroSlidesForCleanup(settings.heroSlides);
          if (inactive.length > 0) {
            const cleanedActive = active.map((slide) =>
              stripUndefined(slide as unknown as Record<string, unknown>)
            );
            const nowIso = new Date().toISOString();
            if (selected.has('browser_cache') && !options?.autoRecentMode) {
              suppressNextBrandCacheRef.current = true;
            }
            const nextSettings: SiteSettings = {
              ...settings,
              heroSlides: active,
              updatedAt: nowIso,
            };
            await setDoc(
              doc(db, 'settings', 'site'),
              stripUndefined({
                ...nextSettings,
                heroSlides: cleanedActive,
              } as unknown as Record<string, unknown>)
            );
            setSettings(nextSettings);
            byCategory.inactive_hero_slides = {
              items: inactive.length,
              bytes: inactive.reduce((sum, s) => sum + measureJsonBytes(s), 0),
            };
          }
        } catch (err) {
          suppressNextBrandCacheRef.current = false;
          const detail = extractReadableErrorMessage(err, 'Could not update hero slides');
          console.error('Junk cleanup error (inactive_hero_slides):', err);
          categoryErrors.push(`Disabled hero slides: ${detail}`);
        }
      }

      // 4. Browser Cache & Temporary Client Files
      if (selected.has('browser_cache')) {
        try {
          const cacheReport = await clearAppCachesSafely({
            preserveRecentStartupCache: Boolean(options?.autoRecentMode),
          });
          // Preserve live accent styling in memory
          applyAccentTokensToDocument(settings.accentColor, Boolean(options?.autoRecentMode));
          byCategory.browser_cache = {
            items: cacheReport.totalItemsCleared,
            bytes: cacheReport.freedBytes,
          };
        } catch (err) {
          const detail = extractReadableErrorMessage(err, 'Could not clear browser cache');
          console.error('Junk cleanup error (browser_cache):', err);
          categoryErrors.push(`Browser cache: ${detail}`);
        }
      }

      const removedItems = Object.values(byCategory).reduce((sum, v) => sum + v.items, 0);
      const freedBytes = Object.values(byCategory).reduce((sum, v) => sum + v.bytes, 0);

      if (categoryErrors.length > 0) {
        const errorSummary = categoryErrors.join(' · ');
        if (!options?.silent) {
          if (removedItems > 0) {
            notifyToast(
              'error',
              `Cleaned ${removedItems} item${removedItems === 1 ? '' : 's'} (${formatStorageBytes(
                freedBytes
              )}), but some items could not be removed: ${errorSummary}`
            );
          } else {
            notifyToast('error', `Junk cleanup failed: ${errorSummary}`);
          }
        }
        return {
          ok: false,
          removedItems,
          freedBytes,
          byCategory,
          error: errorSummary,
        };
      }

      if (!options?.silent) {
        if (removedItems > 0) {
          notifyToast(
            'success',
            `Removed ${removedItems} junk item${removedItems === 1 ? '' : 's'} (${formatStorageBytes(
              freedBytes
            )} reclaimed). All business data kept safe.`
          );
        } else {
          notifyToast('info', 'No junk files found in the selected categories.');
        }
      }

      return {
        ok: true,
        removedItems,
        freedBytes,
        byCategory,
      };
    },
    [isSuperAdmin, currentUser, settings, notifications, auditLogs, notifyToast]
  );

  // Automatic Scheduled Junk Cleanup (preserves all business data & last recent logs/alerts/startup cache)
  const purgeSystemJunkRef = useRef(purgeSystemJunkFiles);
  purgeSystemJunkRef.current = purgeSystemJunkFiles;

  useEffect(() => {
    if (!authReady || !autoJunkState.enabled) return;

    const runScheduledAutoCleanup = async () => {
      if (autoJunkInFlightRef.current) return;
      const latest = readAutoJunkCleanupState();
      if (!shouldTriggerAutoJunkCleanup(latest)) return;

      autoJunkInFlightRef.current = true;
      try {
        if (isSignedIn && isSuperAdmin) {
          const result = await purgeSystemJunkRef.current(
            ['stale_notifications', 'old_audit_logs', 'inactive_hero_slides', 'browser_cache'],
            { silent: true, autoRecentMode: true }
          );
          if (result.ok) {
            const nextState: AutoJunkCleanupState = {
              enabled: true,
              lastRunAt: new Date().toISOString(),
              lastRemovedItems: result.removedItems,
              lastFreedBytes: result.freedBytes,
              totalRemovedItems: latest.totalRemovedItems + result.removedItems,
            };
            writeAutoJunkCleanupState(nextState);
            setAutoJunkState(nextState);
            if (result.removedItems > 0) {
              notifyToast(
                'info',
                `Auto-cleaned ${result.removedItems} junk item${
                  result.removedItems === 1 ? '' : 's'
                } (${formatStorageBytes(result.freedBytes)}); business data & recent history kept.`
              );
            }
          }
        } else {
          const cacheReport = await clearAppCachesSafely({ preserveRecentStartupCache: true });
          const nextState: AutoJunkCleanupState = {
            enabled: true,
            lastRunAt: new Date().toISOString(),
            lastRemovedItems: cacheReport.totalItemsCleared,
            lastFreedBytes: cacheReport.freedBytes,
            totalRemovedItems: latest.totalRemovedItems + cacheReport.totalItemsCleared,
          };
          writeAutoJunkCleanupState(nextState);
          setAutoJunkState(nextState);
        }
      } finally {
        autoJunkInFlightRef.current = false;
      }
    };

    const initialTimer = window.setTimeout(() => {
      void runScheduledAutoCleanup();
    }, 5500);
    const intervalId = window.setInterval(() => {
      void runScheduledAutoCleanup();
    }, 30 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void runScheduledAutoCleanup();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [authReady, isSignedIn, isSuperAdmin, autoJunkState.enabled, notifyToast]);

  // --- Comprehensive Edit & Delete Operations Across All Saved Collections ---
  const adminEditOrder = useCallback(
    async (
      orderId: string,
      updates: {
        items?: Order['items'];
        deliveryAddress?: string;
        deliveryLat?: number;
        deliveryLng?: number;
        shopPhone?: string;
        notes?: string;
        status?: OrderStatus;
      }
    ) => {
      if (!isSuperAdmin || !currentUser) return;
      const order = orders.find((o) => o.id === orderId);
      if (!order) return;
      const now = new Date().toISOString();
      const nextItems = updates.items && updates.items.length > 0 ? updates.items : order.items;
      const totals = recalculateOrderItemsTotals(nextItems, order.cashReceived);
      if (totals.items.length === 0) {
        notifyToast('error', 'An order must contain at least one product with quantity >= 1.');
        return;
      }

      const nextStatus = updates.status ?? order.status;
      const flags = computeOrderStatusTransitionFlags(
        order.status,
        nextStatus,
        order.statusHistory
      );
      const trimmedNote = updates.notes !== undefined ? updates.notes.trim() : undefined;
      const historyNote = flags.statusChanged
        ? trimmedNote
          ? `Status changed to ${nextStatus} during order edit — ${trimmedNote}`
          : `Status changed from ${order.status} to ${nextStatus} during order edit`
        : 'Order edited by Executive Admin';

      const updatedOrder: Order = stripUndefined({
        ...order,
        items: totals.items,
        subtotal: totals.subtotal,
        grandTotal: totals.grandTotal,
        costOfGoods: totals.costOfGoods,
        outstandingBalance: flags.clearsOutstanding ? 0 : totals.outstandingBalance,
        paymentStatus: totals.paymentStatus,
        deliveryAddress: updates.deliveryAddress?.trim() || order.deliveryAddress,
        deliveryLat:
          typeof updates.deliveryLat === 'number' && Number.isFinite(updates.deliveryLat)
            ? updates.deliveryLat
            : order.deliveryLat,
        deliveryLng:
          typeof updates.deliveryLng === 'number' && Number.isFinite(updates.deliveryLng)
            ? updates.deliveryLng
            : order.deliveryLng,
        shopPhone: updates.shopPhone !== undefined ? updates.shopPhone.trim() : order.shopPhone,
        notes: trimmedNote !== undefined ? trimmedNote : order.notes,
        status: nextStatus,
        rejectionReason:
          nextStatus === 'Rejected' && flags.statusChanged
            ? trimmedNote || 'Rejected by administrator'
            : order.rejectionReason,
        deliveryProof:
          nextStatus === 'Delivered' && flags.statusChanged
            ? stripUndefined({
                recipientName: order.shopName,
                deliveredAt: now,
                remarks: trimmedNote || undefined,
              })
            : order.deliveryProof,
        statusHistory: [
          ...order.statusHistory,
          stripUndefined({
            status: nextStatus,
            timestamp: now,
            actor: currentUser.fullName,
            note: historyNote,
          }),
        ],
        updatedAt: now,
      });

      const shopNotif: AppNotification | null = flags.statusChanged
        ? {
            id: makeId('notif'),
            recipientUid: order.shopId,
            recipientRole: 'shop',
            title: `Order ${order.orderNumber}: ${nextStatus}`,
            body: trimmedNote
              ? `${order.orderNumber} is now ${nextStatus}. ${trimmedNote}`
              : `Your order ${order.orderNumber} moved to ${nextStatus}.`,
            category: 'order',
            referenceId: order.id,
            read: false,
            createdAt: now,
          }
        : null;

      // Keep shop ledger entries aligned with both edited totals and status lifecycle transitions
      const isNextRecognized = ['Approved', 'Delivered', 'Completed'].includes(nextStatus);
      const existingOrderDebit = shopLedgers.find(
        (l) =>
          l.shopId === order.shopId &&
          l.entryType === 'order_debit' &&
          l.referenceId === order.orderNumber
      );
      const ledgerWrites: ShopLedgerEntry[] = [];
      if (flags.isNowApproved) {
        if (existingOrderDebit) {
          if (Math.abs(existingOrderDebit.debit - totals.grandTotal) >= 0.01) {
            ledgerWrites.push({ ...existingOrderDebit, debit: totals.grandTotal });
          }
        } else {
          ledgerWrites.push({
            id: makeId('led'),
            shopId: order.shopId,
            shopName: order.shopName,
            entryType: 'order_debit',
            referenceId: order.orderNumber,
            description: `Approved Wholesale Order ${order.orderNumber}`,
            debit: totals.grandTotal,
            credit: 0,
            createdAt: now,
          });
        }
      } else if (flags.isNowReturned) {
        if (existingOrderDebit && Math.abs(existingOrderDebit.debit - totals.grandTotal) >= 0.01) {
          ledgerWrites.push({ ...existingOrderDebit, debit: totals.grandTotal });
        }
        ledgerWrites.push({
          id: makeId('led'),
          shopId: order.shopId,
          shopName: order.shopName,
          entryType: 'return_adjustment',
          referenceId: order.orderNumber,
          description: `Return Credit for ${order.orderNumber}`,
          debit: 0,
          credit: totals.grandTotal,
          createdAt: now,
        });
      } else if (flags.wasRecognized && flags.isNowRejectedOrCancelled) {
        // Keep original order_debit intact for audit accuracy and post reversal credit
        ledgerWrites.push({
          id: makeId('led'),
          shopId: order.shopId,
          shopName: order.shopName,
          entryType: 'return_adjustment',
          referenceId: order.orderNumber,
          description: `Cancelled Order Reversal ${order.orderNumber}`,
          debit: 0,
          credit: order.grandTotal,
          createdAt: now,
        });
      } else if (existingOrderDebit && !flags.clearsOutstanding) {
        if (Math.abs(existingOrderDebit.debit - totals.grandTotal) >= 0.01) {
          ledgerWrites.push({ ...existingOrderDebit, debit: totals.grandTotal });
        }
      } else if (!existingOrderDebit && isNextRecognized) {
        ledgerWrites.push({
          id: makeId('led'),
          shopId: order.shopId,
          shopName: order.shopName,
          entryType: 'order_debit',
          referenceId: order.orderNumber,
          description: `Approved Wholesale Order ${order.orderNumber}`,
          debit: totals.grandTotal,
          credit: 0,
          createdAt: now,
        });
      }

      try {
        await runTransaction(db, async (tx) => {
          // Firestore requires ALL reads to execute BEFORE ANY writes in a transaction.
          const prevQtyByProductId = new Map<string, number>();
          for (const line of order.items) {
            const qty = Math.max(0, Number(line.quantity) || 0);
            if (!line.productId || qty <= 0) continue;
            prevQtyByProductId.set(
              line.productId,
              (prevQtyByProductId.get(line.productId) || 0) + qty
            );
          }

          const nextQtyByProductId = new Map<string, number>();
          for (const line of totals.items) {
            const qty = Math.max(0, Number(line.quantity) || 0);
            if (!line.productId || qty <= 0) continue;
            nextQtyByProductId.set(
              line.productId,
              (nextQtyByProductId.get(line.productId) || 0) + qty
            );
          }

          const allProductIds = new Set<string>([
            ...prevQtyByProductId.keys(),
            ...nextQtyByProductId.keys(),
          ]);

          const shouldUpdateStock =
            flags.isNowRejectedOrCancelled ||
            flags.isNowDelivered ||
            flags.isNowReturned ||
            (!flags.wasStockDeducted &&
              !['Rejected', 'Cancelled', 'Returned'].includes(nextStatus));

          const productUpdates: {
            ref: ReturnType<typeof doc>;
            availableStock: number;
            reservedStock: number;
            returnedStock: number;
          }[] = [];

          if (shouldUpdateStock && allProductIds.size > 0) {
            const reads = await Promise.all(
              Array.from(allProductIds).map(async (productId) => {
                const pRef = doc(db, 'products', productId);
                const snap = await tx.get(pRef);
                return {
                  pRef,
                  snap,
                  prevQty: prevQtyByProductId.get(productId) || 0,
                  nextQty: nextQtyByProductId.get(productId) || 0,
                };
              })
            );

            for (const { pRef, snap, prevQty, nextQty } of reads) {
              if (!snap.exists()) continue;
              const prod = snap.data() as Product;
              let updatedProd: Product = prod;
              let changed = false;

              if (flags.isNowRejectedOrCancelled) {
                if (prevQty > 0) {
                  updatedProd = releaseReservedStock(prod, prevQty);
                  changed = true;
                }
              } else if (flags.isNowDelivered) {
                if (prevQty > 0 || nextQty > 0) {
                  // Release prior reservation back to available, then deduct the final edited qty
                  const afterRelease =
                    prevQty > 0 ? releaseReservedStock(prod, prevQty) : prod;
                  updatedProd = {
                    ...afterRelease,
                    availableStock: Math.max(0, afterRelease.availableStock - nextQty),
                  };
                  changed = true;
                }
              } else if (flags.isNowReturned) {
                if (nextQty > 0) {
                  updatedProd = applyReturnToStock(prod, nextQty, true);
                  changed = true;
                }
              } else {
                // Status remains un-deducted: reconcile reservation delta from edited quantities
                const delta = nextQty - prevQty;
                if (delta > 0) {
                  const reservable = Math.min(Math.max(0, prod.availableStock), delta);
                  if (reservable > 0) {
                    updatedProd = {
                      ...prod,
                      availableStock: prod.availableStock - reservable,
                      reservedStock: prod.reservedStock + reservable,
                    };
                    changed = true;
                  }
                } else if (delta < 0) {
                  const releaseQty = Math.min(Math.max(0, prod.reservedStock), -delta);
                  if (releaseQty > 0) {
                    updatedProd = {
                      ...prod,
                      availableStock: prod.availableStock + releaseQty,
                      reservedStock: prod.reservedStock - releaseQty,
                    };
                    changed = true;
                  }
                }
              }

              if (changed) {
                productUpdates.push({
                  ref: pRef,
                  availableStock: Math.max(0, updatedProd.availableStock),
                  reservedStock: Math.max(0, updatedProd.reservedStock),
                  returnedStock: Math.max(0, updatedProd.returnedStock ?? 0),
                });
              }
            }
          }

          // Perform all writes only after all reads have completed
          for (const upd of productUpdates) {
            tx.update(upd.ref, {
              availableStock: upd.availableStock,
              reservedStock: upd.reservedStock,
              returnedStock: upd.returnedStock,
              updatedAt: now,
            });
          }

          tx.set(doc(db, 'users', order.shopId, 'orders', order.id), updatedOrder);
          tx.set(doc(db, 'adminOrders', order.id), updatedOrder);
          for (const entry of ledgerWrites) {
            tx.set(doc(db, 'users', order.shopId, 'ledgers', entry.id), entry);
          }
          if (shopNotif) {
            tx.set(doc(db, 'users', order.shopId, 'notifications', shopNotif.id), shopNotif);
          }
        });

        await appendAudit(
          flags.statusChanged ? `ORDER_${nextStatus.toUpperCase()}` : 'ORDER_EDITED',
          'Order',
          flags.statusChanged
            ? `${order.orderNumber} edited & moved ${order.status} -> ${nextStatus} (${totals.items.length} products, ${settings.currencySymbol}${totals.grandTotal})`
            : `${order.orderNumber} updated (${totals.items.length} products, ${settings.currencySymbol}${totals.grandTotal})`,
          order.id
        );
        notifyToast(
          'success',
          flags.statusChanged
            ? `Order ${order.orderNumber} saved and updated to ${nextStatus}.`
            : `Order ${order.orderNumber} updated.`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${order.shopId}/orders/${order.id}`);
      }
    },
    [appendAudit, currentUser, isSuperAdmin, notifyToast, orders, settings.currencySymbol, shopLedgers]
  );

  const adminDeleteOrder = useCallback(
    async (orderId: string) => {
      if (!isSuperAdmin) return;
      const order = orders.find((o) => o.id === orderId);
      if (!order) return;
      const now = new Date().toISOString();
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'users', order.shopId, 'orders', order.id));
        batch.delete(doc(db, 'adminOrders', order.id));
        // Remove linked order_debit ledger entry so deleted orders never leave ghost debt
        shopLedgers
          .filter((l) => l.shopId === order.shopId && l.referenceId === order.orderNumber && l.entryType === 'order_debit')
          .forEach((l) => {
            batch.delete(doc(db, 'users', order.shopId, 'ledgers', l.id));
          });
        if (order.status === 'Pending') {
          order.items.forEach((line) => {
            const prod = products.find((p) => p.id === line.productId);
            if (prod) {
              const released = releaseReservedStock(prod, line.quantity);
              batch.update(doc(db, 'products', prod.id), {
                availableStock: released.availableStock,
                reservedStock: released.reservedStock,
                updatedAt: now,
              });
            }
          });
        }
        await batch.commit();
        await appendAudit('ORDER_DELETED', 'Order', `Deleted ${order.orderNumber} (${order.shopName})`, order.id);
        notifyToast('info', `Order ${order.orderNumber} deleted permanently.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${order.shopId}/orders/${order.id}`);
      }
    },
    [appendAudit, isSuperAdmin, notifyToast, orders, products, shopLedgers]
  );

  const updatePaymentRecord = useCallback(
    async (
      paymentId: string,
      shopId: string,
      updates: {
        amount: number;
        method: PaymentMethod;
        collectedBy?: string;
        notes?: string;
      }
    ) => {
      if (!isSuperAdmin) return;
      const existing = payments.find((p) => p.id === paymentId && p.shopId === shopId);
      if (!existing) return;
      const cleanAmount = roundMoney(Number(updates.amount));
      const now = new Date().toISOString();
      const linkedOrder = existing.orderId ? orders.find((o) => o.id === existing.orderId) : undefined;

      if (linkedOrder) {
        if (!Number.isFinite(cleanAmount) || cleanAmount < 0 || cleanAmount > linkedOrder.grandTotal + 0.01) {
          notifyToast(
            'error',
            `Cash received must be between ${settings.currencySymbol}0 and ${settings.currencySymbol}${linkedOrder.grandTotal.toLocaleString('en-IN')}.`
          );
          return;
        }
        const prevReceived = roundMoney(
          Math.min(linkedOrder.grandTotal, Math.max(0, Number(linkedOrder.cashReceived) || 0))
        );
        let orderPatch: {
          cashReceived: number;
          outstandingBalance: number;
          paymentStatus: 'Unpaid' | 'Partial' | 'Paid';
          delta: number;
        };
        try {
          orderPatch = setOrderCashReceived(linkedOrder, cleanAmount);
        } catch (err) {
          notifyToast('error', err instanceof Error ? err.message : 'Invalid cash received amount.');
          return;
        }

        const amountChanged = Math.abs(orderPatch.delta) > 0.009;
        const singleState = buildSingleOrderPaymentState({
          existingPayments: payments,
          orderId: linkedOrder.id,
          orderNumber: linkedOrder.orderNumber,
          shopId: linkedOrder.shopId,
          shopName: existing.shopName || linkedOrder.shopName,
          orderTotal: roundMoney(linkedOrder.grandTotal),
          items: buildPaymentRecordItems(linkedOrder.items),
          prevReceived,
          nextTotal: orderPatch.cashReceived,
          method: updates.method,
          collectedBy: updates.collectedBy?.trim() || existing.collectedBy || currentUser?.fullName,
          notes: updates.notes !== undefined ? updates.notes.trim() : existing.notes,
          now,
          makeId,
          makeReceiptNumber: () => existing.receiptNumber,
          appendHistory: amountChanged,
        });

        try {
          const batch = writeBatch(db);
          batch.set(
            doc(db, 'users', shopId, 'payments', singleState.paymentDoc.id),
            singleState.paymentDoc
          );

          const dupReceipts = new Set<string>();
          for (const dup of singleState.duplicatePaymentsToDelete) {
            dupReceipts.add(dup.receiptNumber);
            batch.delete(doc(db, 'users', shopId, 'payments', dup.id));
          }
          if (dupReceipts.size > 0) {
            shopLedgers
              .filter(
                (l) =>
                  l.shopId === shopId &&
                  l.entryType === 'cash_credit' &&
                  l.referenceId &&
                  dupReceipts.has(l.referenceId) &&
                  l.referenceId !== singleState.receiptNumber
              )
              .forEach((l) => batch.delete(doc(db, 'users', shopId, 'ledgers', l.id)));
          }

          const matchingLedgers = shopLedgers.filter(
            (l) =>
              l.shopId === shopId &&
              l.entryType === 'cash_credit' &&
              l.referenceId === singleState.receiptNumber
          );
          const ledgerDescription = `Cash Received ${settings.currencySymbol}${orderPatch.cashReceived} (${singleState.receiptNumber}) for ${linkedOrder.orderNumber} (${singleState.collectionState.status})`;
          if (matchingLedgers.length > 0) {
            batch.set(doc(db, 'users', shopId, 'ledgers', matchingLedgers[0].id), {
              ...matchingLedgers[0],
              description: ledgerDescription,
              debit: 0,
              credit: orderPatch.cashReceived,
            });
            matchingLedgers.slice(1).forEach((extra) => {
              batch.delete(doc(db, 'users', shopId, 'ledgers', extra.id));
            });
          } else if (orderPatch.cashReceived > 0) {
            const ledgerEntry: ShopLedgerEntry = {
              id: makeId('led'),
              shopId,
              shopName: singleState.paymentDoc.shopName,
              entryType: 'cash_credit',
              referenceId: singleState.receiptNumber,
              description: ledgerDescription,
              debit: 0,
              credit: orderPatch.cashReceived,
              createdAt: now,
            };
            batch.set(doc(db, 'users', shopId, 'ledgers', ledgerEntry.id), ledgerEntry);
          }

          const nextOrder: Order = stripUndefined({
            ...linkedOrder,
            cashReceived: orderPatch.cashReceived,
            outstandingBalance: orderPatch.outstandingBalance,
            paymentStatus: orderPatch.paymentStatus,
            updatedAt: now,
          });
          batch.set(doc(db, 'users', linkedOrder.shopId, 'orders', linkedOrder.id), nextOrder);
          batch.set(doc(db, 'adminOrders', linkedOrder.id), nextOrder);

          await batch.commit();
          await appendAudit(
            'PAYMENT_EDITED',
            'Payment',
            `${singleState.receiptNumber} (${linkedOrder.orderNumber}) set to ${settings.currencySymbol}${orderPatch.cashReceived}`,
            singleState.paymentDoc.id
          );
          notifyToast(
            'success',
            `${singleState.receiptNumber} updated (${settings.currencySymbol}${orderPatch.cashReceived.toLocaleString('en-IN')}).`
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${shopId}/payments/${paymentId}`);
        }
        return;
      }

      if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
        notifyToast('error', 'Payment amount must be greater than zero.');
        return;
      }

      try {
        const batch = writeBatch(db);
        const amountChanged = Math.abs(cleanAmount - existing.amount) > 0.009;
        const nextHistory = amountChanged
          ? appendCashHistoryEntry(existing.cashHistory, {
              id: makeId('pch'),
              amount: cleanAmount,
              previousAmount: roundMoney(existing.amount),
              delta: roundMoney(cleanAmount - existing.amount),
              method: updates.method,
              collectedBy: updates.collectedBy?.trim() || existing.collectedBy,
              notes: updates.notes !== undefined ? updates.notes.trim() : existing.notes,
              updatedAt: now,
            })
          : existing.cashHistory;

        const updatedPayment: PaymentRecord = stripUndefined({
          ...existing,
          amount: cleanAmount,
          method: updates.method,
          collectedBy: updates.collectedBy?.trim() || existing.collectedBy,
          notes: updates.notes !== undefined ? updates.notes.trim() : existing.notes,
          cashHistory: nextHistory,
          updatedAt: now,
        });

        batch.set(doc(db, 'users', shopId, 'payments', paymentId), updatedPayment);
        const linkedLedger = shopLedgers.find(
          (l) => l.shopId === shopId && l.entryType === 'cash_credit' && l.referenceId === existing.receiptNumber
        );
        if (linkedLedger) {
          batch.set(doc(db, 'users', shopId, 'ledgers', linkedLedger.id), {
            ...linkedLedger,
            credit: cleanAmount,
          });
        }
        await batch.commit();
        await appendAudit(
          'PAYMENT_EDITED',
          'Payment',
          `${existing.receiptNumber} updated to ${settings.currencySymbol}${cleanAmount}`,
          paymentId
        );
        notifyToast('success', `Payment ${existing.receiptNumber} updated.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${shopId}/payments/${paymentId}`);
      }
    },
    [appendAudit, currentUser?.fullName, isSuperAdmin, notifyToast, orders, payments, settings.currencySymbol, shopLedgers]
  );

  const deletePaymentRecord = useCallback(
    async (paymentId: string, shopId: string) => {
      if (!isSuperAdmin) return;
      const existing = payments.find((p) => p.id === paymentId && p.shopId === shopId);
      if (!existing) return;
      const now = new Date().toISOString();
      const linkedOrder = existing.orderId ? orders.find((o) => o.id === existing.orderId) : undefined;

      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'users', shopId, 'payments', paymentId));
        // Remove linked cash_credit ledger entry so deleted payments do not keep phantom credit
        shopLedgers
          .filter((l) => l.shopId === shopId && l.entryType === 'cash_credit' && l.referenceId === existing.receiptNumber)
          .forEach((l) => {
            batch.delete(doc(db, 'users', shopId, 'ledgers', l.id));
          });
        if (linkedOrder) {
          const remaining = payments
            .filter((p) => p.orderId === linkedOrder.id && p.id !== paymentId)
            .map((p) => ({ amount: p.amount }));
          const recomputed = recalculateOrderAfterPaymentsChange(linkedOrder.grandTotal, remaining);
          const nextOrder: Order = {
            ...linkedOrder,
            cashReceived: recomputed.cashReceived,
            outstandingBalance: recomputed.outstandingBalance,
            paymentStatus: recomputed.paymentStatus,
            updatedAt: now,
          };
          batch.set(doc(db, 'users', linkedOrder.shopId, 'orders', linkedOrder.id), nextOrder);
          batch.set(doc(db, 'adminOrders', linkedOrder.id), nextOrder);
        }
        await batch.commit();
        await appendAudit(
          'PAYMENT_DELETED',
          'Payment',
          `Deleted ${existing.receiptNumber} (${settings.currencySymbol}${existing.amount})`,
          paymentId
        );
        notifyToast('info', `Payment ${existing.receiptNumber} deleted.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${shopId}/payments/${paymentId}`);
      }
    },
    [appendAudit, isSuperAdmin, notifyToast, orders, payments, settings.currencySymbol, shopLedgers]
  );

  const updateLedgerEntry = useCallback(
    async (
      entryId: string,
      shopId: string,
      updates: {
        entryType: ShopLedgerEntry['entryType'];
        description: string;
        debit: number;
        credit: number;
      }
    ) => {
      if (!isSuperAdmin) return;
      const existing = shopLedgers.find((l) => l.id === entryId && l.shopId === shopId);
      if (!existing) return;
      const nextEntry: ShopLedgerEntry = {
        ...existing,
        entryType: updates.entryType,
        description: updates.description.trim() || existing.description,
        debit: roundMoney(Math.max(0, Number(updates.debit) || 0)),
        credit: roundMoney(Math.max(0, Number(updates.credit) || 0)),
      };
      try {
        await setDoc(doc(db, 'users', shopId, 'ledgers', entryId), nextEntry);
        await appendAudit('LEDGER_ENTRY_EDITED', 'ShopLedger', `Edited ledger entry for ${existing.shopName}`, entryId);
        notifyToast('success', 'Ledger entry updated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${shopId}/ledgers/${entryId}`);
      }
    },
    [appendAudit, isSuperAdmin, notifyToast, shopLedgers]
  );

  const deleteLedgerEntry = useCallback(
    async (entryId: string, shopId: string) => {
      if (!isSuperAdmin) return;
      try {
        await deleteDoc(doc(db, 'users', shopId, 'ledgers', entryId));
        await appendAudit('LEDGER_ENTRY_DELETED', 'ShopLedger', `Deleted ledger entry ${entryId}`, entryId);
        notifyToast('info', 'Ledger entry deleted.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${shopId}/ledgers/${entryId}`);
      }
    },
    [appendAudit, isSuperAdmin, notifyToast]
  );

  const updateStockMovement = useCallback(
    async (movementId: string, updates: { note?: string; referenceId?: string }) => {
      if (!isSuperAdmin) return;
      const existing = stockMovements.find((m) => m.id === movementId);
      if (!existing) return;
      try {
        await updateDoc(
          doc(db, 'stockMovements', movementId),
          stripUndefined({
            note: updates.note !== undefined ? updates.note.trim() : existing.note,
            referenceId:
              updates.referenceId !== undefined ? updates.referenceId.trim() : existing.referenceId,
          })
        );
        notifyToast('success', 'Stock movement record updated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `stockMovements/${movementId}`);
      }
    },
    [isSuperAdmin, notifyToast, stockMovements]
  );

  const deleteStockMovement = useCallback(
    async (movementId: string) => {
      if (!isSuperAdmin) return;
      try {
        await deleteDoc(doc(db, 'stockMovements', movementId));
        await appendAudit('STOCK_MOVEMENT_DELETED', 'StockMovement', `Deleted stock movement ${movementId}`, movementId);
        notifyToast('info', 'Stock movement record deleted.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `stockMovements/${movementId}`);
      }
    },
    [appendAudit, isSuperAdmin, notifyToast]
  );

  const updateOfflineSale = useCallback(
    async (
      saleId: string,
      updates: {
        customerName: string;
        customerPhone?: string;
        discount: number;
        cashReceived: number;
        paymentMethod: string;
        notes?: string;
      }
    ) => {
      if (!isSuperAdmin) return;
      const existing = offlineSales.find((s) => s.id === saleId);
      if (!existing) return;
      const recomputed = recalculateOfflineSaleValues(existing, {
        discount: updates.discount,
        cashReceived: updates.cashReceived,
      });
      const now = new Date().toISOString();
      try {
        await updateDoc(
          doc(db, 'offlineSales', saleId),
          stripUndefined({
            customerName: updates.customerName.trim() || existing.customerName,
            customerPhone: updates.customerPhone !== undefined ? updates.customerPhone.trim() : existing.customerPhone,
            discount: recomputed.discount,
            grandTotal: recomputed.grandTotal,
            cashReceived: recomputed.cashReceived,
            outstandingBalance: recomputed.outstandingBalance,
            paymentStatus: recomputed.paymentStatus,
            paymentMethod: updates.paymentMethod.trim() || existing.paymentMethod,
            notes: updates.notes !== undefined ? updates.notes.trim() : existing.notes,
            updatedAt: now,
          })
        );
        await appendAudit('OFFLINE_SALE_EDITED', 'OfflineSale', `Edited ${existing.transactionId}`, saleId);
        notifyToast('success', `Offline sale ${existing.transactionId} updated.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `offlineSales/${saleId}`);
      }
    },
    [appendAudit, isSuperAdmin, notifyToast, offlineSales]
  );

  const deleteOfflineSale = useCallback(
    async (saleId: string) => {
      if (!isSuperAdmin) return;
      const existing = offlineSales.find((s) => s.id === saleId);
      try {
        await deleteDoc(doc(db, 'offlineSales', saleId));
        await appendAudit(
          'OFFLINE_SALE_DELETED',
          'OfflineSale',
          `Deleted ${existing?.transactionId || saleId}`,
          saleId
        );
        notifyToast('info', `Offline sale ${existing?.transactionId || ''} deleted.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `offlineSales/${saleId}`);
      }
    },
    [appendAudit, isSuperAdmin, notifyToast, offlineSales]
  );

  const updateExpense = useCallback(
    async (
      expenseId: string,
      updates: {
        category: string;
        amount: number;
        description: string;
        paymentMethod: string;
        source: 'online' | 'offline' | 'shared';
        reversed?: boolean;
      }
    ) => {
      if (!isSuperAdmin) return;
      const existing = expenses.find((e) => e.id === expenseId);
      if (!existing) return;
      const cleanAmount = roundMoney(Number(updates.amount));
      if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
        notifyToast('error', 'Expense amount must be greater than zero.');
        return;
      }
      const now = new Date().toISOString();
      try {
        await updateDoc(doc(db, 'expenses', expenseId), {
          category: updates.category,
          amount: cleanAmount,
          description: updates.description.trim() || existing.description,
          paymentMethod: updates.paymentMethod.trim() || existing.paymentMethod,
          source: updates.source,
          reversed: updates.reversed ?? existing.reversed,
          updatedAt: now,
        });
        await appendAudit('EXPENSE_EDITED', 'Expense', `Edited ${existing.transactionId} (${updates.category})`, expenseId);
        notifyToast('success', `Expense ${existing.transactionId} updated.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `expenses/${expenseId}`);
      }
    },
    [appendAudit, expenses, isSuperAdmin, notifyToast]
  );

  const deleteExpense = useCallback(
    async (expenseId: string) => {
      if (!isSuperAdmin) return;
      const existing = expenses.find((e) => e.id === expenseId);
      try {
        await deleteDoc(doc(db, 'expenses', expenseId));
        await appendAudit('EXPENSE_DELETED', 'Expense', `Deleted ${existing?.transactionId || expenseId}`, expenseId);
        notifyToast('info', `Expense ${existing?.transactionId || ''} deleted.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `expenses/${expenseId}`);
      }
    },
    [appendAudit, expenses, isSuperAdmin, notifyToast]
  );

  const adminDeleteShop = useCallback(
    async (uid: string) => {
      if (!isSuperAdmin) return;
      const target = users.find((u) => u.uid === uid);
      if (!target) return;
      if (target.role === 'super_admin') {
        notifyToast('error', 'The Super Administrator account cannot be deleted.');
        return;
      }
      try {
        await deleteDoc(doc(db, 'users', uid));
        await appendAudit('SHOP_DELETED', 'User', `Deleted shop profile ${target.shopName || target.fullName}`, uid);
        notifyToast('info', `Removed ${target.shopName || target.fullName}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
      }
    },
    [appendAudit, isSuperAdmin, notifyToast, users]
  );

  const deleteDeliveryRoute = useCallback(
    async (routeId: string) => {
      if (!isSuperAdmin) return;
      const existing = deliveryRoutes.find((r) => r.id === routeId);
      try {
        await deleteDoc(doc(db, 'deliveryRoutes', routeId));
        await appendAudit('ROUTE_DELETED', 'DeliveryRoute', `Deleted route ${existing?.routeName || routeId}`, routeId);
        notifyToast('info', `Delivery route "${existing?.routeName || ''}" deleted.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `deliveryRoutes/${routeId}`);
      }
    },
    [appendAudit, deliveryRoutes, isSuperAdmin, notifyToast]
  );

  const editChatMessage = useCallback(
    async (shopId: string, messageId: string, newText: string) => {
      if (!currentUser) return;
      const clean = newText.trim().slice(0, 2000);
      if (!clean) return;
      const targetShopId = isSuperAdmin ? shopId : currentUser.uid;
      try {
        await updateDoc(doc(db, 'users', targetShopId, 'messages', messageId), {
          text: clean,
          editedAt: new Date().toISOString(),
        });
        notifyToast('success', 'Message updated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${targetShopId}/messages/${messageId}`);
      }
    },
    [currentUser, isSuperAdmin, notifyToast]
  );

  const deleteChatMessage = useCallback(
    async (shopId: string, messageId: string) => {
      if (!currentUser) return;
      const targetShopId = isSuperAdmin ? shopId : currentUser.uid;
      try {
        await deleteDoc(doc(db, 'users', targetShopId, 'messages', messageId));
        notifyToast('info', 'Message deleted.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${targetShopId}/messages/${messageId}`);
      }
    },
    [currentUser, isSuperAdmin, notifyToast]
  );

  const togglePinChatMessage = useCallback(
    async (shopId: string, messageId: string, pinned: boolean) => {
      if (!currentUser) return;
      const targetShopId = isSuperAdmin ? shopId : currentUser.uid;
      try {
        await updateDoc(doc(db, 'users', targetShopId, 'messages', messageId), { pinned });
        notifyToast('info', pinned ? 'Message pinned to thread.' : 'Message unpinned.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${targetShopId}/messages/${messageId}`);
      }
    },
    [currentUser, isSuperAdmin, notifyToast]
  );

  const toggleReactChatMessage = useCallback(
    async (shopId: string, messageId: string, emoji: string) => {
      if (!currentUser) return;
      const targetShopId = isSuperAdmin ? shopId : currentUser.uid;
      const existingMsg = (messagesByConversation[targetShopId] ?? []).find((m) => m.id === messageId);
      const nextReactions = toggleReactionMap(existingMsg?.reactions, emoji, currentUser.uid);
      try {
        await updateDoc(doc(db, 'users', targetShopId, 'messages', messageId), {
          reactions: nextReactions,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${targetShopId}/messages/${messageId}`);
      }
    },
    [currentUser, isSuperAdmin, messagesByConversation]
  );

  const votePollOption = useCallback(
    async (shopId: string, messageId: string, optionIndex: number, allowMultiple: boolean) => {
      if (!currentUser) return;
      const targetShopId = isSuperAdmin ? shopId : currentUser.uid;
      const existingMsg = (messagesByConversation[targetShopId] ?? []).find(
        (m) => m.id === messageId
      );
      const nextReactions = togglePollVoteMap(
        existingMsg?.reactions,
        optionIndex,
        currentUser.uid,
        allowMultiple
      );
      try {
        await updateDoc(doc(db, 'users', targetShopId, 'messages', messageId), {
          reactions: nextReactions,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${targetShopId}/messages/${messageId}`);
      }
    },
    [currentUser, isSuperAdmin, messagesByConversation]
  );

  const broadcastChatMessage = useCallback(
    async (params: {
      shopIds: string[];
      text: string;
      attachments?: ChatAttachmentInput[];
    }): Promise<number> => {
      if (!currentUser || !isSuperAdmin) return 0;
      const { payloads, lastMessagePreview } = computeOutgoingChatPayloads({
        text: params.text,
        attachments: params.attachments,
      });
      if (payloads.length === 0 || params.shopIds.length === 0) return 0;

      const uniqueIds = Array.from(new Set(params.shopIds));
      const baseNowMs = Date.now();
      let sentCount = 0;
      // Each shop writes: 1 conversation doc + N message docs + 1 notification doc
      const writesPerShop = payloads.length + 2;
      const shopChunkSize = computeBroadcastShopChunkSize(writesPerShop, 400);

      try {
        for (let i = 0; i < uniqueIds.length; i += shopChunkSize) {
          const chunk = uniqueIds.slice(i, i + shopChunkSize);
          const batch = writeBatch(db);
          for (const sid of chunk) {
            const shop = users.find((u) => u.uid === sid);
            const existingConv = conversationsRef.current.find((c) => c.id === sid);
            const notifId = makeId('notif');
            const convUpdatedAt = new Date(baseNowMs + payloads.length).toISOString();

            payloads.forEach((p, idx) => {
              const msgId = makeId('msg');
              const msg: ChatMessage = stripUndefined({
                id: msgId,
                senderUid: currentUser.uid,
                senderRole: 'super_admin' as ChatMessage['senderRole'],
                senderName: currentUser.fullName,
                text: p.text,
                attachmentName: p.attachmentName || undefined,
                attachmentType: p.attachmentType,
                attachmentUrl: p.attachmentUrl || undefined,
                pinned: false,
                read: false,
                // Slight ms offset preserves exact image send ordering
                createdAt: new Date(baseNowMs + idx).toISOString(),
              });
              batch.set(doc(db, 'users', sid, 'messages', msgId), msg);
            });

            const nextConv: Conversation = stripUndefined({
              ...(existingConv ?? {}),
              id: sid,
              shopId: sid,
              shopName: shop?.shopName || existingConv?.shopName || shop?.fullName || 'Shop',
              lastMessage: lastMessagePreview.slice(0, 180),
              unreadByAdmin: 0,
              unreadByShop: (existingConv?.unreadByShop ?? 0) + payloads.length,
              updatedAt: convUpdatedAt,
            });
            const notif: AppNotification = {
              id: notifId,
              recipientUid: sid,
              recipientRole: 'shop',
              title: `Broadcast from ${currentUser.fullName}`,
              body: lastMessagePreview.slice(0, 140),
              category: 'chat',
              referenceId: sid,
              read: false,
              createdAt: convUpdatedAt,
            };
            batch.set(doc(db, 'users', sid, 'conversations', sid), nextConv);
            batch.set(doc(db, 'users', sid, 'notifications', notifId), notif);
            sentCount++;
          }
          await batch.commit();
        }
        const imageCount = (params.attachments ?? []).length;
        await appendAudit(
          'CHAT_BROADCAST_SENT',
          'Chat',
          `Broadcast sent to ${sentCount} shop${sentCount === 1 ? '' : 's'}${
            imageCount > 0 ? ` (${imageCount} image${imageCount === 1 ? '' : 's'})` : ''
          }`
        );
        notifyToast(
          'success',
          `Broadcast sent to ${sentCount} shop${sentCount === 1 ? '' : 's'}${
            imageCount > 0 ? ` with ${imageCount} image${imageCount === 1 ? '' : 's'}` : ''
          }.`
        );
        return sentCount;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'users/broadcast/messages');
        return 0;
      }
    },
    [appendAudit, currentUser, isSuperAdmin, notifyToast, users]
  );

  const value: AppContextValue = {
    authReady,
    catalogReady,
    isSignedIn,
    pendingVerificationEmail,
    currentUser,
    isSuperAdmin,
    theme,
    toggleTheme,
    settings,
    users,
    categories,
    products,
    orders,
    stockMovements,
    payments,
    shopLedgers,
    offlineSales,
    expenses,
    deliveryRoutes,
    conversations,
    messagesByConversation,
    notifications,
    notificationsHydrated,
    auditLogs,
    cart,
    addToCart,
    updateCartQty,
    removeFromCart,
    clearCart,
    saveShoppingList,
    updateShoppingList,
    deleteShoppingList,
    signInWithGoogle,
    syncGoogleProfilePhoto,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    resendVerificationEmail,
    refreshEmailVerification,
    logout,
    completeShopProfile,
    placeOrder,
    updatePendingOrder,
    requestOrderAmendment,
    adminUpdateOrderStatus,
    adminEditOrder,
    adminDeleteOrder,
    recordCashPayment,
    updateOrderCashReceived,
    updatePaymentRecord,
    deletePaymentRecord,
    addManualLedgerAdjustment,
    updateLedgerEntry,
    deleteLedgerEntry,
    saveProduct,
    deleteOrArchiveProduct,
    adjustProductStock,
    updateProductMinStock,
    applyGlobalMinStockToAllProducts,
    updateStockMovement,
    deleteStockMovement,
    saveCategory,
    deleteCategory,
    createOfflineSale,
    recordOfflineSaleCollection,
    updateOfflineSaleCashReceived,
    updateOfflineSale,
    reverseOfflineSale,
    deleteOfflineSale,
    createExpense,
    updateExpense,
    reverseExpense,
    deleteExpense,
    adminUpdateShop,
    adminDeleteShop,
    saveDeliveryRoute,
    deleteDeliveryRoute,
    updateRouteSettlement,
    sendChatMessage,
    editChatMessage,
    deleteChatMessage,
    togglePinChatMessage,
    toggleReactChatMessage,
    votePollOption,
    broadcastChatMessage,
    markConversationRead,
    updateConversationMeta,
    markNotificationRead,
    markAllNotificationsRead,
    archiveNotification,
    deleteNotification,
    updateSiteSettings,
    subscribeToConversation,
    exportFullBackupJson,
    autoBackupState,
    setAutoBackupEnabled,
    downloadFullBackupJson,
    restoreFullBackupJson,
    resetAndDeleteAllData,
    autoJunkState,
    setAutoJunkEnabled,
    purgeSystemJunkFiles,
    notifyToast,
  };

  return (
    <AppContext.Provider value={value}>
      {children}
      <ToastBar toasts={toasts} onDismiss={dismissToast} />
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider.');
  return ctx;
}
