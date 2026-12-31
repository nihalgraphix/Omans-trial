import React from 'react';
import { motion } from 'motion/react';
import { CheckCheck, Copy, Download, Trash2, X } from 'lucide-react';
import type { ChatMessage } from '../../types';
import {
  collectDownloadableMedia,
  summarizeSelectedMessageKinds,
} from '../../utils/chatActions';

export interface MultiSelectActionBarProps {
  selectedMessages: ChatMessage[];
  totalVisibleCount: number;
  deletableCount: number;
  onCancel: () => void;
  onToggleSelectAll: () => void;
  onCopySelected: () => void;
  onDownloadSelected: () => void;
  onDeleteSelected: () => void;
}

export function MultiSelectActionBar({
  selectedMessages,
  totalVisibleCount,
  deletableCount,
  onCancel,
  onToggleSelectAll,
  onCopySelected,
  onDownloadSelected,
  onDeleteSelected,
}: MultiSelectActionBarProps) {
  const count = selectedMessages.length;
  const allSelected = totalVisibleCount > 0 && count >= totalVisibleCount;
  const summary = summarizeSelectedMessageKinds(selectedMessages);
  const downloadableCount = collectDownloadableMedia(selectedMessages).length;

  const breakdownParts: string[] = [];
  if (summary.text > 0) breakdownParts.push(`${summary.text} text`);
  if (summary.image > 0) breakdownParts.push(`${summary.image} ${summary.image === 1 ? 'image' : 'images'}`);
  if (summary.voice > 0) breakdownParts.push(`${summary.voice} voice`);
  if (summary.other > 0) breakdownParts.push(`${summary.other} other`);

  return (
    <motion.div
      data-testid="multi-select-action-bar"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2.5 rounded-2xl bg-white dark:bg-[#191B20] border border-[var(--accent)]/40 shadow-sm"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Exit selection mode"
          className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F3F4F6] dark:bg-[#252832] text-[#17191C] dark:text-[#F5F6F8] hover:bg-[#E5E7EB] dark:hover:bg-[#313542] shrink-0 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="min-w-0">
          <div className="text-xs font-semibold text-[#17191C] dark:text-[#F5F6F8] font-mono-num">
            {count} selected
          </div>
          {breakdownParts.length > 0 && (
            <div className="text-[10.5px] text-[#6B7280] dark:text-[#9CA3AF] truncate">
              {breakdownParts.join(' · ')}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          onClick={onToggleSelectAll}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#E6E8EC] dark:border-[#2E323C] text-[11.5px] font-medium text-[#374151] dark:text-[#D1D5DB] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
        >
          <CheckCheck className="w-3.5 h-3.5" />
          <span>{allSelected ? 'Clear' : 'All'}</span>
        </button>

        <button
          type="button"
          disabled={count === 0}
          onClick={onCopySelected}
          aria-label="Copy selected messages"
          title="Copy selected text"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#E6E8EC] dark:border-[#2E323C] text-[11.5px] font-medium text-[#374151] dark:text-[#D1D5DB] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40 transition-colors"
        >
          <Copy className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Copy</span>
        </button>

        {downloadableCount > 0 && (
          <button
            type="button"
            onClick={onDownloadSelected}
            aria-label={`Download ${downloadableCount} media files`}
            title={`Download ${downloadableCount} selected media`}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#E6E8EC] dark:border-[#2E323C] text-[11.5px] font-medium text-[#374151] dark:text-[#D1D5DB] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="font-mono-num">{downloadableCount}</span>
          </button>
        )}

        <button
          type="button"
          disabled={deletableCount === 0}
          onClick={onDeleteSelected}
          aria-label="Delete selected messages"
          title={
            deletableCount === 0
              ? 'You can only delete your own messages'
              : `Delete ${deletableCount} message${deletableCount === 1 ? '' : 's'}`
          }
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-red-600 text-white text-[11.5px] font-semibold hover:bg-red-700 disabled:opacity-40 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Delete{deletableCount > 0 ? ` (${deletableCount})` : ''}</span>
        </button>
      </div>
    </motion.div>
  );
}
