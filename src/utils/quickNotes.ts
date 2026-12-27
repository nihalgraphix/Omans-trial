export const QUICK_NOTES_STORAGE_PREFIX = 'omans_quick_notes_v1_';
export const MAX_QUICK_REMINDERS = 80;
export const MAX_QUICK_NOTES_DOCS = 30;
export const MAX_REMINDER_LENGTH = 200;
export const MAX_NOTE_TITLE_LENGTH = 80;
export const MAX_NOTEPAD_LENGTH = 8000;

export type ReminderPriority = 'high' | 'medium' | 'low';
export type ReminderCategory = 'general' | 'stock' | 'delivery' | 'supplier' | 'followup';
export type ReminderFilter = 'all' | 'open' | 'done' | 'pinned' | 'high';
export type NoteColorTag = 'slate' | 'blue' | 'emerald' | 'amber' | 'rose';

export interface QuickReminderItem {
  id: string;
  text: string;
  done: boolean;
  priority: ReminderPriority;
  category: ReminderCategory;
  dueDate?: string;
  pinned: boolean;
  createdAt: string;
}

export interface QuickNoteDoc {
  id: string;
  title: string;
  content: string;
  category: ReminderCategory;
  color: NoteColorTag;
  pinned: boolean;
  updatedAt: string;
}

export interface QuickNotesState {
  version: 2;
  reminders: QuickReminderItem[];
  notes: QuickNoteDoc[];
  /** Kept in sync with the primary note for backwards compatibility. */
  noteText: string;
  updatedAt: string;
}

export const REMINDER_CATEGORY_OPTIONS: { id: ReminderCategory; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'stock', label: 'Stock' },
  { id: 'delivery', label: 'Delivery' },
  { id: 'supplier', label: 'Supplier' },
  { id: 'followup', label: 'Follow-up' },
];

export const REMINDER_PRIORITY_OPTIONS: { id: ReminderPriority; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Med' },
  { id: 'high', label: 'High' },
];

export const NOTE_COLOR_OPTIONS: { id: NoteColorTag; label: string; dotClass: string }[] = [
  { id: 'slate', label: 'Neutral', dotClass: 'bg-[#64748B]' },
  { id: 'blue', label: 'Blue', dotClass: 'bg-[#2563EB]' },
  { id: 'emerald', label: 'Green', dotClass: 'bg-[#10B981]' },
  { id: 'amber', label: 'Amber', dotClass: 'bg-[#F59E0B]' },
  { id: 'rose', label: 'Rose', dotClass: 'bg-[#F43F5E]' },
];

const VALID_PRIORITIES = new Set<ReminderPriority>(['high', 'medium', 'low']);
const VALID_CATEGORIES = new Set<ReminderCategory>(['general', 'stock', 'delivery', 'supplier', 'followup']);
const VALID_COLORS = new Set<NoteColorTag>(['slate', 'blue', 'emerald', 'amber', 'rose']);
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

const PRIORITY_RANK: Record<ReminderPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

export function getQuickNotesStorageKey(uid?: string | null): string {
  const safe = typeof uid === 'string' && uid.trim() ? uid.trim() : 'guest';
  return `${QUICK_NOTES_STORAGE_PREFIX}${safe}`;
}

export function getTodayDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const base = DATE_KEY_RE.test(dateKey) ? new Date(`${dateKey}T00:00:00`) : new Date();
  base.setDate(base.getDate() + days);
  return getTodayDateKey(base);
}

export function sanitizeDueDate(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return DATE_KEY_RE.test(trimmed) ? trimmed : undefined;
}

export function isReminderOverdue(item: QuickReminderItem, todayKey = getTodayDateKey()): boolean {
  if (item.done || !item.dueDate) return false;
  return item.dueDate < todayKey;
}

export function isReminderDueToday(item: QuickReminderItem, todayKey = getTodayDateKey()): boolean {
  if (item.done || !item.dueDate) return false;
  return item.dueDate === todayKey;
}

export function createEmptyQuickNotesState(nowIso = new Date().toISOString()): QuickNotesState {
  return {
    version: 2,
    reminders: [],
    notes: [],
    noteText: '',
    updatedAt: nowIso,
  };
}

