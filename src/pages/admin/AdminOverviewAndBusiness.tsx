import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Bell,
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  MapPin,
  Package,
  Plus,
  RotateCcw,
  ShoppingBag,
  Trash2,
  TrendingUp,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import type { DateRangePreset, Expense, ExpenseCategory, OfflineSale, Order } from '../../types';
import {
  computeCombinedMetrics,
  computeOfflineMetrics,
  computeOnlineMetrics,
  formatCurrency,
  getDateRangeBounds,
  isWithinBounds,
} from '../../utils/accounting';
import { computeInventoryValuation } from '../../utils/inventory';
import { generateFinancialReportPdf } from '../../utils/pdf';
import { summarizeOrderItems } from '../../utils/productCatalog';
import { resolveOrderCoordinates } from '../../utils/mapLocation';
import { OrderDeliveryRouteMap } from '../../components/maps/DetailedMapViews';
import {
  calculateOfflineSaleSummary,
  createDraftLineForProduct,
  pickNextAvailableProduct,
  selectProductOnDraftLine,
  validateAndBuildOfflineSaleItems,
  type OfflineSaleDraftLine,
} from '../../utils/offlineSales';
import {
  DateFilterBar,
  EmptyState,
  Modal,
  SectionHeader,
  StatCard,
  StatusText,
  UserAvatar,
} from '../../components/ui/Primitives';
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
import { OrderProductsPopup } from '../../components/admin/OrderProductsPopup';
import { getChartPalette } from '../../utils/themeColor';
import {
  BentoHeroCard,
  BentoReminderRow,
  BentoTile,
  LiquidReveal,
  LiquidSegmentedControl,
  SemiCircleGauge,
  SplitAmount,
} from '../../components/ui/LiquidBento';
import { AnimatedSelect } from '../../components/ui/AnimatedSelect';
import { handleLandscapeRailWheel } from '../../utils/scrollRail';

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

