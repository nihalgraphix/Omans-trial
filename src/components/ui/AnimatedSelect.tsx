import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import {
  computeDropdownPlacement,
  findNextEnabledIndex,
  findTypeaheadMatch,
  parseSelectChildren,
  type DropdownPlacement,
} from '../../utils/selectDropdown';

export interface AnimatedSelectChangeEvent {
  target: {
    value: string;
    name?: string;
    id?: string;
  };
  currentTarget: {
    value: string;
    name?: string;
    id?: string;
  };
}

export interface AnimatedSelectProps {
  value?: string | number | readonly string[];
  defaultValue?: string | number | readonly string[];
  onChange?: (event: AnimatedSelectChangeEvent) => void;
  children?: React.ReactNode;
  id?: string;
  name?: string;
  className?: string;
  style?: React.CSSProperties;
  disabled?: boolean;
  required?: boolean;
  title?: string;
  tabIndex?: number;
  autoFocus?: boolean;
  placeholder?: string;
  searchable?: boolean;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
  onBlur?: (event: React.FocusEvent<HTMLButtonElement>) => void;
  onFocus?: (event: React.FocusEvent<HTMLButtonElement>) => void;
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
}

const DEFAULT_TRIGGER_CLASSES =
  'rounded-xl border border-[#DFE3E8] dark:border-[#2B303B] bg-white dark:bg-[#191B20] px-3.5 py-2 text-sm text-[#0B0B0D] dark:text-[#F5F5F5]';

function toSingleString(val: string | number | readonly string[] | undefined): string | undefined {
  if (val === undefined) return undefined;
  if (Array.isArray(val)) return String(val[0] ?? '');
  return String(val);
}

/**
 * Strips native-select-only utilities and guarantees flex alignment plus
 * space on the right for the animated ChevronDown icon without double chevrons.
 */
