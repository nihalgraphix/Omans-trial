import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  buildCalendarMonthGrid,
  computeFloatingPopoverPosition,
  countRecordsByDate,
  DEFAULT_FINANCE_CALENDAR,
  formatCalendarFilterLabel,
  getResolvedCalendarKeyRange,
  parseLocalDateKey,
  selectCalendarDay,
  toLocalDateKey,
  type FinanceCalendarPreset,
  type FinanceCalendarValue,
  type FloatingPopoverPos,
} from '../../utils/financeCalendar';
import { LIQUID_EASE, LIQUID_SPRING } from '../../utils/liquidMotion';

const PRESET_BUTTONS: { id: FinanceCalendarPreset; label: string }[] = [
  { id: 'all', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'last7', label: 'Last 7 Days' },
  { id: 'thisMonth', label: 'This Month' },
  { id: 'prevMonth', label: 'Prev Month' },
];

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;

export interface FinanceCalendarFilterProps {
  value: FinanceCalendarValue;
  onChange: (next: FinanceCalendarValue) => void;
  /** ISO timestamps of entries in this module so the calendar highlights active dates with dots. */
  activityDates?: readonly (string | undefined | null)[];
  /** Optional count of records matching the active date filter. */
  matchCount?: number;
  /** Label unit for match count (e.g. 'payments', 'entries', 'expenses', 'records'). */
  itemLabel?: string;
  /** Compact mode when placed inside a dense card toolbar (like Shop Ledgers). */
  compact?: boolean;
  /** Optional aria-label prefix for accessibility. */
  ariaLabel?: string;
}

