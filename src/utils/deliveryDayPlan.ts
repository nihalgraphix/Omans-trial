import type { Order } from '../types';
import { roundMoney } from './accounting';

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function toLocalDateKey(input: string | Date): string {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (DATE_KEY_RE.test(trimmed)) return trimmed;
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      return toLocalDateKey(new Date());
    }
    return formatDateParts(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate());
  }
  return formatDateParts(input.getFullYear(), input.getMonth() + 1, input.getDate());
}

function formatDateParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseDateKeyToLocalDate(dateKey: string): Date {
  const m = DATE_KEY_RE.exec(dateKey.trim());
  if (!m) return new Date();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0);
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const d = parseDateKeyToLocalDate(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return formatDateParts(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export function diffDateKeysDays(laterDateKey: string, earlierDateKey: string): number {
  const a = parseDateKeyToLocalDate(laterDateKey);
  const b = parseDateKeyToLocalDate(earlierDateKey);
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((a.getTime() - b.getTime()) / msPerDay);
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function formatDisplayDate(dateKey: string): string {
  const d = parseDateKeyToLocalDate(dateKey);
  return `${String(d.getDate()).padStart(2, '0')} ${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatLongDisplayDate(dateKey: string): string {
  const d = parseDateKeyToLocalDate(dateKey);
  return `${FULL_WEEKDAYS[d.getDay()]}, ${formatDisplayDate(dateKey)}`;
}

export interface OrderDeliveryTimeline {
  orderedDateKey: string;
  approvedDateKey: string | null;
  deliveredDateKey: string | null;
  terminatedDateKey: string | null;
}

const APPROVED_LIKE_STATUSES = new Set<string>([
  'Approved',
  'Processing',
  'Packed',
  'Dispatched',
  'Delivered',
  'Completed',
  'Delivery Failed',
  'Amendment Requested',
]);

const DELIVERED_STATUSES = new Set<string>(['Delivered', 'Completed']);
const TERMINATED_STATUSES = new Set<string>(['Cancelled', 'Rejected', 'Returned']);

export function getOrderDeliveryTimeline(order: Order): OrderDeliveryTimeline {
  const orderedDateKey = toLocalDateKey(order.createdAt);
  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];

  // 1. Find earliest approval timestamp in status history
  let approvedDateKey: string | null = null;
  for (const ev of history) {
    if (APPROVED_LIKE_STATUSES.has(ev.status as string)) {
      const key = toLocalDateKey(ev.timestamp);
      if (!approvedDateKey || key < approvedDateKey) {
        approvedDateKey = key;
      }
    }
  }
  if (!approvedDateKey && APPROVED_LIKE_STATUSES.has(order.status as string)) {
    approvedDateKey = orderedDateKey;
  }

  // 2. Find confirmed delivery date if delivery has been confirmed
  let deliveredDateKey: string | null = null;
  if (order.deliveryProof?.deliveredAt) {
    deliveredDateKey = toLocalDateKey(order.deliveryProof.deliveredAt);
  }
  if (!deliveredDateKey) {
    for (const ev of history) {
      if (DELIVERED_STATUSES.has(ev.status as string)) {
        const key = toLocalDateKey(ev.timestamp);
        if (!deliveredDateKey || key < deliveredDateKey) {
          deliveredDateKey = key;
        }
      }
    }
  }
  if (!deliveredDateKey && DELIVERED_STATUSES.has(order.status as string)) {
    deliveredDateKey = toLocalDateKey(order.updatedAt || order.createdAt);
  }

  // Ensure deliveredDateKey is never earlier than approvedDateKey
  if (approvedDateKey && deliveredDateKey && deliveredDateKey < approvedDateKey) {
    deliveredDateKey = approvedDateKey;
  }

  // 3. Find terminal cancellation/rejection/return date if applicable
  let terminatedDateKey: string | null = null;
  if (TERMINATED_STATUSES.has(order.status as string)) {
    for (const ev of history) {
      if (TERMINATED_STATUSES.has(ev.status as string)) {
        const key = toLocalDateKey(ev.timestamp);
        if (!terminatedDateKey || key < terminatedDateKey) {
          terminatedDateKey = key;
        }
      }
    }
    if (!terminatedDateKey) {
      terminatedDateKey = toLocalDateKey(order.updatedAt || order.createdAt);
    }
  }

  return {
    orderedDateKey,
    approvedDateKey,
    deliveredDateKey,
    terminatedDateKey,
  };
}

export interface DayPlanEntry {
  order: Order;
  orderedDateKey: string;
  approvedDateKey: string;
  deliveredDateKey: string | null;
  isCarryOver: boolean;
  carryOverDays: number;
  confirmedOnThisDate: boolean;
  confirmedLaterDateKey: string | null;
  dayStatus: 'Pending Delivery' | 'Delivered' | 'Delivery Failed';
  totalQuantity: number;
  itemsSummaryText: string;
}

export interface DayPlanProductTotal {
  productId: string;
  sku: string;
  productName: string;
  unitType: string;
  totalQuantity: number;
  orderCount: number;
}

export interface DailyDeliveryPlan {
  dateKey: string;
  entries: DayPlanEntry[];
  productTotals: DayPlanProductTotal[];
  totalOrders: number;
  newOrdersCount: number;
  carryOverCount: number;
  pendingDeliveryCount: number;
  confirmedDeliveredCount: number;
  totalQuantity: number;
  expectedCashTotal: number;
}

/**
 * Builds the live daily delivery plan for `targetDateKey` (YYYY-MM-DD).
 *
 * Rules:
 * - Only approved orders are scheduled for delivery (Pending / unapproved Cancelled / Rejected are excluded).
 * - An approved order appears on its approval date and continues to appear on every subsequent day
 *   (marked as Carry-Over with its original ordered date) until delivery is confirmed (`Delivered` / `Completed`).
 * - Once delivery is confirmed on date `D_del`, the order shows as `Delivered` on `D_del`
 *   and will NOT appear on `D_del + 1` or later.
 * - If an approved order is later Cancelled/Returned on date `D_term`, it is excluded from `D_term` onwards.
 */
export function buildDailyDeliveryPlan(orders: Order[], targetDateKey: string): DailyDeliveryPlan {
  const dateKey = toLocalDateKey(targetDateKey);
  const entries: DayPlanEntry[] = [];

  for (const order of orders) {
    const timeline = getOrderDeliveryTimeline(order);
    if (!timeline.approvedDateKey) continue;
    if (dateKey < timeline.approvedDateKey) continue;
    if (timeline.deliveredDateKey && dateKey > timeline.deliveredDateKey) continue;
    if (timeline.terminatedDateKey && dateKey >= timeline.terminatedDateKey) continue;

    const confirmedOnThisDate = timeline.deliveredDateKey === dateKey;
    const confirmedLaterDateKey =
      timeline.deliveredDateKey && dateKey < timeline.deliveredDateKey
        ? timeline.deliveredDateKey
        : null;
    const isCarryOver = dateKey > timeline.approvedDateKey;
    const carryOverDays = Math.max(0, diffDateKeysDays(dateKey, timeline.orderedDateKey));

    let dayStatus: DayPlanEntry['dayStatus'] = 'Pending Delivery';
    if (confirmedOnThisDate) {
      dayStatus = 'Delivered';
    } else if (order.status === 'Delivery Failed' && !timeline.deliveredDateKey) {
      dayStatus = 'Delivery Failed';
    }

    const totalQuantity = order.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
    const itemsSummaryText = order.items
      .map((item) => `${item.productName} x ${item.quantity} ${item.unitType}`)
      .join('\n');

    entries.push({
      order,
      orderedDateKey: timeline.orderedDateKey,
      approvedDateKey: timeline.approvedDateKey,
      deliveredDateKey: timeline.deliveredDateKey,
      isCarryOver,
      carryOverDays,
      confirmedOnThisDate,
      confirmedLaterDateKey,
      dayStatus,
      totalQuantity,
      itemsSummaryText,
    });
  }

  // Sort: Pending delivery first (oldest carry-overs on top), then delivered orders; tie-break by createdAt asc
  entries.sort((a, b) => {
    if (a.confirmedOnThisDate !== b.confirmedOnThisDate) {
      return a.confirmedOnThisDate ? 1 : -1;
    }
    if (a.isCarryOver !== b.isCarryOver) {
      return a.isCarryOver ? -1 : 1;
    }
    if (a.orderedDateKey !== b.orderedDateKey) {
      return a.orderedDateKey.localeCompare(b.orderedDateKey);
    }
    return a.order.createdAt.localeCompare(b.order.createdAt);
  });

  // Aggregate total product quantities to load for the day
  const productMap = new Map<string, DayPlanProductTotal>();
  for (const entry of entries) {
    const seenInOrder = new Set<string>();
    for (const item of entry.order.items) {
      const key = `${item.productId}::${item.unitType}`;
      const existing = productMap.get(key);
      if (existing) {
        existing.totalQuantity += Number(item.quantity) || 0;
        if (!seenInOrder.has(key)) {
          existing.orderCount += 1;
          seenInOrder.add(key);
        }
      } else {
        productMap.set(key, {
          productId: item.productId,
          sku: item.sku,
          productName: item.productName,
          unitType: item.unitType,
          totalQuantity: Number(item.quantity) || 0,
          orderCount: 1,
        });
        seenInOrder.add(key);
      }
    }
  }

  const productTotals = Array.from(productMap.values()).sort(
    (a, b) => b.totalQuantity - a.totalQuantity || a.productName.localeCompare(b.productName)
  );

  const carryOverCount = entries.filter((e) => e.isCarryOver).length;
  const confirmedDeliveredCount = entries.filter((e) => e.confirmedOnThisDate).length;
  const pendingDeliveryCount = entries.length - confirmedDeliveredCount;
  const totalQuantity = entries.reduce((sum, e) => sum + e.totalQuantity, 0);
  const expectedCashTotal = roundMoney(
    entries.reduce((sum, e) => sum + (Number(e.order.outstandingBalance) || 0), 0)
  );

  return {
    dateKey,
    entries,
    productTotals,
    totalOrders: entries.length,
    newOrdersCount: entries.length - carryOverCount,
    carryOverCount,
    pendingDeliveryCount,
    confirmedDeliveredCount,
    totalQuantity,
    expectedCashTotal,
  };
}

export interface CalendarDayCell {
  dateKey: string;
  dayOfMonth: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  isFuture: boolean;
  totalOrders: number;
  pendingOrders: number;
  deliveredOrders: number;
  carryOverOrders: number;
  totalQuantity: number;
}

export function buildCalendarMonthGrid(
  orders: Order[],
  year: number,
  monthIndex: number,
  todayDateKey: string = toLocalDateKey(new Date())
): CalendarDayCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  const startWeekday = firstOfMonth.getDay(); // 0 (Sun) - 6 (Sat)
  const daysInMonth = new Date(year, monthIndex + 1, 0, 12, 0, 0, 0).getDate();
  const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;

  const gridStart = new Date(year, monthIndex, 1 - startWeekday, 12, 0, 0, 0);
  const cells: CalendarDayCell[] = [];

  for (let i = 0; i < totalCells; i++) {
    const cellDate = new Date(
      gridStart.getFullYear(),
      gridStart.getMonth(),
      gridStart.getDate() + i,
      12,
      0,
      0,
      0
    );
    const dateKey = toLocalDateKey(cellDate);
    const inCurrentMonth = cellDate.getFullYear() === year && cellDate.getMonth() === monthIndex;
    const isToday = dateKey === todayDateKey;
    const isFuture = dateKey > todayDateKey;

    if (isFuture) {
      cells.push({
        dateKey,
        dayOfMonth: cellDate.getDate(),
        inCurrentMonth,
        isToday,
        isFuture,
        totalOrders: 0,
        pendingOrders: 0,
        deliveredOrders: 0,
        carryOverOrders: 0,
        totalQuantity: 0,
      });
    } else {
      const plan = buildDailyDeliveryPlan(orders, dateKey);
      cells.push({
        dateKey,
        dayOfMonth: cellDate.getDate(),
        inCurrentMonth,
        isToday,
        isFuture,
        totalOrders: plan.totalOrders,
        pendingOrders: plan.pendingDeliveryCount,
        deliveredOrders: plan.confirmedDeliveredCount,
        carryOverOrders: plan.carryOverCount,
        totalQuantity: plan.totalQuantity,
      });
    }
  }

  return cells;
}
