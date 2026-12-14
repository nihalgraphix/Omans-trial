import type {
  AppNotification,
  AuditLog,
  Category,
  ChatMessage,
  Conversation,
  DeliveryRoute,
  Expense,
  OfflineSale,
  Order,
  PaymentRecord,
  Product,
  ShopLedgerEntry,
  SiteSettings,
  StockMovement,
  UserProfile,
} from '../types';

export const BACKUP_SCHEMA_VERSION = 2;
export const AUTO_BACKUP_STORAGE_KEY = 'omans_daily_auto_backup_v1';

export interface DailyAutoBackupState {
  enabled: boolean;
  lastAutoBackupDate: string | null; // Local YYYY-MM-DD
  lastAutoBackupAt: string | null; // ISO timestamp
  lastManualBackupAt: string | null; // ISO timestamp
  lastFilename: string | null;
}

export const DEFAULT_AUTO_BACKUP_STATE: DailyAutoBackupState = {
  enabled: true,
  lastAutoBackupDate: null,
  lastAutoBackupAt: null,
  lastManualBackupAt: null,
  lastFilename: null,
};

export interface BackupCounts {
  settings: number;
  users: number;
  categories: number;
  products: number;
  orders: number;
  payments: number;
  shopLedgers: number;
  stockMovements: number;
  offlineSales: number;
  expenses: number;
  deliveryRoutes: number;
  conversations: number;
  messages: number;
  notifications: number;
  auditLogs: number;
}

export interface FullBackupPayload {
  backupVersion: number;
  appName: string;
  exportedAt: string;
  storageArchitecture: string;
  counts: BackupCounts;
  settings: SiteSettings | null;
  users: UserProfile[];
  categories: Category[];
  products: Product[];
  orders: Order[];
  payments: PaymentRecord[];
  shopLedgers: ShopLedgerEntry[];
  stockMovements: StockMovement[];
  offlineSales: OfflineSale[];
  expenses: Expense[];
  deliveryRoutes: DeliveryRoute[];
  conversations: Conversation[];
  messagesByConversation: Record<string, ChatMessage[]>;
  notifications: AppNotification[];
  auditLogs: AuditLog[];
}

export type BackupParseResult =
  | {
      valid: true;
      backup: FullBackupPayload;
      counts: BackupCounts;
      totalRecords: number;
      warnings: string[];
    }
  | {
      valid: false;
      error: string;
    };

export function getLocalDateKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function buildBackupFilename(
  kind: 'manual' | 'auto',
  now: Date = new Date()
): string {
  const dateKey = getLocalDateKey(now);
  return kind === 'auto'
    ? `omans-daily-backup-${dateKey}.json`
    : `omans-backup-${dateKey}.json`;
}

export function shouldTriggerDailyAutoBackup(
  state: DailyAutoBackupState,
  now: Date = new Date()
): boolean {
  if (!state.enabled) return false;
  const today = getLocalDateKey(now);
  return state.lastAutoBackupDate !== today;
}

export function parseAutoBackupState(raw: string | null | undefined): DailyAutoBackupState {
  if (!raw) return { ...DEFAULT_AUTO_BACKUP_STATE };
  try {
    const parsed = JSON.parse(raw) as Partial<DailyAutoBackupState> | null;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_AUTO_BACKUP_STATE };
    }
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      lastAutoBackupDate:
        typeof parsed.lastAutoBackupDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.lastAutoBackupDate)
          ? parsed.lastAutoBackupDate
          : null,
      lastAutoBackupAt:
        typeof parsed.lastAutoBackupAt === 'string' ? parsed.lastAutoBackupAt : null,
      lastManualBackupAt:
        typeof parsed.lastManualBackupAt === 'string' ? parsed.lastManualBackupAt : null,
      lastFilename: typeof parsed.lastFilename === 'string' ? parsed.lastFilename : null,
    };
  } catch {
    return { ...DEFAULT_AUTO_BACKUP_STATE };
  }
}

export function readAutoBackupState(): DailyAutoBackupState {
  if (typeof window === 'undefined') return { ...DEFAULT_AUTO_BACKUP_STATE };
  try {
    return parseAutoBackupState(window.localStorage.getItem(AUTO_BACKUP_STORAGE_KEY));
  } catch {
    return { ...DEFAULT_AUTO_BACKUP_STATE };
  }
}

