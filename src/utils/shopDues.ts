import type { Order } from '../types';
import { getOrderPaymentCollectionState, roundMoney } from './accounting';

export interface ShopDueOrderEntry {
  order: Order;
  total: number;
  paid: number;
  remaining: number;
  percentPaid: number;
  dueStatus: 'Unpaid' | 'Partial';
}

export interface ShopPendingDuesSummary {
  dueOrders: ShopDueOrderEntry[];
  totalDue: number;
  confirmedDueTotal: number;
  pendingApprovalDueTotal: number;
  unpaidCount: number;
  partialCount: number;
  totalBilled: number;
  totalPaid: number;
  availableCredit: number;
  creditUtilizationPct: number;
}

const EXCLUDED_DUE_ORDER_STATUSES = new Set(['Rejected', 'Cancelled', 'Returned']);

/**
 * Computes live payment dues for a shop account directly from active orders,
 * separating unpaid vs partially settled orders and credit availability.
 */
export function computeShopPendingDuesSummary(
  shopOrders: Order[],
  creditLimit = 0
): ShopPendingDuesSummary {
  const activeOrders = shopOrders.filter((o) => !EXCLUDED_DUE_ORDER_STATUSES.has(o.status));

  let totalDue = 0;
  let confirmedDueTotal = 0;
  let pendingApprovalDueTotal = 0;
  let unpaidCount = 0;
  let partialCount = 0;
  let totalBilled = 0;
  let totalPaid = 0;
  const dueOrders: ShopDueOrderEntry[] = [];

  for (const order of activeOrders) {
    const col = getOrderPaymentCollectionState(order);
    totalBilled += col.total;
    totalPaid += col.received;

    if (!col.isFullyConfirmed && col.remaining > 0.01) {
      const dueStatus: 'Unpaid' | 'Partial' = col.received > 0.01 ? 'Partial' : 'Unpaid';
      if (dueStatus === 'Partial') partialCount += 1;
      else unpaidCount += 1;

      totalDue += col.remaining;
      if (order.status === 'Pending' || order.status === 'Amendment Requested') {
        pendingApprovalDueTotal += col.remaining;
      } else {
        confirmedDueTotal += col.remaining;
      }

      dueOrders.push({
        order,
        total: col.total,
        paid: col.received,
        remaining: col.remaining,
        percentPaid: col.percentPaid,
        dueStatus,
      });
    }
  }

  dueOrders.sort(
    (a, b) => new Date(b.order.createdAt).getTime() - new Date(a.order.createdAt).getTime()
  );

  totalDue = roundMoney(totalDue);
  confirmedDueTotal = roundMoney(confirmedDueTotal);
  pendingApprovalDueTotal = roundMoney(pendingApprovalDueTotal);
  totalBilled = roundMoney(totalBilled);
  totalPaid = roundMoney(totalPaid);

  const safeCreditLimit = Math.max(0, roundMoney(Number(creditLimit) || 0));
  const availableCredit = roundMoney(Math.max(0, safeCreditLimit - totalDue));
  const creditUtilizationPct =
    safeCreditLimit > 0 ? Math.min(100, Math.round((totalDue / safeCreditLimit) * 100)) : 0;

  return {
    dueOrders,
    totalDue,
    confirmedDueTotal,
    pendingApprovalDueTotal,
    unpaidCount,
    partialCount,
    totalBilled,
    totalPaid,
    availableCredit,
    creditUtilizationPct,
  };
}
