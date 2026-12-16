import type {
  AppNotification,
  AuditLog,
  Category,
  ChatMessage,
  Conversation,
  DeliveryRoute,
  Expense,
  HeroSlide,
  OfflineSale,
  Order,
  PaymentRecord,
  Product,
  ShopLedgerEntry,
  SiteSettings,
  StockMovement,
  UserProfile,
} from '../types';
import {
  AUTO_JUNK_CLEANUP_STORAGE_KEY,
  estimateStorageBytes,
  partitionLocalStorageKeys,
  partitionSessionStorageKeys,
} from './cacheManager';

export type JunkCategoryId =
  | 'browser_cache'
  | 'stale_notifications'
  | 'old_audit_logs'
  | 'inactive_hero_slides';

export const AUDIT_LOG_KEEP_RECENT = 25;
export const AUDIT_LOG_RETENTION_DAYS = 30;
export const NOTIFICATION_AUTO_KEEP_RECENT = 15;
export const NOTIFICATION_AUTO_RETENTION_DAYS = 14;
export const AUTO_JUNK_CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** Standard Cloud Firestore free-tier (Spark) stored data capacity: 1 GiB (1,073,741,824 bytes). */
export const CLOUD_STORAGE_CAPACITY_BYTES = 1024 * 1024 * 1024;

export interface AutoJunkCleanupState {
  enabled: boolean;
  lastRunAt: string | null;
  lastRemovedItems: number;
  lastFreedBytes: number;
  totalRemovedItems: number;
}

export const DEFAULT_AUTO_JUNK_CLEANUP_STATE: AutoJunkCleanupState = {
  enabled: true,
  lastRunAt: null,
  lastRemovedItems: 0,
  lastFreedBytes: 0,
  totalRemovedItems: 0,
};

export function parseAutoJunkCleanupState(raw: string | null | undefined): AutoJunkCleanupState {
  if (!raw) return { ...DEFAULT_AUTO_JUNK_CLEANUP_STATE };
  try {
    const parsed = JSON.parse(raw) as Partial<AutoJunkCleanupState> | null;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_AUTO_JUNK_CLEANUP_STATE };
    }
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      lastRunAt: typeof parsed.lastRunAt === 'string' ? parsed.lastRunAt : null,
      lastRemovedItems:
        typeof parsed.lastRemovedItems === 'number' && Number.isFinite(parsed.lastRemovedItems)
          ? Math.max(0, Math.round(parsed.lastRemovedItems))
          : 0,
      lastFreedBytes:
        typeof parsed.lastFreedBytes === 'number' && Number.isFinite(parsed.lastFreedBytes)
          ? Math.max(0, Math.round(parsed.lastFreedBytes))
          : 0,
      totalRemovedItems:
        typeof parsed.totalRemovedItems === 'number' && Number.isFinite(parsed.totalRemovedItems)
          ? Math.max(0, Math.round(parsed.totalRemovedItems))
          : 0,
    };
  } catch {
    return { ...DEFAULT_AUTO_JUNK_CLEANUP_STATE };
  }
}

export function readAutoJunkCleanupState(): AutoJunkCleanupState {
  if (typeof window === 'undefined') return { ...DEFAULT_AUTO_JUNK_CLEANUP_STATE };
  try {
    return parseAutoJunkCleanupState(window.localStorage.getItem(AUTO_JUNK_CLEANUP_STORAGE_KEY));
  } catch {
    return { ...DEFAULT_AUTO_JUNK_CLEANUP_STATE };
  }
}

export function writeAutoJunkCleanupState(state: AutoJunkCleanupState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTO_JUNK_CLEANUP_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore restricted storage errors
  }
}

export function shouldTriggerAutoJunkCleanup(
  state: AutoJunkCleanupState,
  nowMs: number = Date.now()
): boolean {
  if (!state.enabled) return false;
  if (!state.lastRunAt) return true;
  const lastMs = Date.parse(state.lastRunAt);
  if (!Number.isFinite(lastMs)) return true;
  return nowMs - lastMs >= AUTO_JUNK_CLEANUP_INTERVAL_MS;
}

export interface BrowserJunkMetrics {
  localCacheKeys: string[];
  localCacheBytes: number;
  sessionTempKeys: string[];
  sessionTempBytes: number;
  cacheBucketNames: string[];
  cacheBucketBytes: number;
  totalBytes: number;
  totalItems: number;
  /** Real browser origin storage quota reported by navigator.storage.estimate(), if available */
  browserQuotaBytes?: number | null;
  /** Real browser origin storage usage reported by navigator.storage.estimate(), if available */
  browserUsageBytes?: number | null;
}

