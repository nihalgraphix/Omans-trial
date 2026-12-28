import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysToDateKey,
  addQuickReminder,
  clearCompletedQuickReminders,
  countNoteWordsAndChars,
  countQuickReminders,
  createEmptyQuickNotesState,
  createQuickNoteDoc,
  deleteQuickNoteDoc,
  deleteQuickReminder,
  filterAndSortNoteDocs,
  filterAndSortReminders,
  getQuickNotesStorageKey,
  isReminderDueToday,
  isReminderOverdue,
  mergeQuickNotesStates,
  parseQuickNotesState,
  togglePinQuickNoteDoc,
  togglePinQuickReminder,
  toggleQuickReminder,
  updateQuickNoteDoc,
  updateQuickNoteText,
  updateQuickReminder,
} from './quickNotes';

test('getQuickNotesStorageKey isolates keys per user and defaults to guest', () => {
  assert.equal(getQuickNotesStorageKey('user_123'), 'omans_quick_notes_v1_user_123');
  assert.equal(getQuickNotesStorageKey('  '), 'omans_quick_notes_v1_guest');
  assert.equal(getQuickNotesStorageKey(null), 'omans_quick_notes_v1_guest');
});

test('parseQuickNotesState safely migrates v1 single notepad into v2 multi-note list', () => {
  const legacyRaw = JSON.stringify({
    version: 1,
    reminders: [{ id: 'r1', text: 'Check dairy', done: false, createdAt: '2026-12-01T09:00:00Z' }],
    noteText: 'Supplier call at 11am',
    updatedAt: '2026-12-01T09:00:00Z',
  });
  const migrated = parseQuickNotesState(legacyRaw);
  assert.equal(migrated.version, 2);
  assert.equal(migrated.reminders.length, 1);
  assert.equal(migrated.reminders[0].priority, 'medium');
  assert.equal(migrated.reminders[0].category, 'general');
  assert.equal(migrated.reminders[0].color, 'slate');
  assert.equal(migrated.reminders[0].pinned, false);
  assert.equal(migrated.notes.length, 1);
  assert.equal(migrated.notes[0].content, 'Supplier call at 11am');
  assert.equal(migrated.notes[0].title, 'Daily Scratchpad');
});

test('parseQuickNotesState safely handles invalid JSON and blank strings', () => {
  assert.deepEqual(parseQuickNotesState(null).reminders, []);
  assert.deepEqual(parseQuickNotesState('{bad json').notes, []);
});

test('reminders support priority, category, color tag, dueDate, pin, inline edit, and smart sorting', () => {
  const today = '2026-12-27';
  const yesterday = addDaysToDateKey(today, -1);
  const tomorrow = addDaysToDateKey(today, 1);

  let state = createEmptyQuickNotesState('2026-12-27T00:00:00Z');
  state = addQuickReminder(state, 'Restock juice', {
    id: 'r1',
    priority: 'high',
    category: 'stock',
    color: 'rose',
    dueDate: yesterday,
  });
  state = addQuickReminder(state, 'Call route driver', {
    id: 'r2',
    priority: 'low',
    category: 'delivery',
    color: 'blue',
    dueDate: tomorrow,
    pinned: true,
  });
  state = addQuickReminder(state, 'Confirm payment', {
    id: 'r3',
    priority: 'medium',
    category: 'followup',
    color: 'emerald',
    dueDate: today,
  });

  assert.equal(isReminderOverdue(state.reminders.find((r) => r.id === 'r1')!, today), true);
  assert.equal(isReminderDueToday(state.reminders.find((r) => r.id === 'r3')!, today), true);

  const sorted = filterAndSortReminders(state.reminders, { filter: 'all' });
  assert.equal(sorted[0].id, 'r2'); // Pinned first
  assert.equal(sorted[1].id, 'r1'); // High priority next
  assert.equal(sorted[2].id, 'r3');

  assert.equal(filterAndSortReminders(state.reminders, { filter: 'high' }).length, 1);
  assert.equal(filterAndSortReminders(state.reminders, { category: 'stock' }).length, 1);
  assert.equal(filterAndSortReminders(state.reminders, { color: 'rose' }).length, 1);
  assert.equal(filterAndSortReminders(state.reminders, { search: 'green' }).length, 1);
  assert.equal(filterAndSortReminders(state.reminders, { search: 'driver' }).length, 1);
  assert.equal(filterAndSortReminders(state.reminders, { search: 'follow-up' }).length, 1);
  assert.equal(filterAndSortReminders(state.reminders, { search: 'high' }).length, 1);

  state = updateQuickReminder(state, 'r3', {
    text: 'Confirm bank transfer',
    priority: 'high',
    color: 'amber',
  });
  assert.equal(state.reminders.find((r) => r.id === 'r3')?.text, 'Confirm bank transfer');
  assert.equal(state.reminders.find((r) => r.id === 'r3')?.priority, 'high');
  assert.equal(state.reminders.find((r) => r.id === 'r3')?.color, 'amber');

  state = togglePinQuickReminder(state, 'r2');
  assert.equal(state.reminders.find((r) => r.id === 'r2')?.pinned, false);

  state = toggleQuickReminder(state, 'r1');
  const counts = countQuickReminders(state, today);
  assert.equal(counts.total, 3);
  assert.equal(counts.completed, 1);
  assert.equal(counts.pending, 2);
  assert.equal(counts.highPriority, 1);
  assert.equal(counts.dueToday, 1);
  assert.equal(counts.overdue, 0);

  state = clearCompletedQuickReminders(state);
  assert.equal(state.reminders.length, 2);

  state = deleteQuickReminder(state, 'r2');
  assert.equal(state.reminders.length, 1);
});

