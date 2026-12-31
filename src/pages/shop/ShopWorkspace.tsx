import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AnimatedSelect } from '../../components/ui/AnimatedSelect';
import { buildCartQuantitySignature, computeStaggerDelay, LIQUID_EASE, LIQUID_GLASS_SPRING, LIQUID_SPRING, LIQUID_THUMB_SPRING } from '../../utils/liquidMotion';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Award,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock,
  Download,
  Edit3,
  FolderKanban,
  Lock,
  MapPin,
  Megaphone,
  MessageSquare,
  Minus,
  Package,
  Plus,
  Printer,
  RefreshCw,
  ShoppingCart,
  Trash2,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { ROLE_CONFIGS, type Order, type OrderStatus, type SavedShoppingList } from '../../types';
import { formatCurrency } from '../../utils/accounting';
import { handleLandscapeRailWheel } from '../../utils/scrollRail';
import { computeShopPendingDuesSummary } from '../../utils/shopDues';
import {
  buildOrderLineItems,
  canShopEditOrCancelOrder,
  canShopRequestAmendment,
  getEffectiveWholesalePrice,
  isStorefrontStockEnforced,
  MAX_UNRESTRICTED_ORDER_QTY,
} from '../../utils/inventory';
import { resolveOrderCoordinates } from '../../utils/mapLocation';
import { DeliveryLocationPicker } from '../../components/maps/GoogleMapsWidgets';
import { OrderDeliveryRouteMap } from '../../components/maps/DetailedMapViews';
import { generateOrderInvoicePdf } from '../../utils/pdf';
import { CategoryIcon, EmptyState, Modal, ProductImage, SectionHeader, StatCard, StatusText } from '../../components/ui/Primitives';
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
import { HeroSlider } from '../../components/shop/HeroSlider';
import { StockWarningBadge } from '../../components/admin/LowStockAlertControls';
import { evaluateProductStockStatus, normalizeLowStockConfig } from '../../utils/lowStockAlerts';
import { ProductShareButtons } from '../../components/shop/ProductShareButtons';
import { emitFlyingCartItem } from '../../utils/flyingCart';
import {
  BentoDashedButton,
  BentoHeroCard,
  BentoReminderRow,
  BentoTile,
  LiquidReveal,
  SemiCircleGauge,
  SplitAmount,
} from '../../components/ui/LiquidBento';

const ORDER_PROGRESS_STEPS: { status: OrderStatus; label: string }[] = [
  { status: 'Pending', label: 'Submitted' },
  { status: 'Approved', label: 'Approved' },
  { status: 'Delivered', label: 'Delivered' },
];

function getOrderStepIndex(status: OrderStatus): number {
  if (status === 'Completed') return 2;
  if (status === 'Amendment Requested') return 1;
  return ORDER_PROGRESS_STEPS.findIndex((s) => s.status === status);
}

