import type {
  Order,
  PaymentCashHistoryEntry,
  PaymentCollectionStatus,
  PaymentMethod,
  PaymentRecord,
  PaymentRecordItem,
} from '../types';
import { getOrderPaymentCollectionState, roundMoney } from './accounting';

export const MAX_PAYMENT_CASH_HISTORY = 100;

export interface EnrichedPaymentRow {
  payment: PaymentRecord;
  linkedOrder?: Order;
  items: PaymentRecordItem[];
  orderTotal: number;
  status: PaymentCollectionStatus;
  remainingBalance: number;
  cumulativeReceived: number;
}

export interface OrderPaymentFolder {
  key: string;
  isOrderFolder: boolean;
  orderId?: string;
  orderNumber: string;
  shopId: string;
  shopName: string;
  linkedOrder?: Order;
  items: PaymentRecordItem[];
  orderTotal: number;
  totalConfirmedInFolder: number;
  cumulativeReceived: number;
  remainingBalance: number;
  status: PaymentCollectionStatus;
  latestCreatedAt: string;
  receiptCount: number;
  primaryPayment: PaymentRecord;
  primaryReceiptNumber: string;
  cashHistory: PaymentCashHistoryEntry[];
  updateCount: number;
  receipts: EnrichedPaymentRow[];
}

