import type { OrderStatus, OrderStatusEvent } from '../types';

export interface OrderStatusTransitionFlags {
  statusChanged: boolean;
  wasRecognized: boolean;
  isNowApproved: boolean;
  hadLegacyDispatchDeduction: boolean;
  wasStockDeducted: boolean;
  isNowDelivered: boolean;
  isNowRejectedOrCancelled: boolean;
  isNowReturned: boolean;
  clearsOutstanding: boolean;
}

const RECOGNIZED_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'Approved',
  'Delivered',
  'Completed',
]);

const STOCK_DEDUCTED_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'Delivered',
  'Completed',
]);

const CLOSED_CANCEL_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'Rejected',
  'Cancelled',
]);

/**
 * Computes consistent lifecycle transition flags shared by both
 * `adminUpdateOrderStatus` and `adminEditOrder` so editing an order's status
 * follows the exact same stock, ledger, balance, and notification rules.
 */
export function computeOrderStatusTransitionFlags(
  prevStatus: OrderStatus,
  nextStatus: OrderStatus,
  statusHistory: Pick<OrderStatusEvent, 'status'>[] = []
): OrderStatusTransitionFlags {
  const statusChanged = prevStatus !== nextStatus;
  const wasRecognized = RECOGNIZED_STATUSES.has(prevStatus);
  const isNowApproved = nextStatus === 'Approved' && !wasRecognized;
  const hadLegacyDispatchDeduction = statusHistory.some(
    (ev) => (ev.status as string) === 'Dispatched'
  );
  const wasStockDeducted =
    STOCK_DEDUCTED_STATUSES.has(prevStatus) || hadLegacyDispatchDeduction;
  const isNowDelivered =
    STOCK_DEDUCTED_STATUSES.has(nextStatus) && !wasStockDeducted;
  const isNowRejectedOrCancelled =
    CLOSED_CANCEL_STATUSES.has(nextStatus) && !CLOSED_CANCEL_STATUSES.has(prevStatus);
  const isNowReturned = nextStatus === 'Returned' && prevStatus !== 'Returned';

  return {
    statusChanged,
    wasRecognized,
    isNowApproved,
    hadLegacyDispatchDeduction,
    wasStockDeducted,
    isNowDelivered,
    isNowRejectedOrCancelled,
    isNowReturned,
    clearsOutstanding: isNowRejectedOrCancelled || isNowReturned,
  };
}

/**
 * Returns a concise human-readable explanation of what happens when an admin
 * changes an order's status inside the Edit Order modal.
 */
export function describeOrderStatusTransition(
  prevStatus: OrderStatus,
  nextStatus: OrderStatus,
  statusHistory: Pick<OrderStatusEvent, 'status'>[] = []
): string | null {
  if (prevStatus === nextStatus) return null;
  const flags = computeOrderStatusTransitionFlags(prevStatus, nextStatus, statusHistory);
  const effects: string[] = [];

  if (flags.isNowApproved) {
    effects.push('add order debit to shop ledger');
  }
  if (flags.isNowDelivered) {
    effects.push('deduct ordered quantities from stock');
  }
  if (flags.isNowRejectedOrCancelled) {
    effects.push('release reserved stock');
    if (flags.wasRecognized) effects.push('post cancellation reversal credit');
    effects.push('clear due balance');
  }
  if (flags.isNowReturned) {
    effects.push('add items to returned stock');
    effects.push('post return credit');
    effects.push('clear due balance');
  }
  effects.push('notify the shop');

  return `Saving will move status ${prevStatus} → ${nextStatus} and ${effects.join(', ')}.`;
}