export function parseQuickNotesState(raw: string | null | undefined): QuickNotesState {
  if (!raw || typeof raw !== 'string') {
    return createEmptyQuickNotesState();
  }
  try {
    const parsed = JSON.parse(raw) as Partial<QuickNotesState> & {
      reminders?: Partial<QuickReminderItem>[];
      notes?: Partial<QuickNoteDoc>[];
      noteText?: string;
    } | null;

    if (!parsed || typeof parsed !== 'object') {
      return createEmptyQuickNotesState();
    }

    const fallbackIso =
      typeof parsed.updatedAt === 'string' && parsed.updatedAt.trim()
        ? parsed.updatedAt
        : new Date().toISOString();

    const rawReminders: Array<Partial<QuickReminderItem>> = Array.isArray(parsed.reminders)
      ? parsed.reminders
      : [];
    const reminders: QuickReminderItem[] = rawReminders
      .filter(
        (item): item is Partial<QuickReminderItem> & { id: string; text: string } =>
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
      .map((item) => {
        const priority: ReminderPriority =
          item.priority && VALID_PRIORITIES.has(item.priority) ? item.priority : 'medium';
        const category: ReminderCategory =
          item.category && VALID_CATEGORIES.has(item.category) ? item.category : 'general';
        return {
          id: item.id,
          text: item.text.trim().slice(0, MAX_REMINDER_LENGTH),
          done: Boolean(item.done),
          priority,
          category,
          dueDate: sanitizeDueDate(item.dueDate),
          pinned: Boolean(item.pinned),
          createdAt:
            typeof item.createdAt === 'string' && item.createdAt.trim()
              ? item.createdAt
              : fallbackIso,
        };
      });

    const rawNotes: Array<Partial<QuickNoteDoc>> = Array.isArray(parsed.notes)
      ? parsed.notes
      : [];
    let notes: QuickNoteDoc[] = rawNotes
      .filter(
        (doc): doc is Partial<QuickNoteDoc> & { id: string } =>
          Boolean(doc && typeof doc === 'object' && typeof doc.id === 'string' && doc.id.trim())
      )
      .slice(0, MAX_QUICK_NOTES_DOCS)
      .map((doc) => ({
        id: doc.id,
        title: (typeof doc.title === 'string' ? doc.title : '').trim().slice(0, MAX_NOTE_TITLE_LENGTH) || 'Untitled note',
        content: typeof doc.content === 'string' ? doc.content.slice(0, MAX_NOTEPAD_LENGTH) : '',
        category:
          doc.category && VALID_CATEGORIES.has(doc.category) ? doc.category : 'general',
        color: doc.color && VALID_COLORS.has(doc.color) ? doc.color : 'slate',
        pinned: Boolean(doc.pinned),
        updatedAt:
          typeof doc.updatedAt === 'string' && doc.updatedAt.trim() ? doc.updatedAt : fallbackIso,
      }));

    const legacyNoteText =
      typeof parsed.noteText === 'string' ? parsed.noteText.slice(0, MAX_NOTEPAD_LENGTH) : '';

    // Seamless migration from v1 single notepad into v2 multi-note list
    if (notes.length === 0 && legacyNoteText.trim()) {
      notes = [
        {
          id: 'note_migrated_1',
          title: 'Daily Scratchpad',
          content: legacyNoteText,
          category: 'general',
          color: 'slate',
          pinned: false,
          updatedAt: fallbackIso,
        },
      ];
    }

    return {
      version: 2,
      reminders,
      notes,
      noteText: notes[0]?.content ?? legacyNoteText,
      updatedAt: fallbackIso,
    };
  } catch {
    return createEmptyQuickNotesState();
  }
}

export function addQuickReminder(
  state: QuickNotesState,
  rawText: string,
  options?: {
    id?: string;
    nowIso?: string;
    priority?: ReminderPriority;
    category?: ReminderCategory;
    dueDate?: string;
    pinned?: boolean;
  }
): QuickNotesState {
  const cleaned = rawText.trim().replace(/\s+/g, ' ').slice(0, MAX_REMINDER_LENGTH);
  if (!cleaned) return state;
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const id = options?.id ?? `rem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const nextItem: QuickReminderItem = {
    id,
    text: cleaned,
    done: false,
    priority: options?.priority ?? 'medium',
    category: options?.category ?? 'general',
    dueDate: sanitizeDueDate(options?.dueDate),
    pinned: Boolean(options?.pinned),
    createdAt: nowIso,
  };
  return {
    ...state,
    reminders: [nextItem, ...state.reminders].slice(0, MAX_QUICK_REMINDERS),
    updatedAt: nowIso,
  };
}

export function updateQuickReminder(
  state: QuickNotesState,
  id: string,
  patch: Partial<Pick<QuickReminderItem, 'text' | 'priority' | 'category' | 'dueDate' | 'pinned'>>,
  nowIso = new Date().toISOString()
): QuickNotesState {
  let changed = false;
  const next = state.reminders.map((item) => {
    if (item.id !== id) return item;
    const nextText =
      typeof patch.text === 'string'
        ? patch.text.trim().replace(/\s+/g, ' ').slice(0, MAX_REMINDER_LENGTH) || item.text
        : item.text;
    const nextPriority =
      patch.priority && VALID_PRIORITIES.has(patch.priority) ? patch.priority : item.priority;
    const nextCategory =
      patch.category && VALID_CATEGORIES.has(patch.category) ? patch.category : item.category;
    const nextDueDate =
      'dueDate' in patch ? sanitizeDueDate(patch.dueDate) : item.dueDate;
    const nextPinned =
      typeof patch.pinned === 'boolean' ? patch.pinned : item.pinned;
    changed = true;
    return {
      ...item,
      text: nextText,
      priority: nextPriority,
      category: nextCategory,
      dueDate: nextDueDate,
      pinned: nextPinned,
    };
  });
  if (!changed) return state;
  return { ...state, reminders: next, updatedAt: nowIso };
}

export function togglePinQuickReminder(
  state: QuickNotesState,
  id: string,
  nowIso = new Date().toISOString()
): QuickNotesState {
  const target = state.reminders.find((item) => item.id === id);
  if (!target) return state;
  return updateQuickReminder(state, id, { pinned: !target.pinned }, nowIso);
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

export function filterAndSortReminders(
  reminders: QuickReminderItem[],
  options: { filter?: ReminderFilter; search?: string; category?: ReminderCategory | 'all' } = {}
): QuickReminderItem[] {
  const filter = options.filter ?? 'all';
  const query = (options.search ?? '').trim().toLowerCase();
  const category = options.category ?? 'all';

  return reminders
    .filter((item) => {
      if (filter === 'open' && item.done) return false;
      if (filter === 'done' && !item.done) return false;
      if (filter === 'pinned' && !item.pinned) return false;
      if (filter === 'high' && item.priority !== 'high') return false;
      if (category !== 'all' && item.category !== category) return false;
      if (query) {
        const categoryLabel =
          REMINDER_CATEGORY_OPTIONS.find((opt) => opt.id === item.category)?.label.toLowerCase() ?? '';
        const matches =
          item.text.toLowerCase().includes(query) ||
          item.category.toLowerCase().includes(query) ||
          categoryLabel.includes(query) ||
          item.priority.toLowerCase().includes(query);
        if (!matches) return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (PRIORITY_RANK[a.priority] !== PRIORITY_RANK[b.priority]) {
        return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      }
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
        return a.dueDate < b.dueDate ? -1 : 1;
      }
      if (a.dueDate && !b.dueDate) return -1;
      if (!a.dueDate && b.dueDate) return 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
}

export function createQuickNoteDoc(
  state: QuickNotesState,
  options?: {
    id?: string;
    title?: string;
    content?: string;
    category?: ReminderCategory;
    color?: NoteColorTag;
    pinned?: boolean;
    nowIso?: string;
  }
): { state: QuickNotesState; note: QuickNoteDoc } {
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const note: QuickNoteDoc = {
    id: options?.id ?? `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: (options?.title ?? 'Untitled note').trim().slice(0, MAX_NOTE_TITLE_LENGTH) || 'Untitled note',
    content: (options?.content ?? '').slice(0, MAX_NOTEPAD_LENGTH),
    category: options?.category && VALID_CATEGORIES.has(options.category) ? options.category : 'general',
    color: options?.color && VALID_COLORS.has(options.color) ? options.color : 'slate',
    pinned: Boolean(options?.pinned),
    updatedAt: nowIso,
  };
  const nextNotes = [note, ...state.notes].slice(0, MAX_QUICK_NOTES_DOCS);
  return {
    note,
    state: {
      ...state,
      notes: nextNotes,
      noteText: nextNotes[0]?.content ?? '',
      updatedAt: nowIso,
    },
  };
}

