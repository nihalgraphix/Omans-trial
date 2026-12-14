import type { DateBounds } from './accounting';
import type { LedgerPeriodPreset } from './ledgerEngine';

export type FinanceCalendarPreset =
  | 'all'
  | 'today'
  | 'yesterday'
  | 'last7'
  | 'thisMonth'
  | 'prevMonth'
  | 'custom';

export interface FinanceCalendarValue {
  preset: FinanceCalendarPreset;
  /** Inclusive start date in local YYYY-MM-DD format (used when preset === 'custom'). */
  startDate: string;
  /** Inclusive end date in local YYYY-MM-DD format (used when preset === 'custom'). */
  endDate: string;
}

export const DEFAULT_FINANCE_CALENDAR: FinanceCalendarValue = {
  preset: 'all',
  startDate: '',
  endDate: '',
};

export interface CalendarGridCell {
  dateKey: string;
  day: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function toLocalDateKey(input: Date | string): string {
  if (typeof input === 'string' && DATE_KEY_PATTERN.test(input.trim())) {
    return input.trim();
  }
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseLocalDateKey(dateKey: string): Date | null {
  const match = DATE_KEY_PATTERN.exec(dateKey.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return parsed;
}

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

function endOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

export function resolveCalendarFilterBounds(
  filter: FinanceCalendarValue,
  referenceDate: Date = new Date()
): DateBounds {
  const now = new Date(referenceDate);
  switch (filter.preset) {
    case 'today':
      return { start: startOfLocalDay(now), end: endOfLocalDay(now) };
    case 'yesterday': {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      return { start: startOfLocalDay(y), end: endOfLocalDay(y) };
    }
    case 'last7': {
      const s = new Date(now);
      s.setDate(s.getDate() - 6);
      return { start: startOfLocalDay(s), end: endOfLocalDay(now) };
    }
    case 'thisMonth':
      return {
        start: new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0),
        end: endOfLocalDay(now),
      };
    case 'prevMonth':
      return {
        start: new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0),
        end: new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999),
      };
    case 'custom': {
      const startParsed = filter.startDate ? parseLocalDateKey(filter.startDate) : null;
      const endParsed = filter.endDate ? parseLocalDateKey(filter.endDate) : null;
      const start = startParsed ? startOfLocalDay(startParsed) : null;
      const end = endParsed ? endOfLocalDay(endParsed) : null;
      if (start && end && start.getTime() > end.getTime()) {
        return {
          start: startOfLocalDay(endParsed!),
          end: endOfLocalDay(startParsed!),
        };
      }
      return { start, end };
    }
    case 'all':
    default:
      return { start: null, end: null };
  }
}

export function isIsoInCalendarFilter(
  isoDate: string | undefined | null,
  filter: FinanceCalendarValue,
  referenceDate: Date = new Date()
): boolean {
  if (filter.preset === 'all') return true;
  if (!isoDate) return false;
  const bounds = resolveCalendarFilterBounds(filter, referenceDate);
  if (!bounds.start && !bounds.end) return true;
  const parsed = DATE_KEY_PATTERN.test(isoDate.trim())
    ? parseLocalDateKey(isoDate)
    : new Date(isoDate);
  if (!parsed || Number.isNaN(parsed.getTime())) return false;
  const ts = parsed.getTime();
  if (bounds.start && ts < bounds.start.getTime()) return false;
  if (bounds.end && ts > bounds.end.getTime()) return false;
  return true;
}

export function getResolvedCalendarKeyRange(
  filter: FinanceCalendarValue,
  referenceDate: Date = new Date()
): { startKey: string; endKey: string } {
  if (filter.preset === 'all') return { startKey: '', endKey: '' };
  const bounds = resolveCalendarFilterBounds(filter, referenceDate);
  return {
    startKey: bounds.start ? toLocalDateKey(bounds.start) : '',
    endKey: bounds.end ? toLocalDateKey(bounds.end) : '',
  };
}

export function selectCalendarDay(
  current: FinanceCalendarValue,
  dateKey: string,
  mode: 'single' | 'range'
): FinanceCalendarValue {
  if (!parseLocalDateKey(dateKey)) return current;
  if (mode === 'single') {
    return { preset: 'custom', startDate: dateKey, endDate: dateKey };
  }
  // Range mode: start fresh if not custom, or if a complete range already exists, or if empty
  if (
    current.preset !== 'custom' ||
    !current.startDate ||
    (current.startDate && current.endDate && current.startDate !== current.endDate)
  ) {
    return { preset: 'custom', startDate: dateKey, endDate: '' };
  }
  if (dateKey < current.startDate) {
    return { preset: 'custom', startDate: dateKey, endDate: current.startDate };
  }
  return { preset: 'custom', startDate: current.startDate, endDate: dateKey };
}

