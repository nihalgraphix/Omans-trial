import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { Modal } from '../ui/Primitives';
import {
  computeResetSummary,
  DEFAULT_SYSTEM_RESET_OPTIONS,
  isResetConfirmationValid,
  RESET_CONFIRMATION_PHRASE,
  type SystemResetOptions,
  type SystemResetResult,
} from '../../utils/systemReset';

export function DangerZoneResetPanel() {
  const {
    isSuperAdmin,
    currentUser,
    users,
    categories,
    products,
    orders,
    payments,
    shopLedgers,
    stockMovements,
    offlineSales,
    expenses,
    deliveryRoutes,
    conversations,
    notifications,
    auditLogs,
    resetAndDeleteAllData,
  } = useApp();

  const [modalOpen, setModalOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [options, setOptions] = useState<SystemResetOptions>(DEFAULT_SYSTEM_RESET_OPTIONS);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{
    completed: number;
    total: number;
    stage: string;
  } | null>(null);
  const [lastResult, setLastResult] = useState<SystemResetResult | null>(null);

  const shopAccountsCount = useMemo(
    () =>
      users.filter(
        (u) => u.uid !== currentUser?.uid && u.role !== 'super_admin'
      ).length,
    [users, currentUser?.uid]
  );

  const summary = useMemo(
    () =>
      computeResetSummary(
        {
          shopAccounts: shopAccountsCount,
          categories: categories.length,
          products: products.length,
          orders: orders.length,
          payments: payments.length,
          ledgers: shopLedgers.length,
          stockMovements: stockMovements.length,
          offlineSales: offlineSales.length,
          expenses: expenses.length,
          deliveryRoutes: deliveryRoutes.length,
          conversations: conversations.length,
          notifications: notifications.length,
          auditLogs: auditLogs.length,
        },
        { deleteShopAccounts: options.deleteShopAccounts }
      ),
    [
      shopAccountsCount,
      categories.length,
      products.length,
      orders.length,
      payments.length,
      shopLedgers.length,
      stockMovements.length,
      offlineSales.length,
      expenses.length,
      deliveryRoutes.length,
      conversations.length,
      notifications.length,
      auditLogs.length,
      options.deleteShopAccounts,
    ]
  );

  if (!isSuperAdmin) return null;

  const canExecute = isResetConfirmationValid(confirmText) && !running;

  const openModal = () => {
    setConfirmText('');
    setOptions(DEFAULT_SYSTEM_RESET_OPTIONS);
    setProgress(null);
    setModalOpen(true);
  };

  const handleClose = () => {
    if (running) return;
    setModalOpen(false);
    setConfirmText('');
    setProgress(null);
  };

  const handleConfirmReset = async () => {
    if (!canExecute) return;
    setRunning(true);
    setProgress({ completed: 0, total: 1, stage: 'Preparing system reset...' });
    const res = await resetAndDeleteAllData({
      ...options,
      onProgress: (p) => setProgress(p),
    });
    setRunning(false);
    setLastResult(res);
    if (res.ok) {
      setModalOpen(false);
      setConfirmText('');
      setProgress(null);
    }
  };

  const progressPct = progress
    ? Math.min(100, Math.round((progress.completed / Math.max(progress.total, 1)) * 100))
    : 0;

  return (
    <>
      <div className="rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50/40 dark:bg-red-950/15 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-red-700 dark:text-red-300">
                  Danger Zone — Reset &amp; Delete All Data
                </h3>
                <span className="text-[11px] font-mono-num px-2 py-0.5 rounded-md bg-red-100/80 dark:bg-red-900/40 text-red-700 dark:text-red-300">
                  {summary.totalRecords.toLocaleString('en-IN')} records stored
                </span>
              </div>
              <p className="text-xs text-[#6B7280] dark:text-[#A1A7B3] leading-relaxed max-w-xl">
                Permanently wipe all orders, products, categories, shop accounts, cash receipts,
                ledgers, messages, notifications, delivery routes, expenses, and logs to start
                clean. Your Executive Admin account remains intact, and you can optionally download
                a full JSON backup right before deleting.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openModal}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl bg-red-600 hover:bg-red-700 text-white shadow-sm transition-colors shrink-0"
          >
            <Trash2 className="w-4 h-4" />
            Reset &amp; Delete All Data
          </button>
        </div>

        {lastResult && (
          <div
            className={`rounded-xl px-4 py-3 text-xs flex items-start gap-2.5 border ${
              lastResult.ok
                ? 'bg-emerald-50/80 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                : 'bg-red-100/70 dark:bg-red-950/40 border-red-200 dark:border-red-900/50 text-red-800 dark:text-red-300'
            }`}
          >
            {lastResult.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              {lastResult.ok ? (
                <>
                  <div className="font-semibold">
                    Factory reset completed — {lastResult.deletedCount.toLocaleString('en-IN')} records permanently deleted
                    {lastResult.settingsReset ? ' and web settings restored to defaults.' : '.'}
                  </div>
                  {lastResult.backupFilename && (
                    <div className="opacity-85">
                      Safety backup downloaded: <span className="font-mono-num">{lastResult.backupFilename}</span>
                    </div>
                  )}
                </>
              ) : (
                <div className="font-semibold">Reset failed: {lastResult.error}</div>
              )}
            </div>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={handleClose}
        title="Reset & Delete All Platform Data"
        maxWidth="max-w-xl"
      >
        <div className="space-y-5">
          <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/25 p-3.5 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div className="text-xs text-red-800 dark:text-red-200 space-y-1">
              <div className="font-semibold">This action permanently deletes live database records.</div>
              <p className="opacity-90">
                Once deleted, records cannot be recovered unless you have a downloaded JSON backup
                file to re-upload from Backup &amp; Export.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#858B95]">
              Records Scheduled for Deletion ({summary.totalRecords.toLocaleString('en-IN')} total)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {summary.items.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F9FAFB] dark:bg-[#14161B] text-xs"
                >
                  <span className="text-[#4B5563] dark:text-[#D1D5DB] truncate">{item.label}</span>
                  <span className="font-mono-num font-semibold text-red-600 dark:text-red-400 shrink-0">
                    {item.count.toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/40 bg-emerald-50/60 dark:bg-emerald-950/15 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-300">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              Your Executive Admin login (<strong>{currentUser?.email}</strong>) is strictly protected and will remain signed in.
            </span>
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-start gap-2.5 text-xs cursor-pointer select-none">
              <input
                type="checkbox"
                checked={options.downloadBackupFirst}
                disabled={running}
                onChange={(e) =>
                  setOptions((prev) => ({ ...prev, downloadBackupFirst: e.target.checked }))
                }
                className="mt-0.5 rounded border-[#D1D5DB] accent-[var(--accent)]"
              />
              <span>
                <span className="font-medium inline-flex items-center gap-1">
                  <Download className="w-3.5 h-3.5 text-[var(--accent)]" />
                  Download a full safety JSON backup before deleting
                </span>
                <span className="block text-[#858B95] mt-0.5">
                  Recommended — saves a complete snapshot to your browser so you can restore anytime.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 text-xs cursor-pointer select-none">
              <input
                type="checkbox"
                checked={options.resetWebSettings}
                disabled={running}
                onChange={(e) =>
                  setOptions((prev) => ({ ...prev, resetWebSettings: e.target.checked }))
                }
                className="mt-0.5 rounded border-[#D1D5DB] accent-[var(--accent)]"
              />
              <span>
                <span className="font-medium inline-flex items-center gap-1">
                  <RotateCcw className="w-3.5 h-3.5 text-amber-500" />
                  Reset Website Customization &amp; Settings to factory defaults
                </span>
                <span className="block text-[#858B95] mt-0.5">
                  Resets uploaded logo, brand text, accent color, hero slides, and currency symbol.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 text-xs cursor-pointer select-none">
              <input
                type="checkbox"
                checked={options.deleteShopAccounts}
                disabled={running}
                onChange={(e) =>
                  setOptions((prev) => ({ ...prev, deleteShopAccounts: e.target.checked }))
                }
                className="mt-0.5 rounded border-[#D1D5DB] accent-red-600"
              />
              <span>
                <span className="font-medium">
                  Delete all registered shop accounts ({shopAccountsCount})
                </span>
                <span className="block text-[#858B95] mt-0.5">
                  Uncheck if you only want to clear catalog, orders, and financial records while keeping shop profiles.
                </span>
              </span>
            </label>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[#E9EBEF] dark:border-[#30333A]">
            <label className="block text-xs font-medium">
              Type <span className="font-mono-num font-bold text-red-600 dark:text-red-400">{RESET_CONFIRMATION_PHRASE}</span> to confirm:
            </label>
            <input
              type="text"
              value={confirmText}
              disabled={running}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={RESET_CONFIRMATION_PHRASE}
              autoComplete="off"
              className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] focus:outline-none focus:ring-2 focus:ring-red-500/40"
            />
          </div>

          {running && progress && (
            <div className="space-y-2 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] p-3.5 bg-[#F9FAFB] dark:bg-[#14161B]">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium">{progress.stage}</span>
                <span className="font-mono-num text-[#858B95]">
                  {progress.completed} / {progress.total} ({progressPct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#E9EBEF] dark:bg-[#262932] overflow-hidden">
                <div
                  className="h-full bg-red-600 transition-all duration-200"
                  style={{ width: `${Math.max(progressPct, 6)}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={running}
              onClick={handleClose}
              className="px-4 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] hover:bg-[#F7F8FA] dark:hover:bg-[#1C1F26] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canExecute}
              onClick={() => void handleConfirmReset()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-red-600 hover:bg-red-700 text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {running ? 'Deleting All Data...' : 'Permanently Delete All Data'}
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
