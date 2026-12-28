import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, CheckSquare, Minus, Trash2, X } from 'lucide-react';
import { LIQUID_SPRING } from '../../utils/liquidMotion';

interface SelectionCheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  onChange: () => void;
  ariaLabel: string;
  className?: string;
  size?: 'sm' | 'md';
}

export function SelectionCheckbox({
  checked,
  indeterminate = false,
  onChange,
  ariaLabel,
  className = '',
  size = 'md',
}: SelectionCheckboxProps) {
  const active = checked || indeterminate;
  const boxClass = size === 'sm' ? 'w-4 h-4 rounded-md' : 'w-[18px] h-[18px] rounded-[6px]';

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={indeterminate ? 'mixed' : checked}
      aria-label={ariaLabel}
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
      className={`inline-flex items-center justify-center shrink-0 min-w-[28px] min-h-[28px] rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B0B0D]/30 dark:focus-visible:ring-white/40 transition-transform active:scale-90 ${className}`}
    >
      <span
        className={`${boxClass} inline-flex items-center justify-center border transition-all ${
          active
            ? 'bg-[#0B0B0D] dark:bg-white border-[#0B0B0D] dark:border-white text-white dark:text-[#0B0B0D] shadow-sm'
            : 'bg-white/80 dark:bg-white/[0.06] border-black/[0.22] dark:border-white/[0.26] hover:border-black/[0.45] dark:hover:border-white/[0.5]'
        }`}
      >
        {indeterminate ? (
          <Minus className="w-3 h-3 stroke-[2.5]" />
        ) : checked ? (
          <Check className="w-3 h-3 stroke-[2.5]" />
        ) : null}
      </span>
    </button>
  );
}

interface BulkActionBarProps {
  selectedCount: number;
  totalVisibleCount: number;
  allVisibleSelected: boolean;
  itemLabel?: string;
  onToggleSelectAll: () => void;
  onClear: () => void;
  onDeleteSelected: () => void;
  disabled?: boolean;
  className?: string;
  compact?: boolean;
}

export function BulkActionBar({
  selectedCount,
  totalVisibleCount,
  allVisibleSelected,
  itemLabel = 'item',
  onToggleSelectAll,
  onClear,
  onDeleteSelected,
  disabled = false,
  className = '',
  compact = false,
}: BulkActionBarProps) {
  const pluralLabel = selectedCount === 1 ? itemLabel : `${itemLabel}s`;

  return (
    <AnimatePresence initial={false}>
      {selectedCount > 0 && (
        <motion.div
          initial={{ opacity: 0, y: -8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.98 }}
          transition={{ ...LIQUID_SPRING }}
          className={`flex flex-wrap items-center justify-between gap-2 ${
            compact ? 'px-3 py-2 rounded-2xl' : 'px-3.5 sm:px-4 py-2.5 rounded-2xl'
          } liquid-glass-panel border border-black/[0.1] dark:border-white/[0.14] shadow-[0_12px_30px_-14px_rgba(11,11,13,0.28)] dark:shadow-[0_14px_34px_-14px_rgba(0,0,0,0.6)] ${className}`}
          role="region"
          aria-label="Bulk selection actions"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0B0B0D] dark:bg-white text-white dark:text-[#0B0B0D] text-[11px] font-bold tabular-nums whitespace-nowrap">
              <CheckSquare className="w-3.5 h-3.5" />
              <span>
                {selectedCount} {pluralLabel} selected
              </span>
            </span>

            {totalVisibleCount > 0 && (
              <button
                type="button"
                disabled={disabled}
                onClick={onToggleSelectAll}
                className="px-2.5 py-1.5 min-h-[32px] rounded-full text-[11px] font-semibold bg-black/[0.05] dark:bg-white/[0.08] text-[#17191C] dark:text-[#F5F5F5] hover:bg-black/[0.1] dark:hover:bg-white/[0.14] disabled:opacity-50 whitespace-nowrap transition-colors"
              >
                {allVisibleSelected
                  ? `Deselect visible (${totalVisibleCount})`
                  : `Select all (${totalVisibleCount})`}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={disabled}
              onClick={onClear}
              className="px-2.5 py-1.5 min-h-[34px] rounded-full text-[11px] font-semibold border border-black/[0.08] dark:border-white/[0.12] bg-white/75 dark:bg-white/[0.05] text-[#525866] dark:text-[#D1D5DB] hover:bg-[#F4F5F6] dark:hover:bg-white/[0.12] disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
            >
              <X className="w-3 h-3" />
              <span>Clear</span>
            </button>

            <button
              type="button"
              disabled={disabled}
              onClick={onDeleteSelected}
              className="px-3.5 py-1.5 min-h-[34px] rounded-full text-[11px] font-semibold bg-red-600 hover:bg-red-700 text-white shadow-[0_8px_18px_-8px_rgba(220,38,38,0.55)] disabled:opacity-50 active:scale-[0.97] inline-flex items-center gap-1.5 whitespace-nowrap transition-all"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete ({selectedCount})</span>
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface SelectToggleButtonProps {
  active: boolean;
  onToggle: () => void;
  disabled?: boolean;
  label?: string;
}

export function SelectToggleButton({
  active,
  onToggle,
  disabled = false,
  label = 'Select',
}: SelectToggleButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-full text-xs font-semibold border transition-all active:scale-[0.97] disabled:opacity-50 whitespace-nowrap ${
        active
          ? 'bg-[#0B0B0D] dark:bg-white text-white dark:text-[#0B0B0D] border-[#0B0B0D] dark:border-white'
          : 'bg-white/75 dark:bg-white/[0.06] text-[#525866] dark:text-[#D1D5DB] border-black/[0.08] dark:border-white/[0.12] hover:text-[#0B0B0D] dark:hover:text-white'
      }`}
    >
      <CheckSquare className="w-3.5 h-3.5" />
      <span>{active ? 'Done' : label}</span>
    </button>
  );
}