export function writeAutoBackupState(state: DailyAutoBackupState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTO_BACKUP_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function filterValidRecords<T>(
  raw: unknown,
  idKey: string
): { items: T[]; skipped: number } {
  if (!Array.isArray(raw)) return { items: [], skipped: 0 };
  const items: T[] = [];
  let skipped = 0;
  for (const entry of raw) {
    if (isObjectRecord(entry) && typeof entry[idKey] === 'string' && entry[idKey].trim().length > 0) {
      items.push(entry as T);
    } else {
      skipped++;
    }
  }
  return { items, skipped };
}

export function computeBackupCounts(data: {
  settings: SiteSettings | null;
  users: UserProfile[];
  categories: Category[];
  products: Product[];
  orders: Order[];
  payments: PaymentRecord[];
  shopLedgers: ShopLedgerEntry[];
  stockMovements: StockMovement[];
  offlineSales: OfflineSale[];
  expenses: Expense[];
  deliveryRoutes: DeliveryRoute[];
  conversations: Conversation[];
  messagesByConversation: Record<string, ChatMessage[]>;
  notifications: AppNotification[];
  auditLogs: AuditLog[];
}): BackupCounts {
  const messageCount = Object.values(data.messagesByConversation).reduce(
    (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
    0
  );
  return {
    settings: data.settings ? 1 : 0,
    users: data.users.length,
    categories: data.categories.length,
    products: data.products.length,
    orders: data.orders.length,
    payments: data.payments.length,
    shopLedgers: data.shopLedgers.length,
    stockMovements: data.stockMovements.length,
    offlineSales: data.offlineSales.length,
    expenses: data.expenses.length,
    deliveryRoutes: data.deliveryRoutes.length,
    conversations: data.conversations.length,
    messages: messageCount,
    notifications: data.notifications.length,
    auditLogs: data.auditLogs.length,
  };
}

export function sumBackupCounts(counts: BackupCounts): number {
  return (
    counts.settings +
    counts.users +
    counts.categories +
    counts.products +
    counts.orders +
    counts.payments +
    counts.shopLedgers +
    counts.stockMovements +
    counts.offlineSales +
    counts.expenses +
    counts.deliveryRoutes +
    counts.conversations +
    counts.messages +
    counts.notifications +
    counts.auditLogs
  );
}

export function buildBackupPayload(input: {
  settings: SiteSettings;
  users: UserProfile[];
  categories: Category[];
  products: Product[];
  orders: Order[];
  payments: PaymentRecord[];
  shopLedgers: ShopLedgerEntry[];
  stockMovements: StockMovement[];
  offlineSales: OfflineSale[];
  expenses: Expense[];
  deliveryRoutes: DeliveryRoute[];
  conversations: Conversation[];
  messagesByConversation: Record<string, ChatMessage[]>;
  notifications: AppNotification[];
  auditLogs: AuditLog[];
  exportedAt?: string;
}): FullBackupPayload {
  const base = {
    settings: input.settings,
    users: input.users,
    categories: input.categories,
    products: input.products,
    orders: input.orders,
    payments: input.payments,
    shopLedgers: input.shopLedgers,
    stockMovements: input.stockMovements,
    offlineSales: input.offlineSales,
    expenses: input.expenses,
    deliveryRoutes: input.deliveryRoutes,
    conversations: input.conversations,
    messagesByConversation: input.messagesByConversation,
    notifications: input.notifications,
    auditLogs: input.auditLogs,
  };
  return {
    backupVersion: BACKUP_SCHEMA_VERSION,
    appName: input.settings.brandName || "Oman's",
    exportedAt: input.exportedAt || new Date().toISOString(),
    storageArchitecture: 'per-user-subcollections',
    counts: computeBackupCounts(base),
    ...base,
  };
}

export function parseAndValidateBackupJson(rawText: string): BackupParseResult {
  if (!rawText || !rawText.trim()) {
    return { valid: false, error: 'The selected backup file is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { valid: false, error: "Invalid JSON syntax. Please select a valid Oman's backup file." };
  }

  if (!isObjectRecord(parsed)) {
    return { valid: false, error: 'Backup JSON must be an object containing platform collections.' };
  }

  const recognizedKeys = [
    'settings',
    'users',
    'categories',
    'products',
    'orders',
    'payments',
    'shopLedgers',
    'stockMovements',
    'offlineSales',
    'expenses',
    'deliveryRoutes',
    'conversations',
    'notifications',
    'auditLogs',
  ];
  const hasAnyRecognizedKey = recognizedKeys.some((k) => k in parsed);
  if (!hasAnyRecognizedKey) {
    return {
      valid: false,
      error: "This JSON file does not match the Oman's platform backup schema.",
    };
  }

  const warnings: string[] = [];

  const settings = isObjectRecord(parsed.settings) && typeof parsed.settings.brandName === 'string'
    ? (parsed.settings as unknown as SiteSettings)
    : null;

  const usersRes = filterValidRecords<UserProfile>(parsed.users, 'uid');
  const categoriesRes = filterValidRecords<Category>(parsed.categories, 'id');
  const productsRes = filterValidRecords<Product>(parsed.products, 'id');
  const ordersRes = filterValidRecords<Order>(parsed.orders, 'id');
  const paymentsRes = filterValidRecords<PaymentRecord>(parsed.payments, 'id');
  const ledgersRes = filterValidRecords<ShopLedgerEntry>(parsed.shopLedgers, 'id');
  const movementsRes = filterValidRecords<StockMovement>(parsed.stockMovements, 'id');
  const offlineRes = filterValidRecords<OfflineSale>(parsed.offlineSales, 'id');
  const expensesRes = filterValidRecords<Expense>(parsed.expenses, 'id');
  const routesRes = filterValidRecords<DeliveryRoute>(parsed.deliveryRoutes, 'id');
  const convsRes = filterValidRecords<Conversation>(parsed.conversations, 'id');
  const notifsRes = filterValidRecords<AppNotification>(parsed.notifications, 'id');
  const logsRes = filterValidRecords<AuditLog>(parsed.auditLogs, 'id');

  const messagesByConversation: Record<string, ChatMessage[]> = {};
  if (isObjectRecord(parsed.messagesByConversation)) {
    for (const [shopId, rawMsgs] of Object.entries(parsed.messagesByConversation)) {
      if (!shopId.trim()) continue;
      const msgRes = filterValidRecords<ChatMessage>(rawMsgs, 'id');
      if (msgRes.items.length > 0) {
        messagesByConversation[shopId] = msgRes.items;
      }
      if (msgRes.skipped > 0) {
        warnings.push(`Skipped ${msgRes.skipped} malformed message record(s) in thread ${shopId}.`);
      }
    }
  }

  const skippedTotal =
    usersRes.skipped +
    categoriesRes.skipped +
    productsRes.skipped +
    ordersRes.skipped +
    paymentsRes.skipped +
    ledgersRes.skipped +
    movementsRes.skipped +
    offlineRes.skipped +
    expensesRes.skipped +
    routesRes.skipped +
    convsRes.skipped +
    notifsRes.skipped +
    logsRes.skipped;

  if (skippedTotal > 0) {
    warnings.push(`Skipped ${skippedTotal} incomplete record(s) missing required IDs.`);
  }

  const base = {
    settings,
    users: usersRes.items,
    categories: categoriesRes.items,
    products: productsRes.items,
    orders: ordersRes.items,
    payments: paymentsRes.items,
    shopLedgers: ledgersRes.items,
    stockMovements: movementsRes.items,
    offlineSales: offlineRes.items,
    expenses: expensesRes.items,
    deliveryRoutes: routesRes.items,
    conversations: convsRes.items,
    messagesByConversation,
    notifications: notifsRes.items,
    auditLogs: logsRes.items,
  };

  const counts = computeBackupCounts(base);
  const totalRecords = sumBackupCounts(counts);

  if (totalRecords === 0) {
    return {
      valid: false,
      error: 'The backup file contains 0 restorable records.',
    };
  }

  const backup: FullBackupPayload = {
    backupVersion: typeof parsed.backupVersion === 'number' ? parsed.backupVersion : 1,
    appName: typeof parsed.appName === 'string' ? parsed.appName : settings?.brandName || "Oman's",
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    storageArchitecture:
      typeof parsed.storageArchitecture === 'string'
        ? parsed.storageArchitecture
        : 'per-user-subcollections',
    counts,
    ...base,
  };

  return {
    valid: true,
    backup,
    counts,
    totalRecords,
    warnings,
  };
}

export function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  if (chunkSize <= 0) return [items];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

export function triggerJsonFileDownload(jsonContent: string, filename: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
