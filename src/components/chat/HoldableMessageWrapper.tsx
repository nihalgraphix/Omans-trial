import React from 'react';
import { Check } from 'lucide-react';
import { useLongPress } from './useLongPress';

export interface HoldableMessageWrapperProps {
  id: string;
  selectMode: boolean;
  selected: boolean;
  align: 'left' | 'right';
  highlighted?: boolean;
  onLongPress: () => void;
  onToggleSelect: () => void;
  children: React.ReactNode;
}

/**
 * Wraps any chat message (text, voice, image, poll, event, document) with:
 * - long-press (~420ms) / right-click trigger to open the MessageActionPanel
 * - animated selection checkbox & full-row tap-to-toggle when multi-select mode is active
 */
export function HoldableMessageWrapper({
  id,
  selectMode,
  selected,
  align,
  highlighted = false,
  onLongPress,
  onToggleSelect,
  children,
}: HoldableMessageWrapperProps) {
  const longPressHandlers = useLongPress({
    delayMs: 420,
    disabled: selectMode,
    onLongPress,
    onContextMenu: onLongPress,
  });

  const handleRowClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!selectMode) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-ignore-select-toggle]')) return;
    e.preventDefault();
    e.stopPropagation();
    onToggleSelect();
  };

  return (
    <div
      id={id}
      {...longPressHandlers}
      onClick={handleRowClick}
      className={`group rounded-2xl transition-colors select-none sm:select-text ${
        selectMode ? 'cursor-pointer py-1 px-1.5 -mx-1.5' : ''
      } ${
        selected
          ? 'bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]/40'
          : highlighted
          ? 'bg-[var(--accent-soft)] p-2 -mx-2'
          : selectMode
          ? 'hover:bg-black/[0.03] dark:hover:bg-white/[0.03]'
          : ''
      }`}
    >
      <div
        className={`flex items-center gap-2.5 ${
          align === 'right' ? 'justify-end' : 'justify-start'
        }`}
      >
        {selectMode && align === 'left' && (
          <SelectionDot selected={selected} onClick={onToggleSelect} />
        )}
        <div
          className={`flex-1 min-w-0 flex flex-col ${
            align === 'right' ? 'items-end' : 'items-start'
          }`}
        >
          {children}
        </div>
        {selectMode && align === 'right' && (
          <SelectionDot selected={selected} onClick={onToggleSelect} />
        )}
      </div>
    </div>
  );
}

function SelectionDot({
  selected,
  onClick,
}: {
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-ignore-select-toggle
      aria-label={selected ? 'Deselect message' : 'Select message'}
      aria-pressed={selected}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${
        selected
          ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-foreground)] scale-105'
          : 'border-[#CBD2DC] dark:border-[#4B5160] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]'
      }`}
    >
      {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
    </button>
  );
}