function toTimestamp(iso?: string): number {
  if (!iso) return 0;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Strips `undefined` values from a history entry so Firestore batch writes never fail.
 */
function sanitizeHistoryEntry(entry: PaymentCashHistoryEntry): PaymentCashHistoryEntry {
  const clean: PaymentCashHistoryEntry = {
    id: entry.id,
    amount: roundMoney(Math.max(0, Number(entry.amount) || 0)),
    previousAmount: roundMoney(Math.max(0, Number(entry.previousAmount) || 0)),
    delta: roundMoney(Number(entry.delta) || 0),
    method: entry.method,
    updatedAt: entry.updatedAt,
  };
  if (entry.collectedBy && entry.collectedBy.trim()) {
    clean.collectedBy = entry.collectedBy.trim();
  }
  if (entry.notes && entry.notes.trim()) {
    clean.notes = entry.notes.trim();
  }
  return clean;
}

/**
 * Finds the single canonical PaymentRecord for an order (oldest createdAt to
 * preserve the original RCP-XXXX number) and returns any legacy duplicate docs
 * so they can be merged cleanly and deleted on write.
 */
export function findCanonicalOrderPayment(
  payments: PaymentRecord[],
  orderId: string,
  shopId: string
): {
  canonicalPayment: PaymentRecord | null;
  legacyDuplicates: PaymentRecord[];
} {
  const matches = payments
    .filter((p) => p.shopId === shopId && p.orderId === orderId)
    .sort((a, b) => {
      const diff = toTimestamp(a.createdAt) - toTimestamp(b.createdAt);
      if (diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    });

  if (matches.length === 0) {
    return { canonicalPayment: null, legacyDuplicates: [] };
  }
  return {
    canonicalPayment: matches[0],
    legacyDuplicates: matches.slice(1),
  };
}

/**
 * Appends a cash history entry chronologically (oldest-first) and caps length
 * at `maxEntries` (retaining the newest entries).
 */
export function appendCashHistoryEntry(
  history: PaymentCashHistoryEntry[] | undefined,
  entry: PaymentCashHistoryEntry,
  maxEntries: number = MAX_PAYMENT_CASH_HISTORY
): PaymentCashHistoryEntry[] {
  const cleanEntry = sanitizeHistoryEntry(entry);
  const existing = Array.isArray(history) ? history.map(sanitizeHistoryEntry) : [];
  const next = [...existing, cleanEntry];
  if (next.length <= maxEntries) return next;
  return next.slice(next.length - maxEntries);
}

/**
 * Builds chronological (oldest-first) history from a canonical payment and any
 * legacy duplicate RCP documents for the same order, without losing prior dates
 * or amounts.
 */
function buildChronologicalHistoryFromPayments(
  canonical: PaymentRecord | null,
  legacyDuplicates: PaymentRecord[]
): PaymentCashHistoryEntry[] {
  const allPayments = [canonical, ...legacyDuplicates].filter(Boolean) as PaymentRecord[];
  if (allPayments.length === 0) return [];

  allPayments.sort((a, b) => {
    const diff = toTimestamp(a.createdAt) - toTimestamp(b.createdAt);
    if (diff !== 0) return diff;
    return a.id.localeCompare(b.id);
  });

  const entries: PaymentCashHistoryEntry[] = [];
  const seenIds = new Set<string>();
  let runningTotal = 0;

  for (const p of allPayments) {
    if (Array.isArray(p.cashHistory) && p.cashHistory.length > 0) {
      const sorted = [...p.cashHistory].sort(
        (a, b) => toTimestamp(a.updatedAt) - toTimestamp(b.updatedAt)
      );
      for (const h of sorted) {
        if (!h || seenIds.has(h.id)) continue;
        seenIds.add(h.id);
        const clean = sanitizeHistoryEntry(h);
        entries.push(clean);
        runningTotal = clean.amount;
      }
      continue;
    }

    const syntheticId = `legacy-${p.id}`;
    if (seenIds.has(syntheticId)) continue;
    seenIds.add(syntheticId);

    const prevAmount = runningTotal;
    const isSingleLegacy = allPayments.length === 1;
    const stepDelta = roundMoney(Math.max(0, Number(p.amount) || 0));
    const nextAmount =
      isSingleLegacy && p.cumulativeCashReceived !== undefined
        ? roundMoney(Math.max(0, Number(p.cumulativeCashReceived) || 0))
        : roundMoney(prevAmount + stepDelta);

    entries.push(
      sanitizeHistoryEntry({
        id: syntheticId,
        amount: nextAmount,
        previousAmount: prevAmount,
        delta: roundMoney(nextAmount - prevAmount),
        method: p.method,
        collectedBy: p.collectedBy,
        notes:
          p.notes ||
          (p.receiptNumber ? `Legacy receipt ${p.receiptNumber}` : undefined),
        updatedAt: p.updatedAt || p.createdAt,
      })
    );
    runningTotal = nextAmount;
  }

  entries.sort((a, b) => toTimestamp(a.updatedAt) - toTimestamp(b.updatedAt));
  return entries;
}

/**
 * Merges any existing cashHistory (and legacy duplicate RCP rows) with a new
 * cash update entry, sorted oldest-first and capped at `maxEntries`.
 */
export function consolidateOrderCashHistory(
  canonical: PaymentRecord | null,
  legacyDuplicates: PaymentRecord[],
  nextEntry: PaymentCashHistoryEntry,
  maxEntries: number = MAX_PAYMENT_CASH_HISTORY
): PaymentCashHistoryEntry[] {
  const base = buildChronologicalHistoryFromPayments(canonical, legacyDuplicates);
  return appendCashHistoryEntry(base, nextEntry, maxEntries);
}

/**
 * Returns the newest-first cash update history for display in the admin UI.
 */
export function buildEffectiveCashHistory(
  payment: PaymentRecord,
  legacyDuplicates: PaymentRecord[] = []
): PaymentCashHistoryEntry[] {
  const chronological = buildChronologicalHistoryFromPayments(payment, legacyDuplicates);
  return [...chronological].sort(
    (a, b) => toTimestamp(b.updatedAt) - toTimestamp(a.updatedAt)
  );
}

export interface BuildSingleOrderPaymentParams {
  existingPayments: PaymentRecord[];
  orderId: string;
  orderNumber: string;
  shopId: string;
  shopName: string;
  orderTotal: number;
  items: PaymentRecordItem[];
  prevReceived: number;
  nextTotal: number;
  method: PaymentMethod;
  collectedBy?: string;
  notes?: string;
  idempotencyKey?: string;
  now: string;
  makeId: (prefix: string) => string;
  makeReceiptNumber: () => string;
  appendHistory?: boolean;
}

export interface SingleOrderPaymentBuildResult {
  paymentDoc: PaymentRecord;
  isNew: boolean;
  receiptNumber: string;
  duplicatePaymentsToDelete: PaymentRecord[];
  historyEntry: PaymentCashHistoryEntry | null;
  collectionState: ReturnType<typeof getOrderPaymentCollectionState>;
  delta: number;
}

/**
 * Computes the single canonical PaymentRecord state for an order when cash
 * received is set/edited directly (including reducing to 0).
 */
export function buildSingleOrderPaymentState(
  params: BuildSingleOrderPaymentParams
): SingleOrderPaymentBuildResult {
  const { canonicalPayment, legacyDuplicates } = findCanonicalOrderPayment(
    params.existingPayments,
    params.orderId,
    params.shopId
  );

  const safeOrderTotal = roundMoney(Math.max(0, Number(params.orderTotal) || 0));
  const safePrev = roundMoney(Math.min(safeOrderTotal, Math.max(0, Number(params.prevReceived) || 0)));
  const safeNext = roundMoney(Math.min(safeOrderTotal, Math.max(0, Number(params.nextTotal) || 0)));
  const delta = roundMoney(safeNext - safePrev);

  const collectionState = getOrderPaymentCollectionState({
    grandTotal: safeOrderTotal,
    cashReceived: safeNext,
  });

  const receiptNumber = canonicalPayment?.receiptNumber || params.makeReceiptNumber();
  const paymentId = canonicalPayment?.id || params.makeId('pay');
  const shouldAppend = params.appendHistory !== false && (Math.abs(delta) > 0.009 || !canonicalPayment);

  const historyEntry: PaymentCashHistoryEntry | null = shouldAppend
    ? sanitizeHistoryEntry({
        id: params.makeId('pch'),
        amount: safeNext,
        previousAmount: safePrev,
        delta,
        method: params.method,
        collectedBy: params.collectedBy,
        notes: params.notes,
        updatedAt: params.now,
      })
    : null;

  const cashHistory = historyEntry
    ? consolidateOrderCashHistory(canonicalPayment, legacyDuplicates, historyEntry)
    : buildChronologicalHistoryFromPayments(canonicalPayment, legacyDuplicates).slice(
        -MAX_PAYMENT_CASH_HISTORY
      );

  const cleanNotes =
    params.notes !== undefined
      ? params.notes.trim()
      : canonicalPayment?.notes || '';
  const cleanCollectedBy =
    params.collectedBy?.trim() || canonicalPayment?.collectedBy || '';

  const paymentDoc: PaymentRecord = {
    id: paymentId,
    receiptNumber,
    shopId: params.shopId,
    shopName: params.shopName,
    orderId: params.orderId,
    orderNumber: params.orderNumber,
    items: params.items,
    orderTotal: safeOrderTotal,
    cumulativeCashReceived: safeNext,
    remainingBalance: collectionState.remaining,
    collectionStatus: collectionState.status,
    amount: safeNext,
    method: params.method,
    source: canonicalPayment?.source || 'online',
    ...(cleanCollectedBy ? { collectedBy: cleanCollectedBy } : {}),
    ...(cleanNotes ? { notes: cleanNotes } : {}),
    cashHistory,
    idempotencyKey:
      canonicalPayment?.idempotencyKey || params.idempotencyKey || params.makeId('idem'),
    createdAt: canonicalPayment?.createdAt || params.now,
    updatedAt: params.now,
  };

  return {
    paymentDoc,
    isNew: !canonicalPayment,
    receiptNumber,
    duplicatePaymentsToDelete: legacyDuplicates,
    historyEntry,
    collectionState,
    delta,
  };
}

/**
 * Groups payment records into one folder per order (exposing its single canonical
 * RCP number and full chronological cash update history) while keeping general
 * account settlements (no orderId/orderNumber) grouped per shop.
 */
export function groupPaymentsIntoOrderFolders(
  rows: EnrichedPaymentRow[]
): OrderPaymentFolder[] {
  const map = new Map<string, OrderPaymentFolder>();

  for (const row of rows) {
    const p = row.payment;
    const orderRef = (p.orderId || '').trim() || (p.orderNumber || '').trim();
    const isOrderFolder = Boolean(orderRef);
    const key = isOrderFolder ? `order:${orderRef}` : `acct:${p.shopId}`;
    const rowTimestamp = p.updatedAt || p.createdAt;

    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        key,
        isOrderFolder,
        orderId: p.orderId,
        orderNumber: isOrderFolder ? p.orderNumber || orderRef : 'Account Credit',
        shopId: p.shopId,
        shopName: p.shopName,
        linkedOrder: row.linkedOrder,
        items: row.items,
        orderTotal: isOrderFolder ? row.orderTotal : roundMoney(p.amount),
        totalConfirmedInFolder: isOrderFolder ? row.cumulativeReceived : roundMoney(p.amount),
        cumulativeReceived: row.cumulativeReceived,
        remainingBalance: row.remainingBalance,
        status: row.status,
        latestCreatedAt: rowTimestamp,
        receiptCount: 1,
        primaryPayment: p,
        primaryReceiptNumber: p.receiptNumber,
        cashHistory: [],
        updateCount: 1,
        receipts: [row],
      });
      continue;
    }

    existing.receipts.push(row);
    existing.receiptCount = existing.receipts.length;
    if (!existing.linkedOrder && row.linkedOrder) existing.linkedOrder = row.linkedOrder;
    if (!existing.orderId && p.orderId) existing.orderId = p.orderId;
    if (existing.items.length === 0 && row.items.length > 0) existing.items = row.items;

    const isNewer = toTimestamp(rowTimestamp) > toTimestamp(existing.latestCreatedAt);

    if (isOrderFolder) {
      existing.orderTotal = Math.max(existing.orderTotal, row.orderTotal);
      if (isNewer) {
        existing.latestCreatedAt = rowTimestamp;
        existing.cumulativeReceived = Math.max(existing.cumulativeReceived, row.cumulativeReceived);
        existing.remainingBalance = row.remainingBalance;
        existing.status = row.status;
      }
      if (existing.linkedOrder) {
        existing.remainingBalance = row.remainingBalance;
        existing.status = row.status;
        existing.cumulativeReceived = row.cumulativeReceived;
      }
      existing.totalConfirmedInFolder = existing.cumulativeReceived;
    } else {
      existing.totalConfirmedInFolder = roundMoney(existing.totalConfirmedInFolder + p.amount);
      existing.orderTotal = existing.totalConfirmedInFolder;
      existing.cumulativeReceived = existing.totalConfirmedInFolder;
      if (isNewer) {
        existing.latestCreatedAt = rowTimestamp;
      }
    }
  }

  const folders = Array.from(map.values());
  for (const folder of folders) {
    if (folder.isOrderFolder) {
      const oldestFirst = [...folder.receipts].sort((a, b) => {
        const diff = toTimestamp(a.payment.createdAt) - toTimestamp(b.payment.createdAt);
        if (diff !== 0) return diff;
        return a.payment.id.localeCompare(b.payment.id);
      });
      const canonical = oldestFirst[0].payment;
      const legacyDuplicates = oldestFirst.slice(1).map((r) => r.payment);
      const history = buildEffectiveCashHistory(canonical, legacyDuplicates);

      folder.primaryPayment = canonical;
      folder.primaryReceiptNumber = canonical.receiptNumber;
      folder.cashHistory = history;
      folder.updateCount = history.length || 1;
      folder.receipts = [...folder.receipts].sort(
        (a, b) =>
          toTimestamp(b.payment.updatedAt || b.payment.createdAt) -
          toTimestamp(a.payment.updatedAt || a.payment.createdAt)
      );

      // If no live linkedOrder exists and we consolidated legacy duplicate RCP docs
      // without cashHistory, reflect their summed total accurately.
      if (!folder.linkedOrder && legacyDuplicates.length > 0 && history.length > 0) {
        const latestTotal = history[0].amount;
        folder.cumulativeReceived = latestTotal;
        folder.totalConfirmedInFolder = latestTotal;
        const st = getOrderPaymentCollectionState({
          grandTotal: folder.orderTotal,
          cashReceived: latestTotal,
        });
        folder.remainingBalance = st.remaining;
        folder.status = st.status;
      }

      if (history.length > 0 && toTimestamp(history[0].updatedAt) > toTimestamp(folder.latestCreatedAt)) {
        folder.latestCreatedAt = history[0].updatedAt;
      }
    } else {
      folder.receipts.sort(
        (a, b) =>
          toTimestamp(b.payment.updatedAt || b.payment.createdAt) -
          toTimestamp(a.payment.updatedAt || a.payment.createdAt)
      );
      folder.primaryPayment = folder.receipts[0].payment;
      folder.primaryReceiptNumber = folder.receipts[0].payment.receiptNumber;
      folder.cashHistory = [];
      folder.updateCount = folder.receipts.length;
    }
  }

  folders.sort((a, b) => toTimestamp(b.latestCreatedAt) - toTimestamp(a.latestCreatedAt));

  return folders;
}
