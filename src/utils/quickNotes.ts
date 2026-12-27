export const QUICK_NOTES_STORAGE_PREFIX = 'omans_quick_notes_v1_';
export const MAX_QUICK_REMINDERS = 40;
export const MAX_REMINDER_LENGTH = 160;
export const MAX_NOTEPAD_LENGTH = 4000;

export interface QuickReminderItem {
  id: string;
  text: string;
  done: boolean;
  createdAt: string;
}

export interface QuickNotesState {
  version: 1;
  reminders: QuickReminderItem[];
  noteText: string;
  updatedAt: string;
}

export function getQuickNotesStorageKey(uid?: string | null): string {
  const safe = typeof uid === 'string' && uid.trim() ? uid.trim() : 'guest';
  return `${QUICK_NOTES_STORAGE_PREFIX}${safe}`;
}

export function createEmptyQuickNotesState(nowIso = new Date().toISOString()): QuickNotesState {
  return {
    version: 1,
    reminders: [],
    noteText: '',
    updatedAt: nowIso,
  };
}

export function parseQuickNotesState(raw: string | null | undefined): QuickNotesState {
  if (!raw || typeof raw !== 'string') {
    return createEmptyQuickNotesState();
  }
  try {
    const parsed = JSON.parse(raw) as Partial<QuickNotesState> | null;
    if (!parsed || typeof parsed !== 'object') {
      return createEmptyQuickNotesState();
    }
    const rawReminders = Array.isArray(parsed.reminders) ? parsed.reminders : [];
    const reminders: QuickReminderItem[] = rawReminders
      .filter(
        (item): item is QuickReminderItem =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof item.id === 'string' &&
              item.id.trim() &&
              typeof item.text === 'string' &&
              item.text.trim()
          )
      )
      .slice(0, MAX_QUICK_REMINDERS)
      .map((item) => ({
        id: item.id,
        text: item.text.trim().slice(0, MAX_REMINDER_LENGTH),
        done: Boolean(item.done),
        createdAt:
          typeof item.createdAt === 'string' && item.createdAt.trim()
            ? item.createdAt
            : new Date().toISOString(),
      }));

    return {
      version: 1,
      reminders,
      noteText: typeof parsed.noteText === 'string' ? parsed.noteText.slice(0, MAX_NOTEPAD_LENGTH) : '',
      updatedAt:
        typeof parsed.updatedAt === 'string' && parsed.updatedAt.trim()
          ? parsed.updatedAt
          : new Date().toISOString(),
    };
  } catch {
    return createEmptyQuickNotesState();
  }
}

export function addQuickReminder(
  state: QuickNotesState,
  rawText: string,
  id = `rem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  nowIso = new Date().toISOString()
): QuickNotesState {
  const cleaned = rawText.trim().replace(/\s+/g, ' ').slice(0, MAX_REMINDER_LENGTH);
  if (!cleaned) return state;
  const nextItem: QuickReminderItem = {
    id,
    text: cleaned,
    done: false,
    createdAt: nowIso,
  };
  return {
    ...state,
    reminders: [nextItem, ...state.reminders].slice(0, MAX_QUICK_REMINDERS),
    updatedAt: nowIso,
  };
}

export function toggleQuickReminder(
  state: QuickNotesState,
  id: string,
  nowIso = new Date().toISOString()
): QuickNotesState {
  let changed = false;
  const next = state.reminders.map((item) => {
    if (item.id !== id) return item;
    changed = true;
    return { ...item, done: !item.done };
  });
  if (!changed) return state;
  return { ...state, reminders: next, updatedAt: nowIso };
}

export function deleteQuickReminder(
  state: QuickNotesState,
  id: string,
  nowIso = new Date().toISOString()
): QuickNotesState {
  const next = state.reminders.filter((item) => item.id !== id);
  if (next.length === state.reminders.length) return state;
  return { ...state, reminders: next, updatedAt: nowIso };
}

export function clearCompletedQuickReminders(
  state: QuickNotesState,
  nowIso = new Date().toISOString()
): QuickNotesState {
  const next = state.reminders.filter((item) => !item.done);
  if (next.length === state.reminders.length) return state;
  return { ...state, reminders: next, updatedAt: nowIso };
}

export function updateQuickNoteText(
  state: QuickNotesState,
  noteText: string,
  nowIso = new Date().toISOString()
): QuickNotesState {
  const clipped = noteText.slice(0, MAX_NOTEPAD_LENGTH);
  if (clipped === state.noteText) return state;
  return { ...state, noteText: clipped, updatedAt: nowIso };
}

export function countQuickReminders(state: QuickNotesState): {
  total: number;
  pending: number;
  completed: number;
} {
  let completed = 0;
  for (const item of state.reminders) {
    if (item.done) completed += 1;
  }
  const total = state.reminders.length;
  return { total, pending: total - completed, completed };
}
