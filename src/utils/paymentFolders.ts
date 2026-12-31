import type {
  Order,
  PaymentCollectionStatus,
  PaymentRecord,
  PaymentRecordItem,
} from '../types';
import { roundMoney } from './accounting';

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
  receipts: EnrichedPaymentRow[];
}

/**
 * Groups individual RCP payment records belonging to the same order into a single
 * folder-like entry so the admin Payments & Collections view stays organized.
 * General account settlements (no orderId/orderNumber) are grouped per shop.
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
        totalConfirmedInFolder: roundMoney(p.amount),
        cumulativeReceived: row.cumulativeReceived,
        remainingBalance: row.remainingBalance,
        status: row.status,
        latestCreatedAt: p.createdAt,
        receiptCount: 1,
        receipts: [row],
      });
      continue;
    }

    existing.receipts.push(row);
    existing.receiptCount = existing.receipts.length;
    existing.totalConfirmedInFolder = roundMoney(existing.totalConfirmedInFolder + p.amount);
    if (!existing.linkedOrder && row.linkedOrder) existing.linkedOrder = row.linkedOrder;
    if (!existing.orderId && p.orderId) existing.orderId = p.orderId;
    if (existing.items.length === 0 && row.items.length > 0) existing.items = row.items;

    const isNewer =
      new Date(p.createdAt).getTime() > new Date(existing.latestCreatedAt).getTime();

    if (isOrderFolder) {
      existing.orderTotal = Math.max(existing.orderTotal, row.orderTotal);
      if (isNewer) {
        existing.latestCreatedAt = p.createdAt;
        existing.cumulativeReceived = Math.max(existing.cumulativeReceived, row.cumulativeReceived);
        existing.remainingBalance = row.remainingBalance;
        existing.status = row.status;
      }
      if (existing.linkedOrder) {
        existing.remainingBalance = row.remainingBalance;
        existing.status = row.status;
        existing.cumulativeReceived = row.cumulativeReceived;
      }
    } else {
      existing.orderTotal = existing.totalConfirmedInFolder;
      existing.cumulativeReceived = existing.totalConfirmedInFolder;
      if (isNewer) {
        existing.latestCreatedAt = p.createdAt;
      }
    }
  }

  const folders = Array.from(map.values());
  for (const folder of folders) {
    folder.receipts.sort(
      (a, b) => new Date(b.payment.createdAt).getTime() - new Date(a.payment.createdAt).getTime()
    );
  }
  folders.sort(
    (a, b) => new Date(b.latestCreatedAt).getTime() - new Date(a.latestCreatedAt).getTime()
  );

  return folders;
}
