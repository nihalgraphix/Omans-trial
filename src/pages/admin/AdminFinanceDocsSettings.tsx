import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertCircle,
  Banknote,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Database,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  History,
  MapPin,
  Package,
  Palette,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Sliders,
  Store,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { OfflineCollectionsPanel } from '../../components/admin/OfflineCollectionsPanel';
import type {
  Expense,
  ExpenseCategory,
  PaymentCollectionStatus,
  PaymentMethod,
  PaymentRecord,
  PaymentRecordItem,
} from '../../types';
import {
  buildChronologicalLedger,
  computeCombinedMetrics,
  exportRowsToCsv,
  formatCurrency,
  getDateRangeBounds,
  getOrderPaymentCollectionState,
  getUnconfirmedCollectionOrders,
  roundMoney,
} from '../../utils/accounting';
import { isStorefrontStockEnforced } from '../../utils/inventory';
import {
  computeUnifiedFinanceSummary,
  resolveUnifiedPaymentsTab,
  type UnifiedFinanceTab,
} from '../../utils/unifiedPaymentsLedger';
import {
  getLocalDateKey,
  parseAndValidateBackupJson,
  type BackupParseResult,
} from '../../utils/backup';
import {
  generateBatchOrdersPdf,
  generateCustomerTradeStatementPdf,
  generateDeliveryRoutePdf,
  generateFinancialReportPdf,
  generateInventoryReportPdf,
  generateOrderInvoicePdf,
  generatePaymentCollectionStatementPdf,
  generateShopLedgerPdf,
  printPdfBlobUrl,
} from '../../utils/pdf';
import {
  buildEffectiveCashHistory,
  groupPaymentsIntoOrderFolders,
} from '../../utils/paymentFolders';
import {
  buildCustomerStatementFromLedger,
  preparePaymentCollectionStatementData,
} from '../../utils/statementPdfBuilder';
import { BrandLogo, EmptyState, Modal, SectionHeader, StatCard, StatusText, UserAvatar } from '../../components/ui/Primitives';
import { ExpandableMobileCard } from '../../components/ui/ExpandableMobileCard';
import { resolveEffectiveAvatarUrl } from '../../utils/profileUtils';
import { ConfirmDeleteModal } from '../../components/ui/ConfirmDeleteModal';
import { BulkActionBar, SelectToggleButton, SelectionCheckbox } from '../../components/ui/BulkActionBar';
import {
  clearSelection,
  getSelectedVisibleIds,
  getSelectionState,
  pruneSelection,
  runBulkDelete,
  toggleSelectAllVisible,
  toggleSelectionId,
} from '../../utils/bulkSelection';
import { DeliveryLocationPicker } from '../../components/maps/GoogleMapsWidgets';
import { DangerZoneResetPanel } from '../../components/admin/DangerZoneResetPanel';
import { ClearCacheControl } from '../../components/ui/ClearCacheControl';
import { HeroSlideManager } from '../../components/admin/HeroSlideManager';
import { LiquidSegmentedControl } from '../../components/ui/LiquidBento';
import { handleLandscapeRailWheel } from '../../utils/scrollRail';
import { StorageAnalyticsPanel } from '../../components/admin/StorageAnalyticsPanel';
import { OrganizedSystemSettings } from '../../components/admin/OrganizedSystemSettings';
import { FinanceCalendarFilter } from '../../components/admin/FinanceCalendarFilter';
import {
  DEFAULT_FINANCE_CALENDAR,
  formatCalendarFilterLabel,
  isIsoInCalendarFilter,
  resolveCalendarFilterBounds,
  toLedgerPeriodArgs,
  type FinanceCalendarValue,
} from '../../utils/financeCalendar';
import { UserProfileHub, type ProfileTab } from '../../components/profile/UserProfileHub';
import { AdminLowStockAlertModal } from '../../components/admin/AdminLowStockAlertModal';
import { filterCustomHeroSlides, sanitizeHeroSlides } from '../../utils/heroSlides';
import {
  compressLogoFile,
  DEFAULT_BRAND_LOGO_URL,
  resolveBrandLogoUrl,
  validateBrandLogoUrl,
} from '../../utils/brandLogo';
import {
  ACCENT_THEME_PRESETS,
  applyAccentTokensToDocument,
  darkenHex,
  getChartPalette,
  normalizeHexColor,
} from '../../utils/themeColor';
import { AnimatedSelect } from '../../components/ui/AnimatedSelect';

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Fuel',
  'Staff Salary',
  'Rent',
  'Electricity',
  'Loading & Unloading',
  'Packaging',
  'Transportation',
  'Miscellaneous',
];

function PaymentCollectionBadge({ status }: { status: PaymentCollectionStatus }) {
  const styles =
    status === 'Completed'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
      : status === 'Pending Payment'
      ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
      : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30';

  const Icon =
    status === 'Completed' ? CheckCircle2 : status === 'Pending Payment' ? Clock : AlertCircle;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap ${styles}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{status}</span>
    </span>
  );
}

