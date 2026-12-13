export const RESET_CONFIRMATION_PHRASE = 'DELETE ALL DATA';

export interface ResetCollectionCounts {
  shopAccounts: number;
  categories: number;
  products: number;
  orders: number;
  payments: number;
  ledgers: number;
  stockMovements: number;
  offlineSales: number;
  expenses: number;
  deliveryRoutes: number;
  conversations: number;
  notifications: number;
  auditLogs: number;
}

export interface ResetSummaryItem {
  key: string;
  label: string;
  count: number;
}

export interface ResetPlanSummary {
  totalRecords: number;
  items: ResetSummaryItem[];
  hasAnyData: boolean;
}

export interface SystemResetOptions {
  resetWebSettings: boolean;
  deleteShopAccounts: boolean;
  downloadBackupFirst: boolean;
}

export const DEFAULT_SYSTEM_RESET_OPTIONS: SystemResetOptions = {
  resetWebSettings: true,
  deleteShopAccounts: true,
  downloadBackupFirst: true,
};

export interface SystemResetResult {
  ok: boolean;
  deletedCount: number;
  settingsReset: boolean;
  backupFilename?: string;
  error?: string;
}

/**
 * Validates that the Executive Admin typed the exact confirmation phrase.
 */
export function isResetConfirmationValid(input: string): boolean {
  return input.trim() === RESET_CONFIRMATION_PHRASE;
}

/**
 * Computes a plain-language breakdown of all records targeted by a full reset.
 */
export function computeResetSummary(
  counts: ResetCollectionCounts,
  options: Pick<SystemResetOptions, 'deleteShopAccounts'> = { deleteShopAccounts: true }
): ResetPlanSummary {
  const items: ResetSummaryItem[] = [
    ...(options.deleteShopAccounts
      ? [{ key: 'shopAccounts', label: 'Registered Shop Accounts', count: Math.max(0, counts.shopAccounts) }]
      : []),
    { key: 'catalog', label: 'Products & Categories', count: Math.max(0, counts.products) + Math.max(0, counts.categories) },
    { key: 'orders', label: 'Wholesale Orders', count: Math.max(0, counts.orders) },
    {
      key: 'finance',
      label: 'Cash Receipts, Ledgers & Offline Sales',
      count: Math.max(0, counts.payments) + Math.max(0, counts.ledgers) + Math.max(0, counts.offlineSales),
    },
    {
      key: 'ops',
      label: 'Stock Logs, Expenses & Delivery Routes',
      count:
        Math.max(0, counts.stockMovements) +
        Math.max(0, counts.expenses) +
        Math.max(0, counts.deliveryRoutes),
    },
    {
      key: 'comms',
      label: 'Messages, Notifications & Activity Logs',
      count:
        Math.max(0, counts.conversations) +
        Math.max(0, counts.notifications) +
        Math.max(0, counts.auditLogs),
    },
  ];

  const totalRecords = items.reduce((sum, item) => sum + item.count, 0);
  return {
    totalRecords,
    items,
    hasAnyData: totalRecords > 0,
  };
}

/**
 * Returns localStorage keys belonging to OMANS app caches that should be cleared
 * on a factory reset, while preserving UI theme preference.
 */
export function collectLocalStorageKeysToClear(
  allKeys: string[],
  options: { resetWebSettings: boolean }
): string[] {
  const preserveKeys = new Set(['omans_theme', 'theme']);
  return allKeys.filter((key) => {
    if (preserveKeys.has(key)) return false;
    if (!options.resetWebSettings && key === 'omans_brand_cache_v1') return false;
    return key.startsWith('omans_');
  });
}

/**
 * Determines whether a user document should be deleted during reset.
 * Never deletes the active Executive Admin account or any super_admin record.
 */
export function shouldDeleteUserOnReset(
  user: { uid: string; role?: string; email?: string },
  currentAdminUid: string,
  superAdminEmail: string
): boolean {
  if (!user.uid || user.uid === currentAdminUid) return false;
  if (user.role === 'super_admin') return false;
  if (user.email && user.email.toLowerCase() === superAdminEmail.toLowerCase()) return false;
  return true;
}