test('multi-note scratchpad supports create, update, category, pin, structured filters, delete, and word counts', () => {
  let state = createEmptyQuickNotesState('2026-12-27T00:00:00Z');
  const created1 = createQuickNoteDoc(state, {
    id: 'n1',
    title: 'Morning route',
    content: 'Drop 10 crates at Al Noor',
    category: 'delivery',
    color: 'blue',
    nowIso: '2026-12-27T08:00:00Z',
  });
  state = created1.state;

  const created2 = createQuickNoteDoc(state, {
    id: 'n2',
    title: 'Supplier contacts',
    content: 'Fresh dairy desk 9900112233',
    category: 'supplier',
    color: 'emerald',
    nowIso: '2026-12-27T09:00:00Z',
  });
  state = created2.state;

  state = togglePinQuickNoteDoc(state, 'n1', '2026-12-27T09:05:00Z');
  const sorted = filterAndSortNoteDocs(state.notes);
  assert.equal(sorted[0].id, 'n1'); // Pinned note rises to top

  assert.equal(filterAndSortNoteDocs(state.notes, 'dairy').length, 1);
  assert.equal(filterAndSortNoteDocs(state.notes, { category: 'delivery' }).length, 1);
  assert.equal(filterAndSortNoteDocs(state.notes, { color: 'emerald' }).length, 1);
  assert.equal(filterAndSortNoteDocs(state.notes, { pinnedOnly: true }).length, 1);
  assert.equal(filterAndSortNoteDocs(state.notes, { search: 'supplier', category: 'delivery' }).length, 0);

  state = updateQuickNoteDoc(state, 'n2', { title: 'Dairy Contacts', category: 'stock', color: 'amber' });
  assert.equal(state.notes.find((n) => n.id === 'n2')?.title, 'Dairy Contacts');
  assert.equal(state.notes.find((n) => n.id === 'n2')?.category, 'stock');
  assert.equal(state.notes.find((n) => n.id === 'n2')?.color, 'amber');

  assert.deepEqual(countNoteWordsAndChars('Hello  world\noman'), { words: 3, chars: 17 });

  const migrated = parseQuickNotesState(
    JSON.stringify({
      version: 2,
      reminders: [],
      notes: [{ id: 'old1', title: 'Legacy Note', content: 'abc', color: 'slate', pinned: false, updatedAt: '2026-12-01T00:00:00Z' }],
    })
  );
  assert.equal(migrated.notes[0].category, 'general');

  state = deleteQuickNoteDoc(state, 'n1');
  assert.equal(state.notes.length, 1);

  state = updateQuickNoteText(state, 'Updated note body');
  assert.equal(state.notes[0].content, 'Updated note body');
});

test('mergeQuickNotesStates merges guest notes into signed-in notes without duplicates', () => {
  let account = createEmptyQuickNotesState('2026-12-27T08:00:00Z');
  account = addQuickReminder(account, 'Account task', { id: 'r-shared', priority: 'high' });
  account = createQuickNoteDoc(account, {
    id: 'n-blank',
    title: 'Daily Scratchpad',
    content: '',
    nowIso: '2026-12-27T08:00:00Z',
  }).state;

  let guest = createEmptyQuickNotesState('2026-12-27T08:05:00Z');
  guest = addQuickReminder(guest, 'Account task duplicate', { id: 'r-shared', priority: 'low' });
  guest = addQuickReminder(guest, 'Guest task', { id: 'r-guest', priority: 'medium', pinned: true });
  guest = createQuickNoteDoc(guest, {
    id: 'n-guest',
    title: 'Counter Memo',
    content: 'Check rice stock tomorrow',
    category: 'stock',
    color: 'blue',
    nowIso: '2026-12-27T08:05:00Z',
  }).state;

  const merged = mergeQuickNotesStates(account, guest, '2026-12-27T08:10:00Z');
  assert.equal(merged.reminders.length, 2);
  assert.equal(merged.reminders.find((r) => r.id === 'r-shared')?.priority, 'high');
  assert.equal(merged.reminders.find((r) => r.id === 'r-guest')?.text, 'Guest task');
  assert.equal(merged.notes.length, 1);
  assert.equal(merged.notes[0].id, 'n-guest');
});