export function ShopDashboardView({
  onNavigate,
}: {
  onNavigate: (tab: string) => void;
}) {
  const { currentUser, orders, products, settings, addToCart, notifyToast } = useApp();
  const [showHubMap, setShowHubMap] = useState(false);
  const tier = currentUser ? ROLE_CONFIGS[currentUser.role] : ROLE_CONFIGS.shop;
  const savedLists = currentUser?.savedLists ?? [];
  const depotCoords = useMemo(
    () => ({ lat: settings.depotLat, lng: settings.depotLng, label: `${settings.brandName} Central Hub` }),
    [settings.depotLat, settings.depotLng, settings.brandName]
  );
  const shopPinCoords = useMemo(
    () => resolveOrderCoordinates({}, currentUser ?? undefined, depotCoords),
    [currentUser, depotCoords]
  );

  const validOrders = useMemo(
    () => orders.filter((o) => !['Rejected', 'Cancelled', 'Returned'].includes(o.status)),
    [orders]
  );
  const totalPurchases = validOrders
    .filter((o) => o.status !== 'Pending')
    .reduce((s, o) => s + o.grandTotal, 0);
  const amountPaid = validOrders.reduce((s, o) => s + o.cashReceived, 0);
  const pendingCount = orders.filter((o) => o.status === 'Pending' || o.status === 'Amendment Requested').length;
  const completedCount = orders.filter((o) => o.status === 'Delivered' || o.status === 'Completed').length;

  const duesSummary = useMemo(
    () => computeShopPendingDuesSummary(orders, currentUser?.creditLimit ?? 0),
    [orders, currentUser?.creditLimit]
  );

  const monthlyData = useMemo(() => {
    const map: Record<string, { month: string; Spend: number; Paid: number }> = {};
    orders.forEach((o) => {
      if (['Rejected', 'Cancelled', 'Returned'].includes(o.status)) return;
      const d = new Date(o.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
      if (!map[key]) map[key] = { month: label, Spend: 0, Paid: 0 };
      map[key].Spend += o.grandTotal;
      map[key].Paid += o.cashReceived;
    });
    const list = Object.entries(map)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => v);
    return list.length > 0 ? list : [{ month: 'Current', Spend: totalPurchases, Paid: amountPaid }];
  }, [orders, totalPurchases, amountPaid]);

  const frequentProducts = useMemo(() => {
    const counts: Record<string, number> = {};
    orders.forEach((o) => {
      o.items.forEach((it) => {
        counts[it.productId] = (counts[it.productId] ?? 0) + it.quantity;
      });
    });
    return products
      .filter((p) => !p.archived && p.enabled)
      .sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0))
      .slice(0, 4);
  }, [orders, products]);

  const enforceStock = isStorefrontStockEnforced(settings);

  const handleLoadSavedList = (list: SavedShoppingList) => {
    let added = 0;
    list.items.forEach((it) => {
      const prod = products.find(
        (p) => p.id === it.productId && !p.archived && p.enabled && (!enforceStock || p.availableStock > 0)
      );
      if (prod) {
        const maxQty = enforceStock ? prod.availableStock : MAX_UNRESTRICTED_ORDER_QTY;
        addToCart(prod.id, Math.min(it.quantity, maxQty));
        added++;
      }
    });
    if (added > 0) {
      notifyToast('success', `Loaded "${list.name}" (${added} SKU${added === 1 ? '' : 's'}) into cart.`);
      onNavigate('shop-cart');
    } else {
      notifyToast(
        'info',
        enforceStock
          ? `No in-stock products found in "${list.name}".`
          : `No active products found in "${list.name}".`
      );
    }
  };

  return (
    <div className="space-y-6">
      {settings.announcement && (
        <div className="card-shell px-4 py-3 flex items-center justify-between gap-3 bg-[var(--accent-soft)] border-[var(--accent)]/20">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm">
            <Megaphone className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <span className="font-medium">{settings.announcement}</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('shop-products')}
            className="text-xs font-semibold text-[var(--accent)] shrink-0 hover:underline"
          >
            Browse Catalog
          </button>
        </div>
      )}

      {/* Mobile Monochrome Bento Dashboard */}
      <div className="md:hidden space-y-4">
        <BentoHeroCard
          eyebrow={`${currentUser?.businessTitle || tier.title} · Pending due`}
          amount={duesSummary.totalDue}
          currencySymbol={settings.currencySymbol}
          hideable
          metaText={
            duesSummary.dueOrders.length > 0
              ? `${duesSummary.dueOrders.length} open invoice${duesSummary.dueOrders.length === 1 ? '' : 's'} · ${orders.length} total orders`
              : `All settled · ${orders.length} total orders`
          }
          secondaryAction={{
            label: 'View dues',
            icon: <Wallet className="w-3.5 h-3.5" />,
            onClick: () => onNavigate('shop-dues'),
          }}
          primaryAction={{
            label: 'Order stock',
            icon: <Plus className="w-3.5 h-3.5" />,
            onClick: () => onNavigate('shop-products'),
          }}
        />

        <LiquidReveal delay={0.06}>
          <div className="rounded-[26px] bg-[#EAECEF] dark:bg-[#1C1F26] border border-[#DFE3E8] dark:border-white/[0.08] p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-bold tracking-tight text-[#0B0B0D] dark:text-white">
                  Settled
                </h2>
                <p className="text-[11.5px] text-[#7A818D] dark:text-[#9CA3AF]">
                  {currentUser?.shopName || currentUser?.fullName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('shop-analytics')}
                className="px-3 py-1 rounded-full bg-white dark:bg-[#232730] text-[11px] font-semibold text-[#0B0B0D] dark:text-white shadow-[0_2px_6px_rgba(15,23,42,0.06)]"
              >
                Analytics
              </button>
            </div>

            <SemiCircleGauge
              primaryValue={amountPaid}
              secondaryValue={duesSummary.totalDue}
              totalValue={Math.max(totalPurchases, amountPaid + duesSummary.totalDue)}
              currencySymbol={settings.currencySymbol}
              subtitle={`of ${formatCurrency(Math.max(totalPurchases, amountPaid + duesSummary.totalDue), settings.currencySymbol)} billed`}
            />

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-[18px] bg-white dark:bg-[#21242B] p-3 space-y-1 shadow-[0_2px_8px_rgba(15,23,42,0.04)]">
                <SplitAmount amount={amountPaid} currencySymbol={settings.currencySymbol} size="sm" />
                <p className="text-[11px] text-[#7A818D] dark:text-[#9CA3AF] truncate">Cash paid</p>
                <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#DBEAFE] dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300">
                  Verified
                </span>
              </div>
              <div className="rounded-[18px] bg-white dark:bg-[#21242B] p-3 space-y-1 shadow-[0_2px_8px_rgba(15,23,42,0.04)]">
                <SplitAmount amount={duesSummary.totalDue} currencySymbol={settings.currencySymbol} size="sm" />
                <p className="text-[11px] text-[#7A818D] dark:text-[#9CA3AF] truncate">Remaining due</p>
                <span
                  className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                    duesSummary.totalDue > 0
                      ? 'bg-[#FEF3D1] dark:bg-amber-500/15 text-[#92400E] dark:text-amber-300'
                      : 'bg-[#DCFCE7] dark:bg-emerald-500/15 text-[#166534] dark:text-emerald-300'
                  }`}
                >
                  {duesSummary.totalDue > 0 ? `${duesSummary.dueOrders.length} open` : 'Clear'}
                </span>
              </div>
            </div>
          </div>
        </LiquidReveal>

        <LiquidReveal delay={0.11}>
          <div className="grid grid-cols-2 gap-2.5">
            <BentoTile
              icon={<Clock className="w-4 h-4" />}
              title="My orders"
              value={`${pendingCount} / ${completedCount}`}
              subtext="Pending / completed"
              tag={pendingCount > 0 ? 'Active' : undefined}
              tagTone="accent"
              onClick={() => onNavigate('shop-orders')}
            />
            <BentoTile
              icon={<Wallet className="w-4 h-4" />}
              title="Pending due"
              value={formatCurrency(duesSummary.totalDue, settings.currencySymbol)}
              subtext={duesSummary.dueOrders.length > 0 ? `${duesSummary.dueOrders.length} unpaid` : 'All settled'}
              tag={duesSummary.totalDue > 0 ? 'Due' : 'Clear'}
              tagTone={duesSummary.totalDue > 0 ? 'warning' : 'positive'}
              onClick={() => onNavigate('shop-dues')}
            />
            <BentoTile
              icon={<Package className="w-4 h-4" />}
              title="Catalog"
              value={String(products.filter((p) => !p.archived && p.enabled).length)}
              subtext="Wholesale SKUs"
              onClick={() => onNavigate('shop-products')}
            />
            <BentoTile
              icon={<MessageSquare className="w-4 h-4" />}
              title="Messages"
              value="Chat"
              subtext="Talk to admin"
              onClick={() => onNavigate('shop-messages')}
            />
          </div>
        </LiquidReveal>

        <BentoDashedButton
          icon={<Plus className="w-4 h-4" />}
          label="Order stock"
          onClick={() => onNavigate('shop-products')}
        />

        {(pendingCount > 0 || duesSummary.totalDue > 0) && (
          <BentoReminderRow
            icon={<Clock className="w-4 h-4" />}
            title={
              duesSummary.totalDue > 0
                ? `${formatCurrency(duesSummary.totalDue, settings.currencySymbol)} pending settlement`
                : `${pendingCount} order${pendingCount === 1 ? '' : 's'} in progress`
            }
            subtitle={
              duesSummary.totalDue > 0
                ? 'Tap to review unpaid invoices and download PDFs'
                : 'Tap to track your active wholesale shipments'
            }
            onClick={() => onNavigate(duesSummary.totalDue > 0 ? 'shop-dues' : 'shop-orders')}
          />
        )}
      </div>

      {/* Desktop Header */}
      <div className="hidden md:flex flex-row items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#858B95] uppercase tracking-wider">
            {currentUser?.businessTitle || tier.title} · {tier.creditTermsLabel}
            {tier.discountBonusPct > 0 ? ` · ${tier.discountBonusPct}% Tier Discount Active` : ''}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight mt-1">
            {currentUser?.shopName || currentUser?.fullName}
          </h1>
          <p className="text-sm text-[#858B95] mt-0.5">{settings.welcomeMessage}</p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('shop-products')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] whitespace-nowrap shrink-0"
          >
            Order Stock
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Role Privilege Strip */}
      <div className="hidden md:flex card-shell p-4 flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-2.5">
          <Award className="w-4 h-4 text-[var(--accent)]" />
          <span>
            Account Tier: <strong>{currentUser?.businessTitle}</strong> ({tier.creditTermsLabel})
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-[#858B95] font-mono-num">
          <span>
            Tier Bonus: <strong className="text-[#17191C] dark:text-[#F5F5F5]">{tier.discountBonusPct}%</strong>
          </span>
          <span>
            Priority Dispatch:{' '}
            <strong className="text-[#17191C] dark:text-[#F5F5F5]">{tier.priorityDispatch ? 'Enabled' : 'Standard'}</strong>
          </span>
          <span>
            Credit Limit:{' '}
            <strong className="text-[#17191C] dark:text-[#F5F5F5]">
              {formatCurrency(currentUser?.creditLimit ?? 0, settings.currencySymbol)}
            </strong>
          </span>
        </div>
      </div>

      <div className="hidden md:grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          label="Total Purchases"
          value={formatCurrency(totalPurchases, settings.currencySymbol)}
          subtext={`${orders.length} total orders`}
          icon={<Package className="w-4 h-4" />}
        />
        <StatCard
          label="Pending / Completed"
          value={`${pendingCount} / ${completedCount}`}
          subtext="Active & delivered orders"
          tone="accent"
          icon={<Clock className="w-4 h-4" />}
        />
        <StatCard
          label="Cash Paid"
          value={formatCurrency(amountPaid, settings.currencySymbol)}
          subtext="Verified cash settlements"
          tone="positive"
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
        <StatCard
          label="Pending Due"
          value={formatCurrency(duesSummary.totalDue, settings.currencySymbol)}
          subtext={duesSummary.dueOrders.length > 0 ? `${duesSummary.dueOrders.length} pending orders` : 'All settled'}
          tone={duesSummary.totalDue > 0 ? 'warning' : 'positive'}
          icon={<Wallet className="w-4 h-4" />}
        />
      </div>

      {/* Saved Reorder Templates Strip */}
      {savedLists.length > 0 && (
        <div className="card-shell p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bookmark className="w-4 h-4 text-[var(--accent)]" />
              <h2 className="text-sm font-semibold">Saved Reorder Templates</h2>
            </div>
            <span className="text-xs text-[#858B95] font-mono-num">{savedLists.length} saved</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {savedLists.slice(0, 6).map((list) => {
              const totalUnits = list.items.reduce((s, i) => s + i.quantity, 0);
              return (
                <div
                  key={list.id}
                  className="p-3.5 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{list.name}</div>
                    <div className="text-xs text-[#858B95] font-mono-num">
                      {list.items.length} SKUs · {totalUnits} units
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleLoadSavedList(list)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] shrink-0 whitespace-nowrap"
                  >
                    Load Cart
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 card-shell p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Purchase & Payment Activity</h2>
            <button
              type="button"
              onClick={() => onNavigate('shop-analytics')}
              className="text-xs text-[var(--accent)] font-medium hover:underline"
            >
              Full Analytics
            </button>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E9EBEF" opacity={0.4} />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatCurrency(Number(val ?? 0), settings.currencySymbol)} />
                <Area type="monotone" dataKey="Spend" stroke={settings.accentColor || '#2563EB'} fill={settings.accentColor || '#2563EB'} fillOpacity={0.14} strokeWidth={2} />
                <Area type="monotone" dataKey="Paid" stroke="#10B981" fill="#10B98120" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 card-shell p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recent Orders</h2>
            <button
              type="button"
              onClick={() => onNavigate('shop-orders')}
              className="text-xs text-[var(--accent)] font-medium hover:underline"
            >
              View All
            </button>
          </div>
          {orders.length === 0 ? (
            <p className="text-xs text-[#858B95] py-8 text-center">No wholesale orders placed yet.</p>
          ) : (
            <div className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
              {orders.slice(0, 5).map((ord) => (
                <div key={ord.id} className="py-3 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-mono-num font-semibold">{ord.orderNumber}</div>
                    <div className="text-[#858B95]">
                      {new Date(ord.createdAt).toLocaleDateString('en-IN')} · {ord.items.length} lines
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono-num font-semibold">
                      {formatCurrency(ord.grandTotal, settings.currencySymbol)}
                    </div>
                    <StatusText status={ord.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Storefront Gate & Central Hub Route Card */}
      <div className="card-shell p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[var(--accent)]" />
              <h2 className="text-sm font-semibold">Delivery Gate &amp; Central Hub Route</h2>
            </div>
            <p className="text-xs text-[#858B95] mt-0.5 truncate">
              {currentUser?.deliveryAddress || currentUser?.shopAddress || 'Verify your unloading gate pin for driver dispatch.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('shop-profile')}
              className="px-3 py-1.5 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
            >
              Update Gate Pin
            </button>
            <button
              type="button"
              onClick={() => setShowHubMap((v) => !v)}
              className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
            >
              {showHubMap ? 'Hide Route Map' : 'View Interactive Map'}
            </button>
          </div>
        </div>
        {showHubMap && (
          <OrderDeliveryRouteMap
            target={{
              lat: shopPinCoords.lat,
              lng: shopPinCoords.lng,
              label: currentUser?.shopName || currentUser?.fullName || 'My Shop Gate',
              subtitle: `${settings.brandName} Delivery Corridor`,
              address: currentUser?.deliveryAddress || currentUser?.shopAddress,
              pinSource: shopPinCoords.source,
            }}
            depot={depotCoords}
            accentColor={settings.accentColor}
            heightClass="h-64"
          />
        )}
      </div>

      {/* Frequently Purchased Quick Reorder */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Quick Restock Favorites</h2>
          <button
            type="button"
            onClick={() => onNavigate('shop-products')}
            className="text-xs text-[var(--accent)] font-medium hover:underline"
          >
            All Wholesale Products
          </button>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {frequentProducts.map((p) => {
            const { unitPrice, discountPercent } = getEffectiveWholesalePrice(p, currentUser);
            const stockEval = evaluateProductStockStatus(p, settings.lowStockConfig);
            return (
              <div key={p.id} className="card-shell p-4 flex flex-col justify-between gap-3">
                <ProductImage src={p.imageUrl} alt={p.name} className="w-full h-36" />
                <div>
                  <div className="text-[11px] text-[#858B95]">
                    {p.categoryName} · {p.unitType}
                  </div>
                  <h3 className="text-sm font-semibold mt-0.5 line-clamp-1">{p.name}</h3>
                  {stockEval.isAlert && (
                    <div className="mt-1.5">
                      <StockWarningBadge evaluation={stockEval} compact />
                    </div>
                  )}
                  <div className="flex items-baseline gap-2 mt-1.5 font-mono-num">
                    <span className="text-base font-semibold">
                      {formatCurrency(unitPrice, settings.currencySymbol)}
                    </span>
                    {discountPercent > 0 && (
                      <span className="text-xs text-emerald-600 dark:text-emerald-400">-{discountPercent}%</span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={enforceStock && p.availableStock <= 0}
                  onClick={(e) => {
                    addToCart(p.id, 1);
                    emitFlyingCartItem({ sourceEl: e.currentTarget, imageUrl: p.imageUrl, label: p.name });
                  }}
                  className="w-full py-2 text-xs font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 disabled:opacity-40"
                >
                  {!enforceStock || p.availableStock > 0 ? 'Quick Add to Cart' : 'Out of Stock'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function ShopCatalogView({
  initialCategoryId,
  onOpenCart,
  onOpenCategories,
  onSelectProduct,
  onRequireSignIn,
}: {
  initialCategoryId?: string | null;
  onOpenCart: () => void;
  onOpenCategories?: () => void;
  onSelectProduct?: (productId: string) => void;
  onRequireSignIn?: () => void;
}) {
  const { isSignedIn, catalogReady, products, categories, currentUser, settings, cart, addToCart } = useApp();
  const catalogSectionRef = useRef<HTMLDivElement | null>(null);
  const [categoryId, setCategoryId] = useState<string>(initialCategoryId || 'all');
  const [sortBy, setSortBy] = useState<'default' | 'priceAsc' | 'priceDesc' | 'inStock'>('default');
  const [qtyDraft, setQtyDraft] = useState<Record<string, number>>({});

  const enforceStock = isStorefrontStockEnforced(settings);
  const lowStockConfig = useMemo(
    () => normalizeLowStockConfig(settings.lowStockConfig),
    [settings.lowStockConfig]
  );

  const visibleProducts = useMemo(() => {
    const list = products.filter((p) => {
      if (p.archived || !p.enabled) return false;
      if (enforceStock && !settings.showOutOfStock && p.availableStock <= 0) return false;
      if (categoryId !== 'all' && p.categoryId !== categoryId) return false;
      return true;
    });
    if (sortBy === 'priceAsc') {
      return [...list].sort(
        (a, b) => getEffectiveWholesalePrice(a, currentUser).unitPrice - getEffectiveWholesalePrice(b, currentUser).unitPrice
      );
    }
    if (sortBy === 'priceDesc') {
      return [...list].sort(
        (a, b) => getEffectiveWholesalePrice(b, currentUser).unitPrice - getEffectiveWholesalePrice(a, currentUser).unitPrice
      );
    }
    if (enforceStock && sortBy === 'inStock') {
      return [...list].sort((a, b) => b.availableStock - a.availableStock);
    }
    return list;
  }, [products, enforceStock, settings.showOutOfStock, categoryId, sortBy, currentUser]);

  const cartItemCount = cart.reduce((s, i) => s + i.quantity, 0);
  const cartSignature = useMemo(() => buildCartQuantitySignature(cart), [cart]);

  return (
    <div className="space-y-6">
      {/* Dynamic Admin-Managed Hero Slider */}
      <HeroSlider
        settings={settings}
        isSignedIn={isSignedIn}
        cartItemCount={cartItemCount}
        cartSignature={cartSignature}
        onOpenCart={onOpenCart}
        onOpenCategories={onOpenCategories}
        onRequireSignIn={onRequireSignIn}
        onScrollToCatalog={() => catalogSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
      />

      {/* Filters */}
      <div ref={catalogSectionRef} className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between min-w-0">
        <div className="relative flex items-center shrink-0 w-full sm:w-auto">
          <AnimatedSelect
            aria-label="Sort products"
            value={!enforceStock && sortBy === 'inStock' ? 'default' : sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="w-full sm:w-auto min-w-[164px] pl-4 py-2.5 min-h-[42px] text-xs font-semibold rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#191C23]/80 backdrop-blur-md text-[#0B0B0D] dark:text-white shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.8)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
          >
            <option value="default">Default Order</option>
            <option value="priceAsc">Price: Low to High</option>
            <option value="priceDesc">Price: High to Low</option>
            {enforceStock && <option value="inStock">Highest Stock</option>}
          </AnimatedSelect>
        </div>

        <div
          data-lenis-prevent
          onWheel={handleLandscapeRailWheel}
          className="landscape-scroll-rail flex items-center flex-nowrap justify-start gap-1.5 overflow-x-auto max-w-full min-w-0 lg:flex-1 pb-0.5"
        >
          <button
            type="button"
            onClick={() => setCategoryId('all')}
            className={`relative snap-start px-4 py-2 text-xs font-semibold rounded-full whitespace-nowrap shrink-0 transition-colors ${
              categoryId === 'all'
                ? 'text-[var(--accent-foreground)]'
                : 'bg-white/75 dark:bg-[#191C23]/75 backdrop-blur-md border border-black/[0.05] dark:border-white/[0.08] text-[#525866] dark:text-[#9CA3AF] hover:text-[#0B0B0D] dark:hover:text-white'
            }`}
          >
            {categoryId === 'all' && (
              <motion.span
                layoutId="shop-catalog-category-pill"
                transition={LIQUID_THUMB_SPRING}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full bg-[var(--accent)] shadow-xs"
              />
            )}
            <span className="relative z-10">All Categories</span>
          </button>
          {categories
            .filter((c) => c.active)
            .map((cat) => {
              const isActive = categoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryId(cat.id)}
                  className={`relative snap-start px-4 py-2 text-xs font-semibold rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'text-[var(--accent-foreground)]'
                      : 'bg-white/75 dark:bg-[#191C23]/75 backdrop-blur-md border border-black/[0.05] dark:border-white/[0.08] text-[#525866] dark:text-[#9CA3AF] hover:text-[#0B0B0D] dark:hover:text-white'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="shop-catalog-category-pill"
                      transition={LIQUID_THUMB_SPRING}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-full bg-[var(--accent)] shadow-xs"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    {cat.imageUrl && <CategoryIcon src={cat.imageUrl} name={cat.name} size="xs" />}
                    <span>{cat.name}</span>
                  </span>
                </button>
              );
            })}
        </div>
      </div>

      {!catalogReady && visibleProducts.length === 0 ? (
        <div
          aria-busy="true"
          aria-label="Loading products"
          className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5"
        >
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-[24px] bg-[#EAECEF] dark:bg-[#1C1F26] border border-[#DFE3E8] dark:border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] p-2.5 sm:p-4 space-y-2.5 sm:space-y-3"
            >
              <div className="aspect-[4/3] w-full rounded-[18px] bg-[#DDE1E7] dark:bg-[#252933] liquid-shimmer" />
              <div className="space-y-1.5">
                <div className="h-3.5 w-3/4 rounded-full bg-[#DDE1E7] dark:bg-[#252933] liquid-shimmer" />
                <div className="h-3 w-1/2 rounded-full bg-[#E3E6EC] dark:bg-[#20242D] liquid-shimmer" />
              </div>
              <div className="h-9 w-full rounded-full bg-[#DDE1E7] dark:bg-[#252933] liquid-shimmer" />
            </div>
          ))}
        </div>
      ) : visibleProducts.length === 0 ? (
        <EmptyState
          title={categoryId !== 'all' ? 'No products found' : 'Catalog is currently empty'}
          description={
            categoryId !== 'all'
              ? 'Try clearing your category filters.'
              : 'No wholesale products have been published yet. Administrators can sign in to add inventory.'
          }
          action={
            !isSignedIn && onRequireSignIn && categoryId === 'all' ? (
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={onRequireSignIn}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-90 transition-opacity"
              >
                <Lock className="w-3.5 h-3.5" />
                Sign In to Account
              </motion.button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5">
          {visibleProducts.map((prod, idx) => {
            const { unitPrice, discountPercent } = getEffectiveWholesalePrice(prod, currentUser);
            const qty = qtyDraft[prod.id] ?? 1;
            const outOfStock = prod.availableStock <= 0;
            const isOrderBlocked = enforceStock && outOfStock;
            const maxCardQty = enforceStock ? prod.availableStock : MAX_UNRESTRICTED_ORDER_QTY;
            const inCartQty = cart.find((item) => item.productId === prod.id)?.quantity || 0;
            const stockEval = evaluateProductStockStatus(prod, lowStockConfig);
            const isAboveFold = idx < 4;
            return (
              <motion.article
                key={prod.id}
                initial={{ opacity: 0, y: 14, scale: 0.985, filter: 'blur(3px)' }}
                animate={isAboveFold ? { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' } : undefined}
                whileInView={!isAboveFold ? { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' } : undefined}
                viewport={!isAboveFold ? { once: true, amount: 0.1 } : undefined}
                transition={{
                  ...LIQUID_GLASS_SPRING,
                  delay: isAboveFold ? computeStaggerDelay(idx) : computeStaggerDelay(idx % 4),
                  filter: {
                    duration: 0.28,
                    ease: LIQUID_EASE,
                    delay: isAboveFold ? computeStaggerDelay(idx) : computeStaggerDelay(idx % 4),
                  },
                }}
                className="rounded-[24px] bg-[#EAECEF] dark:bg-[#1C1F26] border border-[#DFE3E8] dark:border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.62)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] liquid-card-hover p-2.5 sm:p-4 flex flex-col justify-between gap-2.5 sm:gap-4 hover:bg-[#E2E5EA] dark:hover:bg-[#22262E] group"
              >
                <div className="relative">
                  <ProductShareButtons
                    product={prod}
                    unitPrice={unitPrice}
                    variant="compact"
                    className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 z-10"
                  />
                  <button
                    type="button"
                    onClick={() => onSelectProduct?.(prod.id)}
                    aria-label={`View ${prod.name}`}
                    className="w-full text-left space-y-1.5 sm:space-y-3 rounded-lg sm:rounded-xl"
                  >
                    <ProductImage
                      src={prod.imageUrl}
                      alt={prod.name}
                      className="w-full aspect-[4/3] rounded-xl sm:rounded-2xl [&_img]:transition-transform [&_img]:duration-500 [&_img]:ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:[&_img]:scale-[1.045]"
                    />
                    <div className="space-y-0.5 sm:space-y-1 px-0.5 sm:px-0">
                      <div className="hidden sm:flex items-center justify-between text-[11px] text-[#858B95]">
                        <span className="truncate">{prod.categoryName}</span>
                        <span className="font-mono-num shrink-0">{prod.sku}</span>
                      </div>
                      <h3 className="text-[11px] sm:text-sm font-semibold leading-tight sm:leading-snug line-clamp-2 group-hover:text-[var(--accent)] transition-colors">
                        {prod.name}
                      </h3>
                      {prod.description && (
                        <p className="hidden sm:block text-xs text-[#858B95] line-clamp-2">{prod.description}</p>
                      )}
                      {stockEval.isAlert && (
                        <div className="pt-1">
                          <StockWarningBadge evaluation={stockEval} compact />
                        </div>
                      )}
                    </div>
                  </button>
                </div>

                <div className="space-y-1.5 sm:space-y-3 pt-1.5 sm:pt-2 border-t border-[#E9EBEF] dark:border-[#30333A] px-0.5 sm:px-0">
                  <div className="flex items-end justify-between gap-1">
                    <div className="min-w-0">
                      <div className="text-xs sm:text-lg font-semibold font-mono-num leading-tight truncate">
                        {formatCurrency(unitPrice, settings.currencySymbol)}
                        <span className="hidden sm:inline text-xs font-normal text-[#858B95]"> / {prod.unitType}</span>
                      </div>
                      <div className="sm:hidden text-[9px] text-[#858B95] truncate">
                        per {prod.unitType}
                      </div>
                      {discountPercent > 0 && (
                        <div className="hidden sm:block text-[11px] text-emerald-600 dark:text-emerald-400 font-mono-num">
                          List {formatCurrency(prod.wholesalePrice, settings.currencySymbol)} · {discountPercent}% off
                        </div>
                      )}
                    </div>
                    {enforceStock && (
                      <div
                        className={`hidden sm:block text-xs font-mono-num font-medium shrink-0 ${
                          stockEval.severity === 'out' || stockEval.severity === 'critical'
                            ? 'text-red-500'
                            : stockEval.severity === 'low'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {outOfStock ? 'Out of stock' : `${prod.availableStock} in stock`}
                      </div>
                    )}
                  </div>

                  {/* Mobile compact quick-add button */}
                  <div className="sm:hidden">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.95 }}
                      disabled={isOrderBlocked}
                      onClick={(e) => {
                        if (isOrderBlocked) return;
                        addToCart(prod.id, 1);
                        emitFlyingCartItem({ sourceEl: e.currentTarget, imageUrl: prod.imageUrl, label: prod.name });
                      }}
                      aria-label={isOrderBlocked ? `${prod.name} is out of stock` : `Add ${prod.name} to cart`}
                      className={`w-full py-2 min-h-[38px] px-3 text-xs font-semibold rounded-full whitespace-nowrap truncate transition-opacity ${
                        isOrderBlocked
                          ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 cursor-not-allowed opacity-75'
                          : 'bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-90'
                      }`}
                    >
                      {isOrderBlocked ? 'Out of Stock' : inCartQty > 0 ? `+ Add (${inCartQty})` : 'Add to Cart'}
                    </motion.button>
                  </div>

                  {/* Tablet & Desktop full quantity + Add to Cart controls */}
                  <div className="hidden sm:flex items-center gap-2">
                    <div className="flex items-center border border-[#E9EBEF] dark:border-[#30333A] rounded-xl overflow-hidden">
                      <button
                        type="button"
                        disabled={isOrderBlocked || qty <= 1}
                        onClick={() => setQtyDraft((prev) => ({ ...prev, [prod.id]: Math.max(1, qty - 1) }))}
                        aria-label={`Decrease ${prod.name} quantity`}
                        className="p-2 hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] disabled:opacity-40"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-3 text-xs font-mono-num font-semibold">{qty}</span>
                      <button
                        type="button"
                        disabled={isOrderBlocked || qty >= maxCardQty}
                        onClick={() =>
                          setQtyDraft((prev) => ({ ...prev, [prod.id]: Math.min(maxCardQty, qty + 1) }))
                        }
                        aria-label={`Increase ${prod.name} quantity`}
                        className="p-2 hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] disabled:opacity-40"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={isOrderBlocked}
                      onClick={(e) => {
                        if (isOrderBlocked) return;
                        addToCart(prod.id, qty);
                        emitFlyingCartItem({ sourceEl: e.currentTarget, imageUrl: prod.imageUrl, label: prod.name });
                      }}
                      className={`flex-1 py-2 text-xs font-medium rounded-xl active:scale-[0.97] transition-all whitespace-nowrap ${
                        isOrderBlocked
                          ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/50 cursor-not-allowed opacity-75'
                          : 'bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95'
                      }`}
                    >
                      {isOrderBlocked ? 'Out of Stock' : 'Add to Cart'}
                    </button>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

    </div>
  );
}

export function ShopCategoriesView({
  onSelectCategory,
}: {
  onSelectCategory: (categoryId: string) => void;
}) {
  const { categories, products } = useApp();
  const activeCategories = categories.filter((c) => c.active);
  return (
    <div className="space-y-6">
      <SectionHeader title="Wholesale Categories" description="Browse curated bulk lines by department." />
      {activeCategories.length === 0 ? (
        <EmptyState
          title="No categories published yet"
          description="Wholesale product categories will appear here once added by the administrator."
        />
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {activeCategories.map((cat, idx) => {
            const count = products.filter((p) => !p.archived && p.enabled && p.categoryId === cat.id).length;
            return (
              <motion.button
                key={cat.id}
                type="button"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.985 }}
                transition={{
                  duration: 0.24,
                  delay: computeStaggerDelay(idx),
                  ease: LIQUID_EASE,
                }}
                onClick={() => onSelectCategory(cat.id)}
                className="rounded-[22px] bg-[#EAECEF] dark:bg-[#1C1F26] border border-[#DFE3E8] dark:border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.62)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:bg-[#E2E5EA] dark:hover:bg-[#22262E] liquid-card-hover p-4 sm:p-5 text-left transition-colors flex flex-col justify-between gap-3.5 group"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <div className="w-10 h-10 rounded-full bg-white dark:bg-[#232730] shadow-[0_2px_6px_rgba(15,23,42,0.06)] dark:shadow-none flex items-center justify-center overflow-hidden shrink-0">
                    <CategoryIcon src={cat.imageUrl} name={cat.name} size="sm" />
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-white dark:bg-[#232730] text-[10.5px] font-mono-num font-semibold text-[#0B0B0D] dark:text-white shadow-[0_2px_6px_rgba(15,23,42,0.05)] dark:shadow-none shrink-0">
                    {count} SKU{count === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="space-y-0.5 min-w-0">
                  <h3 className="text-[14px] sm:text-[15.5px] font-bold tracking-tight text-[#0B0B0D] dark:text-white truncate">{cat.name}</h3>
                  <p className="text-[11.5px] text-[#7A818D] dark:text-[#8E96A4] line-clamp-2">{cat.description || 'Wholesale supply department'}</p>
                </div>
                <div className="text-[11.5px] font-semibold text-[var(--accent)] flex items-center justify-between pt-0.5">
                  <span>Browse</span>
                  <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-1" />
                </div>
              </motion.button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ShopCartView({
  onOrderPlaced,
  onRequireSignIn,
}: {
  onOrderPlaced: () => void;
  onRequireSignIn?: () => void;
}) {
  const {
    isSignedIn,
    cart,
    products,
    orders,
    currentUser,
    settings,
    addToCart,
    updateCartQty,
    removeFromCart,
    placeOrder,
    saveShoppingList,
    updateShoppingList,
    deleteShoppingList,
    notifyToast,
  } = useApp();
  const [deliveryAddress, setDeliveryAddress] = useState(
    currentUser?.deliveryAddress || currentUser?.shopAddress || ''
  );
  const [deliveryLat, setDeliveryLat] = useState<number>(
    typeof currentUser?.deliveryLat === 'number' ? currentUser.deliveryLat : settings.depotLat
  );
  const [deliveryLng, setDeliveryLng] = useState<number>(
    typeof currentUser?.deliveryLng === 'number' ? currentUser.deliveryLng : settings.depotLng
  );
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!currentUser) return;
    setDeliveryAddress((prev) => prev || currentUser.deliveryAddress || currentUser.shopAddress || '');
    if (typeof currentUser.deliveryLat === 'number') setDeliveryLat(currentUser.deliveryLat);
    if (typeof currentUser.deliveryLng === 'number') setDeliveryLng(currentUser.deliveryLng);
  }, [currentUser?.uid, currentUser?.deliveryAddress, currentUser?.shopAddress, currentUser?.deliveryLat, currentUser?.deliveryLng]);
  const [submitting, setSubmitting] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [editingList, setEditingList] = useState<SavedShoppingList | null>(null);
  const [editListName, setEditListName] = useState('');
  const [editListItems, setEditListItems] = useState<{ productId: string; quantity: number }[]>([]);
  const [savingListEdit, setSavingListEdit] = useState(false);
  const [deletingList, setDeletingList] = useState<SavedShoppingList | null>(null);
  const [selectListsMode, setSelectListsMode] = useState(false);
  const [selectedListIds, setSelectedListIds] = useState<Set<string>>(() => clearSelection());
  const [bulkDeleteLists, setBulkDeleteLists] = useState<SavedShoppingList[] | null>(null);

  const savedLists = currentUser?.savedLists ?? [];
  const savedListIds = useMemo(() => savedLists.map((l) => l.id), [savedLists]);
  const listSelection = useMemo(
    () => getSelectionState(selectedListIds, savedListIds),
    [selectedListIds, savedListIds]
  );

  useEffect(() => {
    setSelectedListIds((prev) => pruneSelection(prev, savedListIds));
  }, [savedListIds]);

  const productsById = useMemo(() => {
    const rec: Record<string, (typeof products)[number]> = {};
    products.forEach((p) => {
      rec[p.id] = p;
    });
    return rec;
  }, [products]);

  const validCart = cart.filter((ci) => Boolean(productsById[ci.productId]));

  const summary = useMemo(() => {
    if (validCart.length === 0) return { items: [], subtotal: 0, discountTotal: 0, grandTotal: 0, costOfGoods: 0 };
    return buildOrderLineItems(validCart, productsById, currentUser);
  }, [validCart, productsById, currentUser]);

  const currentOutstanding = useMemo(() => {
    if (!currentUser) return 0;
    return computeShopPendingDuesSummary(orders, currentUser.creditLimit ?? 0).totalDue;
  }, [orders, currentUser]);

  const creditLimit = currentUser?.creditLimit ?? 0;
  const projectedBalance = currentOutstanding + summary.grandTotal;
  const projectedPct = creditLimit > 0 ? Math.min(100, Math.round((projectedBalance / creditLimit) * 100)) : 0;

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      notifyToast('info', 'Please sign in or register your shop account to place an order.');
      onRequireSignIn?.();
      return;
    }
    if (validCart.length === 0) return;
    setSubmitting(true);
    try {
      await placeOrder({
        deliveryAddress: deliveryAddress.trim() || currentUser?.deliveryAddress || 'Shop Delivery Address',
        deliveryLat,
        deliveryLng,
        notes: notes.trim(),
      });
      onOrderPlaced();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveTemplate = async () => {
    if (!templateName.trim() || validCart.length === 0) return;
    setSavingTemplate(true);
    try {
      await saveShoppingList(templateName, validCart);
      setTemplateName('');
    } finally {
      setSavingTemplate(false);
    }
  };

  const cartEnforceStock = isStorefrontStockEnforced(settings);

  const handleLoadTemplate = (list: SavedShoppingList) => {
    let added = 0;
    list.items.forEach((it) => {
      const prod = productsById[it.productId];
      if (prod && !prod.archived && prod.enabled && (!cartEnforceStock || prod.availableStock > 0)) {
        const maxQty = cartEnforceStock ? prod.availableStock : MAX_UNRESTRICTED_ORDER_QTY;
        addToCart(prod.id, Math.min(it.quantity, maxQty));
        added++;
      }
    });
    if (added > 0) notifyToast('success', `Loaded "${list.name}" into your cart.`);
    else
      notifyToast(
        'info',
        cartEnforceStock
          ? `Items in "${list.name}" are currently out of stock.`
          : `No active products found in "${list.name}".`
      );
  };

  const openEditTemplate = (list: SavedShoppingList) => {
    setEditingList(list);
    setEditListName(list.name);
    setEditListItems(list.items.map((it) => ({ ...it })));
  };

  const handleSaveTemplateEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingList || !editListName.trim()) return;
    setSavingListEdit(true);
    try {
      const cleaned = editListItems.filter((it) => it.quantity > 0);
      await updateShoppingList(editingList.id, editListName.trim(), cleaned.length > 0 ? cleaned : editingList.items);
      setEditingList(null);
    } finally {
      setSavingListEdit(false);
    }
  };

  const savedTemplatesSection = savedLists.length > 0 && (
    <div className="card-shell p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-[var(--accent)]" />
          <h2 className="text-sm font-semibold">Saved Reorder Templates</h2>
        </div>
        <div className="flex items-center gap-2">
          <SelectToggleButton
            active={selectListsMode || listSelection.count > 0}
            label="Select"
            onToggle={() => {
              if (selectListsMode || listSelection.count > 0) {
                setSelectListsMode(false);
                setSelectedListIds(clearSelection());
              } else {
                setSelectListsMode(true);
              }
            }}
          />
          {(selectListsMode || listSelection.count > 0) && (
            <button
              type="button"
              onClick={() =>
                setSelectedListIds((prev) => toggleSelectAllVisible(prev, savedListIds))
              }
              className="text-xs font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
            >
              {listSelection.allVisibleSelected
                ? 'Deselect all'
                : `Select all (${savedListIds.length})`}
            </button>
          )}
        </div>
      </div>

      <BulkActionBar
        compact
        selectedCount={listSelection.count}
        totalVisibleCount={savedListIds.length}
        allVisibleSelected={listSelection.allVisibleSelected}
        itemLabel="template"
        onToggleSelectAll={() =>
          setSelectedListIds((prev) => toggleSelectAllVisible(prev, savedListIds))
        }
        onClear={() => setSelectedListIds(clearSelection())}
        onDeleteSelected={() => {
          const ids = getSelectedVisibleIds(selectedListIds, savedListIds);
          const target = savedLists.filter((l) => ids.includes(l.id));
          if (target.length > 0) setBulkDeleteLists(target);
        }}
      />

      <div className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
        {savedLists.map((list) => (
          <div key={list.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {(selectListsMode || listSelection.count > 0) && (
                <SelectionCheckbox
                  size="sm"
                  checked={selectedListIds.has(list.id)}
                  ariaLabel={`Select template ${list.name}`}
                  onChange={() =>
                    setSelectedListIds((prev) => toggleSelectionId(prev, list.id))
                  }
                />
              )}
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{list.name}</div>
                <div className="text-xs text-[#858B95] font-mono-num">
                  {list.items.length} SKUs · Saved {new Date(list.createdAt).toLocaleDateString('en-IN')}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleLoadTemplate(list)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)]"
              >
                Load into Cart
              </button>
              <button
                type="button"
                onClick={() => openEditTemplate(list)}
                aria-label={`Edit template ${list.name}`}
                title="Edit saved template"
                className="p-1.5 rounded-lg text-[#858B95] hover:text-[var(--accent)] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
              >
                <Edit3 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDeletingList(list)}
                aria-label={`Delete template ${list.name}`}
                title="Delete saved template"
                className="p-1.5 rounded-lg text-[#858B95] hover:text-red-500 hover:bg-red-50/70 dark:hover:bg-red-500/10"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const templateModals = (
    <>
      <Modal
        open={Boolean(editingList)}
        onClose={() => setEditingList(null)}
        title="Edit Saved Reorder Template"
        subtitle="Rename your saved list or adjust item quantities."
        maxWidth="max-w-lg"
      >
        {editingList && (
          <form onSubmit={handleSaveTemplateEdit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Template Name</label>
              <input
                type="text"
                required
                value={editListName}
                onChange={(e) => setEditListName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
            </div>
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              <div className="text-xs font-medium text-[#858B95]">Saved Items ({editListItems.length})</div>
              {editListItems.map((it) => {
                const prod = productsById[it.productId];
                return (
                  <div
                    key={it.productId}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{prod?.name || it.productId}</div>
                      {prod && (
                        <div className="text-[11px] text-[#858B95] font-mono-num">
                          {formatCurrency(prod.wholesalePrice, settings.currencySymbol)} / {prod.unitType}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min={1}
                        value={it.quantity}
                        onChange={(e) => {
                          const nextQty = Math.max(1, parseInt(e.target.value, 10) || 1);
                          setEditListItems((prev) =>
                            prev.map((row) =>
                              row.productId === it.productId ? { ...row, quantity: nextQty } : row
                            )
                          );
                        }}
                        aria-label={`Quantity for ${prod?.name || it.productId}`}
                        className="w-16 px-2 py-1 text-xs text-right font-mono-num rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                      />
                      {editListItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditListItems((prev) => prev.filter((row) => row.productId !== it.productId))
                          }
                          aria-label={`Remove ${prod?.name || it.productId} from template`}
                          className="p-1.5 rounded-lg text-[#858B95] hover:text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingList(null)}
                className="px-4 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingListEdit || !editListName.trim()}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] disabled:opacity-50"
              >
                {savingListEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deletingList || bulkDeleteLists)}
        title={
          bulkDeleteLists && bulkDeleteLists.length > 1
            ? 'Delete Selected Templates'
            : 'Delete Saved Template'
        }
        itemName={
          deletingList?.name ||
          (bulkDeleteLists?.length === 1 ? bulkDeleteLists[0].name : undefined)
        }
        itemCount={bulkDeleteLists?.length}
        itemPreview={bulkDeleteLists?.map((l) => l.name)}
        description={
          bulkDeleteLists && bulkDeleteLists.length > 1
            ? 'All selected reorder templates will be permanently removed from your shop profile.'
            : 'This permanently removes this saved reorder template from your shop profile.'
        }
        confirmLabel={
          bulkDeleteLists && bulkDeleteLists.length > 1
            ? `Delete ${bulkDeleteLists.length} Templates`
            : 'Delete Template'
        }
        onCancel={() => {
          setDeletingList(null);
          setBulkDeleteLists(null);
        }}
        onConfirm={async () => {
          if (bulkDeleteLists && bulkDeleteLists.length > 0) {
            const res = await runBulkDelete(
              bulkDeleteLists.map((l) => l.id),
              (id) => deleteShoppingList(id)
            );
            setSelectedListIds(clearSelection());
            setSelectListsMode(false);
            if (res.failed > 0) {
              notifyToast('error', `Deleted ${res.succeeded}, failed ${res.failed}.`);
            }
            return;
          }
          if (deletingList) {
            await deleteShoppingList(deletingList.id);
          }
        }}
      />
    </>
  );

  if (validCart.length === 0) {
    return (
      <div className="space-y-6">
        <SectionHeader
          title="Shopping Cart"
          description={
            isSignedIn
              ? 'Review bulk quantities, load saved reorder templates, and place wholesale orders.'
              : 'Review bulk quantities and sign in when you are ready to place a wholesale order.'
          }
        />
        <EmptyState
          title="Your wholesale cart is empty"
          description={
            isSignedIn
              ? 'Add products from the catalog or load one of your saved reorder templates below.'
              : 'Sign in with your user or shop account to save cart items, reorder templates, and place wholesale orders. Guest data is not saved.'
          }
          action={
            !isSignedIn && onRequireSignIn ? (
              <button
                type="button"
                onClick={onRequireSignIn}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
              >
                <Lock className="w-3.5 h-3.5" />
                Sign In to Place Orders
              </button>
            ) : undefined
          }
        />
        {savedTemplatesSection}
        {templateModals}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Wholesale Shopping Cart"
        description={
          cartEnforceStock
            ? 'Submitting an order atomically reserves stock until approved and dispatched. Save recurring carts as reorder templates.'
            : 'Review bulk quantities, save recurring carts as reorder templates, and submit your wholesale order.'
        }
      />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-4">
          <div className="card-shell p-4 sm:p-5 divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
            {summary.items.map((item) => {
              const prod = productsById[item.productId];
              const maxItemQty = prod
                ? cartEnforceStock
                  ? prod.availableStock
                  : MAX_UNRESTRICTED_ORDER_QTY
                : MAX_UNRESTRICTED_ORDER_QTY;
              return (
                <div
                  key={item.productId}
                  className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4"
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <ProductImage src={prod?.imageUrl} alt={item.productName} className="w-16 h-16 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm truncate">{item.productName}</div>
                      <div className="text-xs text-[#858B95] font-mono-num">
                        {formatCurrency(item.unitPrice, settings.currencySymbol)} / {item.unitType}
                        {item.discountPercent > 0 ? ` · ${item.discountPercent}% off` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-3 pl-[76px] sm:pl-0">
                    <div className="flex items-center border border-[#E9EBEF] dark:border-[#30333A] rounded-xl overflow-hidden">
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, item.quantity - 1)}
                        className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-3 text-xs font-mono-num font-semibold">{item.quantity}</span>
                      <button
                        type="button"
                        disabled={Boolean(prod && item.quantity >= maxItemQty)}
                        onClick={() => updateCartQty(item.productId, item.quantity + 1)}
                        className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] disabled:opacity-40"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="min-w-[80px] text-right font-mono-num text-sm font-semibold">
                      {formatCurrency(item.lineTotal, settings.currencySymbol)}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.productId)}
                      aria-label={`Remove ${item.productName}`}
                      className="p-2 rounded-lg text-[#858B95] hover:text-red-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Save Current Cart as Recurring Template (signed-in shops only) */}
          {isSignedIn && (
            <div className="card-shell p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold shrink-0">
                <Bookmark className="w-4 h-4 text-[var(--accent)]" />
                <span>Save as Template:</span>
              </div>
              <input
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="e.g. Weekly Oils & Grains Restock"
                aria-label="Reorder template name"
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
              <button
                type="button"
                disabled={!templateName.trim() || savingTemplate}
                onClick={() => void handleSaveTemplate()}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] disabled:opacity-40 whitespace-nowrap"
              >
                {savingTemplate ? 'Saving...' : 'Save Template'}
              </button>
            </div>
          )}
        </div>

        <form onSubmit={handleCheckout} className="lg:col-span-5 card-shell p-5 space-y-4 h-fit">
          <h2 className="text-base font-semibold">Order Summary</h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between text-[#858B95]">
              <span>Subtotal</span>
              <span className="font-mono-num">{formatCurrency(summary.subtotal, settings.currencySymbol)}</span>
            </div>
            <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
              <span>Wholesale & Tier Discount</span>
              <span className="font-mono-num">-{formatCurrency(summary.discountTotal, settings.currencySymbol)}</span>
            </div>
            <div className="flex justify-between text-[#858B95]">
              <span>Payment Method</span>
              <span>Cash on Delivery</span>
            </div>
            <div className="pt-3 border-t border-[#E9EBEF] dark:border-[#30333A] flex justify-between text-base font-semibold">
              <span>Grand Total</span>
              <span className="font-mono-num">{formatCurrency(summary.grandTotal, settings.currencySymbol)}</span>
            </div>
          </div>

          {!isSignedIn ? (
            <div className="space-y-3 pt-2">
              <div className="p-4 rounded-[20px] bg-white dark:bg-[#21242B] shadow-[0_2px_8px_rgba(15,23,42,0.04)] dark:shadow-none space-y-1.5 text-xs">
                <div className="flex items-center gap-2 font-semibold text-[#0B0B0D] dark:text-white">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>Sign in required to save data &amp; place orders</span>
                </div>
                <p className="text-[#6B7280] dark:text-[#9CA3AF] leading-relaxed">
                  You are browsing as a guest. Cart items and activity are not saved until you sign in with a registered user or shop account.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onRequireSignIn?.()}
                className="w-full py-3.5 text-sm font-semibold rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-90 inline-flex items-center justify-center gap-2 transition-opacity"
              >
                <Lock className="w-4 h-4" />
                <span>Sign In or Register to Place Order</span>
              </button>
            </div>
          ) : (
            <>
              {/* Credit Impact Meter */}
              <div className="p-3.5 rounded-xl bg-[#F7F8FA] dark:bg-[#22252B] space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#858B95]">Projected Trade Exposure</span>
                  <span className="font-mono-num font-semibold">
                    {formatCurrency(projectedBalance, settings.currencySymbol)}
                    {creditLimit > 0 ? ` / ${formatCurrency(creditLimit, settings.currencySymbol)}` : ' (COD)'}
                  </span>
                </div>
                {creditLimit > 0 && (
                  <>
                    <div className="w-full h-1.5 rounded-full bg-[#E9EBEF] dark:bg-[#30333A] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          projectedBalance > creditLimit
                            ? 'bg-red-600'
                            : projectedPct >= 80
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                        }`}
                        style={{ width: `${projectedPct}%` }}
                      />
                    </div>
                    {projectedBalance > creditLimit && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-400">
                        Projected balance exceeds assigned credit limit; cash settlement on delivery may be required.
                      </p>
                    )}
                  </>
                )}
              </div>

              <div className="space-y-2.5 pt-2 border-t border-[#E9EBEF] dark:border-[#30333A]">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#17191C] dark:text-[#F5F5F5]">
                    <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>Delivery Location & Map Pin</span>
                  </label>
                  <span className="text-[11px] text-[#858B95]">Search or drag map</span>
                </div>
                <DeliveryLocationPicker
                  lat={deliveryLat}
                  lng={deliveryLng}
                  address={deliveryAddress}
                  heightClass="h-56"
                  compact
                  accentColor={settings.accentColor || '#2563EB'}
                  pinLabel={currentUser?.shopName || 'Delivery Gate'}
                  depotCoords={{
                    lat: settings.depotLat,
                    lng: settings.depotLng,
                    label: `${settings.brandName} Central Hub`,
                  }}
                  onChange={(loc) => {
                    setDeliveryLat(loc.lat);
                    setDeliveryLng(loc.lng);
                    setDeliveryAddress(loc.address);
                  }}
                />
                <div>
                  <label className="block text-xs font-medium text-[#858B95] mb-1">Delivery Address & Landmark</label>
                  <textarea
                    rows={2}
                    required
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="Shop number, street, building & unloading landmark"
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Delivery / Gate Instructions (Optional)</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Morning slot preferred, call store manager on arrival..."
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 text-sm font-semibold rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-90 disabled:opacity-60 transition-opacity"
              >
                {submitting ? 'Reserving Stock & Placing Order...' : 'Place Wholesale Order (Cash on Delivery)'}
              </button>
            </>
          )}
        </form>
      </div>
      {isSignedIn && savedTemplatesSection}
      {templateModals}
    </div>
  );
}

export function ShopOrdersView({
  historyOnly = false,
  onReorderComplete,
}: {
  historyOnly?: boolean;
  onReorderComplete: () => void;
}) {
  const {
    orders,
    currentUser,
    settings,
    updatePendingOrder,
    requestOrderAmendment,
    addToCart,
    notifyToast,
  } = useApp();
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [mapOrderTarget, setMapOrderTarget] = useState<Order | null>(null);
  const [editNotesText, setEditNotesText] = useState('');
  const [editOrderAddress, setEditOrderAddress] = useState('');
  const [editOrderLat, setEditOrderLat] = useState<number>(settings.depotLat);
  const [editOrderLng, setEditOrderLng] = useState<number>(settings.depotLng);
  const [amendText, setAmendText] = useState('');
  const depotCoords = useMemo(
    () => ({ lat: settings.depotLat, lng: settings.depotLng, label: `${settings.brandName} Central Hub` }),
    [settings.depotLat, settings.depotLng, settings.brandName]
  );

  const list = useMemo(() => {
    if (!historyOnly) return orders;
    return orders.filter((o) => ['Delivered', 'Completed', 'Cancelled', 'Rejected', 'Returned'].includes(o.status));
  }, [orders, historyOnly]);

  const handleReorder = (ord: Order) => {
    ord.items.forEach((it) => addToCart(it.productId, it.quantity));
    notifyToast('success', `Loaded items from ${ord.orderNumber} into your cart.`);
    onReorderComplete();
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={historyOnly ? 'Order History' : 'My Wholesale Orders'}
        description={
          historyOnly
            ? 'Completed, cancelled, and archived orders with instant one-click reorder and PDF invoices.'
            : 'Track live fulfillment progress, download invoices, edit pending orders, or submit amendment requests.'
        }
      />

      {list.length === 0 ? (
        <EmptyState title="No orders in this list" description="Your wholesale orders will appear here once submitted." />
      ) : (
        <div className="space-y-3">
          {list.map((ord) => {
            const canEdit = canShopEditOrCancelOrder(ord.status);
            const canAmend = canShopRequestAmendment(ord.status);
            const stepIdx = getOrderStepIndex(ord.status);
            const showStepper = stepIdx >= 0;
            return (
              <div key={ord.id} className="card-shell p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono-num font-semibold text-base">{ord.orderNumber}</span>
                      <StatusText status={ord.status} />
                      <span className="text-xs text-[#858B95]">·</span>
                      <StatusText status={ord.paymentStatus} />
                    </div>
                    <div className="text-xs text-[#858B95] mt-1">
                      Placed {new Date(ord.createdAt).toLocaleString('en-IN')} · {ord.items.length} products
                      {ord.driverName ? ` · Driver: ${ord.driverName}` : ''}
                    </div>
                  </div>
                  <div className="text-right font-mono-num">
                    <div className="text-lg font-semibold">{formatCurrency(ord.grandTotal, settings.currencySymbol)}</div>
                    <div className="text-xs text-[#858B95]">
                      Paid {formatCurrency(ord.cashReceived, settings.currencySymbol)} · Due{' '}
                      {formatCurrency(ord.outstandingBalance, settings.currencySymbol)}
                    </div>
                  </div>
                </div>

                {/* Live Fulfillment Stepper */}
                {showStepper && (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 sm:gap-1.5 pt-1">
                    {ORDER_PROGRESS_STEPS.map((st, idx) => {
                      const reached = idx <= stepIdx;
                      return (
                        <div key={st.status} className="space-y-1">
                          <div
                            className={`h-1.5 rounded-full transition-colors ${
                              reached ? 'bg-[var(--accent)]' : 'bg-[#E9EBEF] dark:bg-[#30333A]'
                            }`}
                          />
                          <div
                            className={`text-[10px] truncate ${
                              reached ? 'text-[#17191C] dark:text-[#F5F5F5] font-semibold' : 'text-[#858B95]'
                            }`}
                          >
                            {st.label}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="text-xs text-[#858B95] flex flex-wrap gap-x-4 gap-y-1">
                  {ord.items.map((it) => (
                    <span key={it.productId}>
                      {it.productName} × <strong className="text-[#17191C] dark:text-[#F5F5F5] font-mono-num">{it.quantity}</strong>
                    </span>
                  ))}
                </div>

                <div className="pt-3 border-t border-[#E9EBEF] dark:border-[#30333A] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedOrder(ord);
                        setEditNotesText(ord.notes || '');
                        setEditOrderAddress(ord.deliveryAddress || currentUser?.deliveryAddress || '');
                        setEditOrderLat(
                          typeof ord.deliveryLat === 'number'
                            ? ord.deliveryLat
                            : currentUser?.deliveryLat ?? settings.depotLat
                        );
                        setEditOrderLng(
                          typeof ord.deliveryLng === 'number'
                            ? ord.deliveryLng
                            : currentUser?.deliveryLng ?? settings.depotLng
                        );
                        setAmendText('');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      {canEdit ? 'View / Edit' : canAmend ? 'Details / Request Change' : 'Order Timeline'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMapOrderTarget(ord)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>Track Route</span>
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => void updatePendingOrder(ord.id, { cancel: true })}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl text-red-600 border border-red-200 dark:border-red-900/40"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Cancel Order
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleReorder(ord)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Reorder
                    </button>
                    <button
                      type="button"
                      onClick={() => generateOrderInvoicePdf(ord, settings, currentUser, 'print')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print Bill
                    </button>
                    <button
                      type="button"
                      onClick={() => generateOrderInvoicePdf(ord, settings, currentUser, 'download')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Bill
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        title={selectedOrder ? `Order ${selectedOrder.orderNumber}` : 'Order Details'}
        subtitle={selectedOrder ? `Status: ${selectedOrder.status} · Payment: ${selectedOrder.paymentStatus}` : ''}
      >
        {selectedOrder && (
          <div className="space-y-5">
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-[#858B95]">Status Timeline</h4>
              <div className="space-y-2">
                {selectedOrder.statusHistory.map((ev, i) => (
                  <div key={i} className="flex items-start justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold">{ev.status}</span>
                      {ev.note && <span className="text-[#858B95]"> — {ev.note}</span>}
                    </div>
                    <span className="text-[#858B95] font-mono-num shrink-0">
                      {new Date(ev.timestamp).toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {canShopEditOrCancelOrder(selectedOrder.status) && (
              <div className="space-y-3 pt-3 border-t border-[#E9EBEF] dark:border-[#30333A]">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>Edit Delivery Location & Notes (Allowed while Pending)</span>
                </div>
                <DeliveryLocationPicker
                  lat={editOrderLat}
                  lng={editOrderLng}
                  address={editOrderAddress}
                  heightClass="h-56"
                  compact
                  accentColor={settings.accentColor || '#2563EB'}
                  pinLabel={selectedOrder.shopName || 'Delivery Gate'}
                  depotCoords={{
                    lat: settings.depotLat,
                    lng: settings.depotLng,
                    label: `${settings.brandName} Central Hub`,
                  }}
                  onChange={(loc) => {
                    setEditOrderLat(loc.lat);
                    setEditOrderLng(loc.lng);
                    setEditOrderAddress(loc.address);
                  }}
                />
                <input
                  value={editOrderAddress}
                  onChange={(e) => setEditOrderAddress(e.target.value)}
                  placeholder="Delivery address & gate landmark"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                />
                <div className="flex gap-2">
                  <input
                    value={editNotesText}
                    onChange={(e) => setEditNotesText(e.target.value)}
                    placeholder="Delivery / gate instructions"
                    className="flex-1 px-3 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await updatePendingOrder(selectedOrder.id, {
                        notes: editNotesText,
                        deliveryAddress: editOrderAddress,
                        deliveryLat: editOrderLat,
                        deliveryLng: editOrderLng,
                      });
                      setSelectedOrder(null);
                    }}
                    className="px-4 py-2 text-xs font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] whitespace-nowrap"
                  >
                    Save Updates
                  </button>
                </div>
              </div>
            )}

            {canShopRequestAmendment(selectedOrder.status) && (
              <div className="space-y-2 pt-3 border-t border-[#E9EBEF] dark:border-[#30333A]">
                <label className="block text-xs font-semibold">
                  Request Order Amendment (Admin approval required after confirmation)
                </label>
                <div className="flex gap-2">
                  <input
                    value={amendText}
                    onChange={(e) => setAmendText(e.target.value)}
                    placeholder="Describe quantity change or delivery slot adjustment..."
                    className="flex-1 px-3 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  />
                  <button
                    type="button"
                    disabled={!amendText.trim()}
                    onClick={async () => {
                      await requestOrderAmendment(selectedOrder.id, amendText.trim());
                      setSelectedOrder(null);
                    }}
                    className="px-4 py-2 text-xs font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] disabled:opacity-40"
                  >
                    Submit Request
                  </button>
                </div>
              </div>
            )}

            {!canShopEditOrCancelOrder(selectedOrder.status) && (() => {
              const resolved = resolveOrderCoordinates(selectedOrder, currentUser ?? undefined, depotCoords);
              return (
                <div className="space-y-2.5 pt-3 border-t border-[#E9EBEF] dark:border-[#30333A]">
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>Delivery Gate &amp; Live Hub Route</span>
                  </div>
                  <OrderDeliveryRouteMap
                    target={{
                      lat: resolved.lat,
                      lng: resolved.lng,
                      label: `${selectedOrder.orderNumber} · ${selectedOrder.shopName}`,
                      subtitle: selectedOrder.status,
                      address: selectedOrder.deliveryAddress,
                      pinSource: resolved.source,
                    }}
                    depot={depotCoords}
                    accentColor={settings.accentColor}
                    heightClass="h-56"
                  />
                </div>
              );
            })()}
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(mapOrderTarget)}
        onClose={() => setMapOrderTarget(null)}
        title={mapOrderTarget ? `Delivery Route Tracking · ${mapOrderTarget.orderNumber}` : 'Order Map'}
        subtitle={mapOrderTarget ? `${mapOrderTarget.status} · ${mapOrderTarget.deliveryAddress}` : undefined}
        maxWidth="max-w-3xl"
      >
        {mapOrderTarget && (() => {
          const resolved = resolveOrderCoordinates(mapOrderTarget, currentUser ?? undefined, depotCoords);
          return (
            <OrderDeliveryRouteMap
              target={{
                lat: resolved.lat,
                lng: resolved.lng,
                label: `${mapOrderTarget.orderNumber} · ${mapOrderTarget.shopName}`,
                subtitle: `${mapOrderTarget.status} · ${formatCurrency(mapOrderTarget.grandTotal, settings.currencySymbol)}`,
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

