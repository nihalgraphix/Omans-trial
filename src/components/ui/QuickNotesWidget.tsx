import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Calendar,
  Check,
  Copy,
  Download,
  Edit3,
  FileText,
  NotebookPen,
  Pin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  addDaysToDateKey,
  addQuickReminder,
  clearCompletedQuickReminders,
  countNoteWordsAndChars,
  countQuickReminders,
  createQuickNoteDoc,
  deleteQuickNoteDoc,
  deleteQuickReminder,
  filterAndSortNoteDocs,
  filterAndSortReminders,
  getNoteColorOption,
  getQuickNotesStorageKey,
  getTodayDateKey,
  isReminderDueToday,
  isReminderOverdue,
  MAX_NOTE_TITLE_LENGTH,
  MAX_NOTEPAD_LENGTH,
  MAX_REMINDER_LENGTH,
  mergeQuickNotesStates,
  NOTE_COLOR_OPTIONS,
  parseQuickNotesState,
  REMINDER_CATEGORY_OPTIONS,
  REMINDER_PRIORITY_OPTIONS,
  togglePinQuickNoteDoc,
  togglePinQuickReminder,
  toggleQuickReminder,
  updateQuickNoteDoc,
  updateQuickReminder,
  type NoteColorTag,
  type QuickNotesState,
  type ReminderCategory,
  type ReminderFilter,
  type ReminderPriority,
} from '../../utils/quickNotes';
import { LIQUID_EASE, LIQUID_GLASS_SPRING, LIQUID_SPRING } from '../../utils/liquidMotion';
import {
  clearSelection,
  getSelectedVisibleIds,
  getSelectionState,
  pruneSelection,
  toggleSelectAllVisible,
  toggleSelectionId,
} from '../../utils/bulkSelection';
import { BentoTile, LiquidSegmentedControl } from './LiquidBento';
import { BulkActionBar, SelectToggleButton, SelectionCheckbox } from './BulkActionBar';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { AnimatedSelect } from './AnimatedSelect';
import { handleLandscapeRailWheel } from '../../utils/scrollRail';

type QuickNotesTab = 'reminders' | 'notepad';

function readStoredNotes(storageKey: string): QuickNotesState {
  if (typeof window === 'undefined') {
    return parseQuickNotesState(null);
  }
  try {
    return parseQuickNotesState(window.localStorage.getItem(storageKey));
  } catch {
    return parseQuickNotesState(null);
  }
}

function getPriorityBadgeClass(priority: ReminderPriority): string {
  switch (priority) {
    case 'high':
      return 'bg-[#FEE2E2] dark:bg-red-500/15 text-[#B91C1C] dark:text-red-300';
    case 'low':
      return 'bg-[#E8EAEE] dark:bg-white/10 text-[#4B5563] dark:text-[#D1D5DB]';
    default:
      return 'bg-[#FEF3D1] dark:bg-amber-500/15 text-[#92400E] dark:text-amber-300';
  }
}

function getColorDotClass(color: NoteColorTag): string {
  return getNoteColorOption(color).dotClass;
}