export interface StorageCapacitySummary {
  /** Cloud database storage capacity in bytes (default 1 GiB Cloud Firestore quota) */
  cloudCapacityBytes: number;
  /** Cloud database bytes currently stored (Image + Text + Cloud Junk) */
  cloudUsedBytes: number;
  /** Remaining free space inside the Cloud storage capacity */
  cloudFreeBytes: number;
  /** Percentage of total cloud storage capacity used (0 to 100, 2-decimal precision) */
  cloudUsedPercent: number;
  /** Percentage of total cloud storage capacity remaining free (0 to 100, 2-decimal precision) */
  cloudFreePercent: number;
  /** Real browser device storage quota for this web origin, when reported by the browser */
  browserQuotaBytes: number | null;
  /** Real browser origin usage, when reported by the browser */
  browserUsageBytes: number | null;
  /** Remaining free browser origin storage, when reported */
  browserFreeBytes: number | null;
  /** Browser origin usage percentage, when reported */
  browserUsedPercent: number | null;
}

export interface StorageBreakdownItem {
  id: string;
  label: string;
  category: 'image' | 'text' | 'junk' | 'free';
  bytes: number;
  itemCount: number;
  detail: string;
}

export interface JunkBucketSummary {
  id: JunkCategoryId;
  label: string;
  description: string;
  bytes: number;
  itemCount: number;
  targetIds: string[];
  safeNote: string;
}

export interface PrimaryStorageSlice {
  key: 'image' | 'text' | 'junk' | 'free';
  name: string;
  bytes: number;
  percent: number;
  /** Visual arc weight so Image, Text, and Junk slices match relative bar proportions while Available Space stays dominant */
  pieWeight: number;
  count: number;
}

export interface StorageAnalyticsReport {
  totalBytes: number;
  imageBytes: number;
  textBytes: number;
  junkBytes: number;
  imagePercent: number;
  textPercent: number;
  junkPercent: number;
  imageAssetCount: number;
  textRecordCount: number;
  junkItemCount: number;
  primaryPie: PrimaryStorageSlice[];
  imageSubPie: StorageBreakdownItem[];
  textSubPie: StorageBreakdownItem[];
  junkBuckets: JunkBucketSummary[];
  topConsumersBar: StorageBreakdownItem[];
  capacity: StorageCapacitySummary;
}

export interface StorageSnapshotInput {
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
  auditLogs: AuditLog[];
  browserJunk?: BrowserJunkMetrics;
  cloudCapacityBytes?: number;
  nowMs?: number;
}

export const EMPTY_BROWSER_JUNK: BrowserJunkMetrics = {
  localCacheKeys: [],
  localCacheBytes: 0,
  sessionTempKeys: [],
  sessionTempBytes: 0,
  cacheBucketNames: [],
  cacheBucketBytes: 0,
  totalBytes: 0,
  totalItems: 0,
  browserQuotaBytes: null,
  browserUsageBytes: null,
};

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

export function measureUtf8Bytes(value: string | undefined | null): number {
  if (!value) return 0;
  if (utf8Encoder) {
    return utf8Encoder.encode(value).length;
  }
  // Safe fallback for environments without TextEncoder
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code < 0xd800 || code >= 0xe000) bytes += 3;
    else {
      i++;
      bytes += 4;
    }
  }
  return bytes;
}

export function measureJsonBytes(value: unknown): number {
  if (value === undefined || value === null) return 0;
  try {
    return measureUtf8Bytes(JSON.stringify(value));
  } catch {
    return 0;
  }
}