function normalizeTriggerClassName(rawClassName?: string): string {
  const base = (rawClassName || DEFAULT_TRIGGER_CLASSES)
    .replace(/\bappearance-none\b/g, '')
    .replace(/\bpr-\d+(?:\.\d+)?\b/g, '')
    .replace(/\bcursor-pointer\b/g, '')
    .trim();

  const hasWidth = /\bw-full\b|\bw-\[|\bw-\d+\b|\bsm:w-/.test(base);
  const hasMinHeight = /\bmin-h-|\bh-\d+\b|\bh-\[/.test(base);
  const hasLeftPad = /\bpl-|\bpx-/.test(base);

  return [
    'animated-select-trigger relative inline-flex items-center justify-between gap-2 text-left select-none cursor-pointer',
    hasWidth ? '' : 'w-full',
    hasMinHeight ? '' : 'min-h-[38px]',
    hasLeftPad ? '' : 'pl-3.5',
    'pr-3',
    base,
    'focus-visible:outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent-soft)]',
    'disabled:opacity-55 disabled:cursor-not-allowed',
  ]
    .filter(Boolean)
    .join(' ');
}

export function AnimatedSelect({
  value,
  defaultValue,
  onChange,
  children,
  id,
  name,
  className,
  style,
  disabled = false,
  required = false,
  title,
  tabIndex,
  autoFocus,
  placeholder,
  searchable,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  onBlur,
  onFocus,
  onClick,
}: AnimatedSelectProps) {
  const prefersReduced = useReducedMotion();
  const generatedId = useId();
  const listboxId = `${generatedId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const typeaheadRef = useRef('');
  const typeaheadTimerRef = useRef<number | null>(null);

  const options = useMemo(() => parseSelectChildren(children), [children]);

  const isControlled = value !== undefined;
  const [uncontrolledValue, setUncontrolledValue] = useState<string>(
    () => toSingleString(defaultValue) ?? options[0]?.value ?? ''
  );

  const currentValue = isControlled ? (toSingleString(value) ?? '') : uncontrolledValue;
  const selectedIndex = useMemo(
    () => options.findIndex((opt) => opt.value === currentValue),
    [options, currentValue]
  );
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(() =>
    selectedIndex >= 0 ? selectedIndex : findNextEnabledIndex(options, -1, 1)
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [placement, setPlacement] = useState<DropdownPlacement | null>(null);

  const showSearch = searchable ?? options.length > 10;

  const visibleEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const mapped = options.map((opt, originalIndex) => ({ ...opt, originalIndex }));
    if (!showSearch || !q) return mapped;
    return mapped.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.group ? opt.group.toLowerCase().includes(q) : false)
    );
  }, [options, searchQuery, showSearch]);

  const updatePlacement = useCallback(() => {
    const el = triggerRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const estimatedRows = Math.min(options.length, 7);
    const estimatedHeight = estimatedRows * 38 + (showSearch ? 52 : 0) + 16;
    const longestLabel = options.reduce((max, o) => Math.max(max, o.label.length), 0);
    const suggestedMin = Math.min(340, Math.max(168, Math.round(longestLabel * 7.2 + 52)));

    setPlacement(
      computeDropdownPlacement({
        anchorTop: rect.top,
        anchorBottom: rect.bottom,
        anchorLeft: rect.left,
        anchorWidth: rect.width,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        estimatedHeight,
        minWidth: suggestedMin,
      })
    );
  }, [options, showSearch]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePlacement();
  }, [open, updatePlacement, searchQuery]);

  useEffect(() => {
    if (!open) return;
    const handleViewportChange = () => updatePlacement();
    window.addEventListener('resize', handleViewportChange, { passive: true });
    window.addEventListener('scroll', handleViewportChange, { passive: true, capture: true });
    return () => {
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, { capture: true });
    };
  }, [open, updatePlacement]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      setSearchQuery('');
      return;
    }
    const startIdx = selectedIndex >= 0 ? selectedIndex : findNextEnabledIndex(options, -1, 1);
    setHighlightedIndex(startIdx);
    if (showSearch) {
      window.requestAnimationFrame(() => searchRef.current?.focus());
    }
    window.requestAnimationFrame(() => {
      const activeEl = listRef.current?.querySelector('[data-selected="true"]') as HTMLElement | null;
      activeEl?.scrollIntoView({ block: 'nearest' });
    });
  }, [open, selectedIndex, options, showSearch]);

  useEffect(() => {
    return () => {
      if (typeaheadTimerRef.current !== null) {
        window.clearTimeout(typeaheadTimerRef.current);
      }
    };
  }, []);

  const commitValue = useCallback(
    (nextValue: string) => {
      if (!isControlled) {
        setUncontrolledValue(nextValue);
      }
      setOpen(false);
      if (onChange) {
        const target = { value: nextValue, name, id };
        onChange({ target, currentTarget: target });
      }
      triggerRef.current?.focus();
    },
    [id, isControlled, name, onChange]
  );

  const handleTriggerClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    onClick?.(e);
    if (disabled) return;
    e.stopPropagation();
    setOpen((prev) => !prev);
  };

  const handleTypeahead = (key: string) => {
    typeaheadRef.current += key;
    if (typeaheadTimerRef.current !== null) {
      window.clearTimeout(typeaheadTimerRef.current);
    }
    typeaheadTimerRef.current = window.setTimeout(() => {
      typeaheadRef.current = '';
    }, 550);

    const match = findTypeaheadMatch(options, typeaheadRef.current);
    if (match >= 0) {
      setHighlightedIndex(match);
      if (!open) {
        commitValue(options[match].value);
      } else {
        const el = listRef.current?.querySelector(`[data-option-index="${match}"]`) as HTMLElement | null;
        el?.scrollIntoView({ block: 'nearest' });
      }
    }
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        const next = findNextEnabledIndex(options, highlightedIndex, 1);
        if (next >= 0) setHighlightedIndex(next);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        const prev = findNextEnabledIndex(options, highlightedIndex, -1);
        if (prev >= 0) setHighlightedIndex(prev);
      }
    } else if (e.key === 'Home' && open) {
      e.preventDefault();
      const first = findNextEnabledIndex(options, -1, 1);
      if (first >= 0) setHighlightedIndex(first);
    } else if (e.key === 'End' && open) {
      e.preventDefault();
      const last = findNextEnabledIndex(options, 0, -1);
      if (last >= 0) setHighlightedIndex(last);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else if (highlightedIndex >= 0 && options[highlightedIndex] && !options[highlightedIndex].disabled) {
        commitValue(options[highlightedIndex].value);
      }
    } else if (e.key === 'Tab' && open) {
      setOpen(false);
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      handleTypeahead(e.key);
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const visiblePos = visibleEntries.findIndex((entry) => entry.originalIndex === highlightedIndex);
      const next = findNextEnabledIndex(visibleEntries, visiblePos, 1);
      if (next >= 0) setHighlightedIndex(visibleEntries[next].originalIndex);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const visiblePos = visibleEntries.findIndex((entry) => entry.originalIndex === highlightedIndex);
      const prev = findNextEnabledIndex(visibleEntries, visiblePos, -1);
      if (prev >= 0) setHighlightedIndex(visibleEntries[prev].originalIndex);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const active =
        visibleEntries.find((entry) => entry.originalIndex === highlightedIndex && !entry.disabled) ||
        visibleEntries.find((entry) => !entry.disabled);
      if (active) commitValue(active.value);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  const triggerClasses = useMemo(() => normalizeTriggerClassName(className), [className]);
  const displayLabel = selectedOption?.label ?? placeholder ?? options[0]?.label ?? '';

  const menuNode =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {open && placement && (
              <motion.div
                ref={panelRef}
                role="presentation"
                initial={
                  prefersReduced
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        scale: 0.955,
                        y: placement.side === 'bottom' ? -8 : 8,
                        filter: 'blur(3px)',
                      }
                }
                animate={
                  prefersReduced
                    ? { opacity: 1 }
                    : { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }
                }
                exit={
                  prefersReduced
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        scale: 0.965,
                        y: placement.side === 'bottom' ? -6 : 6,
                        filter: 'blur(2px)',
                      }
                }
                transition={
                  prefersReduced
                    ? { duration: 0.1 }
                    : { type: 'spring', stiffness: 460, damping: 32, mass: 0.72 }
                }
                style={{
                  position: 'fixed',
                  top: placement.side === 'bottom' ? placement.top : undefined,
                  bottom:
                    placement.side === 'top'
                      ? Math.max(10, window.innerHeight - placement.top)
                      : undefined,
                  left: placement.left,
                  width: placement.width,
                  maxHeight: placement.maxHeight,
                  transformOrigin: placement.transformOrigin,
                  zIndex: 120,
                }}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                className="dropdown-glass-panel flex flex-col overflow-hidden rounded-2xl p-1.5"
              >
                {showSearch && (
                  <div className="relative mb-1 shrink-0">
                    <Search className="w-3.5 h-3.5 text-[#858B95] dark:text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={searchRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={handleSearchKeyDown}
                      placeholder="Filter options..."
                      aria-label="Filter dropdown options"
                      className="w-full h-8 pl-8 pr-7 rounded-xl text-xs bg-black/[0.035] dark:bg-white/[0.06] border border-transparent focus:border-[var(--accent)] text-[#0B0B0D] dark:text-[#F5F5F5] placeholder:text-[#858B95] dark:placeholder:text-[#9CA3AF]"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear filter"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-[#858B95] hover:text-[#0B0B0D] dark:hover:text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                <div
                  ref={listRef}
                  id={listboxId}
                  role="listbox"
                  data-lenis-prevent
                  aria-label={ariaLabel}
                  className="overflow-y-auto overflow-x-hidden flex-1 space-y-0.5 pr-0.5"
                >
                  {visibleEntries.length === 0 ? (
                    <div className="px-3 py-5 text-center text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                      No matching options
                    </div>
                  ) : (
                    visibleEntries.map((opt, visIdx) => {
                      const prevGroup = visIdx > 0 ? visibleEntries[visIdx - 1].group : undefined;
                      const showGroupHeader = opt.group && opt.group !== prevGroup;
                      const isSelected = opt.value === currentValue;
                      const isHighlighted = opt.originalIndex === highlightedIndex;

                      return (
                        <React.Fragment key={`${opt.value}-${opt.originalIndex}`}>
                          {showGroupHeader && (
                            <div className="px-2.5 pt-2 pb-1 text-[10.5px] font-semibold tracking-wider uppercase text-[#858B95] dark:text-[#9CA3AF] select-none">
                              {opt.group}
                            </div>
                          )}
                          <motion.button
                            type="button"
                            role="option"
                            data-option-index={opt.originalIndex}
                            data-selected={isSelected ? 'true' : 'false'}
                            aria-selected={isSelected}
                            disabled={opt.disabled}
                            initial={
                              prefersReduced || visIdx >= 10
                                ? false
                                : { opacity: 0, y: placement.side === 'bottom' ? -4 : 4 }
                            }
                            animate={{ opacity: 1, y: 0 }}
                            transition={
                              prefersReduced || visIdx >= 10
                                ? { duration: 0.01 }
                                : {
                                    duration: 0.18,
                                    delay: Math.min(visIdx * 0.018, 0.14),
                                    ease: [0.22, 1, 0.36, 1],
                                  }
                            }
                            onMouseEnter={() => {
                              if (!opt.disabled) setHighlightedIndex(opt.originalIndex);
                            }}
                            onClick={() => {
                              if (!opt.disabled) commitValue(opt.value);
                            }}
                            className={`animated-select-option group w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-[12.5px] leading-snug text-left transition-[background-color,color,transform] duration-200 ${
                              opt.disabled
                                ? 'opacity-40 cursor-not-allowed text-[#6B7280]'
                                : isSelected
                                ? 'font-semibold'
                                : isHighlighted
                                ? 'bg-black/[0.045] dark:bg-white/[0.08] text-[#0B0B0D] dark:text-white font-medium'
                                : 'text-[#374151] dark:text-[#D1D5DB] hover:bg-black/[0.045] dark:hover:bg-white/[0.08] hover:text-[#0B0B0D] dark:hover:text-white font-medium'
                            }`}
                          >
                            <span className="truncate">{opt.label}</span>
                            <AnimatePresence initial={false}>
                              {isSelected && (
                                <motion.span
                                  initial={prefersReduced ? { opacity: 1 } : { opacity: 0, scale: 0.5 }}
                                  animate={{ opacity: 1, scale: 1 }}
                                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.5 }}
                                  transition={{ type: 'spring', stiffness: 520, damping: 28 }}
                                  className="animated-select-check shrink-0"
                                >
                                  <Check className="w-3.5 h-3.5" strokeWidth={2.4} />
                                </motion.span>
                              )}
                            </AnimatePresence>
                          </motion.button>
                        </React.Fragment>
                      );
                    })
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <>
      {name ? <input type="hidden" name={name} value={currentValue} required={required} /> : null}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid}
        aria-required={required || undefined}
        data-open={open ? 'true' : 'false'}
        disabled={disabled}
        title={title}
        tabIndex={tabIndex}
        autoFocus={autoFocus}
        style={style}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
        onBlur={onBlur}
        onFocus={onFocus}
        className={triggerClasses}
      >
        <span className="truncate min-w-0 flex-1">{displayLabel}</span>
        <motion.span
          aria-hidden="true"
          animate={{ rotate: open ? 180 : 0 }}
          transition={
            prefersReduced
              ? { duration: 0.01 }
              : { type: 'spring', stiffness: 420, damping: 28 }
          }
          className="shrink-0 inline-flex items-center justify-center text-[#6B7280] dark:text-[#9CA3AF]"
        >
          <ChevronDown className="w-3.5 h-3.5" strokeWidth={2} />
        </motion.span>
      </button>
      {menuNode}
    </>
  );
}