function formatDueLabel(dueDate: string, todayKey: string): string {
  if (dueDate === todayKey) return 'Today';
  if (dueDate === addDaysToDateKey(todayKey, 1)) return 'Tomorrow';
  if (dueDate === addDaysToDateKey(todayKey, -1)) return 'Yesterday';
  const parsed = new Date(`${dueDate}T00:00:00`);
  return parsed.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function QuickNotesWidget({
  userId,
  className = '',
  showSummaryTiles = false,
}: {
  userId?: string | null;
  className?: string;
  showSummaryTiles?: boolean;
}) {
  const storageKey = useMemo(() => getQuickNotesStorageKey(userId), [userId]);
  const [state, setState] = useState<QuickNotesState>(() => readStoredNotes(storageKey));
  const [tab, setTab] = useState<QuickNotesTab>('reminders');

  // Task composer state
  const [draft, setDraft] = useState('');
  const [draftPriority, setDraftPriority] = useState<ReminderPriority>('medium');
  const [draftCategory, setDraftCategory] = useState<ReminderCategory>('general');
  const [draftDueDate, setDraftDueDate] = useState('');
  const [draftColor, setDraftColor] = useState<NoteColorTag>('slate');
  const [draftPinned, setDraftPinned] = useState(false);
  const [showComposerMeta, setShowComposerMeta] = useState(false);

  // Task filters & inline editing
  const [taskFilter, setTaskFilter] = useState<ReminderFilter>('all');
  const [taskCategoryFilter, setTaskCategoryFilter] = useState<ReminderCategory | 'all'>('all');
  const [taskColorFilter, setTaskColorFilter] = useState<NoteColorTag | 'all'>('all');
  const [taskSearch, setTaskSearch] = useState('');
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editingTaskText, setEditingTaskText] = useState('');
  const [editingTaskPriority, setEditingTaskPriority] = useState<ReminderPriority>('medium');
  const [editingTaskCategory, setEditingTaskCategory] = useState<ReminderCategory>('general');
  const [editingTaskColor, setEditingTaskColor] = useState<NoteColorTag>('slate');
  const [editingTaskDueDate, setEditingTaskDueDate] = useState('');
  const [editingTaskPinned, setEditingTaskPinned] = useState(false);

  // Multi-note state & filters
  const [noteSearch, setNoteSearch] = useState('');
  const [noteCategoryFilter, setNoteCategoryFilter] = useState<ReminderCategory | 'all'>('all');
  const [noteColorFilter, setNoteColorFilter] = useState<NoteColorTag | 'all'>('all');
  const [notePinnedOnly, setNotePinnedOnly] = useState(false);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(() => {
    const initial = readStoredNotes(getQuickNotesStorageKey(userId));
    return initial.notes[0]?.id ?? null;
  });
  const [copiedStamp, setCopiedStamp] = useState<number | null>(null);
  const [savedStamp, setSavedStamp] = useState<number | null>(null);

  // Multi-select & two-step delete confirmation state
  const [taskSelectMode, setTaskSelectMode] = useState(false);
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(() => clearSelection());
  const [noteSelectMode, setNoteSelectMode] = useState(false);
  const [selectedNoteIds, setSelectedNoteIds] = useState<Set<string>>(() => clearSelection());
  const [pendingDelete, setPendingDelete] = useState<
    | { kind: 'single-task'; id: string; label: string }
    | { kind: 'bulk-tasks'; ids: string[]; labels: string[] }
    | { kind: 'completed-tasks'; count: number; labels: string[] }
    | { kind: 'single-note'; id: string; label: string }
    | { kind: 'bulk-notes'; ids: string[]; labels: string[] }
    | { kind: 'all-notes'; count: number; labels: string[] }
    | null
  >(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const noteEditorRef = useRef<HTMLDivElement | null>(null);
  const noteTitleInputRef = useRef<HTMLInputElement | null>(null);
  const noteBodyRef = useRef<HTMLTextAreaElement | null>(null);
  const loadedKeyRef = useRef<string>(storageKey);
  const todayKey = useMemo(() => getTodayDateKey(), []);

  useEffect(() => {
    if (loadedKeyRef.current !== storageKey) {
      const prevKey = loadedKeyRef.current;
      loadedKeyRef.current = storageKey;
      const guestKey = getQuickNotesStorageKey(null);
      let loaded = readStoredNotes(storageKey);
      if (prevKey === guestKey && storageKey !== guestKey) {
        const guestState = readStoredNotes(guestKey);
        if (
          guestState.reminders.length > 0 ||
          guestState.notes.some(
            (n) => n.title.trim() !== 'Daily Scratchpad' || n.content.trim().length > 0
          )
        ) {
          loaded = mergeQuickNotesStates(loaded, guestState);
        }
      }
      setState(loaded);
      setActiveNoteId(loaded.notes[0]?.id ?? null);
      setDraft('');
      setEditingTaskId(null);
    }
  }, [storageKey]);

  useEffect(() => {
    if (loadedKeyRef.current !== storageKey || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }, [storageKey, state]);

  useEffect(() => {
    if (savedStamp === null) return;
    const timer = window.setTimeout(() => setSavedStamp(null), 1800);
    return () => window.clearTimeout(timer);
  }, [savedStamp]);

  useEffect(() => {
    if (copiedStamp === null) return;
    const timer = window.setTimeout(() => setCopiedStamp(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copiedStamp]);

  const counts = useMemo(() => countQuickReminders(state, todayKey), [state, todayKey]);
  const completionPct = counts.total > 0 ? Math.round((counts.completed / counts.total) * 100) : 0;

  const visibleTasks = useMemo(
    () =>
      filterAndSortReminders(state.reminders, {
        filter: taskFilter,
        category: taskCategoryFilter,
        color: taskColorFilter,
        search: taskSearch,
      }),
    [state.reminders, taskFilter, taskCategoryFilter, taskColorFilter, taskSearch]
  );

  const pinnedVisibleTasks = useMemo(
    () => visibleTasks.filter((item) => item.pinned),
    [visibleTasks]
  );
  const unpinnedVisibleTasks = useMemo(
    () => visibleTasks.filter((item) => !item.pinned),
    [visibleTasks]
  );
  const hasActiveTaskFilters =
    taskFilter !== 'all' ||
    taskCategoryFilter !== 'all' ||
    taskColorFilter !== 'all' ||
    taskSearch.trim().length > 0;

  const visibleNotes = useMemo(
    () =>
      filterAndSortNoteDocs(state.notes, {
        search: noteSearch,
        category: noteCategoryFilter,
        color: noteColorFilter,
        pinnedOnly: notePinnedOnly,
      }),
    [state.notes, noteSearch, noteCategoryFilter, noteColorFilter, notePinnedOnly]
  );

  const pinnedNotesCount = useMemo(
    () => state.notes.filter((doc) => doc.pinned).length,
    [state.notes]
  );
  const pinnedVisibleNotes = useMemo(
    () => visibleNotes.filter((doc) => doc.pinned),
    [visibleNotes]
  );
  const unpinnedVisibleNotes = useMemo(
    () => visibleNotes.filter((doc) => !doc.pinned),
    [visibleNotes]
  );
  const hasActiveNoteFilters =
    noteSearch.trim().length > 0 ||
    noteCategoryFilter !== 'all' ||
    noteColorFilter !== 'all' ||
    notePinnedOnly;

  const activeNote = useMemo(() => {
    if (activeNoteId) {
      const found = state.notes.find((doc) => doc.id === activeNoteId);
      if (found) return found;
    }
    return visibleNotes[0] ?? state.notes[0] ?? null;
  }, [activeNoteId, state.notes, visibleNotes]);

  const activeNoteStats = useMemo(
    () => countNoteWordsAndChars(activeNote?.content ?? ''),
    [activeNote?.content]
  );

  const visibleTaskIds = useMemo(() => visibleTasks.map((t) => t.id), [visibleTasks]);
  const visibleNoteIds = useMemo(() => visibleNotes.map((n) => n.id), [visibleNotes]);
  const taskSelection = useMemo(
    () => getSelectionState(selectedTaskIds, visibleTaskIds),
    [selectedTaskIds, visibleTaskIds]
  );
  const noteSelection = useMemo(
    () => getSelectionState(selectedNoteIds, visibleNoteIds),
    [selectedNoteIds, visibleNoteIds]
  );

  useEffect(() => {
    setSelectedTaskIds((prev) => pruneSelection(prev, state.reminders.map((r) => r.id)));
  }, [state.reminders]);

  useEffect(() => {
    setSelectedNoteIds((prev) => pruneSelection(prev, state.notes.map((n) => n.id)));
  }, [state.notes]);

  useEffect(() => {
    if (visibleTasks.length === 0) setTaskSelectMode(false);
  }, [visibleTasks.length]);

  useEffect(() => {
    if (visibleNotes.length === 0) setNoteSelectMode(false);
  }, [visibleNotes.length]);

  const resetTaskFilters = () => {
    setTaskFilter('all');
    setTaskCategoryFilter('all');
    setTaskColorFilter('all');
    setTaskSearch('');
  };

  const resetNoteFilters = () => {
    setNoteSearch('');
    setNoteCategoryFilter('all');
    setNoteColorFilter('all');
    setNotePinnedOnly(false);
  };

  const handleAddReminder = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) {
      inputRef.current?.focus();
      return;
    }
    setState((prev) =>
      addQuickReminder(prev, trimmed, {
        priority: draftPriority,
        category: draftCategory,
        color: draftColor,
        dueDate: draftDueDate || undefined,
        pinned: draftPinned,
      })
    );
    setDraft('');
    setDraftColor('slate');
    setDraftPinned(false);
    setSavedStamp(Date.now());
  };

  const handleStartEditTask = (item: {
    id: string;
    text: string;
    priority: ReminderPriority;
    category: ReminderCategory;
    color: NoteColorTag;
    dueDate?: string;
    pinned: boolean;
  }) => {
    setEditingTaskId(item.id);
    setEditingTaskText(item.text);
    setEditingTaskPriority(item.priority);
    setEditingTaskCategory(item.category);
    setEditingTaskColor(item.color);
    setEditingTaskDueDate(item.dueDate ?? '');
    setEditingTaskPinned(item.pinned);
  };

  const handleCancelEditTask = () => {
    setEditingTaskId(null);
    setEditingTaskText('');
  };

  const handleCommitEditTask = () => {
    if (!editingTaskId) return;
    const trimmed = editingTaskText.trim();
    if (trimmed) {
      setState((prev) =>
        updateQuickReminder(prev, editingTaskId, {
          text: trimmed,
          priority: editingTaskPriority,
          category: editingTaskCategory,
          color: editingTaskColor,
          dueDate: editingTaskDueDate || undefined,
          pinned: editingTaskPinned,
        })
      );
      setSavedStamp(Date.now());
    }
    setEditingTaskId(null);
    setEditingTaskText('');
  };

  const focusNoteEditor = (target: 'title' | 'body' = 'body') => {
    window.setTimeout(() => {
      noteEditorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      const el = target === 'title' ? noteTitleInputRef.current : noteBodyRef.current;
      if (el) {
        el.focus();
        const len = el.value.length;
        el.setSelectionRange?.(len, len);
      }
    }, 60);
  };

  const handleCreateNote = () => {
    const result = createQuickNoteDoc(state, {
      title: `Note ${state.notes.length + 1}`,
      content: '',
      category: noteCategoryFilter !== 'all' ? noteCategoryFilter : 'general',
      color: noteColorFilter !== 'all' ? noteColorFilter : 'blue',
      pinned: notePinnedOnly,
    });
    setState(result.state);
    setActiveNoteId(result.note.id);
    setTab('notepad');
    setSavedStamp(Date.now());
    focusNoteEditor('title');
  };

  const handleEditNoteCard = (id: string) => {
    setActiveNoteId(id);
    setTab('notepad');
    focusNoteEditor('body');
  };

  const handleCopyActiveNote = async () => {
    if (!activeNote) return;
    try {
      await navigator.clipboard.writeText(`${activeNote.title}\n\n${activeNote.content}`.trim());
      setCopiedStamp(Date.now());
    } catch {
      // Ignore clipboard permission denial
    }
  };

  const handleExportActiveNote = () => {
    if (!activeNote) return;
    const blob = new Blob([`${activeNote.title}\n\n${activeNote.content}`], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const slug = activeNote.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'note';
    link.download = `${slug}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteNote = (id: string) => {
    const next = deleteQuickNoteDoc(state, id);
    setState(next);
    if (activeNoteId === id) {
      const nextVisible = filterAndSortNoteDocs(next.notes, {
        search: noteSearch,
        category: noteCategoryFilter,
        color: noteColorFilter,
        pinnedOnly: notePinnedOnly,
      });
      setActiveNoteId(nextVisible[0]?.id ?? next.notes[0]?.id ?? null);
    }
    setSavedStamp(Date.now());
  };

  const handleDeleteNotesBatch = (ids: string[]) => {
    const idSet = new Set(ids);
    setState((prev) => {
      let next = prev;
      for (const id of ids) {
        next = deleteQuickNoteDoc(next, id);
      }
      return next;
    });
    setSelectedNoteIds((prev) => {
      const next = new Set(prev);
      for (const id of idSet) next.delete(id);
      return next;
    });
    setNoteSelectMode(false);
    if (activeNoteId && idSet.has(activeNoteId)) {
      const remaining = state.notes.filter((doc) => !idSet.has(doc.id));
      setActiveNoteId(remaining[0]?.id ?? null);
    }
    setSavedStamp(Date.now());
  };

  const handleDeleteTasksBatch = (ids: string[]) => {
    const idSet = new Set(ids);
    setState((prev) => {
      let next = prev;
      for (const id of ids) {
        next = deleteQuickReminder(next, id);
      }
      return next;
    });
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      for (const id of idSet) next.delete(id);
      return next;
    });
    setTaskSelectMode(false);
    setSavedStamp(Date.now());
  };

  const handleDeleteAllNotes = () => {
    setState((prev) => ({
      ...prev,
      notes: [],
      noteText: '',
      updatedAt: new Date().toISOString(),
    }));
    setSelectedNoteIds(clearSelection());
    setNoteSelectMode(false);
    setActiveNoteId(null);
    setSavedStamp(Date.now());
  };

  const requestBulkDeleteTasks = () => {
    const ids = getSelectedVisibleIds(selectedTaskIds, visibleTaskIds);
    const targetIds = ids.length > 0 ? ids : Array.from(selectedTaskIds);
    if (targetIds.length === 0) return;
    const labelMap = new Map(state.reminders.map((r) => [r.id, r.text]));
    setPendingDelete({
      kind: 'bulk-tasks',
      ids: targetIds,
      labels: targetIds.map((id) => labelMap.get(id) || 'Reminder'),
    });
  };

  const requestBulkDeleteNotes = () => {
    const ids = getSelectedVisibleIds(selectedNoteIds, visibleNoteIds);
    const targetIds = ids.length > 0 ? ids : Array.from(selectedNoteIds);
    if (targetIds.length === 0) return;
    const labelMap = new Map(state.notes.map((n) => [n.id, n.title || 'Untitled note']));
    setPendingDelete({
      kind: 'bulk-notes',
      ids: targetIds,
      labels: targetIds.map((id) => labelMap.get(id) || 'Untitled note'),
    });
  };

  return (
    <div className={`space-y-4 ${className}`}>
      {showSummaryTiles && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <BentoTile
            icon={<Check className="w-4 h-4" />}
            title="Open tasks"
            value={String(counts.pending)}
            subtext={`${counts.completed} of ${counts.total} done`}
            tag={counts.pending === 0 && counts.total > 0 ? 'All done' : `${completionPct}%`}
            tagTone={counts.pending === 0 && counts.total > 0 ? 'positive' : 'neutral'}
            onClick={() => {
              setTab('reminders');
              setTaskFilter(counts.pending > 0 ? 'open' : 'all');
            }}
          />
          <BentoTile
            icon={<AlertCircle className="w-4 h-4" />}
            title="High priority"
            value={String(counts.highPriority)}
            subtext={counts.pinned > 0 ? `${counts.pinned} pinned` : 'Urgent items'}
            tag={counts.highPriority > 0 ? 'Focus' : 'OK'}
            tagTone={counts.highPriority > 0 ? 'warning' : 'positive'}
            onClick={() => {
              setTab('reminders');
              setTaskFilter('high');
            }}
          />
          <BentoTile
            icon={<Calendar className="w-4 h-4" />}
            title="Due today"
            value={String(counts.dueToday)}
            subtext={counts.overdue > 0 ? `${counts.overdue} overdue` : 'On schedule'}
            tag={counts.overdue > 0 ? 'Overdue' : 'OK'}
            tagTone={counts.overdue > 0 ? 'warning' : 'positive'}
            onClick={() => {
              setTab('reminders');
              setTaskFilter('open');
            }}
          />
          <BentoTile
            icon={<FileText className="w-4 h-4" />}
            title="Saved notes"
            value={String(state.notes.length)}
            subtext="Auto-saved on device"
            tag="Notes"
            tagTone="accent"
            onClick={() => setTab('notepad')}
          />
        </div>
      )}

      <section
        aria-label="Quick Notes and Daily Reminders"
        className="rounded-[26px] bg-[#EAECEF] dark:bg-[#1C1F26] border border-[#DFE3E8] dark:border-white/[0.08] shadow-[0_6px_24px_-14px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.62)] dark:shadow-[0_12px_28px_-14px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.06)] p-4 sm:p-6 space-y-4"
      >
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-full bg-white dark:bg-[#232730] text-[#0B0B0D] dark:text-white flex items-center justify-center shrink-0 shadow-[0_2px_6px_rgba(15,23,42,0.06)]">
              <NotebookPen className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-[15.5px] font-bold tracking-tight text-[#0B0B0D] dark:text-white truncate">
                  {tab === 'reminders' ? 'Daily Reminders' : 'Notes Workspace'}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-white dark:bg-[#232730] text-[10.5px] font-semibold font-mono-num text-[#525866] dark:text-[#D1D5DB] shadow-[0_1px_4px_rgba(15,23,42,0.05)] whitespace-nowrap">
                  {tab === 'reminders'
                    ? `${counts.pending} open`
                    : `${state.notes.length} note${state.notes.length === 1 ? '' : 's'}`}
                </span>
              </div>
              <p className="text-[11.5px] text-[#7A818D] dark:text-[#9CA3AF] truncate">
                {savedStamp ? 'Saved on this device' : 'Priorities, due dates, pins & multi-note scratchpad'}
              </p>
            </div>
          </div>

          <div
            data-lenis-prevent
            onWheel={handleLandscapeRailWheel}
            className="landscape-scroll-rail max-w-full min-w-0 overflow-x-auto -mx-1 px-1"
          >
            <LiquidSegmentedControl<QuickNotesTab>
              value={tab}
              onChange={setTab}
              options={[
                { id: 'reminders', label: counts.total > 0 ? `Tasks (${counts.pending})` : 'Tasks' },
                { id: 'notepad', label: state.notes.length > 0 ? `Notes (${state.notes.length})` : 'Notes' },
              ]}
            />
          </div>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {tab === 'reminders' ? (
            <motion.div
              key="reminders"
              initial={{ opacity: 0, y: 6, filter: 'blur(3px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -4, filter: 'blur(3px)' }}
              transition={{ ...LIQUID_GLASS_SPRING, filter: { duration: 0.2, ease: LIQUID_EASE } }}
              className="space-y-3.5"
            >
              {/* Task Composer */}
              <form onSubmit={handleAddReminder} className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <label htmlFor={`quick-note-input-${storageKey}`} className="sr-only">
                    Add a daily reminder
                  </label>
                  <input
                    ref={inputRef}
                    id={`quick-note-input-${storageKey}`}
                    type="text"
                    value={draft}
                    maxLength={MAX_REMINDER_LENGTH}
                    onFocus={() => setShowComposerMeta(true)}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Add a reminder for today..."
                    className="flex-1 min-w-0 h-11 px-4 rounded-full bg-white dark:bg-[#21242B] text-[13.5px] text-[#0B0B0D] dark:text-white placeholder:text-[#8E96A4] shadow-[0_2px_8px_rgba(15,23,42,0.04)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
                  />
                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.94 }}
                    aria-label="Add reminder"
                    className="h-11 px-4 sm:px-5 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-[12.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 hover:opacity-90 transition-opacity"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add</span>
                  </motion.button>
                </div>

                {/* Expandable Priority / Category / Due Date Controls */}
                <AnimatePresence initial={false}>
                  {(showComposerMeta || draft.trim().length > 0 || draftDueDate) && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2, ease: LIQUID_EASE }}
                      className="overflow-hidden"
                    >
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-white dark:bg-[#21242B] shadow-[0_1px_4px_rgba(15,23,42,0.04)]">
                          {REMINDER_PRIORITY_OPTIONS.map((p) => {
                            const active = draftPriority === p.id;
                            return (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => setDraftPriority(p.id)}
                                className={`relative px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                                  active
                                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                                    : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#0B0B0D] dark:hover:text-white'
                                }`}
                              >
                                {p.label}
                              </button>
                            );
                          })}
                        </div>

                        <AnimatedSelect
                          aria-label="Reminder category"
                          value={draftCategory}
                          onChange={(e) => setDraftCategory(e.target.value as ReminderCategory)}
                          className="h-7 px-3 rounded-full bg-white dark:bg-[#21242B] text-[11px] font-semibold text-[#374151] dark:text-[#E5E7EB] shadow-[0_1px_4px_rgba(15,23,42,0.04)] focus:outline-none"
                        >
                          {REMINDER_CATEGORY_OPTIONS.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.label}
                            </option>
                          ))}
                        </AnimatedSelect>

                        <button
                          type="button"
                          onClick={() => setDraftDueDate(draftDueDate === todayKey ? '' : todayKey)}
                          className={`h-7 px-2.5 rounded-full text-[11px] font-semibold transition-colors ${
                            draftDueDate === todayKey
                              ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                              : 'bg-white dark:bg-[#21242B] text-[#6B7280] dark:text-[#9CA3AF]'
                          }`}
                        >
                          Today
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const tomorrow = addDaysToDateKey(todayKey, 1);
                            setDraftDueDate(draftDueDate === tomorrow ? '' : tomorrow);
                          }}
                          className={`h-7 px-2.5 rounded-full text-[11px] font-semibold transition-colors ${
                            draftDueDate === addDaysToDateKey(todayKey, 1)
                              ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                              : 'bg-white dark:bg-[#21242B] text-[#6B7280] dark:text-[#9CA3AF]'
                          }`}
                        >
                          Tomorrow
                        </button>
                        <input
                          type="date"
                          aria-label="Custom due date"
                          value={draftDueDate}
                          onChange={(e) => setDraftDueDate(e.target.value)}
                          className="h-7 px-2.5 rounded-full bg-white dark:bg-[#21242B] text-[11px] font-mono-num text-[#374151] dark:text-[#E5E7EB] shadow-[0_1px_4px_rgba(15,23,42,0.04)] focus:outline-none"
                        />
                        <div
                          className="h-7 px-2 rounded-full bg-white dark:bg-[#21242B] shadow-[0_1px_4px_rgba(15,23,42,0.04)] inline-flex items-center gap-1.5"
                          role="group"
                          aria-label="Reminder color tag"
                        >
                          {NOTE_COLOR_OPTIONS.map((opt) => {
                            const active = draftColor === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                aria-label={`Tag reminder color ${opt.label}`}
                                aria-pressed={active}
                                title={opt.label}
                                onClick={() => setDraftColor(opt.id)}
                                className={`w-3.5 h-3.5 rounded-full transition-transform ${opt.dotClass} ${
                                  active
                                    ? 'scale-125 ring-2 ring-offset-1 ring-[#0B0B0D]/40 dark:ring-white/60'
                                    : 'opacity-55 hover:opacity-100'
                                }`}
                              />
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          onClick={() => setDraftPinned((prev) => !prev)}
                          aria-pressed={draftPinned}
                          className={`h-7 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                            draftPinned
                              ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                              : 'bg-white dark:bg-[#21242B] text-[#6B7280] dark:text-[#9CA3AF] hover:text-[var(--accent)]'
                          }`}
                        >
                          <Pin className="w-3 h-3" />
                          <span>{draftPinned ? 'Pinned' : 'Pin to top'}</span>
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </form>

              {/* Progress Bar */}
              {counts.total > 0 && (
                <div className="space-y-1">
                  <div className="h-1.5 w-full rounded-full bg-white dark:bg-[#232730] overflow-hidden">
                    <motion.div
                      initial={false}
                      animate={{ width: `${completionPct}%` }}
                      transition={LIQUID_SPRING}
                      className="h-full rounded-full bg-[var(--accent)]"
                    />
                  </div>
                </div>
              )}

              {/* Search & Filter Bar */}
              {state.reminders.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div
                      data-lenis-prevent
                      onWheel={handleLandscapeRailWheel}
                      className="landscape-scroll-rail max-w-full min-w-0 overflow-x-auto -mx-1 px-1"
                    >
                      <LiquidSegmentedControl<ReminderFilter>
                        size="sm"
                        value={taskFilter}
                        onChange={setTaskFilter}
                        ariaLabel="Filter reminders"
                        options={[
                          { id: 'all', label: `All (${counts.total})` },
                          { id: 'open', label: `Open (${counts.pending})` },
                          { id: 'done', label: `Done (${counts.completed})` },
                          { id: 'pinned', label: `Pinned (${counts.pinned})` },
                          { id: 'high', label: `High (${counts.highPriority})` },
                        ]}
                      />
                    </div>
                    <div className="relative w-full sm:w-56 shrink-0">
                      <Search className="w-3.5 h-3.5 text-[#8E96A4] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        value={taskSearch}
                        onChange={(e) => setTaskSearch(e.target.value)}
                        placeholder="Search keyword or category..."
                        aria-label="Search tasks"
                        className="w-full h-9 pl-8 pr-8 rounded-full bg-white dark:bg-[#21242B] text-xs text-[#0B0B0D] dark:text-white placeholder:text-[#8E96A4] shadow-[0_1px_4px_rgba(15,23,42,0.04)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20"
                      />
                      {taskSearch && (
                        <button
                          type="button"
                          aria-label="Clear task search"
                          onClick={() => setTaskSearch('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E96A4] hover:text-[#0B0B0D] dark:hover:text-white"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Category + color tag filter pills + clear action */}
                  <div
                    data-lenis-prevent
                    onWheel={handleLandscapeRailWheel}
                    className="landscape-scroll-rail flex items-center flex-nowrap overflow-x-auto max-w-full min-w-0 justify-between gap-2 pb-0.5"
                  >
                    <div
                      role="group"
                      aria-label="Filter reminders by category"
                      className="flex items-center flex-nowrap gap-1.5 shrink-0"
                    >
                      <button
                        type="button"
                        onClick={() => setTaskCategoryFilter('all')}
                        className={`snap-start shrink-0 whitespace-nowrap h-7 px-2.5 rounded-full text-[11px] font-semibold transition-colors ${
                          taskCategoryFilter === 'all'
                            ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                            : 'bg-white dark:bg-[#21242B] text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#0B0B0D] dark:hover:text-white'
                        }`}
                      >
                        All categories
                      </button>
                      {REMINDER_CATEGORY_OPTIONS.map((cat) => {
                        const active = taskCategoryFilter === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setTaskCategoryFilter(active ? 'all' : cat.id)}
                            className={`snap-start shrink-0 whitespace-nowrap h-7 px-2.5 rounded-full text-[11px] font-semibold transition-colors ${
                              active
                                ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                                : 'bg-white dark:bg-[#21242B] text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#0B0B0D] dark:hover:text-white'
                            }`}
                          >
                            {cat.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0 snap-start">
                      <div
                        className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-white dark:bg-[#21242B] shadow-[0_1px_4px_rgba(15,23,42,0.04)]"
                        role="group"
                        aria-label="Filter reminders by color"
                      >
                        <button
                          type="button"
                          onClick={() => setTaskColorFilter('all')}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold transition-colors ${
                            taskColorFilter === 'all'
                              ? 'bg-[#0B0B0D] text-white dark:bg-white dark:text-[#0B0B0D]'
                              : 'text-[#6B7280] dark:text-[#9CA3AF]'
                          }`}
                        >
                          All
                        </button>
                        {NOTE_COLOR_OPTIONS.map((opt) => {
                          const active = taskColorFilter === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-label={`Filter reminders by ${opt.label} tag`}
                              aria-pressed={active}
                              title={opt.label}
                              onClick={() => setTaskColorFilter(active ? 'all' : opt.id)}
                              className={`w-3.5 h-3.5 rounded-full transition-transform ${opt.dotClass} ${
                                active
                                  ? 'scale-125 ring-2 ring-offset-1 ring-[#0B0B0D]/40 dark:ring-white/60'
                                  : 'opacity-55 hover:opacity-100'
                              }`}
                            />
                          );
                        })}
                      </div>
                      {hasActiveTaskFilters && (
                        <button
                          type="button"
                          onClick={resetTaskFilters}
                          className="text-[11px] font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                        >
                          Reset filters
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {visibleTasks.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                    <div className="flex items-center gap-2">
                      <SelectToggleButton
                        active={taskSelectMode || taskSelection.count > 0}
                        label="Select"
                        onToggle={() => {
                          if (taskSelectMode || taskSelection.count > 0) {
                            setTaskSelectMode(false);
                            setSelectedTaskIds(clearSelection());
                          } else {
                            setTaskSelectMode(true);
                          }
                        }}
                      />
                      {taskSelectMode && taskSelection.count === 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedTaskIds((prev) =>
                              toggleSelectAllVisible(prev, visibleTaskIds)
                            )
                          }
                          className="text-[11px] font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                        >
                          {`Select all (${visibleTaskIds.length})`}
                        </button>
                      )}
                    </div>
                  </div>

                  <BulkActionBar
                    compact
                    selectedCount={taskSelection.count}
                    totalVisibleCount={visibleTaskIds.length}
                    allVisibleSelected={taskSelection.allVisibleSelected}
                    itemLabel="task"
                    onToggleSelectAll={() =>
                      setSelectedTaskIds((prev) =>
                        toggleSelectAllVisible(prev, visibleTaskIds)
                      )
                    }
                    onClear={() => setSelectedTaskIds(clearSelection())}
                    onDeleteSelected={requestBulkDeleteTasks}
                  />
                </div>
              )}

              {/* Task Rows */}
              {visibleTasks.length === 0 ? (
                <div className="rounded-[20px] bg-white/80 dark:bg-[#21242B]/70 px-4 py-6 text-center space-y-2.5 text-[12.5px] text-[#7A818D] dark:text-[#9CA3AF]">
                  <p>
                    {state.reminders.length === 0
                      ? 'No daily reminders yet. Add stock checks, supplier calls, or delivery follow-ups above.'
                      : 'No reminders match your active search or filters.'}
                  </p>
                  {state.reminders.length > 0 && hasActiveTaskFilters && (
                    <button
                      type="button"
                      onClick={resetTaskFilters}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white dark:bg-[#2A2F3A] text-xs font-semibold text-[var(--accent)] shadow-[0_1px_4px_rgba(15,23,42,0.06)] hover:opacity-90"
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3 max-h-[420px] overflow-y-auto p-0.5">
                  {(
                    [
                      ...(pinnedVisibleTasks.length > 0
                        ? [{ key: 'pinned', label: 'Pinned to top', count: pinnedVisibleTasks.length, items: pinnedVisibleTasks }]
                        : []),
                      ...(unpinnedVisibleTasks.length > 0
                        ? [{ key: 'other', label: 'Reminders', count: unpinnedVisibleTasks.length, items: unpinnedVisibleTasks }]
                        : []),
                    ] as const
                  ).map((group) => (
                    <div key={group.key} className="space-y-2">
                      {pinnedVisibleTasks.length > 0 && unpinnedVisibleTasks.length > 0 && (
                        <div className="flex items-center gap-1.5 px-1 text-[10.5px] font-bold uppercase tracking-wider text-[#7A818D] dark:text-[#9CA3AF]">
                          {group.key === 'pinned' && <Pin className="w-3 h-3 text-[var(--accent)]" />}
                          <span>{group.label}</span>
                          <span className="font-mono-num text-[#9CA3AF]">({group.count})</span>
                        </div>
                      )}
                      {group.items.map((item) => {
                        const overdue = isReminderOverdue(item, todayKey);
                        const dueToday = isReminderDueToday(item, todayKey);
                        const isEditing = editingTaskId === item.id;
                        const colorMeta = getNoteColorOption(item.color);
                        const showColorBar = item.color !== 'slate';
                        return (
                          <motion.div
                            layout
                            key={item.id}
                            transition={LIQUID_SPRING}
                            className={`relative rounded-[18px] py-3 pr-3.5 flex items-start gap-2.5 shadow-[0_2px_8px_rgba(15,23,42,0.04)] transition-all ${
                              colorMeta.tintClass
                            } ${
                              item.pinned || showColorBar ? 'pl-4' : 'pl-3.5'
                            } ${
                              item.pinned ? 'ring-1 ring-[var(--accent)]/25' : ''
                            }`}
                          >
                            {(item.pinned || showColorBar) && (
                              <span
                                aria-hidden="true"
                                className={`absolute left-0 top-3 bottom-3 w-[3px] rounded-r-full ${
                                  item.pinned ? 'bg-[var(--accent)]' : colorMeta.barClass
                                }`}
                              />
                            )}
                            {(taskSelectMode || taskSelection.count > 0) && (
                              <SelectionCheckbox
                                size="sm"
                                checked={selectedTaskIds.has(item.id)}
                                ariaLabel={`Select reminder "${item.text}"`}
                                onChange={() =>
                                  setSelectedTaskIds((prev) => toggleSelectionId(prev, item.id))
                                }
                              />
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setState((prev) => toggleQuickReminder(prev, item.id));
                                setSavedStamp(Date.now());
                              }}
                              aria-label={item.done ? `Mark "${item.text}" incomplete` : `Mark "${item.text}" done`}
                              aria-pressed={item.done}
                              className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                                item.done
                                  ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                                  : 'border border-[#C9CDD6] dark:border-[#404552] hover:border-[var(--accent)]'
                              }`}
                            >
                              {item.done && <Check className="w-3 h-3 stroke-[2.5]" />}
                            </button>

                            <div className="flex-1 min-w-0 space-y-1.5">
                              {isEditing ? (
                                <motion.div
                                  initial={{ opacity: 0, y: -2 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={{ duration: 0.16, ease: LIQUID_EASE }}
                                  className="space-y-2.5"
                                >
                                  <input
                                    autoFocus
                                    value={editingTaskText}
                                    maxLength={MAX_REMINDER_LENGTH}
                                    onChange={(e) => setEditingTaskText(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleCommitEditTask();
                                      } else if (e.key === 'Escape') {
                                        handleCancelEditTask();
                                      }
                                    }}
                                    aria-label="Edit reminder text"
                                    className="w-full min-w-0 px-3 py-2 rounded-xl bg-[#F4F5F6] dark:bg-[#17191D] text-[13px] font-medium text-[#0B0B0D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
                                  />
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-[#F4F5F6] dark:bg-[#17191D]">
                                      {REMINDER_PRIORITY_OPTIONS.map((p) => {
                                        const active = editingTaskPriority === p.id;
                                        return (
                                          <button
                                            key={p.id}
                                            type="button"
                                            onClick={() => setEditingTaskPriority(p.id)}
                                            className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold transition-colors ${
                                              active
                                                ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                                                : 'text-[#6B7280] dark:text-[#9CA3AF]'
                                            }`}
                                          >
                                            {p.label}
                                          </button>
                                        );
                                      })}
                                    </div>
                                    <AnimatedSelect
                                      aria-label="Edit reminder category"
                                      value={editingTaskCategory}
                                      onChange={(e) => setEditingTaskCategory(e.target.value as ReminderCategory)}
                                      className="h-6 px-2 rounded-full bg-[#F4F5F6] dark:bg-[#17191D] text-[10.5px] font-semibold text-[#374151] dark:text-[#E5E7EB] focus:outline-none"
                                    >
                                      {REMINDER_CATEGORY_OPTIONS.map((cat) => (
                                        <option key={cat.id} value={cat.id}>
                                          {cat.label}
                                        </option>
                                      ))}
                                    </AnimatedSelect>
                                    <input
                                      type="date"
                                      aria-label="Edit reminder due date"
                                      value={editingTaskDueDate}
                                      onChange={(e) => setEditingTaskDueDate(e.target.value)}
                                      className="h-6 px-2 rounded-full bg-[#F4F5F6] dark:bg-[#17191D] text-[10.5px] font-mono-num text-[#374151] dark:text-[#E5E7EB] focus:outline-none"
                                    />
                                    <div
                                      className="h-6 px-2 rounded-full bg-[#F4F5F6] dark:bg-[#17191D] inline-flex items-center gap-1"
                                      role="group"
                                      aria-label="Edit reminder color tag"
                                    >
                                      {NOTE_COLOR_OPTIONS.map((opt) => {
                                        const active = editingTaskColor === opt.id;
                                        return (
                                          <button
                                            key={opt.id}
                                            type="button"
                                            aria-label={`Set reminder color to ${opt.label}`}
                                            aria-pressed={active}
                                            title={opt.label}
                                            onClick={() => setEditingTaskColor(opt.id)}
                                            className={`w-3 h-3 rounded-full transition-transform ${opt.dotClass} ${
                                              active
                                                ? 'scale-125 ring-2 ring-offset-1 ring-[#0B0B0D]/40 dark:ring-white/60'
                                                : 'opacity-55 hover:opacity-100'
                                            }`}
                                          />
                                        );
                                      })}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setEditingTaskPinned((prev) => !prev)}
                                      aria-pressed={editingTaskPinned}
                                      className={`h-6 px-2 rounded-full text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                                        editingTaskPinned
                                          ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                                          : 'bg-[#F4F5F6] dark:bg-[#17191D] text-[#6B7280] dark:text-[#9CA3AF]'
                                      }`}
                                    >
                                      <Pin className="w-2.5 h-2.5" />
                                      <span>{editingTaskPinned ? 'Pinned' : 'Pin'}</span>
                                    </button>
                                    {editingTaskDueDate && (
                                      <button
                                        type="button"
                                        onClick={() => setEditingTaskDueDate('')}
                                        className="text-[10.5px] font-semibold text-[#8E96A4] hover:text-red-500"
                                      >
                                        Clear date
                                      </button>
                                    )}
                                  </div>
                                  <div className="flex items-center justify-end gap-1.5 pt-0.5">
                                    <button
                                      type="button"
                                      onClick={handleCancelEditTask}
                                      className="h-7 px-3 rounded-full text-[11px] font-semibold bg-[#F4F5F6] dark:bg-[#17191D] text-[#525866] dark:text-[#D1D5DB] hover:bg-[#EAECEF] dark:hover:bg-[#2B2F38]"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      onClick={handleCommitEditTask}
                                      disabled={!editingTaskText.trim()}
                                      className="h-7 px-3.5 rounded-full text-[11px] font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] inline-flex items-center gap-1 disabled:opacity-50"
                                    >
                                      <Check className="w-3 h-3" />
                                      Save
                                    </button>
                                  </div>
                                </motion.div>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditTask(item)}
                                    className="w-full text-left group/task"
                                    title="Tap to edit"
                                  >
                                    <p
                                      className={`text-[13.5px] leading-snug break-words transition-colors ${
                                        item.done
                                          ? 'line-through text-[#8E96A4] dark:text-[#6B7280]'
                                          : 'text-[#0B0B0D] dark:text-[#F3F4F6] font-medium group-hover/task:text-[var(--accent)]'
                                      }`}
                                    >
                                      {item.text}
                                    </p>
                                  </button>

                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {item.pinned && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[10px] font-semibold">
                                        <Pin className="w-2.5 h-2.5 fill-current" />
                                        <span>Pinned</span>
                                      </span>
                                    )}
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${getPriorityBadgeClass(
                                        item.priority
                                      )}`}
                                    >
                                      {item.priority === 'medium' ? 'Med' : item.priority}
                                    </span>
                                    <span
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${colorMeta.chipClass}`}
                                    >
                                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${colorMeta.dotClass}`} />
                                      <span>
                                        {REMINDER_CATEGORY_OPTIONS.find((opt) => opt.id === item.category)?.label ?? item.category}
                                      </span>
                                    </span>
                                    {item.dueDate && (
                                      <span
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold font-mono-num ${
                                          overdue
                                            ? 'bg-[#FEE2E2] dark:bg-red-500/15 text-[#B91C1C] dark:text-red-300'
                                            : dueToday
                                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                            : 'bg-[#F4F5F6] dark:bg-[#2B2F38] text-[#525866] dark:text-[#D1D5DB]'
                                        }`}
                                      >
                                        <Calendar className="w-2.5 h-2.5" />
                                        <span>{formatDueLabel(item.dueDate, todayKey)}</span>
                                      </span>
                                    )}
                                  </div>
                                </>
                              )}
                            </div>

                            {!isEditing && (
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setState((prev) => togglePinQuickReminder(prev, item.id));
                                    setSavedStamp(Date.now());
                                  }}
                                  aria-label={item.pinned ? `Unpin "${item.text}"` : `Pin "${item.text}" to top`}
                                  aria-pressed={item.pinned}
                                  title={item.pinned ? 'Unpin from top' : 'Pin to top'}
                                  className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                                    item.pinned
                                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                      : 'text-[#8E96A4] hover:text-[var(--accent)] hover:bg-[#F4F5F6] dark:hover:bg-[#2B2F38]'
                                  }`}
                                >
                                  <Pin className={`w-3.5 h-3.5 ${item.pinned ? 'fill-current' : ''}`} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleStartEditTask(item)}
                                  aria-label={`Edit "${item.text}"`}
                                  title="Edit task"
                                  className="w-7 h-7 rounded-full flex items-center justify-center text-[#8E96A4] hover:text-[var(--accent)] hover:bg-[#F4F5F6] dark:hover:bg-[#2B2F38] transition-colors"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingDelete({
                                      kind: 'single-task',
                                      id: item.id,
                                      label: item.text,
                                    })
                                  }
                                  aria-label={`Delete "${item.text}"`}
                                  title="Delete task"
                                  className="w-7 h-7 rounded-full flex items-center justify-center text-[#8E96A4] hover:text-red-600 dark:hover:text-red-400 hover:bg-[#F4F5F6] dark:hover:bg-[#2B2F38] transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </motion.div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}

              {counts.completed > 0 && (
                <div className="flex items-center justify-between pt-0.5 text-[11.5px] text-[#7A818D] dark:text-[#9CA3AF]">
                  <span className="font-mono-num">
                    {counts.completed} of {counts.total} done ({completionPct}%)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const completedItems = state.reminders.filter((r) => r.done);
                      setPendingDelete({
                        kind: 'completed-tasks',
                        count: completedItems.length,
                        labels: completedItems.map((r) => r.text),
                      });
                    }}
                    className="font-semibold text-[var(--accent)] hover:underline"
                  >
                    Clear completed
                  </button>
                </div>
              )}
            </motion.div>
          ) : (
            <motion.div
              key="notepad"
              initial={{ opacity: 0, y: 6, filter: 'blur(3px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -4, filter: 'blur(3px)' }}
              transition={{ ...LIQUID_GLASS_SPRING, filter: { duration: 0.2, ease: LIQUID_EASE } }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-4"
            >
              {/* Left Note List */}
              <div className="lg:col-span-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-3.5 h-3.5 text-[#8E96A4] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={noteSearch}
                      onChange={(e) => setNoteSearch(e.target.value)}
                      placeholder="Search notes..."
                      aria-label="Search saved notes"
                      className="w-full h-9 pl-8 pr-8 rounded-full bg-white dark:bg-[#21242B] text-xs text-[#0B0B0D] dark:text-white placeholder:text-[#8E96A4] shadow-[0_1px_4px_rgba(15,23,42,0.04)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20"
                    />
                    {noteSearch && (
                      <button
                        type="button"
                        aria-label="Clear note search"
                        onClick={() => setNoteSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E96A4] hover:text-[#0B0B0D] dark:hover:text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    onClick={handleCreateNote}
                    className="h-9 px-3.5 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold inline-flex items-center gap-1 shrink-0 hover:opacity-90"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New</span>
                  </motion.button>
                </div>

                {/* Note category, pinned, and color filter bar */}
                {state.notes.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5">
                      <AnimatedSelect
                        aria-label="Filter notes by category"
                        value={noteCategoryFilter}
                        onChange={(e) => setNoteCategoryFilter(e.target.value as ReminderCategory | 'all')}
                        className="flex-1 min-w-0 h-8 px-3 rounded-full bg-white dark:bg-[#21242B] text-[11px] font-semibold text-[#374151] dark:text-[#E5E7EB] shadow-[0_1px_4px_rgba(15,23,42,0.04)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20"
                      >
                        <option value="all">All categories</option>
                        {REMINDER_CATEGORY_OPTIONS.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.label}
                          </option>
                        ))}
                      </AnimatedSelect>
                      <button
                        type="button"
                        onClick={() => setNotePinnedOnly((prev) => !prev)}
                        aria-pressed={notePinnedOnly}
                        className={`h-8 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition-colors ${
                          notePinnedOnly
                            ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                            : 'bg-white dark:bg-[#21242B] text-[#6B7280] dark:text-[#9CA3AF] hover:text-[var(--accent)]'
                        }`}
                      >
                        <Pin className={`w-3 h-3 ${notePinnedOnly ? 'fill-current' : ''}`} />
                        <span>Pinned ({pinnedNotesCount})</span>
                      </button>
                    </div>
                    <div
                      data-lenis-prevent
                      onWheel={handleLandscapeRailWheel}
                      className="landscape-scroll-rail flex items-center flex-nowrap overflow-x-auto max-w-full min-w-0 justify-between gap-2 px-0.5 pb-0.5"
                    >
                      <div className="flex items-center flex-nowrap gap-1.5 shrink-0" role="group" aria-label="Filter notes by color">
                        <button
                          type="button"
                          onClick={() => setNoteColorFilter('all')}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold transition-colors ${
                            noteColorFilter === 'all'
                              ? 'bg-[#0B0B0D] text-white dark:bg-white dark:text-[#0B0B0D]'
                              : 'bg-white dark:bg-[#21242B] text-[#6B7280] dark:text-[#9CA3AF]'
                          }`}
                        >
                          All
                        </button>
                        {NOTE_COLOR_OPTIONS.map((opt) => {
                          const active = noteColorFilter === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-label={`Filter notes by ${opt.label} tag`}
                              aria-pressed={active}
                              onClick={() => setNoteColorFilter(active ? 'all' : opt.id)}
                              className={`w-4 h-4 rounded-full transition-transform ${opt.dotClass} ${
                                active
                                  ? 'scale-125 ring-2 ring-offset-1 ring-[#0B0B0D]/40 dark:ring-white/60'
                                  : 'opacity-60 hover:opacity-100'
                              }`}
                            />
                          );
                        })}
                      </div>
                      {hasActiveNoteFilters && (
                        <button
                          type="button"
                          onClick={resetNoteFilters}
                          className="text-[10.5px] font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {visibleNotes.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <SelectToggleButton
                        active={noteSelectMode || noteSelection.count > 0}
                        label="Select"
                        onToggle={() => {
                          if (noteSelectMode || noteSelection.count > 0) {
                            setNoteSelectMode(false);
                            setSelectedNoteIds(clearSelection());
                          } else {
                            setNoteSelectMode(true);
                          }
                        }}
                      />
                      {noteSelectMode && noteSelection.count === 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedNoteIds((prev) =>
                              toggleSelectAllVisible(prev, visibleNoteIds)
                            )
                          }
                          className="text-[11px] font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                        >
                          {`Select all (${visibleNoteIds.length})`}
                        </button>
                      )}
                    </div>
                    <BulkActionBar
                      compact
                      selectedCount={noteSelection.count}
                      totalVisibleCount={visibleNoteIds.length}
                      allVisibleSelected={noteSelection.allVisibleSelected}
                      itemLabel="note"
                      onToggleSelectAll={() =>
                        setSelectedNoteIds((prev) =>
                          toggleSelectAllVisible(prev, visibleNoteIds)
                        )
                      }
                      onClear={() => setSelectedNoteIds(clearSelection())}
                      onDeleteSelected={requestBulkDeleteNotes}
                    />
                  </div>
                )}

                {visibleNotes.length === 0 ? (
                  <div className="rounded-[18px] bg-white/80 dark:bg-[#21242B]/70 px-4 py-6 text-center space-y-2 text-xs text-[#7A818D] dark:text-[#9CA3AF]">
                    <p>{state.notes.length === 0 ? 'Create your first note.' : 'No notes match your filters.'}</p>
                    {state.notes.length > 0 && hasActiveNoteFilters && (
                      <button
                        type="button"
                        onClick={resetNoteFilters}
                        className="inline-flex items-center px-3 py-1 rounded-full bg-white dark:bg-[#2A2F3A] text-[11px] font-semibold text-[var(--accent)] shadow-[0_1px_4px_rgba(15,23,42,0.06)]"
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[340px] overflow-y-auto p-0.5">
                    {(
                      [
                        ...(pinnedVisibleNotes.length > 0
                          ? [{ key: 'pinned', label: 'Pinned', count: pinnedVisibleNotes.length, items: pinnedVisibleNotes }]
                          : []),
                        ...(unpinnedVisibleNotes.length > 0
                          ? [{ key: 'other', label: 'Notes', count: unpinnedVisibleNotes.length, items: unpinnedVisibleNotes }]
                          : []),
                      ] as const
                    ).map((group) => (
                      <div key={group.key} className="space-y-1.5">
                        {pinnedVisibleNotes.length > 0 && unpinnedVisibleNotes.length > 0 && (
                          <div className="flex items-center gap-1 px-1 text-[10px] font-bold uppercase tracking-wider text-[#7A818D] dark:text-[#9CA3AF]">
                            {group.key === 'pinned' && <Pin className="w-2.5 h-2.5 text-[var(--accent)]" />}
                            <span>{group.label}</span>
                            <span className="font-mono-num text-[#9CA3AF]">({group.count})</span>
                          </div>
                        )}
                        {group.items.map((doc) => {
                          const isActive = activeNote?.id === doc.id;
                          const noteLabel = doc.title || 'Untitled note';
                          const categoryLabel =
                            REMINDER_CATEGORY_OPTIONS.find((opt) => opt.id === doc.category)?.label ?? 'General';
                          const colorMeta = getNoteColorOption(doc.color);
                          const showColorBar = doc.color !== 'slate';
                          return (
                            <motion.div
                              layout
                              key={doc.id}
                              transition={LIQUID_SPRING}
                              className={`relative w-full rounded-[18px] p-2.5 flex items-center gap-1 transition-all ${
                                doc.pinned || showColorBar ? 'pl-3.5' : 'pl-3'
                              } ${
                                isActive
                                  ? `${colorMeta.tintClass} ring-1 ring-[var(--accent)]/40 shadow-[0_4px_12px_rgba(15,23,42,0.06)]`
                                  : `${colorMeta.tintClass} opacity-95 hover:opacity-100 hover:shadow-[0_2px_8px_rgba(15,23,42,0.05)]`
                              }`}
                            >
                              {(doc.pinned || showColorBar) && (
                                <span
                                  aria-hidden="true"
                                  className={`absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full ${
                                    doc.pinned ? 'bg-[var(--accent)]' : colorMeta.barClass
                                  }`}
                                />
                              )}
                              {(noteSelectMode || noteSelection.count > 0) && (
                                <SelectionCheckbox
                                  size="sm"
                                  checked={selectedNoteIds.has(doc.id)}
                                  ariaLabel={`Select note "${noteLabel}"`}
                                  onChange={() =>
                                    setSelectedNoteIds((prev) => toggleSelectionId(prev, doc.id))
                                  }
                                />
                              )}
                              <button
                                type="button"
                                onClick={() => setActiveNoteId(doc.id)}
                                className="flex-1 min-w-0 text-left"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`w-2 h-2 rounded-full shrink-0 ${getColorDotClass(doc.color)}`}
                                  />
                                  <span className="text-[12.5px] font-bold text-[#0B0B0D] dark:text-white truncate">
                                    {noteLabel}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#7A818D] dark:text-[#9CA3AF] truncate mt-1">
                                  {doc.content.trim() || 'Empty note'}
                                </p>
                                <div className="flex items-center gap-1.5 mt-1">
                                  <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold ${colorMeta.chipClass}`}>
                                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${colorMeta.dotClass}`} />
                                    <span>{categoryLabel}</span>
                                  </span>
                                </div>
                              </button>
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setState((prev) => togglePinQuickNoteDoc(prev, doc.id));
                                    setSavedStamp(Date.now());
                                  }}
                                  aria-label={doc.pinned ? `Unpin note ${noteLabel}` : `Pin note ${noteLabel} to top`}
                                  aria-pressed={doc.pinned}
                                  title={doc.pinned ? 'Unpin from top' : 'Pin to top'}
                                  className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                                    doc.pinned
                                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                      : 'text-[#8E96A4] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)]'
                                  }`}
                                >
                                  <Pin className={`w-3.5 h-3.5 ${doc.pinned ? 'fill-current' : ''}`} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleEditNoteCard(doc.id);
                                  }}
                                  aria-label={`Edit note ${noteLabel}`}
                                  title="Edit note"
                                  className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-[#8E96A4] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPendingDelete({
                                      kind: 'single-note',
                                      id: doc.id,
                                      label: noteLabel,
                                    });
                                  }}
                                  aria-label={`Delete note ${noteLabel}`}
                                  title="Delete note"
                                  className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-[#8E96A4] hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </motion.div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                )}

                {state.notes.length > 1 && (
                  <div className="flex items-center justify-between px-1 text-[11px] text-[#7A818D] dark:text-[#9CA3AF]">
                    <span className="font-mono-num">{state.notes.length} saved notes</span>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingDelete({
                          kind: 'all-notes',
                          count: state.notes.length,
                          labels: state.notes.map((n) => n.title || 'Untitled note'),
                        })
                      }
                      className="font-semibold text-red-600 dark:text-red-400 hover:underline"
                    >
                      Delete all
                    </button>
                  </div>
                )}
              </div>

              {/* Right Active Note Editor */}
              <div className="lg:col-span-8">
                {!activeNote ? (
                  <div className="rounded-[22px] bg-white/80 dark:bg-[#21242B]/70 px-6 py-12 text-center space-y-3">
                    <p className="text-sm font-semibold text-[#0B0B0D] dark:text-white">
                      Multiple notes, saved privately on this device
                    </p>
                    <p className="text-xs text-[#7A818D] dark:text-[#9CA3AF] max-w-sm mx-auto">
                      Keep separate notes for suppliers, dispatch routes, call logs, or daily targets with color tags and one-click export.
                    </p>
                    <button
                      type="button"
                      onClick={handleCreateNote}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold hover:opacity-90"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create First Note</span>
                    </button>
                  </div>
                ) : (
                  <div
                    ref={noteEditorRef}
                    className="rounded-[22px] bg-white dark:bg-[#21242B] p-4 space-y-3 shadow-[0_2px_10px_rgba(15,23,42,0.04)]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#F0F1F4] dark:border-white/[0.06]">
                      <div className="flex-1 min-w-[160px] flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 bg-[#F8F9FA] dark:bg-[#17191D]/60 hover:bg-[#F4F5F6] dark:hover:bg-[#17191D] focus-within:bg-[#F4F5F6] dark:focus-within:bg-[#17191D] focus-within:ring-2 focus-within:ring-[var(--accent)]/25 transition-all">
                        <Edit3 className="w-3.5 h-3.5 text-[#8E96A4] shrink-0" aria-hidden="true" />
                        <input
                          ref={noteTitleInputRef}
                          value={activeNote.title}
                          maxLength={MAX_NOTE_TITLE_LENGTH}
                          onChange={(e) => {
                            setState((prev) =>
                              updateQuickNoteDoc(prev, activeNote.id, { title: e.target.value })
                            );
                            setSavedStamp(Date.now());
                          }}
                          aria-label="Note title"
                          placeholder="Note title..."
                          className="w-full min-w-0 bg-transparent text-[15px] font-bold tracking-tight text-[#0B0B0D] dark:text-white focus:outline-none"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <AnimatedSelect
                          aria-label="Note category"
                          value={activeNote.category}
                          onChange={(e) => {
                            setState((prev) =>
                              updateQuickNoteDoc(prev, activeNote.id, {
                                category: e.target.value as ReminderCategory,
                              })
                            );
                            setSavedStamp(Date.now());
                          }}
                          className="h-8 px-2.5 rounded-full bg-[#F4F5F6] dark:bg-[#17191D] text-[11px] font-semibold text-[#374151] dark:text-[#E5E7EB] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
                        >
                          {REMINDER_CATEGORY_OPTIONS.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.label}
                            </option>
                          ))}
                        </AnimatedSelect>

                        <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-[#F4F5F6] dark:bg-[#17191D]">
                          {NOTE_COLOR_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              aria-label={`Set note color to ${opt.label}`}
                              onClick={() => {
                                setState((prev) =>
                                  updateQuickNoteDoc(prev, activeNote.id, { color: opt.id })
                                );
                                setSavedStamp(Date.now());
                              }}
                              className={`w-3.5 h-3.5 rounded-full transition-transform ${opt.dotClass} ${
                                activeNote.color === opt.id
                                  ? 'scale-125 ring-2 ring-offset-1 ring-[#0B0B0D]/35 dark:ring-white/50'
                                  : 'opacity-65 hover:opacity-100'
                              }`}
                            />
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setState((prev) => togglePinQuickNoteDoc(prev, activeNote.id));
                            setSavedStamp(Date.now());
                          }}
                          aria-label={activeNote.pinned ? 'Unpin note from top' : 'Pin note to top'}
                          aria-pressed={activeNote.pinned}
                          title={activeNote.pinned ? 'Unpin from top' : 'Pin to top'}
                          className={`h-8 px-2.5 rounded-full inline-flex items-center gap-1 text-[11px] font-semibold transition-colors ${
                            activeNote.pinned
                              ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                              : 'bg-[#F4F5F6] dark:bg-[#17191D] text-[#6B7280] hover:text-[var(--accent)]'
                          }`}
                        >
                          <Pin className={`w-3.5 h-3.5 ${activeNote.pinned ? 'fill-current' : ''}`} />
                          <span className="hidden sm:inline">{activeNote.pinned ? 'Pinned' : 'Pin'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyActiveNote()}
                          aria-label="Copy note"
                          title="Copy note"
                          className="w-8 h-8 rounded-full bg-[#F4F5F6] dark:bg-[#17191D] text-[#6B7280] hover:text-[var(--accent)] flex items-center justify-center transition-colors"
                        >
                          {copiedStamp ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={handleExportActiveNote}
                          aria-label="Download note as text"
                          title="Download .txt"
                          className="w-8 h-8 rounded-full bg-[#F4F5F6] dark:bg-[#17191D] text-[#6B7280] hover:text-[var(--accent)] flex items-center justify-center transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              kind: 'single-note',
                              id: activeNote.id,
                              label: activeNote.title || 'Untitled note',
                            })
                          }
                          aria-label="Delete note"
                          title="Delete note"
                          className="h-8 px-2.5 rounded-full bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-500/25 inline-flex items-center gap-1 text-[11px] font-semibold transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>

                    <label htmlFor={`quick-notepad-${storageKey}`} className="sr-only">
                      Note body text
                    </label>
                    <textarea
                      ref={noteBodyRef}
                      id={`quick-notepad-${storageKey}`}
                      rows={8}
                      maxLength={MAX_NOTEPAD_LENGTH}
                      value={activeNote.content}
                      onChange={(e) => {
                        setState((prev) =>
                          updateQuickNoteDoc(prev, activeNote.id, { content: e.target.value })
                        );
                        setSavedStamp(Date.now());
                      }}
                      placeholder="Write daily notes, order memos, supplier numbers, or follow-ups..."
                      className="w-full rounded-xl p-3 bg-[#F8F9FA]/70 dark:bg-[#17191D]/45 hover:bg-[#F4F5F6] dark:hover:bg-[#17191D]/65 focus:bg-[#F4F5F6] dark:focus:bg-[#17191D]/80 text-[13.5px] leading-relaxed text-[#0B0B0D] dark:text-white placeholder:text-[#8E96A4] resize-y focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 transition-all"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F0F1F4] dark:border-white/[0.06] text-[11px] text-[#7A818D] dark:text-[#9CA3AF]">
                      <span className="font-mono-num">
                        {activeNoteStats.words} word{activeNoteStats.words === 1 ? '' : 's'} ·{' '}
                        {activeNoteStats.chars}/{MAX_NOTEPAD_LENGTH} chars
                        {savedStamp ? ' · Auto-saved' : ''}
                      </span>
                      {copiedStamp ? (
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          Copied to clipboard
                        </span>
                      ) : activeNote.content.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setState((prev) =>
                              updateQuickNoteDoc(prev, activeNote.id, { content: '' })
                            );
                            setSavedStamp(Date.now());
                          }}
                          className="font-semibold text-[var(--accent)] hover:underline"
                        >
                          Clear body
                        </button>
                      ) : null}
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      <ConfirmDeleteModal
        open={!!pendingDelete}
        title={
          pendingDelete?.kind === 'single-task'
            ? 'Delete Reminder'
            : pendingDelete?.kind === 'bulk-tasks'
              ? pendingDelete.ids.length === 1
                ? 'Delete Selected Reminder'
                : 'Delete Selected Reminders'
              : pendingDelete?.kind === 'completed-tasks'
                ? 'Clear Completed Reminders'
                : pendingDelete?.kind === 'single-note'
                  ? 'Delete Note'
                  : pendingDelete?.kind === 'bulk-notes'
                    ? pendingDelete.ids.length === 1
                      ? 'Delete Selected Note'
                      : 'Delete Selected Notes'
                    : 'Delete All Notes'
        }
        itemName={
          pendingDelete?.kind === 'single-task' || pendingDelete?.kind === 'single-note'
            ? pendingDelete.label
            : pendingDelete?.kind === 'bulk-tasks' && pendingDelete.ids.length === 1
              ? pendingDelete.labels[0]
              : pendingDelete?.kind === 'bulk-notes' && pendingDelete.ids.length === 1
                ? pendingDelete.labels[0]
                : undefined
        }
        itemCount={
          pendingDelete?.kind === 'bulk-tasks' || pendingDelete?.kind === 'bulk-notes'
            ? pendingDelete.ids.length
            : pendingDelete?.kind === 'completed-tasks' || pendingDelete?.kind === 'all-notes'
              ? pendingDelete.count
              : undefined
        }
        itemPreview={
          pendingDelete &&
          pendingDelete.kind !== 'single-task' &&
          pendingDelete.kind !== 'single-note' &&
          !(
            (pendingDelete.kind === 'bulk-tasks' || pendingDelete.kind === 'bulk-notes') &&
            pendingDelete.ids.length === 1
          )
            ? pendingDelete.labels
            : undefined
        }
        description={
          pendingDelete?.kind === 'single-task'
            ? 'This reminder will be permanently removed from this device.'
            : pendingDelete?.kind === 'bulk-tasks'
              ? pendingDelete.ids.length === 1
                ? 'This selected reminder will be permanently removed from this device.'
                : 'All selected reminders will be permanently removed from this device.'
              : pendingDelete?.kind === 'completed-tasks'
                ? 'All completed reminders will be cleared from your task list.'
                : pendingDelete?.kind === 'single-note'
                  ? 'This saved note and its contents will be permanently removed from this device.'
                  : pendingDelete?.kind === 'bulk-notes'
                    ? pendingDelete.ids.length === 1
                      ? 'This selected note will be permanently removed from this device.'
                      : 'All selected notes will be permanently removed from this device.'
                    : 'Every saved note on this device will be permanently deleted.'
        }
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return;
          if (pendingDelete.kind === 'single-task') {
            setState((prev) => deleteQuickReminder(prev, pendingDelete.id));
            setSavedStamp(Date.now());
          } else if (pendingDelete.kind === 'bulk-tasks') {
            handleDeleteTasksBatch(pendingDelete.ids);
          } else if (pendingDelete.kind === 'completed-tasks') {
            setState((prev) => clearCompletedQuickReminders(prev));
            setSavedStamp(Date.now());
          } else if (pendingDelete.kind === 'single-note') {
            handleDeleteNote(pendingDelete.id);
          } else if (pendingDelete.kind === 'bulk-notes') {
            handleDeleteNotesBatch(pendingDelete.ids);
          } else if (pendingDelete.kind === 'all-notes') {
            handleDeleteAllNotes();
          }
        }}
      />
    </div>
  );
}