export function formatStorageBytes(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (safe < 1024) return `${Math.round(safe)} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  if (safe < 1024 * 1024 * 1024) return `${(safe / (1024 * 1024)).toFixed(2)} MB`;
  return `${(safe / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function isNonEmptyImagePayload(url: string | undefined | null): url is string {
  return typeof url === 'string' && url.trim().length > 0;
}

function roundPercent(part: number, total: number): number {
  if (total <= 0 || part <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

/**
 * Computes balanced pie-chart visual weights (summing to 100) so:
 * - Available Space remains visually dominant when capacity is mostly free,
 * - Image, Text, and Junk slices are strictly ordered and scaled to match their relative bar sizes
 *   (larger buckets get noticeably wider slices than smaller buckets instead of identical minimum slivers),
 * - Once real usage exceeds 30% of capacity, the used arc expands smoothly to match real capacity share.
 */
export function computeStoragePieWeights(input: {
  imageBytes: number;
  textBytes: number;
  junkBytes: number;
  freeBytes: number;
}): Record<'image' | 'text' | 'junk' | 'free', number> {
  const image = Math.max(0, input.imageBytes);
  const text = Math.max(0, input.textBytes);
  const junk = Math.max(0, input.junkBytes);
  const free = Math.max(0, input.freeBytes);
  const used = image + text + junk;

  if (used <= 0 && free <= 0) {
    return { image: 0, text: 0, junk: 0, free: 0 };
  }
  if (used <= 0) {
    return { image: 0, text: 0, junk: 0, free: 100 };
  }
  if (free <= 0) {
    const imgW = (image / used) * 100;
    const txtW = (text / used) * 100;
    const jnkW = (junk / used) * 100;
    return {
      image: Math.round(imgW * 100) / 100,
      text: Math.round(txtW * 100) / 100,
      junk: Math.round(jnkW * 100) / 100,
      free: 0,
    };
  }

  const realUsedPct = (used / (used + free)) * 100;
  // Smooth hybrid arc: at low usage (~0.02%–30%), allocate ~30% arc to used buckets so
  // Image, Junk, and Text show true size hierarchy next to a dominant ~70% Available Space arc.
  const usedArc = Math.min(95, Math.max(30, realUsedPct));
  const freeArc = 100 - usedArc;

  // Power curve (bytes^0.45) mirrors the bar graph's monotonic ordering while preventing tiny KB
  // buckets from disappearing when another bucket is 100x larger.
  const power = (b: number) => (b > 0 ? Math.pow(b, 0.45) : 0);
  const pImage = power(image);
  const pText = power(text);
  const pJunk = power(junk);
  const pSum = pImage + pText + pJunk;

  const alloc = (p: number) => (pSum > 0 && p > 0 ? (p / pSum) * usedArc : 0);

  return {
    image: Math.round(alloc(pImage) * 100) / 100,
    text: Math.round(alloc(pText) * 100) / 100,
    junk: Math.round(alloc(pJunk) * 100) / 100,
    free: Math.round(freeArc * 100) / 100,
  };
}

export type StoragePercentBasis = 'used' | 'capacity';

export interface StoragePercentBarRow extends StorageBreakdownItem {
  /** Exact percentage (0-100) plotted on the 0%-100% percentage bar axis. */
  percentValue: number;
  /** Share of total used storage (0-100), or 0 for Available Space. */
  percentOfUsed: number;
  /** Share of total cloud storage capacity (0-100). */
  percentOfCapacity: number;
}

/**
 * Converts storage buckets into true 0%-100% percentage bar rows so graphs work directly in %.
 * - 'used' basis: ranks active Image, Text, and Junk categories by % of used storage (sums to ~100%).
 * - 'capacity' basis: compares Available Space alongside Image, Text, and Junk categories by % of total capacity.
 */
export function computeStoragePercentageBars(
  report: Pick<StorageAnalyticsReport, 'topConsumersBar' | 'totalBytes' | 'capacity'>,
  basis: StoragePercentBasis
): StoragePercentBarRow[] {
  const capacityTotal = Math.max(
    report.capacity.cloudCapacityBytes,
    report.totalBytes + report.capacity.cloudFreeBytes,
    1
  );
  const usedTotal = Math.max(report.totalBytes, 0);

  const sourceItems =
    basis === 'used'
      ? report.topConsumersBar.filter((item) => item.category !== 'free' && item.bytes > 0)
      : report.topConsumersBar.filter((item) => item.bytes > 0);

  return sourceItems.map((item) => {
    const percentOfCapacity =
      item.bytes > 0 ? Math.min(100, Math.round((item.bytes / capacityTotal) * 10000) / 100) : 0;
    const percentOfUsed =
      item.category === 'free' || usedTotal <= 0
        ? 0
        : Math.min(100, Math.round((item.bytes / usedTotal) * 1000) / 10);
    const percentValue = basis === 'used' ? percentOfUsed : percentOfCapacity;
    return {
      ...item,
      percentValue,
      percentOfUsed,
      percentOfCapacity,
    };
  });
}

/**
 * Selects audit logs that are safe to prune as junk:
 * - any log older than AUDIT_LOG_RETENTION_DAYS (30 days), OR
 * - excess logs beyond the most recent AUDIT_LOG_KEEP_RECENT (25) entries.
 */
export function partitionAuditLogsForCleanup(
  auditLogs: AuditLog[],
  nowMs = Date.now(),
  keepRecent = AUDIT_LOG_KEEP_RECENT,
  retentionDays = AUDIT_LOG_RETENTION_DAYS
): { removable: AuditLog[]; retained: AuditLog[] } {
  const sorted = [...auditLogs].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  const cutoffMs = nowMs - retentionDays * 24 * 60 * 60 * 1000;
  const removable: AuditLog[] = [];
  const retained: AuditLog[] = [];

  sorted.forEach((log, index) => {
    const ts = new Date(log.createdAt).getTime();
    const isExpired = Number.isFinite(ts) && ts < cutoffMs;
    const isBeyondLimit = index >= keepRecent;
    if (isExpired || isBeyondLimit) {
      removable.push(log);
    } else {
      retained.push(log);
    }
  });

  return { removable, retained };
}

/**
 * Splits notifications into read/archived clutter vs active unread alerts.
 */
export function partitionNotificationsForCleanup(notifications: AppNotification[]): {
  removable: AppNotification[];
  active: AppNotification[];
} {
  const removable: AppNotification[] = [];
  const active: AppNotification[] = [];
  for (const n of notifications) {
    if (n.read || n.archived) {
      removable.push(n);
    } else {
      active.push(n);
    }
  }
  return { removable, active };
}

/**
 * Automatic background cleanup retention policy ("except data & last recent data"):
 * - Always keeps all unread alerts (`!n.read && !n.archived`).
 * - Always preserves the newest `keepRecentRead` (15) non-archived read notifications within `retentionDays` (14 days).
 * - Removes archived notifications and older/excess read notifications beyond the recent window.
 */
export function partitionNotificationsForAutoCleanup(
  notifications: AppNotification[],
  nowMs = Date.now(),
  keepRecentRead = NOTIFICATION_AUTO_KEEP_RECENT,
  retentionDays = NOTIFICATION_AUTO_RETENTION_DAYS
): { removable: AppNotification[]; preserved: AppNotification[] } {
  const cutoffMs = nowMs - retentionDays * 24 * 60 * 60 * 1000;
  const removable: AppNotification[] = [];
  const preserved: AppNotification[] = [];

  const sortedReadNonArchived: AppNotification[] = [];
  for (const n of notifications) {
    if (n.archived) {
      removable.push(n);
    } else if (!n.read) {
      preserved.push(n);
    } else {
      sortedReadNonArchived.push(n);
    }
  }

  sortedReadNonArchived.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  sortedReadNonArchived.forEach((n, idx) => {
    const ts = new Date(n.createdAt).getTime();
    const isExpired = Number.isFinite(ts) && ts < cutoffMs;
    const isBeyondLimit = idx >= keepRecentRead;
    if (isExpired || isBeyondLimit) {
      removable.push(n);
    } else {
      preserved.push(n);
    }
  });

  return { removable, preserved };
}

/**
 * Splits custom hero slides into inactive (disabled) junk slides vs active storefront slides.
 */
export function partitionHeroSlidesForCleanup(slides: HeroSlide[] | undefined): {
  inactive: HeroSlide[];
  active: HeroSlide[];
} {
  const inactive: HeroSlide[] = [];
  const active: HeroSlide[] = [];
  for (const slide of slides || []) {
    if (slide.active === false) {
      inactive.push(slide);
    } else {
      active.push(slide);
    }
  }
  return { inactive, active };
}

/**
 * Computes a complete, mutually-exclusive storage breakdown across:
 * 1. Image Storage (brand logo, active hero banners, product & category photos, avatars, delivery proofs, chat media)
 * 2. Text Storage (active structured business records excluding image blobs & junk)
 * 3. Junk Files Storage (browser cache, read/archived alerts, excess/old activity logs, inactive hero slides)
 */
export function computeStorageAnalytics(input: StorageSnapshotInput): StorageAnalyticsReport {
  const browserJunk = input.browserJunk ?? EMPTY_BROWSER_JUNK;
  const nowMs = input.nowMs ?? Date.now();

  const { inactive: inactiveSlides, active: activeSlides } = partitionHeroSlidesForCleanup(
    input.settings.heroSlides
  );
  const { removable: staleNotifs, active: activeNotifs } = partitionNotificationsForCleanup(
    input.notifications
  );
  const { removable: oldAuditLogs, retained: retainedAuditLogs } = partitionAuditLogsForCleanup(
    input.auditLogs,
    nowMs
  );

  // --- 1. IMAGE STORAGE ---
  let brandHeroImageBytes = 0;
  let brandHeroImageCount = 0;
  if (isNonEmptyImagePayload(input.settings.logoUrl)) {
    brandHeroImageBytes += measureUtf8Bytes(input.settings.logoUrl);
    brandHeroImageCount += 1;
  }
  for (const slide of activeSlides) {
    if (isNonEmptyImagePayload(slide.imageUrl)) {
      brandHeroImageBytes += measureUtf8Bytes(slide.imageUrl);
      brandHeroImageCount += 1;
    }
  }

  let catalogImageBytes = 0;
  let catalogImageCount = 0;
  for (const p of input.products) {
    if (isNonEmptyImagePayload(p.imageUrl)) {
      catalogImageBytes += measureUtf8Bytes(p.imageUrl);
      catalogImageCount += 1;
    }
    if (Array.isArray(p.images)) {
      for (const img of p.images) {
        if (isNonEmptyImagePayload(img)) {
          catalogImageBytes += measureUtf8Bytes(img);
          catalogImageCount += 1;
        }
      }
    }
  }
  for (const c of input.categories) {
    if (isNonEmptyImagePayload(c.imageUrl)) {
      catalogImageBytes += measureUtf8Bytes(c.imageUrl);
      catalogImageCount += 1;
    }
  }

  let avatarProofImageBytes = 0;
  let avatarProofImageCount = 0;
  if (isNonEmptyImagePayload(input.settings.adminAvatarUrl)) {
    avatarProofImageBytes += measureUtf8Bytes(input.settings.adminAvatarUrl);
    avatarProofImageCount += 1;
  }
  for (const u of input.users) {
    if (isNonEmptyImagePayload(u.avatarUrl)) {
      avatarProofImageBytes += measureUtf8Bytes(u.avatarUrl);
      avatarProofImageCount += 1;
    }
  }
  for (const o of input.orders) {
    if (isNonEmptyImagePayload(o.deliveryProof?.photoUrl)) {
      avatarProofImageBytes += measureUtf8Bytes(o.deliveryProof.photoUrl);
      avatarProofImageCount += 1;
    }
  }
  for (const r of input.deliveryRoutes) {
    for (const stop of r.stops || []) {
      if (isNonEmptyImagePayload(stop.proof?.photoUrl)) {
        avatarProofImageBytes += measureUtf8Bytes(stop.proof.photoUrl);
        avatarProofImageCount += 1;
      }
    }
  }

  let chatMediaBytes = 0;
  let chatMediaCount = 0;
  const allMessages = Object.values(input.messagesByConversation).flat();
  for (const msg of allMessages) {
    if (
      isNonEmptyImagePayload(msg.attachmentUrl) &&
      (msg.attachmentType === 'image' || msg.attachmentUrl.startsWith('data:image/'))
    ) {
      chatMediaBytes += measureUtf8Bytes(msg.attachmentUrl);
      chatMediaCount += 1;
    }
  }

  const imageSubPie: StorageBreakdownItem[] = [
    {
      id: 'img_catalog',
      label: 'Product & Category Photos',
      category: 'image',
      bytes: catalogImageBytes,
      itemCount: catalogImageCount,
      detail: `${catalogImageCount} catalog image${catalogImageCount === 1 ? '' : 's'}`,
    },
    {
      id: 'img_brand_hero',
      label: 'Brand Logo & Hero Banners',
      category: 'image',
      bytes: brandHeroImageBytes,
      itemCount: brandHeroImageCount,
      detail: `${brandHeroImageCount} active storefront asset${brandHeroImageCount === 1 ? '' : 's'}`,
    },
    {
      id: 'img_avatars_proofs',
      label: 'Avatars & Delivery Proofs',
      category: 'image',
      bytes: avatarProofImageBytes,
      itemCount: avatarProofImageCount,
      detail: `${avatarProofImageCount} profile & proof photo${avatarProofImageCount === 1 ? '' : 's'}`,
    },
    {
      id: 'img_chat_media',
      label: 'Chat Media Attachments',
      category: 'image',
      bytes: chatMediaBytes,
      itemCount: chatMediaCount,
      detail: `${chatMediaCount} chat image${chatMediaCount === 1 ? '' : 's'}`,
    },
  ];

  const imageBytes = imageSubPie.reduce((sum, item) => sum + item.bytes, 0);
  const imageAssetCount = imageSubPie.reduce((sum, item) => sum + item.itemCount, 0);

  // --- 2. TEXT STORAGE (Active Structured Records, Excluding Image Payloads & Junk) ---
  const catalogTextBytes =
    input.products.reduce((sum, p) => {
      const { imageUrl: _img, images: _imgs, ...rest } = p;
      return sum + measureJsonBytes(rest);
    }, 0) +
    input.categories.reduce((sum, c) => {
      const { imageUrl: _img, ...rest } = c;
      return sum + measureJsonBytes(rest);
    }, 0);
  const catalogRecordCount = input.products.length + input.categories.length;

  const ordersRoutesTextBytes =
    input.orders.reduce((sum, o) => {
      const sanitizedOrder = o.deliveryProof?.photoUrl
        ? {
            ...o,
            deliveryProof: { ...o.deliveryProof, photoUrl: undefined },
          }
        : o;
      return sum + measureJsonBytes(sanitizedOrder);
    }, 0) +
    input.deliveryRoutes.reduce((sum, r) => {
      const sanitizedRoute = {
        ...r,
        stops: (r.stops || []).map((stop) =>
          stop.proof?.photoUrl
            ? { ...stop, proof: { ...stop.proof, photoUrl: undefined } }
            : stop
        ),
      };
      return sum + measureJsonBytes(sanitizedRoute);
    }, 0);
  const ordersRoutesCount = input.orders.length + input.deliveryRoutes.length;

  const financeTextBytes =
    measureJsonBytes(input.payments) +
    measureJsonBytes(input.shopLedgers) +
    measureJsonBytes(input.offlineSales) +
    measureJsonBytes(input.expenses) +
    measureJsonBytes(input.stockMovements);
  const financeRecordCount =
    input.payments.length +
    input.shopLedgers.length +
    input.offlineSales.length +
    input.expenses.length +
    input.stockMovements.length;

  const {
    logoUrl: _logo,
    adminAvatarUrl: _adminAvatar,
    heroSlides: _heroSlides,
    ...settingsTextOnly
  } = input.settings;
  const activeSlideText = activeSlides.map(({ imageUrl: _img, ...rest }) => rest);
  const usersSettingsTextBytes =
    measureJsonBytes(settingsTextOnly) +
    measureJsonBytes(activeSlideText) +
    input.users.reduce((sum, u) => {
      const { avatarUrl: _avatar, ...rest } = u;
      return sum + measureJsonBytes(rest);
    }, 0);
  const usersSettingsCount = input.users.length + 1;

  const chatActiveLogsTextBytes =
    measureJsonBytes(input.conversations) +
    allMessages.reduce((sum, msg) => {
      const isImgAttachment =
        isNonEmptyImagePayload(msg.attachmentUrl) &&
        (msg.attachmentType === 'image' || msg.attachmentUrl.startsWith('data:image/'));
      const sanitized = isImgAttachment ? { ...msg, attachmentUrl: undefined } : msg;
      return sum + measureJsonBytes(sanitized);
    }, 0) +
    measureJsonBytes(activeNotifs) +
    measureJsonBytes(retainedAuditLogs);
  const chatActiveLogsCount =
    input.conversations.length +
    allMessages.length +
    activeNotifs.length +
    retainedAuditLogs.length;

  const textSubPie: StorageBreakdownItem[] = [
    {
      id: 'txt_orders_routes',
      label: 'Orders & Delivery Routes',
      category: 'text',
      bytes: ordersRoutesTextBytes,
      itemCount: ordersRoutesCount,
      detail: `${input.orders.length} orders · ${input.deliveryRoutes.length} routes`,
    },
    {
      id: 'txt_finance_ledgers',
      label: 'Finance, Ledgers & Stock Logs',
      category: 'text',
      bytes: financeTextBytes,
      itemCount: financeRecordCount,
      detail: `${financeRecordCount} accounting & stock entries`,
    },
    {
      id: 'txt_catalog',
      label: 'Catalog & Category Metadata',
      category: 'text',
      bytes: catalogTextBytes,
      itemCount: catalogRecordCount,
      detail: `${input.products.length} products · ${input.categories.length} categories`,
    },
    {
      id: 'txt_users_settings',
      label: 'Shop Profiles & System Config',
      category: 'text',
      bytes: usersSettingsTextBytes,
      itemCount: usersSettingsCount,
      detail: `${input.users.length} accounts · site settings`,
    },
    {
      id: 'txt_chat_active',
      label: 'Messages & Active Alerts',
      category: 'text',
      bytes: chatActiveLogsTextBytes,
      itemCount: chatActiveLogsCount,
      detail: `${allMessages.length} messages · ${activeNotifs.length} unread alerts`,
    },
  ];

  const textBytes = textSubPie.reduce((sum, item) => sum + item.bytes, 0);
  const textRecordCount = textSubPie.reduce((sum, item) => sum + item.itemCount, 0);

  // --- 3. JUNK FILES STORAGE ---
  const staleNotifsBytes = staleNotifs.reduce((sum, n) => sum + measureJsonBytes(n), 0);
  const oldAuditLogsBytes = oldAuditLogs.reduce((sum, l) => sum + measureJsonBytes(l), 0);
  const inactiveSlidesBytes = inactiveSlides.reduce((sum, s) => sum + measureJsonBytes(s), 0);

  const junkBuckets: JunkBucketSummary[] = [
    {
      id: 'browser_cache',
      label: 'Browser Temp Cache & Asset Buckets',
      description:
        'Disposable local cache entries, session scratch keys, and cached HTTP response buckets stored in this browser.',
      bytes: browserJunk.totalBytes,
      itemCount: browserJunk.totalItems,
      targetIds: [
        ...browserJunk.localCacheKeys,
        ...browserJunk.sessionTempKeys,
        ...browserJunk.cacheBucketNames,
      ],
      safeNote: 'Preserves sign-in session, theme, and daily auto-backup preferences.',
    },
    {
      id: 'stale_notifications',
      label: 'Read & Archived Notifications',
      description:
        'Executive inbox alerts already marked as read or archived that are no longer needed for active workflows.',
      bytes: staleNotifsBytes,
      itemCount: staleNotifs.length,
      targetIds: staleNotifs.map((n) => n.id),
      safeNote: 'Keeps all unread notifications untouched.',
    },
    {
      id: 'old_audit_logs',
      label: 'Old & Excess Activity Logs',
      description: `Activity trail entries older than ${AUDIT_LOG_RETENTION_DAYS} days or beyond the latest ${AUDIT_LOG_KEEP_RECENT} recent audit records.`,
      bytes: oldAuditLogsBytes,
      itemCount: oldAuditLogs.length,
      targetIds: oldAuditLogs.map((l) => l.id),
      safeNote: `Always preserves your ${AUDIT_LOG_KEEP_RECENT} newest activity logs.`,
    },
    {
      id: 'inactive_hero_slides',
      label: 'Disabled Hero Banner Slides',
      description:
        'Hidden storefront hero slides toggled off in Website Customization, including their embedded image payloads.',
      bytes: inactiveSlidesBytes,
      itemCount: inactiveSlides.length,
      targetIds: inactiveSlides.map((s) => s.id),
      safeNote: 'Active storefront banners and brand logo remain intact.',
    },
  ];

  const junkBytes = junkBuckets.reduce((sum, b) => sum + b.bytes, 0);
  const junkItemCount = junkBuckets.reduce((sum, b) => sum + b.itemCount, 0);

  const totalBytes = imageBytes + textBytes + junkBytes;
  const imagePercent = roundPercent(imageBytes, totalBytes);
  const textPercent = roundPercent(textBytes, totalBytes);
  const junkPercent = roundPercent(junkBytes, totalBytes);

  const cloudCapacityBytes =
    typeof input.cloudCapacityBytes === 'number' && input.cloudCapacityBytes > 0
      ? input.cloudCapacityBytes
      : CLOUD_STORAGE_CAPACITY_BYTES;
  const cloudJunkBytes = Math.max(0, junkBytes - browserJunk.totalBytes);
  const cloudUsedBytes = imageBytes + textBytes + cloudJunkBytes;
  const cloudFreeBytes = Math.max(0, cloudCapacityBytes - cloudUsedBytes);
  const cloudUsedPercent = Math.min(
    100,
    Math.round((cloudUsedBytes / cloudCapacityBytes) * 10000) / 100
  );
  const cloudFreePercent = Math.max(
    0,
    Math.round((100 - cloudUsedPercent) * 100) / 100
  );

  const capacityDenominator = Math.max(cloudCapacityBytes, totalBytes + cloudFreeBytes);
  const roundCapacityPercent = (part: number): number => {
    if (capacityDenominator <= 0 || part <= 0) return 0;
    const rawPct = (part / capacityDenominator) * 100;
    return Math.min(100, Math.round(rawPct * 10000) / 10000);
  };

  const pieWeights = computeStoragePieWeights({
    imageBytes,
    textBytes,
    junkBytes,
    freeBytes: cloudFreeBytes,
  });

  const primaryPie: PrimaryStorageSlice[] = [
    {
      key: 'image',
      name: 'Image Storage',
      bytes: imageBytes,
      percent: roundCapacityPercent(imageBytes),
      pieWeight: pieWeights.image,
      count: imageAssetCount,
    },
    {
      key: 'text',
      name: 'Text Storage',
      bytes: textBytes,
      percent: roundCapacityPercent(textBytes),
      pieWeight: pieWeights.text,
      count: textRecordCount,
    },
    {
      key: 'junk',
      name: 'Junk Files Storage',
      bytes: junkBytes,
      percent: roundCapacityPercent(junkBytes),
      pieWeight: pieWeights.junk,
      count: junkItemCount,
    },
    {
      key: 'free',
      name: 'Available Space',
      bytes: cloudFreeBytes,
      percent: cloudFreePercent,
      pieWeight: pieWeights.free,
      count: 0,
    },
  ];

  const junkAsBreakdown: StorageBreakdownItem[] = junkBuckets
    .filter((b) => b.bytes > 0 || b.itemCount > 0)
    .map((b) => ({
      id: `junk_${b.id}`,
      label: b.label,
      category: 'junk',
      bytes: b.bytes,
      itemCount: b.itemCount,
      detail: `${b.itemCount} removable item${b.itemCount === 1 ? '' : 's'}`,
    }));

  const usedConsumersBar = [...imageSubPie, ...textSubPie, ...junkAsBreakdown]
    .filter((item) => item.bytes > 0)
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 7);

  const availableSpaceBarItem: StorageBreakdownItem | null =
    cloudFreeBytes > 0
      ? {
          id: 'cap_available_space',
          label: 'Available Space',
          category: 'free',
          bytes: cloudFreeBytes,
          itemCount: 0,
          detail: `${cloudFreePercent.toFixed(2)}% of ${formatStorageBytes(cloudCapacityBytes)} capacity free`,
        }
      : null;

  const topConsumersBar = availableSpaceBarItem
    ? [availableSpaceBarItem, ...usedConsumersBar]
    : usedConsumersBar;

  const browserQuotaBytes =
    typeof browserJunk.browserQuotaBytes === 'number' && browserJunk.browserQuotaBytes > 0
      ? browserJunk.browserQuotaBytes
      : null;
  const browserUsageBytes =
    typeof browserJunk.browserUsageBytes === 'number' && browserJunk.browserUsageBytes >= 0
      ? browserJunk.browserUsageBytes
      : null;
  const browserFreeBytes =
    browserQuotaBytes !== null && browserUsageBytes !== null
      ? Math.max(0, browserQuotaBytes - browserUsageBytes)
      : null;
  const browserUsedPercent =
    browserQuotaBytes !== null && browserUsageBytes !== null
      ? Math.min(100, Math.round((browserUsageBytes / browserQuotaBytes) * 10000) / 100)
      : null;

  const capacity: StorageCapacitySummary = {
    cloudCapacityBytes,
    cloudUsedBytes,
    cloudFreeBytes,
    cloudUsedPercent,
    cloudFreePercent,
    browserQuotaBytes,
    browserUsageBytes,
    browserFreeBytes,
    browserUsedPercent,
  };

  return {
    totalBytes,
    imageBytes,
    textBytes,
    junkBytes,
    imagePercent,
    textPercent,
    junkPercent,
    imageAssetCount,
    textRecordCount,
    junkItemCount,
    primaryPie,
    imageSubPie,
    textSubPie,
    junkBuckets,
    topConsumersBar,
    capacity,
  };
}

function collectKeysSafe(storage: Storage | undefined): string[] {
  if (!storage) return [];
  const keys: string[] = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k !== null) keys.push(k);
    }
  } catch {
    // Ignore storage access restriction
  }
  return keys;
}

/**
 * Inspects live disposable browser storage (localStorage cache keys,
 * non-auth sessionStorage entries, and Cache Storage API buckets) without mutating anything.
 */
export async function inspectBrowserJunkMetrics(): Promise<BrowserJunkMetrics> {
  if (typeof window === 'undefined') {
    return { ...EMPTY_BROWSER_JUNK };
  }

  const localPart = partitionLocalStorageKeys(collectKeysSafe(window.localStorage));
  const localEntries: Array<[string, string | null]> = localPart.removable.map((k) => {
    try {
      return [k, window.localStorage.getItem(k)];
    } catch {
      return [k, null];
    }
  });
  const localCacheBytes = estimateStorageBytes(localEntries);

  const sessionPart = partitionSessionStorageKeys(collectKeysSafe(window.sessionStorage));
  const sessionEntries: Array<[string, string | null]> = sessionPart.removable.map((k) => {
    try {
      return [k, window.sessionStorage.getItem(k)];
    } catch {
      return [k, null];
    }
  });
  const sessionTempBytes = estimateStorageBytes(sessionEntries);

  const cacheBucketNames: string[] = [];
  let cacheBucketBytes = 0;
  try {
    if ('caches' in window && typeof window.caches?.keys === 'function') {
      const names = await window.caches.keys();
      for (const name of names) {
        cacheBucketNames.push(name);
        try {
          const bucket = await window.caches.open(name);
          const requests = await bucket.keys();
          // Cap inspection to 40 cached responses per bucket to stay snappy
          for (const req of requests.slice(0, 40)) {
            const resp = await bucket.match(req);
            if (!resp) continue;
            const lenHeader = resp.headers.get('content-length');
            if (lenHeader && Number.isFinite(Number(lenHeader))) {
              cacheBucketBytes += Math.max(0, Number(lenHeader));
            } else {
              try {
                const blob = await resp.clone().blob();
                cacheBucketBytes += blob.size;
              } catch {
                // Opaque cross-origin response; count minimal metadata footprint
                cacheBucketBytes += measureUtf8Bytes(req.url);
              }
            }
          }
        } catch {
          // Ignore individual bucket read failures
        }
      }
    }
  } catch {
    // Cache Storage API unavailable
  }

  const totalBytes = localCacheBytes + sessionTempBytes + cacheBucketBytes;
  const totalItems =
    localPart.removable.length + sessionPart.removable.length + cacheBucketNames.length;

  let browserQuotaBytes: number | null = null;
  let browserUsageBytes: number | null = null;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.storage?.estimate === 'function') {
      const estimate = await navigator.storage.estimate();
      if (typeof estimate.quota === 'number' && Number.isFinite(estimate.quota) && estimate.quota > 0) {
        browserQuotaBytes = estimate.quota;
      }
      if (typeof estimate.usage === 'number' && Number.isFinite(estimate.usage) && estimate.usage >= 0) {
        browserUsageBytes = estimate.usage;
      }
    }
  } catch {
    // StorageManager estimate may be unavailable in restricted contexts
  }

  return {
    localCacheKeys: localPart.removable,
    localCacheBytes,
    sessionTempKeys: sessionPart.removable,
    sessionTempBytes,
    cacheBucketNames,
    cacheBucketBytes,
    totalBytes,
    totalItems,
    browserQuotaBytes,
    browserUsageBytes,
  };
}
