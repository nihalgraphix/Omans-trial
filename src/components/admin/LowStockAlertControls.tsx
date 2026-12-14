import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  OctagonAlert,
  RotateCcw,
  SlidersHorizontal,
  TrendingDown,
} from 'lucide-react';
import type { LowStockThresholdConfig } from '../../types';
import {
  DEFAULT_LOW_STOCK_CONFIG,
  evaluateProductStockStatus,
  normalizeLowStockConfig,
  type StockWarningEvaluation,
} from '../../utils/lowStockAlerts';
import { Modal } from '../ui/Primitives';

export function StockWarningBadge({
  evaluation,
  showHealthy = true,
  compact = false,
}: {
  evaluation: StockWarningEvaluation;
  showHealthy?: boolean;
  compact?: boolean;
}) {
  if (evaluation.severity === 'healthy' && !showHealthy) {
    return (
      <span className="text-xs text-[#858B95]" title={evaluation.hint}>
        —
      </span>
    );
  }

  const styleMap: Record<
    StockWarningEvaluation['severity'],
    {
      container: string;
      icon: React.ReactNode;
      hintColor: string;
    }
  > = {
    out: {
      container:
        'bg-red-600 text-white border border-red-700/80 shadow-xs dark:bg-red-600/90 dark:border-red-500/70',
      icon: <OctagonAlert className="w-3.5 h-3.5 shrink-0" />,
      hintColor: 'text-red-600 dark:text-red-400',
    },
    critical: {
      container:
        'bg-red-50 text-red-700 border border-red-200 dark:bg-red-950/45 dark:text-red-300 dark:border-red-800/70',
      icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" />,
      hintColor: 'text-red-600 dark:text-red-400',
    },
    low: {
      container:
        'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/45 dark:text-amber-300 dark:border-amber-800/70',
      icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" />,
      hintColor: 'text-amber-700 dark:text-amber-400',
    },
    watch: {
      container:
        'bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60',
      icon: <TrendingDown className="w-3.5 h-3.5 shrink-0" />,
      hintColor: 'text-sky-700 dark:text-sky-400',
    },
    healthy: {
      container:
        'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/35 dark:text-emerald-300 dark:border-emerald-800/60',
      icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
      hintColor: 'text-[#858B95]',
    },
  };

  const styles = styleMap[evaluation.severity];

  return (
    <div className="inline-flex flex-col items-start gap-0.5" title={evaluation.hint}>
      <span
        className={`inline-flex items-center gap-1.5 rounded-lg font-semibold leading-none whitespace-nowrap ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-[11px]'
        } ${styles.container}`}
      >
        {styles.icon}
        <span>{evaluation.label}</span>
      </span>
      {!compact && evaluation.severity !== 'healthy' && (
        <span className={`text-[10px] font-mono-num leading-tight ${styles.hintColor}`}>
          {evaluation.hint}
        </span>
      )}
    </div>
  );
}

