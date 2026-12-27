import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, NotebookPen, Plus, Trash2 } from 'lucide-react';
import {
  addQuickReminder,
  clearCompletedQuickReminders,
  countQuickReminders,
  deleteQuickReminder,
  getQuickNotesStorageKey,
  MAX_NOTEPAD_LENGTH,
  MAX_REMINDER_LENGTH,
  parseQuickNotesState,
  toggleQuickReminder,
  updateQuickNoteText,
  type QuickNotesState,
} from '../../utils/quickNotes';
import { LIQUID_EASE, LIQUID_GLASS_SPRING } from '../../utils/liquidMotion';
import { LiquidSegmentedControl } from './LiquidBento';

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

export function QuickNotesWidget({
  userId,
  className = '',
}: {
  userId?: string | null;
  className?: string;
}) {
  const storageKey = useMemo(() => getQuickNotesStorageKey(userId), [userId]);
  const [state, setState] = useState<QuickNotesState>(() => readStoredNotes(storageKey));
  const [tab, setTab] = useState<QuickNotesTab>('reminders');
  const [draft, setDraft] = useState('');
  const [savedStamp, setSavedStamp] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const loadedKeyRef = useRef<string>(storageKey);

  // Reload notes when switching signed-in user accounts
  useEffect(() => {
    if (loadedKeyRef.current !== storageKey) {
      loadedKeyRef.current = storageKey;
      setState(readStoredNotes(storageKey));
      setDraft('');
    }
  }, [storageKey]);

  // Persist updates to device storage
  useEffect(() => {
    if (loadedKeyRef.current !== storageKey || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }, [storageKey, state]);

  // Hide transient "Saved" hint cleanly
  useEffect(() => {
    if (savedStamp === null) return;
    const timer = window.setTimeout(() => setSavedStamp(null), 1800);
    return () => window.clearTimeout(timer);
  }, [savedStamp]);

  const counts = useMemo(() => countQuickReminders(state), [state]);
  const todayLabel = useMemo(
    () =>
      new Date().toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }),
    []
  );

  const handleAddReminder = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) {
      inputRef.current?.focus();
      return;
    }
    setState((prev) => addQuickReminder(prev, trimmed));
    setDraft('');
    setSavedStamp(Date.now());
  };

  const handleToggle = (id: string) => {
    setState((prev) => toggleQuickReminder(prev, id));
    setSavedStamp(Date.now());
  };

  const handleDelete = (id: string) => {
    setState((prev) => deleteQuickReminder(prev, id));
    setSavedStamp(Date.now());
  };

  const handleClearCompleted = () => {
    setState((prev) => clearCompletedQuickReminders(prev));
    setSavedStamp(Date.now());
  };

  const handleNoteChange = (value: string) => {
    setState((prev) => updateQuickNoteText(prev, value));
    setSavedStamp(Date.now());
  };

  return (
    <section
      aria-label="Quick Notes and Daily Reminders"
      className={`rounded-[26px] bg-[#F4F5F6] dark:bg-[#17191D] p-4 sm:p-5 space-y-3.5 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-full bg-white dark:bg-[#232730] text-[#0B0B0D] dark:text-white flex items-center justify-center shrink-0 shadow-[0_2px_6px_rgba(15,23,42,0.06)]">
            <NotebookPen className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-[15px] font-bold tracking-tight text-[#0B0B0D] dark:text-white truncate">
                {tab === 'reminders' ? 'Daily Reminders' : 'Scratchpad'}
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#232730] text-[10.5px] font-semibold font-mono-num text-[#525866] dark:text-[#D1D5DB] shadow-[0_1px_4px_rgba(15,23,42,0.05)] whitespace-nowrap">
                {counts.pending > 0 ? `${counts.pending} open` : todayLabel}
              </span>
            </div>
            <p className="text-[11.5px] text-[#7A818D] dark:text-[#9CA3AF] truncate">
              {savedStamp ? 'Saved' : 'Daily reminders & scratchpad'}
            </p>
          </div>
        </div>

        <LiquidSegmentedControl<QuickNotesTab>
          value={tab}
          onChange={setTab}
          options={[
            { id: 'reminders', label: counts.total > 0 ? `Tasks (${counts.pending})` : 'Tasks' },
            { id: 'notepad', label: 'Notepad' },
          ]}
        />
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {tab === 'reminders' ? (
          <motion.div
            key="reminders"
            initial={{ opacity: 0, y: 6, filter: 'blur(3px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -4, filter: 'blur(3px)' }}
            transition={{ ...LIQUID_GLASS_SPRING, filter: { duration: 0.2, ease: LIQUID_EASE } }}
            className="space-y-3"
          >
            <form onSubmit={handleAddReminder} className="flex items-center gap-2">
              <label htmlFor={`quick-note-input-${storageKey}`} className="sr-only">
                Add a daily reminder
              </label>
              <input
                ref={inputRef}
                id={`quick-note-input-${storageKey}`}
                type="text"
                value={draft}
                maxLength={MAX_REMINDER_LENGTH}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Add a reminder for today..."
                className="flex-1 min-w-0 h-10 px-3.5 rounded-full bg-white dark:bg-[#21242B] text-[13px] text-[#0B0B0D] dark:text-white placeholder:text-[#8E96A4] shadow-[0_2px_8px_rgba(15,23,42,0.04)] focus:outline-none focus:ring-2 focus:ring-[#0B0B0D]/15 dark:focus:ring-white/20"
              />
              <motion.button
                type="submit"
                whileTap={{ scale: 0.92 }}
                aria-label="Add reminder"
                className="h-10 px-4 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-[12.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 hover:opacity-90 transition-opacity"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </motion.button>
            </form>

            {state.reminders.length === 0 ? (
              <div className="rounded-[18px] bg-white/80 dark:bg-[#21242B]/70 px-4 py-5 text-center text-[12px] text-[#7A818D] dark:text-[#9CA3AF]">
                No daily reminders yet. Jot down stock checks, follow-ups, or delivery notes.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                {state.reminders.map((item) => (
                  <div
                    key={item.id}
                    className="group rounded-[16px] bg-white dark:bg-[#21242B] px-3 py-2.5 flex items-center gap-2.5 shadow-[0_2px_6px_rgba(15,23,42,0.04)]"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggle(item.id)}
                      aria-label={item.done ? `Mark "${item.text}" incomplete` : `Mark "${item.text}" done`}
                      aria-pressed={item.done}
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                        item.done
                          ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                          : 'border border-[#C9CDD6] dark:border-[#404552] hover:border-[var(--accent)]'
                      }`}
                    >
                      {item.done && <Check className="w-3 h-3 stroke-[2.5]" />}
                    </button>
                    <span
                      className={`flex-1 min-w-0 text-[13px] break-words transition-opacity ${
                        item.done
                          ? 'line-through text-[#8E96A4] dark:text-[#6B7280]'
                          : 'text-[#0B0B0D] dark:text-[#F3F4F6] font-medium'
                      }`}
                    >
                      {item.text}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      aria-label={`Delete "${item.text}"`}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[#8E96A4] hover:text-red-600 dark:hover:text-red-400 hover:bg-[#F4F5F6] dark:hover:bg-[#2B2F38] transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {counts.completed > 0 && (
              <div className="flex items-center justify-between pt-0.5 text-[11.5px] text-[#7A818D] dark:text-[#9CA3AF]">
                <span className="font-mono-num">
                  {counts.completed} of {counts.total} done
                </span>
                <button
                  type="button"
                  onClick={handleClearCompleted}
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
            className="space-y-2"
          >
            <label htmlFor={`quick-notepad-${storageKey}`} className="sr-only">
              Daily scratchpad notes
            </label>
            <textarea
              id={`quick-notepad-${storageKey}`}
              rows={5}
              maxLength={MAX_NOTEPAD_LENGTH}
              value={state.noteText}
              onChange={(e) => handleNoteChange(e.target.value)}
              placeholder="Write daily notes, order memos, supplier numbers, or reminders..."
              className="w-full rounded-[18px] bg-white dark:bg-[#21242B] p-3.5 text-[13px] leading-relaxed text-[#0B0B0D] dark:text-white placeholder:text-[#8E96A4] shadow-[0_2px_8px_rgba(15,23,42,0.04)] resize-y focus:outline-none focus:ring-2 focus:ring-[#0B0B0D]/15 dark:focus:ring-white/20"
            />
            <div className="flex items-center justify-between text-[11px] text-[#7A818D] dark:text-[#9CA3AF]">
              <span className="font-mono-num">
                {state.noteText.length}/{MAX_NOTEPAD_LENGTH}
              </span>
              {state.noteText.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleNoteChange('')}
                  className="font-semibold text-[var(--accent)] hover:underline"
                >
                  Clear note
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