export function AdminPaymentsView({
  initialTab,
  initialShopId,
}: {
  initialTab?: UnifiedFinanceTab | null;
  initialShopId?: string | null;
} = {}) {
  const {
    payments,
    users,
    orders,
    shopLedgers,
    offlineSales,
    settings,
    recordCashPayment,
    updateOrderCashReceived,
    updatePaymentRecord,
    deletePaymentRecord,
  } = useApp();
  const sym = settings.currencySymbol;

  const [activeFinanceTab, setActiveFinanceTab] = useState<UnifiedFinanceTab>(() =>
    resolveUnifiedPaymentsTab(initialTab)
  );

  useEffect(() => {
    if (initialTab) {
      setActiveFinanceTab(resolveUnifiedPaymentsTab(initialTab));
    }
  }, [initialTab, initialShopId]);

  // Inline Order Dropdown Confirmation Desk state
  const [queueFilter, setQueueFilter] = useState<'all' | 'Not Completed' | 'Pending Payment'>('all');
  const [selectedQueueOrderId, setSelectedQueueOrderId] = useState('');
  const [confirmAmount, setConfirmAmount] = useState('');
  const [confirmMethod, setConfirmMethod] = useState<PaymentMethod>('Cash Collection');
  const [confirmCollectedBy, setConfirmCollectedBy] = useState('');
  const [confirmNotes, setConfirmNotes] = useState('');
  const [confirmingOrder, setConfirmingOrder] = useState(false);

  // Saved Payment Records & All Orders Ledger Tabs
  const [calendarFilter, setCalendarFilter] = useState<FinanceCalendarValue>(DEFAULT_FINANCE_CALENDAR);
  const [historyTab, setHistoryTab] = useState<'records' | 'orders'>('records');
  const [recordStatusFilter, setRecordStatusFilter] = useState<'All' | PaymentCollectionStatus>('All');
  const [recordSearch, setRecordSearch] = useState('');
  const [expandedFolderKeys, setExpandedFolderKeys] = useState<Record<string, boolean>>({});
  const [expandedRecordIds, setExpandedRecordIds] = useState<Record<string, boolean>>({});
  const [expandedOrderIds, setExpandedOrderIds] = useState<Record<string, boolean>>({});

  // Edit / Delete saved payment record state
  const [editingPayment, setEditingPayment] = useState<PaymentRecord | null>(null);
  const [editPayAmount, setEditPayAmount] = useState('');
  const [editPayMethod, setEditPayMethod] = useState<PaymentMethod>('Cash Collection');
  const [editPayCollectedBy, setEditPayCollectedBy] = useState('');
  const [editPayNotes, setEditPayNotes] = useState('');
  const [deletePayTarget, setDeletePayTarget] = useState<PaymentRecord | null>(null);

  // General Account / Quick Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [shopId, setShopId] = useState('');
  const [orderId, setOrderId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('Cash Collection');
  const [collectedBy, setCollectedBy] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const shops = useMemo(() => users.filter((u) => u.role !== 'super_admin'), [users]);
  const ordersById = useMemo(() => {
    const map: Record<string, (typeof orders)[number]> = {};
    orders.forEach((o) => {
      map[o.id] = o;
    });
    return map;
  }, [orders]);

  // All non-cancelled/rejected/returned orders classified by 3-state payment status
  const activeOrders = useMemo(
    () =>
      orders
        .filter((o) => !['Rejected', 'Cancelled', 'Returned'].includes(o.status))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [orders]
  );

  const activeOfflineSales = useMemo(
    () => offlineSales.filter((s) => !s.reversed),
    [offlineSales]
  );

  const offlinePendingDues = useMemo(
    () =>
      activeOfflineSales.filter(
        (s) => roundMoney(Math.max(0, s.grandTotal - s.cashReceived)) > 0.01
      ),
    [activeOfflineSales]
  );

  const offlinePendingDueTotal = useMemo(
    () =>
      roundMoney(
        offlinePendingDues.reduce(
          (sum, s) => sum + Math.max(0, s.grandTotal - s.cashReceived),
          0
        )
      ),
    [offlinePendingDues]
  );

  const unifiedSummary = useMemo(
    () =>
      computeUnifiedFinanceSummary({
        orders,
        payments,
        offlineSales,
        shops,
        shopLedgers,
        calendarFilter,
      }),
    [orders, payments, offlineSales, shops, shopLedgers, calendarFilter]
  );

  const paymentActivityDates = useMemo(
    () => [
      ...payments.map((p) => p.createdAt),
      ...activeOrders.map((o) => o.createdAt),
      ...shopLedgers.map((l) => l.createdAt),
      ...activeOfflineSales.map((s) => s.createdAt),
    ],
    [payments, activeOrders, shopLedgers, activeOfflineSales]
  );

  const dateFilteredOfflineSalesCount = useMemo(
    () =>
      activeOfflineSales.filter((s) => isIsoInCalendarFilter(s.createdAt, calendarFilter)).length,
    [activeOfflineSales, calendarFilter]
  );

  const dateFilteredPayments = useMemo(
    () => payments.filter((p) => isIsoInCalendarFilter(p.createdAt, calendarFilter)),
    [payments, calendarFilter]
  );

  const dateFilteredActiveOrders = useMemo(
    () => activeOrders.filter((o) => isIsoInCalendarFilter(o.createdAt, calendarFilter)),
    [activeOrders, calendarFilter]
  );

  // Unconfirmed orders shown in the Executive Admin dropdown list until payment === order total
  const unconfirmedOrders = useMemo(() => getUnconfirmedCollectionOrders(orders), [orders]);

  const filteredQueueOrders = useMemo(() => {
    if (queueFilter === 'all') return unconfirmedOrders;
    return unconfirmedOrders.filter((o) => getOrderPaymentCollectionState(o).status === queueFilter);
  }, [unconfirmedOrders, queueFilter]);

  const queueNotCompletedCount = useMemo(
    () => unconfirmedOrders.filter((o) => getOrderPaymentCollectionState(o).status === 'Not Completed').length,
    [unconfirmedOrders]
  );
  const queuePendingPaymentCount = useMemo(
    () => unconfirmedOrders.filter((o) => getOrderPaymentCollectionState(o).status === 'Pending Payment').length,
    [unconfirmedOrders]
  );

  // Keep selected dropdown order valid whenever orders change (e.g. once an order becomes Completed and leaves the dropdown!)
  useEffect(() => {
    if (filteredQueueOrders.length === 0) {
      if (selectedQueueOrderId) setSelectedQueueOrderId('');
      setConfirmAmount('');
      return;
    }
    const stillExists = filteredQueueOrders.some((o) => o.id === selectedQueueOrderId);
    if (!stillExists) {
      const nextOrd = filteredQueueOrders[0];
      const nextState = getOrderPaymentCollectionState(nextOrd);
      setSelectedQueueOrderId(nextOrd.id);
      setConfirmAmount(String(nextState.received));
    }
  }, [filteredQueueOrders, selectedQueueOrderId]);

  const selectedQueueOrder = useMemo(
    () => filteredQueueOrders.find((o) => o.id === selectedQueueOrderId) || filteredQueueOrders[0] || null,
    [filteredQueueOrders, selectedQueueOrderId]
  );

  const selectedQueueState = useMemo(
    () => (selectedQueueOrder ? getOrderPaymentCollectionState(selectedQueueOrder) : null),
    [selectedQueueOrder]
  );

  const selectedQueueShop = useMemo(
    () => (selectedQueueOrder ? users.find((u) => u.uid === selectedQueueOrder.shopId) : undefined),
    [selectedQueueOrder, users]
  );

  // Live preview of setting total cashReceived directly to confirmAmount (replaces previous amount)
  const parsedConfirmAmount =
    confirmAmount.trim() === '' ? NaN : roundMoney(Number(confirmAmount));
  const confirmDelta =
    selectedQueueState && Number.isFinite(parsedConfirmAmount)
      ? roundMoney(parsedConfirmAmount - selectedQueueState.received)
      : 0;
  const projectedState = useMemo(() => {
    if (!selectedQueueOrder || !selectedQueueState) return null;
    if (!Number.isFinite(parsedConfirmAmount)) return null;
    if (parsedConfirmAmount < 0) {
      return { error: 'Cash received amount cannot be negative.' };
    }
    if (parsedConfirmAmount > selectedQueueState.total + 0.01) {
      return { error: `Entered amount exceeds order total of ${formatCurrency(selectedQueueState.total, sym)}.` };
    }
    return {
      delta: roundMoney(parsedConfirmAmount - selectedQueueState.received),
      next: getOrderPaymentCollectionState({
        grandTotal: selectedQueueOrder.grandTotal,
        cashReceived: parsedConfirmAmount,
      }),
    };
  }, [parsedConfirmAmount, selectedQueueOrder, selectedQueueState, sym]);

  const unpaidOrdersForModalShop = useMemo(
    () =>
      unconfirmedOrders.filter((o) => !shopId || o.shopId === shopId),
    [unconfirmedOrders, shopId]
  );

  const modalSelectedOrder = useMemo(
    () => unpaidOrdersForModalShop.find((o) => o.id === orderId) || null,
    [unpaidOrdersForModalShop, orderId]
  );

  // Resolve items & live/saved status for every payment record (including legacy records via ordersById fallback)
  const enrichedPayments = useMemo(() => {
    return dateFilteredPayments.map((p) => {
      const linkedOrder = p.orderId ? ordersById[p.orderId] : undefined;
      const items: PaymentRecordItem[] =
        p.items && p.items.length > 0
          ? p.items
          : linkedOrder
          ? linkedOrder.items.map((it) => ({
              productId: it.productId,
              productName: it.productName,
              sku: it.sku,
              unitType: it.unitType,
              quantity: it.quantity,
              unitPrice: it.unitPrice,
              lineTotal: it.lineTotal,
            }))
          : [];
      const orderTotal = p.orderTotal ?? linkedOrder?.grandTotal ?? p.amount;
      const liveOrderState = linkedOrder ? getOrderPaymentCollectionState(linkedOrder) : null;
      const status: PaymentCollectionStatus =
        liveOrderState?.status ??
        p.collectionStatus ??
        (p.remainingBalance !== undefined
          ? p.remainingBalance <= 0.01
            ? 'Completed'
            : 'Pending Payment'
          : 'Completed');
      const remainingBalance = liveOrderState?.remaining ?? p.remainingBalance ?? 0;
      const cumulativeReceived = liveOrderState?.received ?? p.cumulativeCashReceived ?? p.amount;
      return {
        payment: p,
        linkedOrder,
        items,
        orderTotal,
        status,
        remainingBalance,
        cumulativeReceived,
      };
    });
  }, [dateFilteredPayments, ordersById]);

  const filteredPayments = useMemo(() => {
    const q = recordSearch.trim().toLowerCase();
    return enrichedPayments.filter((row) => {
      if (recordStatusFilter !== 'All' && row.status !== recordStatusFilter) return false;
      if (!q) return true;
      const itemMatch = row.items.some(
        (it) => it.productName.toLowerCase().includes(q) || it.sku.toLowerCase().includes(q)
      );
      return (
        row.payment.receiptNumber.toLowerCase().includes(q) ||
        row.payment.shopName.toLowerCase().includes(q) ||
        (row.payment.orderNumber || '').toLowerCase().includes(q) ||
        itemMatch
      );
    });
  }, [enrichedPayments, recordStatusFilter, recordSearch]);

  const groupedPaymentFolders = useMemo(
    () => groupPaymentsIntoOrderFolders(filteredPayments),
    [filteredPayments]
  );

  const allFoldersExpanded =
    groupedPaymentFolders.length > 0 &&
    groupedPaymentFolders.every((f) => Boolean(expandedFolderKeys[f.key]));

  const toggleAllFolders = () => {
    if (allFoldersExpanded) {
      setExpandedFolderKeys({});
    } else {
      const next: Record<string, boolean> = {};
      for (const f of groupedPaymentFolders) next[f.key] = true;
      setExpandedFolderKeys(next);
    }
  };

  const filteredAllOrders = useMemo(() => {
    const q = recordSearch.trim().toLowerCase();
    return dateFilteredActiveOrders.filter((ord) => {
      const st = getOrderPaymentCollectionState(ord).status;
      if (recordStatusFilter !== 'All' && st !== recordStatusFilter) return false;
      if (!q) return true;
      const itemMatch = ord.items.some(
        (it) => it.productName.toLowerCase().includes(q) || it.sku.toLowerCase().includes(q)
      );
      return (
        ord.orderNumber.toLowerCase().includes(q) ||
        ord.shopName.toLowerCase().includes(q) ||
        itemMatch
      );
    });
  }, [dateFilteredActiveOrders, recordStatusFilter, recordSearch]);

  const handleConfirmSelectedOrderPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedQueueOrder || !selectedQueueState) return;
    if (
      !Number.isFinite(parsedConfirmAmount) ||
      parsedConfirmAmount < 0 ||
      parsedConfirmAmount > selectedQueueState.total + 0.01 ||
      Math.abs(confirmDelta) <= 0.009
    ) {
      return;
    }

    setConfirmingOrder(true);
    try {
      const ok = await updateOrderCashReceived({
        shopId: selectedQueueOrder.shopId,
        orderId: selectedQueueOrder.id,
        totalCashReceived: parsedConfirmAmount,
        method: confirmMethod,
        collectedBy: confirmCollectedBy.trim() || undefined,
        notes: confirmNotes.trim() || undefined,
        idempotencyKey: `pay-${selectedQueueOrder.shopId}-${selectedQueueOrder.id}-${Date.now()}`,
      });
      if (ok) {
        setConfirmNotes('');
        if (parsedConfirmAmount < selectedQueueState.total - 0.01) {
          setConfirmAmount(String(parsedConfirmAmount));
        } else {
          setConfirmAmount('');
        }
      }
    } finally {
      setConfirmingOrder(false);
    }
  };

  const handleRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetShopId = shopId || shops[0]?.uid;
    if (!targetShopId) return;
    setSubmitting(true);
    try {
      const ok = orderId
        ? await updateOrderCashReceived({
            shopId: targetShopId,
            orderId,
            totalCashReceived: Number(amount),
            method,
            collectedBy: collectedBy.trim() || undefined,
            notes: notes.trim() || undefined,
            idempotencyKey: `pay-${targetShopId}-${orderId}-${Date.now()}`,
          })
        : await recordCashPayment({
            shopId: targetShopId,
            amount: Number(amount),
            method,
            collectedBy: collectedBy.trim() || undefined,
            notes: notes.trim() || undefined,
            idempotencyKey: `pay-${targetShopId}-acct-${Date.now()}`,
          });
      if (ok) {
        setModalOpen(false);
        setAmount('');
        setOrderId('');
        setNotes('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Payments & Collections"
        description="Unified finance hub for online order cash confirmations, collection receipts, PDF statements, and offline wholesale due collections."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  'cash-payments-collections.csv',
                  [
                    'Receipt #',
                    'Date',
                    'Shop',
                    'Order Code',
                    'Ordered Products & Quantities',
                    'Order Amount',
                    'Amount Confirmed',
                    'Remaining Balance',
                    'Payment Status',
                    'Method',
                    'Collected By',
                  ],
                  enrichedPayments.map((r) => [
                    r.payment.receiptNumber,
                    new Date(r.payment.createdAt).toLocaleDateString('en-IN'),
                    r.payment.shopName,
                    r.payment.orderNumber || 'Account Credit',
                    r.items.map((it) => `${it.productName} (${it.quantity} ${it.unitType})`).join('; ') || 'General Settlement',
                    r.orderTotal,
                    r.cumulativeReceived,
                    r.remainingBalance,
                    r.status,
                    r.payment.method,
                    r.payment.collectedBy || '',
                  ])
                )
              }
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const periodLabel = formatCalendarFilterLabel(calendarFilter);
                const statementData = preparePaymentCollectionStatementData({
                  periodLabel,
                  filterSummary:
                    recordStatusFilter === 'All'
                      ? 'All Payment Statuses'
                      : `Filtered: ${recordStatusFilter}`,
                  totalReceivables: unifiedSummary.totalReceivables,
                  onlineReceivables: unifiedSummary.onlineReceivables,
                  offlineReceivables: unifiedSummary.offlineReceivables,
                  enrichedReceipts: filteredPayments.map((r) => ({
                    payment: r.payment,
                    items: r.items,
                    orderTotal: r.orderTotal,
                    status: r.status,
                    remainingBalance: r.remainingBalance,
                  })),
                  pendingOrders: unconfirmedOrders.map((ord) => {
                    const st = getOrderPaymentCollectionState(ord);
                    return {
                      order: ord,
                      received: st.received,
                      remaining: st.remaining,
                      status: st.status,
                    };
                  }),
                });
                generatePaymentCollectionStatementPdf(statementData, settings);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]"
            >
              <Download className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>Collection Statement PDF</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const defaultShop = initialShopId || shops[0]?.uid || '';
                setShopId(defaultShop);
                setOrderId('');
                setAmount('');
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Record Payment</span>
            </button>
          </div>
        }
      />

      {/* Unified Financial Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          label="Total Receivables"
          value={formatCurrency(unifiedSummary.totalReceivables, sym)}
          subtext={`Online ${formatCurrency(unifiedSummary.onlineReceivables, sym)} · Offline ${formatCurrency(unifiedSummary.offlineReceivables, sym)}`}
          tone={unifiedSummary.totalReceivables > 0 ? 'warning' : 'positive'}
          icon={<AlertCircle className="w-4 h-4" />}
        />
        <StatCard
          label="Cash Collected"
          value={formatCurrency(unifiedSummary.totalCashCollectedPeriod, sym)}
          subtext={`${unifiedSummary.onlineReceiptsCountPeriod} online receipt${unifiedSummary.onlineReceiptsCountPeriod === 1 ? '' : 's'} · ${unifiedSummary.offlineBillsCountPeriod} offline bill${unifiedSummary.offlineBillsCountPeriod === 1 ? '' : 's'}`}
          tone="positive"
          icon={<Banknote className="w-4 h-4" />}
        />
        <StatCard
          label="Open Order Queue"
          value={String(unifiedSummary.openOnlineOrdersCount)}
          subtext={`${unifiedSummary.notCompletedOnlineCount} unpaid · ${unifiedSummary.pendingPaymentOnlineCount} partial`}
          tone={unifiedSummary.openOnlineOrdersCount > 0 ? 'warning' : 'positive'}
          icon={<Clock className="w-4 h-4" />}
        />
        <StatCard
          label="Offline Due Bills"
          value={`${unifiedSummary.openOfflineDueCount} Due`}
          subtext={`${formatCurrency(unifiedSummary.offlineReceivables, sym)} pending offline`}
          tone={unifiedSummary.openOfflineDueCount > 0 ? 'warning' : 'positive'}
          icon={<Store className="w-4 h-4" />}
        />
      </div>

      {/* Unified 2-Tab Switcher + Shared Floating Calendar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 min-w-0">
        <div
          data-lenis-prevent
          onWheel={handleLandscapeRailWheel}
          className="landscape-scroll-rail max-w-full min-w-0 overflow-x-auto -mx-1 px-1 self-start"
        >
          <LiquidSegmentedControl<'collections' | 'offline'>
            value={activeFinanceTab}
            onChange={setActiveFinanceTab}
            ariaLabel="Payments and collections sections"
          options={[
            {
              id: 'collections',
              label: 'Order Collections',
              icon: <Banknote className="w-3.5 h-3.5" />,
              badge: unconfirmedOrders.length > 0 ? (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono-num ${
                    activeFinanceTab === 'collections'
                      ? 'bg-white/20 text-current'
                      : 'bg-white dark:bg-[#2B2F38] text-[#5B606A] dark:text-[#C4C8D0]'
                  }`}
                >
                  {unconfirmedOrders.length}
                </span>
              ) : undefined,
            },
            {
              id: 'offline',
              label: 'Offline Collections',
              icon: <Store className="w-3.5 h-3.5" />,
              badge: offlinePendingDues.length > 0 ? (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono-num font-semibold ${
                    activeFinanceTab === 'offline'
                      ? 'bg-white/20 text-current'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                  }`}
                >
                  {offlinePendingDues.length} due · {formatCurrency(offlinePendingDueTotal, sym)}
                </span>
              ) : undefined,
            },
          ]}
        />
        </div>

        <FinanceCalendarFilter
          value={calendarFilter}
          onChange={setCalendarFilter}
          activityDates={paymentActivityDates}
          matchCount={
            activeFinanceTab === 'offline'
              ? dateFilteredOfflineSalesCount
              : historyTab === 'records'
              ? filteredPayments.length
              : filteredAllOrders.length
          }
          itemLabel={
            activeFinanceTab === 'offline'
              ? 'offline bills'
              : historyTab === 'records'
              ? 'receipts'
              : 'orders'
          }
          compact
          ariaLabel="Payments and collections calendar filter"
        />
      </div>

      {activeFinanceTab === 'offline' ? (
        <OfflineCollectionsPanel calendarFilter={calendarFilter} embedded />
      ) : (
        <>

      {/* Executive Admin Order Payment Confirmation Dropdown Desk */}
      <div className="card-shell p-4 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-[#E9EBEF] dark:border-[#30333A]">
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              Order Payment Confirmation Queue ({unconfirmedOrders.length} open)
            </h2>
            <p className="text-xs text-[#858B95] mt-0.5">
              Select an order from the dropdown list to review its order code, products, quantities, and confirm received payment. Completed orders automatically leave this dropdown.
            </p>
          </div>
          <div
            data-lenis-prevent
            onWheel={handleLandscapeRailWheel}
            className="landscape-scroll-rail max-w-full min-w-0 overflow-x-auto -mx-1 px-1 self-start lg:self-auto"
          >
            <LiquidSegmentedControl<'all' | 'Not Completed' | 'Pending Payment'>
              value={queueFilter}
              onChange={setQueueFilter}
              size="sm"
              ariaLabel="Payment queue filter"
              options={[
                { id: 'all', label: `All Open (${unconfirmedOrders.length})` },
                { id: 'Not Completed', label: `Not Completed (${queueNotCompletedCount})` },
                { id: 'Pending Payment', label: `Pending Payment (${queuePendingPaymentCount})` },
              ]}
            />
          </div>
        </div>

        {filteredQueueOrders.length === 0 ? (
          <div className="p-6 rounded-2xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 flex items-center gap-3 text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <div className="text-xs sm:text-sm">
              <strong className="font-semibold">
                {unconfirmedOrders.length === 0
                  ? 'All active shop orders are Completed!'
                  : `No orders in "${queueFilter}".`}
              </strong>{' '}
              Every confirmed payment and its ordered products are preserved in the records table below.
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Order Selector Dropdown */}
            <div>
              <label
                htmlFor="confirm-order-dropdown"
                className="block text-xs font-semibold text-[#858B95] mb-1.5"
              >
                Select Shop Order to Inspect &amp; Confirm Payment
              </label>
              <AnimatedSelect
                id="confirm-order-dropdown"
                value={selectedQueueOrder?.id || ''}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedQueueOrderId(nextId);
                  const found = filteredQueueOrders.find((o) => o.id === nextId);
                  if (found) {
                    const st = getOrderPaymentCollectionState(found);
                    setConfirmAmount(String(st.received));
                  }
                }}
                className="w-full px-4 py-3 text-sm font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] focus:outline-none focus:border-[var(--accent)]"
              >
                {filteredQueueOrders.map((ord) => {
                  const st = getOrderPaymentCollectionState(ord);
                  const totalQty = ord.items.reduce((s, it) => s + it.quantity, 0);
                  return (
                    <option key={ord.id} value={ord.id}>
                      {ord.orderNumber} · {ord.shopName} · {ord.items.length} product{ord.items.length === 1 ? '' : 's'} ({totalQty} qty) · Total {formatCurrency(st.total, sym)} · Paid {formatCurrency(st.received, sym)} · Due {formatCurrency(st.remaining, sym)} [{st.status}]
                    </option>
                  );
                })}
              </AnimatedSelect>
            </div>

            {/* Full Selected Order Breakdown + Confirmation Controls */}
            {selectedQueueOrder && selectedQueueState && (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                {/* Left: Complete Order Code, Shop Identity & Ordered Products Table */}
                <div className="xl:col-span-7 rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/60 dark:bg-[#101114]/60 p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar
                        src={resolveEffectiveAvatarUrl(selectedQueueShop)}
                        name={selectedQueueOrder.shopName}
                        fallbackName={selectedQueueShop?.fullName}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-num text-sm font-bold text-[var(--accent)]">
                            {selectedQueueOrder.orderNumber}
                          </span>
                          <span className="text-sm font-semibold truncate">
                            {selectedQueueOrder.shopName}
                          </span>
                        </div>
                        <div className="text-xs text-[#858B95] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>
                            Placed {new Date(selectedQueueOrder.createdAt).toLocaleString('en-IN')} · Order Status:{' '}
                            <StatusText status={selectedQueueOrder.status} />
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const { periodPreset, customStart, customEnd } =
                                toLedgerPeriodArgs(calendarFilter);
                              const stmt = buildCustomerStatementFromLedger({
                                shopId: selectedQueueOrder.shopId,
                                fallbackShopName: selectedQueueOrder.shopName,
                                shop: selectedQueueShop,
                                shopLedgers,
                                orders,
                                periodPreset,
                                customStart,
                                customEnd,
                              });
                              generateCustomerTradeStatementPdf(stmt, settings);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5B606A] dark:text-[#C4C8D0] hover:text-[var(--accent)] hover:underline"
                          >
                            <Download className="w-3 h-3" />
                            Statement PDF
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              generateOrderInvoicePdf(selectedQueueOrder, settings, selectedQueueShop, 'print')
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5B606A] dark:text-[#C4C8D0] hover:text-[var(--accent)] hover:underline"
                          >
                            <Printer className="w-3 h-3" />
                            Print Bill
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              generateOrderInvoicePdf(selectedQueueOrder, settings, selectedQueueShop, 'download')
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] hover:underline"
                          >
                            <FileText className="w-3 h-3" />
                            Download Bill
                          </button>
                        </div>
                      </div>
                    </div>
                    <PaymentCollectionBadge status={selectedQueueState.status} />
                  </div>

                  {/* Ordered Products & Quantities Table */}
                  <div className="rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] overflow-hidden">
                    <div className="px-3.5 py-2.5 border-b border-[#E9EBEF] dark:border-[#30333A] flex items-center justify-between text-xs">
                      <span className="font-semibold inline-flex items-center gap-1.5">
                        <Package className="w-3.5 h-3.5 text-[var(--accent)]" />
                        Ordered Products &amp; Quantities
                      </span>
                      <span className="font-mono-num text-[#858B95]">
                        {selectedQueueOrder.items.length} item{selectedQueueOrder.items.length === 1 ? '' : 's'} ·{' '}
                        {selectedQueueOrder.items.reduce((s, it) => s + it.quantity, 0)} total qty
                      </span>
                    </div>
                    <div className="md:hidden p-2.5 space-y-2">
                      {selectedQueueOrder.items.map((item, idx) => (
                        <ExpandableMobileCard
                          key={`m-${selectedQueueOrder.id}-${item.productId}`}
                          index={idx}
                          title={item.productName}
                          subtitle={item.sku}
                          primaryValue={formatCurrency(item.lineTotal, sym)}
                          primarySub={`${item.quantity} ${item.unitType}`}
                          details={[
                            { label: 'Quantity', value: `${item.quantity} ${item.unitType}` },
                            { label: 'Unit Price', value: formatCurrency(item.unitPrice, sym), align: 'right' },
                            { label: 'Line Total', value: formatCurrency(item.lineTotal, sym), fullWidth: true },
                          ]}
                        />
                      ))}
                      <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#F7F8FA] dark:bg-[#22252B] text-xs font-semibold">
                        <span>Order Total Amount</span>
                        <span className="font-mono-num font-bold text-sm">
                          {formatCurrency(selectedQueueState.total, sym)}
                        </span>
                      </div>
                    </div>
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-[#F7F8FA] dark:bg-[#22252B] text-[#858B95] text-left">
                            <th className="py-2 px-3 font-medium">Product</th>
                            <th className="py-2 px-3 font-medium text-right">Qty</th>
                            <th className="py-2 px-3 font-medium text-right">Unit Price</th>
                            <th className="py-2 px-3 font-medium text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                          {selectedQueueOrder.items.map((item) => (
                            <tr key={`${selectedQueueOrder.id}-${item.productId}`}>
                              <td className="py-2.5 px-3">
                                <div className="font-medium text-[#17191C] dark:text-[#F5F5F5]">
                                  {item.productName}
                                </div>
                                <div className="text-[11px] font-mono-num text-[#858B95]">{item.sku}</div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-num font-semibold whitespace-nowrap">
                                {item.quantity} {item.unitType}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">
                                {formatCurrency(item.unitPrice, sym)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-num font-semibold whitespace-nowrap">
                                {formatCurrency(item.lineTotal, sym)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="bg-[#F7F8FA]/80 dark:bg-[#22252B]/60 border-t border-[#E9EBEF] dark:border-[#30333A]">
                          <tr>
                            <td colSpan={3} className="py-2.5 px-3 font-semibold text-right">
                              Order Total Amount
                            </td>
                            <td className="py-2.5 px-3 font-mono-num font-bold text-right text-sm">
                              {formatCurrency(selectedQueueState.total, sym)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>

                  {/* Progress & Balance Breakdown */}
                  <div className="space-y-2">
                    <div className="grid grid-cols-3 gap-2.5 text-xs">
                      <div className="p-2.5 rounded-xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A]">
                        <div className="text-[#858B95]">Order Amount</div>
                        <div className="font-mono-num font-semibold text-sm mt-0.5">
                          {formatCurrency(selectedQueueState.total, sym)}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A]">
                        <div className="text-[#858B95]">Confirmed Paid</div>
                        <div className="font-mono-num font-semibold text-sm text-emerald-600 dark:text-emerald-400 mt-0.5">
                          {formatCurrency(selectedQueueState.received, sym)}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A]">
                        <div className="text-[#858B95]">Remaining Due</div>
                        <div className="font-mono-num font-semibold text-sm text-amber-600 dark:text-amber-400 mt-0.5">
                          {formatCurrency(selectedQueueState.remaining, sym)}
                        </div>
                      </div>
                    </div>
                    <div className="h-2 rounded-full bg-[#E9EBEF] dark:bg-[#2A2E37] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          selectedQueueState.status === 'Pending Payment'
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                        }`}
                        style={{ width: `${selectedQueueState.percentPaid}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Right: Executive Admin Payment Confirmation Form */}
                <form
                  onSubmit={handleConfirmSelectedOrderPayment}
                  className="xl:col-span-5 rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] p-4 sm:p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-4">
                    <div>
                      <h3 className="text-sm font-semibold">Confirm Payment for {selectedQueueOrder.orderNumber}</h3>
                      <p className="text-xs text-[#858B95] mt-0.5">
                        Edit the total cash received for this order (replaces previous amount instead of adding). Matching the order total marks it <strong>Completed</strong>.
                      </p>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="confirm-amount-input" className="text-xs font-medium text-[#858B95]">
                          Cash Received ({sym}) *
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmAmount(String(roundMoney(selectedQueueState.total / 2)))}
                            className="px-2 py-0.5 rounded-md text-[11px] font-medium border border-[#E9EBEF] dark:border-[#30333A] text-[#858B95] hover:text-[var(--accent)]"
                          >
                            50%
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmAmount(String(selectedQueueState.total))}
                            className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)]"
                          >
                            Full Paid ({formatCurrency(selectedQueueState.total, sym)})
                          </button>
                        </div>
                      </div>
                      <input
                        id="confirm-amount-input"
                        type="number"
                        min={0}
                        max={selectedQueueState.total}
                        step="0.01"
                        required
                        value={confirmAmount}
                        onChange={(e) => setConfirmAmount(e.target.value)}
                        placeholder={`0 to ${selectedQueueState.total}`}
                        className="w-full px-3.5 py-2.5 text-sm font-mono-num font-semibold rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                      />
                    </div>

                    {projectedState && (
                      <div
                        className={`p-3 rounded-xl text-xs border ${
                          'error' in projectedState
                            ? 'bg-red-50 border-red-200 text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-300'
                            : Math.abs(projectedState.delta) <= 0.009
                            ? 'bg-[#F7F8FA] border-[#E9EBEF] text-[#858B95] dark:bg-[#101114] dark:border-[#30333A]'
                            : projectedState.next.isFullyConfirmed
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300'
                            : 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300'
                        }`}
                      >
                        {'error' in projectedState ? (
                          projectedState.error
                        ) : Math.abs(projectedState.delta) <= 0.009 ? (
                          <>
                            Currently set to <strong>{formatCurrency(selectedQueueState.received, sym)}</strong>. Enter a new total cash received amount to update this due.
                          </>
                        ) : projectedState.next.isFullyConfirmed ? (
                          <>
                            Setting total cash received to <strong>{formatCurrency(parsedConfirmAmount, sym)}</strong> (
                            <span className="font-mono-num">{projectedState.delta >= 0 ? '+' : ''}{formatCurrency(projectedState.delta, sym)}</span>) will mark{' '}
                            <strong className="font-mono-num">{selectedQueueOrder.orderNumber}</strong> as{' '}
                            <strong>Completed</strong>.
                          </>
                        ) : (
                          <>
                            Setting total cash received to <strong>{formatCurrency(parsedConfirmAmount, sym)}</strong> (
                            <span className="font-mono-num">{projectedState.delta >= 0 ? '+' : ''}{formatCurrency(projectedState.delta, sym)}</span>) leaves{' '}
                            <strong className="font-mono-num">{formatCurrency(projectedState.next.remaining, sym)}</strong> remaining (<strong>{projectedState.next.status}</strong>).
                          </>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="confirm-method" className="block text-xs font-medium text-[#858B95] mb-1">
                          Collection Method
                        </label>
                        <AnimatedSelect
                          id="confirm-method"
                          value={confirmMethod}
                          onChange={(e) => setConfirmMethod(e.target.value as PaymentMethod)}
                          className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                        >
                          <option value="Cash on Delivery">Cash on Delivery</option>
                          <option value="Cash Collection">Cash Collection</option>
                          <option value="Cash Settlement">Cash Settlement</option>
                        </AnimatedSelect>
                      </div>
                      <div>
                        <label htmlFor="confirm-collector" className="block text-xs font-medium text-[#858B95] mb-1">
                          Collected By
                        </label>
                        <input
                          id="confirm-collector"
                          value={confirmCollectedBy}
                          onChange={(e) => setConfirmCollectedBy(e.target.value)}
                          placeholder="Admin / Route Driver"
                          className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="confirm-notes" className="block text-xs font-medium text-[#858B95] mb-1">
                        Confirmation Notes (Optional)
                      </label>
                      <input
                        id="confirm-notes"
                        value={confirmNotes}
                        onChange={(e) => setConfirmNotes(e.target.value)}
                        placeholder="Cash verified, receipt signed..."
                        className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={
                      confirmingOrder ||
                      !Number.isFinite(parsedConfirmAmount) ||
                      parsedConfirmAmount < 0 ||
                      parsedConfirmAmount > selectedQueueState.total + 0.01 ||
                      Math.abs(confirmDelta) <= 0.009
                    }
                    className="w-full py-3 px-4 rounded-xl text-sm font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] hover:opacity-95 disabled:opacity-45 inline-flex items-center justify-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {confirmingOrder
                        ? 'Saving...'
                        : !Number.isFinite(parsedConfirmAmount)
                        ? 'Save Cash Received'
                        : projectedState && 'next' in projectedState && projectedState.next?.isFullyConfirmed
                        ? `Save Full Cash Received (${formatCurrency(parsedConfirmAmount, sym)})`
                        : `Save Cash Received (${formatCurrency(parsedConfirmAmount, sym)})`}
                    </span>
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Saved Payment & Collection Records + All Orders Status Ledger */}
      <div className="card-shell p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
          <div
            data-lenis-prevent
            onWheel={handleLandscapeRailWheel}
            className="landscape-scroll-rail flex items-center flex-nowrap overflow-x-auto max-w-full min-w-0 gap-2 -mx-1 px-1 pb-0.5"
          >
            <div className="shrink-0 snap-start">
              <LiquidSegmentedControl<'records' | 'orders'>
                value={historyTab}
                onChange={setHistoryTab}
                size="sm"
                ariaLabel="Payment ledger view"
                options={[
                  { id: 'records', label: `Order RCP Folders (${groupedPaymentFolders.length})` },
                  { id: 'orders', label: `All Orders Payment Tracker (${activeOrders.length})` },
                ]}
              />
            </div>

            <div className="shrink-0 snap-start">
              <LiquidSegmentedControl<'All' | 'Completed' | 'Pending Payment' | 'Not Completed'>
                value={recordStatusFilter}
                onChange={setRecordStatusFilter}
                size="sm"
                ariaLabel="Payment record status filter"
                options={[
                  { id: 'All', label: 'All' },
                  { id: 'Completed', label: 'Completed' },
                  { id: 'Pending Payment', label: 'Pending Payment' },
                  { id: 'Not Completed', label: 'Not Completed' },
                ]}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 w-full lg:w-auto">
            {historyTab === 'records' && groupedPaymentFolders.length > 0 && (
              <button
                type="button"
                onClick={toggleAllFolders}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] hover:border-[var(--accent)] whitespace-nowrap shrink-0"
              >
                {allFoldersExpanded ? (
                  <>
                    <Folder className="w-3.5 h-3.5 text-amber-500" />
                    <span>Collapse Folders</span>
                  </>
                ) : (
                  <>
                    <FolderOpen className="w-3.5 h-3.5 text-amber-500" />
                    <span>Expand All</span>
                  </>
                )}
              </button>
            )}
            <div className="relative flex-1 lg:w-64">
              <Search className="w-4 h-4 text-[#858B95] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={recordSearch}
                onChange={(e) => setRecordSearch(e.target.value)}
                placeholder="Search receipt, order code, product..."
                aria-label="Search payment records"
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
            </div>
          </div>
        </div>

        {historyTab === 'records' ? (
          groupedPaymentFolders.length === 0 ? (
            <EmptyState
              title="No matching payment folders"
              description="Confirmed RCP receipts for each order are grouped automatically inside a single folder with bill print and download controls."
            />
          ) : (
            <>
              {/* Mobile Folder List */}
              <div className="md:hidden space-y-2.5">
                {groupedPaymentFolders.map((folder) => {
                  const isFolderOpen = Boolean(expandedFolderKeys[folder.key]);
                  const payShop = users.find((u) => u.uid === folder.shopId);
                  const totalQty = folder.items.reduce((s, it) => s + it.quantity, 0);
                  const isProductsExpanded = Boolean(expandedRecordIds[folder.key]);
                  const openOrderRcpEdit = () => {
                    const p = folder.primaryPayment;
                    const initialAmount = folder.isOrderFolder
                      ? folder.cumulativeReceived
                      : p.amount;
                    setEditingPayment(p);
                    setEditPayAmount(String(initialAmount));
                    setEditPayMethod(p.method);
                    setEditPayCollectedBy(p.collectedBy || '');
                    setEditPayNotes('');
                  };
                  return (
                    <div
                      key={folder.key}
                      className="rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#15171C] overflow-hidden"
                    >
                      <div className="p-3.5 space-y-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedFolderKeys((prev) => ({
                              ...prev,
                              [folder.key]: !prev[folder.key],
                            }))
                          }
                          aria-expanded={isFolderOpen}
                          className="w-full flex items-start justify-between gap-2 text-left"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              className={`mt-0.5 w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                isFolderOpen
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  : 'bg-[#F3F4F6] dark:bg-[#23262E] text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {isFolderOpen ? (
                                <FolderOpen className="w-4 h-4" />
                              ) : (
                                <Folder className="w-4 h-4" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono-num font-bold text-xs text-[var(--accent)]">
                                  {folder.orderNumber}
                                </span>
                                {folder.isOrderFolder ? (
                                  <>
                                    <span className="text-[11px] font-mono-num font-semibold px-1.5 py-0.5 rounded bg-[#F3F4F6] dark:bg-[#252830] text-[#5B606A] dark:text-[#C4C8D0]">
                                      {folder.primaryReceiptNumber}
                                    </span>
                                    <span className="text-[11px] font-mono-num text-[#858B95]">
                                      {folder.updateCount} update{folder.updateCount === 1 ? '' : 's'}
                                    </span>
                                  </>
                                ) : (
                                  <span className="text-[11px] font-mono-num text-[#858B95]">
                                    · {folder.receiptCount} RCP{folder.receiptCount === 1 ? '' : 's'}
                                  </span>
                                )}
                              </div>
                              <div className="font-semibold text-sm truncate mt-0.5">
                                {folder.shopName}
                              </div>
                              <div className="text-[11px] text-[#858B95] mt-0.5">
                                Updated {new Date(folder.latestCreatedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                              </div>
                            </div>
                          </div>
                          <div className="flex flex-col items-end shrink-0 gap-1">
                            <span className="font-mono-num font-bold text-sm text-emerald-600 dark:text-emerald-400">
                              {formatCurrency(folder.totalConfirmedInFolder, sym)}
                            </span>
                            {isFolderOpen ? (
                              <ChevronUp className="w-4 h-4 text-[#858B95]" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-[#858B95]" />
                            )}
                          </div>
                        </button>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <PaymentCollectionBadge status={folder.status} />
                          <span className="text-[#858B95] font-mono-num">
                            {folder.isOrderFolder ? `Order ${formatCurrency(folder.orderTotal, sym)}` : 'Account Credit'}
                            {folder.remainingBalance > 0.01 ? ` · Due ${formatCurrency(folder.remainingBalance, sym)}` : ''}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1 border-t border-[#E9EBEF] dark:border-[#30333A]">
                          {folder.isOrderFolder && (
                            <button
                              type="button"
                              onClick={openOrderRcpEdit}
                              aria-label={`Edit cash received for ${folder.primaryReceiptNumber}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            >
                              <Edit3 className="w-3 h-3" />
                              Edit Cash
                            </button>
                          )}
                          {folder.linkedOrder && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  generateOrderInvoicePdf(folder.linkedOrder!, settings, payShop, 'print')
                                }
                                aria-label={`Print bill ${folder.orderNumber}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-[#E9EBEF] dark:border-[#30333A]"
                              >
                                <Printer className="w-3 h-3" />
                                Print Bill
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  generateOrderInvoicePdf(folder.linkedOrder!, settings, payShop, 'download')
                                }
                                aria-label={`Download bill ${folder.orderNumber}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[var(--accent)] text-[var(--accent-foreground)]"
                              >
                                <Download className="w-3 h-3" />
                                Bill PDF
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const { periodPreset, customStart, customEnd } =
                                toLedgerPeriodArgs(calendarFilter);
                              const stmt = buildCustomerStatementFromLedger({
                                shopId: folder.shopId,
                                fallbackShopName: folder.shopName,
                                shop: payShop,
                                shopLedgers,
                                orders,
                                periodPreset,
                                customStart,
                                customEnd,
                              });
                              generateCustomerTradeStatementPdf(stmt, settings);
                            }}
                            aria-label={`Download trade statement PDF for ${folder.shopName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-[#E9EBEF] dark:border-[#30333A] text-[var(--accent)]"
                          >
                            <FileText className="w-3 h-3" />
                            Statement
                          </button>
                        </div>
                      </div>

                      {isFolderOpen && (
                        <div className="bg-[#F7F8FA] dark:bg-[#101114] border-t border-[#E9EBEF] dark:border-[#30333A] px-3 py-2.5 space-y-2.5">
                          {folder.isOrderFolder ? (
                            <>
                              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#5B606A] dark:text-[#C4C8D0]">
                                <span className="inline-flex items-center gap-1.5">
                                  <History className="w-3.5 h-3.5 text-amber-500" />
                                  Cash Update History ({folder.primaryReceiptNumber})
                                </span>
                                <span className="font-mono-num text-[#858B95]">
                                  {folder.cashHistory.length} entr{folder.cashHistory.length === 1 ? 'y' : 'ies'}
                                </span>
                              </div>
                              <div className="pl-2.5 border-l-2 border-amber-500/40 space-y-2">
                                {folder.cashHistory.map((entry) => {
                                  const isIncrease = entry.delta >= 0;
                                  return (
                                    <div
                                      key={entry.id}
                                      className="rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] p-2.5 space-y-1"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-mono-num text-xs font-bold text-[#17191C] dark:text-[#F5F5F5]">
                                          {formatCurrency(entry.previousAmount, sym)} → {formatCurrency(entry.amount, sym)}
                                        </span>
                                        <span
                                          className={`font-mono-num text-[11px] font-bold px-1.5 py-0.5 rounded ${
                                            isIncrease
                                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                              : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                          }`}
                                        >
                                          {isIncrease ? '+' : ''}{formatCurrency(entry.delta, sym)}
                                        </span>
                                      </div>
                                      <div className="text-[11px] text-[#858B95]">
                                        {new Date(entry.updatedAt).toLocaleString('en-IN', {
                                          day: '2-digit',
                                          month: 'short',
                                          year: 'numeric',
                                          hour: '2-digit',
                                          minute: '2-digit',
                                        })}{' '}
                                        · {entry.method} · {entry.collectedBy || 'Admin Desk'}
                                      </div>
                                      {entry.notes && (
                                        <div className="text-[11px] text-[#5B606A] dark:text-[#C4C8D0]">
                                          {entry.notes}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>

                              {folder.items.length > 0 && (
                                <div className="pt-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedRecordIds((prev) => ({
                                        ...prev,
                                        [folder.key]: !prev[folder.key],
                                      }))
                                    }
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)]"
                                  >
                                    <Package className="w-3 h-3" />
                                    <span>
                                      {isProductsExpanded
                                        ? 'Hide ordered products'
                                        : `Show ${folder.items.length} ordered product${folder.items.length === 1 ? '' : 's'} (${totalQty} qty)`}
                                    </span>
                                  </button>
                                  {isProductsExpanded && (
                                    <div className="mt-2 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] divide-y divide-[#E9EBEF] dark:divide-[#30333A] text-xs">
                                      {folder.items.map((it) => (
                                        <div key={`${folder.key}-mob-${it.productId}`} className="px-2.5 py-2 flex items-center justify-between gap-2">
                                          <div className="min-w-0">
                                            <div className="font-medium truncate">{it.productName}</div>
                                            <div className="text-[10.5px] font-mono-num text-[#858B95]">
                                              {it.quantity} {it.unitType} × {formatCurrency(it.unitPrice, sym)}
                                            </div>
                                          </div>
                                          <span className="font-mono-num font-semibold shrink-0">
                                            {formatCurrency(it.lineTotal, sym)}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="pl-2.5 border-l-2 border-amber-500/40 space-y-2">
                              {folder.receipts.map((row) => {
                                const p = row.payment;
                                return (
                                  <div
                                    key={p.id}
                                    className="rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] p-2.5 space-y-1.5"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-mono-num text-xs font-bold text-[#17191C] dark:text-[#F5F5F5]">
                                        {p.receiptNumber}
                                      </span>
                                      <span className="font-mono-num text-xs font-bold text-emerald-600 dark:text-emerald-400">
                                        +{formatCurrency(p.amount, sym)}
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-[#858B95]">
                                      {new Date(p.createdAt).toLocaleString('en-IN', {
                                        day: '2-digit',
                                        month: 'short',
                                        year: 'numeric',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}{' '}
                                      · {p.method} · {p.collectedBy || 'Admin Desk'}
                                    </div>
                                    {p.notes && (
                                      <div className="text-[11px] text-[#5B606A] dark:text-[#C4C8D0]">
                                        {p.notes}
                                      </div>
                                    )}
                                    <div className="flex items-center justify-end gap-1.5 pt-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingPayment(p);
                                          setEditPayAmount(String(p.amount));
                                          setEditPayMethod(p.method);
                                          setEditPayCollectedBy(p.collectedBy || '');
                                          setEditPayNotes(p.notes || '');
                                        }}
                                        aria-label={`Edit payment ${p.receiptNumber}`}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] border border-[#E9EBEF] dark:border-[#30333A]"
                                      >
                                        <Edit3 className="w-3 h-3" />
                                        Edit
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setDeletePayTarget(p)}
                                        aria-label={`Delete payment ${p.receiptNumber}`}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] border border-[#E9EBEF] dark:border-[#30333A] text-red-600"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                        Delete
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop Folder Table */}
              <div className="hidden md:block space-y-2.5">
                {groupedPaymentFolders.map((folder) => {
                  const isFolderOpen = Boolean(expandedFolderKeys[folder.key]);
                  const payShop = users.find((u) => u.uid === folder.shopId);
                  const totalQty = folder.items.reduce((s, it) => s + it.quantity, 0);
                  const isProductsExpanded = Boolean(expandedRecordIds[folder.key]);
                  const openOrderRcpEdit = () => {
                    const p = folder.primaryPayment;
                    const initialAmount = folder.isOrderFolder
                      ? folder.cumulativeReceived
                      : p.amount;
                    setEditingPayment(p);
                    setEditPayAmount(String(initialAmount));
                    setEditPayMethod(p.method);
                    setEditPayCollectedBy(p.collectedBy || '');
                    setEditPayNotes('');
                  };

                  return (
                    <div
                      key={folder.key}
                      className={`rounded-2xl border transition-colors overflow-hidden ${
                        isFolderOpen
                          ? 'border-amber-400/50 dark:border-amber-500/40 bg-white dark:bg-[#191B20]'
                          : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]/40'
                      }`}
                    >
                      {/* Folder Header Row */}
                      <div className="p-3.5 sm:px-4 flex items-center justify-between gap-4">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedFolderKeys((prev) => ({
                              ...prev,
                              [folder.key]: !prev[folder.key],
                            }))
                          }
                          aria-expanded={isFolderOpen}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left group"
                        >
                          <span
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                              isFolderOpen
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                : 'bg-[#F7F8FA] dark:bg-[#23262E] text-amber-600 dark:text-amber-400 group-hover:bg-amber-500/15'
                            }`}
                          >
                            {isFolderOpen ? (
                              <FolderOpen className="w-5 h-5" />
                            ) : (
                              <Folder className="w-5 h-5" />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-num font-bold text-sm text-[var(--accent)]">
                                {folder.orderNumber}
                              </span>
                              {folder.isOrderFolder ? (
                                <>
                                  <span className="text-xs font-semibold text-[#17191C] dark:text-[#F5F5F5] px-2 py-0.5 rounded-md bg-[#F3F4F6] dark:bg-[#252830] font-mono-num">
                                    {folder.primaryReceiptNumber}
                                  </span>
                                  <span className="text-[11px] font-medium text-[#858B95] font-mono-num">
                                    {folder.updateCount} update{folder.updateCount === 1 ? '' : 's'}
                                  </span>
                                </>
                              ) : (
                                <span className="text-xs font-medium text-[#5B606A] dark:text-[#C4C8D0] px-2 py-0.5 rounded-md bg-[#F3F4F6] dark:bg-[#252830] font-mono-num">
                                  {folder.receiptCount} RCP{folder.receiptCount === 1 ? '' : 's'}
                                </span>
                              )}
                              <PaymentCollectionBadge status={folder.status} />
                            </div>
                            <div className="flex items-center gap-2 mt-1 min-w-0">
                              <UserAvatar
                                src={resolveEffectiveAvatarUrl(payShop)}
                                name={folder.shopName}
                                fallbackName={payShop?.fullName}
                                size="xs"
                              />
                              <span className="text-xs font-medium truncate">
                                {folder.shopName}
                              </span>
                              <span className="text-[11px] text-[#858B95] whitespace-nowrap">
                                · Updated {new Date(folder.latestCreatedAt).toLocaleDateString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                })}
                              </span>
                              {folder.items.length > 0 && (
                                <span className="text-[11px] text-[#858B95] whitespace-nowrap hidden xl:inline">
                                  · {folder.items.length} item{folder.items.length === 1 ? '' : 's'} ({totalQty} qty)
                                </span>
                              )}
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-5 shrink-0">
                          <div className="text-right font-mono-num whitespace-nowrap">
                            <div className="text-[10.5px] uppercase tracking-wide text-[#858B95]">
                              {folder.isOrderFolder ? 'Order Total' : 'Total Credits'}
                            </div>
                            <div className="text-xs font-semibold">
                              {formatCurrency(folder.orderTotal, sym)}
                            </div>
                          </div>
                          <div className="text-right font-mono-num whitespace-nowrap">
                            <div className="text-[10.5px] uppercase tracking-wide text-[#858B95]">
                              {folder.isOrderFolder ? 'Cash Received' : 'RCP Paid'}
                            </div>
                            <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                              {folder.isOrderFolder
                                ? formatCurrency(folder.totalConfirmedInFolder, sym)
                                : `+${formatCurrency(folder.totalConfirmedInFolder, sym)}`}
                            </div>
                          </div>
                          {folder.isOrderFolder && (
                            <div className="text-right font-mono-num whitespace-nowrap min-w-[78px]">
                              <div className="text-[10.5px] uppercase tracking-wide text-[#858B95]">
                                Remaining
                              </div>
                              <div
                                className={`text-xs font-semibold ${
                                  folder.remainingBalance > 0.01
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                {formatCurrency(folder.remainingBalance, sym)}
                              </div>
                            </div>
                          )}

                          <div className="flex items-center gap-1.5 pl-2 border-l border-[#E9EBEF] dark:border-[#30333A]">
                            {folder.isOrderFolder && (
                              <button
                                type="button"
                                onClick={openOrderRcpEdit}
                                aria-label={`Edit cash received for ${folder.primaryReceiptNumber}`}
                                title={`Edit cash received (${folder.primaryReceiptNumber})`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Edit Cash</span>
                              </button>
                            )}
                            {folder.linkedOrder && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    generateOrderInvoicePdf(folder.linkedOrder!, settings, payShop, 'print')
                                  }
                                  aria-label={`Print bill ${folder.orderNumber}`}
                                  title={`Print ${folder.orderNumber} Bill`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  <span>Print</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    generateOrderInvoicePdf(folder.linkedOrder!, settings, payShop, 'download')
                                  }
                                  aria-label={`Download bill ${folder.orderNumber}`}
                                  title={`Download ${folder.orderNumber} Bill PDF`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>Bill</span>
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                const { periodPreset, customStart, customEnd } =
                                  toLedgerPeriodArgs(calendarFilter);
                                const stmt = buildCustomerStatementFromLedger({
                                  shopId: folder.shopId,
                                  fallbackShopName: folder.shopName,
                                  shop: payShop,
                                  shopLedgers,
                                  orders,
                                  periodPreset,
                                  customStart,
                                  customEnd,
                                });
                                generateCustomerTradeStatementPdf(stmt, settings);
                              }}
                              aria-label={`Download trade statement PDF for ${folder.shopName}`}
                              title={`Download ${folder.shopName} Trade Statement PDF`}
                              className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)] text-[var(--accent)]"
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedFolderKeys((prev) => ({
                                  ...prev,
                                  [folder.key]: !prev[folder.key],
                                }))
                              }
                              aria-label={`${isFolderOpen ? 'Collapse' : 'Expand'} RCP folder ${folder.orderNumber}`}
                              className="p-1.5 rounded-lg hover:bg-[#F3F4F6] dark:hover:bg-[#252830] text-[#858B95]"
                            >
                              {isFolderOpen ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Expanded Folder Contents: Cash Update History (orders) or Individual Receipts (account credits) */}
                      {isFolderOpen && (
                        <div className="bg-[#F7F8FA]/85 dark:bg-[#101114]/80 border-t border-[#E9EBEF] dark:border-[#30333A] px-5 py-3.5 space-y-3">
                          {folder.isOrderFolder ? (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2 pl-4">
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5B606A] dark:text-[#C4C8D0]">
                                  <History className="w-3.5 h-3.5 text-amber-500" />
                                  Cash Update History · {folder.primaryReceiptNumber}
                                </span>
                                <span className="text-[11px] font-mono-num text-[#858B95]">
                                  {folder.cashHistory.length} recorded update{folder.cashHistory.length === 1 ? '' : 's'}
                                </span>
                              </div>
                              <div className="pl-4 border-l-2 border-amber-500/40 space-y-2">
                                {folder.cashHistory.map((entry) => {
                                  const isIncrease = entry.delta >= 0;
                                  return (
                                    <div
                                      key={entry.id}
                                      className="rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] px-4 py-2.5 flex items-center justify-between gap-4"
                                    >
                                      <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <span className="font-mono-num font-bold text-xs text-[#17191C] dark:text-[#F5F5F5]">
                                            {formatCurrency(entry.previousAmount, sym)} → {formatCurrency(entry.amount, sym)}
                                          </span>
                                          <span className="text-[11px] text-[#858B95]">
                                            {new Date(entry.updatedAt).toLocaleString('en-IN', {
                                              day: '2-digit',
                                              month: 'short',
                                              year: 'numeric',
                                              hour: '2-digit',
                                              minute: '2-digit',
                                            })}
                                          </span>
                                          <span className="text-[11px] text-[#5B606A] dark:text-[#C4C8D0]">
                                            · {entry.method} · {entry.collectedBy || 'Admin Desk'}
                                          </span>
                                        </div>
                                        {entry.notes && (
                                          <div className="text-[11px] text-[#858B95] mt-0.5 truncate">
                                            {entry.notes}
                                          </div>
                                        )}
                                      </div>
                                      <span
                                        className={`font-mono-num font-bold text-xs px-2 py-0.5 rounded-md shrink-0 ${
                                          isIncrease
                                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                            : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                        }`}
                                      >
                                        {isIncrease ? '+' : ''}{formatCurrency(entry.delta, sym)}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ) : (
                            <div className="pl-4 border-l-2 border-amber-500/40 space-y-2">
                              {folder.receipts.map((row) => {
                                const p = row.payment;
                                return (
                                  <div
                                    key={p.id}
                                    className="rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] px-4 py-2.5 flex items-center justify-between gap-4"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-mono-num font-bold text-xs text-[#17191C] dark:text-[#F5F5F5]">
                                          {p.receiptNumber}
                                        </span>
                                        <span className="text-[11px] text-[#858B95]">
                                          {new Date(p.createdAt).toLocaleString('en-IN', {
                                            day: '2-digit',
                                            month: 'short',
                                            year: 'numeric',
                                            hour: '2-digit',
                                            minute: '2-digit',
                                          })}
                                        </span>
                                        <span className="text-[11px] text-[#5B606A] dark:text-[#C4C8D0]">
                                          · {p.method} · {p.collectedBy || 'Admin Desk'}
                                        </span>
                                      </div>
                                      {p.notes && (
                                        <div className="text-[11px] text-[#858B95] mt-0.5 truncate">
                                          {p.notes}
                                        </div>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-3 shrink-0">
                                      <span className="font-mono-num font-bold text-xs text-emerald-600 dark:text-emerald-400">
                                        +{formatCurrency(p.amount, sym)}
                                      </span>
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingPayment(p);
                                            setEditPayAmount(String(p.amount));
                                            setEditPayMethod(p.method);
                                            setEditPayCollectedBy(p.collectedBy || '');
                                            setEditPayNotes(p.notes || '');
                                          }}
                                          aria-label={`Edit payment ${p.receiptNumber}`}
                                          title="Edit Receipt"
                                          className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                                        >
                                          <Edit3 className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setDeletePayTarget(p)}
                                          aria-label={`Delete payment ${p.receiptNumber}`}
                                          title="Delete Receipt"
                                          className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-red-500 text-red-600"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {folder.items.length > 0 && (
                            <div className="pl-4">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedRecordIds((prev) => ({
                                    ...prev,
                                    [folder.key]: !prev[folder.key],
                                  }))
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline"
                              >
                                <Package className="w-3 h-3" />
                                <span>
                                  {isProductsExpanded
                                    ? 'Hide ordered products'
                                    : `Show ${folder.items.length} ordered product${folder.items.length === 1 ? '' : 's'} (${totalQty} qty)`}
                                </span>
                                {isProductsExpanded ? (
                                  <ChevronUp className="w-3 h-3" />
                                ) : (
                                  <ChevronDown className="w-3 h-3" />
                                )}
                              </button>
                              {isProductsExpanded && (
                                <div className="mt-2 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] overflow-hidden">
                                  <table className="w-full text-xs">
                                    <thead>
                                      <tr className="bg-[#F7F8FA] dark:bg-[#22252B] text-[#858B95] text-left">
                                        <th className="py-2 px-3 font-medium">Product</th>
                                        <th className="py-2 px-3 font-medium">SKU</th>
                                        <th className="py-2 px-3 font-medium text-right">Quantity</th>
                                        <th className="py-2 px-3 font-medium text-right">Unit Price</th>
                                        <th className="py-2 px-3 font-medium text-right">Line Amount</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                                      {folder.items.map((it) => (
                                        <tr key={`${folder.key}-${it.productId}`}>
                                          <td className="py-2 px-3 font-medium">{it.productName}</td>
                                          <td className="py-2 px-3 font-mono-num text-[#858B95]">{it.sku}</td>
                                          <td className="py-2 px-3 text-right font-mono-num font-semibold">
                                            {it.quantity} {it.unitType}
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono-num">
                                            {formatCurrency(it.unitPrice, sym)}
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono-num font-semibold">
                                            {formatCurrency(it.lineTotal, sym)}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )
        ) : filteredAllOrders.length === 0 ? (
          <EmptyState
            title="No orders match this payment filter"
            description="Orders placed by shops appear here with their order code, products, quantities, and real-time payment confirmation state."
          />
        ) : (
          <>
            <div className="md:hidden divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
              {filteredAllOrders.map((ord) => {
                const st = getOrderPaymentCollectionState(ord);
                const ordShop = users.find((u) => u.uid === ord.shopId);
                return (
                  <div key={ord.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar
                          src={resolveEffectiveAvatarUrl(ordShop)}
                          name={ord.shopName}
                          fallbackName={ordShop?.fullName}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-sm truncate">{ord.shopName}</div>
                          <div className="text-[11px] font-mono-num text-[var(--accent)]">
                            {ord.orderNumber} · {new Date(ord.createdAt).toLocaleDateString('en-IN')}
                          </div>
                        </div>
                      </div>
                      <PaymentCollectionBadge status={st.status} />
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="p-2 rounded-xl bg-[#F7F8FA] dark:bg-[#101114]">
                        <div className="text-[10px] text-[#858B95]">Total</div>
                        <div className="font-mono-num font-semibold truncate">{formatCurrency(st.total, sym)}</div>
                      </div>
                      <div className="p-2 rounded-xl bg-[#F7F8FA] dark:bg-[#101114]">
                        <div className="text-[10px] text-[#858B95]">Received</div>
                        <div className="font-mono-num font-semibold text-emerald-600 dark:text-emerald-400 truncate">
                          {formatCurrency(st.received, sym)}
                        </div>
                      </div>
                      <div className="p-2 rounded-xl bg-[#F7F8FA] dark:bg-[#101114]">
                        <div className="text-[10px] text-[#858B95]">Remaining</div>
                        <div className={`font-mono-num font-semibold truncate ${st.remaining > 0.01 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          {formatCurrency(st.remaining, sym)}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {st.remaining > 0.01 && (
                        <button
                          type="button"
                          onClick={() => {
                            setQueueFilter('all');
                            setSelectedQueueOrderId(ord.id);
                            setConfirmAmount(String(st.received));
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)]"
                        >
                          Update Due
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => generateOrderInvoicePdf(ord, settings, ordShop, 'print')}
                        aria-label={`Print bill ${ord.orderNumber}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A]"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Print</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => generateOrderInvoicePdf(ord, settings, ordShop, 'download')}
                        aria-label={`Download bill ${ord.orderNumber}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] text-[var(--accent)]"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Bill</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E9EBEF] dark:border-[#30333A] text-left text-xs text-[#858B95]">
                  <th className="pb-3 pr-3 font-medium">Order Code</th>
                  <th className="pb-3 pr-3 font-medium">Shop</th>
                  <th className="pb-3 pr-3 font-medium">Products &amp; Qty</th>
                  <th className="pb-3 pr-3 font-medium">Payment Status</th>
                  <th className="pb-3 pr-3 font-medium text-right">Order Amount</th>
                  <th className="pb-3 pr-3 font-medium text-right">Received</th>
                  <th className="pb-3 pr-3 font-medium text-right">Remaining</th>
                  <th className="pb-3 font-medium text-right">Statement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A] finance-tbody-stagger">
                {filteredAllOrders.map((ord) => {
                  const st = getOrderPaymentCollectionState(ord);
                  const ordShop = users.find((u) => u.uid === ord.shopId);
                  const isExp = Boolean(expandedOrderIds[ord.id]);
                  const totalQty = ord.items.reduce((s, it) => s + it.quantity, 0);

                  return (
                    <React.Fragment key={ord.id}>
                      <tr className="hover:bg-[#F7F8FA]/60 dark:hover:bg-[#22252B]/30">
                        <td className="py-3.5 pr-3 align-top whitespace-nowrap">
                          <div className="font-mono-num font-semibold text-xs text-[var(--accent)]">
                            {ord.orderNumber}
                          </div>
                          <div className="text-[11px] text-[#858B95]">
                            {new Date(ord.createdAt).toLocaleDateString('en-IN')}
                          </div>
                        </td>
                        <td className="py-3.5 pr-3 align-top">
                          <div className="flex items-center gap-2">
                            <UserAvatar
                              src={resolveEffectiveAvatarUrl(ordShop)}
                              name={ord.shopName}
                              fallbackName={ordShop?.fullName}
                              size="xs"
                            />
                            <span className="font-medium text-xs text-left">
                              {ord.shopName}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 pr-3 align-top">
                          <div className="text-xs line-clamp-1 max-w-xs">
                            {ord.items.map((it) => `${it.productName} × ${it.quantity}`).join(', ')}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedOrderIds((prev) => ({ ...prev, [ord.id]: !prev[ord.id] }))
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline mt-0.5"
                          >
                            <span>
                              {isExp ? 'Hide items' : `${ord.items.length} products (${totalQty} qty)`}
                            </span>
                            {isExp ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </button>
                        </td>
                        <td className="py-3.5 pr-3 align-top">
                          <PaymentCollectionBadge status={st.status} />
                        </td>
                        <td className="py-3.5 pr-3 align-top text-right font-mono-num text-xs font-semibold">
                          {formatCurrency(st.total, sym)}
                        </td>
                        <td className="py-3.5 pr-3 align-top text-right font-mono-num text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(st.received, sym)}
                        </td>
                        <td className="py-3.5 pr-3 align-top text-right font-mono-num text-xs font-semibold">
                          {st.remaining > 0.01 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setQueueFilter('all');
                                setSelectedQueueOrderId(ord.id);
                                setConfirmAmount(String(st.received));
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="text-amber-600 dark:text-amber-400 hover:underline"
                              title="Load this order into the payment confirmation desk"
                            >
                              {formatCurrency(st.remaining, sym)}
                            </button>
                          ) : (
                            <span className="text-emerald-600 dark:text-emerald-400">{formatCurrency(0, sym)}</span>
                          )}
                        </td>
                        <td className="py-3.5 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => generateOrderInvoicePdf(ord, settings, ordShop, 'print')}
                              aria-label={`Print bill ${ord.orderNumber}`}
                              title={`Print ${ord.orderNumber} Bill`}
                              className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => generateOrderInvoicePdf(ord, settings, ordShop, 'download')}
                              aria-label={`Download bill ${ord.orderNumber}`}
                              title={`Download ${ord.orderNumber} Bill PDF`}
                              className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] text-[var(--accent)]"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const { periodPreset, customStart, customEnd } =
                                  toLedgerPeriodArgs(calendarFilter);
                                const stmt = buildCustomerStatementFromLedger({
                                  shopId: ord.shopId,
                                  fallbackShopName: ord.shopName,
                                  shop: ordShop,
                                  shopLedgers,
                                  orders,
                                  periodPreset,
                                  customStart,
                                  customEnd,
                                });
                                generateCustomerTradeStatementPdf(stmt, settings);
                              }}
                              aria-label={`Download trade statement PDF for ${ord.shopName}`}
                              title={`Download ${ord.shopName} Trade Statement PDF`}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] text-[var(--accent)]"
                            >
                              <FileText className="w-3 h-3" />
                              <span>Stmt</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExp && (
                        <tr className="bg-[#F7F8FA]/80 dark:bg-[#101114]/70">
                          <td colSpan={8} className="p-3.5">
                            <div className="rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] overflow-hidden">
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="bg-[#F7F8FA] dark:bg-[#22252B] text-[#858B95] text-left">
                                    <th className="py-2 px-3 font-medium">Product</th>
                                    <th className="py-2 px-3 font-medium">SKU</th>
                                    <th className="py-2 px-3 font-medium text-right">Quantity</th>
                                    <th className="py-2 px-3 font-medium text-right">Unit Price</th>
                                    <th className="py-2 px-3 font-medium text-right">Line Amount</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                                  {ord.items.map((it) => (
                                    <tr key={`${ord.id}-${it.productId}`}>
                                      <td className="py-2 px-3 font-medium">{it.productName}</td>
                                      <td className="py-2 px-3 font-mono-num text-[#858B95]">{it.sku}</td>
                                      <td className="py-2 px-3 text-right font-mono-num font-semibold">
                                        {it.quantity} {it.unitType}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono-num">
                                        {formatCurrency(it.unitPrice, sym)}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono-num font-semibold">
                                        {formatCurrency(it.lineTotal, sym)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Cash Collection"
        subtitle="Record a general shop account settlement or confirm payment against an open order."
      >
        <form onSubmit={handleRecord} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Shop Account</label>
            <AnimatedSelect
              required
              value={shopId}
              onChange={(e) => {
                setShopId(e.target.value);
                setOrderId('');
              }}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            >
              {shops.map((s) => (
                <option key={s.uid} value={s.uid}>
                  {s.shopName || s.fullName}
                </option>
              ))}
            </AnimatedSelect>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Apply to Specific Order (Optional)</label>
            <AnimatedSelect
              value={orderId}
              onChange={(e) => {
                const oid = e.target.value;
                setOrderId(oid);
                const ord = unpaidOrdersForModalShop.find((o) => o.id === oid);
                if (ord) {
                  setAmount(String(getOrderPaymentCollectionState(ord).received));
                }
              }}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            >
              <option value="">General Shop Account Settlement</option>
              {unpaidOrdersForModalShop.map((o) => {
                const st = getOrderPaymentCollectionState(o);
                return (
                  <option key={o.id} value={o.id}>
                    {o.orderNumber} · {o.items.length} products · Due {formatCurrency(st.remaining, sym)} [{st.status}]
                  </option>
                );
              })}
            </AnimatedSelect>
          </div>

          {modalSelectedOrder && (
            <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-[#101114] border border-[#E9EBEF] dark:border-[#30333A] space-y-1.5 text-xs">
              <div className="flex items-center justify-between font-semibold">
                <span className="font-mono-num text-[var(--accent)]">{modalSelectedOrder.orderNumber}</span>
                <PaymentCollectionBadge status={getOrderPaymentCollectionState(modalSelectedOrder).status} />
              </div>
              <div className="space-y-1 text-[#858B95]">
                {modalSelectedOrder.items.map((it) => (
                  <div key={it.productId} className="flex justify-between gap-2">
                    <span className="truncate">
                      {it.productName} × {it.quantity} {it.unitType}
                    </span>
                    <span className="font-mono-num text-[#17191C] dark:text-[#F5F5F5]">
                      {formatCurrency(it.lineTotal, sym)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">
                {modalSelectedOrder ? `Total Cash Received (${sym})` : `Cash Amount (${sym})`}
              </label>
              <input
                type="number"
                min={modalSelectedOrder ? 0 : 0.01}
                max={modalSelectedOrder ? modalSelectedOrder.grandTotal : undefined}
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
              />
              {modalSelectedOrder && (
                <p className="text-[11px] text-[#858B95] mt-1">
                  Replaces previous {formatCurrency(modalSelectedOrder.cashReceived, sym)}.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Collection Method</label>
              <AnimatedSelect
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              >
                <option value="Cash on Delivery">Cash on Delivery</option>
                <option value="Cash Collection">Cash Collection</option>
                <option value="Cash Settlement">Cash Settlement</option>
              </AnimatedSelect>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Collected By (Driver / Staff)</label>
            <input
              value={collectedBy}
              onChange={(e) => setCollectedBy(e.target.value)}
              placeholder="e.g., Ramesh Kumar (Route Driver)"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Receipt Notes</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Partial cash installment, receipt signed..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A]">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="px-5 py-2 text-sm font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]">
              {submitting ? 'Recording...' : 'Save Cash Receipt'}
            </button>
          </div>
        </form>
      </Modal>
      {/* Edit Saved Payment / Single Order RCP Modal */}
      <Modal
        open={Boolean(editingPayment)}
        onClose={() => setEditingPayment(null)}
        title={
          editingPayment
            ? editingPayment.orderId
              ? `Edit Cash Received · ${editingPayment.receiptNumber}`
              : `Edit Payment ${editingPayment.receiptNumber}`
            : 'Edit Payment'
        }
        subtitle={
          editingPayment
            ? `${editingPayment.shopName}${editingPayment.orderNumber ? ` · ${editingPayment.orderNumber}` : ''}`
            : undefined
        }
        maxWidth="max-w-lg"
      >
        {editingPayment && (() => {
          const linkedOrder = editingPayment.orderId
            ? ordersById[editingPayment.orderId]
            : undefined;
          const legacySiblings = editingPayment.orderId
            ? payments.filter(
                (p) =>
                  p.shopId === editingPayment.shopId &&
                  p.orderId === editingPayment.orderId &&
                  p.id !== editingPayment.id
              )
            : [];
          const history = buildEffectiveCashHistory(editingPayment, legacySiblings);
          const currentReceived = linkedOrder
            ? roundMoney(Math.max(0, Number(linkedOrder.cashReceived) || 0))
            : roundMoney(editingPayment.amount);
          const nextAmountNum = roundMoney(Number(editPayAmount));
          const isValidNum = Number.isFinite(nextAmountNum);
          const deltaPreview = isValidNum ? roundMoney(nextAmountNum - currentReceived) : 0;
          const previewStatus = linkedOrder && isValidNum
            ? getOrderPaymentCollectionState({
                grandTotal: linkedOrder.grandTotal,
                cashReceived: Math.min(linkedOrder.grandTotal, Math.max(0, nextAmountNum)),
              })
            : null;

          return (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await updatePaymentRecord(editingPayment.id, editingPayment.shopId, {
                  amount: Number(editPayAmount),
                  method: editPayMethod,
                  collectedBy: editPayCollectedBy,
                  notes: editPayNotes,
                });
                setEditingPayment(null);
              }}
              className="space-y-4"
            >
              {linkedOrder && (
                <div className="rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114] p-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="text-[#858B95] text-[10.5px] uppercase tracking-wide">Order Total</div>
                    <div className="font-mono-num font-bold text-sm">{formatCurrency(linkedOrder.grandTotal, sym)}</div>
                  </div>
                  <div className="text-center">
                    <div className="text-[#858B95] text-[10.5px] uppercase tracking-wide">Current Received</div>
                    <div className="font-mono-num font-bold text-sm text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(currentReceived, sym)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[#858B95] text-[10.5px] uppercase tracking-wide">Balance Due</div>
                    <div className="font-mono-num font-bold text-sm text-amber-600 dark:text-amber-400">
                      {formatCurrency(Math.max(0, roundMoney(linkedOrder.grandTotal - currentReceived)), sym)}
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#858B95] mb-1">
                    {linkedOrder ? `Total Cash Received (${sym}) *` : `Amount (${sym}) *`}
                  </label>
                  <input
                    type="number"
                    min={linkedOrder ? 0 : 0.01}
                    max={linkedOrder ? linkedOrder.grandTotal : undefined}
                    step="0.01"
                    required
                    value={editPayAmount}
                    onChange={(e) => setEditPayAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#858B95] mb-1">Method</label>
                  <AnimatedSelect
                    value={editPayMethod}
                    onChange={(e) => setEditPayMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  >
                    <option value="Cash on Delivery">Cash on Delivery</option>
                    <option value="Cash Collection">Cash Collection</option>
                    <option value="Cash Settlement">Cash Settlement</option>
                  </AnimatedSelect>
                </div>
              </div>

              {linkedOrder && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditPayAmount('0')}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                    >
                      {formatCurrency(0, sym)}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditPayAmount(String(roundMoney(linkedOrder.grandTotal / 2)))}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                    >
                      50%
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditPayAmount(String(roundMoney(linkedOrder.grandTotal)))}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    >
                      Full Paid
                    </button>
                  </div>
                  {isValidNum && Math.abs(deltaPreview) > 0.009 && previewStatus && (
                    <span
                      className={`text-[11px] font-mono-num font-semibold px-2 py-0.5 rounded-md ${
                        deltaPreview >= 0
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {deltaPreview >= 0 ? '+' : ''}{formatCurrency(deltaPreview, sym)} · {previewStatus.status}
                    </span>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Collected By</label>
                <input
                  value={editPayCollectedBy}
                  onChange={(e) => setEditPayCollectedBy(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Update Note (optional)</label>
                <input
                  value={editPayNotes}
                  onChange={(e) => setEditPayNotes(e.target.value)}
                  placeholder="e.g. Received remaining cash on delivery"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                />
              </div>

              {history.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[#E9EBEF] dark:border-[#30333A]">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#5B606A] dark:text-[#C4C8D0]">
                    <span className="inline-flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-amber-500" />
                      Cash Update History
                    </span>
                    <span className="font-mono-num text-[11px] text-[#858B95]">
                      {history.length} entr{history.length === 1 ? 'y' : 'ies'}
                    </span>
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                    {history.map((h) => (
                      <div
                        key={h.id}
                        className="rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114] px-3 py-2 flex items-start justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="font-mono-num font-semibold text-[#17191C] dark:text-[#F5F5F5]">
                            {formatCurrency(h.previousAmount, sym)} → {formatCurrency(h.amount, sym)}
                          </div>
                          <div className="text-[#858B95]">
                            {new Date(h.updatedAt).toLocaleString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}{' '}
                            · {h.method}
                            {h.collectedBy ? ` · ${h.collectedBy}` : ''}
                          </div>
                          {h.notes && (
                            <div className="text-[#5B606A] dark:text-[#C4C8D0] mt-0.5">{h.notes}</div>
                          )}
                        </div>
                        <span
                          className={`font-mono-num font-bold shrink-0 ${
                            h.delta >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {h.delta >= 0 ? '+' : ''}{formatCurrency(h.delta, sym)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditingPayment(null)} className="px-4 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A]">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]">
                  {linkedOrder ? 'Update Cash & History' : 'Save Payment'}
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deletePayTarget)}
        title="Delete Payment Record"
        itemName={deletePayTarget ? `${deletePayTarget.receiptNumber} · ${formatCurrency(deletePayTarget.amount, sym)}` : undefined}
        description="Deleting this payment record automatically recalculates the linked order's paid amount, outstanding receivable, and collection status."
        onCancel={() => setDeletePayTarget(null)}
        onConfirm={async () => {
          if (deletePayTarget) {
            await deletePaymentRecord(deletePayTarget.id, deletePayTarget.shopId);
          }
        }}
      />
    </div>
  );
}

export function AdminShopLedgersView({ initialShopId }: { initialShopId?: string | null }) {
  return <AdminPaymentsView initialTab="collections" initialShopId={initialShopId} />;
}

export function AdminExpensesView() {
  const { expenses, settings, createExpense, updateExpense, reverseExpense, deleteExpense, notifyToast } = useApp();
  const [sourceFilter, setSourceFilter] = useState<'all' | 'online' | 'offline' | 'shared'>('all');
  const [calendarFilter, setCalendarFilter] = useState<FinanceCalendarValue>(DEFAULT_FINANCE_CALENDAR);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExp, setEditingExp] = useState<Expense | null>(null);
  const [deleteExpTarget, setDeleteExpTarget] = useState<Expense | null>(null);
  const [selectExpMode, setSelectExpMode] = useState(false);
  const [selectedExpIds, setSelectedExpIds] = useState<Set<string>>(() => clearSelection());
  const [bulkDeleteExpenses, setBulkDeleteExpenses] = useState<Expense[] | null>(null);
  const [form, setForm] = useState({
    category: 'Fuel' as string,
    amount: '',
    description: '',
    paymentMethod: 'Cash',
    source: 'shared' as 'online' | 'offline' | 'shared',
  });

  const expenseActivityDates = useMemo(
    () =>
      expenses
        .filter((e) => sourceFilter === 'all' || e.source === sourceFilter)
        .map((e) => e.createdAt),
    [expenses, sourceFilter]
  );

  const filtered = useMemo(
    () =>
      expenses.filter(
        (e) =>
          (sourceFilter === 'all' || e.source === sourceFilter) &&
          isIsoInCalendarFilter(e.createdAt, calendarFilter)
      ),
    [expenses, sourceFilter, calendarFilter]
  );

  const activeExpenses = filtered.filter((e) => !e.reversed);
  const totalAmount = activeExpenses.reduce((s, e) => s + e.amount, 0);
  const visibleExpIds = useMemo(() => filtered.map((e) => e.id), [filtered]);
  const expSelection = useMemo(
    () => getSelectionState(selectedExpIds, visibleExpIds),
    [selectedExpIds, visibleExpIds]
  );

  useEffect(() => {
    setSelectedExpIds((prev) => pruneSelection(prev, visibleExpIds));
  }, [visibleExpIds]);

  const byCategory = useMemo(() => {
    const map: Record<string, number> = {};
    activeExpenses.forEach((e) => {
      map[e.category] = (map[e.category] ?? 0) + e.amount;
    });
    return Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [activeExpenses]);

  const PIE_COLORS = getChartPalette(settings.accentColor);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingExp) {
      await updateExpense(editingExp.id, {
        category: form.category,
        amount: Number(form.amount),
        description: form.description.trim(),
        paymentMethod: form.paymentMethod,
        source: form.source,
      });
    } else {
      await createExpense({
        category: form.category,
        amount: Number(form.amount),
        description: form.description.trim(),
        paymentMethod: form.paymentMethod,
        source: form.source,
      });
    }
    setModalOpen(false);
    setEditingExp(null);
    setForm({ category: 'Fuel', amount: '', description: '', paymentMethod: 'Cash', source: 'shared' });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Operating Expenses"
        description="Track fuel, salaries, rent, electricity, packaging, transportation, and overhead across Online, Offline, and Shared channels."
        actions={
          <button
            type="button"
            onClick={() => {
              setEditingExp(null);
              setForm({ category: 'Fuel', amount: '', description: '', paymentMethod: 'Cash', source: 'shared' });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
          >
            <Plus className="w-4 h-4" />
            Log Expense
          </button>
        }
      />

      <FinanceCalendarFilter
        value={calendarFilter}
        onChange={setCalendarFilter}
        activityDates={expenseActivityDates}
        matchCount={filtered.length}
        itemLabel="expenses"
        ariaLabel="Expenses calendar filter"
      />

      <div
        data-lenis-prevent
        onWheel={handleLandscapeRailWheel}
        className="landscape-scroll-rail max-w-full min-w-0 overflow-x-auto -mx-1 px-1"
      >
        <LiquidSegmentedControl<'all' | 'online' | 'offline' | 'shared'>
          value={sourceFilter}
          onChange={setSourceFilter}
          ariaLabel="Expense channel filter"
          options={[
            { id: 'all', label: 'All' },
            { id: 'online', label: 'Online' },
            { id: 'offline', label: 'Offline' },
            { id: 'shared', label: 'Shared' },
          ]}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 card-shell p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Expense Mix by Category</h3>
            <span className="font-mono-num text-sm font-semibold">
              {formatCurrency(totalAmount, settings.currencySymbol)}
            </span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={byCategory} dataKey="value" nameKey="name" innerRadius={52} outerRadius={82} paddingAngle={2}>
                  {byCategory.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(val) => formatCurrency(Number(val ?? 0), settings.currencySymbol)} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-1.5 text-xs">
            {byCategory.slice(0, 6).map((c, idx) => (
              <div key={c.name} className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }} />
                  <span>{c.name}</span>
                </div>
                <span className="font-mono-num font-medium">{formatCurrency(c.value, settings.currencySymbol)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 card-shell p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Expense Ledger</h3>
            {filtered.length > 0 && (
              <div className="flex items-center gap-2">
                <SelectToggleButton
                  active={selectExpMode || expSelection.count > 0}
                  label="Select"
                  onToggle={() => {
                    if (selectExpMode || expSelection.count > 0) {
                      setSelectExpMode(false);
                      setSelectedExpIds(clearSelection());
                    } else {
                      setSelectExpMode(true);
                    }
                  }}
                />
                {(selectExpMode || expSelection.count > 0) && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedExpIds((prev) => toggleSelectAllVisible(prev, visibleExpIds))
                    }
                    className="text-xs font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                  >
                    {expSelection.allVisibleSelected
                      ? 'Deselect all'
                      : `Select all (${visibleExpIds.length})`}
                  </button>
                )}
              </div>
            )}
          </div>
          <BulkActionBar
            compact
            selectedCount={expSelection.count}
            totalVisibleCount={visibleExpIds.length}
            allVisibleSelected={expSelection.allVisibleSelected}
            itemLabel="expense"
            onToggleSelectAll={() =>
              setSelectedExpIds((prev) => toggleSelectAllVisible(prev, visibleExpIds))
            }
            onClear={() => setSelectedExpIds(clearSelection())}
            onDeleteSelected={() => {
              const ids = getSelectedVisibleIds(selectedExpIds, visibleExpIds);
              const targets = filtered.filter((e) => ids.includes(e.id));
              if (targets.length > 0) setBulkDeleteExpenses(targets);
            }}
          />
          <div className="md:hidden space-y-2.5">
            {filtered.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#858B95]">
                No operating expenses recorded for {formatCalendarFilterLabel(calendarFilter)}.
              </div>
            ) : (
              filtered.map((exp, idx) => (
                <ExpandableMobileCard
                  key={`m-exp-${exp.id}`}
                  index={idx}
                  className={exp.reversed ? 'opacity-60' : ''}
                  title={exp.category}
                  subtitle={`${exp.transactionId} · ${new Date(exp.createdAt).toLocaleDateString('en-IN')}`}
                  badge={exp.reversed ? <span className="text-[10px] font-semibold text-red-500">Reversed</span> : undefined}
                  primaryValue={formatCurrency(exp.amount, settings.currencySymbol)}
                  primarySub={exp.source}
                  details={[
                    { label: 'Description', value: exp.description || '—', fullWidth: true },
                    { label: 'Channel', value: <span className="capitalize">{exp.source}</span> },
                    { label: 'Method', value: exp.paymentMethod || 'Cash', align: 'right' },
                  ]}
                  actions={
                    <>
                      {(selectExpMode || expSelection.count > 0) && (
                        <SelectionCheckbox
                          size="sm"
                          checked={selectedExpIds.has(exp.id)}
                          ariaLabel={`Select expense ${exp.transactionId}`}
                          onChange={() =>
                            setSelectedExpIds((prev) => toggleSelectionId(prev, exp.id))
                          }
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingExp(exp);
                          setForm({
                            category: exp.category,
                            amount: String(exp.amount),
                            description: exp.description,
                            paymentMethod: exp.paymentMethod || 'Cash',
                            source: exp.source,
                          });
                          setModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      {!exp.reversed && (
                        <button
                          type="button"
                          onClick={() => void reverseExpense(exp.id, 'Reversed from Expenses ledger')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-amber-200 dark:border-amber-500/30 text-amber-600"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Reverse
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteExpTarget(exp)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-red-200 dark:border-red-500/30 text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </>
                  }
                />
              ))
            )}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E9EBEF] dark:border-[#30333A] text-left text-xs text-[#858B95]">
                  <th className="pb-3 font-medium">TXN / Date</th>
                  <th className="pb-3 font-medium">Category</th>
                  <th className="pb-3 font-medium">Description</th>
                  <th className="pb-3 font-medium text-right">Amount</th>
                  <th className="pb-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A] finance-tbody-stagger">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-xs text-[#858B95]">
                      No operating expenses recorded for {formatCalendarFilterLabel(calendarFilter)}.
                    </td>
                  </tr>
                ) : (
                  filtered.map((exp) => (
                  <tr key={exp.id} className={exp.reversed ? 'opacity-50 line-through' : ''}>
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2">
                        {(selectExpMode || expSelection.count > 0) && (
                          <SelectionCheckbox
                            size="sm"
                            checked={selectedExpIds.has(exp.id)}
                            ariaLabel={`Select expense ${exp.transactionId}`}
                            onChange={() =>
                              setSelectedExpIds((prev) => toggleSelectionId(prev, exp.id))
                            }
                          />
                        )}
                        <div>
                          <div className="font-mono-num text-xs font-medium">{exp.transactionId}</div>
                          <div className="text-[11px] text-[#858B95]">{new Date(exp.createdAt).toLocaleDateString('en-IN')}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-xs">
                      <div className="font-medium">{exp.category}</div>
                      <div className="text-[#858B95] capitalize">{exp.source}</div>
                    </td>
                    <td className="py-3 pr-3 text-xs">{exp.description}</td>
                    <td className="py-3 pr-3 text-right font-mono-num font-medium">
                      {formatCurrency(exp.amount, settings.currencySymbol)}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingExp(exp);
                            setForm({
                              category: exp.category,
                              amount: String(exp.amount),
                              description: exp.description,
                              paymentMethod: exp.paymentMethod || 'Cash',
                              source: exp.source,
                            });
                            setModalOpen(true);
                          }}
                          aria-label={`Edit expense ${exp.transactionId}`}
                          title="Edit Expense"
                          className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {!exp.reversed && (
                          <button
                            type="button"
                            onClick={() => void reverseExpense(exp.id, 'Reversed from Expenses ledger')}
                            aria-label={`Reverse expense ${exp.transactionId}`}
                            title="Reverse Expense"
                            className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] text-amber-600 hover:border-amber-500"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteExpTarget(exp)}
                          aria-label={`Delete expense ${exp.transactionId}`}
                          title="Delete Expense"
                          className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-red-500 text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingExp(null);
        }}
        title={editingExp ? `Edit Expense ${editingExp.transactionId}` : 'Log Operating Expense'}
      >
        <form onSubmit={handleAdd} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Category</label>
              <AnimatedSelect
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </AnimatedSelect>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Business Channel</label>
              <AnimatedSelect
                value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value as 'online' | 'offline' | 'shared' })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              >
                <option value="shared">Shared Overhead</option>
                <option value="online">Online Wholesale</option>
                <option value="offline">Offline Counter</option>
              </AnimatedSelect>
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-[#858B95] mb-1">Amount ({settings.currencySymbol})</label>
              <input
                type="number"
                min={0.01}
                step="0.01"
                required
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Description</label>
            <input
              required
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Diesel refill, warehouse rent, packaging tape..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditingExp(null);
              }}
              className="px-4 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
            >
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 text-sm font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]">
              {editingExp ? 'Update Expense' : 'Save Expense'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteExpTarget || bulkDeleteExpenses)}
        title={
          bulkDeleteExpenses && bulkDeleteExpenses.length > 1
            ? 'Delete Selected Expenses'
            : 'Delete Operating Expense'
        }
        itemName={
          deleteExpTarget
            ? `${deleteExpTarget.transactionId} · ${deleteExpTarget.category}`
            : bulkDeleteExpenses?.length === 1
              ? `${bulkDeleteExpenses[0].transactionId} · ${bulkDeleteExpenses[0].category}`
              : undefined
        }
        itemCount={bulkDeleteExpenses?.length}
        itemPreview={bulkDeleteExpenses?.map((e) => `${e.transactionId} · ${e.category}`)}
        description={
          bulkDeleteExpenses && bulkDeleteExpenses.length > 1
            ? 'All selected expense records will be permanently deleted and your net profit and operating overhead will be recalculated.'
            : 'This permanently deletes this expense record and recalculates your net profit and operating overhead.'
        }
        confirmLabel={
          bulkDeleteExpenses && bulkDeleteExpenses.length > 1
            ? `Delete ${bulkDeleteExpenses.length} Expenses`
            : 'Delete Permanently'
        }
        onCancel={() => {
          setDeleteExpTarget(null);
          setBulkDeleteExpenses(null);
        }}
        onConfirm={async () => {
          if (bulkDeleteExpenses && bulkDeleteExpenses.length > 0) {
            const res = await runBulkDelete(
              bulkDeleteExpenses.map((e) => e.id),
              (id) => deleteExpense(id)
            );
            setSelectedExpIds(clearSelection());
            setSelectExpMode(false);
            if (res.failed > 0) {
              notifyToast('error', `Deleted ${res.succeeded}, failed to delete ${res.failed}.`);
            } else {
              notifyToast('success', `Deleted ${res.succeeded} expense${res.succeeded === 1 ? '' : 's'}.`);
            }
            return;
          }
          if (deleteExpTarget) await deleteExpense(deleteExpTarget.id);
        }}
      />
    </div>
  );
}

export function AdminFinancialReportsView() {
  const { orders, offlineSales, expenses, settings } = useApp();
  const [calendarFilter, setCalendarFilter] = useState<FinanceCalendarValue>(DEFAULT_FINANCE_CALENDAR);

  const bounds = useMemo(
    () => resolveCalendarFilterBounds(calendarFilter),
    [calendarFilter]
  );
  const periodLabel = useMemo(
    () => formatCalendarFilterLabel(calendarFilter),
    [calendarFilter]
  );
  const metrics = useMemo(
    () => computeCombinedMetrics(orders, offlineSales, expenses, bounds),
    [orders, offlineSales, expenses, bounds]
  );

  const filteredExpensesForReport = useMemo(
    () => expenses.filter((e) => isIsoInCalendarFilter(e.createdAt, calendarFilter)),
    [expenses, calendarFilter]
  );
  const filteredOfflineSalesForReport = useMemo(
    () => offlineSales.filter((s) => isIsoInCalendarFilter(s.createdAt, calendarFilter)),
    [offlineSales, calendarFilter]
  );
  const reportActivityDates = useMemo(
    () => [
      ...orders.map((o) => o.createdAt),
      ...offlineSales.map((s) => s.createdAt),
      ...expenses.map((e) => e.createdAt),
    ],
    [orders, offlineSales, expenses]
  );
  const matchingTransactionsCount = useMemo(
    () =>
      orders.filter((o) => isIsoInCalendarFilter(o.createdAt, calendarFilter)).length +
      filteredOfflineSalesForReport.length +
      filteredExpensesForReport.length,
    [orders, calendarFilter, filteredOfflineSalesForReport.length, filteredExpensesForReport.length]
  );

  const chartData = [
    { name: 'Online', Revenue: metrics.online.recognizedRevenue, Cash: metrics.online.cashReceived, Profit: metrics.online.netProfit },
    { name: 'Offline', Revenue: metrics.offline.recognizedRevenue, Cash: metrics.offline.cashReceived, Profit: metrics.offline.netProfit },
    { name: 'Combined', Revenue: metrics.combinedRevenue, Cash: metrics.combinedCashReceived, Profit: metrics.combinedNetProfit },
  ];

  const rows: Array<{
    label: string;
    category: string;
    online: number;
    offline: number;
    combined: number;
    mode: 'split' | 'margin';
    emphasis?: 'subtotal' | 'total';
  }> = [
    {
      label: 'Recognized Revenue',
      category: 'Accrual',
      online: metrics.online.recognizedRevenue,
      offline: metrics.offline.recognizedRevenue,
      combined: metrics.combinedRevenue,
      mode: 'split',
    },
    {
      label: 'Cash Collected',
      category: 'Cash Flow',
      online: metrics.online.cashReceived,
      offline: metrics.offline.cashReceived,
      combined: metrics.combinedCashReceived,
      mode: 'split',
    },
    {
      label: 'Outstanding Receivables',
      category: 'Due',
      online: metrics.online.outstandingReceivables,
      offline: metrics.offline.outstandingReceivables,
      combined: metrics.combinedOutstanding,
      mode: 'split',
    },
    {
      label: 'Cost of Goods Sold (COGS)',
      category: 'Direct Cost',
      online: metrics.online.costOfGoodsSold,
      offline: metrics.offline.costOfGoodsSold,
      combined: metrics.combinedCogs,
      mode: 'margin',
    },
    {
      label: 'Gross Profit',
      category: 'Subtotal',
      online: metrics.online.grossProfit,
      offline: metrics.offline.grossProfit,
      combined: metrics.combinedGrossProfit,
      mode: 'margin',
      emphasis: 'subtotal',
    },
    {
      label: 'Operating Expenses',
      category: 'Expense',
      online: metrics.online.operatingExpenses,
      offline: metrics.offline.operatingExpenses,
      combined: metrics.combinedExpenses,
      mode: 'margin',
    },
    {
      label: 'Net Profit',
      category: 'Bottom Line',
      online: metrics.online.netProfit,
      offline: metrics.offline.netProfit,
      combined: metrics.combinedNetProfit,
      mode: 'margin',
      emphasis: 'total',
    },
  ];

  const netMarginPct =
    metrics.combinedRevenue > 0
      ? Math.round((metrics.combinedNetProfit / metrics.combinedRevenue) * 1000) / 10
      : 0;
  const collectionRatePct =
    metrics.combinedRevenue > 0
      ? Math.round((metrics.combinedCashReceived / metrics.combinedRevenue) * 1000) / 10
      : 0;

  const getRowRatioInfo = (row: (typeof rows)[number]): { label: string; barPct: number } => {
    if (row.mode === 'margin') {
      const pct =
        metrics.combinedRevenue > 0
          ? Math.round((row.combined / metrics.combinedRevenue) * 1000) / 10
          : 0;
      return { label: `${pct}% of rev`, barPct: Math.max(0, Math.min(100, Math.abs(pct))) };
    }
    const onlinePct =
      row.combined > 0 ? Math.round((Math.max(0, row.online) / row.combined) * 100) : 0;
    return { label: `${onlinePct}% online`, barPct: Math.max(0, Math.min(100, onlinePct)) };
  };

  const exportFileSlug = calendarFilter.preset === 'custom'
    ? `${calendarFilter.startDate || 'start'}-to-${calendarFilter.endDate || 'end'}`
    : calendarFilter.preset;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Financial Statements & P&L"
        description="Auditable separation between accrual revenue, actual cash collected, receivables, COGS, and net profit."
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  `financial-pnl-${exportFileSlug}.csv`,
                  ['Metric', 'Online', 'Offline', 'Combined'],
                  rows.map((r) => [r.label, r.online, r.offline, r.combined])
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() =>
                generateFinancialReportPdf(
                  metrics,
                  filteredExpensesForReport,
                  filteredOfflineSalesForReport,
                  settings,
                  periodLabel.toUpperCase()
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
            >
              <Download className="w-4 h-4" />
              Download P&L PDF
            </button>
          </>
        }
      />

      <FinanceCalendarFilter
        value={calendarFilter}
        onChange={setCalendarFilter}
        activityDates={reportActivityDates}
        matchCount={matchingTransactionsCount}
        itemLabel="transactions"
        ariaLabel="Financial reports calendar filter"
      />

      {/* Full-width Profit & Loss Statement Card */}
      <div className="card-shell p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-1 border-b border-[#E5E7EB] dark:border-white/[0.07]">
          <div>
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-[#0B0B0D] dark:text-white">
              Profit & Loss Statement
            </h3>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{periodLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">Net margin {netMarginPct}%</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">Collected {collectionRatePct}%</span>
            </p>
          </div>
          <span className="text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF]">
            Currency {settings.currencySymbol}
          </span>
        </div>

        {/* Mobile Highlight Summary Strip (zero horizontal scroll) */}
        <div className="grid grid-cols-2 gap-2.5 md:hidden">
          <div className="rounded-2xl bg-white dark:bg-[#1E2128] p-3.5 shadow-[0_1px_4px_rgba(15,23,42,0.04)] dark:shadow-none">
            <div className="text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
              Combined Revenue
            </div>
            <div className="text-[16px] font-bold font-mono-num text-[#0B0B0D] dark:text-white mt-0.5 truncate">
              {formatCurrency(metrics.combinedRevenue, settings.currencySymbol)}
            </div>
          </div>
          <div className="rounded-2xl bg-[var(--accent-soft)] p-3.5">
            <div className="text-[11px] font-medium text-[var(--accent)]">
              Combined Net Profit
            </div>
            <div
              className={`text-[16px] font-bold font-mono-num mt-0.5 truncate ${
                metrics.combinedNetProfit < 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-[#0B0B0D] dark:text-white'
              }`}
            >
              {formatCurrency(metrics.combinedNetProfit, settings.currencySymbol)}
            </div>
          </div>
        </div>

        {/* Mobile Zero-Scroll Stacked Statement Cards */}
        <div
          key={`pnl-mobile-${exportFileSlug}`}
          className="space-y-2.5 md:hidden"
          aria-label="Profit and loss mobile breakdown"
        >
          {rows.map((row, idx) => {
            const isTotal = row.emphasis === 'total';
            const isSubtotal = row.emphasis === 'subtotal';
            const ratio = getRowRatioInfo(row);
            return (
              <div
                key={row.label}
                style={{ '--row-idx': idx } as React.CSSProperties}
                className={`finance-row-stagger rounded-2xl p-3.5 space-y-2.5 transition-colors ${
                  isTotal
                    ? 'bg-[var(--accent-soft)] border border-[var(--accent-border)]'
                    : isSubtotal
                    ? 'bg-white dark:bg-[#20242C] border border-[#E6E8EE] dark:border-white/[0.08]'
                    : 'bg-white dark:bg-[#1E2128]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div
                      className={`text-[13.5px] leading-snug ${
                        isTotal || isSubtotal
                          ? 'font-bold text-[#0B0B0D] dark:text-white'
                          : 'font-semibold text-[#17191C] dark:text-[#F3F4F6]'
                      }`}
                    >
                      {row.label}
                    </div>
                    <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] mt-0.5 flex items-center gap-1.5">
                      <span>{row.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">{ratio.label}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[10px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                      Combined
                    </div>
                    <div
                      className={`text-[14.5px] font-bold font-mono-num ${
                        row.combined < 0
                          ? 'text-red-600 dark:text-red-400'
                          : isTotal
                          ? 'text-[var(--accent)]'
                          : 'text-[#0B0B0D] dark:text-white'
                      }`}
                    >
                      {formatCurrency(row.combined, settings.currencySymbol)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.06]">
                  <div className="min-w-0">
                    <div className="text-[10.5px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                      Online
                    </div>
                    <div className="text-[13px] font-semibold font-mono-num text-[#17191C] dark:text-[#E5E7EB] truncate">
                      {formatCurrency(row.online, settings.currencySymbol)}
                    </div>
                  </div>
                  <div className="min-w-0 text-right">
                    <div className="text-[10.5px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                      Offline
                    </div>
                    <div className="text-[13px] font-semibold font-mono-num text-[#17191C] dark:text-[#E5E7EB] truncate">
                      {formatCurrency(row.offline, settings.currencySymbol)}
                    </div>
                  </div>
                </div>

                <div className="h-1.5 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--accent)] finance-bar-fill"
                    style={{ width: `${ratio.barPct}%`, '--row-idx': idx } as React.CSSProperties}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop & Tablet Wide Statement Table */}
        <div className="hidden md:block overflow-x-auto rounded-2xl bg-white dark:bg-[#191B20]">
          <table className="w-full min-w-[680px] text-sm">
            <thead>
              <tr className="border-b border-[#E9EBEF] dark:border-white/[0.08] text-left text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                <th className="py-3.5 pl-5 pr-4 font-semibold w-[32%]">Line Item</th>
                <th className="py-3.5 px-4 font-semibold text-right w-[17%]">Online</th>
                <th className="py-3.5 px-4 font-semibold text-right w-[17%]">Offline</th>
                <th className="py-3.5 px-4 font-semibold text-right w-[18%]">Combined</th>
                <th className="py-3.5 pl-4 pr-5 font-semibold text-right w-[16%]">Ratio / Share</th>
              </tr>
            </thead>
            <tbody
              key={`pnl-desktop-${exportFileSlug}`}
              className="divide-y divide-[#F0F1F4] dark:divide-white/[0.06]"
            >
              {rows.map((row, idx) => {
                const isTotal = row.emphasis === 'total';
                const isSubtotal = row.emphasis === 'subtotal';
                const ratio = getRowRatioInfo(row);
                return (
                  <tr
                    key={row.label}
                    style={{ '--row-idx': idx } as React.CSSProperties}
                    className={`finance-row-stagger ${
                      isTotal
                        ? 'bg-[var(--accent-soft)] font-bold'
                        : isSubtotal
                        ? 'bg-[#F7F8FA] dark:bg-[#22252D] font-semibold'
                        : 'hover:bg-[#FAFBFD] dark:hover:bg-[#1E2128]'
                    }`}
                  >
                    <td className="py-4 pl-5 pr-4">
                      <div className="flex items-baseline gap-2">
                        <span className="text-[#0B0B0D] dark:text-white">{row.label}</span>
                        <span className="text-[11px] font-normal text-[#7A818D] dark:text-[#9CA3AF]">
                          {row.category}
                        </span>
                      </div>
                    </td>
                    <td className="py-4 px-4 text-right font-mono-num text-[#374151] dark:text-[#D1D5DB]">
                      {formatCurrency(row.online, settings.currencySymbol)}
                    </td>
                    <td className="py-4 px-4 text-right font-mono-num text-[#374151] dark:text-[#D1D5DB]">
                      {formatCurrency(row.offline, settings.currencySymbol)}
                    </td>
                    <td
                      className={`py-4 px-4 text-right font-mono-num ${
                        row.combined < 0
                          ? 'text-red-600 dark:text-red-400'
                          : isTotal
                          ? 'text-[var(--accent)] font-bold'
                          : 'text-[#0B0B0D] dark:text-white font-semibold'
                      }`}
                    >
                      {formatCurrency(row.combined, settings.currencySymbol)}
                    </td>
                    <td className="py-4 pl-4 pr-5">
                      <div className="flex flex-col items-end gap-1.5">
                        <span className="text-[11.5px] font-mono-num text-[#525866] dark:text-[#9CA3AF] whitespace-nowrap">
                          {ratio.label}
                        </span>
                        <div className="w-24 h-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--accent)] finance-bar-fill"
                            style={{ width: `${ratio.barPct}%`, '--row-idx': idx } as React.CSSProperties}
                          />
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Full-width Channel Comparison Chart */}
      <div className="card-shell p-4 sm:p-6 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm sm:text-base font-bold text-[#0B0B0D] dark:text-white">
            Channel Financial Comparison
          </h3>
          <span className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
            Revenue · Cash · Net Profit
          </span>
        </div>
        <div className="h-72 sm:h-80">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E9EBEF" opacity={0.4} />
              <XAxis dataKey="name" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip formatter={(val) => formatCurrency(Number(val ?? 0), settings.currencySymbol)} />
              <Bar dataKey="Revenue" fill={settings.accentColor || '#2563EB'} radius={[6, 6, 0, 0]} />
              <Bar dataKey="Cash" fill="#10B981" radius={[6, 6, 0, 0]} />
              <Bar dataKey="Profit" fill={darkenHex(settings.accentColor || '#2563EB', 0.24)} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

export function AdminInvoicesView() {
  const { orders, users, settings } = useApp();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');

  const handlePreview = (orderId: string) => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return;
    const shop = users.find((u) => u.uid === order.shopId);
    const url = generateOrderInvoicePdf(order, settings, shop, 'preview');
    if (typeof url === 'string') {
      setPreviewTitle(`Invoice Preview · ${order.orderNumber}`);
      setPreviewUrl(url);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Wholesale Invoices & Delivery Challans"
        description="Preview, download, or print formatted wholesale tax invoices and driver delivery challans."
      />
      <div className="card-shell p-4 sm:p-5">
        <div className="md:hidden space-y-2.5">
          {orders.map((ord, idx) => {
            const shop = users.find((u) => u.uid === ord.shopId);
            const invCode = `INV-${ord.orderNumber.replace(/^ORD-/, '')}`;
            return (
              <ExpandableMobileCard
                key={`m-inv-${ord.id}`}
                index={idx}
                leading={
                  <UserAvatar
                    src={resolveEffectiveAvatarUrl(shop)}
                    name={ord.shopName}
                    fallbackName={shop?.fullName}
                    size="sm"
                  />
                }
                title={ord.shopName}
                subtitle={invCode}
                primaryValue={formatCurrency(ord.grandTotal, settings.currencySymbol)}
                primarySub={<StatusText status={ord.paymentStatus} />}
                details={[
                  { label: 'Invoice #', value: <span className="font-mono-num">{invCode}</span> },
                  { label: 'Order #', value: <span className="font-mono-num">{ord.orderNumber}</span>, align: 'right' },
                  { label: 'Date', value: new Date(ord.createdAt).toLocaleDateString('en-IN') },
                  { label: 'Payment', value: <StatusText status={ord.paymentStatus} />, align: 'right' },
                ]}
                actions={
                  <>
                    <button
                      type="button"
                      onClick={() => handlePreview(ord.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => generateOrderInvoicePdf(ord, settings, shop, 'print')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print Bill
                    </button>
                    <button
                      type="button"
                      onClick={() => generateOrderInvoicePdf(ord, settings, shop, 'download')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Invoice
                    </button>
                    <button
                      type="button"
                      onClick={() => generateOrderInvoicePdf(ord, settings, shop, 'challan')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Challan
                    </button>
                  </>
                }
              />
            );
          })}
        </div>
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E9EBEF] dark:border-[#30333A] text-left text-xs text-[#858B95]">
                <th className="pb-3 font-medium">Invoice / Order</th>
                <th className="pb-3 font-medium">Date</th>
                <th className="pb-3 font-medium">Shop</th>
                <th className="pb-3 font-medium">Payment</th>
                <th className="pb-3 font-medium text-right">Total</th>
                <th className="pb-3 font-medium text-right">Documents</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A] finance-tbody-stagger">
              {orders.map((ord) => {
                const shop = users.find((u) => u.uid === ord.shopId);
                return (
                  <tr key={ord.id}>
                    <td className="py-3.5 pr-4 font-mono-num font-medium">
                      INV-{ord.orderNumber.replace(/^ORD-/, '')}
                      <div className="text-[11px] text-[#858B95] font-normal">{ord.orderNumber}</div>
                    </td>
                    <td className="py-3.5 pr-4 text-xs text-[#858B95]">{new Date(ord.createdAt).toLocaleDateString('en-IN')}</td>
                    <td className="py-3.5 pr-4">
                      <div className="flex items-center gap-2">
                        <UserAvatar
                          src={resolveEffectiveAvatarUrl(shop)}
                          name={ord.shopName}
                          fallbackName={shop?.fullName}
                          size="xs"
                        />
                        <span className="font-medium">{ord.shopName}</span>
                      </div>
                    </td>
                    <td className="py-3.5 pr-4">
                      <StatusText status={ord.paymentStatus} />
                    </td>
                    <td className="py-3.5 pr-4 text-right font-mono-num font-medium">
                      {formatCurrency(ord.grandTotal, settings.currencySymbol)}
                    </td>
                    <td className="py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handlePreview(ord.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => generateOrderInvoicePdf(ord, settings, shop, 'print')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Print Bill
                        </button>
                        <button
                          type="button"
                          onClick={() => generateOrderInvoicePdf(ord, settings, shop, 'download')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Invoice
                        </button>
                        <button
                          type="button"
                          onClick={() => generateOrderInvoicePdf(ord, settings, shop, 'challan')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Challan
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={Boolean(previewUrl)} onClose={() => setPreviewUrl(null)} title={previewTitle} maxWidth="max-w-4xl">
        {previewUrl && (
          <div className="space-y-3">
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => printPdfBlobUrl(previewUrl)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
              <a
                href={previewUrl}
                download={`${previewTitle.replace(/\s+/g, '-') || 'Order-Bill'}.pdf`}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)]"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </a>
            </div>
            <iframe src={previewUrl} title={previewTitle} className="w-full h-[64vh] rounded-2xl border border-[#E9EBEF] dark:border-[#30333A]" />
          </div>
        )}
      </Modal>
    </div>
  );
}

export function AdminPdfReportsView() {
  const { orders, products, offlineSales, expenses, deliveryRoutes, users, shopLedgers, settings } = useApp();
  const [selectedShopId, setSelectedShopId] = useState(users.find((u) => u.role !== 'super_admin')?.uid || '');

  const combinedAll = useMemo(() => computeCombinedMetrics(orders, offlineSales, expenses), [orders, offlineSales, expenses]);
  const combinedMonth = useMemo(
    () => computeCombinedMetrics(orders, offlineSales, expenses, getDateRangeBounds('thisMonth')),
    [orders, offlineSales, expenses]
  );

  const shops = users.filter((u) => u.role !== 'super_admin');

  return (
    <div className="space-y-6">
      <SectionHeader
        title="PDF Report Center"
        description="Generate boardroom-ready PDF statements for accounting, inventory audits, shop accounts, and delivery operations."
      />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="card-shell p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="font-semibold">All-Time Financial Statement</h3>
            <p className="text-xs text-[#858B95] mt-1">Online, Offline, and Combined P&L with expense breakdown.</p>
          </div>
          <button
            type="button"
            onClick={() => generateFinancialReportPdf(combinedAll, expenses, offlineSales, settings, 'ALL TIME')}
            className="inline-flex items-center justify-center gap-2 py-2.5 text-xs font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
          >
            <Download className="w-4 h-4" />
            Download PDF
          </button>
        </div>

        <div className="card-shell p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="font-semibold">Monthly Financial Statement</h3>
            <p className="text-xs text-[#858B95] mt-1">Current month recognized revenue, cash receipts, and net profit.</p>
          </div>
          <button
            type="button"
            onClick={() => generateFinancialReportPdf(combinedMonth, expenses, offlineSales, settings, 'THIS MONTH')}
            className="inline-flex items-center justify-center gap-2 py-2.5 text-xs font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
          >
            <Download className="w-4 h-4" />
            Download PDF
          </button>
        </div>

        <div className="card-shell p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="font-semibold">Consolidated Batch Orders</h3>
            <p className="text-xs text-[#858B95] mt-1">All {orders.length} wholesale orders with status and receivables.</p>
          </div>
          <button
            type="button"
            onClick={() => generateBatchOrdersPdf(orders, settings)}
            className="inline-flex items-center justify-center gap-2 py-2.5 text-xs font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
          >
            <Download className="w-4 h-4" />
            Download PDF
          </button>
        </div>

        <div className="card-shell p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="font-semibold">Inventory Valuation Report</h3>
            <p className="text-xs text-[#858B95] mt-1">SKU stock availability, reserved counts, cost & wholesale valuation.</p>
          </div>
          <button
            type="button"
            onClick={() => generateInventoryReportPdf(products, settings)}
            className="inline-flex items-center justify-center gap-2 py-2.5 text-xs font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
          >
            <Download className="w-4 h-4" />
            Download PDF
          </button>
        </div>

        <div className="card-shell p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <h3 className="font-semibold">Shop-Specific Statement</h3>
            <AnimatedSelect
              value={selectedShopId}
              onChange={(e) => setSelectedShopId(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            >
              {shops.map((s) => (
                <option key={s.uid} value={s.uid}>
                  {s.shopName || s.fullName}
                </option>
              ))}
            </AnimatedSelect>
          </div>
          <button
            type="button"
            onClick={() => {
              const shop = shops.find((s) => s.uid === selectedShopId);
              if (!shop) return;
              const led = buildChronologicalLedger(shopLedgers, shop.uid);
              generateShopLedgerPdf(shop.shopName || shop.fullName, led.rows, led.closingBalance, settings);
            }}
            className="inline-flex items-center justify-center gap-2 py-2.5 text-xs font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
          >
            <Download className="w-4 h-4" />
            Download Shop Ledger PDF
          </button>
        </div>

        <div className="card-shell p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="font-semibold">Latest Delivery Route Manifest</h3>
            <p className="text-xs text-[#858B95] mt-1">
              {deliveryRoutes[0] ? `${deliveryRoutes[0].routeName} (${deliveryRoutes[0].stops.length} stops)` : 'No saved routes yet'}
            </p>
          </div>
          <button
            type="button"
            disabled={!deliveryRoutes[0]}
            onClick={() => deliveryRoutes[0] && generateDeliveryRoutePdf(deliveryRoutes[0], settings)}
            className="inline-flex items-center justify-center gap-2 py-2.5 text-xs font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            Download Route PDF
          </button>
        </div>
      </div>
    </div>
  );
}

export function WebsiteCustomizationView() {
  const { settings, updateSiteSettings } = useApp();
  const [form, setForm] = useState(settings);
  const [saving, setSaving] = useState(false);
  const [savingAccent, setSavingAccent] = useState(false);
  const [savingLogo, setSavingLogo] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [logoUrlDraft, setLogoUrlDraft] = useState(
    settings.logoUrl &&
      !settings.logoUrl.startsWith('data:') &&
      settings.logoUrl !== DEFAULT_BRAND_LOGO_URL
      ? settings.logoUrl
      : ''
  );
  const [hexDraft, setHexDraft] = useState(settings.accentColor || '#2563EB');

  useEffect(() => {
    setForm(settings);
    setHexDraft(settings.accentColor || '#2563EB');
    setLogoUrlDraft(
      settings.logoUrl &&
        !settings.logoUrl.startsWith('data:') &&
        settings.logoUrl !== DEFAULT_BRAND_LOGO_URL
        ? settings.logoUrl
        : ''
    );
  }, [settings]);

  // Live preview the selected accent color across the UI while editing, reverting to saved color on unmount
  useEffect(() => {
    applyAccentTokensToDocument(form.accentColor, false);
    return () => {
      applyAccentTokensToDocument(settings.accentColor, false);
    };
  }, [form.accentColor, settings.accentColor]);

  const currentSlides = filterCustomHeroSlides(form.heroSlides);

  const handleSelectAccent = (hex: string) => {
    const normalized = normalizeHexColor(hex);
    setForm((prev) => ({ ...prev, accentColor: normalized }));
    setHexDraft(normalized);
  };

  const handleApplyAccentNow = async () => {
    setSavingAccent(true);
    try {
      const normalized = normalizeHexColor(hexDraft, form.accentColor);
      setForm((prev) => ({ ...prev, accentColor: normalized }));
      setHexDraft(normalized);
      await updateSiteSettings({ accentColor: normalized });
    } finally {
      setSavingAccent(false);
    }
  };

  const handleLogoFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError(null);
    setSavingLogo(true);
    try {
      const compressed = await compressLogoFile(file);
      const check = validateBrandLogoUrl(compressed);
      if (!check.valid) {
        setLogoError(check.error || 'Invalid logo image.');
        return;
      }
      setForm((prev) => ({ ...prev, logoUrl: check.normalized }));
      setLogoUrlDraft('');
      await updateSiteSettings({ logoUrl: check.normalized });
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Unable to upload logo.');
    } finally {
      setSavingLogo(false);
    }
  };

  const handleApplyLogoUrl = async () => {
    setLogoError(null);
    const check = validateBrandLogoUrl(logoUrlDraft);
    if (!check.valid) {
      setLogoError(check.error || 'Please enter a valid logo URL.');
      return;
    }
    setSavingLogo(true);
    try {
      setForm((prev) => ({ ...prev, logoUrl: check.normalized }));
      await updateSiteSettings({ logoUrl: check.normalized });
    } finally {
      setSavingLogo(false);
    }
  };

  const handleResetDefaultLogo = async () => {
    setLogoError(null);
    setSavingLogo(true);
    try {
      setForm((prev) => ({ ...prev, logoUrl: DEFAULT_BRAND_LOGO_URL }));
      setLogoUrlDraft('');
      await updateSiteSettings({ logoUrl: DEFAULT_BRAND_LOGO_URL });
    } finally {
      setSavingLogo(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLogoError(null);
    const logoCheck = validateBrandLogoUrl(form.logoUrl);
    if (!logoCheck.valid) {
      setLogoError(logoCheck.error || 'Invalid logo image.');
      return;
    }
    setSaving(true);
    try {
      const cleanedSlides = sanitizeHeroSlides(currentSlides);
      await updateSiteSettings({
        ...form,
        logoUrl: logoCheck.normalized,
        accentColor: normalizeHexColor(hexDraft, form.accentColor),
        heroSlides: cleanedSlides,
        heroAutoplaySeconds: form.heroAutoplaySeconds ?? 6,
      });
    } finally {
      setSaving(false);
    }
  };

  const accentDirty =
    normalizeHexColor(form.accentColor) !== normalizeHexColor(settings.accentColor);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Website Customization & Branding"
        description="Control storefront messaging, brand identity, announcement banners, live accent color, hero slides, invoice footers, and depot coordinates in real time."
      />
      <form onSubmit={handleSave} className="card-shell p-4 sm:p-6 space-y-5 max-w-4xl">
        {/* Website Logo Upload & URL Manager */}
        <div className="rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/70 dark:bg-[#101114]/60 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold">Website Brand Logo</h3>
              <p className="text-xs text-[#858B95] mt-0.5">
                Upload a PNG, SVG, WebP, or JPG logo or paste an image URL. Appears in the sidebar, sign-in portal, mobile header, and browser tab icon.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] cursor-pointer hover:opacity-95 whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                <span>{savingLogo ? 'Saving...' : 'Upload Logo'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
                  onChange={(e) => void handleLogoFilePick(e)}
                  disabled={savingLogo}
                  className="hidden"
                />
              </label>
              {resolveBrandLogoUrl(form.logoUrl) !== DEFAULT_BRAND_LOGO_URL && (
                <button
                  type="button"
                  disabled={savingLogo}
                  onClick={() => void handleResetDefaultLogo()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#525866] dark:text-[#A1A5AE] hover:text-[#17191C] dark:hover:text-white disabled:opacity-50 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Default</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
            <div className="sm:col-span-5 flex items-center gap-3">
              <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white border border-[#E9EBEF] text-[#17191C] flex-1 min-w-0">
                <BrandLogo src={form.logoUrl} brandName={form.brandName} size="md" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{form.brandName || "Oman's"}</div>
                  <div className="text-[10px] text-[#858B95]">Light Header</div>
                </div>
              </div>
              <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[#191B20] border border-[#30333A] text-white flex-1 min-w-0">
                <BrandLogo src={form.logoUrl} brandName={form.brandName} size="md" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{form.brandName || "Oman's"}</div>
                  <div className="text-[10px] text-[#A1A5AE]">Dark Header</div>
                </div>
              </div>
            </div>

            <div className="sm:col-span-7 flex items-center gap-2">
              <input
                type="text"
                value={logoUrlDraft}
                onChange={(e) => {
                  setLogoUrlDraft(e.target.value);
                  setLogoError(null);
                }}
                placeholder={
                  form.logoUrl?.startsWith('data:')
                    ? 'Custom uploaded logo active — paste URL to replace'
                    : 'Or paste logo URL (https://example.com/logo.png)'
                }
                aria-label="Website logo image URL"
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              />
              <button
                type="button"
                disabled={savingLogo || !logoUrlDraft.trim()}
                onClick={() => void handleApplyLogoUrl()}
                className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] disabled:opacity-45 whitespace-nowrap"
              >
                Save URL
              </button>
            </div>
          </div>

          {logoError && (
            <div
              role="alert"
              className="px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300"
            >
              {logoError}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/70 dark:bg-[#101114]/60 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <label className="text-sm font-semibold flex items-center gap-2">
                <Palette className="w-4 h-4 text-[var(--accent)]" />
                <span>Platform Accent Color</span>
              </label>
              <p className="text-xs text-[#858B95] mt-0.5">
                Pick a preset or custom hex to preview live across buttons, badges, charts, and active highlights.
              </p>
            </div>
            <button
              type="button"
              disabled={savingAccent || !accentDirty}
              onClick={() => void handleApplyAccentNow()}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 disabled:opacity-45 whitespace-nowrap self-start sm:self-auto"
            >
              {savingAccent ? 'Applying...' : accentDirty ? 'Apply Accent Color' : 'Accent Active'}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {ACCENT_THEME_PRESETS.map((preset) => {
              const selected = normalizeHexColor(form.accentColor) === preset.hex;
              return (
                <button
                  key={preset.hex}
                  type="button"
                  onClick={() => handleSelectAccent(preset.hex)}
                  aria-label={`Select ${preset.name} (${preset.hex})`}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-all ${
                    selected
                      ? 'border-[var(--accent)] bg-white dark:bg-[#191B20] shadow-xs'
                      : 'border-[#E9EBEF] dark:border-[#30333A] bg-white/70 dark:bg-[#191B20]/70 hover:border-[#C5CAD4] dark:hover:border-[#4B505B]'
                  }`}
                >
                  <span
                    className="w-5 h-5 rounded-lg shrink-0 border border-black/10"
                    style={{ backgroundColor: preset.hex }}
                  />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium truncate">{preset.name}</span>
                    <span className="block text-[10px] font-mono-num text-[#858B95]">{preset.hex}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-2 text-xs text-[#858B95]">
                <span>Custom color</span>
                <input
                  type="color"
                  value={normalizeHexColor(form.accentColor)}
                  onChange={(e) => handleSelectAccent(e.target.value)}
                  aria-label="Custom accent color picker"
                  className="w-9 h-9 rounded-xl cursor-pointer bg-transparent border-0"
                />
              </label>
              <input
                type="text"
                value={hexDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setHexDraft(val);
                  if (/^#?[0-9a-fA-F]{6}$/.test(val.trim())) {
                    setForm((prev) => ({ ...prev, accentColor: normalizeHexColor(val) }));
                  }
                }}
                onBlur={() => {
                  const normalized = normalizeHexColor(hexDraft, form.accentColor);
                  setHexDraft(normalized);
                  setForm((prev) => ({ ...prev, accentColor: normalized }));
                }}
                aria-label="Custom accent hex code"
                placeholder="#2563EB"
                className="w-28 px-3 py-2 text-xs font-mono-num uppercase rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-3 py-1.5 rounded-xl font-semibold bg-[var(--accent)] text-[var(--accent-foreground)]">
                Primary CTA
              </span>
              <span className="px-3 py-1.5 rounded-xl font-medium bg-[var(--accent-soft)] text-[var(--accent)]">
                Accent Tint
              </span>
              <span className="font-semibold text-[var(--accent)]">Active Link</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Brand Name</label>
            <input
              value={form.brandName}
              onChange={(e) => setForm({ ...form, brandName: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Tagline</label>
            <input
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#858B95] mb-1">Storefront Announcement Banner</label>
            <input
              value={form.announcement}
              onChange={(e) => setForm({ ...form, announcement: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#858B95] mb-1">Homepage Hero Title</label>
            <input
              value={form.homepageTitle}
              onChange={(e) => setForm({ ...form, homepageTitle: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#858B95] mb-1">Homepage Description</label>
            <textarea
              rows={2}
              value={form.homepageDescription}
              onChange={(e) => setForm({ ...form, homepageDescription: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Contact Phone</label>
            <input
              value={form.contactPhone}
              onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Contact Email</label>
            <input
              value={form.contactEmail}
              onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
          <div className="sm:col-span-2 rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] p-4 space-y-3 bg-[#F7F8FA]/50 dark:bg-[#101114]/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <MapPin className="w-4 h-4 text-[var(--accent)]" />
                <span>Central Depot / Warehouse Location</span>
              </div>
              <span className="text-xs text-[#858B95]">Search or drag the map to pinpoint dispatch HQ</span>
            </div>
            <DeliveryLocationPicker
              lat={form.depotLat}
              lng={form.depotLng}
              address={form.businessAddress}
              heightClass="h-72"
              accentColor={form.accentColor || '#2563EB'}
              pinLabel={`${form.brandName || 'Wholesale'} HQ`}
              onChange={(loc) =>
                setForm((prev) => ({
                  ...prev,
                  depotLat: loc.lat,
                  depotLng: loc.lng,
                  businessAddress: loc.address,
                }))
              }
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#858B95] mb-1">Depot / Warehouse Address</label>
                <input
                  value={form.businessAddress}
                  onChange={(e) => setForm({ ...form, businessAddress: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Depot Latitude</label>
                <input
                  type="number"
                  step="0.000001"
                  value={form.depotLat}
                  onChange={(e) => setForm({ ...form, depotLat: Number(e.target.value) })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Depot Longitude</label>
                <input
                  type="number"
                  step="0.000001"
                  value={form.depotLng}
                  onChange={(e) => setForm({ ...form, depotLng: Number(e.target.value) })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
                />
              </div>
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#858B95] mb-1">Invoice Footer Legal Text</label>
            <input
              value={form.invoiceFooter}
              onChange={(e) => setForm({ ...form, invoiceFooter: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
        </div>

        <HeroSlideManager
          slides={currentSlides}
          autoplaySeconds={form.heroAutoplaySeconds ?? 6}
          onChangeSlides={(heroSlides) => setForm({ ...form, heroSlides })}
          onChangeAutoplaySeconds={(heroAutoplaySeconds) => setForm({ ...form, heroAutoplaySeconds })}
        />

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 text-sm font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
          >
            {saving ? 'Applying Changes...' : 'Save Customization'}
          </button>
        </div>
      </form>

      <DangerZoneResetPanel />
    </div>
  );
}

export function AdminProfileView({
  onNavigate,
  initialTab,
  initialTabKey,
}: {
  onNavigate?: (tab: string) => void;
  initialTab?: ProfileTab;
  initialTabKey?: number;
}) {
  return (
    <UserProfileHub
      onNavigate={onNavigate}
      initialTab={initialTab}
      initialTabKey={initialTabKey}
    />
  );
}

export function SystemSettingsView({ onNavigate }: { onNavigate?: (tab: string) => void } = {}) {
  return <OrganizedSystemSettings onNavigate={onNavigate} />;
}

export function ActivityLogsView() {
  const { auditLogs, users } = useApp();
  const [queryText, setQueryText] = useState('');

  const usersByUid = useMemo(() => {
    const map: Record<string, (typeof users)[number]> = {};
    users.forEach((u) => {
      map[u.uid] = u;
    });
    return map;
  }, [users]);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        l.actorName.toLowerCase().includes(q)
    );
  }, [auditLogs, queryText]);

  return (
    <div className="space-y-6">
      <SectionHeader title="Audit & Activity Logs" description="Immutable operational trail of order approvals, cash receipts, role updates, and stock adjustments." />
      <div className="card-shell p-5 space-y-4">
        <input
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          placeholder="Filter audit entries by action, actor, or detail..."
          className="w-full max-w-md px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
        />
        <div className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
          {filtered.map((log) => {
            const actor = usersByUid[log.actorUid];
            return (
            <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-3">
                {actor ? (
                  <UserAvatar
                    src={resolveEffectiveAvatarUrl(actor)}
                    name={actor.fullName}
                    fallbackName={actor.shopName}
                    size="sm"
                    tone={actor.role === 'super_admin' ? 'accent' : 'neutral'}
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-[#F7F8FA] dark:bg-[#22252B] flex items-center justify-center text-[#858B95] shrink-0">
                    <Activity className="w-4 h-4" />
                  </div>
                )}
                <div>
                  <div className="text-sm font-medium">{log.action}</div>
                  <div className="text-xs text-[#858B95]">{log.details}</div>
                </div>
              </div>
              <div className="text-xs text-[#858B95] sm:text-right shrink-0">
                <div>{log.actorName}</div>
                <div className="font-mono-num">{new Date(log.createdAt).toLocaleString('en-IN')}</div>
              </div>
            </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function BackupExportView() {
  const {
    autoBackupState,
    setAutoBackupEnabled,
    downloadFullBackupJson,
    restoreFullBackupJson,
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
    notifyToast,
  } = useApp();

  const [downloading, setDownloading] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [parsedResult, setParsedResult] = useState<BackupParseResult | null>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [progress, setProgress] = useState<{ completed: number; total: number; stage: string } | null>(null);
  const [lastRestoreResult, setLastRestoreResult] = useState<{
    ok: boolean;
    restoredCount: number;
    deletedCount: number;
    error?: string;
  } | null>(null);

  const liveCounts = useMemo(
    () => [
      { label: 'Products', value: products.length },
      { label: 'Categories', value: categories.length },
      { label: 'Orders', value: orders.length },
      { label: 'Payments', value: payments.length },
      { label: 'Ledger Entries', value: shopLedgers.length },
      { label: 'Shops & Users', value: users.length },
      { label: 'Stock Logs', value: stockMovements.length },
      { label: 'Offline Sales', value: offlineSales.length },
      { label: 'Expenses', value: expenses.length },
      { label: 'Routes', value: deliveryRoutes.length },
      { label: 'Conversations', value: conversations.length },
      { label: 'Notifications', value: notifications.length },
      { label: 'Audit Logs', value: auditLogs.length },
    ],
    [
      products.length,
      categories.length,
      orders.length,
      payments.length,
      shopLedgers.length,
      users.length,
      stockMovements.length,
      offlineSales.length,
      expenses.length,
      deliveryRoutes.length,
      conversations.length,
      notifications.length,
      auditLogs.length,
    ]
  );

  const totalLiveRecords = useMemo(
    () => 1 + liveCounts.reduce((sum, item) => sum + item.value, 0),
    [liveCounts]
  );

  const todayKey = getLocalDateKey();
  const backedUpToday = autoBackupState.lastAutoBackupDate === todayKey;

  const handleDownloadJson = async (kind: 'manual' | 'auto' = 'manual') => {
    setDownloading(true);
    try {
      await downloadFullBackupJson(kind);
    } finally {
      setDownloading(false);
    }
  };

  const handleFileInspect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFileName(file.name);
    setLastRestoreResult(null);
    const reader = new FileReader();
    reader.onload = () => {
      const result = parseAndValidateBackupJson(String(reader.result || ''));
      setParsedResult(result);
      if (result.valid) {
        notifyToast(
          'success',
          `Backup validated (${result.totalRecords} restorable records found).`
        );
      } else {
        notifyToast('error', result.error);
      }
    };
    reader.onerror = () => {
      setParsedResult({ valid: false, error: 'Could not read the selected file.' });
      notifyToast('error', 'Could not read the selected file.');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmRestore = async () => {
    if (!parsedResult || !parsedResult.valid) return;
    setConfirmOpen(false);
    setRestoring(true);
    setLastRestoreResult(null);
    setProgress({ completed: 0, total: Math.max(1, parsedResult.totalRecords), stage: 'Preparing restore...' });
    try {
      const res = await restoreFullBackupJson(parsedResult.backup, {
        mode: restoreMode,
        onProgress: (p) => setProgress(p),
      });
      setLastRestoreResult(res);
    } finally {
      setRestoring(false);
    }
  };

  const progressPct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.completed / progress.total) * 100))
      : 0;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Backup & Disaster Recovery"
        description="Automatically downloads a daily JSON snapshot in this browser and lets you restore all platform data anytime after data loss or corruption."
        actions={
          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownloadJson('manual')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>{downloading ? 'Preparing Backup...' : 'Download Full JSON Backup'}</span>
          </button>
        }
      />

      {/* Automatic Daily Browser Backup Card */}
      <div className="card-shell p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-semibold">
                  Automatic Daily JSON Backup
                </h3>
                <span
                  className={`text-xs font-semibold ${
                    autoBackupState.enabled
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-[#858B95]'
                  }`}
                >
                  · {autoBackupState.enabled ? (backedUpToday ? 'Saved Today' : 'Active Daily') : 'Paused'}
                </span>
              </div>
              <p className="text-xs text-[#858B95] dark:text-[#A1A5AE] mt-1 max-w-2xl">
                Once every calendar day when you open the Executive Admin dashboard in this browser, a complete JSON backup file automatically downloads to your browser Downloads folder.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              role="switch"
              aria-checked={autoBackupState.enabled}
              aria-label="Toggle automatic daily JSON backup"
              onClick={() => setAutoBackupEnabled(!autoBackupState.enabled)}
              className={`inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                autoBackupState.enabled
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#858B95]'
              }`}
            >
              <span>{autoBackupState.enabled ? 'Auto-Backup ON' : 'Auto-Backup OFF'}</span>
              <span
                className={`w-8 h-4 rounded-full p-0.5 flex items-center transition-colors ${
                  autoBackupState.enabled
                    ? 'bg-[var(--accent)] justify-end'
                    : 'bg-[#D3D7DF] dark:bg-[#3A3E48] justify-start'
                }`}
              >
                <span className="w-3 h-3 rounded-full bg-white block" />
              </span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#E9EBEF] dark:border-[#30333A] text-xs">
          <div>
            <span className="text-[#858B95]">Last Daily Auto-Download</span>
            <p className="font-medium mt-0.5 font-mono-num">
              {autoBackupState.lastAutoBackupAt
                ? new Date(autoBackupState.lastAutoBackupAt).toLocaleString('en-IN')
                : 'Scheduled on next session'}
            </p>
          </div>
          <div>
            <span className="text-[#858B95]">Last Manual Download</span>
            <p className="font-medium mt-0.5 font-mono-num">
              {autoBackupState.lastManualBackupAt
                ? new Date(autoBackupState.lastManualBackupAt).toLocaleString('en-IN')
                : 'Not downloaded manually yet'}
            </p>
          </div>
          <div>
            <span className="text-[#858B95]">Latest Backup File</span>
            <p className="font-medium mt-0.5 font-mono-num truncate">
              {autoBackupState.lastFilename || `omans-daily-backup-${todayKey}.json`}
            </p>
          </div>
        </div>
      </div>

      {/* Main Backup & Restore Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Left: Full Snapshot Download */}
        <div className="card-shell p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-semibold">Full Platform Backup (JSON)</h3>
                <p className="text-xs text-[#858B95]">
                  Exports all {totalLiveRecords.toLocaleString('en-IN')} live records including website logo, settings, catalog, orders, payments, ledgers, messages, and routes.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {liveCounts.map((item) => (
                <div
                  key={item.label}
                  className="px-3 py-2 rounded-xl bg-[#F7F8FA] dark:bg-[#14161B] border border-[#E9EBEF] dark:border-[#2B2E36]"
                >
                  <div className="text-[11px] text-[#858B95] truncate">{item.label}</div>
                  <div className="text-sm font-semibold font-mono-num mt-0.5">
                    {item.value.toLocaleString('en-IN')}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownloadJson('manual')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{downloading ? 'Exporting JSON...' : 'Download Full JSON Backup'}</span>
            </button>
          </div>
        </div>

        {/* Right: Upload & Restore from Backup */}
        <div className="card-shell p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#F7F8FA] dark:bg-[#22252B] text-[#17191C] dark:text-white flex items-center justify-center shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold">Restore Data from Backup JSON</h3>
              <p className="text-xs text-[#858B95]">
                Re-upload any previously downloaded Oman's JSON backup file to recover lost, deleted, or corrupted database records.
              </p>
            </div>
          </div>

          <label className="block rounded-2xl border-2 border-dashed border-[#D8DCE3] dark:border-[#343842] hover:border-[var(--accent)] bg-[#FAFBFD] dark:bg-[#14161B] p-5 text-center cursor-pointer transition-colors">
            <Upload className="w-6 h-6 mx-auto text-[#858B95]" />
            <p className="text-sm font-semibold mt-2">
              {selectedFileName ? selectedFileName : 'Select Backup JSON File'}
            </p>
            <p className="text-xs text-[#858B95] mt-1">
              Click to choose an <span className="font-mono-num">.json</span> backup file exported from this platform
            </p>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleFileInspect}
              className="hidden"
            />
          </label>

          {/* Parse Error */}
          {parsedResult && !parsedResult.valid && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{parsedResult.error}</span>
            </div>
          )}

          {/* Validated Preview + Mode Selection + Restore CTA */}
          {parsedResult && parsedResult.valid && (
            <div className="space-y-4 rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] p-4 bg-[#FAFBFD] dark:bg-[#14161B]">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-semibold">
                      Valid Backup Snapshot ({parsedResult.totalRecords.toLocaleString('en-IN')} records)
                    </p>
                    <p className="text-[11px] text-[#858B95] mt-0.5 font-mono-num">
                      Exported {new Date(parsedResult.backup.exportedAt).toLocaleString('en-IN')} · v{parsedResult.backup.backupVersion}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setParsedResult(null);
                    setSelectedFileName(null);
                    setProgress(null);
                  }}
                  className="text-xs text-[#858B95] hover:text-[#17191C] dark:hover:text-white"
                >
                  Clear
                </button>
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#5C6370] dark:text-[#A1A5AE]">
                <span>{parsedResult.counts.products} products</span>
                <span>· {parsedResult.counts.categories} categories</span>
                <span>· {parsedResult.counts.orders} orders</span>
                <span>· {parsedResult.counts.payments} payments</span>
                <span>· {parsedResult.counts.users} shops</span>
                <span>· {parsedResult.counts.shopLedgers} ledgers</span>
                <span>· {parsedResult.counts.offlineSales} offline sales</span>
                <span>· {parsedResult.counts.expenses} expenses</span>
                {parsedResult.counts.messages > 0 && (
                  <span>· {parsedResult.counts.messages} messages</span>
                )}
              </div>

              {parsedResult.warnings.length > 0 && (
                <div className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/40 rounded-lg px-3 py-2 space-y-0.5">
                  {parsedResult.warnings.map((w) => (
                    <div key={w}>{w}</div>
                  ))}
                </div>
              )}

              {/* Restore Mode Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setRestoreMode('merge')}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    restoreMode === 'merge'
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]'
                  }`}
                >
                  <div className="text-xs font-semibold">Restore & Merge (Safe)</div>
                  <div className="text-[11px] text-[#858B95] mt-0.5">
                    Recovers missing or damaged records while keeping newer records intact.
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setRestoreMode('replace')}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    restoreMode === 'replace'
                      ? 'border-red-500 bg-red-50/70 dark:bg-red-950/25'
                      : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]'
                  }`}
                >
                  <div className="text-xs font-semibold text-red-600 dark:text-red-400">
                    Full Disaster Replace
                  </div>
                  <div className="text-[11px] text-[#858B95] mt-0.5">
                    Restores snapshot and removes stray/corrupted records not in this backup.
                  </div>
                </button>
              </div>

              {restoring && progress && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">{progress.stage}...</span>
                    <span className="font-mono-num text-[#858B95]">{progressPct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#E9EBEF] dark:bg-[#2C2F37] overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent)] transition-all duration-200"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={restoring}
                onClick={() => setConfirmOpen(true)}
                className={`w-full py-2.5 px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-opacity ${
                  restoreMode === 'replace'
                    ? 'bg-red-600 text-white hover:bg-red-700'
                    : 'bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95'
                }`}
              >
                <RotateCcw className="w-4 h-4" />
                <span>
                  {restoring
                    ? 'Restoring Database...'
                    : restoreMode === 'replace'
                    ? 'Replace & Restore Backup Now'
                    : 'Restore Backup to Database'}
                </span>
              </button>
            </div>
          )}

          {/* Post-Restore Result Banner */}
          {lastRestoreResult && (
            <div
              role="status"
              className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                lastRestoreResult.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50 text-emerald-800 dark:text-emerald-300'
                  : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300'
              }`}
            >
              {lastRestoreResult.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div>
                {lastRestoreResult.ok ? (
                  <span>
                    Database restore complete: <strong>{lastRestoreResult.restoredCount}</strong> records written
                    {lastRestoreResult.deletedCount > 0
                      ? ` and ${lastRestoreResult.deletedCount} stray records removed`
                      : ''}
                    . All live views have updated automatically.
                  </span>
                ) : (
                  <span>Restore error: {lastRestoreResult.error}</span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Quick CSV Exports */}
      <div className="card-shell p-6 space-y-3">
        <h3 className="font-semibold text-sm">Quick Spreadsheet Exports (CSV)</h3>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() =>
              exportRowsToCsv(
                'orders-export.csv',
                ['Order', 'Date', 'Shop', 'Status', 'Total', 'Cash Received', 'Outstanding'],
                orders.map((o) => [o.orderNumber, o.createdAt, o.shopName, o.status, o.grandTotal, o.cashReceived, o.outstandingBalance])
              )
            }
            className="px-4 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
          >
            Export Orders CSV ({orders.length})
          </button>
          <button
            type="button"
            onClick={() =>
              exportRowsToCsv(
                'products-export.csv',
                ['SKU', 'Name', 'Category', 'Available', 'Reserved', 'Purchase Cost', 'Wholesale Price'],
                products.map((p) => [p.sku, p.name, p.categoryName, p.availableStock, p.reservedStock, p.purchaseCost, p.wholesalePrice])
              )
            }
            className="px-4 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
          >
            Export Products CSV ({products.length})
          </button>
          <button
            type="button"
            onClick={() =>
              exportRowsToCsv(
                'payments-export.csv',
                ['Receipt', 'Date', 'Shop', 'Order', 'Amount', 'Method'],
                payments.map((p) => [p.receiptNumber, p.createdAt, p.shopName, p.orderNumber || '', p.amount, p.method])
              )
            }
            className="px-4 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
          >
            Export Payments CSV ({payments.length})
          </button>
        </div>
      </div>

      {/* Restore Confirmation Modal */}
      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={
          restoreMode === 'replace'
            ? 'Confirm Full Disaster Replace'
            : 'Confirm Backup Restore'
        }
        subtitle={selectedFileName || undefined}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-[#5C6370] dark:text-[#A1A5AE] leading-relaxed">
            {restoreMode === 'replace' ? (
              <>
                This will restore{' '}
                <strong className="text-[#17191C] dark:text-white">
                  {parsedResult && parsedResult.valid ? parsedResult.totalRecords : 0} records
                </strong>{' '}
                from this backup and remove stray operational records not in the file. Your Super Admin account remains protected.
              </>
            ) : (
              <>
                This will write{' '}
                <strong className="text-[#17191C] dark:text-white">
                  {parsedResult && parsedResult.valid ? parsedResult.totalRecords : 0} records
                </strong>{' '}
                from the uploaded JSON backup back into Cloud Firestore, restoring lost or corrupted items without deleting newer records.
              </>
            )}
          </p>
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="px-4 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmRestore()}
              className={`px-4 py-2 rounded-xl text-xs font-semibold text-white ${
                restoreMode === 'replace'
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95'
              }`}
            >
              {restoreMode === 'replace' ? 'Yes, Replace & Restore' : 'Yes, Restore Backup'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
