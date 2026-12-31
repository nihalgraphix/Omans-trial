import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Clock,
  Download,
  PackagePlus,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { exportRowsToCsv, formatCurrency } from '../../utils/accounting';
import {
  computeInventoryForecasts,
  computeProductProfitability,
  computeReceivablesAging,
  type AbcClass,
  type InventoryForecastRow,
  type StockRiskLevel,
} from '../../utils/intelligence';
import { EmptyState, Modal, SectionHeader, StatCard } from '../../components/ui/Primitives';
import { ExpandableMobileCard } from '../../components/ui/ExpandableMobileCard';
import { LiquidSegmentedControl } from '../../components/ui/LiquidBento';
import { LIQUID_SPRING, TAB_PANEL_TRANSITION } from '../../utils/liquidMotion';
import { AnimatedSelect } from '../../components/ui/AnimatedSelect';
import { handleLandscapeRailWheel } from '../../utils/scrollRail';

const RISK_TEXT_CLASS: Record<StockRiskLevel, string> = {
  Critical: 'text-red-600 dark:text-red-400 font-semibold',
  Watch: 'text-amber-600 dark:text-amber-400 font-semibold',
  Healthy: 'text-emerald-600 dark:text-emerald-400 font-medium',
  Overstock: 'text-slate-500 dark:text-slate-400 font-medium',
};

const CREDIT_TEXT_CLASS: Record<string, string> = {
  'Over Limit': 'text-red-600 dark:text-red-400 font-semibold',
  'High Risk': 'text-amber-600 dark:text-amber-400 font-semibold',
  Moderate: 'text-[var(--accent)] font-medium',
  Healthy: 'text-emerald-600 dark:text-emerald-400 font-medium',
};