export function LowStockThresholdModal({
  open,
  onClose,
  config,
  activeProductsCount,
  onSave,
  onApplyAllProducts,
}: {
  open: boolean;
  onClose: () => void;
  config: LowStockThresholdConfig;
  activeProductsCount: number;
  onSave: (next: LowStockThresholdConfig) => Promise<void>;
  onApplyAllProducts: (threshold: number) => Promise<void>;
}) {
  const [draft, setDraft] = useState<LowStockThresholdConfig>(() => normalizeLowStockConfig(config));
  const [saving, setSaving] = useState(false);
  const [applyingAll, setApplyingAll] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(normalizeLowStockConfig(config));
    }
  }, [open, config]);

  const previewThreshold = Math.max(1, draft.globalThreshold || 10);
  const sampleOut = evaluateProductStockStatus({ availableStock: 0, minStockLevel: previewThreshold }, draft);
  const sampleCritical = evaluateProductStockStatus(
    {
      availableStock: Math.max(1, Math.floor((previewThreshold * Math.max(draft.criticalPercent, 1)) / 100)),
      minStockLevel: previewThreshold,
    },
    draft
  );
  const sampleLow = evaluateProductStockStatus(
    { availableStock: previewThreshold, minStockLevel: previewThreshold },
    draft
  );
  const sampleWatch = evaluateProductStockStatus(
    { availableStock: previewThreshold + 1, minStockLevel: previewThreshold },
    draft
  );
  const sampleHealthy = evaluateProductStockStatus(
    { availableStock: previewThreshold * 3 + 5, minStockLevel: previewThreshold },
    draft
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(normalizeLowStockConfig(draft));
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleBulkApply = async () => {
    setApplyingAll(true);
    try {
      const normalized = normalizeLowStockConfig(draft);
      await onApplyAllProducts(normalized.globalThreshold);
    } finally {
      setApplyingAll(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Low-Stock Warning Thresholds & Badges"
      subtitle="Customize when warning badges appear in the Inventory Control table."
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSave} className="space-y-5">
        {/* Mode Switch */}
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#858B95]">
            Threshold Evaluation Mode
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setDraft((prev) => ({ ...prev, mode: 'per_product' }))}
              className={`p-3.5 rounded-xl border text-left transition-colors ${
                draft.mode === 'per_product'
                  ? 'border-[var(--accent)] bg-[var(--accent)]/5'
                  : 'border-[#E9EBEF] dark:border-[#30333A] hover:border-[#C7CCD6]'
              }`}
            >
              <div className="text-xs font-semibold">Per-Product Thresholds (Recommended)</div>
              <div className="text-[11px] text-[#858B95] mt-0.5">
                Each SKU uses its own editable Min Level directly inside the table.
              </div>
            </button>

            <button
              type="button"
              onClick={() => setDraft((prev) => ({ ...prev, mode: 'global' }))}
              className={`p-3.5 rounded-xl border text-left transition-colors ${
                draft.mode === 'global'
                  ? 'border-[var(--accent)] bg-[var(--accent)]/5'
                  : 'border-[#E9EBEF] dark:border-[#30333A] hover:border-[#C7CCD6]'
              }`}
            >
              <div className="text-xs font-semibold">Global Uniform Threshold</div>
              <div className="text-[11px] text-[#858B95] mt-0.5">
                Apply one consistent low-stock threshold across every product.
              </div>
            </button>
          </div>
        </div>

        {/* Numeric Rules */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">
              {draft.mode === 'global' ? 'Global Low-Stock Min' : 'Default / Bulk Min Units'}
            </label>
            <input
              type="number"
              min={0}
              max={100000}
              value={draft.globalThreshold}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, globalThreshold: Math.max(0, Number(e.target.value) || 0) }))
              }
              className="w-full px-3 py-2 text-sm font-mono-num rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
            <div className="text-[11px] text-[#858B95] mt-1">
              Triggers {draft.lowLabel} at or below this count.
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">
              Critical Tier (% of Min)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              value={draft.criticalPercent}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  criticalPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono-num rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
            <div className="text-[11px] text-[#858B95] mt-1">
              0% disables Critical; 50% flags half or less of min.
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">
              Near-Low Watch Buffer (%)
            </label>
            <input
              type="number"
              min={0}
              max={200}
              value={draft.watchBufferPercent}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  watchBufferPercent: Math.max(0, Math.min(200, Number(e.target.value) || 0)),
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono-num rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
            <div className="text-[11px] text-[#858B95] mt-1">
              0% hides Near Low; 25% warns slightly above min.
            </div>
          </div>
        </div>

        {/* Optional Bulk Copy Action for Per-Product Mode */}
        {draft.mode === 'per_product' && activeProductsCount > 0 && (
          <div className="rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/70 dark:bg-[#14161B] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="text-xs text-[#6B7280] dark:text-[#A1A7B3]">
              Need a quick baseline? Set every active product&apos;s Min Level to{' '}
              <strong className="font-mono-num text-[#17191C] dark:text-white">{draft.globalThreshold}</strong>{' '}
              units ({activeProductsCount} SKUs).
            </div>
            <button
              type="button"
              disabled={applyingAll}
              onClick={() => void handleBulkApply()}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {applyingAll ? 'Applying...' : `Apply ${draft.globalThreshold} to All SKUs`}
            </button>
          </div>
        )}

        {/* Custom Badge Labels */}
        <div className="space-y-2.5 pt-2 border-t border-[#E9EBEF] dark:border-[#30333A]">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#858B95]">
            Custom Warning Badge Labels
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] text-[#858B95] mb-1">Zero Stock</label>
              <input
                type="text"
                maxLength={28}
                value={draft.outOfStockLabel}
                onChange={(e) => setDraft((prev) => ({ ...prev, outOfStockLabel: e.target.value }))}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#858B95] mb-1">Critical Tier</label>
              <input
                type="text"
                maxLength={28}
                value={draft.criticalLabel}
                onChange={(e) => setDraft((prev) => ({ ...prev, criticalLabel: e.target.value }))}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#858B95] mb-1">Low Stock Tier</label>
              <input
                type="text"
                maxLength={28}
                value={draft.lowLabel}
                onChange={(e) => setDraft((prev) => ({ ...prev, lowLabel: e.target.value }))}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#858B95] mb-1">Near-Low Watch</label>
              <input
                type="text"
                maxLength={28}
                value={draft.watchLabel}
                onChange={(e) => setDraft((prev) => ({ ...prev, watchLabel: e.target.value }))}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={draft.showHealthyBadge}
              onChange={(e) => setDraft((prev) => ({ ...prev, showHealthyBadge: e.target.checked }))}
              className="rounded border-[#D1D5DB] accent-[var(--accent)]"
            />
            <span>Show green &quot;In Stock&quot; badge on healthy products (uncheck to display warnings only)</span>
          </label>
        </div>

        {/* Live Badge Preview */}
        <div className="rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/70 dark:bg-[#14161B] p-3.5 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#858B95]">
            Live Badge Preview
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <StockWarningBadge evaluation={sampleOut} compact />
            {draft.criticalPercent > 0 && <StockWarningBadge evaluation={sampleCritical} compact />}
            <StockWarningBadge evaluation={sampleLow} compact />
            {draft.watchBufferPercent > 0 && <StockWarningBadge evaluation={sampleWatch} compact />}
            {draft.showHealthyBadge && <StockWarningBadge evaluation={sampleHealthy} compact />}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E9EBEF] dark:border-[#30333A]">
          <button
            type="button"
            onClick={() => setDraft({ ...DEFAULT_LOW_STOCK_CONFIG })}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] text-[#6B7280] dark:text-[#A1A7B3] hover:text-[#17191C] dark:hover:text-white"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] disabled:opacity-50"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Threshold Rules'}</span>
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
