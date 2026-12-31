import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckSquare,
  Copy,
  Download,
  Edit3,
  FileText,
  Image as ImageIcon,
  Mic,
  Pin,
  PinOff,
  Reply,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatMessage } from '../../types';
import { QUICK_REACTION_EMOJIS } from '../../utils/chatUtils';
import { getChatMessageKind, isChatMessageDownloadable } from '../../utils/chatActions';

export interface MessageActionPanelProps {
  message: ChatMessage | null;
  senderLabel: string;
  currentUid?: string;
  canEdit: boolean;
  canDelete: boolean;
  canPin?: boolean;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onCopy: () => void;
  onDownload?: () => void;
  onTogglePin?: () => void;
  onSelect: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}

export function MessageActionPanel({
  message,
  senderLabel,
  currentUid,
  canEdit,
  canDelete,
  canPin = true,
  onClose,
  onReact,
  onReply,
  onCopy,
  onDownload,
  onTogglePin,
  onSelect,
  onEdit,
  onDelete,
}: MessageActionPanelProps) {
  useEffect(() => {
    if (!message) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [message, onClose]);

  const kind = message ? getChatMessageKind(message) : 'text';
  const downloadable = message ? isChatMessageDownloadable(message) : false;

  return (
    <AnimatePresence>
      {message && (
        <div
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Message options"
          data-testid="message-action-panel"
        >
          {/* Blurred backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/45 backdrop-blur-[3px]"
          />

          {/* Floating sheet / centered panel */}
          <motion.div
            initial={{ opacity: 0, y: 28, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="relative z-10 w-full sm:max-w-[340px] rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#191B20] border border-[#E6E8EC] dark:border-[#2E323C] shadow-2xl overflow-hidden pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:pb-0"
          >
            {/* Mobile grab handle */}
            <div className="sm:hidden flex justify-center pt-2.5 pb-1">
              <span className="w-10 h-1 rounded-full bg-[#D8DCE3] dark:bg-[#3A3E49]" />
            </div>

            {/* Compact preview header */}
            <div className="px-4 pt-3 pb-2.5 flex items-center gap-3 border-b border-[#F0F1F5] dark:border-[#262932]">
              {kind === 'image' && message.attachmentUrl?.startsWith('data:image/') ? (
                <img
                  src={message.attachmentUrl}
                  alt={message.attachmentName || 'Image preview'}
                  className="w-11 h-11 rounded-xl object-cover border border-[#E9EBEF] dark:border-[#30333A] shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                  {kind === 'voice' || kind === 'audio' ? (
                    <Mic className="w-4.5 h-4.5" />
                  ) : kind === 'image' ? (
                    <ImageIcon className="w-4.5 h-4.5" />
                  ) : (
                    <FileText className="w-4.5 h-4.5" />
                  )}
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-[#17191C] dark:text-[#F5F6F8] truncate">
                  {senderLabel}
                </div>
                <p className="text-[11.5px] text-[#6B7280] dark:text-[#9CA3AF] truncate mt-0.5">
                  {kind === 'voice'
                    ? message.text || 'Voice message'
                    : kind === 'image'
                    ? message.attachmentName || message.text || 'Photo'
                    : message.text}
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close options"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#858B95] hover:bg-[#F3F4F6] dark:hover:bg-[#252832] transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Reaction Strip */}
            <div className="px-3 py-2.5 flex items-center justify-between gap-1 border-b border-[#F0F1F5] dark:border-[#262932] bg-[#FAFBFD] dark:bg-[#14161B]">
              {QUICK_REACTION_EMOJIS.map((emoji, idx) => {
                const reacted = Boolean(
                  currentUid && message.reactions?.[emoji]?.includes(currentUid)
                );
                return (
                  <motion.button
                    key={emoji}
                    type="button"
                    initial={{ opacity: 0, scale: 0.6 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: idx * 0.025, type: 'spring', stiffness: 520, damping: 24 }}
                    whileTap={{ scale: 1.25 }}
                    whileHover={{ scale: 1.18 }}
                    onClick={() => {
                      onReact(emoji);
                      onClose();
                    }}
                    aria-label={`React with ${emoji}`}
                    className={`flex-1 h-10 rounded-xl flex items-center justify-center text-xl transition-colors ${
                      reacted
                        ? 'bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]'
                        : 'hover:bg-white dark:hover:bg-[#22252E]'
                    }`}
                  >
                    {emoji}
                  </motion.button>
                );
              })}
            </div>

            {/* Action Menu List */}
            <div className="p-2 grid grid-cols-1 gap-0.5">
              <ActionRow
                icon={<Reply className="w-4 h-4" />}
                label="Reply"
                onClick={() => {
                  onReply();
                  onClose();
                }}
              />
              <ActionRow
                icon={<CheckSquare className="w-4 h-4" />}
                label="Select Messages"
                subtitle="Select text, voice, or images"
                onClick={() => {
                  onSelect();
                  onClose();
                }}
              />
              <ActionRow
                icon={<Copy className="w-4 h-4" />}
                label={kind === 'image' ? 'Copy Caption' : 'Copy Text'}
                onClick={() => {
                  onCopy();
                  onClose();
                }}
              />
              {downloadable && onDownload && (
                <ActionRow
                  icon={<Download className="w-4 h-4" />}
                  label={
                    kind === 'voice' || kind === 'audio'
                      ? 'Download Voice Note'
                      : kind === 'image'
                      ? 'Download Image'
                      : 'Download File'
                  }
                  onClick={() => {
                    onDownload();
                    onClose();
                  }}
                />
              )}
              {canPin && onTogglePin && (
                <ActionRow
                  icon={message.pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                  label={message.pinned ? 'Unpin Message' : 'Pin Message'}
                  onClick={() => {
                    onTogglePin();
                    onClose();
                  }}
                />
              )}
              {canEdit && onEdit && (
                <ActionRow
                  icon={<Edit3 className="w-4 h-4" />}
                  label={kind === 'image' ? 'Edit Caption' : 'Edit Message'}
                  onClick={() => {
                    onEdit();
                    onClose();
                  }}
                />
              )}
              {canDelete && onDelete && (
                <ActionRow
                  icon={<Trash2 className="w-4 h-4" />}
                  label="Delete Message"
                  destructive
                  onClick={() => {
                    onDelete();
                    onClose();
                  }}
                />
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function ActionRow({
  icon,
  label,
  subtitle,
  destructive = false,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  subtitle?: string;
  destructive?: boolean;
  onClick: () => void;
}) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-left transition-colors ${
        destructive
          ? 'text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30'
          : 'text-[#17191C] dark:text-[#F5F6F8] hover:bg-[#F3F4F6] dark:hover:bg-[#23262F]'
      }`}
    >
      <span
        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
          destructive
            ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400'
            : 'bg-[#F3F4F6] dark:bg-[#252832] text-[#4B5563] dark:text-[#C5CAD3]'
        }`}
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] font-medium leading-tight">{label}</div>
        {subtitle && (
          <div className="text-[11px] text-[#858B95] leading-tight mt-0.5">{subtitle}</div>
        )}
      </div>
    </motion.button>
  );
}
