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
  getQuickNotesStorageKey,
  getTodayDateKey,
  isReminderDueToday,
  isReminderOverdue,
  MAX_NOTE_TITLE_LENGTH,
  MAX_NOTEPAD_LENGTH,
  MAX_REMINDER_LENGTH,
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
import { BentoTile, LiquidSegmentedControl } from './LiquidBento';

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
  return NOTE_COLOR_OPTIONS.find((opt) => opt.id === color)?.dotClass ?? 'bg-[#64748B]';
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
  const [showComposerMeta, setShowComposerMeta] = useState(false);

  // Task filters & inline editing
  const [taskFilter, setTaskFilter] = useState<ReminderFilter>('all');
  const [taskSearch, setTaskSearch] = useState('');
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editingTaskText, setEditingTaskText] = useState('');

  // Multi-note state
  const [noteSearch, setNoteSearch] = useState('');
  const [activeNoteId, setActiveNoteId] = useState<string | null>(() => {
    const initial = readStoredNotes(getQuickNotesStorageKey(userId));
    return initial.notes[0]?.id ?? null;
  });
  const [copiedStamp, setCopiedStamp] = useState<number | null>(null);
  const [savedStamp, setSavedStamp] = useState<number | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const loadedKeyRef = useRef<string>(storageKey);
  const todayKey = useMemo(() => getTodayDateKey(), []);

  useEffect(() => {
    if (loadedKeyRef.current !== storageKey) {
      loadedKeyRef.current = storageKey;
      const loaded = readStoredNotes(storageKey);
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
        search: taskSearch,
      }),
    [state.reminders, taskFilter, taskSearch]
  );

  const visibleNotes = useMemo(
    () => filterAndSortNoteDocs(state.notes, noteSearch),
    [state.notes, noteSearch]
  );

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
        dueDate: draftDueDate || undefined,
      })
    );
    setDraft('');
    setSavedStamp(Date.now());
  };

  const handleStartEditTask = (id: string, text: string) => {
    setEditingTaskId(id);
    setEditingTaskText(text);
  };

  const handleCommitEditTask = () => {
    if (!editingTaskId) return;
    const trimmed = editingTaskText.trim();
    if (trimmed) {
      setState((prev) => updateQuickReminder(prev, editingTaskId, { text: trimmed }));
      setSavedStamp(Date.now());
    }
    setEditingTaskId(null);
    setEditingTaskText('');
  };

  const handleCreateNote = () => {
    const result = createQuickNoteDoc(state, {
      title: `Note ${state.notes.length + 1}`,
      content: '',
      color: 'blue',
    });
    setState(result.state);
    setActiveNoteId(result.note.id);
    setTab('notepad');
    setSavedStamp(Date.now());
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
      const nextVisible = filterAndSortNoteDocs(next.notes, noteSearch);
      setActiveNoteId(nextVisible[0]?.id ?? next.notes[0]?.id ?? null);
    }
    setSavedStamp(Date.now());
  };

  const handleDeleteAllNotes = () => {
    setState((prev) => ({
      ...prev,
      notes: [],
      noteText: '',
      updatedAt: new Date().toISOString(),
    }));
    setActiveNoteId(null);
    setSavedStamp(Date.now());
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
        className="rounded-[26px] bg-[#F4F5F6] dark:bg-[#17191D] p-4 sm:p-6 space-y-4"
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

          <div className="max-w-full overflow-x-auto no-scrollbar -mx-1 px-1">
            <LiquidSegmentedControl<QuickNotesTab>
              value={tab}
              onChange={setTab}
              className="flex-nowrap w-max"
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

                        <select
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
                        </select>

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

              {/* Search + Scrollable Liquid Filter Pills */}
              {state.reminders.length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="max-w-full overflow-x-auto no-scrollbar -mx-1 px-1">
                    <LiquidSegmentedControl<ReminderFilter>
                      size="sm"
                      value={taskFilter}
                      onChange={setTaskFilter}
                      className="flex-nowrap w-max"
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
                  <div className="relative w-full sm:w-52 shrink-0">
                    <Search className="w-3.5 h-3.5 text-[#8E96A4] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={taskSearch}
                      onChange={(e) => setTaskSearch(e.target.value)}
                      placeholder="Search tasks..."
                      aria-label="Search tasks"
                      className="w-full h-9 pl-8 pr-8 rounded-full bg-white dark:bg-[#21242B] text-xs text-[#0B0B0D] dark:text-white placeholder:text-[#8E96A4] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20"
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
              )}

              {/* Task Rows */}
              {visibleTasks.length === 0 ? (
                <div className="rounded-[20px] bg-white/80 dark:bg-[#21242B]/70 px-4 py-6 text-center text-[12.5px] text-[#7A818D] dark:text-[#9CA3AF]">
                  {state.reminders.length === 0
                    ? 'No daily reminders yet. Add stock checks, supplier calls, or delivery follow-ups above.'
                    : 'No reminders match your active filter.'}
                </div>
              ) : (
                <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
                  {visibleTasks.map((item) => {
                    const overdue = isReminderOverdue(item, todayKey);
                    const dueToday = isReminderDueToday(item, todayKey);
                    const isEditing = editingTaskId === item.id;
                    return (
                      <div
                        key={item.id}
                        className={`rounded-[18px] bg-white dark:bg-[#21242B] px-3.5 py-3 flex items-start gap-2.5 shadow-[0_2px_8px_rgba(15,23,42,0.04)] transition-all ${
                          item.pinned ? 'ring-1 ring-[var(--accent)]/30' : ''
                        }`}
                      >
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
                            <div className="flex items-center gap-1.5">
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
                                    setEditingTaskId(null);
                                  }
                                }}
                                onBlur={handleCommitEditTask}
                                aria-label="Edit reminder text"
                                className="flex-1 min-w-0 px-2.5 py-1 rounded-full bg-[#F4F5F6] dark:bg-[#17191D] text-[13px] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
                              />
                            </div>
                          ) : (
                            <p
                              className={`text-[13.5px] leading-snug break-words ${
                                item.done
                                  ? 'line-through text-[#8E96A4] dark:text-[#6B7280]'
                                  : 'text-[#0B0B0D] dark:text-[#F3F4F6] font-medium'
                              }`}
                            >
                              {item.text}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${getPriorityBadgeClass(
                                item.priority
                              )}`}
                            >
                              {item.priority === 'medium' ? 'Med' : item.priority}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-[#F4F5F6] dark:bg-[#2B2F38] text-[10px] font-semibold text-[#525866] dark:text-[#D1D5DB] capitalize">
                              {item.category}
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
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setState((prev) => togglePinQuickReminder(prev, item.id));
                              setSavedStamp(Date.now());
                            }}
                            aria-label={item.pinned ? `Unpin "${item.text}"` : `Pin "${item.text}"`}
                            className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                              item.pinned
                                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                : 'text-[#8E96A4] hover:text-[var(--accent)] hover:bg-[#F4F5F6] dark:hover:bg-[#2B2F38]'
                            }`}
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartEditTask(item.id, item.text)}
                            aria-label={`Edit "${item.text}"`}
                            className="w-7 h-7 rounded-full flex items-center justify-center text-[#8E96A4] hover:text-[#0B0B0D] dark:hover:text-white hover:bg-[#F4F5F6] dark:hover:bg-[#2B2F38] transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setState((prev) => deleteQuickReminder(prev, item.id));
                              setSavedStamp(Date.now());
                            }}
                            aria-label={`Delete "${item.text}"`}
                            className="w-7 h-7 rounded-full flex items-center justify-center text-[#8E96A4] hover:text-red-600 dark:hover:text-red-400 hover:bg-[#F4F5F6] dark:hover:bg-[#2B2F38] transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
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
                      setState((prev) => clearCompletedQuickReminders(prev));
                      setSavedStamp(Date.now());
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
                      className="w-full h-9 pl-8 pr-3 rounded-full bg-white dark:bg-[#21242B] text-xs text-[#0B0B0D] dark:text-white placeholder:text-[#8E96A4] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20"
                    />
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

                {visibleNotes.length === 0 ? (
                  <div className="rounded-[18px] bg-white/80 dark:bg-[#21242B]/70 px-4 py-6 text-center text-xs text-[#7A818D] dark:text-[#9CA3AF]">
                    {state.notes.length === 0 ? 'Create your first note.' : 'No matching notes.'}
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-0.5">
                    {visibleNotes.map((doc) => {
                      const isActive = activeNote?.id === doc.id;
                      const noteLabel = doc.title || 'Untitled note';
                      return (
                        <div
                          key={doc.id}
                          className={`w-full rounded-[18px] p-2.5 pl-3 flex items-center gap-1.5 transition-all ${
                            isActive
                              ? 'bg-white dark:bg-[#242832] ring-1 ring-[var(--accent)]/40 shadow-[0_4px_12px_rgba(15,23,42,0.06)]'
                              : 'bg-white/70 dark:bg-[#21242B]/70 hover:bg-white dark:hover:bg-[#242832]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setActiveNoteId(doc.id)}
                            className="flex-1 min-w-0 text-left"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${getColorDotClass(doc.color)}`}
                                />
                                <span className="text-[12.5px] font-bold text-[#0B0B0D] dark:text-white truncate">
                                  {noteLabel}
                                </span>
                              </div>
                              {doc.pinned && <Pin className="w-3 h-3 text-[var(--accent)] shrink-0" />}
                            </div>
                            <p className="text-[11px] text-[#7A818D] dark:text-[#9CA3AF] truncate mt-1">
                              {doc.content.trim() || 'Empty note'}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteNote(doc.id);
                            }}
                            aria-label={`Delete note ${noteLabel}`}
                            title="Delete note"
                            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-[#8E96A4] hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {state.notes.length > 1 && (
                  <div className="flex items-center justify-between px-1 text-[11px] text-[#7A818D] dark:text-[#9CA3AF]">
                    <span className="font-mono-num">{state.notes.length} saved notes</span>
                    <button
                      type="button"
                      onClick={handleDeleteAllNotes}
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
                  <div className="rounded-[22px] bg-white dark:bg-[#21242B] p-4 space-y-3 shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#F0F1F4] dark:border-white/[0.06]">
                      <input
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
                        className="flex-1 min-w-[140px] bg-transparent text-[15px] font-bold tracking-tight text-[#0B0B0D] dark:text-white focus:outline-none"
                      />

                      <div className="flex items-center gap-1.5">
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
                          aria-label={activeNote.pinned ? 'Unpin note' : 'Pin note'}
                          className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                            activeNote.pinned
                              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'bg-[#F4F5F6] dark:bg-[#17191D] text-[#6B7280] hover:text-[var(--accent)]'
                          }`}
                        >
                          <Pin className="w-3.5 h-3.5" />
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
                          onClick={() => handleDeleteNote(activeNote.id)}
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
                      className="w-full bg-transparent text-[13.5px] leading-relaxed text-[#0B0B0D] dark:text-white placeholder:text-[#8E96A4] resize-y focus:outline-none"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F0F1F4] dark:border-white/[0.06] text-[11px] text-[#7A818D] dark:text-[#9CA3AF]">
                      <span className="font-mono-num">
                        {activeNoteStats.words} word{activeNoteStats.words === 1 ? '' : 's'} ·{' '}
                        {activeNoteStats.chars}/{MAX_NOTEPAD_LENGTH} chars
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
    </div>
  );
}