export function AdminOverview({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const {
    settings,
    users,
    products,
    orders,
    offlineSales,
    expenses,
    auditLogs,
    notifications,
    adminUpdateOrderStatus,
  } = useApp();

  const [preset, setPreset] = useState<DateRangePreset>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null);
  const [productsPopupOrder, setProductsPopupOrder] = useState<Order | null>(null);
  const [mapOrderTarget, setMapOrderTarget] = useState<Order | null>(null);
  const liveProductsPopupOrder = productsPopupOrder
    ? orders.find((o) => o.id === productsPopupOrder.id) ?? productsPopupOrder
    : null;
  const depotCoords = useMemo(
    () => ({ lat: settings.depotLat, lng: settings.depotLng, label: settings.brandName }),
    [settings.depotLat, settings.depotLng, settings.brandName]
  );

  const bounds = useMemo(
    () => getDateRangeBounds(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const combined = useMemo(
    () => computeCombinedMetrics(orders, offlineSales, expenses, bounds),
    [orders, offlineSales, expenses, bounds]
  );

  const inventoryVal = useMemo(() => computeInventoryValuation(products), [products]);
  const shops = useMemo(() => users.filter((u) => u.role !== 'super_admin'), [users]);
  const activeShops = useMemo(() => shops.filter((s) => s.accountStatus === 'active'), [shops]);
  const incomingShopOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.status === 'Pending' || o.status === 'Amendment Requested'
      ),
    [orders]
  );

  const handleQuickOrderAction = async (orderId: string, nextStatus: 'Approved' | 'Rejected') => {
    setProcessingOrderId(orderId);
    try {
      await adminUpdateOrderStatus(
        orderId,
        nextStatus,
        nextStatus === 'Approved' ? 'Approved from Admin Dashboard' : 'Rejected from Admin Dashboard'
      );
    } finally {
      setProcessingOrderId(null);
    }
  };

  // Daily Revenue & Online vs Offline series
  const dailySeries = useMemo(() => {
    const map: Record<string, { day: string; online: number; offline: number; expenses: number }> = {};
    orders
      .filter(
        (o) =>
          ['Approved', 'Delivered', 'Completed'].includes(o.status) &&
          isWithinBounds(o.createdAt, bounds)
      )
      .forEach((o) => {
        const key = o.createdAt.slice(0, 10);
        if (!map[key]) map[key] = { day: key.slice(5), online: 0, offline: 0, expenses: 0 };
        map[key].online += o.grandTotal;
      });

    offlineSales
      .filter((s) => !s.reversed && isWithinBounds(s.createdAt, bounds))
      .forEach((s) => {
        const key = s.createdAt.slice(0, 10);
        if (!map[key]) map[key] = { day: key.slice(5), online: 0, offline: 0, expenses: 0 };
        map[key].offline += s.grandTotal;
      });

    expenses
      .filter((e) => !e.reversed && isWithinBounds(e.createdAt, bounds))
      .forEach((e) => {
        const key = e.createdAt.slice(0, 10);
        if (!map[key]) map[key] = { day: key.slice(5), online: 0, offline: 0, expenses: 0 };
        map[key].expenses += e.amount;
      });

    return Object.entries(map)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => ({ ...v, total: v.online + v.offline }));
  }, [orders, offlineSales, expenses, bounds]);

  // Order status breakdown
  const statusPie = useMemo(() => {
    const counts: Record<string, number> = {};
    orders
      .filter((o) => isWithinBounds(o.createdAt, bounds))
      .forEach((o) => {
        counts[o.status] = (counts[o.status] || 0) + 1;
      });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [orders, bounds]);

  // Sales by product
  const topProducts = useMemo(() => {
    const map: Record<string, { name: string; revenue: number; units: number }> = {};
    orders
      .filter(
        (o) =>
          ['Approved', 'Delivered', 'Completed'].includes(o.status) &&
          isWithinBounds(o.createdAt, bounds)
      )
      .forEach((o) =>
        o.items.forEach((i) => {
          if (!map[i.productId]) map[i.productId] = { name: i.productName.slice(0, 26), revenue: 0, units: 0 };
          map[i.productId].revenue += i.lineTotal;
          map[i.productId].units += i.quantity;
        })
      );
    offlineSales
      .filter((s) => !s.reversed && isWithinBounds(s.createdAt, bounds))
      .forEach((s) =>
        s.items.forEach((i) => {
          if (!map[i.productId]) map[i.productId] = { name: i.productName.slice(0, 26), revenue: 0, units: 0 };
          map[i.productId].revenue += i.lineTotal;
          map[i.productId].units += i.quantity;
        })
      );
    return Object.values(map)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);
  }, [orders, offlineSales, bounds]);

  // Top shops
  const topShops = useMemo(() => {
    const map: Record<string, { shopId: string; name: string; revenue: number; orders: number; outstanding: number }> = {};
    orders
      .filter(
        (o) =>
          ['Approved', 'Delivered', 'Completed'].includes(o.status) &&
          isWithinBounds(o.createdAt, bounds)
      )
      .forEach((o) => {
        if (!map[o.shopId]) map[o.shopId] = { shopId: o.shopId, name: o.shopName, revenue: 0, orders: 0, outstanding: 0 };
        map[o.shopId].revenue += o.grandTotal;
        map[o.shopId].orders += 1;
        map[o.shopId].outstanding += o.outstandingBalance;
      });
    return Object.values(map)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [orders, bounds]);

  const usersByUid = useMemo(() => {
    const map: Record<string, (typeof users)[number]> = {};
    users.forEach((u) => {
      map[u.uid] = u;
    });
    return map;
  }, [users]);

  const sym = settings.currencySymbol;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Executive Overview"
        description="Live accrual revenue, cash collections, receivables, inventory health, and fulfillment activity."
        actions={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                generateFinancialReportPdf(combined, expenses, offlineSales, settings, preset.toUpperCase())
              }
              className="px-4 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Financial PDF</span>
            </button>
          </div>
        }
      />

      {/* Mobile Monochrome Bento Executive Home */}
      <div className="md:hidden space-y-4">
        <div
          data-lenis-prevent
          onWheel={handleLandscapeRailWheel}
          className="landscape-scroll-rail flex items-center flex-nowrap justify-between gap-2 overflow-x-auto max-w-full min-w-0"
        >
          <LiquidSegmentedControl
            value={preset === 'today' || preset === 'last7' || preset === 'thisMonth' || preset === 'all' ? preset : 'all'}
            onChange={(next) => setPreset(next)}
            options={[
              { id: 'all', label: 'All' },
              { id: 'today', label: 'Today' },
              { id: 'last7', label: '7D' },
              { id: 'thisMonth', label: 'Month' },
            ]}
          />
          <button
            type="button"
            onClick={() =>
              generateFinancialReportPdf(combined, expenses, offlineSales, settings, preset.toUpperCase())
            }
            aria-label="Export financial PDF"
            className="w-9 h-9 rounded-full bg-[#F4F5F6] dark:bg-[#17191D] text-[#0B0B0D] dark:text-white flex items-center justify-center shrink-0"
          >
            <Download className="w-4 h-4" />
          </button>
        </div>

        <BentoHeroCard
          eyebrow={`Recognized revenue · ${preset === 'all' ? 'All time' : preset === 'today' ? 'Today' : preset === 'last7' ? 'Last 7 days' : 'This month'}`}
          amount={combined.combinedRevenue}
          currencySymbol={sym}
          hideable
          metaText={`Net profit ${formatCurrency(combined.combinedNetProfit, sym)} · Expenses ${formatCurrency(combined.combinedExpenses, sym)}`}
          secondaryAction={{
            label: 'Manage orders',
            icon: <ShoppingBag className="w-3.5 h-3.5" />,
            onClick: () => onNavigate('orders'),
          }}
          primaryAction={{
            label: 'Add product',
            icon: <Plus className="w-3.5 h-3.5" />,
            onClick: () => onNavigate('products'),
          }}
        />

        <LiquidReveal delay={0.06}>
          <div className="rounded-[26px] bg-[#EAECEF] dark:bg-[#1C1F26] border border-[#DFE3E8] dark:border-white/[0.08] p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-bold tracking-tight text-[#0B0B0D] dark:text-white">
                  Collected
                </h2>
                <p className="text-[11.5px] text-[#7A818D] dark:text-[#9CA3AF]">
                  Online &amp; counter settlements
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-white dark:bg-[#232730] text-[11px] font-semibold font-mono-num text-[#0B0B0D] dark:text-white shadow-[0_2px_6px_rgba(15,23,42,0.06)]">
                {combined.combinedRevenue > 0
                  ? `${Math.min(100, Math.round((combined.combinedCashReceived / combined.combinedRevenue) * 100))}%`
                  : '0%'}
              </span>
            </div>

            <SemiCircleGauge
              primaryValue={combined.combinedCashReceived}
              secondaryValue={combined.combinedOutstanding}
              totalValue={Math.max(combined.combinedRevenue, combined.combinedCashReceived + combined.combinedOutstanding)}
              currencySymbol={sym}
              subtitle={`of ${formatCurrency(Math.max(combined.combinedRevenue, combined.combinedCashReceived + combined.combinedOutstanding), sym)} received`}
            />

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-[18px] bg-white dark:bg-[#21242B] p-3 space-y-1 shadow-[0_2px_8px_rgba(15,23,42,0.04)]">
                <SplitAmount amount={combined.combinedCashReceived} currencySymbol={sym} size="sm" />
                <p className="text-[11px] text-[#7A818D] dark:text-[#9CA3AF] truncate">Cash received</p>
                <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#DBEAFE] dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300">
                  Confirmed
                </span>
              </div>
              <div className="rounded-[18px] bg-white dark:bg-[#21242B] p-3 space-y-1 shadow-[0_2px_8px_rgba(15,23,42,0.04)]">
                <SplitAmount amount={combined.combinedOutstanding} currencySymbol={sym} size="sm" />
                <p className="text-[11px] text-[#7A818D] dark:text-[#9CA3AF] truncate">Receivables</p>
                <span
                  className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                    combined.combinedOutstanding > 0
                      ? 'bg-[#FEF3D1] dark:bg-amber-500/15 text-[#92400E] dark:text-amber-300'
                      : 'bg-[#DCFCE7] dark:bg-emerald-500/15 text-[#166534] dark:text-emerald-300'
                  }`}
                >
                  {combined.online.partialCollectionsCount > 0
                    ? `${combined.online.partialCollectionsCount} partial`
                    : combined.combinedOutstanding > 0
                    ? 'Pending'
                    : 'Clear'}
                </span>
              </div>
            </div>
          </div>
        </LiquidReveal>

        <LiquidReveal delay={0.11}>
          <div className="grid grid-cols-2 gap-2.5">
            <BentoTile
              icon={<ShoppingBag className="w-4 h-4" />}
              title="Orders"
              value={String(combined.online.totalOrders)}
              subtext={`${combined.online.pendingOrders} pending`}
              tag={combined.online.pendingOrders > 0 ? 'Review' : undefined}
              tagTone="accent"
              onClick={() => onNavigate('orders')}
            />
            <BentoTile
              icon={<Building2 className="w-4 h-4" />}
              title="Shops"
              value={String(shops.length)}
              subtext={`${activeShops.length} active`}
              onClick={() => onNavigate('shops')}
            />
            <BentoTile
              icon={<Package className="w-4 h-4" />}
              title="Catalog"
              value={String(products.filter((p) => !p.archived).length)}
              subtext={`${inventoryVal.totalUnitsAvailable} avail`}
              onClick={() => onNavigate('products')}
            />
            <BentoTile
              icon={<AlertTriangle className="w-4 h-4" />}
              title="Low stock"
              value={String(inventoryVal.lowStockProducts.length)}
              subtext={`Val ${formatCurrency(inventoryVal.totalPurchaseValue, sym)}`}
              tag={inventoryVal.lowStockProducts.length > 0 ? 'Alert' : 'OK'}
              tagTone={inventoryVal.lowStockProducts.length > 0 ? 'warning' : 'positive'}
              onClick={() => onNavigate('products')}
            />
          </div>
        </LiquidReveal>

        {incomingShopOrders.length > 0 && (
          <BentoReminderRow
            icon={<Bell className="w-4 h-4" />}
            title={`${incomingShopOrders.length} incoming shop order${incomingShopOrders.length === 1 ? '' : 's'}`}
            subtitle="Tap to review, approve, or manage orders"
            onClick={() => onNavigate('orders')}
          />
        )}
      </div>

      <div className="hidden md:block">
        <DateFilterBar
          preset={preset}
          onPresetChange={setPreset}
          customStart={customStart}
          customEnd={customEnd}
          onCustomStartChange={setCustomStart}
          onCustomEndChange={setCustomEnd}
        />
      </div>

      {/* Desktop Primary KPI Grid */}
      <div className="hidden md:grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          label="Combined Recognized Revenue"
          value={formatCurrency(combined.combinedRevenue, sym)}
          subtext={`Online ${formatCurrency(combined.online.recognizedRevenue, sym)} · Offline ${formatCurrency(combined.offline.recognizedRevenue, sym)}`}
          icon={<TrendingUp className="w-4 h-4" />}
        />
        <StatCard
          label="Total Cash Received"
          value={formatCurrency(combined.combinedCashReceived, sym)}
          subtext={`Cash collected across online & counter`}
          tone="positive"
          icon={<Banknote className="w-4 h-4" />}
        />
        <StatCard
          label="Outstanding Receivables"
          value={formatCurrency(combined.combinedOutstanding, sym)}
          subtext={`${combined.online.partialCollectionsCount} partially settled orders`}
          tone={combined.combinedOutstanding > 0 ? 'warning' : 'neutral'}
          icon={<Wallet className="w-4 h-4" />}
        />
        <StatCard
          label="Net Profit (After COGS & Exp)"
          value={formatCurrency(combined.combinedNetProfit, sym)}
          subtext={`Gross ${formatCurrency(combined.combinedGrossProfit, sym)} · Exp ${formatCurrency(combined.combinedExpenses, sym)}`}
          tone={combined.combinedNetProfit >= 0 ? 'accent' : 'danger'}
          icon={<ArrowUpRight className="w-4 h-4" />}
        />
      </div>

      {/* Desktop Operational KPIs */}
      <div className="hidden md:grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Orders Pipeline"
          value={String(combined.online.totalOrders)}
          subtext={`${combined.online.pendingOrders} pending · ${combined.online.completedOrders} completed · ${combined.online.cancelledOrders} cancelled`}
          icon={<ShoppingBag className="w-4 h-4" />}
        />
        <StatCard
          label="Registered Shops"
          value={String(shops.length)}
          subtext={`${activeShops.length} active retail accounts`}
          icon={<Building2 className="w-4 h-4" />}
        />
        <StatCard
          label="Catalog SKUs"
          value={String(products.filter((p) => !p.archived).length)}
          subtext={`${inventoryVal.totalUnitsAvailable} avail · ${inventoryVal.totalUnitsReserved} reserved`}
          icon={<Package className="w-4 h-4" />}
        />
        <StatCard
          label="Low Stock Alerts"
          value={String(inventoryVal.lowStockProducts.length)}
          subtext={`Stock value ${formatCurrency(inventoryVal.totalPurchaseValue, sym)}`}
          tone={inventoryVal.lowStockProducts.length > 0 ? 'danger' : 'positive'}
          icon={<AlertTriangle className="w-4 h-4" />}
        />
      </div>

      {/* Live Incoming Shop Orders Inbox */}
      <div className="card-shell p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-base font-bold tracking-tight text-[#0B0B0D] dark:text-white">Incoming Shop Orders</h2>
              <span className="font-mono-num text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white dark:bg-[#232730] text-[#0B0B0D] dark:text-white shadow-[0_2px_6px_rgba(15,23,42,0.05)] dark:shadow-none">
                {incomingShopOrders.length} awaiting review
              </span>
            </div>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
              Orders submitted by shops arrive here immediately for approval, rejection, or full order management.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="px-4 py-2 rounded-full text-xs font-semibold bg-white dark:bg-[#232730] text-[#0B0B0D] dark:text-white shadow-[0_2px_6px_rgba(15,23,42,0.06)] dark:shadow-none hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] transition-colors"
          >
            Open Full Orders Queue ({orders.length})
          </button>
        </div>

        {incomingShopOrders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E9EBEF] dark:border-[#30333A] px-4 py-5 text-xs text-[#858B95] flex flex-wrap items-center justify-between gap-3">
            <span>No pending shop orders right now. New shop orders will appear here automatically in real time.</span>
            <span className="font-mono-num text-[#17191C] dark:text-[#F5F5F5] font-medium">
              {orders.length} total orders recorded
            </span>
          </div>
        ) : (
          <div className="space-y-2.5">
            {incomingShopOrders.slice(0, 8).map((ord) => {
              const busy = processingOrderId === ord.id;
              return (
                <div
                  key={ord.id}
                  className="p-4 rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/60 dark:bg-[#22252B]/40 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono-num text-sm font-semibold">{ord.orderNumber}</span>
                      <StatusText status={ord.status} />
                      <span className="text-xs text-[#858B95]">
                        {new Date(ord.createdAt).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="text-sm font-medium flex items-center gap-2">
                      <UserAvatar
                        src={resolveEffectiveAvatarUrl(usersByUid[ord.shopId])}
                        name={ord.shopName}
                        fallbackName={usersByUid[ord.shopId]?.fullName}
                        size="xs"
                      />
                      <span>
                        {ord.shopName}
                        {ord.shopPhone ? <span className="text-xs text-[#858B95] font-normal"> · {ord.shopPhone}</span> : null}
                      </span>
                    </div>
                    {(() => {
                      const ordSummary = summarizeOrderItems(ord.items, 4);
                      return (
                        <div className="pt-1 space-y-0.5">
                          {ordSummary.visibleItems.map((it) => (
                            <div
                              key={it.productId}
                              className="text-xs flex items-baseline gap-2 text-[#17191C] dark:text-[#E5E7EB]"
                            >
                              <span className="font-medium truncate">{it.productName}</span>
                              <span className="font-mono-num text-[#858B95] shrink-0">
                                × {it.quantity} {it.unitType}
                              </span>
                            </div>
                          ))}
                          {ordSummary.hiddenCount > 0 && (
                            <div className="text-[11px] text-[var(--accent)] font-medium">
                              +{ordSummary.hiddenCount} more product{ordSummary.hiddenCount === 1 ? '' : 's'}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    <div className="text-xs text-[#858B95] truncate">
                      Deliver to: {ord.deliveryAddress}
                    </div>
                    {ord.amendmentNote && (
                      <div className="text-xs text-amber-700 dark:text-amber-300 font-medium pt-0.5">
                        Amendment Request: {ord.amendmentNote}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <div className="text-left lg:text-right mr-1">
                      <div className="text-[11px] text-[#858B95] font-mono-num">
                        {ord.items.length} item{ord.items.length === 1 ? '' : 's'} · {summarizeOrderItems(ord.items).totalQuantity} qty
                      </div>
                      <div className="text-base font-semibold font-mono-num">
                        {formatCurrency(ord.grandTotal, sym)}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleQuickOrderAction(ord.id, 'Approved')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{busy ? 'Updating...' : 'Approve'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleQuickOrderAction(ord.id, 'Rejected')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 disabled:opacity-60"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMapOrderTarget(ord)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>Map</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('orders')}
                      className="px-3 py-2 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]"
                    >
                      Details
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 card-shell p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold">Revenue vs Expenditure Trend</h2>
              <p className="text-xs text-[#858B95]">Online, offline, and expense movement over selected range</p>
            </div>
          </div>
          <div className="h-72">
            {dailySeries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-[#858B95]">
                No recognized transactions in selected period.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(133,139,149,0.18)" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#858B95' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#858B95' }} />
                  <Tooltip
                    formatter={(value) => formatCurrency(Number(value ?? 0), sym)}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="online" name="Online Sales" stroke={settings.accentColor || '#2563EB'} fill={settings.accentColor || '#2563EB'} fillOpacity={0.14} strokeWidth={2.2} isAnimationActive animationDuration={700} />
                  <Area type="monotone" dataKey="offline" name="Offline Sales" stroke="#16A34A" fill="#16A34A" fillOpacity={0.12} strokeWidth={2.2} isAnimationActive animationDuration={750} />
                  <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#DC2626" fill="#DC2626" fillOpacity={0.08} strokeWidth={2.2} isAnimationActive animationDuration={800} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="lg:col-span-4 card-shell p-6">
          <h2 className="text-base font-semibold">Order Status Distribution</h2>
          <p className="text-xs text-[#858B95] mb-4">Real-time breakdown of website orders</p>
          <div className="h-72">
            {statusPie.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-[#858B95]">No orders in period</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusPie}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="44%"
                    innerRadius={46}
                    outerRadius={74}
                    paddingAngle={3}
                  >
                    {statusPie.map((entry, index) => (
                      <Cell
                        key={entry.name}
                        fill={getChartPalette(settings.accentColor)[index % 6]}
                      />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Charts Row 2: Top Products & Best Performing Shops */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 card-shell p-6">
          <h2 className="text-base font-semibold">Top Selling Products (Combined)</h2>
          <p className="text-xs text-[#858B95] mb-4">Recognized online + offline revenue by SKU</p>
          <div className="h-64">
            {topProducts.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-[#858B95]">No product sales yet</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topProducts} layout="vertical" margin={{ left: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(133,139,149,0.16)" />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#858B95' }} />
                  <YAxis dataKey="name" type="category" width={140} tick={{ fontSize: 11, fill: '#858B95' }} />
                  <Tooltip formatter={(value) => formatCurrency(Number(value ?? 0), sym)} />
                  <Bar dataKey="revenue" name="Revenue" fill="var(--accent)" radius={[0, 8, 8, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 card-shell p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold">Best-Performing Shops</h2>
                <p className="text-xs text-[#858B95]">By recognized wholesale volume</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('shops')}
                className="text-xs font-semibold text-[var(--accent)] hover:underline"
              >
                View All
              </button>
            </div>
            <div className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
              {topShops.length === 0 ? (
                <p className="text-sm text-[#858B95] py-8 text-center">No recognized shop orders yet.</p>
              ) : (
                topShops.map((shop) => {
                  const shopUser = usersByUid[shop.shopId];
                  return (
                  <div key={shop.shopId} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar
                        src={resolveEffectiveAvatarUrl(shopUser)}
                        name={shop.name}
                        fallbackName={shopUser?.fullName}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{shop.name}</div>
                        <div className="text-xs text-[#858B95]">{shop.orders} confirmed orders</div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold font-mono-num">
                        {formatCurrency(shop.revenue, sym)}
                      </div>
                      <div className="text-xs text-amber-600 dark:text-amber-400 font-mono-num">
                        Due: {formatCurrency(shop.outstanding, sym)}
                      </div>
                    </div>
                  </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Recent Orders & Recent Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 card-shell p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold">Recent Orders</h2>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-semibold text-[var(--accent)] hover:underline"
            >
              Manage Orders
            </button>
          </div>
          <div className="md:hidden space-y-2.5">
            {orders.slice(0, 6).map((o, idx) => {
              const orderShop = usersByUid[o.shopId];
              const summary = summarizeOrderItems(o.items, 2);
              return (
                <ExpandableMobileCard
                  key={`m-ov-${o.id}`}
                  index={idx}
                  leading={
                    <UserAvatar
                      src={resolveEffectiveAvatarUrl(orderShop)}
                      name={o.shopName}
                      fallbackName={orderShop?.fullName}
                      size="sm"
                    />
                  }
                  title={o.shopName}
                  subtitle={o.orderNumber}
                  badge={<StatusText status={o.status} />}
                  primaryValue={formatCurrency(o.grandTotal, sym)}
                  primarySub={o.outstandingBalance > 0.01 ? `Due ${formatCurrency(o.outstandingBalance, sym)}` : 'Paid'}
                  details={[
                    { label: 'Order #', value: <span className="font-mono-num">{o.orderNumber}</span> },
                    { label: 'Due Balance', value: formatCurrency(o.outstandingBalance, sym), align: 'right' },
                    {
                      label: `Products (${summary.totalQuantity} qty)`,
                      fullWidth: true,
                      value: (
                        <div className="space-y-1 font-normal">
                          {summary.visibleItems.map((it) => (
                            <div key={it.productId} className="flex items-center justify-between gap-2 text-[11.5px]">
                              <span className="truncate">{it.productName}</span>
                              <span className="font-mono-num text-[#6B7280] dark:text-[#9CA3AF] shrink-0">
                                ×{it.quantity} {it.unitType}
                              </span>
                            </div>
                          ))}
                          {summary.hiddenCount > 0 && (
                            <div className="text-[11px] text-[#858B95]">+{summary.hiddenCount} more item{summary.hiddenCount === 1 ? '' : 's'}</div>
                          )}
                        </div>
                      ),
                    },
                  ]}
                  actions={
                    <button
                      type="button"
                      onClick={() => setProductsPopupOrder(o)}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--accent)] border border-[var(--accent-border)]"
                    >
                      View Products
                    </button>
                  }
                />
              );
            })}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-[#858B95] border-b border-[#E9EBEF] dark:border-[#30333A]">
                  <th className="pb-2.5 font-medium">Order</th>
                  <th className="pb-2.5 font-medium">Shop</th>
                  <th className="pb-2.5 font-medium">Products & Qty</th>
                  <th className="pb-2.5 font-medium">Status</th>
                  <th className="pb-2.5 font-medium text-right">Total</th>
                  <th className="pb-2.5 font-medium text-right">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                {orders.slice(0, 6).map((o) => {
                  const orderShop = usersByUid[o.shopId];
                  const summary = summarizeOrderItems(o.items, 2);
                  return (
                  <tr key={o.id} className="align-top hover:bg-[#F7F8FA]/60 dark:hover:bg-[#22252B]/40">
                    <td className="py-3 font-mono-num text-xs font-semibold pr-2">{o.orderNumber}</td>
                    <td className="py-3 pr-2">
                      <div className="flex items-center gap-2">
                        <UserAvatar
                          src={resolveEffectiveAvatarUrl(orderShop)}
                          name={o.shopName}
                          fallbackName={orderShop?.fullName}
                          size="xs"
                        />
                        <span className="truncate max-w-[130px]">{o.shopName}</span>
                      </div>
                    </td>
                    <td className="py-2 pr-2 text-xs min-w-[175px]">
                      <button
                        type="button"
                        onClick={() => setProductsPopupOrder(o)}
                        aria-label={`View ordered products and quantities for ${o.orderNumber}`}
                        className="w-full text-left rounded-xl p-1.5 -m-1.5 transition-colors hover:bg-[#F1F3F7] dark:hover:bg-[#262A32] group cursor-pointer space-y-0.5"
                      >
                        {summary.visibleItems.map((it) => (
                          <div key={it.productId} className="flex items-baseline justify-between gap-2">
                            <span className="truncate max-w-[130px] font-medium">{it.productName}</span>
                            <span className="font-mono-num text-[#858B95] whitespace-nowrap shrink-0">
                              ×{it.quantity} {it.unitType}
                            </span>
                          </div>
                        ))}
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#858B95]">
                          <span className="font-mono-num">{summary.totalQuantity} total qty</span>
                          <span className="font-semibold text-[var(--accent)] group-hover:underline whitespace-nowrap">
                            {summary.hiddenCount > 0 ? `+${summary.hiddenCount} more` : 'View all'}
                          </span>
                        </div>
                      </button>
                    </td>
                    <td className="py-3 pr-2">
                      <StatusText status={o.status} />
                    </td>
                    <td className="py-3 text-right font-mono-num pr-2">{formatCurrency(o.grandTotal, sym)}</td>
                    <td className="py-3 text-right font-mono-num text-[#858B95]">
                      {formatCurrency(o.outstandingBalance, sym)}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 card-shell p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Activity & Alerts Feed</h2>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="text-xs font-semibold text-[var(--accent)] hover:underline"
            >
              Notifications ({notifications.filter((n) => !n.read).length})
            </button>
          </div>
          <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
            {auditLogs.slice(0, 8).map((log) => {
              const actor = usersByUid[log.actorUid];
              return (
              <div key={log.id} className="flex items-start gap-2.5 text-xs border-b border-[#E9EBEF] dark:border-[#30333A] pb-2.5 last:border-0">
                <UserAvatar
                  src={resolveEffectiveAvatarUrl(actor)}
                  name={actor?.fullName || log.actorName}
                  fallbackName={actor?.shopName}
                  size="xs"
                  tone={actor?.role === 'super_admin' ? 'accent' : 'neutral'}
                  className="mt-0.5"
                />
                <div className="min-w-0">
                  <div className="font-medium text-[#17191C] dark:text-[#F5F5F5]">{log.details}</div>
                  <div className="text-[#858B95] mt-0.5">
                    {log.actorName} · {new Date(log.createdAt).toLocaleString('en-IN')}
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      </div>
      <OrderProductsPopup
        order={liveProductsPopupOrder}
        shop={liveProductsPopupOrder ? usersByUid[liveProductsPopupOrder.shopId] : undefined}
        products={products}
        currencySymbol={sym}
        depotCoords={depotCoords}
        accentColor={settings.accentColor}
        onClose={() => setProductsPopupOrder(null)}
        onManageOrder={() => onNavigate('orders')}
      />

      <Modal
        open={Boolean(mapOrderTarget)}
        onClose={() => setMapOrderTarget(null)}
        title={mapOrderTarget ? `Delivery Gate & Route · ${mapOrderTarget.orderNumber}` : 'Order Map'}
        subtitle={mapOrderTarget ? `${mapOrderTarget.shopName} · ${mapOrderTarget.deliveryAddress}` : undefined}
        maxWidth="max-w-3xl"
      >
        {mapOrderTarget && (() => {
          const shop = usersByUid[mapOrderTarget.shopId];
          const resolved = resolveOrderCoordinates(mapOrderTarget, shop, depotCoords);
          return (
            <OrderDeliveryRouteMap
              target={{
                lat: resolved.lat,
                lng: resolved.lng,
                label: `${mapOrderTarget.orderNumber} · ${mapOrderTarget.shopName}`,
                subtitle: `${mapOrderTarget.status} · ${formatCurrency(mapOrderTarget.grandTotal, sym)}`,
                address: mapOrderTarget.deliveryAddress,
                pinSource: resolved.source,
              }}
              depot={depotCoords}
              accentColor={settings.accentColor}
              heightClass="h-[380px]"
              defaultShowInfoWindow={true}
            />
          );
        })()}
      </Modal>
    </div>
  );
}

export function OnlineBusinessView({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const { settings, orders, expenses, products, users } = useApp();
  const [preset, setPreset] = useState<DateRangePreset>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [productsPopupOrder, setProductsPopupOrder] = useState<Order | null>(null);
  const liveProductsPopupOrder = productsPopupOrder
    ? orders.find((o) => o.id === productsPopupOrder.id) ?? productsPopupOrder
    : null;

  const bounds = useMemo(() => getDateRangeBounds(preset, customStart, customEnd), [preset, customStart, customEnd]);
  const metrics = useMemo(() => computeOnlineMetrics(orders, expenses, bounds), [orders, expenses, bounds]);
  const sym = settings.currencySymbol;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Online Business"
        description="Website wholesale orders with strict separation between pending requests, recognized revenue, cash collected, and shop receivables."
        actions={
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] hover:opacity-95"
          >
            Open Order Fulfillment Desk
          </button>
        }
      />

      <DateFilterBar
        preset={preset}
        onPresetChange={setPreset}
        customStart={customStart}
        customEnd={customEnd}
        onCustomStartChange={setCustomStart}
        onCustomEndChange={setCustomEnd}
      />

      {/* Mobile Bento KPI Tiles */}
      <LiquidReveal delay={0.04} className="md:hidden space-y-2.5">
        <div className="grid grid-cols-2 gap-2.5">
          <BentoTile
            icon={<TrendingUp className="w-4 h-4" />}
            title="Recognized"
            value={formatCurrency(metrics.recognizedRevenue, sym)}
            subtext={`Excl. ${formatCurrency(metrics.pendingOrderValue, sym)} pending`}
          />
          <BentoTile
            icon={<CheckCircle2 className="w-4 h-4" />}
            title="Completed"
            value={formatCurrency(metrics.completedSales, sym)}
            subtext={`${metrics.completedOrders} delivered`}
          />
          <BentoTile
            icon={<Banknote className="w-4 h-4" />}
            title="Collected"
            value={formatCurrency(metrics.cashReceived, sym)}
            subtext={`${metrics.partialCollectionsCount} partial`}
            tag="Cash"
            tagTone="positive"
          />
          <BentoTile
            icon={<Wallet className="w-4 h-4" />}
            title="Receivables"
            value={formatCurrency(metrics.outstandingReceivables, sym)}
            subtext="Unpaid approved"
            tag={metrics.outstandingReceivables > 0 ? 'Due' : 'OK'}
            tagTone={metrics.outstandingReceivables > 0 ? 'warning' : 'positive'}
          />
          <BentoTile
            icon={<Package className="w-4 h-4" />}
            title="COGS"
            value={formatCurrency(metrics.costOfGoodsSold, sym)}
            subtext="Product cost"
          />
          <BentoTile
            icon={<ArrowDownRight className="w-4 h-4" />}
            title="Expenses"
            value={formatCurrency(metrics.operatingExpenses, sym)}
            subtext="Online delivery"
          />
          <BentoTile
            icon={<ArrowUpRight className="w-4 h-4" />}
            title="Gross Profit"
            value={formatCurrency(metrics.grossProfit, sym)}
            subtext="Before expenses"
            tag={metrics.grossProfit >= 0 ? 'OK' : 'Low'}
            tagTone={metrics.grossProfit >= 0 ? 'positive' : 'warning'}
          />
          <BentoTile
            icon={<TrendingUp className="w-4 h-4" />}
            title="Net Profit"
            value={formatCurrency(metrics.netProfit, sym)}
            subtext="After COGS & exp"
            tag={metrics.netProfit >= 0 ? 'Net' : 'Loss'}
            tagTone={metrics.netProfit >= 0 ? 'accent' : 'warning'}
          />
        </div>
      </LiquidReveal>

      <div className="hidden md:grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Confirmed / Recognized Sales"
          value={formatCurrency(metrics.recognizedRevenue, sym)}
          subtext={`Excludes ${formatCurrency(metrics.pendingOrderValue, sym)} pending`}
        />
        <StatCard
          label="Completed / Delivered Sales"
          value={formatCurrency(metrics.completedSales, sym)}
          subtext={`${metrics.completedOrders} orders delivered or completed`}
        />
        <StatCard
          label="Online Cash Collected"
          value={formatCurrency(metrics.cashReceived, sym)}
          subtext={`${metrics.partialCollectionsCount} partial settlements`}
          tone="positive"
        />
        <StatCard
          label="Online Receivables"
          value={formatCurrency(metrics.outstandingReceivables, sym)}
          subtext="Unpaid balance on approved orders"
          tone="warning"
        />
      </div>

      <div className="hidden md:grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Cost of Goods Sold (COGS)" value={formatCurrency(metrics.costOfGoodsSold, sym)} />
        <StatCard label="Online Delivery Expenses" value={formatCurrency(metrics.operatingExpenses, sym)} />
        <StatCard label="Online Gross Profit" value={formatCurrency(metrics.grossProfit, sym)} tone="positive" />
        <StatCard label="Online Net Profit" value={formatCurrency(metrics.netProfit, sym)} tone="accent" />
      </div>

      <div className="card-shell p-6">
        <h2 className="text-base font-semibold mb-4">Online Order Accounting Breakdown</h2>
        <div className="md:hidden space-y-2.5">
          {orders.map((o, idx) => {
            const summary = summarizeOrderItems(o.items, 3);
            return (
              <ExpandableMobileCard
                key={`m-onl-${o.id}`}
                index={idx}
                title={o.shopName}
                subtitle={o.orderNumber}
                badge={<StatusText status={o.status} />}
                primaryValue={formatCurrency(o.grandTotal, sym)}
                primarySub={o.outstandingBalance > 0.01 ? `Due ${formatCurrency(o.outstandingBalance, sym)}` : 'Paid'}
                details={[
                  { label: 'COGS', value: formatCurrency(o.costOfGoods, sym) },
                  { label: 'Received', value: <span className="text-emerald-600 dark:text-emerald-400">{formatCurrency(o.cashReceived, sym)}</span>, align: 'right' },
                  { label: 'Receivable', value: <span className="text-amber-600 dark:text-amber-400">{formatCurrency(o.outstandingBalance, sym)}</span> },
                  { label: 'Total Qty', value: `${summary.totalQuantity} units`, align: 'right' },
                  {
                    label: 'Products',
                    fullWidth: true,
                    value: (
                      <div className="space-y-1 font-normal">
                        {summary.visibleItems.map((it) => (
                          <div key={it.productId} className="flex items-center justify-between gap-2 text-[11.5px]">
                            <span className="truncate">{it.productName}</span>
                            <span className="font-mono-num shrink-0">×{it.quantity} {it.unitType}</span>
                          </div>
                        ))}
                        {summary.hiddenCount > 0 && (
                          <div className="text-[11px] text-[#858B95]">+{summary.hiddenCount} more item{summary.hiddenCount === 1 ? '' : 's'}</div>
                        )}
                      </div>
                    ),
                  },
                ]}
                actions={
                  <button
                    type="button"
                    onClick={() => setProductsPopupOrder(o)}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--accent)] border border-[var(--accent-border)]"
                  >
                    View Products
                  </button>
                }
              />
            );
          })}
        </div>
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-[#858B95] border-b border-[#E9EBEF] dark:border-[#30333A]">
                <th className="pb-2.5 font-medium">Order #</th>
                <th className="pb-2.5 font-medium">Shop</th>
                <th className="pb-2.5 font-medium">Products & Qty</th>
                <th className="pb-2.5 font-medium">Status</th>
                <th className="pb-2.5 font-medium text-right">Order Value</th>
                <th className="pb-2.5 font-medium text-right">COGS</th>
                <th className="pb-2.5 font-medium text-right">Cash Received</th>
                <th className="pb-2.5 font-medium text-right">Receivable</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
              {orders.map((o) => {
                const summary = summarizeOrderItems(o.items, 2);
                return (
                <tr key={o.id} className="align-top">
                  <td className="py-3 font-mono-num text-xs font-semibold pr-2">{o.orderNumber}</td>
                  <td className="py-3 pr-2">{o.shopName}</td>
                  <td className="py-2 pr-3 text-xs min-w-[200px]">
                    <button
                      type="button"
                      onClick={() => setProductsPopupOrder(o)}
                      aria-label={`View ordered products and quantities for ${o.orderNumber}`}
                      className="w-full text-left rounded-xl p-1.5 -m-1.5 transition-colors hover:bg-[#F1F3F7] dark:hover:bg-[#262A32] group cursor-pointer space-y-0.5"
                    >
                      {summary.visibleItems.map((it) => (
                        <div key={it.productId} className="flex items-baseline justify-between gap-2">
                          <span className="truncate max-w-[150px] font-medium">{it.productName}</span>
                          <span className="font-mono-num text-[#858B95] whitespace-nowrap shrink-0">
                            ×{it.quantity} {it.unitType}
                          </span>
                        </div>
                      ))}
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#858B95]">
                        <span className="font-mono-num">{summary.totalQuantity} total qty</span>
                        <span className="font-semibold text-[var(--accent)] group-hover:underline whitespace-nowrap">
                          {summary.hiddenCount > 0 ? `+${summary.hiddenCount} more` : 'View all'}
                        </span>
                      </div>
                    </button>
                  </td>
                  <td className="py-3 pr-2">
                    <StatusText status={o.status} />
                  </td>
                  <td className="py-3 text-right font-mono-num pr-2">{formatCurrency(o.grandTotal, sym)}</td>
                  <td className="py-3 text-right font-mono-num text-[#858B95] pr-2">{formatCurrency(o.costOfGoods, sym)}</td>
                  <td className="py-3 text-right font-mono-num text-emerald-600 dark:text-emerald-400 pr-2">
                    {formatCurrency(o.cashReceived, sym)}
                  </td>
                  <td className="py-3 text-right font-mono-num text-amber-600 dark:text-amber-400">
                    {formatCurrency(o.outstandingBalance, sym)}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <OrderProductsPopup
        order={liveProductsPopupOrder}
        shop={liveProductsPopupOrder ? users.find((u) => u.uid === liveProductsPopupOrder.shopId) : undefined}
        products={products}
        currencySymbol={sym}
        onClose={() => setProductsPopupOrder(null)}
        onManageOrder={() => onNavigate('orders')}
      />
    </div>
  );
}

export function OfflineBusinessView() {
  const {
    settings,
    products,
    offlineSales,
    expenses,
    createOfflineSale,
    updateOfflineSale,
    reverseOfflineSale,
    deleteOfflineSale,
    createExpense,
    updateExpense,
    reverseExpense,
    deleteExpense,
    notifyToast,
  } = useApp();

  const [saleModalOpen, setSaleModalOpen] = useState(false);
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [editingSale, setEditingSale] = useState<OfflineSale | null>(null);
  const [deleteSaleTarget, setDeleteSaleTarget] = useState<OfflineSale | null>(null);
  const [selectSaleMode, setSelectSaleMode] = useState(false);
  const [selectedSaleIds, setSelectedSaleIds] = useState<Set<string>>(() => clearSelection());
  const [bulkDeleteSales, setBulkDeleteSales] = useState<OfflineSale[] | null>(null);
  const [editingExp, setEditingExp] = useState<Expense | null>(null);
  const [deleteExpTarget, setDeleteExpTarget] = useState<Expense | null>(null);
  const [selectExpMode, setSelectExpMode] = useState(false);
  const [selectedExpIds, setSelectedExpIds] = useState<Set<string>>(() => clearSelection());
  const [bulkDeleteExpenses, setBulkDeleteExpenses] = useState<Expense[] | null>(null);

  const visibleSaleIds = useMemo(() => offlineSales.map((s) => s.id), [offlineSales]);
  const saleSelection = useMemo(
    () => getSelectionState(selectedSaleIds, visibleSaleIds),
    [selectedSaleIds, visibleSaleIds]
  );
  const visibleExpIds = useMemo(() => expenses.map((e) => e.id), [expenses]);
  const expSelection = useMemo(
    () => getSelectionState(selectedExpIds, visibleExpIds),
    [selectedExpIds, visibleExpIds]
  );

  useEffect(() => {
    setSelectedSaleIds((prev) => pruneSelection(prev, visibleSaleIds));
  }, [visibleSaleIds]);

  useEffect(() => {
    setSelectedExpIds((prev) => pruneSelection(prev, visibleExpIds));
  }, [visibleExpIds]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [saleLines, setSaleLines] = useState<OfflineSaleDraftLine[]>([]);
  const [saleDiscount, setSaleDiscount] = useState(0);
  const [saleCash, setSaleCash] = useState(0);
  const [cashManuallyEdited, setCashManuallyEdited] = useState(false);
  const [saleNotes, setSaleNotes] = useState('');
  const [saleError, setSaleError] = useState<string | null>(null);
  const [savingSale, setSavingSale] = useState(false);

  // Expense form
  const [expCategory, setExpCategory] = useState<string>('Fuel');
  const [expAmount, setExpAmount] = useState(0);
  const [expDesc, setExpDesc] = useState('');
  const [expSource, setExpSource] = useState<'online' | 'offline' | 'shared'>('offline');

  const metrics = useMemo(() => computeOfflineMetrics(offlineSales, expenses), [offlineSales, expenses]);
  const sym = settings.currencySymbol;

  const activeProducts = useMemo(
    () => products.filter((p) => !p.archived && p.availableStock > 0),
    [products]
  );

  const saleSummary = useMemo(
    () => calculateOfflineSaleSummary(saleLines, products, saleDiscount, saleCash),
    [saleLines, products, saleDiscount, saleCash]
  );

  const syncAutoCash = (nextLines: OfflineSaleDraftLine[], nextDiscount: number, forceAuto = false) => {
    if (forceAuto || !cashManuallyEdited) {
      const nextSummary = calculateOfflineSaleSummary(nextLines, products, nextDiscount, 0);
      setSaleCash(nextSummary.grandTotal);
    }
  };

  const openNewSaleModal = () => {
    setSaleError(null);
    setCustomerName('');
    setCustomerPhone('');
    setSaleDiscount(0);
    setSaleNotes('');
    setCashManuallyEdited(false);
    if (activeProducts[0]) {
      const initialLine = createDraftLineForProduct(
        activeProducts[0],
        `row-${Date.now()}-0`,
        1
      );
      setSaleLines([initialLine]);
      setSaleCash(initialLine.unitPrice);
    } else {
      setSaleLines([]);
      setSaleCash(0);
    }
    setSaleModalOpen(true);
  };

  const handleAddProductLine = () => {
    const nextProd = pickNextAvailableProduct(activeProducts, saleLines);
    if (!nextProd) return;
    const newLine = createDraftLineForProduct(
      nextProd,
      `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      1
    );
    const nextLines = [...saleLines, newLine];
    setSaleLines(nextLines);
    setSaleError(null);
    syncAutoCash(nextLines, saleDiscount);
  };

  const handleRemoveProductLine = (rowId: string) => {
    if (saleLines.length <= 1) return;
    const nextLines = saleLines.filter((l) => l.rowId !== rowId);
    setSaleLines(nextLines);
    setSaleError(null);
    syncAutoCash(nextLines, saleDiscount);
  };

  const handleProductChange = (rowId: string, productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    const nextLines = saleLines.map((l) =>
      l.rowId === rowId ? selectProductOnDraftLine(l, prod) : l
    );
    setSaleLines(nextLines);
    setSaleError(null);
    syncAutoCash(nextLines, saleDiscount);
  };

  const handleQtyChange = (rowId: string, qty: number) => {
    const safeQty = Math.max(1, Math.floor(Number(qty) || 1));
    const nextLines = saleLines.map((l) =>
      l.rowId === rowId ? { ...l, quantity: safeQty } : l
    );
    setSaleLines(nextLines);
    setSaleError(null);
    syncAutoCash(nextLines, saleDiscount);
  };

  const handlePriceChange = (rowId: string, price: number) => {
    const safePrice = Math.max(0, Number(price) || 0);
    const nextLines = saleLines.map((l) =>
      l.rowId === rowId ? { ...l, unitPrice: safePrice, priceManuallyEdited: true } : l
    );
    setSaleLines(nextLines);
    setSaleError(null);
    syncAutoCash(nextLines, saleDiscount);
  };

  const handleResetLinePrice = (rowId: string) => {
    const nextLines = saleLines.map((l) => {
      if (l.rowId !== rowId) return l;
      const prod = products.find((p) => p.id === l.productId);
      return prod
        ? { ...l, unitPrice: prod.wholesalePrice, priceManuallyEdited: false }
        : l;
    });
    setSaleLines(nextLines);
    syncAutoCash(nextLines, saleDiscount);
  };

  const handleSaveOfflineSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaleError(null);
    if (!customerName.trim()) {
      setSaleError('Please enter a shop or customer name.');
      return;
    }
    const validation = validateAndBuildOfflineSaleItems(saleLines, products);
    if (!validation.valid) {
      setSaleError(validation.error);
      return;
    }

    setSavingSale(true);
    try {
      const ok = await createOfflineSale({
        customerName,
        customerPhone,
        items: validation.items.map((it) => ({
          productId: it.productId,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
        })),
        discount: saleSummary.discount,
        cashReceived: saleSummary.cashReceived,
        paymentMethod:
          saleSummary.outstandingBalance <= 0.01
            ? 'Cash Counter'
            : saleSummary.cashReceived > 0
            ? 'Cash Partial'
            : 'Credit / Due',
        notes: saleNotes,
      });
      if (ok) {
        setSaleModalOpen(false);
        setCustomerName('');
        setCustomerPhone('');
        setSaleLines([]);
        setSaleDiscount(0);
        setSaleCash(0);
        setSaleNotes('');
        setSaleError(null);
      }
    } finally {
      setSavingSale(false);
    }
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expDesc.trim() || expAmount <= 0) return;
    if (editingExp) {
      await updateExpense(editingExp.id, {
        category: expCategory,
        amount: expAmount,
        description: expDesc,
        paymentMethod: editingExp.paymentMethod || 'Cash',
        source: expSource,
      });
    } else {
      await createExpense({
        category: expCategory,
        amount: expAmount,
        description: expDesc,
        paymentMethod: 'Cash',
        source: expSource,
      });
    }
    setExpModalOpen(false);
    setEditingExp(null);
    setExpAmount(0);
    setExpDesc('');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Offline Business"
        description="Counter wholesale sales, walk-in cash bills, and operational expenses with traceable reversal adjustments."
        actions={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={openNewSaleModal}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] hover:opacity-95 inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Record Offline Sale</span>
            </button>
            <button
              type="button"
              onClick={() => setExpModalOpen(true)}
              className="px-4 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] inline-flex items-center gap-1.5"
            >
              <ArrowDownRight className="w-3.5 h-3.5" />
              <span>Log Expense</span>
            </button>
          </div>
        }
      />

      {/* Mobile Bento KPI Tiles */}
      <LiquidReveal delay={0.04} className="md:hidden">
        <div className="grid grid-cols-2 gap-2.5">
          <BentoTile
            icon={<ShoppingBag className="w-4 h-4" />}
            title="Revenue"
            value={formatCurrency(metrics.recognizedRevenue, sym)}
            subtext={`${metrics.salesCount} active bills`}
          />
          <BentoTile
            icon={<Banknote className="w-4 h-4" />}
            title="Cash received"
            value={formatCurrency(metrics.cashReceived, sym)}
            subtext="Counter cash"
            tag="OK"
            tagTone="positive"
          />
          <BentoTile
            icon={<Wallet className="w-4 h-4" />}
            title="Receivables"
            value={formatCurrency(metrics.outstandingReceivables, sym)}
            subtext="Pending dues"
            tag={metrics.outstandingReceivables > 0 ? 'Due' : 'OK'}
            tagTone={metrics.outstandingReceivables > 0 ? 'warning' : 'positive'}
          />
          <BentoTile
            icon={<TrendingUp className="w-4 h-4" />}
            title="Net profit"
            value={formatCurrency(metrics.netProfit, sym)}
            subtext={`Exp ${formatCurrency(metrics.operatingExpenses, sym)}`}
            tag={metrics.netProfit >= 0 ? 'Net' : 'Loss'}
            tagTone={metrics.netProfit >= 0 ? 'accent' : 'warning'}
          />
        </div>
      </LiquidReveal>

      <div className="hidden md:grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Offline Revenue" value={formatCurrency(metrics.recognizedRevenue, sym)} subtext={`${metrics.salesCount} active bills`} />
        <StatCard label="Offline Cash Received" value={formatCurrency(metrics.cashReceived, sym)} tone="positive" />
        <StatCard label="Offline Receivables" value={formatCurrency(metrics.outstandingReceivables, sym)} tone="warning" />
        <StatCard label="Offline Net Profit" value={formatCurrency(metrics.netProfit, sym)} subtext={`COGS ${formatCurrency(metrics.costOfGoodsSold, sym)} · Exp ${formatCurrency(metrics.operatingExpenses, sym)}`} tone="accent" />
      </div>

      {/* Offline Sales Table */}
      <div className="card-shell p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Manual Offline Sales</h2>
          {offlineSales.length > 0 && (
            <div className="flex items-center gap-2">
              <SelectToggleButton
                active={selectSaleMode || saleSelection.count > 0}
                label="Select"
                onToggle={() => {
                  if (selectSaleMode || saleSelection.count > 0) {
                    setSelectSaleMode(false);
                    setSelectedSaleIds(clearSelection());
                  } else {
                    setSelectSaleMode(true);
                  }
                }}
              />
              {(selectSaleMode || saleSelection.count > 0) && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedSaleIds((prev) =>
                      toggleSelectAllVisible(prev, visibleSaleIds)
                    )
                  }
                  className="text-xs font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                >
                  {saleSelection.allVisibleSelected
                    ? 'Deselect all'
                    : `Select all (${visibleSaleIds.length})`}
                </button>
              )}
            </div>
          )}
        </div>
        <BulkActionBar
          compact
          selectedCount={saleSelection.count}
          totalVisibleCount={visibleSaleIds.length}
          allVisibleSelected={saleSelection.allVisibleSelected}
          itemLabel="sale"
          onToggleSelectAll={() =>
            setSelectedSaleIds((prev) => toggleSelectAllVisible(prev, visibleSaleIds))
          }
          onClear={() => setSelectedSaleIds(clearSelection())}
          onDeleteSelected={() => {
            const ids = getSelectedVisibleIds(selectedSaleIds, visibleSaleIds);
            const targets = offlineSales.filter((s) => ids.includes(s.id));
            if (targets.length > 0) setBulkDeleteSales(targets);
          }}
        />
        {offlineSales.length === 0 ? (
          <EmptyState title="No offline sales logged" description="Record counter or warehouse pickup sales here." />
        ) : (
          <>
          <div className="md:hidden space-y-2.5">
            {offlineSales.map((s, idx) => (
              <ExpandableMobileCard
                key={`m-sale-${s.id}`}
                index={idx}
                className={s.reversed ? 'opacity-60' : ''}
                title={s.customerName}
                subtitle={`${s.transactionId} · ${new Date(s.createdAt).toLocaleDateString('en-IN')}`}
                badge={s.reversed ? <span className="text-[10px] font-semibold text-red-500">Reversed</span> : undefined}
                primaryValue={formatCurrency(s.grandTotal, sym)}
                primarySub={s.outstandingBalance > 0.01 ? `Due ${formatCurrency(s.outstandingBalance, sym)}` : 'Paid'}
                details={[
                  { label: 'Cash Recd', value: <span className="text-emerald-600 dark:text-emerald-400">{formatCurrency(s.cashReceived, sym)}</span> },
                  { label: 'Due', value: s.outstandingBalance > 0.01 ? <span className="text-amber-600 dark:text-amber-400">{formatCurrency(s.outstandingBalance, sym)}</span> : 'Paid', align: 'right' },
                  ...(s.customerPhone ? [{ label: 'Phone', value: s.customerPhone, fullWidth: true }] : []),
                  {
                    label: 'Products',
                    fullWidth: true,
                    value: (
                      <div className="flex flex-wrap gap-1.5 font-normal">
                        {s.items.map((i, iIdx) => (
                          <span key={`${s.id}-m-${i.productId}-${iIdx}`} className="px-2 py-0.5 rounded-md text-[11px] bg-[#F7F8FA] dark:bg-[#22252B] border border-[#E9EBEF] dark:border-[#30333A]">
                            <strong>{i.quantity}×</strong> {i.productName || i.sku}
                          </span>
                        ))}
                      </div>
                    ),
                  },
                ]}
                actions={
                  <>
                    {(selectSaleMode || saleSelection.count > 0) && (
                      <SelectionCheckbox
                        size="sm"
                        checked={selectedSaleIds.has(s.id)}
                        ariaLabel={`Select offline sale ${s.transactionId}`}
                        onChange={() =>
                          setSelectedSaleIds((prev) => toggleSelectionId(prev, s.id))
                        }
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSale(s);
                        setCustomerName(s.customerName);
                        setCustomerPhone(s.customerPhone || '');
                        setSaleDiscount(s.discount);
                        setSaleCash(s.cashReceived);
                        setSaleNotes(s.notes || '');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    {!s.reversed && (
                      <button
                        type="button"
                        onClick={() => void reverseOfflineSale(s.id, 'Admin adjustment reversal')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-amber-200 dark:border-amber-500/30 text-amber-600"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reverse
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteSaleTarget(s)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-red-200 dark:border-red-500/30 text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </>
                }
              />
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-[#858B95] border-b border-[#E9EBEF] dark:border-[#30333A]">
                  <th className="pb-2.5 font-medium">TXN ID</th>
                  <th className="pb-2.5 font-medium">Date</th>
                  <th className="pb-2.5 font-medium">Shop / Customer &amp; Products</th>
                  <th className="pb-2.5 font-medium text-right">Total</th>
                  <th className="pb-2.5 font-medium text-right">Cash Recd</th>
                  <th className="pb-2.5 font-medium text-right">Due</th>
                  <th className="pb-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                {offlineSales.map((s) => (
                  <tr key={s.id} className={s.reversed ? 'opacity-50 line-through' : ''}>
                    <td className="py-3 font-mono-num text-xs font-semibold align-top">
                      <div className="flex items-center gap-2">
                        {(selectSaleMode || saleSelection.count > 0) && (
                          <SelectionCheckbox
                            size="sm"
                            checked={selectedSaleIds.has(s.id)}
                            ariaLabel={`Select offline sale ${s.transactionId}`}
                            onChange={() =>
                              setSelectedSaleIds((prev) => toggleSelectionId(prev, s.id))
                            }
                          />
                        )}
                        <span>{s.transactionId}</span>
                      </div>
                    </td>
                    <td className="py-3 text-xs text-[#858B95] align-top whitespace-nowrap">{new Date(s.createdAt).toLocaleDateString('en-IN')}</td>
                    <td className="py-3 align-top">
                      <div className="font-medium flex items-center gap-2 flex-wrap">
                        <span>{s.customerName}</span>
                        {s.customerPhone && (
                          <span className="text-[11px] font-normal text-[#858B95]">{s.customerPhone}</span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {s.items.map((i, idx) => (
                          <span
                            key={`${s.id}-${i.productId}-${idx}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-[#F7F8FA] dark:bg-[#22252B] text-[#5B606A] dark:text-[#C4C8D0] border border-[#E9EBEF] dark:border-[#30333A]"
                          >
                            <span className="font-semibold text-[#17191C] dark:text-white">{i.quantity}×</span>
                            <span>{i.productName || i.sku}</span>
                            <span className="font-mono-num text-[10px] text-[#858B95]">({formatCurrency(i.unitPrice, sym)})</span>
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 text-right font-mono-num align-top">{formatCurrency(s.grandTotal, sym)}</td>
                    <td className="py-3 text-right font-mono-num text-emerald-600 dark:text-emerald-400 align-top">{formatCurrency(s.cashReceived, sym)}</td>
                    <td className="py-3 text-right font-mono-num align-top">
                      {s.outstandingBalance > 0.01 ? (
                        <span className="text-amber-600 dark:text-amber-400 font-semibold">
                          {formatCurrency(s.outstandingBalance, sym)}
                        </span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400 text-xs font-medium">Paid</span>
                      )}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap align-top">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSale(s);
                            setCustomerName(s.customerName);
                            setCustomerPhone(s.customerPhone || '');
                            setSaleDiscount(s.discount);
                            setSaleCash(s.cashReceived);
                            setSaleNotes(s.notes || '');
                          }}
                          aria-label={`Edit offline sale ${s.transactionId}`}
                          title="Edit Offline Sale"
                          className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {!s.reversed && (
                          <button
                            type="button"
                            onClick={() => void reverseOfflineSale(s.id, 'Admin adjustment reversal')}
                            aria-label={`Reverse offline sale ${s.transactionId}`}
                            title="Reverse Sale"
                            className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] text-amber-600 hover:border-amber-500"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteSaleTarget(s)}
                          aria-label={`Delete offline sale ${s.transactionId}`}
                          title="Delete Offline Sale"
                          className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-red-500 text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {/* Expenses Table */}
      <div className="card-shell p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Logged Business Expenses</h2>
          {expenses.length > 0 && (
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
            const targets = expenses.filter((e) => ids.includes(e.id));
            if (targets.length > 0) setBulkDeleteExpenses(targets);
          }}
        />
        <div className="md:hidden space-y-2.5">
          {expenses.map((e, idx) => (
            <ExpandableMobileCard
              key={`m-bexp-${e.id}`}
              index={idx}
              className={e.reversed ? 'opacity-60' : ''}
              title={e.category}
              subtitle={e.transactionId}
              badge={e.reversed ? <span className="text-[10px] font-semibold text-red-500">Reversed</span> : undefined}
              primaryValue={formatCurrency(e.amount, sym)}
              primaryValueClassName="text-red-600 dark:text-red-400"
              primarySub={e.source}
              details={[
                { label: 'Channel', value: <span className="capitalize">{e.source}</span> },
                { label: 'TXN ID', value: <span className="font-mono-num">{e.transactionId}</span>, align: 'right' },
                { label: 'Description', value: e.description || '—', fullWidth: true },
              ]}
              actions={
                <>
                  {(selectExpMode || expSelection.count > 0) && (
                    <SelectionCheckbox
                      size="sm"
                      checked={selectedExpIds.has(e.id)}
                      ariaLabel={`Select expense ${e.transactionId}`}
                      onChange={() =>
                        setSelectedExpIds((prev) => toggleSelectionId(prev, e.id))
                      }
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingExp(e);
                      setExpCategory(e.category);
                      setExpAmount(e.amount);
                      setExpDesc(e.description);
                      setExpSource(e.source);
                      setExpModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A]"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  {!e.reversed && (
                    <button
                      type="button"
                      onClick={() => void reverseExpense(e.id, 'Traceable accounting reversal')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-amber-200 dark:border-amber-500/30 text-amber-600"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reverse
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteExpTarget(e)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-red-200 dark:border-red-500/30 text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </>
              }
            />
          ))}
        </div>
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-[#858B95] border-b border-[#E9EBEF] dark:border-[#30333A]">
                <th className="pb-2.5 font-medium">TXN ID</th>
                <th className="pb-2.5 font-medium">Category</th>
                <th className="pb-2.5 font-medium">Source</th>
                <th className="pb-2.5 font-medium">Description</th>
                <th className="pb-2.5 font-medium text-right">Amount</th>
                <th className="pb-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
              {expenses.map((e) => (
                <tr key={e.id} className={e.reversed ? 'opacity-50 line-through' : ''}>
                  <td className="py-3 font-mono-num text-xs font-semibold">
                    <div className="flex items-center gap-2">
                      {(selectExpMode || expSelection.count > 0) && (
                        <SelectionCheckbox
                          size="sm"
                          checked={selectedExpIds.has(e.id)}
                          ariaLabel={`Select expense ${e.transactionId}`}
                          onChange={() =>
                            setSelectedExpIds((prev) => toggleSelectionId(prev, e.id))
                          }
                        />
                      )}
                      <span>{e.transactionId}</span>
                    </div>
                  </td>
                  <td className="py-3 font-medium">{e.category}</td>
                  <td className="py-3 text-xs capitalize text-[#858B95]">{e.source}</td>
                  <td className="py-3 text-xs text-[#858B95]">{e.description}</td>
                  <td className="py-3 text-right font-mono-num font-semibold text-red-600 dark:text-red-400">
                    {formatCurrency(e.amount, sym)}
                  </td>
                  <td className="py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingExp(e);
                          setExpCategory(e.category);
                          setExpAmount(e.amount);
                          setExpDesc(e.description);
                          setExpSource(e.source);
                          setExpModalOpen(true);
                        }}
                        aria-label={`Edit expense ${e.transactionId}`}
                        title="Edit Expense"
                        className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {!e.reversed && (
                        <button
                          type="button"
                          onClick={() => void reverseExpense(e.id, 'Traceable accounting reversal')}
                          aria-label={`Reverse expense ${e.transactionId}`}
                          title="Reverse Expense"
                          className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] text-amber-600 hover:border-amber-500"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteExpTarget(e)}
                        aria-label={`Delete expense ${e.transactionId}`}
                        title="Delete Expense"
                        className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-red-500 text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Offline Sale Modal (Multi-Product with Auto-Filled Selling Price) */}
      <Modal
        open={saleModalOpen}
        onClose={() => setSaleModalOpen(false)}
        title="Record Offline Wholesale Sale"
        subtitle="Add one or more products — selling prices auto-fill from each product's wholesale rate."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveOfflineSale} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1" htmlFor="off-cust">Shop / Customer Name *</label>
              <input
                id="off-cust"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Al Noor Supermarket"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" htmlFor="off-phone">Phone</label>
              <input
                id="off-phone"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Optional contact number"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              />
            </div>
          </div>

          {/* Multi-Product Rows */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-xs font-semibold">Products &amp; Quantities *</span>
                <span className="ml-2 text-[11px] text-[#858B95]">
                  {saleSummary.lineCount} item{saleSummary.lineCount === 1 ? '' : 's'} · {saleSummary.totalUnits} total qty
                </span>
              </div>
              <button
                type="button"
                disabled={activeProducts.length === 0}
                onClick={handleAddProductLine}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-90 disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Product</span>
              </button>
            </div>

            {activeProducts.length === 0 ? (
              <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300">
                No active in-stock products available. Restock inventory before recording an offline sale.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[290px] overflow-y-auto pr-0.5">
                {saleLines.map((line, index) => {
                  const prod = products.find((p) => p.id === line.productId);
                  const lineTotal = (Number(line.unitPrice) || 0) * Math.max(0, Number(line.quantity) || 0);
                  return (
                    <div
                      key={line.rowId}
                      className="p-3 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/70 dark:bg-[#101114]/70 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-[#858B95]">
                          Product #{index + 1}
                          {prod ? ` · SKU ${prod.sku}` : ''}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono-num font-semibold text-[#17191C] dark:text-white">
                            {formatCurrency(lineTotal, sym)}
                          </span>
                          {saleLines.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveProductLine(line.rowId)}
                              aria-label={`Remove product row ${index + 1}`}
                              className="p-1 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                        <div className="sm:col-span-6">
                          <label
                            htmlFor={`off-prod-${line.rowId}`}
                            className="block text-[11px] font-medium text-[#858B95] mb-1"
                          >
                            Select Product
                          </label>
                          <AnimatedSelect
                            id={`off-prod-${line.rowId}`}
                            value={line.productId}
                            onChange={(e) => handleProductChange(line.rowId, e.target.value)}
                            className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                          >
                            {activeProducts.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.availableStock} {p.unitType} · {formatCurrency(p.wholesalePrice, sym)})
                              </option>
                            ))}
                          </AnimatedSelect>
                        </div>

                        <div className="sm:col-span-2">
                          <label
                            htmlFor={`off-qty-${line.rowId}`}
                            className="block text-[11px] font-medium text-[#858B95] mb-1"
                          >
                            Qty (max {prod?.availableStock ?? 0})
                          </label>
                          <input
                            id={`off-qty-${line.rowId}`}
                            type="number"
                            min={1}
                            max={prod?.availableStock || 999}
                            value={line.quantity}
                            onChange={(e) => handleQtyChange(line.rowId, Number(e.target.value))}
                            className="w-full px-2.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num"
                          />
                        </div>

                        <div className="sm:col-span-4">
                          <div className="flex items-center justify-between mb-1">
                            <label
                              htmlFor={`off-price-${line.rowId}`}
                              className="text-[11px] font-medium text-[#858B95]"
                            >
                              Selling Price ({sym})
                            </label>
                            {line.priceManuallyEdited && prod && (
                              <button
                                type="button"
                                onClick={() => handleResetLinePrice(line.rowId)}
                                className="text-[10px] font-semibold text-[var(--accent)] hover:underline"
                              >
                                Reset ({formatCurrency(prod.wholesalePrice, sym)})
                              </button>
                            )}
                          </div>
                          <input
                            id={`off-price-${line.rowId}`}
                            type="number"
                            min={0}
                            step="0.01"
                            value={line.unitPrice}
                            onChange={(e) => handlePriceChange(line.rowId, Number(e.target.value))}
                            className="w-full px-2.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {saleError && (
            <div className="p-3 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 text-xs text-red-700 dark:text-red-300">
              {saleError}
            </div>
          )}

          {/* Discount, Cash Received & Live Totals */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" htmlFor="off-disc">Discount ({sym})</label>
              <input
                id="off-disc"
                type="number"
                min={0}
                max={saleSummary.subtotal}
                step="0.01"
                value={saleDiscount}
                onChange={(e) => {
                  const nextDisc = Math.max(0, Number(e.target.value) || 0);
                  setSaleDiscount(nextDisc);
                  syncAutoCash(saleLines, nextDisc);
                }}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium" htmlFor="off-cash">Cash Received ({sym})</label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCashManuallyEdited(false);
                      setSaleCash(saleSummary.grandTotal);
                    }}
                    className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    Full
                  </button>
                  <span className="text-[#858B95] text-[10px]">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setCashManuallyEdited(true);
                      setSaleCash(0);
                    }}
                    className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    Due
                  </button>
                </div>
              </div>
              <input
                id="off-cash"
                type="number"
                min={0}
                max={saleSummary.grandTotal}
                step="0.01"
                value={saleCash}
                onChange={(e) => {
                  setCashManuallyEdited(true);
                  setSaleCash(Math.max(0, Number(e.target.value) || 0));
                }}
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num"
              />
            </div>

            <div className="rounded-xl bg-[#F7F8FA] dark:bg-[#22252B] p-3 text-right flex flex-col justify-center">
              <div className="text-[11px] text-[#858B95]">Net Bill / Remaining Due</div>
              <div className="text-sm font-semibold font-mono-num">
                <span>{formatCurrency(saleSummary.grandTotal, sym)}</span>
                <span className="mx-1 text-[#858B95]">/</span>
                <span className={saleSummary.outstandingBalance > 0.01 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}>
                  {formatCurrency(saleSummary.outstandingBalance, sym)}
                </span>
              </div>
            </div>
          </div>

          {saleSummary.outstandingBalance > 0.01 && (
            <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-300">
              Remaining due of <strong className="font-mono-num">{formatCurrency(saleSummary.outstandingBalance, sym)}</strong> will automatically appear in <strong>Payments &amp; Collections → Offline Collections</strong> until collected.
            </div>
          )}

          <div>
            <label className="block text-xs font-medium mb-1" htmlFor="off-notes">Notes</label>
            <input
              id="off-notes"
              value={saleNotes}
              onChange={(e) => setSaleNotes(e.target.value)}
              placeholder="Bill remarks or due date"
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSaleModalOpen(false)}
              className="px-4 py-2 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingSale || saleLines.length === 0 || activeProducts.length === 0}
              className="px-5 py-2 rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] disabled:opacity-45"
            >
              {savingSale ? 'Saving...' : `Save Offline Sale (${saleSummary.lineCount} item${saleSummary.lineCount === 1 ? '' : 's'})`}
            </button>
          </div>
        </form>
      </Modal>

      {/* Log / Edit Expense Modal */}
      <Modal
        open={expModalOpen}
        onClose={() => {
          setExpModalOpen(false);
          setEditingExp(null);
        }}
        title={editingExp ? `Edit Expense ${editingExp.transactionId}` : 'Log Business Expense'}
      >
        <form onSubmit={handleSaveExpense} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1" htmlFor="exp-cat">Category</label>
              <AnimatedSelect id="exp-cat" value={expCategory} onChange={(e) => setExpCategory(e.target.value)} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]">
                {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </AnimatedSelect>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" htmlFor="exp-amt">Amount ({sym}) *</label>
              <input id="exp-amt" type="number" required min={0.01} step="0.01" value={expAmount || ''} onChange={(e) => setExpAmount(Number(e.target.value))} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" htmlFor="exp-src">Accounting Bucket</label>
            <AnimatedSelect id="exp-src" value={expSource} onChange={(e) => setExpSource(e.target.value as 'online' | 'offline' | 'shared')} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]">
              <option value="offline">Offline Business</option>
              <option value="online">Online Delivery</option>
              <option value="shared">Shared Overhead</option>
            </AnimatedSelect>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" htmlFor="exp-desc">Description *</label>
            <input id="exp-desc" required value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="e.g. Diesel refill for morning route" className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setExpModalOpen(false);
                setEditingExp(null);
              }}
              className="px-4 py-2 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A]"
            >
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)]">
              {editingExp ? 'Update Expense' : 'Save Expense'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Offline Sale Modal */}
      <Modal
        open={Boolean(editingSale)}
        onClose={() => setEditingSale(null)}
        title={editingSale ? `Edit Offline Sale ${editingSale.transactionId}` : 'Edit Offline Sale'}
        maxWidth="max-w-md"
      >
        {editingSale && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await updateOfflineSale(editingSale.id, {
                customerName,
                customerPhone,
                discount: saleDiscount,
                cashReceived: saleCash,
                paymentMethod: editingSale.paymentMethod || 'Cash Counter',
                notes: saleNotes,
              });
              setEditingSale(null);
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Customer Name *</label>
                <input required value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Phone</label>
                <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Discount ({sym})</label>
                <input type="number" min={0} step="0.01" value={saleDiscount} onChange={(e) => setSaleDiscount(Number(e.target.value) || 0)} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Cash Received ({sym})</label>
                <input type="number" min={0} step="0.01" value={saleCash} onChange={(e) => setSaleCash(Number(e.target.value) || 0)} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Notes</label>
              <input value={saleNotes} onChange={(e) => setSaleNotes(e.target.value)} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingSale(null)} className="px-4 py-2 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A]">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)]">Save Changes</button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteSaleTarget || bulkDeleteSales)}
        title={
          bulkDeleteSales && bulkDeleteSales.length > 1
            ? 'Delete Selected Offline Sales'
            : 'Delete Offline Sale'
        }
        itemName={
          deleteSaleTarget
            ? `${deleteSaleTarget.transactionId} · ${deleteSaleTarget.customerName}`
            : bulkDeleteSales?.length === 1
              ? `${bulkDeleteSales[0].transactionId} · ${bulkDeleteSales[0].customerName}`
              : undefined
        }
        itemCount={bulkDeleteSales?.length}
        itemPreview={bulkDeleteSales?.map((s) => `${s.transactionId} · ${s.customerName}`)}
        description={
          bulkDeleteSales && bulkDeleteSales.length > 1
            ? 'All selected offline sales will be permanently removed from your revenue and accounting records.'
            : 'This permanently removes this offline sale from your revenue and accounting records.'
        }
        confirmLabel={
          bulkDeleteSales && bulkDeleteSales.length > 1
            ? `Delete ${bulkDeleteSales.length} Sales`
            : 'Delete Permanently'
        }
        onCancel={() => {
          setDeleteSaleTarget(null);
          setBulkDeleteSales(null);
        }}
        onConfirm={async () => {
          if (bulkDeleteSales && bulkDeleteSales.length > 0) {
            const res = await runBulkDelete(
              bulkDeleteSales.map((s) => s.id),
              (id) => deleteOfflineSale(id)
            );
            setSelectedSaleIds(clearSelection());
            setSelectSaleMode(false);
            if (res.failed > 0) {
              notifyToast('error', `Deleted ${res.succeeded}, failed to delete ${res.failed}.`);
            } else {
              notifyToast('success', `Deleted ${res.succeeded} offline sale${res.succeeded === 1 ? '' : 's'}.`);
            }
            return;
          }
          if (deleteSaleTarget) await deleteOfflineSale(deleteSaleTarget.id);
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(deleteExpTarget || bulkDeleteExpenses)}
        title={
          bulkDeleteExpenses && bulkDeleteExpenses.length > 1
            ? 'Delete Selected Business Expenses'
            : 'Delete Business Expense'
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
            ? 'All selected expense records will be permanently removed and your net profit will be recalculated.'
            : 'This permanently removes this expense record and recalculates your net profit.'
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

export function CombinedBusinessView() {
  const { settings, orders, offlineSales, expenses } = useApp();
  const [sourceFilter, setSourceFilter] = useState<'all' | 'online' | 'offline'>('all');
  const [preset, setPreset] = useState<DateRangePreset>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const bounds = useMemo(() => getDateRangeBounds(preset, customStart, customEnd), [preset, customStart, customEnd]);
  const combined = useMemo(
    () => computeCombinedMetrics(orders, offlineSales, expenses, bounds),
    [orders, offlineSales, expenses, bounds]
  );
  const sym = settings.currencySymbol;

  const display = useMemo(() => {
    if (sourceFilter === 'online') {
      return {
        revenue: combined.online.recognizedRevenue,
        cash: combined.online.cashReceived,
        outstanding: combined.online.outstandingReceivables,
        cogs: combined.online.costOfGoodsSold,
        expenses: combined.online.operatingExpenses,
        gross: combined.online.grossProfit,
        net: combined.online.netProfit,
      };
    }
    if (sourceFilter === 'offline') {
      return {
        revenue: combined.offline.recognizedRevenue,
        cash: combined.offline.cashReceived,
        outstanding: combined.offline.outstandingReceivables,
        cogs: combined.offline.costOfGoodsSold,
        expenses: combined.offline.operatingExpenses,
        gross: combined.offline.grossProfit,
        net: combined.offline.netProfit,
      };
    }
    return {
      revenue: combined.combinedRevenue,
      cash: combined.combinedCashReceived,
      outstanding: combined.combinedOutstanding,
      cogs: combined.combinedCogs,
      expenses: combined.combinedExpenses,
      gross: combined.combinedGrossProfit,
      net: combined.combinedNetProfit,
    };
  }, [combined, sourceFilter]);

  const comparisonData = [
    {
      channel: 'Online Wholesale',
      revenue: combined.online.recognizedRevenue,
      cash: combined.online.cashReceived,
      profit: combined.online.netProfit,
    },
    {
      channel: 'Offline Counter',
      revenue: combined.offline.recognizedRevenue,
      cash: combined.offline.cashReceived,
      profit: combined.offline.netProfit,
    },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Combined Business"
        description="Unified online and offline accounting without duplicate transactions. Clearly distinguishes recognized sales from cash collected."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div
              data-lenis-prevent
              onWheel={handleLandscapeRailWheel}
              className="landscape-scroll-rail max-w-full min-w-0 overflow-x-auto -mx-1 px-1"
            >
              <LiquidSegmentedControl<'all' | 'online' | 'offline'>
                value={sourceFilter}
                onChange={setSourceFilter}
                ariaLabel="Combined business channel filter"
                options={[
                  { id: 'all', label: 'Combined' },
                  { id: 'online', label: 'Online' },
                  { id: 'offline', label: 'Offline' },
                ]}
              />
            </div>
            <button
              type="button"
              onClick={() => generateFinancialReportPdf(combined, expenses, offlineSales, settings, `${sourceFilter.toUpperCase()} · ${preset}`)}
              className="px-4 py-2 rounded-full text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5 transition-opacity"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Statement PDF</span>
            </button>
          </div>
        }
      />

      <DateFilterBar
        preset={preset}
        onPresetChange={setPreset}
        customStart={customStart}
        customEnd={customEnd}
        onCustomStartChange={setCustomStart}
        onCustomEndChange={setCustomEnd}
      />

      {/* Mobile Bento KPI Tiles */}
      <LiquidReveal delay={0.04} className="md:hidden">
        <div className="grid grid-cols-2 gap-2.5">
          <BentoTile
            icon={<TrendingUp className="w-4 h-4" />}
            title="Revenue"
            value={formatCurrency(display.revenue, sym)}
            subtext={sourceFilter === 'all' ? 'Online + offline' : `${sourceFilter} only`}
          />
          <BentoTile
            icon={<Banknote className="w-4 h-4" />}
            title="Cash received"
            value={formatCurrency(display.cash, sym)}
            subtext="Actual collected"
            tag="OK"
            tagTone="positive"
          />
          <BentoTile
            icon={<Wallet className="w-4 h-4" />}
            title="Outstanding"
            value={formatCurrency(display.outstanding, sym)}
            subtext="Total due"
            tag={display.outstanding > 0 ? 'Due' : 'OK'}
            tagTone={display.outstanding > 0 ? 'warning' : 'positive'}
          />
          <BentoTile
            icon={<ArrowUpRight className="w-4 h-4" />}
            title="Net profit"
            value={formatCurrency(display.net, sym)}
            subtext={`Exp ${formatCurrency(display.expenses, sym)}`}
            tag={display.net >= 0 ? 'Net' : 'Loss'}
            tagTone={display.net >= 0 ? 'accent' : 'warning'}
          />
        </div>
      </LiquidReveal>

      <div className="hidden md:grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Recognized Revenue" value={formatCurrency(display.revenue, sym)} />
        <StatCard label="Actual Cash Received" value={formatCurrency(display.cash, sym)} tone="positive" />
        <StatCard label="Total Outstanding" value={formatCurrency(display.outstanding, sym)} tone="warning" />
        <StatCard label="Net Profit" value={formatCurrency(display.net, sym)} subtext={`COGS ${formatCurrency(display.cogs, sym)} · Exp ${formatCurrency(display.expenses, sym)}`} tone="accent" />
      </div>

      <div className="card-shell p-6">
        <h2 className="text-base font-semibold mb-4">Online vs Offline Channel Performance</h2>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={comparisonData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(133,139,149,0.18)" />
              <XAxis dataKey="channel" tick={{ fontSize: 12, fill: '#858B95' }} />
              <YAxis tick={{ fontSize: 11, fill: '#858B95' }} />
              <Tooltip formatter={(value) => formatCurrency(Number(value ?? 0), sym)} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="revenue" name="Recognized Revenue" fill={settings.accentColor || '#2563EB'} radius={[8, 8, 0, 0]} />
              <Bar dataKey="cash" name="Cash Collected" fill="#16A34A" radius={[8, 8, 0, 0]} />
              <Bar dataKey="profit" name="Net Profit" fill="#64748B" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
