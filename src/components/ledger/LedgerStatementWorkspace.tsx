import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import type { PaymentMethod, ShopLedgerEntry } from '../../types';
import { exportRowsToCsv, formatCurrency, roundMoney } from '../../utils/accounting';
import { handleLandscapeRailWheel } from '../../utils/scrollRail';
import {
  buildAllShopsLedgerSummary,
  buildPeriodLedgerStatement,
  classifyBalanceStatus,
  getLedgerEntryMeta,
  type LedgerCategoryFilter,
  type LedgerPeriodPreset,
} from '../../utils/ledgerEngine';
import { generateShopLedgerPdf } from '../../utils/pdf';
import {
  DEFAULT_FINANCE_CALENDAR,
  toLedgerPeriodArgs,
  type FinanceCalendarValue,
} from '../../utils/financeCalendar';
import { FinanceCalendarFilter } from '../admin/FinanceCalendarFilter';
import { ConfirmDeleteModal } from '../ui/ConfirmDeleteModal';
import { EmptyState, Modal, SectionHeader, StatCard, UserAvatar } from '../ui/Primitives';
import { ExpandableMobileCard } from '../ui/ExpandableMobileCard';
import { resolveEffectiveAvatarUrl } from '../../utils/profileUtils';
import { AnimatedSelect } from '../ui/AnimatedSelect';

const PERIOD_OPTIONS: { value: LedgerPeriodPreset; label: string }[] = [
  { value: 'all', label: 'All Time' },
  { value: 'thisMonth', label: 'This Month' },
  { value: 'last30', label: 'Last 30 Days' },
  { value: 'last7', label: 'Last 7 Days' },
  { value: 'prevMonth', label: 'Previous Month' },
  { value: 'custom', label: 'Custom Dates' },
];

const CATEGORY_OPTIONS: { value: LedgerCategoryFilter; label: string }[] = [
  { value: 'all', label: 'All Activity' },
  { value: 'orders', label: 'Orders Billed' },
  { value: 'payments', label: 'Cash Payments' },
  { value: 'adjustments', label: 'Credits & Adjustments' },
];

function formatLedgerBalanceLabel(balance: number, symbol: string, isShopView = false): string {
  const clean = roundMoney(balance);
  if (Math.abs(clean) < 0.01) return `${symbol}0 (Settled)`;
  if (clean < 0) {
    return `${formatCurrency(Math.abs(clean), symbol)} ${isShopView ? 'Credit' : 'Adv. Credit'}`;
  }
  return `${formatCurrency(clean, symbol)} Due`;
}

