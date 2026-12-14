import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCalendarMonthGrid,
  countRecordsByDate,
  DEFAULT_FINANCE_CALENDAR,
  formatCalendarFilterLabel,
  isIsoInCalendarFilter,
  parseLocalDateKey,
  resolveCalendarFilterBounds,
  selectCalendarDay,
  toLedgerPeriodArgs,
  toLocalDateKey,
} from './financeCalendar.ts';

test('parseLocalDateKey parses YYYY-MM-DD in local time without UTC day shift', () => {
  const parsed = parseLocalDateKey('2026-12-14');
  assert.ok(parsed);
  assert.equal(parsed.getFullYear(), 2026);
  assert.equal(parsed.getMonth(), 11);
  assert.equal(parsed.getDate(), 14);
  assert.equal(toLocalDateKey(parsed), '2026-12-14');
  assert.equal(parseLocalDateKey('2026-02-30'), null);
  assert.equal(parseLocalDateKey('invalid'), null);
});

test('selectCalendarDay supports single-day and auto-swapping range selection', () => {
  const single = selectCalendarDay(DEFAULT_FINANCE_CALENDAR, '2026-12-10', 'single');
  assert.deepEqual(single, {
    preset: 'custom',
    startDate: '2026-12-10',
    endDate: '2026-12-10',
  });

  const rangeStart = selectCalendarDay(DEFAULT_FINANCE_CALENDAR, '2026-12-14', 'range');
  assert.deepEqual(rangeStart, {
    preset: 'custom',
    startDate: '2026-12-14',
    endDate: '',
  });

  // Picking an earlier end date automatically orders start <= end
  const swapped = selectCalendarDay(rangeStart, '2026-12-05', 'range');
  assert.deepEqual(swapped, {
    preset: 'custom',
    startDate: '2026-12-05',
    endDate: '2026-12-14',
  });

  // Picking again starts a fresh range
  const restarted = selectCalendarDay(swapped, '2026-12-20', 'range');
  assert.deepEqual(restarted, {
    preset: 'custom',
    startDate: '2026-12-20',
    endDate: '',
  });
});

test('isIsoInCalendarFilter accurately filters presets and custom dates', () => {
  const ref = new Date(2026, 11, 14, 15, 30, 0); // Dec 14, 2026 15:30 local
  const todayIso = new Date(2026, 11, 14, 9, 0, 0).toISOString();
  const yesterdayIso = new Date(2026, 11, 13, 22, 0, 0).toISOString();
  const prevMonthIso = new Date(2026, 10, 20, 10, 0, 0).toISOString();

  assert.equal(isIsoInCalendarFilter(todayIso, { preset: 'today', startDate: '', endDate: '' }, ref), true);
  assert.equal(isIsoInCalendarFilter(yesterdayIso, { preset: 'today', startDate: '', endDate: '' }, ref), false);
  assert.equal(isIsoInCalendarFilter(yesterdayIso, { preset: 'yesterday', startDate: '', endDate: '' }, ref), true);
  assert.equal(isIsoInCalendarFilter(prevMonthIso, { preset: 'prevMonth', startDate: '', endDate: '' }, ref), true);
  assert.equal(isIsoInCalendarFilter(todayIso, { preset: 'prevMonth', startDate: '', endDate: '' }, ref), false);

  const customSingle = { preset: 'custom' as const, startDate: '2026-12-13', endDate: '2026-12-13' };
  assert.equal(isIsoInCalendarFilter(yesterdayIso, customSingle, ref), true);
  assert.equal(isIsoInCalendarFilter(todayIso, customSingle, ref), false);

  // Reversed custom bounds still resolve cleanly
  const reversedBounds = resolveCalendarFilterBounds({
    preset: 'custom',
    startDate: '2026-12-14',
    endDate: '2026-12-10',
  });
  assert.ok(reversedBounds.start && reversedBounds.end);
  assert.ok(reversedBounds.start.getTime() < reversedBounds.end.getTime());
});

test('buildCalendarMonthGrid returns 42 cells with accurate month membership and today flag', () => {
  const ref = new Date(2026, 11, 14, 12, 0, 0); // Dec 2026
  const cells = buildCalendarMonthGrid(2026, 11, ref);
  assert.equal(cells.length, 42);
  const inMonth = cells.filter((c) => c.inCurrentMonth);
  assert.equal(inMonth.length, 31);
  const todayCells = cells.filter((c) => c.isToday);
  assert.equal(todayCells.length, 1);
  assert.equal(todayCells[0].dateKey, '2026-12-14');
});

test('countRecordsByDate aggregates activity counts and toLedgerPeriodArgs maps yesterday cleanly', () => {
  const ref = new Date(2026, 11, 14, 12, 0, 0);
  const counts = countRecordsByDate([
    new Date(2026, 11, 14, 8, 0, 0).toISOString(),
    new Date(2026, 11, 14, 18, 0, 0).toISOString(),
    new Date(2026, 11, 10, 11, 0, 0).toISOString(),
    undefined,
  ]);
  assert.equal(counts['2026-12-14'], 2);
  assert.equal(counts['2026-12-10'], 1);

  assert.deepEqual(toLedgerPeriodArgs({ preset: 'yesterday', startDate: '', endDate: '' }, ref), {
    periodPreset: 'custom',
    customStart: '2026-12-13',
    customEnd: '2026-12-13',
  });

  assert.equal(formatCalendarFilterLabel(DEFAULT_FINANCE_CALENDAR), 'All Dates');
});

test('computeFloatingPopoverPosition clamps horizontally and flips above when bottom space is tight', async () => {
  const { computeFloatingPopoverPosition } = await import('./financeCalendar.ts');

  // Normal placement below anchor
  const bottomPos = computeFloatingPopoverPosition(
    { top: 100, bottom: 140, left: 40, right: 200 },
    { width: 1280, height: 800 },
    { maxWidth: 348, estimatedHeight: 420 }
  );
  assert.equal(bottomPos.placement, 'bottom');
  assert.equal(bottomPos.left, 40);
  assert.equal(bottomPos.top, 148);
  assert.equal(bottomPos.width, 348);

  // Near bottom edge -> flips above trigger
  const topFlip = computeFloatingPopoverPosition(
    { top: 680, bottom: 720, left: 100, right: 260 },
    { width: 1280, height: 800 },
    { maxWidth: 348, estimatedHeight: 420 }
  );
  assert.equal(topFlip.placement, 'top');
  assert.ok(topFlip.top < 680);

  // Near right edge on narrow mobile -> clamps left inside viewport margin
  const clamped = computeFloatingPopoverPosition(
    { top: 80, bottom: 120, left: 320, right: 380 },
    { width: 390, height: 844 },
    { maxWidth: 348, estimatedHeight: 420, margin: 12 }
  );
  assert.ok(clamped.left >= 12);
  assert.ok(clamped.left + clamped.width <= 390 - 12);
});
