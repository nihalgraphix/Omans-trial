import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FileSpreadsheet,
  Phone,
  Search,
  Store,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import type { OfflineSale, PaymentCollectionStatus } from '../../types';
import { exportRowsToCsv, formatCurrency, roundMoney } from '../../utils/accounting';
import {
  formatCalendarFilterLabel,
  isIsoInCalendarFilter,
  type FinanceCalendarValue,
} from '../../utils/financeCalendar';
import { getOfflineSaleCollectionStatus } from '../../utils/offlineSales';
import { generateOfflineCollectionStatementPdf } from '../../utils/pdf';
import { prepareOfflineCollectionStatementData } from '../../utils/statementPdfBuilder';
import { EmptyState, Modal, StatCard } from '../ui/Primitives';
import { ExpandableMobileCard } from '../ui/ExpandableMobileCard';
import { LiquidSegmentedControl } from '../ui/LiquidBento';
import { AnimatedSelect } from '../ui/AnimatedSelect';
import { handleLandscapeRailWheel } from '../../utils/scrollRail';

function OfflineCollectionBadge({ status }: { status: PaymentCollectionStatus }) {
  if (status === 'Completed') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30">
        <CheckCircle2 className="w-3 h-3" />
        Completed
      </span>
    );
  }
  if (status === 'Pending Payment') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
        <Clock className="w-3 h-3" />
        Partial Due
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-red-50 text-red-700 border border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30">
      <AlertCircle className="w-3 h-3" />
      Unpaid Due
    </span>
  );
}

