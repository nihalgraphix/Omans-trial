import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, Package, ShieldAlert } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { Modal } from '../ui/Primitives';
import { isStorefrontStockEnforced } from '../../utils/inventory';
import { buildExecutiveLowStockDigest } from '../../utils/lowStockAlerts';
import { showPwaOsAlert } from '../../utils/pwaNotifications';

const ADMIN_LOW_STOCK_DISMISSED_KEY = 'omans_admin_low_stock_dismissed_sig_v1';

interface AdminLowStockAlertModalProps {
  onNavigate: (tab: string) => void;
  forceOpen?: boolean;
  onForceClose?: () => void;
}

export function AdminLowStockAlertModal({
  onNavigate,
  forceOpen = false,
  onForceClose,
}: AdminLowStockAlertModalProps) {
  const { authReady, isSuperAdmin, products, settings, notifyToast } = useApp();
  const [autoOpen, setAutoOpen] = useState(false);
  const alertedSigRef = useRef<string>('');

  const stockEnforced = isStorefrontStockEnforced(settings);
  const digest = useMemo(
    () => buildExecutiveLowStockDigest(products, settings.lowStockConfig, 8),
    [products, settings.lowStockConfig]
  );

  const inventoryAlertsEnabled = settings.notificationSettings?.inventory !== false;
  const osPushEnabled = settings.notificationSettings?.osPushEnabled !== false;

  useEffect(() => {
    if (!authReady || !isSuperAdmin || !stockEnforced || !inventoryAlertsEnabled || !digest.shouldAlert) {
      setAutoOpen(false);
      return;
    }

    let dismissedSig = '';
    try {
      dismissedSig = window.localStorage.getItem(ADMIN_LOW_STOCK_DISMISSED_KEY) || '';
    } catch {
      dismissedSig = '';
    }

    if (dismissedSig !== digest.signature) {
      setAutoOpen(true);
      if (alertedSigRef.current !== digest.signature) {
        alertedSigRef.current = digest.signature;
        const count = digest.totalAlertItems;
        const summaryBody = `${count} active product${count === 1 ? '' : 's'} need replenishment (${digest.summary.out} out of stock).`;
        notifyToast('warning', summaryBody, {
          title: 'Low-Stock Alert',
          durationMs: 7000,
          onClick: () => onNavigate('inventory'),
        });
        if (osPushEnabled) {
          void showPwaOsAlert({
            id: `low-stock-${digest.signature}`,
            title: "Oman's · Low-Stock Alert",
            body: summaryBody,
            tag: 'omans-low-stock-alert',
            tab: 'inventory',
            urgent: digest.summary.out > 0 || digest.summary.critical > 0,
          });
        }
      }
    }
  }, [
    authReady,
    isSuperAdmin,
    stockEnforced,
    inventoryAlertsEnabled,
    osPushEnabled,
    digest.shouldAlert,
    digest.signature,
    digest.totalAlertItems,
    digest.summary.out,
    digest.summary.critical,
    notifyToast,
    onNavigate,
  ]);

  if (!isSuperAdmin) return null;

  const isOpen = forceOpen || autoOpen;

  const handleClose = () => {
    if (digest.signature) {
      try {
        window.localStorage.setItem(ADMIN_LOW_STOCK_DISMISSED_KEY, digest.signature);
      } catch {
        // Ignore localStorage restrictions
      }
    }
    setAutoOpen(false);
    onForceClose?.();
  };

  const handleGoToInventory = () => {
    handleClose();
    onNavigate('inventory');
  };

  return (
    <Modal
      open={isOpen}
      onClose={handleClose}
      title="Executive Low-Stock Alert"
      subtitle={
        digest.shouldAlert
          ? `${digest.totalAlertItems} active product${digest.totalAlertItems === 1 ? '' : 's'} require replenishment attention.`
          : 'All active catalog products are currently above minimum stock thresholds.'
      }
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 p-3 text-center">
            <div className="text-[11px] font-medium text-red-700 dark:text-red-300">Out of Stock</div>
            <div className="text-xl font-bold font-mono-num text-red-600 dark:text-red-400 mt-0.5">
              {digest.summary.out}
            </div>
          </div>
          <div className="rounded-xl border border-orange-200 dark:border-orange-900/60 bg-orange-50/80 dark:bg-orange-950/30 p-3 text-center">
            <div className="text-[11px] font-medium text-orange-700 dark:text-orange-300">Critical</div>
            <div className="text-xl font-bold font-mono-num text-orange-600 dark:text-orange-400 mt-0.5">
              {digest.summary.critical}
            </div>
          </div>
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 p-3 text-center">
            <div className="text-[11px] font-medium text-amber-700 dark:text-amber-300">Low Stock</div>
            <div className="text-xl font-bold font-mono-num text-amber-600 dark:text-amber-400 mt-0.5">
              {digest.summary.low}
            </div>
          </div>
        </div>

        {digest.items.length > 0 ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[#858B95]">
              <span className="font-semibold text-[#17191C] dark:text-[#F5F5F5] flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-red-500" />
                <span>Priority SKUs to Restock</span>
              </span>
              {digest.totalAlertItems > digest.items.length && (
                <span>
                  Showing {digest.items.length} of {digest.totalAlertItems}
                </span>
              )}
            </div>
            <div className="divide-y divide-[#E9EBEF] dark:divide-[#30333A] rounded-xl border border-[#E9EBEF] dark:border-[#30333A] max-h-64 overflow-y-auto">
              {digest.items.map((item) => {
                const toneClass =
                  item.evaluation.severity === 'out'
                    ? 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40'
                    : item.evaluation.severity === 'critical'
                    ? 'text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/40'
                    : 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40';
                return (
                  <div
                    key={item.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white dark:bg-[#191B20]"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#17191C] dark:text-[#F5F5F5] truncate">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-[#858B95] font-mono-num">
                        {item.sku} · {item.evaluation.hint}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-mono-num font-semibold text-[#17191C] dark:text-[#F5F5F5]">
                        {item.availableStock} {item.unitType}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold whitespace-nowrap ${toneClass}`}
                      >
                        {item.evaluation.label}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-3 text-xs text-emerald-800 dark:text-emerald-200">
            <Package className="w-4 h-4 shrink-0" />
            <span>Every active product currently has healthy stock levels.</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-[#858B95]">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>Visible to Executive Admin only</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="px-3.5 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] text-[#525866] dark:text-[#A1A5AE] hover:text-[#17191C] dark:hover:text-white"
            >
              Dismiss
            </button>
            <button
              type="button"
              onClick={handleGoToInventory}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 whitespace-nowrap"
            >
              <span>Open Inventory</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