export function FinanceCalendarFilter({
  value,
  onChange,
  activityDates = [],
  matchCount,
  itemLabel = 'records',
  compact = false,
  ariaLabel = 'Calendar date filter',
}: FinanceCalendarFilterProps) {
  const layoutGroupId = useId();
  const [open, setOpen] = useState(false);
  const [selectionMode, setSelectionMode] = useState<'single' | 'range'>(() =>
    value.preset === 'custom' && value.startDate && value.endDate && value.startDate !== value.endDate
      ? 'range'
      : 'single'
  );
  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>(() => {
    const anchor =
      (value.startDate && parseLocalDateKey(value.startDate)) ||
      (value.endDate && parseLocalDateKey(value.endDate)) ||
      new Date();
    return { year: anchor.getFullYear(), month: anchor.getMonth() };
  });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [popoverPos, setPopoverPos] = useState<FloatingPopoverPos | null>(null);

  const updatePopoverPosition = useCallback(() => {
    const triggerEl = triggerRef.current;
    if (!triggerEl || typeof window === 'undefined') return;
    const rect = triggerEl.getBoundingClientRect();
    const measuredHeight = popoverRef.current?.offsetHeight || (compact ? 470 : 420);
    setPopoverPos(
      computeFloatingPopoverPosition(
        { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right },
        { width: window.innerWidth, height: window.innerHeight },
        { maxWidth: 348, estimatedHeight: Math.min(measuredHeight, window.innerHeight - 24), gap: 8, margin: 12 }
      )
    );
  }, [compact]);

  useLayoutEffect(() => {
    if (!open) {
      setPopoverPos(null);
      return;
    }
    updatePopoverPosition();
    const rafId = window.requestAnimationFrame(() => updatePopoverPosition());
    return () => window.cancelAnimationFrame(rafId);
  }, [open, updatePopoverPosition, viewMonth.year, viewMonth.month, selectionMode]);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        containerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const handleReposition = () => updatePopoverPosition();

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    window.addEventListener('resize', handleReposition, { passive: true });
    window.addEventListener('scroll', handleReposition, { capture: true, passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, updatePopoverPosition]);

  const activityByDate = useMemo(() => countRecordsByDate(activityDates), [activityDates]);
  const cells = useMemo(
    () => buildCalendarMonthGrid(viewMonth.year, viewMonth.month),
    [viewMonth.year, viewMonth.month]
  );
  const { startKey, endKey } = useMemo(() => getResolvedCalendarKeyRange(value), [value]);
  const activeLabel = useMemo(() => formatCalendarFilterLabel(value), [value]);
  const isFiltered = value.preset !== 'all';

  const monthHeading = useMemo(
    () =>
      new Date(viewMonth.year, viewMonth.month, 1).toLocaleDateString('en-IN', {
        month: 'long',
        year: 'numeric',
      }),
    [viewMonth.year, viewMonth.month]
  );

  const shiftMonth = (delta: number) => {
    setViewMonth((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const jumpToTodayMonth = () => {
    const now = new Date();
    setViewMonth({ year: now.getFullYear(), month: now.getMonth() });
  };

  const handleOpenToggle = () => {
    if (!open) {
      const anchor =
        (startKey && parseLocalDateKey(startKey)) ||
        (endKey && parseLocalDateKey(endKey)) ||
        new Date();
      setViewMonth({ year: anchor.getFullYear(), month: anchor.getMonth() });
    }
    setOpen((prev) => !prev);
  };

  const handleDayClick = (dateKey: string) => {
    const next = selectCalendarDay(value, dateKey, selectionMode);
    onChange(next);
    if (selectionMode === 'single') {
      setOpen(false);
    }
  };

  const handleManualDateChange = (field: 'startDate' | 'endDate', dateVal: string) => {
    if (!dateVal) {
      const other = field === 'startDate' ? value.endDate : value.startDate;
      if (!other) {
        onChange(DEFAULT_FINANCE_CALENDAR);
      } else {
        onChange({
          preset: 'custom',
          startDate: field === 'startDate' ? '' : value.startDate,
          endDate: field === 'endDate' ? '' : value.endDate,
        });
      }
      return;
    }
    const parsed = parseLocalDateKey(dateVal);
    if (parsed) {
      setViewMonth({ year: parsed.getFullYear(), month: parsed.getMonth() });
    }
    const nextStart = field === 'startDate' ? dateVal : value.startDate || dateVal;
    const nextEnd = field === 'endDate' ? dateVal : value.endDate || dateVal;
    if (nextStart && nextEnd && nextStart > nextEnd) {
      onChange({ preset: 'custom', startDate: nextEnd, endDate: nextStart });
    } else {
      onChange({ preset: 'custom', startDate: nextStart, endDate: nextEnd });
    }
  };

  const handlePresetClick = (preset: FinanceCalendarPreset) => {
    if (preset === 'all') {
      onChange(DEFAULT_FINANCE_CALENDAR);
      return;
    }
    onChange({ preset, startDate: '', endDate: '' });
  };

  const todayKey = toLocalDateKey(new Date());

  return (
    <div
      ref={containerRef}
      className={`relative ${
        compact
          ? 'inline-flex flex-wrap items-center gap-2'
          : 'card-shell p-3 flex flex-wrap items-center justify-between gap-2.5'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 max-w-full min-w-0">
        <button
          ref={triggerRef}
          type="button"
          onClick={handleOpenToggle}
          aria-label={ariaLabel}
          aria-expanded={open}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-full border transition-colors self-start shrink-0 ${
            isFiltered || open
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)]'
          }`}
        >
          <CalendarIcon className="w-3.5 h-3.5 shrink-0" />
          <span className="whitespace-nowrap">{activeLabel}</span>
          {typeof matchCount === 'number' && (
            <span className="px-2 py-0.5 rounded-full bg-white/80 dark:bg-[#101114]/80 text-[10px] font-mono-num text-[#17191C] dark:text-[#F5F5F5]">
              {matchCount} {itemLabel}
            </span>
          )}
        </button>

        {!compact && (
          <div className="max-w-full overflow-x-auto no-scrollbar -mx-1 px-1">
            <div className="inline-flex flex-nowrap items-center gap-0.5 p-1 rounded-full bg-[#EFEFF2] dark:bg-[#1E2128] w-max">
              {PRESET_BUTTONS.map((p) => {
                const active = value.preset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handlePresetClick(p.id)}
                    className={`relative px-3.5 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap shrink-0 transition-colors duration-200 ${
                      active
                        ? 'text-[var(--accent-foreground)]'
                        : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#0B0B0D] dark:hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId={`fin-cal-preset-${layoutGroupId}`}
                        transition={LIQUID_SPRING}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-full bg-[var(--accent)] shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{p.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {isFiltered && (
        <button
          type="button"
          onClick={() => onChange(DEFAULT_FINANCE_CALENDAR)}
          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-full text-[#858B95] hover:text-[#17191C] dark:hover:text-[#F5F5F5] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] transition-colors shrink-0"
        >
          <X className="w-3.5 h-3.5" />
          <span>Clear Date</span>
        </button>
      )}

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && popoverPos && (
              <>
                <div
                  aria-hidden="true"
                  onClick={() => setOpen(false)}
                  className="fixed inset-0 z-[9998] bg-black/15 dark:bg-black/35 backdrop-blur-[1px]"
                />
                <motion.div
                  ref={popoverRef}
                  data-lenis-prevent
                  initial={{
                    opacity: 0,
                    y: popoverPos.placement === 'bottom' ? 6 : -6,
                    scale: 0.98,
                  }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{
                    opacity: 0,
                    y: popoverPos.placement === 'bottom' ? 4 : -4,
                    scale: 0.98,
                  }}
                  transition={{ duration: 0.18, ease: LIQUID_EASE }}
                  role="dialog"
                  aria-modal="false"
                  aria-label="Interactive calendar picker"
                  style={{
                    position: 'fixed',
                    top: popoverPos.top,
                    left: popoverPos.left,
                    width: popoverPos.width,
                  }}
                  className="z-[9999] max-h-[calc(100vh-24px)] overflow-y-auto rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] shadow-2xl p-4 space-y-3.5"
                >
            {/* Mode Toggle: Single Day vs Date Range */}
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex p-1 rounded-full bg-[#EFEFF2] dark:bg-[#1E2128] gap-0.5">
                {(['single', 'range'] as const).map((mode) => {
                  const active = selectionMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setSelectionMode(mode)}
                      className={`relative px-3 py-1 text-[11px] font-semibold rounded-full whitespace-nowrap transition-colors ${
                        active
                          ? 'text-[var(--accent-foreground)]'
                          : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#17191C] dark:hover:text-[#F5F5F5]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId={`fin-cal-mode-${layoutGroupId}`}
                          transition={LIQUID_SPRING}
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 rounded-full bg-[var(--accent)] shadow-xs"
                        />
                      )}
                      <span className="relative z-10">
                        {mode === 'single' ? 'Single Day' : 'Date Range'}
                      </span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  jumpToTodayMonth();
                  onChange({ preset: 'today', startDate: '', endDate: '' });
                }}
                className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
              >
                Today
              </button>
            </div>

            {/* Compact preset chips inside popover when toolbar is compact */}
            {compact && (
              <div className="max-w-full overflow-x-auto no-scrollbar -mx-1 px-1">
                <div className="inline-flex flex-nowrap items-center gap-0.5 p-1 rounded-full bg-[#EFEFF2] dark:bg-[#1E2128] w-max">
                  {PRESET_BUTTONS.map((p) => {
                    const active = value.preset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          handlePresetClick(p.id);
                          setOpen(false);
                        }}
                        className={`relative px-2.5 py-1 text-[11px] font-semibold rounded-full whitespace-nowrap shrink-0 transition-colors ${
                          active
                            ? 'text-[var(--accent-foreground)]'
                            : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#17191C] dark:hover:text-[#F5F5F5]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId={`fin-cal-compact-${layoutGroupId}`}
                            transition={LIQUID_SPRING}
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 rounded-full bg-[var(--accent)] shadow-xs"
                          />
                        )}
                        <span className="relative z-10">{p.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Month Navigation */}
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)] transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-semibold tracking-tight">{monthHeading}</span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)] transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Calendar Grid */}
            <div className="space-y-1">
              <div className="grid grid-cols-7 gap-1 text-center">
                {WEEKDAYS.map((dayName) => (
                  <div key={dayName} className="text-[10px] font-semibold text-[#858B95] py-1">
                    {dayName}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {cells.map((cell) => {
                  const isStart = Boolean(startKey && cell.dateKey === startKey);
                  const isEnd = Boolean(endKey && cell.dateKey === endKey);
                  const isEndpoint = isStart || isEnd;
                  const isInRange =
                    Boolean(startKey && endKey && cell.dateKey > startKey && cell.dateKey < endKey);
                  const entryCount = activityByDate[cell.dateKey] ?? 0;

                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => handleDayClick(cell.dateKey)}
                      title={
                        entryCount > 0
                          ? `${cell.dateKey} · ${entryCount} ${itemLabel}`
                          : cell.dateKey
                      }
                      className={`relative h-9 rounded-lg text-xs font-mono-num flex flex-col items-center justify-center transition-colors ${
                        isEndpoint
                          ? 'bg-[var(--accent)] text-[var(--accent-foreground)] font-semibold'
                          : isInRange
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                          : cell.inCurrentMonth
                          ? 'text-[#17191C] dark:text-[#F5F5F5] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]'
                          : 'text-[#B4B9C2] dark:text-[#555A64] hover:bg-[#F7F8FA]/60 dark:hover:bg-[#22252B]/60'
                      } ${
                        cell.isToday && !isEndpoint
                          ? 'ring-1 ring-[var(--accent)] font-semibold'
                          : ''
                      }`}
                    >
                      <span>{cell.day}</span>
                      {entryCount > 0 && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full mt-0.5 ${
                            isEndpoint
                              ? 'bg-[var(--accent-foreground)]'
                              : 'bg-[var(--accent)]'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Direct From / To Date Inputs */}
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E9EBEF] dark:border-[#30333A]">
              <div>
                <label className="block text-[10px] font-medium text-[#858B95] mb-1">From Date</label>
                <input
                  type="date"
                  aria-label="Calendar start date"
                  value={value.preset === 'custom' ? value.startDate : startKey}
                  max={todayKey || undefined}
                  onChange={(e) => handleManualDateChange('startDate', e.target.value)}
                  className="w-full px-2 py-1.5 text-[11px] rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114] font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-[#858B95] mb-1">To Date</label>
                <input
                  type="date"
                  aria-label="Calendar end date"
                  value={value.preset === 'custom' ? value.endDate : endKey}
                  onChange={(e) => handleManualDateChange('endDate', e.target.value)}
                  className="w-full px-2 py-1.5 text-[11px] rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114] font-mono-num"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-1 text-[11px] text-[#858B95]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                <span>Days with {itemLabel}</span>
              </span>
              <div className="flex items-center gap-2">
                {isFiltered && (
                  <button
                    type="button"
                    onClick={() => onChange(DEFAULT_FINANCE_CALENDAR)}
                    className="font-medium text-[#858B95] hover:text-[#17191C] dark:hover:text-[#F5F5F5]"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] font-semibold"
                >
                  Done
                </button>
              </div>
            </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