export function buildCalendarMonthGrid(
  year: number,
  monthIndex: number,
  todayDate: Date = new Date()
): CalendarGridCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const startWeekday = firstOfMonth.getDay(); // 0 = Sunday
  const todayKey = toLocalDateKey(todayDate);
  const cells: CalendarGridCell[] = [];

  // Always render 42 cells (6 rows × 7 days) for steady popover height without layout jump
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(year, monthIndex, 1 - startWeekday + i);
    const key = toLocalDateKey(cellDate);
    cells.push({
      dateKey: key,
      day: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === monthIndex,
      isToday: key === todayKey,
    });
  }
  return cells;
}

export function countRecordsByDate(isoDates: readonly (string | undefined | null)[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const iso of isoDates) {
    if (!iso) continue;
    const key = toLocalDateKey(iso);
    if (!key) continue;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

export function formatShortDateKey(dateKey: string): string {
  const parsed = parseLocalDateKey(dateKey);
  if (!parsed) return dateKey;
  return parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatCalendarFilterLabel(filter: FinanceCalendarValue): string {
  switch (filter.preset) {
    case 'all':
      return 'All Dates';
    case 'today':
      return 'Today';
    case 'yesterday':
      return 'Yesterday';
    case 'last7':
      return 'Last 7 Days';
    case 'thisMonth':
      return 'This Month';
    case 'prevMonth':
      return 'Previous Month';
    case 'custom': {
      const { startDate, endDate } = filter;
      if (startDate && endDate) {
        if (startDate === endDate) return formatShortDateKey(startDate);
        return `${formatShortDateKey(startDate)} – ${formatShortDateKey(endDate)}`;
      }
      if (startDate) return `From ${formatShortDateKey(startDate)}`;
      if (endDate) return `Until ${formatShortDateKey(endDate)}`;
      return 'Custom Date';
    }
    default:
      return 'All Dates';
  }
}

export function toLedgerPeriodArgs(
  filter: FinanceCalendarValue,
  referenceDate: Date = new Date()
): { periodPreset: LedgerPeriodPreset; customStart: string; customEnd: string } {
  if (filter.preset === 'yesterday') {
    const y = new Date(referenceDate);
    y.setDate(y.getDate() - 1);
    const key = toLocalDateKey(y);
    return { periodPreset: 'custom', customStart: key, customEnd: key };
  }
  if (filter.preset === 'custom') {
    return {
      periodPreset: 'custom',
      customStart: filter.startDate,
      customEnd: filter.endDate || filter.startDate,
    };
  }
  return {
    periodPreset: filter.preset,
    customStart: '',
    customEnd: '',
  };
}

export interface FloatingPopoverPos {
  top: number;
  left: number;
  width: number;
  placement: 'bottom' | 'top';
}

/**
 * Computes fixed viewport coordinates so the portaled calendar popover always floats
 * cleanly over all cards/tables/modals, clamping inside horizontal edges and flipping
 * above the trigger button whenever vertical space below is insufficient.
 */
export function computeFloatingPopoverPosition(
  anchor: { top: number; bottom: number; left: number; right: number },
  viewport: { width: number; height: number },
  popover: { maxWidth?: number; estimatedHeight?: number; gap?: number; margin?: number } = {}
): FloatingPopoverPos {
  const margin = popover.margin ?? 12;
  const gap = popover.gap ?? 8;
  const maxWidth = popover.maxWidth ?? 348;
  const estimatedHeight = popover.estimatedHeight ?? 440;

  const width = Math.min(maxWidth, Math.max(260, viewport.width - margin * 2));
  const rawLeft = anchor.left;
  const left = Math.max(margin, Math.min(rawLeft, viewport.width - width - margin));

  const spaceBelow = viewport.height - anchor.bottom - margin;
  const spaceAbove = anchor.top - margin;

  if (spaceBelow >= estimatedHeight || spaceBelow >= spaceAbove) {
    const maxTop = Math.max(margin, viewport.height - estimatedHeight - margin);
    return {
      top: Math.max(margin, Math.min(anchor.bottom + gap, maxTop)),
      left,
      width,
      placement: 'bottom',
    };
  }

  return {
    top: Math.max(margin, anchor.top - estimatedHeight - gap),
    left,
    width,
    placement: 'top',
  };
}