export function AdminIntelligenceView({
  onOpenLedger,
  onNavigate,
}: {
  onOpenLedger: (shopId: string) => void;
  onNavigate: (tab: string) => void;
}) {
  const {
    settings,
    products,
    orders,
    offlineSales,
    users,
    shopLedgers,
    adjustProductStock,
  } = useApp();

  const sym = settings.currencySymbol;
  const [activeSubTab, setActiveSubTab] = useState<'forecast' | 'aging' | 'profitability'>('forecast');
  const [lookbackDays, setLookbackDays] = useState<number>(30);
  const [targetCoverDays, setTargetCoverDays] = useState<number>(30);
  const [riskFilter, setRiskFilter] = useState<'All' | StockRiskLevel>('All');
  const [abcFilter, setAbcFilter] = useState<'All' | AbcClass>('All');

  // Quick Restock modal
  const [restockRow, setRestockRow] = useState<InventoryForecastRow | null>(null);
  const [restockQty, setRestockQty] = useState<number>(0);
  const [restockNote, setRestockNote] = useState<string>('');
  const [restocking, setRestocking] = useState(false);

  const forecast = useMemo(
    () => computeInventoryForecasts(products, orders, offlineSales, { lookbackDays, targetCoverDays }),
    [products, orders, offlineSales, lookbackDays, targetCoverDays]
  );

  const aging = useMemo(
    () => computeReceivablesAging(orders, users, shopLedgers),
    [orders, users, shopLedgers]
  );

  const profitability = useMemo(
    () => computeProductProfitability(products, orders, offlineSales),
    [products, orders, offlineSales]
  );

  const filteredForecastRows = useMemo(
    () => forecast.rows.filter((r) => riskFilter === 'All' || r.riskLevel === riskFilter),
    [forecast.rows, riskFilter]
  );

  const filteredProfitRows = useMemo(
    () => profitability.filter((r) => abcFilter === 'All' || r.abcClass === abcFilter),
    [profitability, abcFilter]
  );

  const abcCounts = useMemo(
    () => ({
      A: profitability.filter((r) => r.abcClass === 'A').length,
      B: profitability.filter((r) => r.abcClass === 'B').length,
      C: profitability.filter((r) => r.abcClass === 'C').length,
      totalGrossProfit: profitability.reduce((s, r) => s + r.grossProfit, 0),
    }),
    [profitability]
  );

  const handleConfirmRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockRow || restockQty <= 0) return;
    setRestocking(true);
    try {
      await adjustProductStock({
        productId: restockRow.productId,
        type: 'purchase',
        quantity: restockQty,
        note: restockNote.trim() || `Smart reorder replenishment (${targetCoverDays}d cover target)`,
      });
      setRestockRow(null);
      setRestockQty(0);
      setRestockNote('');
    } finally {
      setRestocking(false);
    }
  };

  const handleExportForecastCsv = () => {
    exportRowsToCsv(
      `reorder-forecast-${new Date().toISOString().slice(0, 10)}.csv`,
      ['SKU', 'Product', 'Category', 'Available', 'MinLevel', 'UnitsSoldWindow', 'VelocityPerDay', 'DaysOfCover', 'Risk', 'SuggestedReorderQty', 'EstCost'],
      filteredForecastRows.map((r) => [
        r.sku,
        r.productName,
        r.categoryName,
        r.availableStock,
        r.minStockLevel,
        r.unitsSoldWindow,
        r.dailyVelocity,
        r.daysOfCover ?? 'N/A',
        r.riskLevel,
        r.suggestedReorderQty,
        r.estimatedReorderCost,
      ])
    );
  };

  const handleExportProfitCsv = () => {
    exportRowsToCsv(
      `sku-profitability-abc-${new Date().toISOString().slice(0, 10)}.csv`,
      ['ABC', 'SKU', 'Product', 'Category', 'UnitsSold', 'Revenue', 'COGS', 'GrossProfit', 'MarginPct', 'SellThroughPct'],
      filteredProfitRows.map((r) => [
        r.abcClass,
        r.sku,
        r.productName,
        r.categoryName,
        r.unitsSold,
        r.revenue,
        r.cogs,
        r.grossProfit,
        r.marginPct,
        r.sellThroughPct,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Business Intelligence & Forecasting"
        description="Live demand velocity, stockout forecasting, receivables aging, credit utilization, and ABC SKU profitability derived from real ledger and sales data."
        actions={
          <div className="max-w-full overflow-x-auto no-scrollbar">
            <LiquidSegmentedControl<'forecast' | 'aging' | 'profitability'>
              value={activeSubTab}
              onChange={setActiveSubTab}
              ariaLabel="Intelligence report section"
              options={[
                { id: 'forecast', label: 'Reorder Forecast' },
                { id: 'aging', label: 'Receivables Aging' },
                { id: 'profitability', label: 'ABC Profitability' },
              ]}
            />
          </div>
        }
      />

      <AnimatePresence mode="wait">
        <motion.div
          key={activeSubTab}
          initial={TAB_PANEL_TRANSITION.initial}
          animate={TAB_PANEL_TRANSITION.animate}
          exit={TAB_PANEL_TRANSITION.exit}
        >
      {activeSubTab === 'forecast' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <StatCard
              label="Critical Stockout Risk"
              value={String(forecast.criticalCount)}
              subtext="≤ 7 days cover or below min"
              tone={forecast.criticalCount > 0 ? 'danger' : 'positive'}
              icon={<AlertTriangle className="w-4 h-4" />}
            />
            <StatCard
              label="Watchlist SKUs"
              value={String(forecast.watchCount)}
              subtext="8–15 days estimated cover"
              tone={forecast.watchCount > 0 ? 'warning' : 'positive'}
              icon={<Clock className="w-4 h-4" />}
            />
            <StatCard
              label="Suggested Replenishment"
              value={`${forecast.totalSuggestedUnits} units`}
              subtext={`Target ${targetCoverDays}-day stock cover`}
              tone="accent"
              icon={<PackagePlus className="w-4 h-4" />}
            />
            <StatCard
              label="Est. Restock Budget"
              value={formatCurrency(forecast.totalSuggestedCost, sym)}
              subtext={`Based on ${lookbackDays}d sales velocity`}
              icon={<TrendingUp className="w-4 h-4" />}
            />
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
            <div
              data-lenis-prevent
              onWheel={handleLandscapeRailWheel}
              className="landscape-scroll-rail flex items-center flex-nowrap overflow-x-auto max-w-full min-w-0 p-1 rounded-full bg-[#EFEFF2] dark:bg-[#1E2128] gap-0.5"
            >
              {(['All', 'Critical', 'Watch', 'Healthy', 'Overstock'] as const).map((lvl) => {
                const isActive = riskFilter === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setRiskFilter(lvl)}
                    className={`relative snap-start shrink-0 px-3.5 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap transition-colors duration-200 ${
                      isActive
                        ? 'text-[var(--accent-foreground)]'
                        : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#17191C] dark:hover:text-white'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="intel-risk-pill"
                        transition={LIQUID_SPRING}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-full bg-[var(--accent)] shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{lvl}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <AnimatedSelect
                aria-label="Velocity lookback window"
                value={lookbackDays}
                onChange={(e) => setLookbackDays(Number(e.target.value))}
                className="px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              >
                <option value={14}>Lookback: 14 Days</option>
                <option value={30}>Lookback: 30 Days</option>
                <option value={60}>Lookback: 60 Days</option>
              </AnimatedSelect>
              <AnimatedSelect
                aria-label="Target stock cover days"
                value={targetCoverDays}
                onChange={(e) => setTargetCoverDays(Number(e.target.value))}
                className="px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              >
                <option value={15}>Target: 15d Cover</option>
                <option value={30}>Target: 30d Cover</option>
                <option value={45}>Target: 45d Cover</option>
              </AnimatedSelect>
              <button
                type="button"
                onClick={handleExportForecastCsv}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Plan CSV</span>
              </button>
            </div>
          </div>

          <div className="card-shell overflow-hidden">
            {filteredForecastRows.length === 0 ? (
              <EmptyState
                title="No SKUs in this risk category"
                description="Add products or adjust your filter to review demand velocity and replenishment suggestions."
              />
            ) : (
              <>
              <div className="md:hidden p-3 space-y-2.5">
                {filteredForecastRows.map((row, idx) => (
                  <ExpandableMobileCard
                    key={`m-fc-${row.productId}`}
                    index={idx}
                    title={row.productName}
                    subtitle={`${row.sku} · Avail ${row.availableStock}`}
                    badge={<span className={`text-[10.5px] ${RISK_TEXT_CLASS[row.riskLevel]}`}>{row.riskLevel}</span>}
                    primaryValue={row.daysOfCover !== null ? `${row.daysOfCover}d` : '—'}
                    primarySub="Cover"
                    details={[
                      { label: 'Available', value: `${row.availableStock}${row.reservedStock > 0 ? ` (${row.reservedStock}r)` : ''}` },
                      { label: `${lookbackDays}d Sold`, value: String(row.unitsSoldWindow), align: 'right' },
                      { label: 'Velocity / Day', value: row.dailyVelocity.toFixed(2) },
                      { label: 'Min Stock', value: String(row.minStockLevel), align: 'right' },
                      ...(row.suggestedReorderQty > 0
                        ? [{ label: 'Suggested Reorder', value: <span className="text-[var(--accent)]">+{row.suggestedReorderQty} ({formatCurrency(row.estimatedReorderCost, sym)})</span>, fullWidth: true }]
                        : []),
                    ]}
                    actions={
                      <button
                        type="button"
                        onClick={() => {
                          setRestockRow(row);
                          setRestockQty(Math.max(row.suggestedReorderQty, row.minStockLevel, 10));
                          setRestockNote(`Smart reorder replenishment (${targetCoverDays}d target)`);
                        }}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)]"
                      >
                        Restock
                      </button>
                    }
                  />
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-[#858B95] border-b border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/70 dark:bg-[#22252B]/40">
                      <th className="py-3 px-4 font-medium">SKU / Product</th>
                      <th className="py-3 px-4 font-medium text-right">Available</th>
                      <th className="py-3 px-4 font-medium text-right">{lookbackDays}d Sold</th>
                      <th className="py-3 px-4 font-medium text-right">Velocity/Day</th>
                      <th className="py-3 px-4 font-medium text-right">Days Cover</th>
                      <th className="py-3 px-4 font-medium">Risk</th>
                      <th className="py-3 px-4 font-medium text-right">Suggested Qty</th>
                      <th className="py-3 px-4 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                    {filteredForecastRows.map((row) => (
                      <tr key={row.productId} className="hover:bg-[#F7F8FA]/60 dark:hover:bg-[#22252B]/30">
                        <td className="py-3 px-4">
                          <div className="font-medium">{row.productName}</div>
                          <div className="text-xs text-[#858B95] font-mono-num">
                            {row.sku} · {row.categoryName} · Min {row.minStockLevel}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-semibold">
                          {row.availableStock}
                          {row.reservedStock > 0 && (
                            <span className="text-xs font-normal text-[#858B95]"> ({row.reservedStock}r)</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num">{row.unitsSoldWindow}</td>
                        <td className="py-3 px-4 text-right font-mono-num">{row.dailyVelocity.toFixed(2)}</td>
                        <td className="py-3 px-4 text-right font-mono-num">
                          {row.daysOfCover !== null ? `${row.daysOfCover}d` : '—'}
                        </td>
                        <td className={`py-3 px-4 text-xs ${RISK_TEXT_CLASS[row.riskLevel]}`}>
                          {row.riskLevel}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num">
                          {row.suggestedReorderQty > 0 ? (
                            <div>
                              <span className="font-semibold text-[var(--accent)]">+{row.suggestedReorderQty}</span>
                              <div className="text-[11px] text-[#858B95]">
                                {formatCurrency(row.estimatedReorderCost, sym)}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[#858B95]">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setRestockRow(row);
                              setRestockQty(Math.max(row.suggestedReorderQty, row.minStockLevel, 10));
                              setRestockNote(`Smart reorder replenishment (${targetCoverDays}d target)`);
                            }}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)] whitespace-nowrap"
                          >
                            Restock
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </div>
        </div>
      )}

      {activeSubTab === 'aging' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <StatCard
              label="Total Open Receivables"
              value={formatCurrency(aging.totalReceivables, sym)}
              subtext="Recognized unpaid order balances"
              tone="warning"
            />
            <StatCard
              label="Overdue 15+ Days"
              value={formatCurrency(aging.totalOverdue15Plus, sym)}
              subtext="Priority cash follow-up"
              tone={aging.totalOverdue15Plus > 0 ? 'danger' : 'positive'}
              icon={<ShieldAlert className="w-4 h-4" />}
            />
            <StatCard
              label="Collection Efficiency"
              value={`${aging.collectionEfficiencyPct}%`}
              subtext="Cash collected vs. total billed"
              tone={aging.collectionEfficiencyPct >= 80 ? 'positive' : 'warning'}
            />
            <StatCard
              label="Over Credit Limit Shops"
              value={String(aging.overLimitShopsCount)}
              subtext="Exceeding assigned credit ceiling"
              tone={aging.overLimitShopsCount > 0 ? 'danger' : 'positive'}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 card-shell p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold">Receivables Aging Distribution</h2>
                <p className="text-xs text-[#858B95] mt-0.5">Unpaid wholesale balances grouped by invoice age</p>
              </div>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={aging.buckets}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E9EBEF" opacity={0.4} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val) => formatCurrency(Number(val ?? 0), sym)} />
                    <Bar dataKey="amount" radius={[8, 8, 0, 0]}>
                      {aging.buckets.map((b, idx) => (
                        <Cell
                          key={b.key}
                          fill={['#10B981', settings.accentColor || '#2563EB', '#D97706', '#DC2626'][idx % 4]}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs pt-2 border-t border-[#E9EBEF] dark:border-[#30333A]">
                {aging.buckets.map((b) => (
                  <div key={b.key} className="flex items-center justify-between">
                    <span className="text-[#858B95]">{b.label}</span>
                    <span className="font-mono-num font-semibold">
                      {formatCurrency(b.amount, sym)} ({b.orderCount})
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7 card-shell overflow-hidden">
              <div className="p-4 border-b border-[#E9EBEF] dark:border-[#30333A] flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold">Shop Credit Utilization & Risk Matrix</h2>
                  <p className="text-xs text-[#858B95]">Live outstanding balance vs. assigned trade credit limit</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('payments')}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline inline-flex items-center gap-1"
                >
                  <span>Record Cash</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {aging.shopRisks.length === 0 ? (
                <EmptyState
                  title="No registered shops yet"
                  description="Once wholesale shops sign in and place orders, their credit utilization appears here."
                />
              ) : (
                <>
                <div className="md:hidden p-3 space-y-2.5">
                  {aging.shopRisks.map((sr, idx) => {
                    const pctBar = Math.min(100, sr.creditUtilizationPct);
                    const barTone =
                      sr.riskTier === 'Over Limit'
                        ? 'bg-red-600'
                        : sr.riskTier === 'High Risk'
                        ? 'bg-amber-500'
                        : 'bg-emerald-500';
                    return (
                      <ExpandableMobileCard
                        key={`m-ag-${sr.shopId}`}
                        index={idx}
                        title={sr.shopName}
                        subtitle={sr.businessTitle}
                        badge={<span className={`text-[10.5px] ${CREDIT_TEXT_CLASS[sr.riskTier]}`}>{sr.riskTier}</span>}
                        primaryValue={formatCurrency(sr.outstandingBalance, sym)}
                        primarySub={`${sr.creditUtilizationPct}% used`}
                        details={[
                          { label: '15d+ Overdue', value: sr.overdue15Plus > 0 ? <span className="text-red-600 dark:text-red-400">{formatCurrency(sr.overdue15Plus, sym)}</span> : '—' },
                          { label: 'Credit Limit', value: sr.creditLimit > 0 ? formatCurrency(sr.creditLimit, sym) : 'COD', align: 'right' },
                          {
                            label: 'Credit Usage',
                            fullWidth: true,
                            value: (
                              <div className="w-full h-1.5 rounded-full bg-[#E9EBEF] dark:bg-[#30333A] overflow-hidden mt-1">
                                <div className={`h-full rounded-full ${barTone}`} style={{ width: `${pctBar}%` }} />
                              </div>
                            ),
                          },
                        ]}
                        actions={
                          <button
                            type="button"
                            onClick={() => onOpenLedger(sr.shopId)}
                            className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] text-[var(--accent)]"
                          >
                            Open Ledger
                          </button>
                        }
                      />
                    );
                  })}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-[#858B95] border-b border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/70 dark:bg-[#22252B]/40">
                        <th className="py-2.5 px-4 font-medium">Shop</th>
                        <th className="py-2.5 px-4 font-medium text-right">Outstanding</th>
                        <th className="py-2.5 px-4 font-medium text-right">15d+ Overdue</th>
                        <th className="py-2.5 px-4 font-medium">Credit Usage</th>
                        <th className="py-2.5 px-4 font-medium">Risk</th>
                        <th className="py-2.5 px-4 font-medium text-right">Ledger</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                      {aging.shopRisks.map((sr) => {
                        const pctBar = Math.min(100, sr.creditUtilizationPct);
                        const barTone =
                          sr.riskTier === 'Over Limit'
                            ? 'bg-red-600'
                            : sr.riskTier === 'High Risk'
                            ? 'bg-amber-500'
                            : 'bg-emerald-500';
                        return (
                          <tr key={sr.shopId} className="hover:bg-[#F7F8FA]/60 dark:hover:bg-[#22252B]/30">
                            <td className="py-3 px-4">
                              <div className="font-semibold text-[#17191C] dark:text-[#F5F5F5]">{sr.shopName}</div>
                              <div className="text-[11px] text-[#858B95]">{sr.businessTitle}</div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num font-semibold">
                              {formatCurrency(sr.outstandingBalance, sym)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num text-red-600 dark:text-red-400">
                              {sr.overdue15Plus > 0 ? formatCurrency(sr.overdue15Plus, sym) : '—'}
                            </td>
                            <td className="py-3 px-4 min-w-[130px]">
                              <div className="flex items-center justify-between font-mono-num text-[11px] mb-1">
                                <span>{sr.creditUtilizationPct}%</span>
                                <span className="text-[#858B95]">
                                  / {sr.creditLimit > 0 ? formatCurrency(sr.creditLimit, sym) : 'COD'}
                                </span>
                              </div>
                              <div className="w-full h-1.5 rounded-full bg-[#E9EBEF] dark:bg-[#30333A] overflow-hidden">
                                <div className={`h-full rounded-full ${barTone}`} style={{ width: `${pctBar}%` }} />
                              </div>
                            </td>
                            <td className={`py-3 px-4 ${CREDIT_TEXT_CLASS[sr.riskTier]}`}>{sr.riskTier}</td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => onOpenLedger(sr.shopId)}
                                className="px-2.5 py-1 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)] font-medium"
                              >
                                Ledger
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {activeSubTab === 'profitability' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <StatCard
              label="Class A Core SKUs"
              value={String(abcCounts.A)}
              subtext="Driving top 80% of revenue"
              tone="positive"
              icon={<BarChart3 className="w-4 h-4" />}
            />
            <StatCard
              label="Class B Growth SKUs"
              value={String(abcCounts.B)}
              subtext="Contributing next 15% revenue"
              tone="accent"
            />
            <StatCard
              label="Class C Long-Tail SKUs"
              value={String(abcCounts.C)}
              subtext="Bottom 5% or zero-sales SKUs"
            />
            <StatCard
              label="Realized SKU Gross Profit"
              value={formatCurrency(abcCounts.totalGrossProfit, sym)}
              subtext="Combined online + offline margin"
              tone="positive"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <LiquidSegmentedControl<'All' | 'A' | 'B' | 'C'>
              value={abcFilter}
              onChange={setAbcFilter}
              size="sm"
              ariaLabel="ABC class filter"
              options={[
                { id: 'All', label: 'All Classes' },
                { id: 'A', label: 'Class A' },
                { id: 'B', label: 'Class B' },
                { id: 'C', label: 'Class C' },
              ]}
            />
            <button
              type="button"
              onClick={handleExportProfitCsv}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Margin Matrix CSV</span>
            </button>
          </div>

          <div className="card-shell overflow-hidden">
            {filteredProfitRows.length === 0 ? (
              <EmptyState title="No products to analyze" description="Add products and record sales to see ABC classification and margins." />
            ) : (
              <>
              <div className="md:hidden p-3 space-y-2.5">
                {filteredProfitRows.map((row, idx) => (
                  <ExpandableMobileCard
                    key={`m-pf-${row.productId}`}
                    index={idx}
                    title={row.productName}
                    subtitle={row.sku}
                    badge={
                      <span
                        className={`text-[10.5px] font-bold ${
                          row.abcClass === 'A'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : row.abcClass === 'B'
                            ? 'text-[var(--accent)]'
                            : 'text-[#858B95]'
                        }`}
                      >
                        Class {row.abcClass}
                      </span>
                    }
                    primaryValue={formatCurrency(row.grossProfit, sym)}
                    primaryValueClassName="text-emerald-600 dark:text-emerald-400"
                    primarySub={`${row.marginPct}% margin`}
                    details={[
                      { label: 'Revenue', value: formatCurrency(row.revenue, sym) },
                      { label: 'Units Sold', value: String(row.unitsSold), align: 'right' },
                      { label: 'Sell-Through', value: `${row.sellThroughPct}%` },
                      { label: 'Category', value: row.categoryName, align: 'right' },
                    ]}
                  />
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-[#858B95] border-b border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/70 dark:bg-[#22252B]/40">
                      <th className="py-3 px-4 font-medium">Class</th>
                      <th className="py-3 px-4 font-medium">SKU / Product</th>
                      <th className="py-3 px-4 font-medium text-right">Units Sold</th>
                      <th className="py-3 px-4 font-medium text-right">Revenue</th>
                      <th className="py-3 px-4 font-medium text-right">Gross Profit</th>
                      <th className="py-3 px-4 font-medium text-right">Margin %</th>
                      <th className="py-3 px-4 font-medium text-right">Sell-Through</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                    {filteredProfitRows.map((row) => (
                      <tr key={row.productId} className="hover:bg-[#F7F8FA]/60 dark:hover:bg-[#22252B]/30">
                        <td className="py-3 px-4 font-mono-num text-xs font-bold">
                          <span
                            className={
                              row.abcClass === 'A'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : row.abcClass === 'B'
                                ? 'text-[var(--accent)]'
                                : 'text-[#858B95]'
                            }
                          >
                            Class {row.abcClass}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium">{row.productName}</div>
                          <div className="text-xs text-[#858B95] font-mono-num">
                            {row.sku} · {row.categoryName}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num">{row.unitsSold}</td>
                        <td className="py-3 px-4 text-right font-mono-num font-medium">
                          {formatCurrency(row.revenue, sym)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-semibold text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(row.grossProfit, sym)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num">{row.marginPct}%</td>
                        <td className="py-3 px-4 text-right font-mono-num text-xs text-[#858B95]">
                          {row.sellThroughPct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </div>
        </div>
      )}
        </motion.div>
      </AnimatePresence>

      {/* Quick Restock Modal */}
      <Modal
        open={Boolean(restockRow)}
        onClose={() => setRestockRow(null)}
        title={restockRow ? `Quick Restock · ${restockRow.sku}` : 'Quick Restock'}
        subtitle={restockRow ? `${restockRow.productName} (Current Stock: ${restockRow.availableStock})` : ''}
        maxWidth="max-w-md"
      >
        {restockRow && (
          <form onSubmit={handleConfirmRestock} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[#F7F8FA] dark:bg-[#22252B] text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-[#858B95]">Daily Velocity:</span>
                <span className="font-mono-num font-semibold">{restockRow.dailyVelocity.toFixed(2)} units/day</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#858B95]">Unit Purchase Cost:</span>
                <span className="font-mono-num">{formatCurrency(restockRow.purchaseCost, sym)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#858B95]">Estimated Batch Cost:</span>
                <span className="font-mono-num font-semibold text-[var(--accent)]">
                  {formatCurrency(restockQty * restockRow.purchaseCost, sym)}
                </span>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" htmlFor="bi-restock-qty">
                Replenishment Quantity ({restockRow.unitType}) *
              </label>
              <input
                id="bi-restock-qty"
                type="number"
                required
                min={1}
                value={restockQty}
                onChange={(e) => setRestockQty(Number(e.target.value))}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" htmlFor="bi-restock-note">
                Audit Note
              </label>
              <input
                id="bi-restock-note"
                value={restockNote}
                onChange={(e) => setRestockNote(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRestockRow(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={restocking}
                className="px-5 py-2 rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] disabled:opacity-50"
              >
                {restocking ? 'Updating Stock...' : 'Add Stock Now'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
