import React, { useState } from 'react';
import { CheckCircle2, RefreshCw } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import {
  clearAppCachesSafely,
  formatCacheSize,
  type ClearCacheReport,
} from '../../utils/cacheManager';
import { applyAccentTokensToDocument } from '../../utils/themeColor';

interface ClearCacheControlProps {
  compact?: boolean;
}

export function ClearCacheControl({ compact = false }: ClearCacheControlProps) {
  const { settings, notifyToast } = useApp();
  const [clearing, setClearing] = useState(false);
  const [lastReport, setLastReport] = useState<ClearCacheReport | null>(null);

  const handleClearCache = async () => {
    if (clearing) return;
    setClearing(true);
    try {
      const report = await clearAppCachesSafely();
      // Keep live document accent tokens active in memory without re-writing cache
      applyAccentTokensToDocument(settings.accentColor, false);
      setLastReport(report);

      const detail =
        report.totalItemsCleared > 0
          ? `Cleared ${report.totalItemsCleared} cached item${report.totalItemsCleared === 1 ? '' : 's'}${
              report.freedBytes > 0 ? ` (${formatCacheSize(report.freedBytes)})` : ''
            }. All saved data and login kept safe.`
          : 'Browser cache is already clean. All saved data and login remain untouched.';
      notifyToast('success', detail);
    } finally {
      setClearing(false);
    }
  };

  return (
    <div
      className={
        compact
          ? 'pt-4 border-t border-[#E9EBEF] dark:border-[#30333A] space-y-2.5'
          : 'flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-[#E9EBEF] dark:border-[#30333A]'
      }
    >
      <div className="space-y-1">
        <div className="text-sm font-medium">Clear Browser Cache</div>
        <div className="text-xs text-[#858B95]">
          Removes temporary browser and UI cache only. Keeps your login, theme, orders, products, ledgers, and all saved data untouched.
        </div>
        {lastReport && (
          <div className="inline-flex flex-wrap items-center gap-2 pt-1 text-xs text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              {lastReport.totalItemsCleared > 0
                ? `Removed ${lastReport.totalItemsCleared} cached item${lastReport.totalItemsCleared === 1 ? '' : 's'}${
                    lastReport.freedBytes > 0 ? ` (${formatCacheSize(lastReport.freedBytes)})` : ''
                  } · All data preserved.`
                : 'Cache is already clean · All data preserved.'}
            </span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="font-semibold text-[var(--accent)] hover:underline ml-1"
            >
              Reload Page
            </button>
          </div>
        )}
      </div>

      <button
        type="button"
        disabled={clearing}
        onClick={() => void handleClearCache()}
        className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[38px] text-xs font-semibold rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors disabled:opacity-50 shrink-0 whitespace-nowrap"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${clearing ? 'animate-spin' : ''}`} />
        <span>{clearing ? 'Clearing Cache...' : 'Clear Cache'}</span>
      </button>
    </div>
  );
}
