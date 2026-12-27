import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addQuickReminder,
  clearCompletedQuickReminders,
  countQuickReminders,
  createEmptyQuickNotesState,
  deleteQuickReminder,
  getQuickNotesStorageKey,
  MAX_NOTEPAD_LENGTH,
  MAX_QUICK_REMINDERS,
  parseQuickNotesState,
  toggleQuickReminder,
  updateQuickNoteText,
} from './quickNotes';

test('getQuickNotesStorageKey isolates keys per user and falls back to guest', () => {
  assert.equal(getQuickNotesStorageKey('uid-123'), 'omans_quick_notes_v1_uid-123');
  assert.equal(getQuickNotesStorageKey(''), 'omans_quick_notes_v1_guest');
  assert.equal(getQuickNotesStorageKey(null), 'omans_quick_notes_v1_guest');
});

test('parseQuickNotesState handles invalid JSON and sanitizes reminders', () => {
  const empty = parseQuickNotesState('{not-json');
  assert.deepEqual(empty.reminders, []);
  assert.equal(empty.noteText, '');

  const parsed = parseQuickNotesState(
    JSON.stringify({
      version: 1,
      reminders: [
        { id: 'r1', text: '  Follow up invoice  ', done: 1, createdAt: '2026-01-01T00:00:00.000Z' },
        { id: '', text: 'Invalid missing id', done: false },
        { id: 'r2', text: '   ', done: false },
      ],
      noteText: 'x'.repeat(MAX_NOTEPAD_LENGTH + 50),
    })
  );
  assert.equal(parsed.reminders.length, 1);
  assert.equal(parsed.reminders[0].text, 'Follow up invoice');
  assert.equal(parsed.reminders[0].done, true);
  assert.equal(parsed.noteText.length, MAX_NOTEPAD_LENGTH);
});

test('reminder lifecycle: add, toggle, count, clearCompleted, delete', () => {
  let state = createEmptyQuickNotesState('2026-01-01T08:00:00.000Z');
  state = addQuickReminder(state, '   ', 'skip');
  assert.equal(state.reminders.length, 0);

  state = addQuickReminder(state, 'Call distributor about flour', 'a1', '2026-01-01T08:01:00.000Z');
  state = addQuickReminder(state, 'Restock sparkling water', 'a2', '2026-01-01T08:02:00.000Z');
  assert.equal(state.reminders[0].id, 'a2');
  assert.deepEqual(countQuickReminders(state), { total: 2, pending: 2, completed: 0 });

  state = toggleQuickReminder(state, 'a1', '2026-01-01T08:03:00.000Z');
  assert.deepEqual(countQuickReminders(state), { total: 2, pending: 1, completed: 1 });

  state = clearCompletedQuickReminders(state, '2026-01-01T08:04:00.000Z');
  assert.equal(state.reminders.length, 1);
  assert.equal(state.reminders[0].id, 'a2');

  state = deleteQuickReminder(state, 'a2', '2026-01-01T08:05:00.000Z');
  assert.equal(state.reminders.length, 0);
});

test('addQuickReminder caps list length and updateQuickNoteText clips length', () => {
  let state = createEmptyQuickNotesState();
  for (let i = 0; i < MAX_QUICK_REMINDERS + 10; i += 1) {
    state = addQuickReminder(state, `Item ${i}`, `id_${i}`);
  }
  assert.equal(state.reminders.length, MAX_QUICK_REMINDERS);

  const updated = updateQuickNoteText(state, 'a'.repeat(MAX_NOTEPAD_LENGTH + 20));
  assert.equal(updated.noteText.length, MAX_NOTEPAD_LENGTH);
});