export function updateQuickNoteDoc(
  state: QuickNotesState,
  id: string,
  patch: Partial<Pick<QuickNoteDoc, 'title' | 'content' | 'category' | 'color' | 'pinned'>>,
  nowIso = new Date().toISOString()
): QuickNotesState {
  let changed = false;
  const nextNotes = state.notes.map((doc) => {
    if (doc.id !== id) return doc;
    changed = true;
    return {
      ...doc,
      title:
        typeof patch.title === 'string'
          ? patch.title.slice(0, MAX_NOTE_TITLE_LENGTH)
          : doc.title,
      content:
        typeof patch.content === 'string'
          ? patch.content.slice(0, MAX_NOTEPAD_LENGTH)
          : doc.content,
      category:
        patch.category && VALID_CATEGORIES.has(patch.category) ? patch.category : doc.category,
      color: patch.color && VALID_COLORS.has(patch.color) ? patch.color : doc.color,
      pinned: typeof patch.pinned === 'boolean' ? patch.pinned : doc.pinned,
      updatedAt: nowIso,
    };
  });
  if (!changed) return state;
  return {
    ...state,
    notes: nextNotes,
    noteText: nextNotes[0]?.content ?? '',
    updatedAt: nowIso,
  };
}

export function togglePinQuickNoteDoc(
  state: QuickNotesState,
  id: string,
  nowIso = new Date().toISOString()
): QuickNotesState {
  const target = state.notes.find((doc) => doc.id === id);
  if (!target) return state;
  return updateQuickNoteDoc(state, id, { pinned: !target.pinned }, nowIso);
}

