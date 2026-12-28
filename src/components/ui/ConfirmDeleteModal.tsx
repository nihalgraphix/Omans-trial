import React, { useEffect, useId, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { LIQUID_EASE, LIQUID_SPRING } from '../../utils/liquidMotion';
import { Modal } from './Primitives';

interface ConfirmDeleteModalProps {
  open: boolean;
  title: string;
  itemName?: string;
  itemCount?: number;
  itemPreview?: string[];
  description: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => Promise<void> | void;
}

export function ConfirmDeleteModal({
  open,
  title,
  itemName,
  itemCount,
  itemPreview,
  description,
  confirmLabel = 'Delete Permanently',
  onCancel,
  onConfirm,
}: ConfirmDeleteModalProps) {
  const [step, setStep] = useState<'review' | 'confirm'>('review');
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const checkboxId = useId();

  const resolvedCount =
    typeof itemCount === 'number'
      ? itemCount
      : itemPreview && itemPreview.length > 0
        ? itemPreview.length
        : 1;
  const isBulk = resolvedCount > 1;
  const previewList = (itemPreview || []).slice(0, 5);
  const remainingPreviewCount =
    Math.max(0, (itemCount ?? itemPreview?.length ?? 0) - previewList.length);

  useEffect(() => {
    if (open) {
      setStep('review');
      setAcknowledged(false);
      setErrorMsg(null);
      setBusy(false);
    }
  }, [open, title, itemName, itemCount]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  const handleConfirm = async () => {
    if (!acknowledged || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await onConfirm();
      onCancel();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to complete deletion. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const subtitle = itemName || (isBulk ? `${resolvedCount} selected items` : undefined);
  const finalButtonLabel = isBulk
    ? confirmLabel === 'Delete Permanently'
      ? `Delete ${resolvedCount} Items`
      : confirmLabel
    : confirmLabel;

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onCancel();
      }}
      title={title}
      subtitle={subtitle}
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        {/* Two-step progress indicator */}
        <div
          className="flex items-center gap-2 text-[11px] font-semibold"
          aria-label="Delete confirmation progress"
        >
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition-colors ${
              step === 'review'
                ? 'bg-[#0B0B0D] text-white border-[#0B0B0D] dark:bg-white dark:text-[#0B0B0D] dark:border-white'
                : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
            }`}
          >
            {step === 'confirm' ? (
              <Check className="w-3 h-3" />
            ) : (
              <span className="w-4 h-4 rounded-full bg-white/20 dark:bg-black/15 inline-flex items-center justify-center text-[10px]">
                1
              </span>
            )}
            <span>Review</span>
          </span>
          <div className="flex-1 h-px bg-black/[0.08] dark:bg-white/[0.12]" />
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition-colors ${
              step === 'confirm'
                ? 'bg-red-600 text-white border-red-600'
                : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#6B7280] dark:text-[#9CA3AF] border-black/[0.06] dark:border-white/[0.08]'
            }`}
          >
            <span
              className={`w-4 h-4 rounded-full inline-flex items-center justify-center text-[10px] ${
                step === 'confirm' ? 'bg-white/20' : 'bg-black/[0.08] dark:bg-white/[0.1]'
              }`}
            >
              2
            </span>
            <span>Confirm Delete</span>
          </span>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {step === 'review' ? (
            <motion.div
              key="step-review"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.18, ease: LIQUID_EASE }}
              className="space-y-4"
            >
              <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-amber-50/85 dark:bg-amber-500/12 backdrop-blur-sm border border-amber-200/80 dark:border-amber-500/25 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div className="space-y-1">
                  <p className="font-semibold">Step 1 of 2 — Review before deleting</p>
                  <p className="leading-relaxed opacity-90">{description}</p>
                </div>
              </div>

              {previewList.length > 0 && (
                <div className="rounded-2xl border border-black/[0.07] dark:border-white/[0.09] bg-[#F4F5F6]/80 dark:bg-white/[0.04] p-3">
                  <p className="text-[11px] font-semibold text-[#525866] dark:text-[#9CA3AF] mb-2">
                    {isBulk
                      ? `Items to delete (${resolvedCount}):`
                      : 'Item to delete:'}
                  </p>
                  <ul className="space-y-1 text-xs text-[#17191C] dark:text-[#E5E7EB]">
                    {previewList.map((label, idx) => (
                      <li key={`${label}-${idx}`} className="flex items-center gap-2 min-w-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-red-500/80 shrink-0" />
                        <span className="truncate">{label}</span>
                      </li>
                    ))}
                  </ul>
                  {remainingPreviewCount > 0 && (
                    <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] mt-1.5 font-medium">
                      +{remainingPreviewCount} more {remainingPreviewCount === 1 ? 'item' : 'items'}
                    </p>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onCancel}
                  className="px-4 py-2.5 min-h-[40px] rounded-full text-xs font-semibold border border-black/[0.08] dark:border-white/[0.12] bg-white/75 dark:bg-white/[0.06] text-[#17191C] dark:text-[#F5F5F5] hover:bg-[#F4F5F6] dark:hover:bg-white/[0.12] whitespace-nowrap transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAcknowledged(false);
                    setErrorMsg(null);
                    setStep('confirm');
                  }}
                  className="px-4 py-2.5 min-h-[40px] rounded-full text-xs font-semibold bg-[#0B0B0D] dark:bg-white text-white dark:text-[#0B0B0D] hover:opacity-90 active:scale-[0.98] inline-flex items-center gap-1.5 whitespace-nowrap transition-all"
                >
                  <span>Continue to Delete</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="step-confirm"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={{ ...LIQUID_SPRING }}
              className="space-y-4"
            >
              <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-red-50/85 dark:bg-red-500/12 backdrop-blur-sm border border-red-200/80 dark:border-red-500/25 text-xs text-red-700 dark:text-red-300">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">Step 2 of 2 — Final safety check</p>
                  <p className="leading-relaxed">
                    {isBulk
                      ? `Confirm below to permanently remove ${resolvedCount} selected items.`
                      : 'Confirm below to permanently remove this item. This prevents accidental single-tap deletions.'}
                  </p>
                </div>
              </div>

              <label
                htmlFor={checkboxId}
                className={`flex items-center gap-3 p-3 rounded-2xl border cursor-pointer select-none transition-colors ${
                  acknowledged
                    ? 'border-red-500/50 bg-red-500/[0.06] dark:bg-red-500/[0.12]'
                    : 'border-black/[0.08] dark:border-white/[0.12] bg-white/60 dark:bg-white/[0.04] hover:bg-white/90 dark:hover:bg-white/[0.07]'
                }`}
              >
                <input
                  id={checkboxId}
                  type="checkbox"
                  checked={acknowledged}
                  disabled={busy}
                  onChange={(e) => setAcknowledged(e.target.checked)}
                  className="sr-only peer"
                />
                <span
                  aria-hidden="true"
                  className={`w-[18px] h-[18px] rounded-[6px] inline-flex items-center justify-center shrink-0 border transition-all peer-focus-visible:ring-2 peer-focus-visible:ring-red-500/50 ${
                    acknowledged
                      ? 'bg-red-600 border-red-600 text-white shadow-sm'
                      : 'bg-white/90 dark:bg-white/[0.06] border-black/[0.24] dark:border-white/[0.28]'
                  }`}
                >
                  {acknowledged && <Check className="w-3 h-3 stroke-[2.75]" />}
                </span>
                <span className="text-xs font-medium text-[#17191C] dark:text-[#F5F5F5] leading-snug">
                  {isBulk
                    ? `Yes, I want to permanently delete these ${resolvedCount} items`
                    : 'Yes, I understand this deletion cannot be undone'}
                </span>
              </label>

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-medium text-red-700 dark:text-red-300"
                >
                  {errorMsg}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setErrorMsg(null);
                    setStep('review');
                  }}
                  className="px-3.5 py-2.5 min-h-[40px] rounded-full text-xs font-semibold border border-black/[0.08] dark:border-white/[0.12] bg-white/75 dark:bg-white/[0.06] text-[#525866] dark:text-[#D1D5DB] hover:text-[#0B0B0D] dark:hover:text-white hover:bg-[#F4F5F6] dark:hover:bg-white/[0.12] disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onCancel}
                    className="px-4 py-2.5 min-h-[40px] rounded-full text-xs font-semibold border border-black/[0.08] dark:border-white/[0.12] bg-white/75 dark:bg-white/[0.06] text-[#17191C] dark:text-[#F5F5F5] hover:bg-[#F4F5F6] dark:hover:bg-white/[0.12] disabled:opacity-50 whitespace-nowrap transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy || !acknowledged}
                    onClick={() => void handleConfirm()}
                    className="px-4 py-2.5 min-h-[40px] rounded-full text-xs font-semibold bg-red-600 hover:bg-red-700 text-white shadow-[0_8px_20px_-8px_rgba(220,38,38,0.5)] disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98] inline-flex items-center gap-1.5 whitespace-nowrap transition-all"
                  >
                    {busy ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Deleting...</span>
                      </>
                    ) : (
                      <>
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{finalButtonLabel}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Modal>
  );
}