export function AdminLedgerWorkspace({
  initialShopId,
  embedded = false,
  externalCalendarFilter,
  onExternalCalendarChange,
}: {
  initialShopId?: string | null;
  embedded?: boolean;
  externalCalendarFilter?: FinanceCalendarValue;
  onExternalCalendarChange?: (val: FinanceCalendarValue) => void;
}) {
  const {
    users,
    orders,
    payments,
    shopLedgers,
    settings,
    recordCashPayment,
    updateOrderCashReceived,
    addManualLedgerAdjustment,
    updateLedgerEntry,
    deleteLedgerEntry,
  } = useApp();

  const sym = settings.currencySymbol;
  const shops = useMemo(() => users.filter((u) => u.role !== 'super_admin'), [users]);

  const directory = useMemo(
    () => buildAllShopsLedgerSummary(shops, shopLedgers, orders, payments),
    [shops, shopLedgers, orders, payments]
  );

  const [selectedShopId, setSelectedShopId] = useState<string>(initialShopId || '');
  const [shopSearch, setShopSearch] = useState('');
  const [shopBalanceFilter, setShopBalanceFilter] = useState<'all' | 'due' | 'settled'>('all');

  // Statement filters (syncs with unified calendar when embedded)
  const [internalCalendarFilter, setInternalCalendarFilter] = useState<FinanceCalendarValue>(
    DEFAULT_FINANCE_CALENDAR
  );
  const calendarFilter = externalCalendarFilter ?? internalCalendarFilter;
  const setCalendarFilter = onExternalCalendarChange ?? setInternalCalendarFilter;
  const { periodPreset, customStart, customEnd } = useMemo(
    () => toLedgerPeriodArgs(calendarFilter),
    [calendarFilter]
  );
  const [categoryFilter, setCategoryFilter] = useState<LedgerCategoryFilter>('all');
  const [entrySearch, setEntrySearch] = useState('');

  // Quick Cash Payment Modal
  const [cashModalOpen, setCashModalOpen] = useState(false);
  const [cashOrderId, setCashOrderId] = useState<string>('');
  const [cashAmount, setCashAmount] = useState('');
  const [cashMethod, setCashMethod] = useState<PaymentMethod>('Cash Collection');
  const [cashNotes, setCashNotes] = useState('');
  const [submittingCash, setSubmittingCash] = useState(false);

  // Manual Adjustment Modal
  const [adjOpen, setAdjOpen] = useState(false);
  const [entryType, setEntryType] = useState<ShopLedgerEntry['entryType']>('credit_note');
  const [direction, setDirection] = useState<'credit' | 'debit'>('credit');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [submittingAdj, setSubmittingAdj] = useState(false);

  // Edit & Delete Entry Modals
  const [editingEntry, setEditingEntry] = useState<ShopLedgerEntry | null>(null);
  const [editLedgerType, setEditLedgerType] = useState<ShopLedgerEntry['entryType']>('manual_correction');
  const [editLedgerDesc, setEditLedgerDesc] = useState('');
  const [editLedgerDirection, setEditLedgerDirection] = useState<'debit' | 'credit'>('debit');
  const [editLedgerAmount, setEditLedgerAmount] = useState('0');
  const [deleteEntryTarget, setDeleteEntryTarget] = useState<ShopLedgerEntry | null>(null);

  useEffect(() => {
    if (initialShopId) {
      setSelectedShopId(initialShopId);
    }
  }, [initialShopId]);

  const activeShopId = useMemo(() => {
    if (selectedShopId && shops.some((s) => s.uid === selectedShopId)) return selectedShopId;
    return directory.items[0]?.shop.uid || '';
  }, [selectedShopId, shops, directory.items]);

  const activeShopItem = useMemo(
    () => directory.items.find((i) => i.shop.uid === activeShopId) ?? null,
    [directory.items, activeShopId]
  );

  const filteredDirectory = useMemo(() => {
    const q = shopSearch.trim().toLowerCase();
    return directory.items.filter((item) => {
      if (shopBalanceFilter === 'due' && item.balanceStatus.status !== 'Due') return false;
      if (shopBalanceFilter === 'settled' && item.balanceStatus.status === 'Due') return false;
      if (!q) return true;
      const name = (item.shop.shopName || item.shop.fullName).toLowerCase();
      return name.includes(q) || item.shop.email.toLowerCase().includes(q);
    });
  }, [directory.items, shopSearch, shopBalanceFilter]);

  const activeShopEntryDates = useMemo(
    () => shopLedgers.filter((e) => e.shopId === activeShopId).map((e) => e.createdAt),
    [shopLedgers, activeShopId]
  );

  const statement = useMemo(
    () =>
      buildPeriodLedgerStatement(shopLedgers, {
        shopId: activeShopId,
        periodPreset,
        customStart,
        customEnd,
        categoryFilter,
        searchQuery: entrySearch,
      }),
    [shopLedgers, activeShopId, periodPreset, customStart, customEnd, categoryFilter, entrySearch]
  );

  const shopUnpaidOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.shopId === activeShopId &&
          ['Approved', 'Delivered', 'Completed'].includes(o.status) &&
          o.outstandingBalance > 0.01
      ),
    [orders, activeShopId]
  );

  const openQuickCashModal = () => {
    if (!activeShopItem) return;
    const defaultOrder = shopUnpaidOrders[0];
    setCashOrderId(defaultOrder?.id || '');
    setCashAmount(
      defaultOrder
        ? String(defaultOrder.outstandingBalance)
        : activeShopItem.balanceDue > 0
        ? String(activeShopItem.balanceDue)
        : ''
    );
    setCashMethod('Cash Collection');
    setCashNotes('');
    setCashModalOpen(true);
  };

  const handleRecordCash = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShopItem) return;
    if (cashAmount.trim() === '') return;
    const val = roundMoney(Number(cashAmount));
    if (!Number.isFinite(val)) return;
    if (!cashOrderId && val <= 0) return;
    if (cashOrderId && val < 0) return;
    setSubmittingCash(true);
    try {
      const ok = cashOrderId
        ? await updateOrderCashReceived({
            shopId: activeShopItem.shop.uid,
            orderId: cashOrderId,
            totalCashReceived: val,
            method: cashMethod,
            notes: cashNotes.trim() || 'Cash received updated from Shop Ledger',
          })
        : await recordCashPayment({
            shopId: activeShopItem.shop.uid,
            amount: val,
            method: cashMethod,
            notes: cashNotes.trim() || 'Cash payment recorded from Shop Ledger',
          });
      if (ok) {
        setCashModalOpen(false);
        setCashAmount('');
        setCashNotes('');
      }
    } finally {
      setSubmittingCash(false);
    }
  };

  const openSyncReconciliationModal = () => {
    if (!activeShopItem) return;
    const variance = activeShopItem.reconciliation.variance;
    if (Math.abs(variance) < 0.02) return;
    setEntryType('manual_correction');
    // Positive variance means ledger balance is higher than expected -> post a Credit to reduce it
    setDirection(variance > 0 ? 'credit' : 'debit');
    setAmount(String(roundMoney(Math.abs(variance))));
    setDescription('Auto-reconciliation adjustment to align ledger with orders & payments');
    setAdjOpen(true);
  };

  const handleAddAdj = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShopId) return;
    const val = roundMoney(Math.max(0.01, Number(amount) || 0));
    setSubmittingAdj(true);
    try {
      await addManualLedgerAdjustment({
        shopId: activeShopId,
        entryType,
        description: description.trim(),
        debit: direction === 'debit' ? val : 0,
        credit: direction === 'credit' ? val : 0,
      });
      setAdjOpen(false);
      setDescription('');
      setAmount('');
    } finally {
      setSubmittingAdj(false);
    }
  };

  const handleExportCsv = () => {
    if (!activeShopItem) return;
    const shopLabel = activeShopItem.shop.shopName || activeShopItem.shop.fullName;
    const rows: (string | number)[][] = [];
    if (statement.hasOpeningBroughtForward) {
      rows.push([
        '',
        'Opening B/F',
        '',
        `Opening Balance Brought Forward (${statement.periodLabel})`,
        0,
        0,
        statement.openingBroughtForward,
      ]);
    }
    statement.visibleRows.forEach((r) => {
      rows.push([
        r.createdAt.slice(0, 10),
        getLedgerEntryMeta(r.entryType).label,
        r.referenceId || '',
        r.description,
        r.debit,
        r.credit,
        r.closingBalance,
      ]);
    });
    exportRowsToCsv(
      `ledger-${shopLabel.replace(/\s+/g, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Type', 'Reference', 'Description', 'Billed (+)', 'Paid / Credit (-)', 'Balance'],
      rows
    );
  };

  const previewAdjBalance = useMemo(() => {
    if (!activeShopItem) return 0;
    const val = Math.max(0, Number(amount) || 0);
    return roundMoney(
      direction === 'debit'
        ? activeShopItem.balanceDue + val
        : activeShopItem.balanceDue - val
    );
  }, [activeShopItem, amount, direction]);

  return (
    <div className="space-y-5">
      {!embedded && (
        <>
          <SectionHeader
            title="Shop Account Ledgers"
            description="Simple, accurate shop statements. Approved orders add to balance (+), while cash payments and credits reduce balance (-)."
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openQuickCashModal}
                  disabled={!activeShopItem}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Banknote className="w-3.5 h-3.5" />
                  <span>Record Cash Payment</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEntryType('credit_note');
                    setDirection('credit');
                    setAmount('');
                    setDescription('');
                    setAdjOpen(true);
                  }}
                  disabled={!activeShopItem}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Adjustment</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={!activeShopItem}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    activeShopItem &&
                    generateShopLedgerPdf(
                      activeShopItem.shop.shopName || activeShopItem.shop.fullName,
                      statement.visibleRows,
                      statement.periodClosingBalance,
                      settings,
                      {
                        shop: activeShopItem.shop,
                        periodLabel: statement.periodLabel,
                        openingBroughtForward: statement.openingBroughtForward,
                        hasOpeningBroughtForward: statement.hasOpeningBroughtForward,
                        totalBilled: statement.periodBilled,
                        totalPaid: statement.periodPaid,
                        allTimeBilled: statement.allTimeBilled,
                        allTimePaid: statement.allTimePaid,
                        collectionRatePct: statement.collectionRatePct,
                        isReconciled: activeShopItem.reconciliation.isReconciled,
                        reconciliationVariance: activeShopItem.reconciliation.variance,
                        openOrders: shopUnpaidOrders,
                        perspective: 'admin',
                      }
                    )
                  }
                  disabled={!activeShopItem}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Statement PDF</span>
                </button>
              </div>
            }
          />

          {/* All-Shops Top Receivables Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="Total Due (All Shops)"
              value={formatCurrency(directory.totalReceivables, sym)}
              subtext={`${directory.shopsWithDuesCount} shop${directory.shopsWithDuesCount === 1 ? '' : 's'} with balance due`}
              tone={directory.totalReceivables > 0 ? 'warning' : 'positive'}
            />
            <StatCard
              label="Total Billed (+)"
              value={formatCurrency(directory.totalBilledAllShops, sym)}
              subtext="Approved orders & charges"
            />
            <StatCard
              label="Total Collected (-)"
              value={formatCurrency(directory.totalCollectedAllShops, sym)}
              subtext={`${directory.overallCollectionRatePct}% overall collection rate`}
              tone="positive"
            />
            <StatCard
              label="Account Health"
              value={`${directory.settledShopsCount} / ${directory.items.length} Settled`}
              subtext={
                directory.varianceCount > 0
                  ? `${directory.varianceCount} account needs sync`
                  : 'All accounts reconciled'
              }
              tone={directory.varianceCount > 0 ? 'warning' : 'positive'}
            />
          </div>
        </>
      )}

      {/* Main Split Workspace: Shop Directory (Left) + Selected Shop Statement (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Shop Accounts Directory */}
        <aside className="xl:col-span-4 card-shell p-4 space-y-3 self-start">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Shop Accounts ({directory.items.length})</h2>
            <div className="inline-flex p-0.5 rounded-lg bg-[#F7F8FA] dark:bg-[#101114] border border-[#E9EBEF] dark:border-[#30333A] text-[11px]">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'due', label: 'Due' },
                  { id: 'settled', label: 'Settled' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setShopBalanceFilter(tab.id)}
                  className={`px-2 py-1 rounded-md font-medium ${
                    shopBalanceFilter === tab.id
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                      : 'text-[#858B95]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#858B95] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={shopSearch}
              onChange={(e) => setShopSearch(e.target.value)}
              placeholder="Search shop name or email..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>

          <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-0.5">
            {filteredDirectory.length === 0 ? (
              <p className="text-xs text-[#858B95] text-center py-8">No matching shop accounts.</p>
            ) : (
              filteredDirectory.map((item) => {
                const isActive = item.shop.uid === activeShopId;
                const shopName = item.shop.shopName || item.shop.fullName;
                return (
                  <button
                    key={item.shop.uid}
                    type="button"
                    onClick={() => setSelectedShopId(item.shop.uid)}
                    className={`w-full text-left p-3 rounded-xl border transition-colors ${
                      isActive
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar
                          src={resolveEffectiveAvatarUrl(item.shop)}
                          name={shopName}
                          fallbackName={item.shop.fullName}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{shopName}</div>
                          <div className="text-[11px] text-[#858B95] truncate">
                            {item.entryCount} entr{item.entryCount === 1 ? 'y' : 'ies'} · {item.collectionRatePct}% paid
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={`text-xs font-mono-num font-semibold ${
                            item.balanceStatus.status === 'Due'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {item.balanceStatus.status === 'Settled'
                            ? 'Settled'
                            : formatCurrency(Math.abs(item.balanceDue), sym)}
                        </div>
                        <div className="text-[10px] text-[#858B95]">
                          {item.balanceStatus.status === 'Due'
                            ? 'Balance Due'
                            : item.balanceStatus.status === 'Advance Credit'
                            ? 'Adv. Credit'
                            : `${sym}0 due`}
                        </div>
                      </div>
                    </div>

                    {item.creditLimit > 0 && item.balanceDue > 0 && (
                      <div className="mt-2 space-y-1">
                        <div className="h-1.5 rounded-full bg-[#E9EBEF] dark:bg-[#30333A] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              item.isOverCreditLimit ? 'bg-red-500' : 'bg-[var(--accent)]'
                            }`}
                            style={{ width: `${Math.min(100, item.creditUsagePct)}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[10px] text-[#858B95] font-mono-num">
                          <span>Credit Limit: {formatCurrency(item.creditLimit, sym)}</span>
                          <span className={item.isOverCreditLimit ? 'text-red-600 font-semibold' : ''}>
                            {item.creditUsagePct}% used
                          </span>
                        </div>
                      </div>
                    )}

                    {!item.reconciliation.isReconciled && (
                      <div className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                        <AlertTriangle className="w-3 h-3" />
                        <span>Needs reconciliation</span>
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right: Selected Shop Statement */}
        <div className="xl:col-span-8 space-y-4">
          {!activeShopItem ? (
            <div className="card-shell p-8">
              <EmptyState
                title="No shop accounts yet"
                description="Once shops register and place approved orders, their ledgers appear here automatically."
              />
            </div>
          ) : (
            <>
              {/* Account Header + Reconciliation Accuracy Card */}
              <div className="card-shell p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar
                      src={resolveEffectiveAvatarUrl(activeShopItem.shop)}
                      name={activeShopItem.shop.shopName || activeShopItem.shop.fullName}
                      fallbackName={activeShopItem.shop.fullName}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-semibold truncate">
                          {activeShopItem.shop.shopName || activeShopItem.shop.fullName}
                        </h3>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                            activeShopItem.balanceStatus.status === 'Due'
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {formatLedgerBalanceLabel(activeShopItem.balanceDue, sym)}
                        </span>
                      </div>
                      <p className="text-xs text-[#858B95] truncate">
                        {activeShopItem.shop.businessTitle} · {activeShopItem.shop.email}
                        {activeShopItem.shop.phone ? ` · ${activeShopItem.shop.phone}` : ''}
                      </p>
                    </div>
                  </div>

                  {/* Live Accuracy & Reconciliation Badge */}
                  {activeShopItem.reconciliation.isReconciled ? (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Verified &amp; Reconciled</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>
                          Variance: {formatCurrency(Math.abs(activeShopItem.reconciliation.variance), sym)}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={openSyncReconciliationModal}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold hover:opacity-95"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Sync Balance</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Embedded Shop Action Strip (keeps all ledger actions one click away without duplicate page headers) */}
                {embedded && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E9EBEF] dark:border-[#30333A]">
                    <button
                      type="button"
                      onClick={openQuickCashModal}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-emerald-600 text-white hover:bg-emerald-700"
                    >
                      <Banknote className="w-3.5 h-3.5" />
                      <span>Collect Cash</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEntryType('credit_note');
                        setDirection('credit');
                        setAmount('');
                        setDescription('');
                        setAdjOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Adjustment</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        generateShopLedgerPdf(
                          activeShopItem.shop.shopName || activeShopItem.shop.fullName,
                          statement.visibleRows,
                          statement.periodClosingBalance,
                          settings,
                          {
                            shop: activeShopItem.shop,
                            periodLabel: statement.periodLabel,
                            openingBroughtForward: statement.openingBroughtForward,
                            hasOpeningBroughtForward: statement.hasOpeningBroughtForward,
                            totalBilled: statement.periodBilled,
                            totalPaid: statement.periodPaid,
                            allTimeBilled: statement.allTimeBilled,
                            allTimePaid: statement.allTimePaid,
                            collectionRatePct: statement.collectionRatePct,
                            isReconciled: activeShopItem.reconciliation.isReconciled,
                            reconciliationVariance: activeShopItem.reconciliation.variance,
                            openOrders: shopUnpaidOrders,
                            perspective: 'admin',
                          }
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Statement PDF</span>
                    </button>
                  </div>
                )}

                {/* Simple Plain-English 3-Number Breakdown */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[#E9EBEF] dark:border-[#30333A]">
                  <div className="p-3.5 rounded-xl bg-[#F7F8FA] dark:bg-[#101114]">
                    <div className="text-[11px] font-medium text-[#858B95]">
                      Billed ({statement.periodLabel})
                    </div>
                    <div className="text-lg font-semibold font-mono-num text-amber-600 dark:text-amber-400 mt-0.5">
                      +{formatCurrency(statement.periodBilled, sym)}
                    </div>
                    <div className="text-[11px] text-[#858B95] mt-0.5">
                      All-time: {formatCurrency(statement.allTimeBilled, sym)}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F7F8FA] dark:bg-[#101114]">
                    <div className="text-[11px] font-medium text-[#858B95]">
                      Paid &amp; Credited ({statement.periodLabel})
                    </div>
                    <div className="text-lg font-semibold font-mono-num text-emerald-600 dark:text-emerald-400 mt-0.5">
                      -{formatCurrency(statement.periodPaid, sym)}
                    </div>
                    <div className="text-[11px] text-[#858B95] mt-0.5">
                      {statement.collectionRatePct}% of billed collected
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F7F8FA] dark:bg-[#101114]">
                    <div className="text-[11px] font-medium text-[#858B95]">
                      Closing Balance ({statement.periodLabel})
                    </div>
                    <div
                      className={`text-lg font-semibold font-mono-num mt-0.5 ${
                        statement.periodClosingBalance > 0.01
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {formatCurrency(Math.abs(statement.periodClosingBalance), sym)}
                    </div>
                    <div className="text-[11px] text-[#858B95] mt-0.5">
                      {classifyBalanceStatus(statement.periodClosingBalance).adminLabel}
                    </div>
                  </div>
                </div>

                {/* Simple Formula Guide to Eliminate Confusion */}
                <div className="text-[11px] text-[#858B95] flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span>
                    Formula: <strong className="text-[#17191C] dark:text-[#F5F5F5]">Opening Balance</strong> +{' '}
                    <strong className="text-amber-600 dark:text-amber-400">Billed (+)</strong> −{' '}
                    <strong className="text-emerald-600 dark:text-emerald-400">Paid / Credit (−)</strong> ={' '}
                    <strong className="text-[#17191C] dark:text-[#F5F5F5]">Balance Due</strong>
                  </span>
                  {!activeShopItem.reconciliation.isReconciled && (
                    <span className="font-mono-num">
                      Orders ({formatCurrency(activeShopItem.reconciliation.approvedOrdersTotal, sym)}) − Payments (
                      {formatCurrency(activeShopItem.reconciliation.recordedPaymentsTotal, sym)}) = Expected{' '}
                      {formatCurrency(activeShopItem.reconciliation.expectedLedgerBalance, sym)}
                    </span>
                  )}
                </div>
              </div>

              {/* Filter Toolbar + Statement Table */}
              <div className="card-shell p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div
                    data-lenis-prevent
                    onWheel={handleLandscapeRailWheel}
                    className="landscape-scroll-rail flex items-center flex-nowrap overflow-x-auto max-w-full min-w-0 gap-2 pb-0.5"
                  >
                    {!embedded && (
                      <div className="shrink-0 snap-start">
                        <FinanceCalendarFilter
                          value={calendarFilter}
                          onChange={setCalendarFilter}
                          activityDates={activeShopEntryDates}
                          matchCount={statement.visibleRows.length}
                          itemLabel="entries"
                          compact
                          ariaLabel="Shop ledger calendar filter"
                        />
                      </div>
                    )}

                    <div className="shrink-0 snap-start">
                      <AnimatedSelect
                        aria-label="Filter transaction type"
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value as LedgerCategoryFilter)}
                        className="px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                      >
                        {CATEGORY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </AnimatedSelect>
                    </div>
                  </div>

                  <div className="relative w-full sm:w-60 shrink-0">
                    <Search className="w-3.5 h-3.5 text-[#858B95] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={entrySearch}
                      onChange={(e) => setEntrySearch(e.target.value)}
                      placeholder="Search order #, receipt #, note..."
                      className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                    />
                  </div>
                </div>

                {statement.visibleRows.length === 0 && !statement.hasOpeningBroughtForward ? (
                  <EmptyState
                    title="No ledger entries match this filter"
                    description="Approving orders or recording cash collections automatically populates this ledger."
                  />
                ) : (
                  <>
                  <div className="md:hidden space-y-2.5">
                    {statement.hasOpeningBroughtForward && (
                      <div className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[#F7F8FA] dark:bg-[#14171C] text-xs font-medium">
                        <div>
                          <div>Opening Brought Forward</div>
                          <div className="text-[10.5px] text-[#858B95]">Before {statement.periodLabel}</div>
                        </div>
                        <span className="font-mono-num font-bold">
                          {formatCurrency(statement.openingBroughtForward, sym)}
                        </span>
                      </div>
                    )}
                    {statement.visibleRows.map((r, idx) => {
                      const meta = getLedgerEntryMeta(r.entryType);
                      const isDebit = r.debit > 0;
                      return (
                        <ExpandableMobileCard
                          key={`m-led-${r.id}`}
                          index={idx}
                          title={r.description}
                          subtitle={new Date(r.createdAt).toLocaleDateString('en-IN')}
                          badge={
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                meta.category === 'orders'
                                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  : meta.category === 'payments'
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-[#F1F3F7] dark:bg-[#262A32] text-[#5A6170] dark:text-[#A8B0BE]'
                              }`}
                            >
                              {meta.label}
                            </span>
                          }
                          primaryValue={
                            isDebit
                              ? `+${formatCurrency(r.debit, sym)}`
                              : r.credit > 0
                              ? `-${formatCurrency(r.credit, sym)}`
                              : formatCurrency(0, sym)
                          }
                          primaryValueClassName={
                            isDebit
                              ? 'text-amber-600 dark:text-amber-400'
                              : r.credit > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-[#858B95]'
                          }
                          primarySub={`Bal ${formatCurrency(r.closingBalance, sym)}`}
                          details={[
                            { label: 'Billed (+)', value: r.debit > 0 ? `+${formatCurrency(r.debit, sym)}` : '—' },
                            { label: 'Paid (−)', value: r.credit > 0 ? `-${formatCurrency(r.credit, sym)}` : '—', align: 'right' },
                            { label: 'Running Balance', value: formatCurrency(r.closingBalance, sym) },
                            { label: 'Reference', value: r.referenceId || '—', align: 'right' },
                          ]}
                          actions={
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingEntry(r);
                                  setEditLedgerType(
                                    (r.entryType as string) === 'cash_payment'
                                      ? 'cash_credit'
                                      : r.entryType
                                  );
                                  setEditLedgerDesc(r.description);
                                  if (r.credit > r.debit) {
                                    setEditLedgerDirection('credit');
                                    setEditLedgerAmount(String(r.credit));
                                  } else {
                                    setEditLedgerDirection('debit');
                                    setEditLedgerAmount(String(r.debit));
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A]"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteEntryTarget(r)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-red-200 dark:border-red-500/30 text-red-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Delete
                              </button>
                            </>
                          }
                        />
                      );
                    })}
                    <div className="flex items-center justify-between px-3.5 py-3 rounded-2xl bg-[#F7F8FA] dark:bg-[#14171C] border border-[#E9EBEF] dark:border-[#2A2E37] text-xs font-semibold">
                      <div>
                        <div>Closing Balance</div>
                        <div className="text-[10.5px] font-normal text-[#858B95]">
                          +{formatCurrency(statement.periodBilled, sym)} · −{formatCurrency(statement.periodPaid, sym)}
                        </div>
                      </div>
                      <span className="font-mono-num font-bold text-sm">
                        {formatCurrency(statement.periodClosingBalance, sym)}
                      </span>
                    </div>
                  </div>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-[#E9EBEF] dark:border-[#30333A] text-left text-[11px] text-[#858B95]">
                          <th className="pb-2.5 pr-3 font-medium">Date</th>
                          <th className="pb-2.5 pr-3 font-medium">Transaction Details</th>
                          <th className="pb-2.5 pr-3 font-medium text-right">Billed (+)</th>
                          <th className="pb-2.5 pr-3 font-medium text-right">Paid / Credit (−)</th>
                          <th className="pb-2.5 pr-3 font-medium text-right">Balance</th>
                          <th className="pb-2.5 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A] finance-tbody-stagger">
                        {statement.hasOpeningBroughtForward && (
                          <tr className="bg-[#F7F8FA]/80 dark:bg-[#101114]/60 font-medium">
                            <td className="py-2.5 pr-3 text-[#858B95]">—</td>
                            <td className="py-2.5 pr-3">
                              <span className="text-[#17191C] dark:text-[#F5F5F5]">
                                Opening Balance Brought Forward
                              </span>
                              <span className="ml-2 text-[11px] text-[#858B95]">
                                (Before {statement.periodLabel})
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 text-right text-[#858B95]">—</td>
                            <td className="py-2.5 pr-3 text-right text-[#858B95]">—</td>
                            <td className="py-2.5 pr-3 text-right font-mono-num font-semibold">
                              {formatCurrency(statement.openingBroughtForward, sym)}
                            </td>
                            <td className="py-2.5" />
                          </tr>
                        )}

                        {statement.visibleRows.map((r) => {
                          const meta = getLedgerEntryMeta(r.entryType);
                          return (
                            <tr
                              key={r.id}
                              className="hover:bg-[#F7F8FA]/60 dark:hover:bg-[#22252B]/30"
                            >
                              <td className="py-3 pr-3 text-[#858B95] whitespace-nowrap font-mono-num">
                                {new Date(r.createdAt).toLocaleDateString('en-IN')}
                              </td>
                              <td className="py-3 pr-3">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                      meta.category === 'orders'
                                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                        : meta.category === 'payments'
                                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                        : 'bg-[#F1F3F7] dark:bg-[#262A32] text-[#5A6170] dark:text-[#A8B0BE]'
                                    }`}
                                  >
                                    {meta.label}
                                  </span>
                                  {r.referenceId && (
                                    <span className="text-[11px] font-mono-num text-[#858B95]">
                                      {r.referenceId}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-0.5 font-medium text-[#17191C] dark:text-[#F5F5F5]">
                                  {r.description}
                                </div>
                              </td>
                              <td className="py-3 pr-3 text-right font-mono-num font-medium text-amber-600 dark:text-amber-400 whitespace-nowrap">
                                {r.debit > 0 ? `+${formatCurrency(r.debit, sym)}` : '—'}
                              </td>
                              <td className="py-3 pr-3 text-right font-mono-num font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                                {r.credit > 0 ? `-${formatCurrency(r.credit, sym)}` : '—'}
                              </td>
                              <td className="py-3 pr-3 text-right font-mono-num font-semibold whitespace-nowrap">
                                {formatCurrency(r.closingBalance, sym)}
                              </td>
                              <td className="py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingEntry(r);
                                      setEditLedgerType(
                                        (r.entryType as string) === 'cash_payment'
                                          ? 'cash_credit'
                                          : r.entryType
                                      );
                                      setEditLedgerDesc(r.description);
                                      if (r.credit > r.debit) {
                                        setEditLedgerDirection('credit');
                                        setEditLedgerAmount(String(r.credit));
                                      } else {
                                        setEditLedgerDirection('debit');
                                        setEditLedgerAmount(String(r.debit));
                                      }
                                    }}
                                    aria-label={`Edit ledger entry ${r.description}`}
                                    title="Edit Ledger Entry"
                                    className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteEntryTarget(r)}
                                    aria-label={`Delete ledger entry ${r.description}`}
                                    title="Delete Ledger Entry"
                                    className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-red-500 text-red-600"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/80 dark:bg-[#101114]/60 font-semibold">
                          <td className="py-3 pr-3" colSpan={2}>
                            Closing Balance ({statement.periodLabel})
                          </td>
                          <td className="py-3 pr-3 text-right font-mono-num text-amber-600 dark:text-amber-400">
                            +{formatCurrency(statement.periodBilled, sym)}
                          </td>
                          <td className="py-3 pr-3 text-right font-mono-num text-emerald-600 dark:text-emerald-400">
                            -{formatCurrency(statement.periodPaid, sym)}
                          </td>
                          <td className="py-3 pr-3 text-right font-mono-num">
                            {formatCurrency(statement.periodClosingBalance, sym)}
                          </td>
                          <td className="py-3" />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Quick Cash Payment Modal */}
      <Modal
        open={cashModalOpen}
        onClose={() => setCashModalOpen(false)}
        title="Record Cash Payment"
        subtitle={activeShopItem ? activeShopItem.shop.shopName || activeShopItem.shop.fullName : undefined}
        maxWidth="max-w-md"
      >
        {activeShopItem && (
          <form onSubmit={handleRecordCash} className="space-y-4">
            <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-[#101114] text-xs flex items-center justify-between">
              <span className="text-[#858B95]">Current Balance Due</span>
              <span className="font-mono-num font-semibold text-sm">
                {formatLedgerBalanceLabel(activeShopItem.balanceDue, sym)}
              </span>
            </div>

            {shopUnpaidOrders.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">
                  Apply Against Order (Optional)
                </label>
                <AnimatedSelect
                  value={cashOrderId}
                  onChange={(e) => {
                    const oid = e.target.value;
                    setCashOrderId(oid);
                    const ord = shopUnpaidOrders.find((o) => o.id === oid);
                    if (ord) setCashAmount(String(ord.cashReceived));
                    else if (activeShopItem.balanceDue > 0) setCashAmount(String(activeShopItem.balanceDue));
                  }}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                >
                  <option value="">General Account Payment (No specific order)</option>
                  {shopUnpaidOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber} — Due {formatCurrency(o.outstandingBalance, sym)}
                    </option>
                  ))}
                </AnimatedSelect>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">
                  {cashOrderId ? `Total Cash Received (${sym}) *` : `Cash Received (${sym}) *`}
                </label>
                <input
                  type="number"
                  min={cashOrderId ? 0 : 0.01}
                  max={cashOrderId ? shopUnpaidOrders.find((o) => o.id === cashOrderId)?.grandTotal : undefined}
                  step="0.01"
                  required
                  value={cashAmount}
                  onChange={(e) => setCashAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
                />
                {cashOrderId && (() => {
                  const ord = shopUnpaidOrders.find((o) => o.id === cashOrderId);
                  return ord ? (
                    <p className="text-[11px] text-[#858B95] mt-1">
                      Replaces previous {formatCurrency(ord.cashReceived, sym)}.
                    </p>
                  ) : null;
                })()}
              </div>
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Payment Method</label>
                <AnimatedSelect
                  value={cashMethod}
                  onChange={(e) => setCashMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                >
                  <option value="Cash Collection">Cash Collection</option>
                  <option value="Cash on Delivery">Cash on Delivery</option>
                  <option value="Cash Settlement">Cash Settlement</option>
                </AnimatedSelect>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Notes</label>
              <input
                value={cashNotes}
                onChange={(e) => setCashNotes(e.target.value)}
                placeholder="e.g., Cash settled at counter"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCashModalOpen(false)}
                className="px-4 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingCash}
                className="px-5 py-2 text-xs font-semibold rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {submittingCash ? 'Recording...' : 'Confirm Cash Receipt'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Manual Adjustment Modal (with Clear Live Balance Preview) */}
      <Modal
        open={adjOpen}
        onClose={() => setAdjOpen(false)}
        title="Post Ledger Adjustment"
        subtitle={activeShopItem ? activeShopItem.shop.shopName || activeShopItem.shop.fullName : undefined}
        maxWidth="max-w-md"
      >
        {activeShopItem && (
          <form onSubmit={handleAddAdj} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Adjustment Type</label>
                <AnimatedSelect
                  value={entryType}
                  onChange={(e) => setEntryType(e.target.value as ShopLedgerEntry['entryType'])}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                >
                  <option value="credit_note">Credit Note</option>
                  <option value="discount_adjustment">Discount Credit</option>
                  <option value="return_adjustment">Return Credit</option>
                  <option value="manual_correction">Manual Adjustment</option>
                </AnimatedSelect>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Effect on Balance</label>
                <AnimatedSelect
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as 'credit' | 'debit')}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                >
                  <option value="credit">Reduce Balance Due (−)</option>
                  <option value="debit">Add to Balance Due (+)</option>
                </AnimatedSelect>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Amount ({sym}) *</label>
              <input
                type="number"
                min={0.01}
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Reason / Description *</label>
              <input
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g., Damaged carton credit or trade discount"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
            </div>

            <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-[#101114] text-xs flex items-center justify-between">
              <span className="text-[#858B95]">New Balance After Posting:</span>
              <span className="font-mono-num font-semibold">
                {formatLedgerBalanceLabel(activeShopItem.balanceDue, sym)} →{' '}
                <span className="text-[var(--accent)]">
                  {formatLedgerBalanceLabel(previewAdjBalance, sym)}
                </span>
              </span>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjOpen(false)}
                className="px-4 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingAdj}
                className="px-5 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] disabled:opacity-60"
              >
                {submittingAdj ? 'Posting...' : 'Post Adjustment'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit Ledger Entry Modal (Simplified single direction + amount so no entry has both debit & credit by mistake) */}
      <Modal
        open={Boolean(editingEntry)}
        onClose={() => setEditingEntry(null)}
        title="Edit Ledger Entry"
        subtitle={editingEntry?.shopName}
        maxWidth="max-w-md"
      >
        {editingEntry && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const cleanAmt = roundMoney(Math.max(0, Number(editLedgerAmount) || 0));
              await updateLedgerEntry(editingEntry.id, editingEntry.shopId, {
                entryType: editLedgerType,
                description: editLedgerDesc,
                debit: editLedgerDirection === 'debit' ? cleanAmt : 0,
                credit: editLedgerDirection === 'credit' ? cleanAmt : 0,
              });
              setEditingEntry(null);
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Entry Type</label>
                <AnimatedSelect
                  value={editLedgerType}
                  onChange={(e) => setEditLedgerType(e.target.value as ShopLedgerEntry['entryType'])}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                >
                  <option value="order_debit">Order Billed</option>
                  <option value="cash_credit">Cash Payment</option>
                  <option value="credit_note">Credit Note</option>
                  <option value="discount_adjustment">Discount Credit</option>
                  <option value="return_adjustment">Return Credit</option>
                  <option value="manual_correction">Manual Adjustment</option>
                </AnimatedSelect>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Effect on Balance</label>
                <AnimatedSelect
                  value={editLedgerDirection}
                  onChange={(e) => setEditLedgerDirection(e.target.value as 'debit' | 'credit')}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                >
                  <option value="debit">Billed / Adds to Due (+)</option>
                  <option value="credit">Paid / Reduces Due (−)</option>
                </AnimatedSelect>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Amount ({sym}) *</label>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={editLedgerAmount}
                onChange={(e) => setEditLedgerAmount(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Description *</label>
              <input
                required
                value={editLedgerDesc}
                onChange={(e) => setEditLedgerDesc(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="px-4 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
              >
                Save Changes
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteEntryTarget)}
        title="Delete Ledger Entry"
        itemName={deleteEntryTarget?.description}
        description="This permanently removes this entry from the shop's statement and recalculates the closing balance."
        onCancel={() => setDeleteEntryTarget(null)}
        onConfirm={async () => {
          if (deleteEntryTarget) {
            await deleteLedgerEntry(deleteEntryTarget.id, deleteEntryTarget.shopId);
          }
        }}
      />
    </div>
  );
}

export function ShopMyLedgerWorkspace() {
  const { currentUser, shopLedgers, orders, settings } = useApp();
  const sym = settings.currencySymbol;

  const [periodPreset, setPeriodPreset] = useState<LedgerPeriodPreset>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<LedgerCategoryFilter>('all');
  const [entrySearch, setEntrySearch] = useState('');

  const statement = useMemo(
    () =>
      currentUser
        ? buildPeriodLedgerStatement(shopLedgers, {
            shopId: currentUser.uid,
            periodPreset,
            customStart,
            customEnd,
            categoryFilter,
            searchQuery: entrySearch,
          })
        : buildPeriodLedgerStatement([], { shopId: '' }),
    [shopLedgers, currentUser, periodPreset, customStart, customEnd, categoryFilter, entrySearch]
  );

  const creditLimit = Number(currentUser?.creditLimit) || 0;
  const creditUsagePct =
    creditLimit > 0 && statement.currentAccountBalance > 0
      ? Math.round((statement.currentAccountBalance / creditLimit) * 100)
      : 0;

  const handleExportCsv = () => {
    if (!currentUser) return;
    const shopLabel = currentUser.shopName || currentUser.fullName;
    const rows: (string | number)[][] = [];
    if (statement.hasOpeningBroughtForward) {
      rows.push([
        '',
        'Opening B/F',
        '',
        `Opening Balance Brought Forward (${statement.periodLabel})`,
        0,
        0,
        statement.openingBroughtForward,
      ]);
    }
    statement.visibleRows.forEach((r) => {
      rows.push([
        r.createdAt.slice(0, 10),
        getLedgerEntryMeta(r.entryType).label,
        r.referenceId || '',
        r.description,
        r.debit,
        r.credit,
        r.closingBalance,
      ]);
    });
    exportRowsToCsv(
      `my-ledger-${shopLabel.replace(/\s+/g, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Type', 'Reference', 'Description', 'Billed (+)', 'Paid / Credit (-)', 'Balance'],
      rows
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="My Account Ledger"
        description="Clear, real-time account statement. Approved orders add to your balance (+); cash payments and credits reduce your balance (−)."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() =>
                currentUser &&
                generateShopLedgerPdf(
                  currentUser.shopName || currentUser.fullName,
                  statement.visibleRows,
                  statement.periodClosingBalance,
                  settings,
                  {
                    shop: currentUser,
                    periodLabel: statement.periodLabel,
                    openingBroughtForward: statement.openingBroughtForward,
                    hasOpeningBroughtForward: statement.hasOpeningBroughtForward,
                    totalBilled: statement.periodBilled,
                    totalPaid: statement.periodPaid,
                    allTimeBilled: statement.allTimeBilled,
                    allTimePaid: statement.allTimePaid,
                    collectionRatePct: statement.collectionRatePct,
                    openOrders: orders.filter(
                      (o) =>
                        o.shopId === currentUser.uid &&
                        ['Approved', 'Delivered', 'Completed'].includes(o.status) &&
                        o.outstandingBalance > 0.01
                    ),
                    perspective: 'shop',
                  }
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Statement PDF</span>
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label={`Total Billed (${statement.periodLabel})`}
          value={formatCurrency(statement.periodBilled, sym)}
          subtext={`All-time billed: ${formatCurrency(statement.allTimeBilled, sym)}`}
        />
        <StatCard
          label={`Total Paid & Credited (${statement.periodLabel})`}
          value={formatCurrency(statement.periodPaid, sym)}
          subtext={`${statement.collectionRatePct}% paid overall`}
          tone="positive"
        />
        <StatCard
          label={statement.balanceStatus.shopLabel}
          value={formatCurrency(Math.abs(statement.currentAccountBalance), sym)}
          subtext={
            statement.balanceStatus.status === 'Settled'
              ? 'No outstanding dues'
              : statement.balanceStatus.status === 'Advance Credit'
              ? 'Available credit on your account'
              : 'Current balance payable'
          }
          tone={statement.balanceStatus.tone}
        />
      </div>

      {creditLimit > 0 && (
        <div className="card-shell p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#858B95]">Approved Trade Credit Limit</span>
            <span className="font-mono-num font-semibold">
              {formatCurrency(Math.max(0, statement.currentAccountBalance), sym)} /{' '}
              {formatCurrency(creditLimit, sym)} ({creditUsagePct}%)
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#E9EBEF] dark:bg-[#30333A] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                creditUsagePct > 100 ? 'bg-red-500' : 'bg-[var(--accent)]'
              }`}
              style={{ width: `${Math.min(100, creditUsagePct)}%` }}
            />
          </div>
        </div>
      )}

      <div className="card-shell p-5 space-y-4">
        <div
          data-lenis-prevent
          onWheel={handleLandscapeRailWheel}
          className="landscape-scroll-rail flex items-center justify-between flex-nowrap overflow-x-auto max-w-full min-w-0 gap-2.5 pb-0.5"
        >
          <div className="flex items-center flex-nowrap gap-2 shrink-0">
            <div className="shrink-0 snap-start">
              <AnimatedSelect
                aria-label="Statement period"
                value={periodPreset}
                onChange={(e) => setPeriodPreset(e.target.value as LedgerPeriodPreset)}
                className="px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              >
                {PERIOD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </AnimatedSelect>
            </div>

            {periodPreset === 'custom' && (
              <div className="flex items-center gap-1.5 shrink-0 snap-start">
                <input
                  type="date"
                  aria-label="Start date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                />
                <span className="text-xs text-[#858B95]">to</span>
                <input
                  type="date"
                  aria-label="End date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                />
              </div>
            )}

            <div className="shrink-0 snap-start">
              <AnimatedSelect
                aria-label="Filter transaction type"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as LedgerCategoryFilter)}
                className="px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              >
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </AnimatedSelect>
            </div>
          </div>

          <div className="relative w-56 sm:w-60 shrink-0 snap-start">
            <Search className="w-3.5 h-3.5 text-[#858B95] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={entrySearch}
              onChange={(e) => setEntrySearch(e.target.value)}
              placeholder="Search order #, receipt #, note..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
        </div>

        {statement.visibleRows.length === 0 && !statement.hasOpeningBroughtForward ? (
          <EmptyState
            title="No ledger transactions yet"
            description="Approved orders and cash receipts will appear chronologically here."
          />
        ) : (
          <>
          <div className="md:hidden space-y-2.5">
            {statement.hasOpeningBroughtForward && (
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[#F7F8FA] dark:bg-[#14171C] text-xs font-medium">
                <div>
                  <div>Opening Brought Forward</div>
                  <div className="text-[10.5px] text-[#858B95]">Before {statement.periodLabel}</div>
                </div>
                <span className="font-mono-num font-bold">
                  {formatCurrency(statement.openingBroughtForward, sym)}
                </span>
              </div>
            )}
            {statement.visibleRows.map((r, idx) => {
              const meta = getLedgerEntryMeta(r.entryType);
              const isDebit = r.debit > 0;
              return (
                <ExpandableMobileCard
                  key={`m-shop-led-${r.id}`}
                  index={idx}
                  title={r.description}
                  subtitle={new Date(r.createdAt).toLocaleDateString('en-IN')}
                  badge={
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        meta.category === 'orders'
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : meta.category === 'payments'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-[#F1F3F7] dark:bg-[#262A32] text-[#5A6170] dark:text-[#A8B0BE]'
                      }`}
                    >
                      {meta.label}
                    </span>
                  }
                  primaryValue={
                    isDebit
                      ? `+${formatCurrency(r.debit, sym)}`
                      : r.credit > 0
                      ? `-${formatCurrency(r.credit, sym)}`
                      : formatCurrency(0, sym)
                  }
                  primaryValueClassName={
                    isDebit
                      ? 'text-amber-600 dark:text-amber-400'
                      : r.credit > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-[#858B95]'
                  }
                  primarySub={`Bal ${formatCurrency(r.closingBalance, sym)}`}
                  details={[
                    { label: 'Billed (+)', value: r.debit > 0 ? `+${formatCurrency(r.debit, sym)}` : '—' },
                    { label: 'Paid (−)', value: r.credit > 0 ? `-${formatCurrency(r.credit, sym)}` : '—', align: 'right' },
                    { label: 'Running Balance', value: formatCurrency(r.closingBalance, sym) },
                    { label: 'Reference', value: r.referenceId || '—', align: 'right' },
                  ]}
                />
              );
            })}
            <div className="flex items-center justify-between px-3.5 py-3 rounded-2xl bg-[#F7F8FA] dark:bg-[#14171C] border border-[#E9EBEF] dark:border-[#2A2E37] text-xs font-semibold">
              <div>
                <div>Closing Balance</div>
                <div className="text-[10.5px] font-normal text-[#858B95]">
                  +{formatCurrency(statement.periodBilled, sym)} · −{formatCurrency(statement.periodPaid, sym)}
                </div>
              </div>
              <span className="font-mono-num font-bold text-sm">
                {formatCurrency(statement.periodClosingBalance, sym)}
              </span>
            </div>
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E9EBEF] dark:border-[#30333A] text-left text-[11px] text-[#858B95]">
                  <th className="pb-2.5 pr-3 font-medium">Date</th>
                  <th className="pb-2.5 pr-3 font-medium">Transaction Details</th>
                  <th className="pb-2.5 pr-3 font-medium text-right">Billed (+)</th>
                  <th className="pb-2.5 pr-3 font-medium text-right">Paid / Credit (−)</th>
                  <th className="pb-2.5 font-medium text-right">Running Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A] finance-tbody-stagger">
                {statement.hasOpeningBroughtForward && (
                  <tr className="bg-[#F7F8FA]/80 dark:bg-[#101114]/60 font-medium">
                    <td className="py-2.5 pr-3 text-[#858B95]">—</td>
                    <td className="py-2.5 pr-3">
                      <span>Opening Balance Brought Forward</span>
                      <span className="ml-2 text-[11px] text-[#858B95]">
                        (Before {statement.periodLabel})
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right text-[#858B95]">—</td>
                    <td className="py-2.5 pr-3 text-right text-[#858B95]">—</td>
                    <td className="py-2.5 text-right font-mono-num font-semibold">
                      {formatCurrency(statement.openingBroughtForward, sym)}
                    </td>
                  </tr>
                )}
                {statement.visibleRows.map((r) => {
                  const meta = getLedgerEntryMeta(r.entryType);
                  return (
                    <tr key={r.id} className="hover:bg-[#F7F8FA]/60 dark:hover:bg-[#22252B]/30">
                      <td className="py-3 pr-3 text-[#858B95] whitespace-nowrap font-mono-num">
                        {new Date(r.createdAt).toLocaleDateString('en-IN')}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              meta.category === 'orders'
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : meta.category === 'payments'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-[#F1F3F7] dark:bg-[#262A32] text-[#5A6170] dark:text-[#A8B0BE]'
                            }`}
                          >
                            {meta.label}
                          </span>
                          {r.referenceId && (
                            <span className="text-[11px] font-mono-num text-[#858B95]">
                              {r.referenceId}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-medium text-[#17191C] dark:text-[#F5F5F5]">
                          {r.description}
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-right font-mono-num font-medium text-amber-600 dark:text-amber-400 whitespace-nowrap">
                        {r.debit > 0 ? `+${formatCurrency(r.debit, sym)}` : '—'}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono-num font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {r.credit > 0 ? `-${formatCurrency(r.credit, sym)}` : '—'}
                      </td>
                      <td className="py-3 text-right font-mono-num font-semibold whitespace-nowrap">
                        {formatCurrency(r.closingBalance, sym)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/80 dark:bg-[#101114]/60 font-semibold">
                  <td className="py-3 pr-3" colSpan={2}>
                    Closing Balance ({statement.periodLabel})
                  </td>
                  <td className="py-3 pr-3 text-right font-mono-num text-amber-600 dark:text-amber-400">
                    +{formatCurrency(statement.periodBilled, sym)}
                  </td>
                  <td className="py-3 pr-3 text-right font-mono-num text-emerald-600 dark:text-emerald-400">
                    -{formatCurrency(statement.periodPaid, sym)}
                  </td>
                  <td className="py-3 text-right font-mono-num">
                    {formatCurrency(statement.periodClosingBalance, sym)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          </>
        )}
      </div>
    </div>
  );
}