export function deleteQuickNoteDoc(
  state: QuickNotesState,
  id: string,
  nowIso = new Date().toISOString()
): QuickNotesState {
  const nextNotes = state.notes.filter((doc) => doc.id !== id);
  if (nextNotes.length === state.notes.length) return state;
  return {
    ...state,
    notes: nextNotes,
    noteText: nextNotes[0]?.content ?? '',
    updatedAt: nowIso,
  };
}

export interface NoteDocFilterOptions {
  search?: string;
  category?: ReminderCategory | 'all';
  color?: NoteColorTag | 'all';
  pinnedOnly?: boolean;
}

export function filterAndSortNoteDocs(
  notes: QuickNoteDoc[],
  searchOrOptions: string | NoteDocFilterOptions = ''
): QuickNoteDoc[] {
  const opts: NoteDocFilterOptions =
    typeof searchOrOptions === 'string' ? { search: searchOrOptions } : searchOrOptions;
  const query = (opts.search ?? '').trim().toLowerCase();
  const category = opts.category ?? 'all';
  const color = opts.color ?? 'all';
  const pinnedOnly = Boolean(opts.pinnedOnly);

  return notes
    .filter((doc) => {
      if (pinnedOnly && !doc.pinned) return false;
      if (category !== 'all' && doc.category !== category) return false;
      if (color !== 'all' && doc.color !== color) return false;
      if (query) {
        const categoryLabel =
          REMINDER_CATEGORY_OPTIONS.find((opt) => opt.id === doc.category)?.label.toLowerCase() ?? '';
        const matches =
          doc.title.toLowerCase().includes(query) ||
          doc.content.toLowerCase().includes(query) ||
          doc.category.toLowerCase().includes(query) ||
          categoryLabel.includes(query);
        if (!matches) return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
}

export function countNoteWordsAndChars(text: string): { words: number; chars: number } {
  const chars = text.length;
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  return { words, chars };
}

export function updateQuickNoteText(
  state: QuickNotesState,
  noteText: string,
  nowIso = new Date().toISOString()
): QuickNotesState {
  const clipped = noteText.slice(0, MAX_NOTEPAD_LENGTH);
  if (state.notes.length === 0) {
    return createQuickNoteDoc(state, { title: 'Daily Scratchpad', content: clipped, nowIso }).state;
  }
  return updateQuickNoteDoc(state, state.notes[0].id, { content: clipped }, nowIso);
}

export function countQuickReminders(
  state: QuickNotesState,
  todayKey = getTodayDateKey()
): {
  total: number;
  pending: number;
  completed: number;
  highPriority: number;
  dueToday: number;
  overdue: number;
  pinned: number;
} {
  let completed = 0;
  let highPriority = 0;
  let dueToday = 0;
  let overdue = 0;
  let pinned = 0;
  for (const item of state.reminders) {
    if (item.done) completed += 1;
    if (!item.done && item.priority === 'high') highPriority += 1;
    if (isReminderDueToday(item, todayKey)) dueToday += 1;
    if (isReminderOverdue(item, todayKey)) overdue += 1;
    if (item.pinned) pinned += 1;
  }
  const total = state.reminders.length;
  return {
    total,
    pending: total - completed,
    completed,
    highPriority,
    dueToday,
    overdue,
    pinned,
  };
}