export function OfflineCollectionsPanel({
  calendarFilter,
  embedded = false,
}: {
  calendarFilter: FinanceCalendarValue;
  embedded?: boolean;
}) {
  const { offlineSales, settings, updateOfflineSaleCashReceived } = useApp();
  const sym = settings.currencySymbol;

  const [statusFilter, setStatusFilter] = useState<'with_dues' | 'all' | 'paid'>('with_dues');
  const [search, setSearch] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Collect Offline Due modal state
  const [collectTarget, setCollectTarget] = useState<OfflineSale | null>(null);
  const [collectAmount, setCollectAmount] = useState('');
  const [collectMethod, setCollectMethod] = useState('Offline Cash Collection');
  const [collectedBy, setCollectedBy] = useState('');
  const [collectNotes, setCollectNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const activeOfflineSales = useMemo(
    () =>
      offlineSales
        .filter((s) => !s.reversed && isIsoInCalendarFilter(s.createdAt, calendarFilter))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [offlineSales, calendarFilter]
  );

  const stats = useMemo(() => {
    let totalBilled = 0;
    let totalCollected = 0;
    let totalDue = 0;
    let dueCount = 0;
    let paidCount = 0;

    for (const s of activeOfflineSales) {
      totalBilled += s.grandTotal;
      totalCollected += s.cashReceived;
      const due = roundMoney(Math.max(0, s.grandTotal - s.cashReceived));
      totalDue += due;
      if (due > 0.01) dueCount += 1;
      else paidCount += 1;
    }

    return {
      totalBilled: roundMoney(totalBilled),
      totalCollected: roundMoney(totalCollected),
      totalDue: roundMoney(totalDue),
      dueCount,
      paidCount,
    };
  }, [activeOfflineSales]);

  const filteredSales = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeOfflineSales.filter((s) => {
      const due = roundMoney(Math.max(0, s.grandTotal - s.cashReceived));
      if (statusFilter === 'with_dues' && due <= 0.01) return false;
      if (statusFilter === 'paid' && due > 0.01) return false;
      if (!q) return true;
      const itemMatch = s.items.some(
        (it) =>
          (it.productName || '').toLowerCase().includes(q) ||
          (it.sku || '').toLowerCase().includes(q)
      );
      return (
        s.transactionId.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        (s.customerPhone || '').toLowerCase().includes(q) ||
        itemMatch
      );
    });
  }, [activeOfflineSales, statusFilter, search]);

  const openCollectModal = (sale: OfflineSale) => {
    setCollectTarget(sale);
    setCollectAmount(String(roundMoney(Math.max(0, sale.cashReceived))));
    setCollectMethod('Offline Cash Collection');
    setCollectedBy('');
    setCollectNotes('');
  };

  const handleConfirmCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectTarget) return;
    const rawVal = collectAmount.trim();
    if (rawVal === '') return;
    const nextTotal = roundMoney(Number(rawVal));
    if (!Number.isFinite(nextTotal) || nextTotal < 0) return;
    setSubmitting(true);
    try {
      const ok = await updateOfflineSaleCashReceived({
        saleId: collectTarget.id,
        totalCashReceived: nextTotal,
        method: collectMethod,
        collectedBy: collectedBy.trim() || undefined,
        notes: collectNotes.trim() || undefined,
      });
      if (ok) {
        setCollectTarget(null);
        setCollectAmount('');
        setCollectNotes('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    exportRowsToCsv(
      'offline-collections.csv',
      [
        'TXN ID',
        'Date',
        'Offline Shop / Customer',
        'Phone',
        'Products & Qty',
        'Bill Total',
        'Cash Collected',
        'Remaining Due',
        'Status',
        'Notes',
      ],
      filteredSales.map((s) => {
        const due = roundMoney(Math.max(0, s.grandTotal - s.cashReceived));
        return [
          s.transactionId,
          new Date(s.createdAt).toLocaleDateString('en-IN'),
          s.customerName,
          s.customerPhone || '',
          s.items.map((it) => `${it.productName || it.sku} (${it.quantity})`).join('; '),
          s.grandTotal,
          s.cashReceived,
          due,
          getOfflineSaleCollectionStatus(s),
          s.notes || '',
        ];
      })
    );
  };

  const handleExportPdf = () => {
    const filterLabel =
      statusFilter === 'with_dues'
        ? 'Pending Dues Only'
        : statusFilter === 'paid'
        ? 'Settled Offline Bills'
        : 'All Offline Bills';
    const data = prepareOfflineCollectionStatementData({
      sales: filteredSales,
      periodLabel: formatCalendarFilterLabel(calendarFilter),
      filterLabel,
    });
    generateOfflineCollectionStatementPdf(data, settings);
  };

  const modalTotal = collectTarget ? roundMoney(Math.max(0, collectTarget.grandTotal)) : 0;
  const modalPrevReceived = collectTarget
    ? roundMoney(Math.min(modalTotal, Math.max(0, collectTarget.cashReceived)))
    : 0;
  const modalRemaining = roundMoney(Math.max(0, modalTotal - modalPrevReceived));
  const parsedModalAmount =
    collectAmount.trim() === '' ? NaN : roundMoney(Number(collectAmount));
  const modalDelta = Number.isFinite(parsedModalAmount)
    ? roundMoney(parsedModalAmount - modalPrevReceived)
    : 0;
  const modalNextDue = Number.isFinite(parsedModalAmount)
    ? roundMoney(Math.max(0, modalTotal - parsedModalAmount))
    : modalRemaining;
  const modalInvalid =
    !Number.isFinite(parsedModalAmount) ||
    parsedModalAmount < 0 ||
    parsedModalAmount > modalTotal + 0.01 ||
    Math.abs(modalDelta) <= 0.009;

  return (
    <div className="space-y-4">
      {embedded ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="card-shell p-3.5">
            <div className="text-[11px] text-[#858B95]">Offline Pending Dues</div>
            <div className="text-base font-semibold font-mono-num text-amber-600 dark:text-amber-400 mt-0.5">
              {formatCurrency(stats.totalDue, sym)}
            </div>
            <div className="text-[11px] text-[#858B95]">{stats.dueCount} open bill{stats.dueCount === 1 ? '' : 's'}</div>
          </div>
          <div className="card-shell p-3.5">
            <div className="text-[11px] text-[#858B95]">Offline Cash Collected</div>
            <div className="text-base font-semibold font-mono-num text-emerald-600 dark:text-emerald-400 mt-0.5">
              {formatCurrency(stats.totalCollected, sym)}
            </div>
            <div className="text-[11px] text-[#858B95]">{activeOfflineSales.length} active bill{activeOfflineSales.length === 1 ? '' : 's'}</div>
          </div>
          <div className="card-shell p-3.5">
            <div className="text-[11px] text-[#858B95]">Total Offline Billed</div>
            <div className="text-base font-semibold font-mono-num mt-0.5">
              {formatCurrency(stats.totalBilled, sym)}
            </div>
            <div className="text-[11px] text-[#858B95]">Counter wholesale</div>
          </div>
          <div className="card-shell p-3.5">
            <div className="text-[11px] text-[#858B95]">Settled Bills</div>
            <div className="text-base font-semibold font-mono-num text-emerald-600 dark:text-emerald-400 mt-0.5">
              {stats.paidCount} / {activeOfflineSales.length}
            </div>
            <div className="text-[11px] text-[#858B95]">Zero remaining due</div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <StatCard
            label="Offline Pending Dues"
            value={formatCurrency(stats.totalDue, sym)}
            subtext={`${stats.dueCount} offline shop bill${stats.dueCount === 1 ? '' : 's'} with due`}
            tone={stats.dueCount > 0 ? 'warning' : 'positive'}
            icon={<AlertCircle className="w-4 h-4" />}
          />
          <StatCard
            label="Offline Cash Collected"
            value={formatCurrency(stats.totalCollected, sym)}
            subtext={`${activeOfflineSales.length} active offline bill${activeOfflineSales.length === 1 ? '' : 's'}`}
            tone="positive"
            icon={<Banknote className="w-4 h-4" />}
          />
          <StatCard
            label="Total Offline Billed"
            value={formatCurrency(stats.totalBilled, sym)}
            subtext="Non-reversed counter sales"
            tone="accent"
            icon={<Store className="w-4 h-4" />}
          />
          <StatCard
            label="Settled Offline Bills"
            value={String(stats.paidCount)}
            subtext="Zero remaining due"
            tone="positive"
            icon={<CheckCircle2 className="w-4 h-4" />}
          />
        </div>
      )}

      <div className="card-shell p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div
              data-lenis-prevent
              onWheel={handleLandscapeRailWheel}
              className="landscape-scroll-rail max-w-full min-w-0 overflow-x-auto -mx-1 px-1"
            >
              <LiquidSegmentedControl<'with_dues' | 'all' | 'paid'>
                value={statusFilter}
                onChange={setStatusFilter}
                size="sm"
                ariaLabel="Offline collections filter"
                options={[
                  { id: 'with_dues', label: `Pending Dues (${stats.dueCount})` },
                  { id: 'all', label: `All Offline Bills (${activeOfflineSales.length})` },
                  { id: 'paid', label: `Settled (${stats.paidCount})` },
                ]}
              />
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Statement PDF</span>
            </button>
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-[#858B95] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search offline shop, TXN, product..."
              aria-label="Search offline collections"
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
        </div>

        {filteredSales.length === 0 ? (
          <EmptyState
            title={
              statusFilter === 'with_dues'
                ? 'No pending offline dues'
                : 'No matching offline sales'
            }
            description={
              statusFilter === 'with_dues'
                ? 'Whenever an offline wholesale sale is recorded with a remaining due, it will appear here for follow-up cash collection.'
                : 'Try adjusting your calendar date filter or search query.'
            }
          />
        ) : (
          <>
          <div className="md:hidden space-y-2.5">
            {filteredSales.map((sale, idx) => {
              const due = roundMoney(Math.max(0, sale.grandTotal - sale.cashReceived));
              const status = getOfflineSaleCollectionStatus(sale);
              const totalQty = sale.items.reduce((acc, it) => acc + it.quantity, 0);
              return (
                <ExpandableMobileCard
                  key={`m-off-${sale.id}`}
                  index={idx}
                  title={sale.customerName}
                  subtitle={`${sale.transactionId} · ${new Date(sale.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`}
                  badge={<OfflineCollectionBadge status={status} />}
                  primaryValue={due > 0.01 ? formatCurrency(due, sym) : formatCurrency(sale.grandTotal, sym)}
                  primaryValueClassName={
                    due > 0.01
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }
                  primarySub={due > 0.01 ? 'Due Balance' : 'Settled'}
                  details={[
                    { label: 'Bill Total', value: formatCurrency(sale.grandTotal, sym) },
                    { label: 'Collected', value: <span className="text-emerald-600 dark:text-emerald-400">{formatCurrency(sale.cashReceived, sym)}</span>, align: 'right' },
                    ...(sale.customerPhone ? [{ label: 'Phone', value: sale.customerPhone }] : []),
                    { label: 'Items', value: `${sale.items.length} item${sale.items.length === 1 ? '' : 's'} (${totalQty} qty)`, align: sale.customerPhone ? ('right' as const) : ('left' as const) },
                    {
                      label: 'Products Sold',
                      fullWidth: true,
                      value: (
                        <div className="space-y-1 font-normal">
                          {sale.items.map((it, i) => (
                            <div key={`${sale.id}-m-${it.productId}-${i}`} className="flex items-center justify-between gap-2 text-[11.5px]">
                              <span className="truncate">{it.productName || it.sku} × {it.quantity}</span>
                              <span className="font-mono-num font-semibold shrink-0">{formatCurrency(it.lineTotal, sym)}</span>
                            </div>
                          ))}
                        </div>
                      ),
                    },
                    ...(sale.collectionHistory && sale.collectionHistory.length > 0
                      ? [
                          {
                            label: 'Collection Trail',
                            fullWidth: true,
                            value: (
                              <div className="space-y-1 font-normal">
                                {sale.collectionHistory.map((entry) => (
                                  <div key={entry.id} className="flex items-center justify-between gap-2 text-[11.5px]">
                                    <span className="truncate text-[#6B7280] dark:text-[#9CA3AF]">
                                      {entry.receiptNumber} · {new Date(entry.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                                    </span>
                                    <span
                                      className={`font-mono-num font-semibold shrink-0 ${
                                        entry.amount < 0
                                          ? 'text-amber-600 dark:text-amber-400'
                                          : 'text-emerald-600 dark:text-emerald-400'
                                      }`}
                                    >
                                      {entry.amount >= 0 ? '+' : ''}
                                      {formatCurrency(entry.amount, sym)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ),
                          },
                        ]
                      : []),
                  ]}
                  actions={
                    due > 0.01 ? (
                      <button
                        type="button"
                        onClick={() => openCollectModal(sale)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)]"
                      >
                        <Banknote className="w-3.5 h-3.5" />
                        <span>Update Due</span>
                      </button>
                    ) : (
                      <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">Settled</span>
                    )
                  }
                />
              );
            })}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E9EBEF] dark:border-[#30333A] text-left text-xs text-[#858B95]">
                  <th className="pb-3 pr-3 font-medium">TXN &amp; Date</th>
                  <th className="pb-3 pr-3 font-medium">Offline Shop / Customer</th>
                  <th className="pb-3 pr-3 font-medium">Products Sold</th>
                  <th className="pb-3 pr-3 font-medium">Status</th>
                  <th className="pb-3 pr-3 font-medium text-right">Bill Total</th>
                  <th className="pb-3 pr-3 font-medium text-right">Collected</th>
                  <th className="pb-3 pr-3 font-medium text-right">Due Balance</th>
                  <th className="pb-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A] finance-tbody-stagger">
                {filteredSales.map((sale) => {
                  const due = roundMoney(Math.max(0, sale.grandTotal - sale.cashReceived));
                  const status = getOfflineSaleCollectionStatus(sale);
                  const isExpanded = Boolean(expandedIds[sale.id]);
                  const totalQty = sale.items.reduce((acc, it) => acc + it.quantity, 0);
                  const historyCount = sale.collectionHistory?.length || 0;

                  return (
                    <React.Fragment key={sale.id}>
                      <tr className="hover:bg-[#F7F8FA]/60 dark:hover:bg-[#22252B]/30">
                        <td className="py-3.5 pr-3 align-top whitespace-nowrap">
                          <div className="font-mono-num font-semibold text-xs text-[var(--accent)]">
                            {sale.transactionId}
                          </div>
                          <div className="text-[11px] text-[#858B95] mt-0.5">
                            {new Date(sale.createdAt).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </div>
                        </td>
                        <td className="py-3.5 pr-3 align-top">
                          <div className="font-medium text-xs">{sale.customerName}</div>
                          {sale.customerPhone && (
                            <div className="inline-flex items-center gap-1 text-[11px] text-[#858B95] mt-0.5">
                              <Phone className="w-3 h-3" />
                              <span>{sale.customerPhone}</span>
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 pr-3 align-top">
                          <div className="text-xs text-[#17191C] dark:text-[#F5F5F5] line-clamp-2 max-w-xs">
                            {sale.items
                              .slice(0, 2)
                              .map((it) => `${it.productName || it.sku} × ${it.quantity}`)
                              .join(', ')}
                            {sale.items.length > 2 ? ` +${sale.items.length - 2} more` : ''}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedIds((prev) => ({ ...prev, [sale.id]: !prev[sale.id] }))
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline mt-0.5"
                          >
                            <span>
                              {isExpanded
                                ? 'Hide breakdown'
                                : `${sale.items.length} item${sale.items.length === 1 ? '' : 's'} (${totalQty} qty)${historyCount > 0 ? ` · ${historyCount} receipt${historyCount === 1 ? '' : 's'}` : ''}`}
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </button>
                        </td>
                        <td className="py-3.5 pr-3 align-top">
                          <OfflineCollectionBadge status={status} />
                        </td>
                        <td className="py-3.5 pr-3 align-top text-right font-mono-num text-xs font-semibold whitespace-nowrap">
                          {formatCurrency(sale.grandTotal, sym)}
                        </td>
                        <td className="py-3.5 pr-3 align-top text-right font-mono-num text-xs font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                          {formatCurrency(sale.cashReceived, sym)}
                        </td>
                        <td className="py-3.5 pr-3 align-top text-right font-mono-num text-xs font-semibold whitespace-nowrap">
                          {due > 0.01 ? (
                            <span className="text-amber-600 dark:text-amber-400">
                              {formatCurrency(due, sym)}
                            </span>
                          ) : (
                            <span className="text-emerald-600 dark:text-emerald-400">
                              {formatCurrency(0, sym)}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 align-top text-right whitespace-nowrap">
                          {due > 0.01 ? (
                            <button
                              type="button"
                              onClick={() => openCollectModal(sale)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95"
                            >
                              <Banknote className="w-3.5 h-3.5" />
                              <span>Update Due</span>
                            </button>
                          ) : (
                            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                              Settled
                            </span>
                          )}
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-[#F7F8FA]/80 dark:bg-[#101114]/70">
                          <td colSpan={8} className="p-3.5 space-y-3">
                            <div className="rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] overflow-hidden">
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="bg-[#F7F8FA] dark:bg-[#22252B] text-[#858B95] text-left">
                                    <th className="py-2 px-3 font-medium">Product</th>
                                    <th className="py-2 px-3 font-medium">SKU</th>
                                    <th className="py-2 px-3 font-medium text-right">Quantity</th>
                                    <th className="py-2 px-3 font-medium text-right">Selling Price</th>
                                    <th className="py-2 px-3 font-medium text-right">Line Total</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                                  {sale.items.map((it, idx) => (
                                    <tr key={`${sale.id}-${it.productId}-${idx}`}>
                                      <td className="py-2 px-3 font-medium">{it.productName}</td>
                                      <td className="py-2 px-3 font-mono-num text-[#858B95]">{it.sku}</td>
                                      <td className="py-2 px-3 text-right font-mono-num font-semibold">
                                        {it.quantity} {it.unitType || ''}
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

                            {sale.collectionHistory && sale.collectionHistory.length > 0 && (
                              <div className="space-y-1.5">
                                <div className="text-[11px] font-semibold uppercase tracking-wide text-[#858B95]">
                                  Offline Cash Collection Trail
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  {sale.collectionHistory.map((entry) => (
                                    <div
                                      key={entry.id}
                                      className="p-2.5 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] flex items-center justify-between gap-2 text-xs"
                                    >
                                      <div className="min-w-0">
                                        <div className="font-mono-num font-semibold text-[11px] text-[var(--accent)]">
                                          {entry.receiptNumber}
                                        </div>
                                        <div className="text-[11px] text-[#858B95] truncate">
                                          {new Date(entry.createdAt).toLocaleString('en-IN', {
                                            day: '2-digit',
                                            month: 'short',
                                            hour: '2-digit',
                                            minute: '2-digit',
                                          })}
                                          {entry.collectedBy ? ` · ${entry.collectedBy}` : ''}
                                        </div>
                                        {entry.notes && (
                                          <div className="text-[11px] text-[#5B606A] dark:text-[#C4C8D0] truncate">
                                            {entry.notes}
                                          </div>
                                        )}
                                      </div>
                                      <div
                                        className={`font-mono-num font-semibold shrink-0 ${
                                          entry.amount < 0
                                            ? 'text-amber-600 dark:text-amber-400'
                                            : 'text-emerald-600 dark:text-emerald-400'
                                        }`}
                                      >
                                        {entry.amount >= 0 ? '+' : ''}
                                        {formatCurrency(entry.amount, sym)}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {sale.notes && (
                              <p className="text-[11px] text-[#858B95]">
                                <strong>Bill Notes:</strong> {sale.notes}
                              </p>
                            )}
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

      {/* Collect Offline Due Modal */}
      <Modal
        open={Boolean(collectTarget)}
        onClose={() => setCollectTarget(null)}
        title={collectTarget ? `Update Offline Due · ${collectTarget.transactionId}` : 'Update Offline Due'}
        subtitle={
          collectTarget
            ? `${collectTarget.customerName}${collectTarget.customerPhone ? ` · ${collectTarget.customerPhone}` : ''}`
            : undefined
        }
        maxWidth="max-w-md"
      >
        {collectTarget && (
          <form onSubmit={handleConfirmCollection} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[#F7F8FA] dark:bg-[#101114] border border-[#E9EBEF] dark:border-[#30333A] grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-[10px] uppercase text-[#858B95]">Bill Total</div>
                <div className="text-xs font-mono-num font-semibold mt-0.5">
                  {formatCurrency(collectTarget.grandTotal, sym)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-[#858B95]">Paid So Far</div>
                <div className="text-xs font-mono-num font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {formatCurrency(collectTarget.cashReceived, sym)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-[#858B95]">Remaining Due</div>
                <div className="text-xs font-mono-num font-semibold text-amber-600 dark:text-amber-400 mt-0.5">
                  {formatCurrency(modalRemaining, sym)}
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1 gap-2">
                <label htmlFor="offline-collect-amt" className="text-xs font-medium text-[#858B95]">
                  Cash Received ({sym}) *
                </label>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCollectAmount(String(roundMoney(modalTotal / 2)))}
                    className="px-2 py-0.5 rounded-md text-[11px] font-medium border border-[#E9EBEF] dark:border-[#30333A]"
                  >
                    50%
                  </button>
                  <button
                    type="button"
                    onClick={() => setCollectAmount(String(modalTotal))}
                    className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)]"
                  >
                    Full Paid ({formatCurrency(modalTotal, sym)})
                  </button>
                </div>
              </div>
              <input
                id="offline-collect-amt"
                type="number"
                required
                min={0}
                max={modalTotal}
                step="0.01"
                value={collectAmount}
                onChange={(e) => setCollectAmount(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono-num font-semibold rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
              <p className="text-[11px] text-[#858B95] mt-1">
                Edit the total cash received (replaces {formatCurrency(modalPrevReceived, sym)} instead of adding to it).
              </p>
              {Number.isFinite(parsedModalAmount) && parsedModalAmount >= 0 && parsedModalAmount <= modalTotal + 0.01 && Math.abs(modalDelta) > 0.009 && (
                <div className="mt-2 p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-[#101114] border border-[#E9EBEF] dark:border-[#30333A] text-[11.5px] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[#858B95]">
                    Adjustment:{' '}
                    <strong className={`font-mono-num ${modalDelta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                      {modalDelta >= 0 ? '+' : ''}
                      {formatCurrency(modalDelta, sym)}
                    </strong>
                  </span>
                  <span className="text-[#858B95]">
                    New Due:{' '}
                    <strong className="font-mono-num text-[#17191C] dark:text-[#F5F5F5]">
                      {formatCurrency(modalNextDue, sym)}
                    </strong>
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="offline-collect-method" className="block text-xs font-medium text-[#858B95] mb-1">
                  Collection Method
                </label>
                <AnimatedSelect
                  id="offline-collect-method"
                  value={collectMethod}
                  onChange={(e) => setCollectMethod(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                >
                  <option value="Offline Cash Collection">Offline Cash Collection</option>
                  <option value="Cash Counter">Cash Counter</option>
                  <option value="Cash Settlement">Cash Settlement</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </AnimatedSelect>
              </div>
              <div>
                <label htmlFor="offline-collect-by" className="block text-xs font-medium text-[#858B95] mb-1">
                  Collected By
                </label>
                <input
                  id="offline-collect-by"
                  value={collectedBy}
                  onChange={(e) => setCollectedBy(e.target.value)}
                  placeholder="Admin / Staff"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="offline-collect-notes" className="block text-xs font-medium text-[#858B95] mb-1">
                Notes (Optional)
              </label>
              <input
                id="offline-collect-notes"
                value={collectNotes}
                onChange={(e) => setCollectNotes(e.target.value)}
                placeholder="Installment received, balance settled..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCollectTarget(null)}
                className="px-4 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || modalInvalid}
                className="px-5 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] disabled:opacity-45"
              >
                {submitting
                  ? 'Saving...'
                  : Number.isFinite(parsedModalAmount)
                  ? `Save Cash Received (${formatCurrency(parsedModalAmount, sym)})`
                  : 'Save Cash Received'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
