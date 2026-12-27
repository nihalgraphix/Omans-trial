import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  MapPin,
  Package,
  RotateCcw,
} from 'lucide-react';
import type { DeliveryStop, Order, SiteSettings, UserProfile } from '../../types';
import { formatCurrency } from '../../utils/accounting';
import { buildDayPlanDeliveryStops } from '../../utils/mapLocation';
import {
  buildCalendarMonthGrid,
  buildDailyDeliveryPlan,
  formatDisplayDate,
  formatLongDisplayDate,
  parseDateKeyToLocalDate,
  shiftDateKey,
  toLocalDateKey,
} from '../../utils/deliveryDayPlan';
import { generateDailyDeliveryPlanPdf } from '../../utils/pdf';
import { DeliveryRouteMap } from '../maps/GoogleMapsWidgets';
import { EmptyState, StatusText, UserAvatar } from '../ui/Primitives';
import { ExpandableMobileCard } from '../ui/ExpandableMobileCard';
import { resolveEffectiveAvatarUrl } from '../../utils/profileUtils';

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

interface DailyDeliveryPlanPanelProps {
  orders: Order[];
  usersByUid: Record<string, UserProfile>;
  settings: SiteSettings;
  onConfirmDelivery: (order: Order) => Promise<void>;
}

export function DailyDeliveryPlanPanel({
  orders,
  usersByUid,
  settings,
  onConfirmDelivery,
}: DailyDeliveryPlanPanelProps) {
  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [viewYear, setViewYear] = useState<number>(() => parseDateKeyToLocalDate(todayKey).getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => parseDateKeyToLocalDate(todayKey).getMonth());
  const [confirmingOrderId, setConfirmingOrderId] = useState<string | null>(null);
  const [showLoadSummary, setShowLoadSummary] = useState(false);
  const [showPlanMap, setShowPlanMap] = useState(false);
  const [activePlanStopKey, setActivePlanStopKey] = useState<string | null>(null);

  const plan = useMemo(
    () => buildDailyDeliveryPlan(orders, selectedDateKey),
    [orders, selectedDateKey]
  );

  const dayPlanStops: DeliveryStop[] = useMemo(() => {
    const rawStops = buildDayPlanDeliveryStops(plan.entries, usersByUid, {
      lat: settings.depotLat,
      lng: settings.depotLng,
    });
    return rawStops.map((st) => ({
      ...st,
      expectedCash: 0,
    }));
  }, [plan.entries, usersByUid, settings.depotLat, settings.depotLng]);

  const calendarCells = useMemo(
    () => buildCalendarMonthGrid(orders, viewYear, viewMonth, todayKey),
    [orders, viewYear, viewMonth, todayKey]
  );

  const selectDate = (nextKey: string) => {
    const normalized = toLocalDateKey(nextKey);
    setSelectedDateKey(normalized);
    const d = parseDateKeyToLocalDate(normalized);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const changeMonth = (delta: -1 | 1) => {
    const next = new Date(viewYear, viewMonth + delta, 1, 12, 0, 0, 0);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const handleConfirm = async (order: Order) => {
    setConfirmingOrderId(order.id);
    try {
      await onConfirmDelivery(order);
    } finally {
      setConfirmingOrderId(null);
    }
  };

  const isTodaySelected = selectedDateKey === todayKey;
  const isPastSelected = selectedDateKey < todayKey;
  const isFutureSelected = selectedDateKey > todayKey;

  return (
    <section
      aria-label="Daily Delivery Day Plan and Calendar"
      className="card-shell p-5 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E9EBEF] dark:border-[#30333A]">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <CalendarIcon className="w-4 h-4 text-[var(--accent)]" />
            <h2 className="text-base font-semibold">Daily Delivery Day Plan &amp; Calendar</h2>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                isTodaySelected
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : isPastSelected
                  ? 'bg-[#F1F3F7] dark:bg-[#262A32] text-[#5A6170] dark:text-[#A8B0BE]'
                  : 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300'
              }`}
            >
              {isTodaySelected
                ? "Today's Live Plan"
                : isPastSelected
                ? 'Previous Day Archive'
                : 'Next-Day Carry-Over Preview'}
            </span>
          </div>
          <p className="text-xs text-[#858B95]">
            Auto-updated daily delivery list of approved orders. Unconfirmed deliveries automatically carry over to the next day with their original ordered date.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] overflow-hidden">
            <button
              type="button"
              onClick={() => selectDate(shiftDateKey(selectedDateKey, -1))}
              aria-label="Previous day plan"
              className="p-2 hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => selectDate(todayKey)}
              className="px-3 py-1.5 text-xs font-semibold hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] border-x border-[#E9EBEF] dark:border-[#30333A]"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => selectDate(shiftDateKey(selectedDateKey, 1))}
              aria-label="Next day plan"
              className="p-2 hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => generateDailyDeliveryPlanPdf(plan, settings)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Day Plan PDF</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Interactive Calendar Archive Setup */}
        <div className="xl:col-span-4 space-y-3">
          <div className="p-4 rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/60 dark:bg-[#101114]/60 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => changeMonth(-1)}
                aria-label="Previous month"
                className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="text-sm font-semibold">
                {MONTH_NAMES[viewMonth]} {viewYear}
              </div>
              <button
                type="button"
                onClick={() => changeMonth(1)}
                aria-label="Next month"
                className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#858B95]">
              {WEEKDAY_LABELS.map((wd) => (
                <div key={wd} className="py-1">
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell) => {
                const isSelected = cell.dateKey === selectedDateKey;
                const hasOrders = cell.totalOrders > 0;
                const allDone = hasOrders && cell.pendingOrders === 0;
                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => selectDate(cell.dateKey)}
                    aria-label={`${formatDisplayDate(cell.dateKey)}${
                      hasOrders ? `, ${cell.totalOrders} orders` : ''
                    }`}
                    aria-pressed={isSelected}
                    className={`relative flex flex-col items-center justify-center py-1.5 min-h-[42px] rounded-xl text-xs transition-colors ${
                      isSelected
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)] font-semibold'
                        : cell.isToday
                        ? 'bg-white dark:bg-[#191B20] ring-1 ring-[var(--accent)] font-semibold text-[#17191C] dark:text-[#F5F5F5]'
                        : cell.inCurrentMonth
                        ? 'bg-white/80 dark:bg-[#191B20]/80 hover:bg-white dark:hover:bg-[#22252B] text-[#17191C] dark:text-[#F5F5F5]'
                        : 'text-[#858B95]/60 hover:bg-white/50 dark:hover:bg-[#191B20]/50'
                    }`}
                  >
                    <span className="font-mono-num leading-none">{cell.dayOfMonth}</span>
                    {hasOrders ? (
                      <span
                        className={`mt-1 text-[9px] font-mono-num font-semibold leading-none px-1 py-0.5 rounded ${
                          isSelected
                            ? 'bg-white/20 text-white'
                            : allDone
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {cell.totalOrders}
                      </span>
                    ) : (
                      <span className="mt-1 h-[13px]" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-[#E9EBEF] dark:border-[#30333A] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#858B95]">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-sm bg-amber-500/70" />
                  Pending
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-sm bg-emerald-500/70" />
                  All Delivered
                </span>
              </div>
              <label className="inline-flex items-center gap-1.5">
                <span className="sr-only">Jump to date</span>
                <input
                  type="date"
                  aria-label="Select day plan date"
                  value={selectedDateKey}
                  onChange={(e) => {
                    if (e.target.value) selectDate(e.target.value);
                  }}
                  className="px-2 py-1 text-[11px] font-mono-num rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#17191C] dark:text-[#F5F5F5]"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Right: Live Day Plan Orders Table */}
        <div className="xl:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">{formatLongDisplayDate(selectedDateKey)}</h3>
              <p className="text-xs text-[#858B95]">
                {plan.totalOrders === 0
                  ? 'No approved orders scheduled for this date.'
                  : `${plan.totalOrders} order${plan.totalOrders === 1 ? '' : 's'} · ${plan.totalQuantity} total units · Expected COD ${formatCurrency(
                      plan.expectedCashTotal,
                      settings.currencySymbol
                    )}`}
              </p>
            </div>
            {plan.entries.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {dayPlanStops.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPlanMap((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors ${
                      showPlanMap
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>
                      {showPlanMap
                        ? 'Hide Route Map'
                        : `Day Plan Map (${dayPlanStops.length} stop${dayPlanStops.length === 1 ? '' : 's'})`}
                    </span>
                  </button>
                )}
                {plan.productTotals.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowLoadSummary((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]"
                  >
                    <Package className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>
                      {showLoadSummary ? 'Hide Load Summary' : `Product Load Summary (${plan.productTotals.length})`}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 4-metric strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/60 dark:bg-[#101114]/60">
              <div className="text-[11px] text-[#858B95]">Orders in Day Plan</div>
              <div className="text-lg font-semibold font-mono-num mt-0.5">{plan.totalOrders}</div>
              {plan.carryOverCount > 0 && (
                <div className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                  {plan.carryOverCount} carried over
                </div>
              )}
            </div>
            <div className="p-3 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/60 dark:bg-[#101114]/60">
              <div className="text-[11px] text-[#858B95]">Total Quantity</div>
              <div className="text-lg font-semibold font-mono-num mt-0.5">{plan.totalQuantity}</div>
              <div className="text-[11px] text-[#858B95]">
                {plan.productTotals.length} product{plan.productTotals.length === 1 ? '' : 's'}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/60 dark:bg-[#101114]/60">
              <div className="text-[11px] text-[#858B95]">Pending Delivery</div>
              <div className="text-lg font-semibold font-mono-num mt-0.5 text-amber-600 dark:text-amber-400">
                {plan.pendingDeliveryCount}
              </div>
              <div className="text-[11px] text-[#858B95]">Carries over if unconfirmed</div>
            </div>
            <div className="p-3 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/60 dark:bg-[#101114]/60">
              <div className="text-[11px] text-[#858B95]">Confirmed Delivered</div>
              <div className="text-lg font-semibold font-mono-num mt-0.5 text-emerald-600 dark:text-emerald-400">
                {plan.confirmedDeliveredCount}
              </div>
              <div className="text-[11px] text-[#858B95]">Closed on this date</div>
            </div>
          </div>

          {showPlanMap && dayPlanStops.length > 0 && (
            <div className="p-3.5 rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/60 dark:bg-[#101114]/60 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>Day Plan Delivery Map · {formatDisplayDate(selectedDateKey)}</span>
                </span>
                <span className="text-[11px] text-[#858B95] font-mono-num">
                  {dayPlanStops.length} shop stop{dayPlanStops.length === 1 ? '' : 's'}
                </span>
              </div>
              <DeliveryRouteMap
                depot={{
                  lat: settings.depotLat,
                  lng: settings.depotLng,
                  label: settings.brandName,
                }}
                stops={dayPlanStops}
                accentColor={settings.accentColor}
                title={`Day Plan Map · ${formatDisplayDate(selectedDateKey)}`}
                activeStopKey={activePlanStopKey}
                onSelectStop={setActivePlanStopKey}
                heightClass="h-[340px]"
              />
            </div>
          )}

          {showLoadSummary && plan.productTotals.length > 0 && (
            <div className="p-3.5 rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/70 dark:bg-[#101114]/60 space-y-2">
              <div className="text-xs font-semibold">
                Consolidated Product Quantities for {formatDisplayDate(selectedDateKey)}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {plan.productTotals.map((item) => (
                  <div
                    key={`${item.productId}-${item.unitType}`}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A] text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate">{item.productName}</div>
                      <div className="text-[11px] text-[#858B95] font-mono-num">
                        {item.sku} · {item.orderCount} order{item.orderCount === 1 ? '' : 's'}
                      </div>
                    </div>
                    <span className="font-mono-num font-semibold whitespace-nowrap shrink-0">
                      {item.totalQuantity} {item.unitType}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {plan.entries.length === 0 ? (
            <EmptyState
              title={`No delivery orders for ${formatDisplayDate(selectedDateKey)}`}
              description="Approved orders automatically populate each day's plan. Select another date on the calendar to review previous day lists."
            />
          ) : (
            <div className="md:border md:border-[#E9EBEF] dark:md:border-[#30333A] md:rounded-2xl md:overflow-hidden">
              <div className="md:hidden space-y-2.5">
                {plan.entries.map((entry, idx) => {
                  const shop = usersByUid[entry.order.shopId];
                  const canConfirmHere = !entry.deliveredDateKey && !isFutureSelected;
                  const matchedStop = dayPlanStops.find(
                    (st) => st.shopId === entry.order.shopId || st.orderIds.includes(entry.order.id)
                  );
                  return (
                    <ExpandableMobileCard
                      key={`m-dp-${plan.dateKey}-${entry.order.id}`}
                      index={idx}
                      leading={
                        <UserAvatar
                          src={resolveEffectiveAvatarUrl(shop)}
                          name={entry.order.shopName}
                          fallbackName={shop?.fullName}
                          size="sm"
                        />
                      }
                      title={entry.order.shopName}
                      subtitle={`#${idx + 1} · ${entry.order.orderNumber}`}
                      badge={<StatusText status={entry.dayStatus} />}
                      primaryValue={`${entry.totalQuantity} qty`}
                      primarySub={entry.isCarryOver ? `Carry ${entry.carryOverDays}d` : formatDisplayDate(entry.orderedDateKey)}
                      details={[
                        { label: 'Ordered', value: formatDisplayDate(entry.orderedDateKey) },
                        { label: 'Total Qty', value: `${entry.totalQuantity} units`, align: 'right' },
                        { label: 'Address', value: entry.order.deliveryAddress || '—', fullWidth: true },
                        ...(entry.order.shopPhone ? [{ label: 'Phone', value: entry.order.shopPhone, fullWidth: true }] : []),
                        {
                          label: 'Products',
                          fullWidth: true,
                          value: (
                            <div className="space-y-1 font-normal">
                              {entry.order.items.map((item) => (
                                <div key={`${entry.order.id}-m-${item.productId}`} className="flex items-center justify-between gap-2 text-[11.5px]">
                                  <span className="truncate">{item.productName}</span>
                                  <span className="font-mono-num font-semibold shrink-0">
                                    ×{item.quantity} {item.unitType}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ),
                        },
                      ]}
                      actions={
                        <>
                          {matchedStop && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowPlanMap(true);
                                setActivePlanStopKey(`${matchedStop.shopId}-${matchedStop.stopIndex}`);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A] text-[var(--accent)]"
                            >
                              <MapPin className="w-3.5 h-3.5" />
                              Stop #{matchedStop.stopIndex}
                            </button>
                          )}
                          {canConfirmHere ? (
                            <button
                              type="button"
                              disabled={confirmingOrderId === entry.order.id}
                              onClick={() => void handleConfirm(entry.order)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 text-white disabled:opacity-60"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {confirmingOrderId === entry.order.id ? 'Confirming...' : 'Confirm Delivery'}
                            </button>
                          ) : entry.confirmedLaterDateKey ? (
                            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                              Confirmed {formatDisplayDate(entry.confirmedLaterDateKey)}
                            </span>
                          ) : null}
                        </>
                      }
                    />
                  );
                })}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#F7F8FA] dark:bg-[#22252B]/60 border-b border-[#E9EBEF] dark:border-[#30333A] text-left text-[11px] text-[#858B95]">
                      <th className="py-2.5 px-3 font-medium w-8 text-center">#</th>
                      <th className="py-2.5 px-3 font-medium">Order # &amp; Ordered Date</th>
                      <th className="py-2.5 px-3 font-medium">Delivering Shop</th>
                      <th className="py-2.5 px-3 font-medium">Products &amp; Qty</th>
                      <th className="py-2.5 px-3 font-medium text-center">Status</th>
                      <th className="py-2.5 px-3 font-medium text-center">PDF Tick</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                    {plan.entries.map((entry, idx) => {
                      const shop = usersByUid[entry.order.shopId];
                      const canConfirmHere = !entry.deliveredDateKey && !isFutureSelected;
                      return (
                        <tr
                          key={`${plan.dateKey}-${entry.order.id}`}
                          className="align-top hover:bg-[#F7F8FA]/60 dark:hover:bg-[#22252B]/30"
                        >
                          <td className="py-3 px-3 text-center font-mono-num text-[#858B95]">
                            {idx + 1}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="font-mono-num font-semibold text-[#17191C] dark:text-[#F5F5F5]">
                              {entry.order.orderNumber}
                            </div>
                            <div className="text-[11px] text-[#858B95] mt-0.5 inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              <span>Ordered {formatDisplayDate(entry.orderedDateKey)}</span>
                            </div>
                            {entry.isCarryOver && (
                              <div className="mt-1">
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-semibold">
                                  <RotateCcw className="w-2.5 h-2.5" />
                                  Carry-Over ({entry.carryOverDays}d)
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 min-w-[165px]">
                            <div className="flex items-start gap-2">
                              <UserAvatar
                                src={resolveEffectiveAvatarUrl(shop)}
                                name={entry.order.shopName}
                                fallbackName={shop?.fullName}
                                size="xs"
                              />
                              <div className="min-w-0">
                                <div className="font-semibold text-[#17191C] dark:text-[#F5F5F5] truncate max-w-[180px]">
                                  {entry.order.shopName}
                                </div>
                                <div className="text-[11px] text-[#858B95] truncate max-w-[180px]">
                                  {entry.order.deliveryAddress}
                                </div>
                                {(() => {
                                  const matchedStop = dayPlanStops.find(
                                    (st) => st.shopId === entry.order.shopId || st.orderIds.includes(entry.order.id)
                                  );
                                  if (!matchedStop) return null;
                                  const stopKey = `${matchedStop.shopId}-${matchedStop.stopIndex}`;
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setShowPlanMap(true);
                                        setActivePlanStopKey(stopKey);
                                      }}
                                      className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--accent)] hover:underline"
                                    >
                                      <MapPin className="w-3 h-3" />
                                      <span>Focus Stop #{matchedStop.stopIndex} on Map</span>
                                    </button>
                                  );
                                })()}
                                {entry.order.shopPhone && (
                                  <div className="text-[10px] text-[#858B95] font-mono-num">
                                    {entry.order.shopPhone}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 min-w-[190px]">
                            <div className="space-y-1">
                              {entry.order.items.map((item) => (
                                <div
                                  key={`${entry.order.id}-${item.productId}`}
                                  className="flex items-baseline justify-between gap-2"
                                >
                                  <span className="truncate max-w-[155px] text-[#17191C] dark:text-[#E5E7EB]">
                                    {item.productName}
                                  </span>
                                  <span className="font-mono-num font-semibold text-[#5A6170] dark:text-[#A8B0BE] whitespace-nowrap shrink-0">
                                    × {item.quantity} {item.unitType}
                                  </span>
                                </div>
                              ))}
                              <div className="pt-1 border-t border-[#E9EBEF]/70 dark:border-[#30333A]/70 text-[11px] font-mono-num font-semibold text-[var(--accent)]">
                                Total Qty: {entry.totalQuantity}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <div className="flex flex-col items-center gap-1.5">
                              <StatusText status={entry.dayStatus} />
                              {entry.confirmedLaterDateKey && (
                                <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
                                  Confirmed {formatDisplayDate(entry.confirmedLaterDateKey)}
                                </span>
                              )}
                              {canConfirmHere && (
                                <button
                                  type="button"
                                  disabled={confirmingOrderId === entry.order.id}
                                  onClick={() => void handleConfirm(entry.order)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>
                                    {confirmingOrderId === entry.order.id
                                      ? 'Confirming...'
                                      : 'Confirm Delivery'}
                                  </span>
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <div className="inline-flex flex-col items-center gap-1" title="Printable tick box included in Day Plan PDF">
                              <span
                                aria-hidden="true"
                                className={`w-5 h-5 rounded border-2 inline-flex items-center justify-center ${
                                  entry.confirmedOnThisDate
                                    ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600'
                                    : 'border-[#858B95]/70 bg-white dark:bg-[#191B20]'
                                }`}
                              >
                                {entry.confirmedOnThisDate && <CheckCircle2 className="w-3.5 h-3.5" />}
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
