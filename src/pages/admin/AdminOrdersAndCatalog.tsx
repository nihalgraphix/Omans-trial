import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  Banknote,
  BellRing,
  Check,
  CheckSquare,
  Download,
  Edit3,
  Eye,
  FileText,
  History,
  Image as ImageIcon,
  Kanban,
  LayoutGrid,
  Link2,
  List,
  Loader2,
  MapPin,
  Package,
  Plus,
  Printer,
  Search,
  SlidersHorizontal,
  Trash2,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useApp } from '../../contexts/AppContext';
import type { Category, Order, OrderItem, OrderStatus, Product, StockMovement } from '../../types';
import { LIQUID_SPRING } from '../../utils/liquidMotion';
import { exportRowsToCsv, formatCurrency } from '../../utils/accounting';
import {
  ALLOWED_ADMIN_TRANSITIONS,
  computeInventoryValuation,
  isStorefrontStockEnforced,
} from '../../utils/inventory';
import { parseBulkProductsCsv } from '../../utils/intelligence';
import { generateBatchOrdersPdf, generateInventoryReportPdf, generateOrderInvoicePdf } from '../../utils/pdf';
import {
  compressProductImageFile,
  formatProductImageBadge,
  validateProductImageUrl,
} from '../../utils/productImage';
import { summarizeOrderItems } from '../../utils/productCatalog';
import { resolveOrderCoordinates } from '../../utils/mapLocation';
import { DeliveryLocationPicker } from '../../components/maps/GoogleMapsWidgets';
import { OrderDeliveryRouteMap } from '../../components/maps/DetailedMapViews';
import { ProductShareButtons } from '../../components/shop/ProductShareButtons';
import {
  CategoryIcon,
  EmptyState,
  Modal,
  ProductImage,
  SectionHeader,
  StatCard,
  StatusText,
  UserAvatar,
} from '../../components/ui/Primitives';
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
import { LiquidSegmentedControl } from '../../components/ui/LiquidBento';
import { handleLandscapeRailWheel } from '../../utils/scrollRail';
import { OrderProductsPopup } from '../../components/admin/OrderProductsPopup';
import {
  LowStockThresholdModal,
  StockWarningBadge,
} from '../../components/admin/LowStockAlertControls';
import {
  evaluateProductStockStatus,
  normalizeLowStockConfig,
  summarizeStockAlerts,
  type StockAlertSeverity,
} from '../../utils/lowStockAlerts';
import { AnimatedSelect } from '../../components/ui/AnimatedSelect';
import { describeOrderStatusTransition } from '../../utils/orderStatusTransition';

const UNIT_SUGGESTIONS: string[] = [
  'Carton',
  'Tin',
  'Bag',
  'Box',
  'Packet',
  'Kilogram',
  'Gram',
  'Litre',
  'Millilitre',
  'Dozen',
  'Piece',
  'Jar',
  'Bottle',
];

const PIPELINE_STAGES: { status: OrderStatus; label: string; next?: OrderStatus; nextLabel?: string }[] = [
  { status: 'Pending', label: 'Pending', next: 'Approved', nextLabel: 'Approve' },
  { status: 'Approved', label: 'Approved', next: 'Delivered', nextLabel: 'Confirm Delivery' },
  { status: 'Delivered', label: 'Delivered', next: 'Completed', nextLabel: 'Complete' },
];

export function AdminOrdersView() {
  const {
    settings,
    orders,
    products,
    users,
    adminUpdateOrderStatus,
    adminEditOrder,
    adminDeleteOrder,
    updateOrderCashReceived,
    notifyToast,
  } = useApp();

  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'pipeline'>('table');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [productsPopupOrder, setProductsPopupOrder] = useState<Order | null>(null);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [editItems, setEditItems] = useState<OrderItem[]>([]);
  const [editAddress, setEditAddress] = useState('');
  const [editLat, setEditLat] = useState<number>(12.9716);
  const [editLng, setEditLng] = useState<number>(77.5946);
  const [editPhone, setEditPhone] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editStatus, setEditStatus] = useState<OrderStatus>('Pending');
  const [deleteOrderTarget, setDeleteOrderTarget] = useState<Order | null>(null);
  const [bulkDeleteOrders, setBulkDeleteOrders] = useState<Order[] | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [driverName, setDriverName] = useState('');
  const [recipientName, setRecipientName] = useState('');

  // Quick Cash Collection modal
  const [payOrder, setPayOrder] = useState<Order | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payNotes, setPayNotes] = useState('');
  const [mapOrderTarget, setMapOrderTarget] = useState<Order | null>(null);

  const sym = settings.currencySymbol;
  const depotCoords = useMemo(
    () => ({ lat: settings.depotLat, lng: settings.depotLng, label: settings.brandName }),
    [settings.depotLat, settings.depotLng, settings.brandName]
  );

  const openOrderEditor = (ord: Order) => {
    setEditingOrder(ord);
    setEditItems(ord.items.map((it) => ({ ...it })));
    setEditAddress(ord.deliveryAddress || '');
    setEditLat(typeof ord.deliveryLat === 'number' ? ord.deliveryLat : settings.depotLat);
    setEditLng(typeof ord.deliveryLng === 'number' ? ord.deliveryLng : settings.depotLng);
    setEditPhone(ord.shopPhone || '');
    setEditNotes(ord.notes || '');
    setEditStatus(ord.status);
  };

  const handleSaveEditedOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder) return;
    await adminEditOrder(editingOrder.id, {
      items: editItems,
      deliveryAddress: editAddress,
      deliveryLat: editLat,
      deliveryLng: editLng,
      shopPhone: editPhone,
      notes: editNotes,
      status: editStatus,
    });
    setEditingOrder(null);
  };

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (statusFilter !== 'All' && o.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.shopName.toLowerCase().includes(q) ||
          o.deliveryAddress.toLowerCase().includes(q) ||
          o.items.some(
            (item) =>
              item.productName.toLowerCase().includes(q) ||
              item.sku.toLowerCase().includes(q)
          )
        );
      }
      return true;
    });
  }, [orders, statusFilter, search]);

  const liveSelected = selectedOrder ? orders.find((o) => o.id === selectedOrder.id) ?? selectedOrder : null;
  const liveProductsPopupOrder = productsPopupOrder
    ? orders.find((o) => o.id === productsPopupOrder.id) ?? productsPopupOrder
    : null;

  const selectedOrdersList = useMemo(
    () => filteredOrders.filter((o) => selectedIds.has(o.id)),
    [filteredOrders, selectedIds]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedOrdersList.length === filteredOrders.length && filteredOrders.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredOrders.map((o) => o.id)));
    }
  };

  const handleBulkApprove = async () => {
    const eligible = selectedOrdersList.filter((o) => o.status === 'Pending');
    if (eligible.length === 0) {
      notifyToast('info', 'Select at least one Pending order to bulk approve.');
      return;
    }
    setBulkBusy(true);
    try {
      for (const ord of eligible) {
        await adminUpdateOrderStatus(ord.id, 'Approved', 'Bulk approved by Super Admin');
      }
      setSelectedIds(new Set());
      notifyToast('success', `Approved ${eligible.length} pending order(s).`);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkAdvance = async () => {
    const nextMap: Partial<Record<OrderStatus, OrderStatus>> = {
      Pending: 'Approved',
      Approved: 'Delivered',
      Delivered: 'Completed',
    };
    const eligible = selectedOrdersList.filter((o) => Boolean(nextMap[o.status]));
    if (eligible.length === 0) {
      notifyToast('info', 'No selected orders can be auto-advanced.');
      return;
    }
    setBulkBusy(true);
    try {
      for (const ord of eligible) {
        const nextSt = nextMap[ord.status]!;
        await adminUpdateOrderStatus(ord.id, nextSt, `Bulk advanced to ${nextSt}`);
      }
      setSelectedIds(new Set());
      notifyToast('success', `Advanced ${eligible.length} order(s) to next fulfillment stage.`);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleExportSelectedCsv = () => {
    const target = selectedOrdersList.length > 0 ? selectedOrdersList : filteredOrders;
    exportRowsToCsv(
      `orders-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'OrderNumber',
        'Date',
        'Shop',
        'ProductsAndQuantities',
        'TotalQuantity',
        'Status',
        'PaymentStatus',
        'GrandTotal',
        'CashReceived',
        'Outstanding',
        'DeliveryAddress',
      ],
      target.map((o) => {
        const summary = summarizeOrderItems(o.items);
        return [
          o.orderNumber,
          o.createdAt.slice(0, 10),
          o.shopName,
          summary.csvSummary,
          summary.totalQuantity,
          o.status,
          o.paymentStatus,
          o.grandTotal,
          o.cashReceived,
          o.outstandingBalance,
          o.deliveryAddress,
        ];
      })
    );
  };

  const handleQuickStatusUpdate = async (
    order: Order,
    nextStatus: OrderStatus,
    note: string,
    extra?: { driverName?: string; routeId?: string; recipientName?: string }
  ) => {
    setBusyOrderId(order.id);
    try {
      await adminUpdateOrderStatus(order.id, nextStatus, note, extra);
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleTransition = async (order: Order, nextStatus: OrderStatus) => {
    setBusyOrderId(order.id);
    try {
      await adminUpdateOrderStatus(order.id, nextStatus, actionNote || undefined, {
        driverName: driverName.trim() || undefined,
        recipientName: nextStatus === 'Delivered' ? recipientName || order.shopName : undefined,
      });
      setActionNote('');
      setDriverName('');
      setRecipientName('');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleRecordCash = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payOrder || !Number.isFinite(payAmount) || payAmount < 0) return;
    const ok = await updateOrderCashReceived({
      shopId: payOrder.shopId,
      orderId: payOrder.id,
      totalCashReceived: payAmount,
      method: 'Cash on Delivery',
      notes: payNotes || `Updated cash received for ${payOrder.orderNumber}`,
    });
    if (ok) {
      setPayOrder(null);
      setPayAmount(0);
      setPayNotes('');
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Orders Management"
        description="Real-time order approval, bulk fulfillment actions, pipeline board, stock deduction, cash collection, and PDF invoicing."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <LiquidSegmentedControl<'table' | 'pipeline'>
              value={viewMode}
              onChange={setViewMode}
              ariaLabel="Orders view mode"
              options={[
                { id: 'table', label: 'Table', icon: <List className="w-3.5 h-3.5" /> },
                { id: 'pipeline', label: 'Pipeline', icon: <Kanban className="w-3.5 h-3.5" /> },
              ]}
            />
            <button
              type="button"
              onClick={handleExportSelectedCsv}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() =>
                generateBatchOrdersPdf(
                  selectedOrdersList.length > 0 ? selectedOrdersList : filteredOrders,
                  settings
                )
              }
              className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Batch PDF</span>
            </button>
          </div>
        }
      />

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
        {viewMode === 'table' ? (
          <div
            data-lenis-prevent
            onWheel={(e) => {
              if (e.currentTarget.scrollWidth > e.currentTarget.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                e.currentTarget.scrollLeft += e.deltaY;
              }
            }}
            className="landscape-scroll-rail flex items-center flex-nowrap overflow-x-auto max-w-full min-w-0 lg:flex-1 p-1.5 rounded-full bg-[#EFEFF2]/90 dark:bg-[#1E2128]/90 backdrop-blur-md border border-black/[0.045] dark:border-white/[0.07] shadow-[inset_0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-[inset_0_1px_2px_rgba(0,0,0,0.3)] gap-1"
            role="tablist"
            aria-label="Filter orders by status"
          >
            {['All', 'Pending', 'Approved', 'Delivered', 'Completed', 'Amendment Requested', 'Delivery Failed', 'Cancelled'].map(
              (st) => {
                const isActive = statusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setStatusFilter(st)}
                    className={`relative snap-start shrink-0 px-3.5 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap transition-colors duration-200 ${
                      isActive
                        ? 'text-[var(--accent-foreground)]'
                        : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#17191C] dark:hover:text-white hover:bg-black/[0.03] dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="orders-status-filter-pill"
                        transition={LIQUID_SPRING}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-full bg-[var(--accent)] shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{st}</span>
                  </button>
                );
              }
            )}
          </div>
        ) : (
          <p className="text-xs text-[#858B95]">
            Fulfillment Pipeline · Advance orders across stages in one click or inspect any order card.
          </p>
        )}
        <div className="relative w-full lg:w-64 shrink-0">
          <Search className="w-4 h-4 text-[#858B95] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order #, shop, or product..."
            aria-label="Search orders"
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
          />
        </div>
      </div>

      {/* Bulk Action Bar */}
      {viewMode === 'table' && selectedOrdersList.length > 0 && (
        <div className="card-shell px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-[var(--accent-soft)] border-[var(--accent)]/25">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <CheckSquare className="w-4 h-4 text-[var(--accent)]" />
            <span className="font-mono-num">{selectedOrdersList.length}</span>
            <span>order(s) selected</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void handleBulkApprove()}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] disabled:opacity-50 whitespace-nowrap"
            >
              Bulk Approve Pending
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void handleBulkAdvance()}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] disabled:opacity-50 whitespace-nowrap"
            >
              Advance Stage
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => setBulkDeleteOrders(selectedOrdersList)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-700 text-white disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete ({selectedOrdersList.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#858B95] hover:text-[#17191C] dark:hover:text-white"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {viewMode === 'pipeline' ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {PIPELINE_STAGES.map((stage) => {
            const stageOrders = orders.filter((o) => {
              if (o.status !== stage.status) return false;
              if (!search.trim()) return true;
              const q = search.toLowerCase();
              return (
                o.orderNumber.toLowerCase().includes(q) ||
                o.shopName.toLowerCase().includes(q) ||
                o.items.some(
                  (item) =>
                    item.productName.toLowerCase().includes(q) ||
                    item.sku.toLowerCase().includes(q)
                )
              );
            });
            const stageTotal = stageOrders.reduce((s, o) => s + o.grandTotal, 0);
            return (
              <div key={stage.status} className="card-shell p-3.5 flex flex-col gap-3 min-h-[340px]">
                <div className="flex items-center justify-between pb-2.5 border-b border-[#E9EBEF] dark:border-[#30333A]">
                  <div>
                    <div className="text-xs font-semibold">{stage.label}</div>
                    <div className="text-[11px] text-[#858B95] font-mono-num">
                      {stageOrders.length} · {formatCurrency(stageTotal, sym)}
                    </div>
                  </div>
                </div>
                <div className="space-y-2.5 flex-1">
                  {stageOrders.length === 0 ? (
                    <div className="text-[11px] text-[#858B95] py-8 text-center">No orders</div>
                  ) : (
                    stageOrders.map((ord) => {
                      const ordShop = users.find((u) => u.uid === ord.shopId);
                      const summary = summarizeOrderItems(ord.items, 3);
                      return (
                      <div
                        key={ord.id}
                        className="p-3 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/70 dark:bg-[#22252B]/60 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <UserAvatar
                              src={resolveEffectiveAvatarUrl(ordShop)}
                              name={ord.shopName}
                              fallbackName={ordShop?.fullName}
                              size="xs"
                            />
                            <div className="min-w-0">
                              <div className="font-mono-num text-xs font-semibold">{ord.orderNumber}</div>
                              <div className="text-xs font-medium truncate">{ord.shopName}</div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(ord)}
                            aria-label={`Inspect ${ord.orderNumber}`}
                            className="p-1 rounded-lg text-[#858B95] hover:text-[var(--accent)] shrink-0"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setProductsPopupOrder(ord)}
                          aria-label={`View ordered products and quantities for ${ord.orderNumber}`}
                          className="w-full text-left pt-1.5 pb-1 px-1.5 -mx-1.5 rounded-lg border-t border-[#E9EBEF]/70 dark:border-[#30333A]/70 space-y-1 hover:bg-white/80 dark:hover:bg-[#191B20]/80 transition-colors group cursor-pointer"
                        >
                          {summary.visibleItems.map((it) => (
                            <div
                              key={it.productId}
                              className="flex items-baseline justify-between gap-2 text-[11px]"
                            >
                              <span className="truncate text-[#17191C] dark:text-[#E5E7EB]">
                                {it.productName}
                              </span>
                              <span className="font-mono-num font-semibold text-[#5A6170] dark:text-[#A8B0BE] shrink-0">
                                ×{it.quantity} {it.unitType}
                              </span>
                            </div>
                          ))}
                          <div className="text-[10px] font-semibold text-[var(--accent)] group-hover:underline">
                            {summary.hiddenCount > 0
                              ? `+${summary.hiddenCount} more product${summary.hiddenCount === 1 ? '' : 's'} · View all`
                              : 'View products & qty'}
                          </div>
                        </button>
                        <div className="flex items-center justify-between text-[11px] font-mono-num pt-1 border-t border-[#E9EBEF]/70 dark:border-[#30333A]/70">
                          <span className="font-semibold">{formatCurrency(ord.grandTotal, sym)}</span>
                          <span className="text-[#858B95]">
                            {summary.itemCount} item{summary.itemCount === 1 ? '' : 's'} · {summary.totalQuantity} qty
                          </span>
                        </div>
                        {stage.next && (
                          <button
                            type="button"
                            disabled={busyOrderId === ord.id}
                            onClick={() =>
                              void handleQuickStatusUpdate(
                                ord,
                                stage.next!,
                                stage.next === 'Delivered'
                                  ? 'Delivery confirmed from pipeline'
                                  : `Advanced to ${stage.next} from pipeline`,
                                stage.next === 'Delivered' ? { recipientName: ord.shopName } : undefined
                              )
                            }
                            className="w-full py-1.5 rounded-lg text-[11px] font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 disabled:opacity-60 inline-flex items-center justify-center gap-1"
                          >
                            <span>{busyOrderId === ord.id ? 'Updating...' : stage.nextLabel}</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card-shell overflow-hidden">
          {filteredOrders.length === 0 ? (
            <EmptyState title="No matching orders" description="Orders submitted by shops will appear here in real time." />
          ) : (
            <>
              {/* Mobile Order Cards */}
              <div className="md:hidden divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                {filteredOrders.map((o) => {
                  const shop = users.find((u) => u.uid === o.shopId);
                  const checked = selectedIds.has(o.id);
                  const summary = summarizeOrderItems(o.items, 3);
                  return (
                    <div
                      key={`mob-${o.id}`}
                      className={`p-4 space-y-3 ${checked ? 'bg-[var(--accent-soft)]/40' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            aria-label={`Select order ${o.orderNumber}`}
                            checked={checked}
                            onChange={() => toggleSelect(o.id)}
                            className="mt-1 shrink-0"
                          />
                          <UserAvatar
                            src={resolveEffectiveAvatarUrl(shop)}
                            name={o.shopName}
                            fallbackName={shop?.fullName}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => setSelectedOrder(o)}
                              className="font-mono-num text-xs font-bold text-[var(--accent)] text-left"
                            >
                              {o.orderNumber}
                            </button>
                            <div className="text-sm font-semibold truncate">{o.shopName}</div>
                            <div className="text-[11px] text-[#858B95] truncate">
                              {new Date(o.createdAt).toLocaleDateString('en-IN')} · {o.deliveryAddress}
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <StatusText status={o.status} />
                          <div className="text-[11px] text-[#858B95] mt-0.5">{o.paymentStatus}</div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setProductsPopupOrder(o)}
                        className="w-full text-left rounded-xl p-2.5 bg-[#F7F8FA] dark:bg-[#101114] border border-[#E9EBEF] dark:border-[#30333A] space-y-1"
                      >
                        {summary.visibleItems.map((item) => (
                          <div key={`${o.id}-m-${item.productId}`} className="flex justify-between gap-2 text-xs">
                            <span className="truncate font-medium">{item.productName}</span>
                            <span className="font-mono-num text-[#858B95] shrink-0">
                              × {item.quantity} {item.unitType}
                            </span>
                          </div>
                        ))}
                        <div className="flex items-center justify-between text-[11px] pt-1 border-t border-[#E9EBEF]/70 dark:border-[#30333A]/70 text-[var(--accent)] font-semibold">
                          <span>
                            {summary.itemCount} item{summary.itemCount === 1 ? '' : 's'} · {summary.totalQuantity} qty
                          </span>
                          <span>{summary.hiddenCount > 0 ? `+${summary.hiddenCount} more` : 'View details'}</span>
                        </div>
                      </button>

                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div className="p-2 rounded-xl bg-[#F7F8FA] dark:bg-[#101114]">
                          <div className="text-[10px] text-[#858B95]">Total</div>
                          <div className="font-mono-num font-semibold">{formatCurrency(o.grandTotal, sym)}</div>
                        </div>
                        <div className="p-2 rounded-xl bg-[#F7F8FA] dark:bg-[#101114]">
                          <div className="text-[10px] text-[#858B95]">Paid</div>
                          <div className="font-mono-num font-semibold text-emerald-600 dark:text-emerald-400">
                            {formatCurrency(o.cashReceived, sym)}
                          </div>
                        </div>
                        <div className="p-2 rounded-xl bg-[#F7F8FA] dark:bg-[#101114]">
                          <div className="text-[10px] text-[#858B95]">Due</div>
                          <div className="font-mono-num font-semibold text-amber-600 dark:text-amber-400">
                            {formatCurrency(o.outstandingBalance, sym)}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-1.5">
                          {o.status === 'Pending' && (
                            <button
                              type="button"
                              disabled={busyOrderId === o.id}
                              onClick={() =>
                                void handleQuickStatusUpdate(o, 'Approved', 'Order approved for delivery')
                              }
                              className="px-3 py-2 min-h-[38px] rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] disabled:opacity-60"
                            >
                              {busyOrderId === o.id ? 'Approving...' : 'Approve'}
                            </button>
                          )}
                          {o.status === 'Approved' && (
                            <button
                              type="button"
                              disabled={busyOrderId === o.id}
                              onClick={() =>
                                void handleQuickStatusUpdate(
                                  o,
                                  'Delivered',
                                  'Delivery confirmed by executive',
                                  { recipientName: o.shopName }
                                )
                              }
                              className="px-3 py-2 min-h-[38px] rounded-xl text-xs font-semibold text-white bg-emerald-600 disabled:opacity-60"
                            >
                              {busyOrderId === o.id ? 'Confirming...' : 'Deliver'}
                            </button>
                          )}
                          {o.outstandingBalance > 0 && !['Pending', 'Rejected', 'Cancelled', 'Returned'].includes(o.status) && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayOrder(o);
                                setPayAmount(o.cashReceived);
                              }}
                              aria-label={`Record cash for ${o.orderNumber}`}
                              className="p-2 min-h-[38px] min-w-[38px] rounded-xl border border-[#E9EBEF] dark:border-[#30333A] text-emerald-600 flex items-center justify-center"
                            >
                              <Banknote className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => generateOrderInvoicePdf(o, settings, shop, 'print')}
                            aria-label={`Print bill ${o.orderNumber}`}
                            title="Print Order Bill"
                            className="p-2 min-h-[38px] min-w-[38px] rounded-xl border border-[#E9EBEF] dark:border-[#30333A] flex items-center justify-center"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => generateOrderInvoicePdf(o, settings, shop, 'download')}
                            aria-label={`Download bill ${o.orderNumber}`}
                            title="Download Order Bill"
                            className="p-2 min-h-[38px] min-w-[38px] rounded-xl border border-[#E9EBEF] dark:border-[#30333A] flex items-center justify-center"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openOrderEditor(o)}
                            aria-label={`Edit order ${o.orderNumber}`}
                            className="p-2 min-h-[38px] min-w-[38px] rounded-xl border border-[#E9EBEF] dark:border-[#30333A] flex items-center justify-center"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setMapOrderTarget(o)}
                            aria-label={`View delivery route map for ${o.orderNumber}`}
                            className="p-2 min-h-[38px] min-w-[38px] rounded-xl border border-[#E9EBEF] dark:border-[#30333A] text-[var(--accent)] flex items-center justify-center"
                          >
                            <MapPin className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(o)}
                            aria-label={`Inspect order ${o.orderNumber}`}
                            className="p-2 min-h-[38px] min-w-[38px] rounded-xl border border-[#E9EBEF] dark:border-[#30333A] flex items-center justify-center"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteOrderTarget(o)}
                            aria-label={`Delete order ${o.orderNumber}`}
                            className="p-2 min-h-[38px] min-w-[38px] rounded-xl border border-[#E9EBEF] dark:border-[#30333A] text-red-600 flex items-center justify-center"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-[#858B95] border-b border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/70 dark:bg-[#22252B]/40">
                    <th className="py-3 pl-4 pr-2 w-8">
                      <input
                        type="checkbox"
                        aria-label="Select all visible orders"
                        checked={filteredOrders.length > 0 && selectedOrdersList.length === filteredOrders.length}
                        onChange={toggleSelectAll}
                      />
                    </th>
                    <th className="py-3 px-4 font-medium">Order #</th>
                    <th className="py-3 px-4 font-medium">Shop & Location</th>
                    <th className="py-3 px-4 font-medium">Ordered Products & Qty</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Total</th>
                    <th className="py-3 px-4 font-medium text-right">Cash Recd</th>
                    <th className="py-3 px-4 font-medium text-right">Outstanding</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                  {filteredOrders.map((o) => {
                    const shop = users.find((u) => u.uid === o.shopId);
                    const checked = selectedIds.has(o.id);
                    const summary = summarizeOrderItems(o.items, 3);
                    return (
                      <tr
                        key={o.id}
                        className={`align-top hover:bg-[#F7F8FA]/60 dark:hover:bg-[#22252B]/30 ${
                          checked ? 'bg-[var(--accent-soft)]/50' : ''
                        }`}
                      >
                        <td className="py-3.5 pl-4 pr-2">
                          <input
                            type="checkbox"
                            aria-label={`Select order ${o.orderNumber}`}
                            checked={checked}
                            onChange={() => toggleSelect(o.id)}
                          />
                        </td>
                        <td className="py-3.5 px-4">
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(o)}
                            className="font-mono-num text-xs font-semibold hover:text-[var(--accent)] transition-colors text-left"
                          >
                            {o.orderNumber}
                          </button>
                          <div className="text-[11px] text-[#858B95]">
                            {new Date(o.createdAt).toLocaleDateString('en-IN')}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <UserAvatar
                              src={resolveEffectiveAvatarUrl(shop)}
                              name={o.shopName}
                              fallbackName={shop?.fullName}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="font-medium truncate max-w-[180px]">{o.shopName}</div>
                              <div className="text-xs text-[#858B95] truncate max-w-[180px]">{o.deliveryAddress}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 min-w-[230px] max-w-[300px]">
                          <button
                            type="button"
                            onClick={() => setProductsPopupOrder(o)}
                            aria-label={`View ordered products and quantities for ${o.orderNumber}`}
                            className="w-full text-left rounded-xl p-2 transition-colors hover:bg-[#F1F3F7] dark:hover:bg-[#262A32] group cursor-pointer space-y-1"
                          >
                            {summary.visibleItems.map((item) => (
                              <div
                                key={`${o.id}-${item.productId}`}
                                className="flex items-baseline justify-between gap-3 text-xs"
                              >
                                <span className="font-medium text-[#17191C] dark:text-[#F5F5F5] truncate">
                                  {item.productName}
                                </span>
                                <span className="font-mono-num font-semibold text-[#5A6170] dark:text-[#A8B0BE] whitespace-nowrap shrink-0">
                                  × {item.quantity} {item.unitType}
                                </span>
                              </div>
                            ))}
                            <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-[#858B95] font-mono-num">
                              <span>
                                {summary.itemCount} product{summary.itemCount === 1 ? '' : 's'} · {summary.totalQuantity} total qty
                              </span>
                              <span className="font-sans font-semibold text-[var(--accent)] group-hover:underline whitespace-nowrap">
                                {summary.hiddenCount > 0 ? `+${summary.hiddenCount} more` : 'View all'}
                              </span>
                            </div>
                          </button>
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusText status={o.status} />
                          <div className="text-[11px] text-[#858B95] mt-0.5">{o.paymentStatus}</div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-num font-medium">
                          {formatCurrency(o.grandTotal, sym)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-num text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(o.cashReceived, sym)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-num text-amber-600 dark:text-amber-400">
                          {formatCurrency(o.outstandingBalance, sym)}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {o.status === 'Pending' && (
                              <button
                                type="button"
                                disabled={busyOrderId === o.id}
                                onClick={() =>
                                  void handleQuickStatusUpdate(o, 'Approved', 'Order approved for delivery')
                                }
                                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] hover:opacity-95 disabled:opacity-60"
                              >
                                {busyOrderId === o.id ? 'Approving...' : 'Approve'}
                              </button>
                            )}
                            {o.status === 'Approved' && (
                              <button
                                type="button"
                                disabled={busyOrderId === o.id}
                                onClick={() =>
                                  void handleQuickStatusUpdate(
                                    o,
                                    'Delivered',
                                    'Delivery confirmed by executive',
                                    { recipientName: o.shopName }
                                  )
                                }
                                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap"
                              >
                                {busyOrderId === o.id ? 'Confirming...' : 'Confirm Delivery'}
                              </button>
                            )}
                            {o.outstandingBalance > 0 && !['Pending', 'Rejected', 'Cancelled', 'Returned'].includes(o.status) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayOrder(o);
                                  setPayAmount(o.cashReceived);
                                }}
                                aria-label={`Record cash for ${o.orderNumber}`}
                                className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-emerald-500 text-emerald-600"
                                title="Record Cash Payment"
                              >
                                <Banknote className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => generateOrderInvoicePdf(o, settings, shop, 'print')}
                              aria-label={`Print bill ${o.orderNumber}`}
                              className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                              title="Print Order Bill"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => generateOrderInvoicePdf(o, settings, shop, 'download')}
                              aria-label={`Download bill ${o.orderNumber}`}
                              className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                              title="Download Order Bill"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openOrderEditor(o)}
                              aria-label={`Edit order ${o.orderNumber}`}
                              className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                              title="Edit Order"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setMapOrderTarget(o)}
                              aria-label={`View delivery route map for ${o.orderNumber}`}
                              className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)] text-[var(--accent)]"
                              title="Delivery Gate & Route Map"
                            >
                              <MapPin className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedOrder(o)}
                              aria-label={`Inspect order ${o.orderNumber}`}
                              className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                              title="Manage Order"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteOrderTarget(o)}
                              aria-label={`Delete order ${o.orderNumber}`}
                              className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-red-500 text-red-600"
                              title="Delete Order"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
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
      )}

      {/* Order Detail & Lifecycle Modal */}
      <Modal
        open={Boolean(liveSelected)}
        onClose={() => setSelectedOrder(null)}
        title={liveSelected ? `Order ${liveSelected.orderNumber}` : ''}
        subtitle={liveSelected ? `${liveSelected.shopName} · ${liveSelected.deliveryAddress}` : ''}
        maxWidth="max-w-3xl"
      >
        {liveSelected && (() => {
          const modalShop = users.find((u) => u.uid === liveSelected.shopId);
          return (
          <div className="space-y-5">
            <div className="flex items-center gap-3 p-3 rounded-2xl bg-[#F7F8FA] dark:bg-[#101114] border border-[#E9EBEF] dark:border-[#30333A]">
              <UserAvatar
                src={resolveEffectiveAvatarUrl(modalShop)}
                name={liveSelected.shopName}
                fallbackName={modalShop?.fullName}
                size="md"
              />
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{liveSelected.shopName}</div>
                <div className="text-xs text-[#858B95] truncate">
                  {modalShop?.ownerName || modalShop?.fullName || 'Shop Partner'}
                  {liveSelected.shopPhone || modalShop?.phone ? ` · ${liveSelected.shopPhone || modalShop?.phone}` : ''}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-[#22252B]">
                <div className="text-[#858B95]">Status</div>
                <div className="mt-1"><StatusText status={liveSelected.status} /></div>
              </div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-[#22252B]">
                <div className="text-[#858B95]">Order Value</div>
                <div className="font-mono-num font-semibold mt-1">{formatCurrency(liveSelected.grandTotal, sym)}</div>
              </div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-[#22252B]">
                <div className="text-[#858B95]">Cash Received</div>
                <div className="font-mono-num font-semibold text-emerald-600 mt-1">{formatCurrency(liveSelected.cashReceived, sym)}</div>
              </div>
              <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-[#22252B]">
                <div className="text-[#858B95]">Receivable</div>
                <div className="font-mono-num font-semibold text-amber-600 mt-1">{formatCurrency(liveSelected.outstandingBalance, sym)}</div>
              </div>
            </div>

            {liveSelected.amendmentNote && (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
                <strong>Shop Amendment Request:</strong> {liveSelected.amendmentNote}
              </div>
            )}

            {(() => {
              const resolved = resolveOrderCoordinates(liveSelected, modalShop, depotCoords);
              return (
                <div className="p-3.5 rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/60 dark:bg-[#101114]/60 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>Delivery Gate &amp; Dispatch Route</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const target = liveSelected;
                        setSelectedOrder(null);
                        openOrderEditor(target);
                      }}
                      className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
                    >
                      Edit Pin
                    </button>
                  </div>
                  <OrderDeliveryRouteMap
                    target={{
                      lat: resolved.lat,
                      lng: resolved.lng,
                      label: `${liveSelected.orderNumber} · ${liveSelected.shopName}`,
                      subtitle: liveSelected.status,
                      address: liveSelected.deliveryAddress,
                      pinSource: resolved.source,
                    }}
                    depot={depotCoords}
                    accentColor={settings.accentColor}
                    heightClass="h-56"
                  />
                </div>
              );
            })()}

            <div>
              {(() => {
                const detailSummary = summarizeOrderItems(liveSelected.items);
                return (
                  <>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <h3 className="text-xs font-semibold text-[#858B95]">
                        Ordered Products & Quantities
                      </h3>
                      <span className="text-xs font-mono-num text-[#858B95]">
                        {detailSummary.itemCount} product{detailSummary.itemCount === 1 ? '' : 's'} · {detailSummary.totalQuantity} total qty
                      </span>
                    </div>
                    <div className="border border-[#E9EBEF] dark:border-[#30333A] rounded-xl overflow-hidden">
                      <table className="w-full text-xs">
                        <thead className="bg-[#F7F8FA] dark:bg-[#22252B] text-[#858B95]">
                          <tr>
                            <th className="py-2 px-3 text-left">Product</th>
                            <th className="py-2 px-3 text-right">Qty</th>
                            <th className="py-2 px-3 text-right">Unit Price</th>
                            <th className="py-2 px-3 text-right">Line Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                          {liveSelected.items.map((item) => (
                            <tr key={item.productId}>
                              <td className="py-2 px-3">
                                <div className="font-medium">{item.productName}</div>
                                <div className="text-[#858B95] font-mono-num">{item.sku}</div>
                              </td>
                              <td className="py-2 px-3 text-right font-mono-num font-semibold">
                                {item.quantity} {item.unitType}
                              </td>
                              <td className="py-2 px-3 text-right font-mono-num">
                                {formatCurrency(item.unitPrice, sym)}
                              </td>
                              <td className="py-2 px-3 text-right font-mono-num font-semibold">
                                {formatCurrency(item.lineTotal, sym)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="bg-[#F7F8FA]/80 dark:bg-[#22252B]/60 border-t border-[#E9EBEF] dark:border-[#30333A] font-semibold">
                          <tr>
                            <td className="py-2 px-3 text-left">Total</td>
                            <td className="py-2 px-3 text-right font-mono-num">
                              {detailSummary.totalQuantity} qty
                            </td>
                            <td className="py-2 px-3" />
                            <td className="py-2 px-3 text-right font-mono-num">
                              {formatCurrency(liveSelected.grandTotal, sym)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </>
                );
              })()}
            </div>

            {/* Lifecycle Transitions */}
            {ALLOWED_ADMIN_TRANSITIONS[liveSelected.status]?.length > 0 && (
              <div className="space-y-3 pt-3 border-t border-[#E9EBEF] dark:border-[#30333A]">
                <h3 className="text-xs font-semibold text-[#858B95]">Advance Order Lifecycle</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={driverName}
                    onChange={(e) => setDriverName(e.target.value)}
                    aria-label="Assign delivery driver"
                    placeholder="Assign Driver Name (optional)"
                    className="px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                  />
                  <input
                    type="text"
                    value={actionNote}
                    onChange={(e) => setActionNote(e.target.value)}
                    placeholder="Status note / rejection reason / proof remarks"
                    className="px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                  />
                </div>
                {(liveSelected.status === 'Approved' || liveSelected.status === 'Delivery Failed') && (
                  <input
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Delivery Proof: Recipient full name (optional)"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                  />
                )}
                <div className="flex flex-wrap gap-2">
                  {ALLOWED_ADMIN_TRANSITIONS[liveSelected.status].map((nextSt) => (
                    <button
                      key={nextSt}
                      type="button"
                      disabled={busyOrderId === liveSelected.id}
                      onClick={() => void handleTransition(liveSelected, nextSt)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-opacity disabled:opacity-60 ${
                        nextSt === 'Rejected' || nextSt === 'Cancelled' || nextSt === 'Returned'
                          ? 'border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10'
                          : nextSt === 'Delivered'
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95'
                      }`}
                    >
                      {busyOrderId === liveSelected.id
                        ? 'Updating...'
                        : nextSt === 'Delivered'
                        ? 'Confirm Delivery'
                        : `Mark as ${nextSt}`}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Documents & History */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E9EBEF] dark:border-[#30333A]">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    generateOrderInvoicePdf(
                      liveSelected,
                      settings,
                      users.find((u) => u.uid === liveSelected.shopId),
                      'print'
                    )
                  }
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)] inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Bill</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    generateOrderInvoicePdf(
                      liveSelected,
                      settings,
                      users.find((u) => u.uid === liveSelected.shopId),
                      'download'
                    )
                  }
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Bill</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    generateOrderInvoicePdf(
                      liveSelected,
                      settings,
                      users.find((u) => u.uid === liveSelected.shopId),
                      'challan'
                    )
                  }
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] inline-flex items-center gap-1.5"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Delivery Challan PDF</span>
                </button>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-[#858B95] mb-2">Timestamped Status History</h3>
              <div className="space-y-1.5 text-xs">
                {liveSelected.statusHistory.map((ev, idx) => (
                  <div key={`${ev.timestamp}-${idx}`} className="flex items-center justify-between text-[#858B95]">
                    <span>
                      <strong className="text-[#17191C] dark:text-[#F5F5F5]">{ev.status}</strong> by {ev.actor}
                      {ev.note ? ` — ${ev.note}` : ''}
                    </span>
                    <span className="font-mono-num">{new Date(ev.timestamp).toLocaleString('en-IN')}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          );
        })()}
      </Modal>

      {/* Cash Collection Modal */}
      <Modal
        open={Boolean(payOrder)}
        onClose={() => setPayOrder(null)}
        title="Update Cash Received"
        subtitle={payOrder ? `${payOrder.orderNumber} · ${payOrder.shopName}` : ''}
        maxWidth="max-w-md"
      >
        {payOrder && (
          <form onSubmit={handleRecordCash} className="space-y-4">
            <div className="border border-[#E9EBEF] dark:border-[#30333A] rounded-xl overflow-hidden">
              <div className="px-3 py-2 bg-[#F7F8FA] dark:bg-[#22252B] text-[11px] font-semibold text-[#858B95] flex items-center justify-between">
                <span>Ordered Products</span>
                <span className="font-mono-num">
                  {summarizeOrderItems(payOrder.items).totalQuantity} total qty
                </span>
              </div>
              <div className="divide-y divide-[#E9EBEF] dark:divide-[#30333A] max-h-32 overflow-y-auto">
                {payOrder.items.map((it) => (
                  <div
                    key={it.productId}
                    className="px-3 py-1.5 text-xs flex items-center justify-between gap-2"
                  >
                    <span className="truncate font-medium">{it.productName}</span>
                    <span className="font-mono-num text-[#858B95] whitespace-nowrap shrink-0">
                      × {it.quantity} {it.unitType} · {formatCurrency(it.lineTotal, sym)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F7F8FA] dark:bg-[#22252B] text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-[#858B95]">Order Total:</span>
                <span className="font-mono-num font-semibold">{formatCurrency(payOrder.grandTotal, sym)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#858B95]">Already Collected:</span>
                <span className="font-mono-num text-emerald-600">{formatCurrency(payOrder.cashReceived, sym)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#858B95]">Remaining Receivable:</span>
                <span className="font-mono-num text-amber-600 font-semibold">{formatCurrency(payOrder.outstandingBalance, sym)}</span>
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1 gap-2">
                <label className="block text-xs font-medium" htmlFor="pay-cash-amt">
                  Cash Received ({sym}) *
                </label>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPayAmount(Math.round((payOrder.grandTotal / 2) * 100) / 100)}
                    className="px-2 py-0.5 rounded-md text-[11px] font-medium border border-[#E9EBEF] dark:border-[#30333A]"
                  >
                    50%
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayAmount(payOrder.grandTotal)}
                    className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)]"
                  >
                    Full Paid ({formatCurrency(payOrder.grandTotal, sym)})
                  </button>
                </div>
              </div>
              <input
                id="pay-cash-amt"
                type="number"
                required
                min={0}
                max={payOrder.grandTotal}
                step="0.01"
                value={payAmount}
                onChange={(e) => setPayAmount(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num"
              />
              <p className="text-[11px] text-[#858B95] mt-1">
                Edit the total cash received (replaces {formatCurrency(payOrder.cashReceived, sym)} instead of adding).
              </p>
              {Number.isFinite(payAmount) && payAmount >= 0 && payAmount <= payOrder.grandTotal + 0.01 && Math.abs(payAmount - payOrder.cashReceived) > 0.009 && (
                <div className="mt-2 p-2.5 rounded-xl bg-[#F7F8FA] dark:bg-[#22252B] text-[11.5px] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[#858B95]">
                    Adjustment:{' '}
                    <strong className={`font-mono-num ${payAmount - payOrder.cashReceived >= 0 ? 'text-emerald-600' : 'text-amber-600'}`}>
                      {payAmount - payOrder.cashReceived >= 0 ? '+' : ''}
                      {formatCurrency(payAmount - payOrder.cashReceived, sym)}
                    </strong>
                  </span>
                  <span className="text-[#858B95]">
                    New Due:{' '}
                    <strong className="font-mono-num">
                      {formatCurrency(Math.max(0, payOrder.grandTotal - payAmount), sym)}
                    </strong>
                  </span>
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" htmlFor="pay-cash-note">Notes</label>
              <input
                id="pay-cash-note"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Partial COD or counter settlement remarks"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPayOrder(null)} className="px-4 py-2 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A]">Cancel</button>
              <button type="submit" disabled={!Number.isFinite(payAmount) || payAmount < 0 || payAmount > payOrder.grandTotal + 0.01 || Math.abs(payAmount - payOrder.cashReceived) <= 0.009} className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45">
                Save Cash Received
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Ordered Products & Quantities Popup */}
      <OrderProductsPopup
        order={liveProductsPopupOrder}
        shop={liveProductsPopupOrder ? users.find((u) => u.uid === liveProductsPopupOrder.shopId) : undefined}
        products={products}
        currencySymbol={sym}
        depotCoords={depotCoords}
        accentColor={settings.accentColor}
        onClose={() => setProductsPopupOrder(null)}
        onManageOrder={(ord) => setSelectedOrder(ord)}
      />

      {/* Quick Order Delivery Map Modal */}
      <Modal
        open={Boolean(mapOrderTarget)}
        onClose={() => setMapOrderTarget(null)}
        title={mapOrderTarget ? `Delivery Gate & Route · ${mapOrderTarget.orderNumber}` : 'Order Map'}
        subtitle={mapOrderTarget ? `${mapOrderTarget.shopName} · ${mapOrderTarget.deliveryAddress}` : undefined}
        maxWidth="max-w-3xl"
      >
        {mapOrderTarget && (() => {
          const shop = users.find((u) => u.uid === mapOrderTarget.shopId);
          const resolved = resolveOrderCoordinates(mapOrderTarget, shop, depotCoords);
          return (
            <div className="space-y-4">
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
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const ord = mapOrderTarget;
                    setMapOrderTarget(null);
                    openOrderEditor(ord);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                >
                  Edit Pin Coordinates
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const ord = mapOrderTarget;
                    setMapOrderTarget(null);
                    setSelectedOrder(ord);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)]"
                >
                  Manage Lifecycle
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Edit Order Modal */}
      <Modal
        open={Boolean(editingOrder)}
        onClose={() => setEditingOrder(null)}
        title={editingOrder ? `Edit Order ${editingOrder.orderNumber}` : 'Edit Order'}
        subtitle={editingOrder ? editingOrder.shopName : undefined}
        maxWidth="max-w-2xl"
      >
        {editingOrder && (
          <form onSubmit={handleSaveEditedOrder} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="edit-ord-status">Order Status</label>
                <AnimatedSelect
                  id="edit-ord-status"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as OrderStatus)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                >
                  {['Pending', 'Approved', 'Delivered', 'Completed', 'Amendment Requested', 'Delivery Failed', 'Cancelled', 'Rejected', 'Returned'].map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </AnimatedSelect>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="edit-ord-phone">Shop Phone</label>
                <input
                  id="edit-ord-phone"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                />
              </div>
            </div>
            {(() => {
              const transitionHint = describeOrderStatusTransition(
                editingOrder.status,
                editStatus,
                editingOrder.statusHistory
              );
              if (!transitionHint) return null;
              return (
                <div className="rounded-xl border border-amber-300/70 dark:border-amber-500/35 bg-amber-50/90 dark:bg-amber-500/10 px-3 py-2 text-[11px] font-medium text-amber-800 dark:text-amber-200 leading-relaxed">
                  {transitionHint}
                </div>
              );
            })()}
            <div className="space-y-2.5 rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold" htmlFor="edit-ord-addr">
                  <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>Delivery Location & Map Pin *</span>
                </label>
                <span className="text-[11px] text-[#858B95]">Search or drag map to update pin</span>
              </div>
              <DeliveryLocationPicker
                lat={editLat}
                lng={editLng}
                address={editAddress}
                heightClass="h-56"
                compact
                accentColor={settings.accentColor || '#2563EB'}
                pinLabel={editingOrder.shopName || 'Delivery Stop'}
                depotCoords={{
                  lat: settings.depotLat,
                  lng: settings.depotLng,
                  label: `${settings.brandName} Central Hub`,
                }}
                onChange={(loc) => {
                  setEditLat(loc.lat);
                  setEditLng(loc.lng);
                  setEditAddress(loc.address);
                }}
              />
              <input
                id="edit-ord-addr"
                required
                value={editAddress}
                onChange={(e) => setEditAddress(e.target.value)}
                placeholder="Street, building, unloading gate landmark"
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" htmlFor="edit-ord-notes">Order Notes</label>
              <input
                id="edit-ord-notes"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Delivery or invoice instructions"
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              />
            </div>
            <div>
              <div className="text-xs font-semibold text-[#858B95] mb-2">Ordered Products & Quantities</div>
              <div className="border border-[#E9EBEF] dark:border-[#30333A] rounded-xl divide-y divide-[#E9EBEF] dark:divide-[#30333A] max-h-60 overflow-y-auto">
                {editItems.map((it, idx) => (
                  <div key={`${it.productId}-${idx}`} className="px-3 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{it.productName}</div>
                      <div className="text-[11px] text-[#858B95] font-mono-num">
                        {it.sku} · {formatCurrency(it.unitPrice, sym)}/{it.unitType}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="number"
                        min={1}
                        aria-label={`Quantity for ${it.productName}`}
                        value={it.quantity}
                        onChange={(e) => {
                          const qty = Math.max(1, Number(e.target.value) || 1);
                          setEditItems((prev) =>
                            prev.map((row, rIdx) => (rIdx === idx ? { ...row, quantity: qty } : row))
                          );
                        }}
                        className="w-20 px-2.5 py-1.5 text-xs rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num text-right"
                      />
                      {editItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setEditItems((prev) => prev.filter((_, rIdx) => rIdx !== idx))}
                          aria-label={`Remove ${it.productName}`}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] hover:opacity-95"
              >
                {editStatus !== editingOrder.status ? 'Save & Update Status' : 'Save Order Changes'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Delete Order Confirmation */}
      <ConfirmDeleteModal
        open={Boolean(deleteOrderTarget || bulkDeleteOrders)}
        title={
          bulkDeleteOrders && bulkDeleteOrders.length > 1
            ? 'Delete Selected Orders Permanently'
            : 'Delete Order Permanently'
        }
        itemName={
          deleteOrderTarget
            ? `${deleteOrderTarget.orderNumber} · ${deleteOrderTarget.shopName}`
            : bulkDeleteOrders?.length === 1
              ? `${bulkDeleteOrders[0].orderNumber} · ${bulkDeleteOrders[0].shopName}`
              : undefined
        }
        itemCount={bulkDeleteOrders?.length}
        itemPreview={bulkDeleteOrders?.map((o) => `${o.orderNumber} · ${o.shopName}`)}
        description={
          bulkDeleteOrders && bulkDeleteOrders.length > 1
            ? 'This permanently removes all selected orders from both Executive Admin and the shops’ records. Reserved stock for pending orders will be released automatically.'
            : "This permanently removes the order from both Executive Admin and the shop's order records. Reserved stock for pending orders will be released automatically."
        }
        confirmLabel={
          bulkDeleteOrders && bulkDeleteOrders.length > 1
            ? `Delete ${bulkDeleteOrders.length} Orders`
            : 'Delete Permanently'
        }
        onCancel={() => {
          setDeleteOrderTarget(null);
          setBulkDeleteOrders(null);
        }}
        onConfirm={async () => {
          if (bulkDeleteOrders && bulkDeleteOrders.length > 0) {
            const res = await runBulkDelete(
              bulkDeleteOrders.map((o) => o.id),
              (id) => adminDeleteOrder(id)
            );
            setSelectedIds(new Set());
            if (selectedOrder && res.deletedIds.includes(selectedOrder.id)) {
              setSelectedOrder(null);
            }
            if (res.failed > 0) {
              notifyToast('error', `Deleted ${res.succeeded}, failed to delete ${res.failed}.`);
            } else {
              notifyToast('success', `Deleted ${res.succeeded} order${res.succeeded === 1 ? '' : 's'}.`);
            }
            return;
          }
          if (deleteOrderTarget) {
            await adminDeleteOrder(deleteOrderTarget.id);
            if (selectedOrder?.id === deleteOrderTarget.id) setSelectedOrder(null);
          }
        }}
      />
    </div>
  );
}

export function AdminProductsView() {
  const { settings, products, categories, saveProduct, deleteOrArchiveProduct, notifyToast } = useApp();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'newest' | 'margin' | 'lowStock' | 'price'>('newest');
  const [layoutMode, setLayoutMode] = useState<'grid' | 'table'>('grid');
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<Product> | null>(null);
  const [imageMode, setImageMode] = useState<'upload' | 'url'>('upload');
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [imageError, setImageError] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Bulk CSV Import Modal
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvRawText, setCsvRawText] = useState('');
  const [importingCsv, setImportingCsv] = useState(false);
  const [deleteProductTarget, setDeleteProductTarget] = useState<Product | null>(null);
  const [selectProductMode, setSelectProductMode] = useState(false);
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(() => clearSelection());
  const [bulkDeleteProducts, setBulkDeleteProducts] = useState<Product[] | null>(null);

  const sym = settings.currencySymbol;
  const enforceStock = isStorefrontStockEnforced(settings);

  const productStatusCounts = useMemo(() => {
    let active = 0;
    let archived = 0;
    products.forEach((p) => {
      if (p.archived) archived += 1;
      else active += 1;
    });
    return { active, archived, all: products.length };
  }, [products]);

  const filtered = useMemo(() => {
    const base = products.filter((p) => {
      if (statusFilter === 'active' && p.archived) return false;
      if (statusFilter === 'archived' && !p.archived) return false;
      if (catFilter !== 'All' && p.categoryId !== catFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || (p.barcode || '').includes(q);
      }
      return true;
    });
    return [...base].sort((a, b) => {
      if (sortBy === 'margin') {
        const mA = a.wholesalePrice > 0 ? (a.wholesalePrice - a.purchaseCost) / a.wholesalePrice : 0;
        const mB = b.wholesalePrice > 0 ? (b.wholesalePrice - b.purchaseCost) / b.wholesalePrice : 0;
        return mB - mA;
      }
      if (sortBy === 'lowStock') return a.availableStock - b.availableStock;
      if (sortBy === 'price') return b.wholesalePrice - a.wholesalePrice;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [products, statusFilter, catFilter, search, sortBy]);

  const visibleProductIds = useMemo(() => filtered.map((p) => p.id), [filtered]);
  const productSelection = useMemo(
    () => getSelectionState(selectedProductIds, visibleProductIds),
    [selectedProductIds, visibleProductIds]
  );

  useEffect(() => {
    setSelectedProductIds((prev) => pruneSelection(prev, visibleProductIds));
  }, [visibleProductIds]);

  const parsedCsv = useMemo(
    () => (csvRawText.trim() ? parseBulkProductsCsv(csvRawText, categories) : { validRows: [], errors: [] }),
    [csvRawText, categories]
  );

  const openEditorForProduct = (prod: Partial<Product>) => {
    const currentUrl = (prod.imageUrl || '').trim();
    const isRemoteUrl = Boolean(currentUrl && !currentUrl.startsWith('data:'));
    setEditing(prod);
    setImageMode(isRemoteUrl ? 'url' : 'upload');
    setImageUrlInput(isRemoteUrl ? currentUrl : '');
    setImageError(null);
    setDragActive(false);
    setModalOpen(true);
  };

  const openNew = () => {
    openEditorForProduct({
      name: '',
      sku: `OM-${Math.floor(1000 + Math.random() * 8999)}`,
      barcode: '',
      description: '',
      categoryId: '',
      unitType: 'Carton',
      purchaseCost: 0,
      wholesalePrice: 0,
      discountPercent: 0,
      availableStock: 20,
      minStockLevel: 8,
      enabled: true,
      featured: false,
      promoLabel: '',
      imageUrl: '',
    });
  };

  const processImageFile = async (file: File) => {
    setImageError(null);
    setUploadingImage(true);
    try {
      const compressedDataUrl = await compressProductImageFile(file);
      setEditing((prev) => (prev ? { ...prev, imageUrl: compressedDataUrl } : prev));
      setImageUrlInput('');
      setImageMode('upload');
      notifyToast('success', 'Product image uploaded and optimized. Click Save Product to persist.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to process image file.';
      setImageError(message);
      notifyToast('error', message);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processImageFile(file);
  };

  const handleImageDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await processImageFile(file);
    }
  };

  const handleImageUrlChange = (val: string) => {
    setImageUrlInput(val);
    setImageError(null);
    const trimmed = val.trim();
    if (!trimmed) {
      setEditing((prev) => (prev ? { ...prev, imageUrl: '' } : prev));
      return;
    }
    const check = validateProductImageUrl(trimmed);
    if (check.valid) {
      setEditing((prev) => (prev ? { ...prev, imageUrl: check.normalized } : prev));
    } else {
      setImageError(check.error || 'Please enter a valid https:// image URL.');
    }
  };

  const handleClearImage = () => {
    setEditing((prev) => (prev ? { ...prev, imageUrl: '' } : prev));
    setImageUrlInput('');
    setImageError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing?.name?.trim()) {
      notifyToast('error', 'Please enter a product name before saving.');
      return;
    }

    const candidateImageUrl =
      imageMode === 'url' && imageUrlInput.trim() ? imageUrlInput.trim() : editing.imageUrl || '';
    const imgCheck = validateProductImageUrl(candidateImageUrl);
    if (!imgCheck.valid) {
      setImageError(imgCheck.error || 'Please fix the product image before saving.');
      notifyToast('error', imgCheck.error || 'Invalid product image.');
      return;
    }

    const cleanSku =
      (editing.sku || '').trim().toUpperCase() || `OM-${Math.floor(1000 + Math.random() * 8999)}`;

    setSavingProduct(true);
    try {
      const saved = await saveProduct({
        ...editing,
        name: editing.name.trim(),
        sku: cleanSku,
        barcode: (editing.barcode || '').trim(),
        categoryId: (editing.categoryId || '').trim(),
        unitType: (editing.unitType || '').trim() || 'Carton',
        purchaseCost: Number.isFinite(Number(editing.purchaseCost)) ? Math.max(0, Number(editing.purchaseCost)) : 0,
        wholesalePrice: Number.isFinite(Number(editing.wholesalePrice)) ? Math.max(0, Number(editing.wholesalePrice)) : 0,
        availableStock: Number.isFinite(Number(editing.availableStock)) ? Math.max(0, Math.floor(Number(editing.availableStock))) : 0,
        minStockLevel: Number.isFinite(Number(editing.minStockLevel)) ? Math.max(0, Math.floor(Number(editing.minStockLevel))) : 5,
        discountPercent: Number.isFinite(Number(editing.discountPercent)) ? Math.min(50, Math.max(0, Number(editing.discountPercent))) : 0,
        imageUrl: imgCheck.normalized,
      });
      if (saved) {
        setModalOpen(false);
        setEditing(null);
        setImageUrlInput('');
        setImageError(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save product.';
      notifyToast('error', msg);
    } finally {
      setSavingProduct(false);
    }
  };

  const handleCsvExport = () => {
    exportRowsToCsv(
      `products-${new Date().toISOString().slice(0, 10)}.csv`,
      ['SKU', 'Name', 'Category', 'Unit', 'PurchaseCost', 'WholesalePrice', 'AvailableStock', 'ReservedStock', 'MinStock', 'Barcode'],
      filtered.map((p) => [
        p.sku,
        p.name,
        p.categoryName,
        p.unitType,
        p.purchaseCost,
        p.wholesalePrice,
        p.availableStock,
        p.reservedStock,
        p.minStockLevel,
        p.barcode || '',
      ])
    );
  };

  const handleDownloadTemplate = () => {
    const sampleCat = categories[0]?.name || 'General';
    exportRowsToCsv(
      'omans-products-import-template.csv',
      ['SKU', 'Name', 'Category', 'Unit', 'PurchaseCost', 'WholesalePrice', 'Stock', 'MinStock', 'Barcode'],
      [
        ['OM-1001', 'Refined Sunflower Oil 15L', sampleCat, 'Tin', 1650, 1980, 40, 10, '890123456001'],
        ['OM-1002', 'Premium Basmati Rice 25kg', sampleCat, 'Bag', 2100, 2550, 35, 8, '890123456002'],
      ]
    );
  };

  const handleCsvFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvRawText(text);
    e.target.value = '';
  };

  const handleConfirmBulkImport = async () => {
    if (parsedCsv.validRows.length === 0) return;
    setImportingCsv(true);
    try {
      for (const row of parsedCsv.validRows) {
        await saveProduct({
          sku: row.sku,
          name: row.name,
          categoryId: row.categoryId,
          unitType: row.unitType,
          purchaseCost: row.purchaseCost,
          wholesalePrice: row.wholesalePrice,
          availableStock: row.availableStock,
          minStockLevel: row.minStockLevel,
          barcode: row.barcode,
          enabled: true,
        });
      }
      notifyToast('success', `Imported ${parsedCsv.validRows.length} product(s) into catalog.`);
      setCsvRawText('');
      setCsvModalOpen(false);
    } finally {
      setImportingCsv(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Products Catalog"
        description="Manage wholesale pricing, purchase costs, SKUs, barcodes, promotional offers, and validated bulk CSV imports."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCsvModalOpen(true)}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Bulk Import CSV</span>
            </button>
            <button
              type="button"
              onClick={handleCsvExport}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={openNew}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Product</span>
            </button>
          </div>
        }
      />

      <div className="flex flex-col gap-3 min-w-0">
        <div
          data-lenis-prevent
          onWheel={(e) => {
            if (e.currentTarget.scrollWidth > e.currentTarget.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              e.currentTarget.scrollLeft += e.deltaY;
            }
          }}
          className="landscape-scroll-rail flex items-center justify-between gap-2.5 flex-nowrap overflow-x-auto max-w-full min-w-0 pb-0.5"
        >
          {/* Active / Archived / All Status Tabs */}
          <div className="shrink-0 snap-start">
            <LiquidSegmentedControl<'active' | 'archived' | 'all'>
              value={statusFilter}
              onChange={setStatusFilter}
              ariaLabel="Product archive filter"
              options={[
                {
                  id: 'active',
                  label: 'Active',
                  badge: (
                    <span
                      className={`font-mono-num text-[10px] px-1.5 py-0.5 rounded-full ${
                        statusFilter === 'active'
                          ? 'bg-white/20 text-current'
                          : 'bg-white dark:bg-[#2B2F38] text-[#5B606A] dark:text-[#C4C8D0]'
                      }`}
                    >
                      {productStatusCounts.active}
                    </span>
                  ),
                },
                {
                  id: 'archived',
                  label: 'Archived',
                  badge: (
                    <span
                      className={`font-mono-num text-[10px] px-1.5 py-0.5 rounded-full ${
                        statusFilter === 'archived'
                          ? 'bg-white/20 text-current'
                          : 'bg-white dark:bg-[#2B2F38] text-[#5B606A] dark:text-[#C4C8D0]'
                      }`}
                    >
                      {productStatusCounts.archived}
                    </span>
                  ),
                },
                {
                  id: 'all',
                  label: 'All',
                  badge: (
                    <span
                      className={`font-mono-num text-[10px] px-1.5 py-0.5 rounded-full ${
                        statusFilter === 'all'
                          ? 'bg-white/20 text-current'
                          : 'bg-white dark:bg-[#2B2F38] text-[#5B606A] dark:text-[#C4C8D0]'
                      }`}
                    >
                      {productStatusCounts.all}
                    </span>
                  ),
                },
              ]}
            />
          </div>

          <div className="flex items-center gap-2 flex-nowrap shrink-0 snap-start">
            <div className="shrink-0 min-w-[152px]">
              <AnimatedSelect
                aria-label="Sort catalog"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="px-3.5 py-2 text-xs rounded-full border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              >
                <option value="newest">Sort: Newest</option>
                <option value="margin">Sort: Highest Margin</option>
                <option value="lowStock">Sort: Lowest Stock</option>
                <option value="price">Sort: Highest Price</option>
              </AnimatedSelect>
            </div>
            <div className="hidden md:inline-flex shrink-0">
              <LiquidSegmentedControl<'grid' | 'table'>
                value={layoutMode}
                onChange={setLayoutMode}
                size="sm"
                ariaLabel="Product catalog layout"
                options={[
                  { id: 'grid', label: '', icon: <LayoutGrid className="w-3.5 h-3.5" />, ariaLabel: 'Grid view' },
                  { id: 'table', label: '', icon: <List className="w-3.5 h-3.5" />, ariaLabel: 'Table view' },
                ]}
              />
            </div>
            <div className="relative w-52 sm:w-56 shrink-0">
              <Search className="w-4 h-4 text-[#858B95] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU, barcode, name..."
                aria-label="Search products"
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              />
            </div>
          </div>
        </div>

        <div
          data-lenis-prevent
          onWheel={(e) => {
            if (e.currentTarget.scrollWidth > e.currentTarget.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              e.currentTarget.scrollLeft += e.deltaY;
            }
          }}
          className="landscape-scroll-rail flex items-center flex-nowrap gap-1.5 overflow-x-auto max-w-full min-w-0 pb-1"
        >
          <button
            type="button"
            onClick={() => setCatFilter('All')}
            className={`snap-start px-3 py-1.5 text-xs font-medium rounded-xl whitespace-nowrap shrink-0 border transition-colors ${
              catFilter === 'All'
                ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-transparent'
                : 'bg-white dark:bg-[#191B20] border-[#E9EBEF] dark:border-[#30333A] text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
            }`}
          >
            All Categories
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCatFilter(c.id)}
              className={`snap-start px-3 py-1.5 text-xs font-medium rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border transition-colors ${
                catFilter === c.id
                  ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-transparent'
                  : 'bg-white dark:bg-[#191B20] border-[#E9EBEF] dark:border-[#30333A] text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
              }`}
            >
              {c.imageUrl && <CategoryIcon src={c.imageUrl} name={c.name} size="xs" />}
              <span>{c.name}</span>
            </button>
          ))}
        </div>

        {filtered.length > 0 && (
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SelectToggleButton
                  active={selectProductMode || productSelection.count > 0}
                  label="Select Products"
                  onToggle={() => {
                    if (selectProductMode || productSelection.count > 0) {
                      setSelectProductMode(false);
                      setSelectedProductIds(clearSelection());
                    } else {
                      setSelectProductMode(true);
                    }
                  }}
                />
                {(selectProductMode || productSelection.count > 0) && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedProductIds((prev) =>
                        toggleSelectAllVisible(prev, visibleProductIds)
                      )
                    }
                    className="text-xs font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                  >
                    {productSelection.allVisibleSelected
                      ? 'Deselect visible'
                      : `Select all visible (${visibleProductIds.length})`}
                  </button>
                )}
              </div>
            </div>
            <BulkActionBar
              selectedCount={productSelection.count}
              totalVisibleCount={visibleProductIds.length}
              allVisibleSelected={productSelection.allVisibleSelected}
              itemLabel="product"
              onToggleSelectAll={() =>
                setSelectedProductIds((prev) =>
                  toggleSelectAllVisible(prev, visibleProductIds)
                )
              }
              onClear={() => setSelectedProductIds(clearSelection())}
              onDeleteSelected={() => {
                const ids = getSelectedVisibleIds(selectedProductIds, visibleProductIds);
                const targets = filtered.filter((p) => ids.includes(p.id));
                if (targets.length > 0) setBulkDeleteProducts(targets);
              }}
            />
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={
            statusFilter === 'archived'
              ? 'No archived products'
              : 'No products match this filter'
          }
          description={
            statusFilter === 'archived'
              ? 'Products you archive will appear here so you can restore or permanently delete them anytime.'
              : 'Add individual wholesale SKUs, switch to Archived/All tabs, or adjust your category and search filters.'
          }
          action={
            statusFilter === 'archived' ? (
              <button
                type="button"
                onClick={() => setStatusFilter('active')}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)]"
              >
                View Active Products
              </button>
            ) : undefined
          }
        />
      ) : layoutMode === 'table' ? (
        <div className="card-shell overflow-hidden">
          {/* Mobile Product List */}
          <div className="md:hidden divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
            {filtered.map((p) => {
              const margin =
                p.wholesalePrice > 0
                  ? Math.round(((p.wholesalePrice - p.purchaseCost) / p.wholesalePrice) * 100)
                  : 0;
              const stockEval = evaluateProductStockStatus(p, settings.lowStockConfig);
              const isLow = stockEval.isAlert;
              return (
                <div key={`mob-p-${p.id}`} className={`p-4 space-y-3 ${p.archived ? 'opacity-80' : ''}`}>
                  <div className="flex items-start gap-3">
                    {(selectProductMode || productSelection.count > 0) && (
                      <SelectionCheckbox
                        size="sm"
                        className="mt-2"
                        checked={selectedProductIds.has(p.id)}
                        ariaLabel={`Select product ${p.name}`}
                        onChange={() =>
                          setSelectedProductIds((prev) => toggleSelectionId(prev, p.id))
                        }
                      />
                    )}
                    <ProductImage src={p.imageUrl} alt={p.name} className="w-12 h-12 shrink-0" compact />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono-num text-[#858B95] truncate">
                          {p.categoryName} · {p.sku}
                        </span>
                        {p.archived ? (
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400 shrink-0">
                            Archived
                          </span>
                        ) : stockEval.isAlert ? (
                          <StockWarningBadge evaluation={stockEval} compact />
                        ) : null}
                      </div>
                      <div className="font-semibold text-sm leading-snug">{p.name}</div>
                      <div className="text-xs text-[#858B95]">Per {p.unitType}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="p-2 rounded-xl bg-[#F7F8FA] dark:bg-[#101114]">
                      <div className="text-[10px] text-[#858B95]">Wholesale</div>
                      <div className="font-mono-num font-semibold">{formatCurrency(p.wholesalePrice, sym)}</div>
                    </div>
                    <div className="p-2 rounded-xl bg-[#F7F8FA] dark:bg-[#101114]">
                      <div className="text-[10px] text-[#858B95]">Cost ({margin}%)</div>
                      <div className="font-mono-num">{formatCurrency(p.purchaseCost, sym)}</div>
                    </div>
                    <div className="p-2 rounded-xl bg-[#F7F8FA] dark:bg-[#101114]">
                      <div className="text-[10px] text-[#858B95]">Stock</div>
                      <div className={`font-mono-num font-semibold ${isLow ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {p.availableStock}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {!p.archived && p.enabled && (
                      <ProductShareButtons product={p} variant="inline" />
                    )}
                    <button
                      type="button"
                      onClick={() => openEditorForProduct(p)}
                      aria-label={`Edit ${p.name}`}
                      className="px-3 py-2 min-h-[38px] rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A] inline-flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    {p.archived ? (
                      <button
                        type="button"
                        onClick={() => void saveProduct({ ...p, archived: false, enabled: true })}
                        aria-label={`Restore ${p.name}`}
                        className="px-3 py-2 min-h-[38px] rounded-xl text-xs font-semibold bg-emerald-600 text-white inline-flex items-center gap-1"
                      >
                        <ArchiveRestore className="w-3.5 h-3.5" />
                        <span>Restore</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void deleteOrArchiveProduct(p.id, false)}
                        aria-label={`Archive ${p.name}`}
                        className="px-3 py-2 min-h-[38px] rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A] text-amber-600 inline-flex items-center gap-1"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>Archive</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteProductTarget(p)}
                      aria-label={`Delete ${p.name}`}
                      className="p-2 min-h-[38px] min-w-[38px] rounded-xl border border-[#E9EBEF] dark:border-[#30333A] text-red-600 flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-[#858B95] border-b border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/70 dark:bg-[#22252B]/40">
                  <th className="py-3 px-4 font-medium">SKU / Product</th>
                  <th className="py-3 px-4 font-medium">Category</th>
                  <th className="py-3 px-4 font-medium text-right">Cost</th>
                  <th className="py-3 px-4 font-medium text-right">Wholesale</th>
                  <th className="py-3 px-4 font-medium text-right">Margin</th>
                  <th className="py-3 px-4 font-medium text-right">Stock</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                {filtered.map((p) => {
                  const margin =
                    p.wholesalePrice > 0
                      ? Math.round(((p.wholesalePrice - p.purchaseCost) / p.wholesalePrice) * 100)
                      : 0;
                  const stockEval = evaluateProductStockStatus(p, settings.lowStockConfig);
                  const isLow = stockEval.isAlert;
                  return (
                    <tr key={p.id} className={`hover:bg-[#F7F8FA]/60 dark:hover:bg-[#22252B]/30 ${p.archived ? 'opacity-80' : ''}`}>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-0">
                          {(selectProductMode || productSelection.count > 0) && (
                            <SelectionCheckbox
                              size="sm"
                              checked={selectedProductIds.has(p.id)}
                              ariaLabel={`Select product ${p.name}`}
                              onChange={() =>
                                setSelectedProductIds((prev) => toggleSelectionId(prev, p.id))
                              }
                            />
                          )}
                          <ProductImage src={p.imageUrl} alt={p.name} className="w-10 h-10 shrink-0" compact />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium truncate">{p.name}</span>
                              {p.archived && (
                                <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                                  Archived
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-[#858B95] font-mono-num">
                              {p.sku} · Per {p.unitType}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#858B95]">{p.categoryName}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{formatCurrency(p.purchaseCost, sym)}</td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold">
                        {formatCurrency(p.wholesalePrice, sym)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-emerald-600 dark:text-emerald-400">
                        {margin}%
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex flex-col items-end gap-1">
                          <span className={`font-mono-num font-semibold ${isLow ? 'text-red-600 dark:text-red-400' : ''}`}>
                            {p.availableStock} / {p.reservedStock}r
                          </span>
                          {!p.archived && stockEval.isAlert && (
                            <StockWarningBadge evaluation={stockEval} compact />
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {!p.archived && p.enabled && (
                            <ProductShareButtons product={p} variant="inline" />
                          )}
                          <button
                            type="button"
                            onClick={() => openEditorForProduct(p)}
                            aria-label={`Edit ${p.name}`}
                            title="Edit Product"
                            className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {p.archived ? (
                            <button
                              type="button"
                              onClick={() => void saveProduct({ ...p, archived: false, enabled: true })}
                              aria-label={`Restore ${p.name}`}
                              title="Restore Product"
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
                            >
                              <ArchiveRestore className="w-3.5 h-3.5" />
                              <span>Restore</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void deleteOrArchiveProduct(p.id, false)}
                              aria-label={`Archive ${p.name}`}
                              title="Archive Product"
                              className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-amber-500 text-amber-600"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteProductTarget(p)}
                            aria-label={`Delete ${p.name}`}
                            title="Delete Product"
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
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
          {filtered.map((p) => {
            const margin = p.wholesalePrice > 0 ? Math.round(((p.wholesalePrice - p.purchaseCost) / p.wholesalePrice) * 100) : 0;
            const stockEval = evaluateProductStockStatus(p, settings.lowStockConfig);
            const isLow = stockEval.isAlert;
            return (
              <div
                key={p.id}
                className={`relative card-shell p-4 flex flex-col gap-3.5 ${
                  selectedProductIds.has(p.id) ? 'ring-2 ring-[var(--accent)]/60' : ''
                } ${p.archived ? 'opacity-85' : ''}`}
              >
                {(selectProductMode || productSelection.count > 0) && (
                  <div className="absolute top-3 left-3 z-10 rounded-xl bg-white/90 dark:bg-[#17191D]/90 backdrop-blur-sm shadow-sm">
                    <SelectionCheckbox
                      checked={selectedProductIds.has(p.id)}
                      ariaLabel={`Select product ${p.name}`}
                      onChange={() =>
                        setSelectedProductIds((prev) => toggleSelectionId(prev, p.id))
                      }
                    />
                  </div>
                )}
                <ProductImage src={p.imageUrl} alt={p.name} className="w-full h-40 sm:h-44" />
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#858B95]">
                    <span className="truncate">{p.categoryName} · {p.sku}</span>
                    {p.archived ? (
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400 shrink-0">
                        Archived
                      </span>
                    ) : stockEval.isAlert ? (
                      <StockWarningBadge evaluation={stockEval} compact />
                    ) : null}
                  </div>
                  <h3 className="text-sm font-semibold leading-snug line-clamp-2">{p.name}</h3>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E9EBEF] dark:border-[#30333A] text-xs">
                  <div>
                    <div className="text-[#858B95]">Wholesale</div>
                    <div className="font-mono-num font-semibold">{formatCurrency(p.wholesalePrice, sym)}</div>
                  </div>
                  <div>
                    <div className="text-[#858B95]">Cost ({margin}%)</div>
                    <div className="font-mono-num">{formatCurrency(p.purchaseCost, sym)}</div>
                  </div>
                  <div>
                    <div className="text-[#858B95]">Stock</div>
                    <div className={`font-mono-num font-semibold ${isLow ? 'text-red-600' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {p.availableStock} / {p.reservedStock}r
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#E9EBEF] dark:border-[#30333A]">
                  <span className="text-xs text-[#858B95]">Per {p.unitType}</span>
                  <div className="flex items-center gap-1.5">
                    {!p.archived && p.enabled && (
                      <ProductShareButtons product={p} variant="inline" />
                    )}
                    <button
                      type="button"
                      onClick={() => openEditorForProduct(p)}
                      aria-label={`Edit ${p.name}`}
                      title="Edit Product"
                      className="p-2 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    {p.archived ? (
                      <button
                        type="button"
                        onClick={() => void saveProduct({ ...p, archived: false, enabled: true })}
                        aria-label={`Restore ${p.name}`}
                        title="Restore Product"
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
                      >
                        <ArchiveRestore className="w-3.5 h-3.5" />
                        <span>Restore</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void deleteOrArchiveProduct(p.id, false)}
                        aria-label={`Archive ${p.name}`}
                        title="Archive Product"
                        className="p-2 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] hover:border-amber-500 text-amber-600"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteProductTarget(p)}
                      aria-label={`Delete ${p.name}`}
                      title="Delete Product"
                      className="p-2 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] hover:border-red-500 text-red-600"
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

      {/* Bulk CSV Import Modal */}
      <Modal
        open={csvModalOpen}
        onClose={() => setCsvModalOpen(false)}
        title="Bulk Product Import (CSV)"
        subtitle="Upload or paste CSV rows with live validation before saving to Firestore."
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#858B95] font-mono-num">
              Columns: SKU, Name, Category, Unit, PurchaseCost, WholesalePrice, Stock, MinStock, Barcode
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="px-3 py-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Sample CSV</span>
              </button>
              <label className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] font-semibold cursor-pointer inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" />
                <span>Choose CSV File</span>
                <input type="file" accept=".csv,.txt" onChange={handleCsvFileUpload} className="hidden" />
              </label>
            </div>
          </div>

          <textarea
            rows={5}
            value={csvRawText}
            onChange={(e) => setCsvRawText(e.target.value)}
            placeholder={'SKU,Name,Category,Unit,PurchaseCost,WholesalePrice,Stock,MinStock\nVW-1001,Refined Sunflower Oil 15L,Edible Oils,Tin,1650,1980,40,10'}
            className="w-full px-3.5 py-2.5 text-xs font-mono-num rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
          />

          {parsedCsv.errors.length > 0 && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs space-y-1 text-red-700 dark:text-red-300 max-h-28 overflow-y-auto">
              <div className="font-semibold">Validation issues ({parsedCsv.errors.length}):</div>
              {parsedCsv.errors.map((err) => (
                <div key={err.lineNumber} className="font-mono-num">
                  Line {err.lineNumber}: {err.reason}
                </div>
              ))}
            </div>
          )}

          {parsedCsv.validRows.length > 0 && (
            <div className="border border-[#E9EBEF] dark:border-[#30333A] rounded-xl overflow-hidden max-h-56 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F7F8FA] dark:bg-[#22252B] text-[#858B95]">
                  <tr>
                    <th className="py-2 px-3 text-left">SKU</th>
                    <th className="py-2 px-3 text-left">Name</th>
                    <th className="py-2 px-3 text-left">Category</th>
                    <th className="py-2 px-3 text-right">Cost</th>
                    <th className="py-2 px-3 text-right">Wholesale</th>
                    <th className="py-2 px-3 text-right">Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                  {parsedCsv.validRows.map((row) => (
                    <tr key={`${row.lineNumber}-${row.sku}`}>
                      <td className="py-2 px-3 font-mono-num font-semibold">{row.sku}</td>
                      <td className="py-2 px-3">{row.name}</td>
                      <td className="py-2 px-3 text-[#858B95]">{row.categoryName}</td>
                      <td className="py-2 px-3 text-right font-mono-num">{formatCurrency(row.purchaseCost, sym)}</td>
                      <td className="py-2 px-3 text-right font-mono-num font-semibold">
                        {formatCurrency(row.wholesalePrice, sym)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num">{row.availableStock}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-[#858B95] font-mono-num">
              {parsedCsv.validRows.length} valid row(s) ready to import
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={importingCsv || parsedCsv.validRows.length === 0}
                onClick={() => void handleConfirmBulkImport()}
                className="px-5 py-2 rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] disabled:opacity-40"
              >
                {importingCsv ? 'Importing...' : `Import ${parsedCsv.validRows.length} Products`}
              </button>
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing?.id ? 'Edit Product' : 'Add New Wholesale Product'}
        subtitle="Upload a product photo or paste an image URL — saved directly with this catalog item."
        maxWidth="max-w-2xl"
      >
        {editing && (
          <form onSubmit={handleSave} className="space-y-4">
            {/* Product Image Studio: Upload or Paste URL */}
            <div className="p-3.5 sm:p-4 rounded-2xl bg-[#F7F8FA] dark:bg-[#101114] border border-[#E9EBEF] dark:border-[#30333A] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[var(--accent)]" />
                  <span className="text-xs font-semibold">Product Image</span>
                  <span className="text-[11px] font-medium text-[#858B95]">
                    · {formatProductImageBadge(editing.imageUrl)}
                  </span>
                </div>
                <div className="inline-flex p-0.5 rounded-xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A]">
                  <button
                    type="button"
                    onClick={() => {
                      setImageMode('upload');
                      setImageError(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                      imageMode === 'upload'
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                        : 'text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
                    }`}
                  >
                    <Upload className="w-3 h-3" />
                    <span>Upload Image</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImageMode('url');
                      setImageError(null);
                      if (editing.imageUrl && !editing.imageUrl.startsWith('data:')) {
                        setImageUrlInput(editing.imageUrl);
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                      imageMode === 'url'
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                        : 'text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
                    }`}
                  >
                    <Link2 className="w-3 h-3" />
                    <span>Paste Image URL</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5">
                <div className="relative w-full sm:w-32 h-32 shrink-0">
                  <ProductImage
                    src={editing.imageUrl}
                    alt={editing.name || 'Product preview'}
                    className="w-full h-32 border border-[#E9EBEF] dark:border-[#30333A]"
                  />
                  {editing.imageUrl && (
                    <button
                      type="button"
                      onClick={handleClearImage}
                      aria-label="Remove product image"
                      title="Remove image"
                      className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-black/65 text-white hover:bg-red-600 flex items-center justify-center transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-2">
                  {imageMode === 'upload' ? (
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragActive(true);
                      }}
                      onDragLeave={() => setDragActive(false)}
                      onDrop={(e) => void handleImageDrop(e)}
                      onClick={() => fileInputRef.current?.click()}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          fileInputRef.current?.click();
                        }
                      }}
                      className={`rounded-xl border border-dashed p-4 text-center cursor-pointer transition-colors ${
                        dragActive
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[#D5D9E0] dark:border-[#3A3E47] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]'
                      }`}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={(e) => void handleImageFileChange(e)}
                        aria-label="Upload product image file"
                        className="hidden"
                      />
                      {uploadingImage ? (
                        <div className="flex flex-col items-center gap-1.5 py-2 text-xs text-[var(--accent)] font-medium">
                          <Loader2 className="w-5 h-5 animate-spin" />
                          <span>Optimizing product image...</span>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-1.5 py-1">
                          <div className="w-9 h-9 rounded-xl bg-[#F7F8FA] dark:bg-[#22252B] text-[#858B95] flex items-center justify-center">
                            <Upload className="w-4 h-4" />
                          </div>
                          <div className="text-xs font-semibold text-[#17191C] dark:text-[#F5F5F5]">
                            Click to upload or drag &amp; drop product photo
                          </div>
                          <div className="text-[11px] text-[#858B95]">
                            JPG, PNG, WebP, or GIF · Auto-compressed for fast catalog loading
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <label className="block text-[11px] font-medium text-[#858B95]" htmlFor="prod-image-url">
                        Direct Image URL (https://...)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="prod-image-url"
                          type="url"
                          value={imageUrlInput}
                          onChange={(e) => handleImageUrlChange(e.target.value)}
                          placeholder="https://example.com/images/product-pack.jpg"
                          className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                        />
                        {imageUrlInput && (
                          <button
                            type="button"
                            onClick={handleClearImage}
                            className="px-2.5 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] text-[#858B95] hover:text-red-600"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-[#858B95]">
                        Paste any public image link. Live preview updates immediately and saves with this product.
                      </p>
                    </div>
                  )}

                  {imageError && (
                    <p className="text-[11px] font-medium text-red-600 dark:text-red-400">{imageError}</p>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1" htmlFor="prod-name">Product Name *</label>
                <input id="prod-name" required value={editing.name || ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="prod-sku">SKU (Optional)</label>
                <input id="prod-sku" value={editing.sku || ''} onChange={(e) => setEditing({ ...editing, sku: e.target.value })} placeholder="Auto-generated if left blank" className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="prod-bar">Barcode (Optional)</label>
                <input id="prod-bar" value={editing.barcode || ''} onChange={(e) => setEditing({ ...editing, barcode: e.target.value })} placeholder="Optional — leave blank if none" className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="prod-cat">Category (Optional)</label>
                <AnimatedSelect id="prod-cat" value={editing.categoryId || ''} onChange={(e) => setEditing({ ...editing, categoryId: e.target.value })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]">
                  <option value="">No category (General)</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </AnimatedSelect>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="prod-unit">Unit Type</label>
                <input
                  id="prod-unit"
                  type="text"
                  list="prod-unit-suggestions"
                  value={editing.unitType ?? ''}
                  onChange={(e) => setEditing({ ...editing, unitType: e.target.value })}
                  placeholder="Type unit (e.g. Carton, Tin, Bag, 25kg)..."
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                />
                <datalist id="prod-unit-suggestions">
                  {UNIT_SUGGESTIONS.map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {['Carton', 'Tin', 'Bag', 'Box', 'Packet', 'Kilogram', 'Litre', 'Piece'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setEditing({ ...editing, unitType: preset })}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors ${
                        (editing.unitType || '').trim().toLowerCase() === preset.toLowerCase()
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                          : 'border-[#E9EBEF] dark:border-[#30333A] text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="prod-cost">Purchase Cost ({sym}) *</label>
                <input id="prod-cost" type="number" required min={0} value={editing.purchaseCost ?? 0} onChange={(e) => setEditing({ ...editing, purchaseCost: Number(e.target.value) })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="prod-price">Wholesale Price ({sym}) *</label>
                <input id="prod-price" type="number" required min={0} value={editing.wholesalePrice ?? 0} onChange={(e) => setEditing({ ...editing, wholesalePrice: Number(e.target.value) })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num" />
              </div>
              {enforceStock && (
                <>
                  <div>
                    <label className="block text-xs font-medium mb-1" htmlFor="prod-stock">Available Stock *</label>
                    <input id="prod-stock" type="number" required min={0} value={editing.availableStock ?? 0} onChange={(e) => setEditing({ ...editing, availableStock: Number(e.target.value) })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1" htmlFor="prod-min">Minimum Stock Alert</label>
                    <input id="prod-min" type="number" min={0} value={editing.minStockLevel ?? 5} onChange={(e) => setEditing({ ...editing, minStockLevel: Number(e.target.value) })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num" />
                  </div>
                </>
              )}
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1" htmlFor="prod-disc">Discount (%)</label>
                <input id="prod-disc" type="number" min={0} max={50} value={editing.discountPercent ?? 0} onChange={(e) => setEditing({ ...editing, discountPercent: Number(e.target.value) })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1" htmlFor="prod-desc">Description</label>
                <textarea id="prod-desc" rows={2} value={editing.description || ''} onChange={(e) => setEditing({ ...editing, description: e.target.value })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]" />
              </div>
              <div className="sm:col-span-2 flex items-center gap-6 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={editing.enabled ?? true} onChange={(e) => setEditing({ ...editing, enabled: e.target.checked })} />
                  <span>Active on Foods &amp; Beverages Catalog</span>
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A]">Cancel</button>
              <button
                type="submit"
                disabled={uploadingImage || savingProduct}
                className="px-5 py-2 rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {savingProduct && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{savingProduct ? 'Saving...' : 'Save Product'}</span>
              </button>
            </div>
          </form>
        )}
      </Modal>
      <ConfirmDeleteModal
        open={Boolean(deleteProductTarget || bulkDeleteProducts)}
        title={
          bulkDeleteProducts && bulkDeleteProducts.length > 1
            ? 'Delete Selected Products Permanently'
            : 'Delete Product Permanently'
        }
        itemName={
          deleteProductTarget
            ? `${deleteProductTarget.name} (${deleteProductTarget.sku})`
            : bulkDeleteProducts?.length === 1
              ? `${bulkDeleteProducts[0].name} (${bulkDeleteProducts[0].sku})`
              : undefined
        }
        itemCount={bulkDeleteProducts?.length}
        itemPreview={bulkDeleteProducts?.map((p) => `${p.name} (${p.sku})`)}
        description={
          bulkDeleteProducts && bulkDeleteProducts.length > 1
            ? 'All selected products will be permanently deleted from the catalog and database. Past order records will still preserve their saved line item history.'
            : 'This permanently deletes the product from the catalog and database. Past order records will still preserve their saved line item history.'
        }
        confirmLabel={
          bulkDeleteProducts && bulkDeleteProducts.length > 1
            ? `Delete ${bulkDeleteProducts.length} Products`
            : 'Delete Permanently'
        }
        onCancel={() => {
          setDeleteProductTarget(null);
          setBulkDeleteProducts(null);
        }}
        onConfirm={async () => {
          if (bulkDeleteProducts && bulkDeleteProducts.length > 0) {
            const res = await runBulkDelete(
              bulkDeleteProducts.map((p) => p.id),
              (id) => deleteOrArchiveProduct(id, true)
            );
            setSelectedProductIds(clearSelection());
            setSelectProductMode(false);
            if (res.failed > 0) {
              notifyToast('error', `Deleted ${res.succeeded}, failed to delete ${res.failed}.`);
            } else {
              notifyToast('success', `Deleted ${res.succeeded} product${res.succeeded === 1 ? '' : 's'}.`);
            }
            return;
          }
          if (deleteProductTarget) {
            await deleteOrArchiveProduct(deleteProductTarget.id, true);
          }
        }}
      />
    </div>
  );
}

export function AdminCategoriesView() {
  const { categories, products, saveCategory, deleteCategory, notifyToast } = useApp();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  // Add / Edit Category & Icon Studio Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Partial<Category> | null>(null);
  const [deleteCatTarget, setDeleteCatTarget] = useState<Category | null>(null);
  const [selectCatMode, setSelectCatMode] = useState(false);
  const [selectedCatIds, setSelectedCatIds] = useState<Set<string>>(() => clearSelection());
  const [bulkDeleteCats, setBulkDeleteCats] = useState<Category[] | null>(null);

  const visibleCatIds = useMemo(() => categories.map((c) => c.id), [categories]);
  const catSelection = useMemo(
    () => getSelectionState(selectedCatIds, visibleCatIds),
    [selectedCatIds, visibleCatIds]
  );

  useEffect(() => {
    setSelectedCatIds((prev) => pruneSelection(prev, visibleCatIds));
  }, [visibleCatIds]);
  const [iconMode, setIconMode] = useState<'upload' | 'url'>('upload');
  const [iconUrlInput, setIconUrlInput] = useState('');
  const [iconError, setIconError] = useState<string | null>(null);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [savingCat, setSavingCat] = useState(false);
  const iconFileRef = useRef<HTMLInputElement | null>(null);

  const openCategoryModal = (cat?: Category) => {
    const currentUrl = (cat?.imageUrl || '').trim();
    const isRemote = Boolean(currentUrl && !currentUrl.startsWith('data:'));
    setEditingCat(
      cat
        ? { ...cat }
        : {
            name: '',
            description: '',
            imageUrl: '',
            active: true,
          }
    );
    setIconMode(isRemote ? 'url' : 'upload');
    setIconUrlInput(isRemote ? currentUrl : '');
    setIconError(null);
    setDragActive(false);
    setModalOpen(true);
  };

  const processCategoryIconFile = async (file: File) => {
    setIconError(null);
    setUploadingIcon(true);
    try {
      const compressed = await compressProductImageFile(file, 256, 0.86);
      setEditingCat((prev) => (prev ? { ...prev, imageUrl: compressed } : prev));
      setIconUrlInput('');
      setIconMode('upload');
      notifyToast('success', 'Category icon uploaded. Click Save Category to apply.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to process icon image.';
      setIconError(msg);
      notifyToast('error', msg);
    } finally {
      setUploadingIcon(false);
    }
  };

  const handleIconFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processCategoryIconFile(file);
  };

  const handleIconDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await processCategoryIconFile(file);
    }
  };

  const handleIconUrlChange = (val: string) => {
    setIconUrlInput(val);
    setIconError(null);
    const trimmed = val.trim();
    if (!trimmed) {
      setEditingCat((prev) => (prev ? { ...prev, imageUrl: '' } : prev));
      return;
    }
    const check = validateProductImageUrl(trimmed);
    if (check.valid) {
      setEditingCat((prev) => (prev ? { ...prev, imageUrl: check.normalized } : prev));
    } else {
      setIconError(check.error || 'Please enter a valid https:// image URL.');
    }
  };

  const handleClearIcon = () => {
    setEditingCat((prev) => (prev ? { ...prev, imageUrl: '' } : prev));
    setIconUrlInput('');
    setIconError(null);
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const saved = await saveCategory({ name, description });
    if (saved) {
      setName('');
      setDescription('');
    }
  };

  const handleModalSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCat?.name?.trim()) return;
    const candidateUrl =
      iconMode === 'url' && iconUrlInput.trim() ? iconUrlInput.trim() : editingCat.imageUrl || '';
    const check = validateProductImageUrl(candidateUrl);
    if (!check.valid) {
      setIconError(check.error || 'Please fix the category icon image before saving.');
      notifyToast('error', check.error || 'Invalid category icon image.');
      return;
    }
    setSavingCat(true);
    try {
      const saved = await saveCategory({
        id: editingCat.id,
        name: editingCat.name,
        description: editingCat.description || '',
        imageUrl: check.normalized,
        active: editingCat.active ?? true,
      });
      if (saved) {
        setModalOpen(false);
        setEditingCat(null);
        setIconUrlInput('');
        setIconError(null);
      }
    } finally {
      setSavingCat(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Categories"
        description="Organize wholesale catalog departments and customize each category's icon image for the storefront."
        actions={
          <button
            type="button"
            onClick={() => openCategoryModal()}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Category with Icon</span>
          </button>
        }
      />

      <form onSubmit={handleQuickAdd} className="card-shell p-4 sm:p-5 flex flex-col sm:flex-row gap-3">
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Quick-add category name"
          aria-label="New category name"
          className="flex-1 px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
        />
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Short description (optional)"
          aria-label="Category description"
          className="flex-1 px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
        />
        <button
          type="submit"
          className="px-5 py-2 rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] whitespace-nowrap"
        >
          Add Category
        </button>
      </form>

      {categories.length === 0 ? (
        <EmptyState
          title="No categories yet"
          description="Create your first wholesale food category and upload a custom icon image to organize the catalog."
          action={
            <button
              type="button"
              onClick={() => openCategoryModal()}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Category</span>
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <SelectToggleButton
                active={selectCatMode || catSelection.count > 0}
                label="Select Categories"
                onToggle={() => {
                  if (selectCatMode || catSelection.count > 0) {
                    setSelectCatMode(false);
                    setSelectedCatIds(clearSelection());
                  } else {
                    setSelectCatMode(true);
                  }
                }}
              />
              {(selectCatMode || catSelection.count > 0) && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedCatIds((prev) => toggleSelectAllVisible(prev, visibleCatIds))
                  }
                  className="text-xs font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                >
                  {catSelection.allVisibleSelected
                    ? 'Deselect all'
                    : `Select all (${visibleCatIds.length})`}
                </button>
              )}
            </div>
          </div>
          <BulkActionBar
            selectedCount={catSelection.count}
            totalVisibleCount={visibleCatIds.length}
            allVisibleSelected={catSelection.allVisibleSelected}
            itemLabel="category"
            onToggleSelectAll={() =>
              setSelectedCatIds((prev) => toggleSelectAllVisible(prev, visibleCatIds))
            }
            onClear={() => setSelectedCatIds(clearSelection())}
            onDeleteSelected={() => {
              const ids = getSelectedVisibleIds(selectedCatIds, visibleCatIds);
              const targets = categories.filter((c) => ids.includes(c.id));
              if (targets.length > 0) setBulkDeleteCats(targets);
            }}
          />
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {categories.map((cat) => {
            const count = products.filter((p) => !p.archived && p.categoryId === cat.id).length;
            return (
              <div
                key={cat.id}
                className={`rounded-[22px] bg-[#EAECEF] dark:bg-[#1C1F26] border shadow-[inset_0_1px_0_rgba(255,255,255,0.62)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:bg-[#E2E5EA] dark:hover:bg-[#22262E] liquid-card-hover p-4 sm:p-5 flex flex-col justify-between gap-3.5 transition-colors ${
                  selectedCatIds.has(cat.id)
                    ? 'border-[var(--accent)]/60 ring-1 ring-[var(--accent)]/40'
                    : 'border-[#DFE3E8] dark:border-white/[0.08]'
                }`}
              >
                <div className="flex items-start justify-between gap-2 w-full">
                  <div className="flex items-center gap-2">
                    {(selectCatMode || catSelection.count > 0) && (
                      <SelectionCheckbox
                        size="sm"
                        checked={selectedCatIds.has(cat.id)}
                        ariaLabel={`Select category ${cat.name}`}
                        onChange={() =>
                          setSelectedCatIds((prev) => toggleSelectionId(prev, cat.id))
                        }
                      />
                    )}
                  <button
                    type="button"
                    onClick={() => openCategoryModal(cat)}
                    title={`Change icon image for ${cat.name}`}
                    aria-label={`Change icon image for ${cat.name}`}
                    className="group relative shrink-0 w-10 h-10 rounded-full bg-white dark:bg-[#232730] shadow-[0_2px_6px_rgba(15,23,42,0.06)] dark:shadow-none flex items-center justify-center overflow-hidden"
                  >
                    <CategoryIcon src={cat.imageUrl} name={cat.name} size="sm" />
                    <span className="absolute inset-0 rounded-full bg-black/50 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <ImageIcon className="w-3.5 h-3.5" />
                    </span>
                  </button>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold font-mono-num whitespace-nowrap shrink-0 ${
                      !cat.active
                        ? 'bg-[#FEF3D1] dark:bg-amber-500/15 text-[#92400E] dark:text-amber-300'
                        : count > 0
                        ? 'bg-[#DCFCE7] dark:bg-emerald-500/15 text-[#15803D] dark:text-emerald-300'
                        : 'bg-[#E8EAEE] dark:bg-white/10 text-[#4B5563] dark:text-[#D1D5DB]'
                    }`}
                  >
                    {!cat.active ? 'Hidden' : `${count} SKU${count === 1 ? '' : 's'}`}
                  </span>
                </div>

                <div className="space-y-0.5 min-w-0">
                  <h3 className="text-[14px] sm:text-[15px] font-bold tracking-tight text-[#0B0B0D] dark:text-white truncate">
                    {cat.name}
                  </h3>
                  <p className="text-[11.5px] text-[#7A818D] dark:text-[#8E96A4] line-clamp-2">
                    {cat.description || 'Wholesale product group'}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => openCategoryModal(cat)}
                    className="text-[11.5px] font-semibold text-[var(--accent)] hover:underline truncate"
                  >
                    {cat.imageUrl ? 'Change icon' : 'Add icon'}
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openCategoryModal(cat)}
                      aria-label={`Edit category ${cat.name}`}
                      title="Edit Category & Icon"
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[#7A818D] hover:text-[var(--accent)] hover:bg-white dark:hover:bg-[#232730] transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteCatTarget(cat)}
                      aria-label={`Delete category ${cat.name}`}
                      title="Delete Category"
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[#7A818D] hover:text-red-600 hover:bg-white dark:hover:bg-[#232730] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}

      {/* Add / Edit Category & Icon Studio Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingCat?.id ? 'Edit Category & Icon' : 'Create Category'}
        subtitle="Upload a custom icon image or paste an image URL — shown to shops across Categories and Catalog filters."
        maxWidth="max-w-xl"
      >
        {editingCat && (
          <form onSubmit={handleModalSave} className="space-y-4">
            {/* Category Icon Image Studio */}
            <div className="p-3.5 sm:p-4 rounded-2xl bg-[#F7F8FA] dark:bg-[#101114] border border-[#E9EBEF] dark:border-[#30333A] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[var(--accent)]" />
                  <span className="text-xs font-semibold">Category Icon Image</span>
                  <span className="text-[11px] font-medium text-[#858B95]">
                    · {editingCat.imageUrl ? formatProductImageBadge(editingCat.imageUrl) : 'Default icon'}
                  </span>
                </div>
                <div className="inline-flex p-0.5 rounded-xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A]">
                  <button
                    type="button"
                    onClick={() => {
                      setIconMode('upload');
                      setIconError(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                      iconMode === 'upload'
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                        : 'text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
                    }`}
                  >
                    <Upload className="w-3 h-3" />
                    <span>Upload Image</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIconMode('url');
                      setIconError(null);
                      if (editingCat.imageUrl && !editingCat.imageUrl.startsWith('data:')) {
                        setIconUrlInput(editingCat.imageUrl);
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                      iconMode === 'url'
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                        : 'text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
                    }`}
                  >
                    <Link2 className="w-3 h-3" />
                    <span>Paste Image URL</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-4">
                <div className="relative shrink-0">
                  <CategoryIcon
                    src={editingCat.imageUrl}
                    name={editingCat.name || 'Category'}
                    size="lg"
                    className="w-20 h-20"
                  />
                  {editingCat.imageUrl && (
                    <button
                      type="button"
                      onClick={handleClearIcon}
                      aria-label="Reset to default category icon"
                      title="Reset to default icon"
                      className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-black/75 text-white hover:bg-red-600 flex items-center justify-center transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex-1 w-full min-w-0 space-y-2">
                  {iconMode === 'upload' ? (
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragActive(true);
                      }}
                      onDragLeave={() => setDragActive(false)}
                      onDrop={(e) => void handleIconDrop(e)}
                      onClick={() => iconFileRef.current?.click()}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          iconFileRef.current?.click();
                        }
                      }}
                      className={`rounded-xl border border-dashed p-3.5 text-center cursor-pointer transition-colors ${
                        dragActive
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[#D5D9E0] dark:border-[#3A3E47] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]'
                      }`}
                    >
                      <input
                        ref={iconFileRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={(e) => void handleIconFileChange(e)}
                        aria-label="Upload category icon image"
                        className="hidden"
                      />
                      {uploadingIcon ? (
                        <div className="flex flex-col items-center gap-1.5 py-1 text-xs text-[var(--accent)] font-medium">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Optimizing icon image...</span>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <div className="text-xs font-semibold text-[#17191C] dark:text-[#F5F5F5]">
                            Click to upload or drag &amp; drop icon image
                          </div>
                          <div className="text-[11px] text-[#858B95]">
                            JPG, PNG, WebP, or GIF · Auto-sized for crisp category badges
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-medium text-[#858B95]" htmlFor="cat-icon-url">
                        Icon Image URL (https://...)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="cat-icon-url"
                          type="url"
                          value={iconUrlInput}
                          onChange={(e) => handleIconUrlChange(e.target.value)}
                          placeholder="https://example.com/icons/spices.png"
                          className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                        />
                        {iconUrlInput && (
                          <button
                            type="button"
                            onClick={handleClearIcon}
                            className="px-2.5 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] text-[#858B95] hover:text-red-600"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {iconError && (
                    <p className="text-[11px] font-medium text-red-600 dark:text-red-400">{iconError}</p>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="cat-name-modal">
                  Category Name *
                </label>
                <input
                  id="cat-name-modal"
                  required
                  maxLength={80}
                  value={editingCat.name || ''}
                  onChange={(e) => setEditingCat({ ...editingCat, name: e.target.value })}
                  placeholder="e.g. Edible Oils & Ghee"
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="cat-desc-modal">
                  Description
                </label>
                <textarea
                  id="cat-desc-modal"
                  rows={2}
                  maxLength={300}
                  value={editingCat.description || ''}
                  onChange={(e) => setEditingCat({ ...editingCat, description: e.target.value })}
                  placeholder="Short description shown on the shop categories directory..."
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingCat.active ?? true}
                  onChange={(e) => setEditingCat({ ...editingCat, active: e.target.checked })}
                />
                <span>Visible on Foods &amp; Beverages storefront</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploadingIcon || savingCat}
                className="px-5 py-2 rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {savingCat && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{savingCat ? 'Saving...' : 'Save Category'}</span>
              </button>
            </div>
          </form>
        )}
      </Modal>
      <ConfirmDeleteModal
        open={Boolean(deleteCatTarget || bulkDeleteCats)}
        title={
          bulkDeleteCats && bulkDeleteCats.length > 1
            ? 'Delete Selected Categories'
            : 'Delete Category'
        }
        itemName={
          deleteCatTarget?.name ||
          (bulkDeleteCats?.length === 1 ? bulkDeleteCats[0].name : undefined)
        }
        itemCount={bulkDeleteCats?.length}
        itemPreview={bulkDeleteCats?.map((c) => c.name)}
        description={
          bulkDeleteCats && bulkDeleteCats.length > 1
            ? 'All selected categories will be removed from the catalog. Products already assigned to them will remain until reassigned.'
            : 'This removes the category from the catalog. Products already assigned to it will remain in your catalog until reassigned.'
        }
        confirmLabel={
          bulkDeleteCats && bulkDeleteCats.length > 1
            ? `Delete ${bulkDeleteCats.length} Categories`
            : 'Delete Permanently'
        }
        onCancel={() => {
          setDeleteCatTarget(null);
          setBulkDeleteCats(null);
        }}
        onConfirm={async () => {
          if (bulkDeleteCats && bulkDeleteCats.length > 0) {
            const res = await runBulkDelete(
              bulkDeleteCats.map((c) => c.id),
              (id) => deleteCategory(id)
            );
            setSelectedCatIds(clearSelection());
            setSelectCatMode(false);
            if (res.failed > 0) {
              notifyToast('error', `Deleted ${res.succeeded}, failed to delete ${res.failed}.`);
            } else {
              notifyToast('success', `Deleted ${res.succeeded} categor${res.succeeded === 1 ? 'y' : 'ies'}.`);
            }
            return;
          }
          if (deleteCatTarget) await deleteCategory(deleteCatTarget.id);
        }}
      />
    </div>
  );
}

export function AdminInventoryView() {
  const {
    settings,
    products,
    stockMovements,
    adjustProductStock,
    updateProductMinStock,
    applyGlobalMinStockToAllProducts,
    updateSiteSettings,
    updateStockMovement,
    deleteStockMovement,
  } = useApp();
  const [invTab, setInvTab] = useState<'pools' | 'movements'>('pools');
  const [moveFilter, setMoveFilter] = useState<string>('All');
  const [moveSearch, setMoveSearch] = useState('');
  const [editingMove, setEditingMove] = useState<StockMovement | null>(null);
  const [editMoveNote, setEditMoveNote] = useState('');
  const [deleteMoveTarget, setDeleteMoveTarget] = useState<StockMovement | null>(null);

  const [poolSearch, setPoolSearch] = useState('');
  const [alertFilter, setAlertFilter] = useState<'all' | 'alerts' | StockAlertSeverity>('all');
  const [poolSort, setPoolSort] = useState<'urgency' | 'available' | 'name' | 'value'>('urgency');
  const [thresholdModalOpen, setThresholdModalOpen] = useState(false);
  const [editingMinId, setEditingMinId] = useState<string | null>(null);
  const [editingMinVal, setEditingMinVal] = useState<string>('');
  const [savingMinId, setSavingMinId] = useState<string | null>(null);

  const [adjProd, setAdjProd] = useState<Product | null>(null);
  const [adjType, setAdjType] = useState<'purchase' | 'damage' | 'expiry' | 'return' | 'adjustment'>('purchase');
  const [adjQty, setAdjQty] = useState(5);
  const [adjNote, setAdjNote] = useState('');

  const val = useMemo(() => computeInventoryValuation(products), [products]);
  const sym = settings.currencySymbol;
  const lowStockConfig = useMemo(
    () => normalizeLowStockConfig(settings.lowStockConfig),
    [settings.lowStockConfig]
  );
  const alertSummary = useMemo(
    () => summarizeStockAlerts(products, lowStockConfig),
    [products, lowStockConfig]
  );

  const evaluatedProducts = useMemo(() => {
    const q = poolSearch.trim().toLowerCase();
    return products
      .filter((p) => !p.archived)
      .map((p) => ({
        product: p,
        evaluation: evaluateProductStockStatus(p, lowStockConfig),
      }))
      .filter(({ product, evaluation }) => {
        if (alertFilter === 'alerts' && !evaluation.isAlert) return false;
        if (
          alertFilter !== 'all' &&
          alertFilter !== 'alerts' &&
          evaluation.severity !== alertFilter
        ) {
          return false;
        }
        if (!q) return true;
        return (
          product.name.toLowerCase().includes(q) ||
          product.sku.toLowerCase().includes(q) ||
          (product.categoryName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (poolSort === 'urgency') {
          if (a.evaluation.rank !== b.evaluation.rank) return a.evaluation.rank - b.evaluation.rank;
          return a.product.availableStock - b.product.availableStock;
        }
        if (poolSort === 'available') {
          return a.product.availableStock - b.product.availableStock;
        }
        if (poolSort === 'value') {
          const valA = (a.product.availableStock + a.product.reservedStock) * a.product.purchaseCost;
          const valB = (b.product.availableStock + b.product.reservedStock) * b.product.purchaseCost;
          return valB - valA;
        }
        return a.product.name.localeCompare(b.product.name);
      });
  }, [products, lowStockConfig, poolSearch, alertFilter, poolSort]);

  const filteredMovements = useMemo(() => {
    const q = moveSearch.trim().toLowerCase();
    return stockMovements.filter((m) => {
      if (moveFilter !== 'All' && m.type !== moveFilter) return false;
      if (!q) return true;
      return (
        m.productName.toLowerCase().includes(q) ||
        (m.note || '').toLowerCase().includes(q) ||
        (m.referenceId || '').toLowerCase().includes(q)
      );
    });
  }, [stockMovements, moveFilter, moveSearch]);

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjProd || !adjNote.trim()) return;
    await adjustProductStock({ productId: adjProd.id, type: adjType, quantity: adjQty, note: adjNote });
    setAdjProd(null);
    setAdjNote('');
  };

  const startInlineMinEdit = (p: Product) => {
    setEditingMinId(p.id);
    setEditingMinVal(String(p.minStockLevel));
  };

  const commitInlineMinEdit = async (p: Product) => {
    const parsed = Math.max(0, Math.min(100000, Math.round(Number(editingMinVal) || 0)));
    setEditingMinId(null);
    if (parsed === p.minStockLevel) return;
    setSavingMinId(p.id);
    try {
      await updateProductMinStock(p.id, parsed);
    } finally {
      setSavingMinId(null);
    }
  };

  const alertSubtext =
    alertSummary.totalAlerts === 0
      ? alertSummary.watch > 0
        ? `${alertSummary.watch} approaching min threshold`
        : 'All active SKUs above threshold'
      : [
          alertSummary.out > 0 ? `${alertSummary.out} out` : null,
          alertSummary.critical > 0 ? `${alertSummary.critical} critical` : null,
          alertSummary.low > 0 ? `${alertSummary.low} low` : null,
        ]
          .filter(Boolean)
          .join(' · ');

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Inventory Control"
        description="Track available, reserved, damaged, expired, and returned stock pools with customizable low-stock warning badges and a live audit trail."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <LiquidSegmentedControl<'pools' | 'movements'>
              value={invTab}
              onChange={setInvTab}
              ariaLabel="Inventory view"
              options={[
                { id: 'pools', label: 'Stock Pools', icon: <Package className="w-3.5 h-3.5" /> },
                { id: 'movements', label: `Audit Ledger (${stockMovements.length})`, icon: <History className="w-3.5 h-3.5" /> },
              ]}
            />
            <button
              type="button"
              onClick={() => setThresholdModalOpen(true)}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <BellRing className="w-3.5 h-3.5 text-amber-500" />
              <span>Alert Thresholds</span>
              <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-[#F3F4F6] dark:bg-[#262932] text-[#6B7280] dark:text-[#A1A7B3]">
                {lowStockConfig.mode === 'global' ? `Global ${lowStockConfig.globalThreshold}` : 'Per-SKU'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => generateInventoryReportPdf(products, settings)}
              className="px-4 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Valuation PDF</span>
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard label="Stock Purchase Valuation" value={formatCurrency(val.totalPurchaseValue, sym)} icon={<Package className="w-4 h-4" />} />
        <StatCard label="Wholesale Retail Valuation" value={formatCurrency(val.totalWholesaleValue, sym)} tone="accent" />
        <StatCard label="Available / Reserved Units" value={`${val.totalUnitsAvailable} / ${val.totalUnitsReserved}`} />
        <StatCard
          label="Low-Stock Alerts"
          value={String(alertSummary.totalAlerts)}
          subtext={alertSubtext}
          tone={
            alertSummary.urgentAlerts > 0
              ? 'danger'
              : alertSummary.totalAlerts > 0
              ? 'warning'
              : 'positive'
          }
        />
      </div>

      {invTab === 'pools' ? (
        <div className="space-y-4">
          {/* Stock Alert Filter & Search Toolbar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
            <div
              data-lenis-prevent
              onWheel={handleLandscapeRailWheel}
              className="landscape-scroll-rail flex items-center flex-nowrap overflow-x-auto max-w-full min-w-0 lg:flex-1 gap-0.5 p-1 rounded-full bg-[#EFEFF2] dark:bg-[#1E2128]"
            >
              {(
                [
                  { id: 'all', label: 'All SKUs', count: alertSummary.totalActive },
                  { id: 'alerts', label: 'All Alerts', count: alertSummary.totalAlerts },
                  { id: 'out', label: lowStockConfig.outOfStockLabel, count: alertSummary.out },
                  ...(lowStockConfig.criticalPercent > 0
                    ? [{ id: 'critical' as const, label: lowStockConfig.criticalLabel, count: alertSummary.critical }]
                    : []),
                  { id: 'low', label: lowStockConfig.lowLabel, count: alertSummary.low },
                  ...(lowStockConfig.watchBufferPercent > 0
                    ? [{ id: 'watch' as const, label: lowStockConfig.watchLabel, count: alertSummary.watch }]
                    : []),
                  { id: 'healthy', label: 'In Stock', count: alertSummary.healthy },
                ] as { id: 'all' | 'alerts' | StockAlertSeverity; label: string; count: number }[]
              ).map((tab) => {
                const isActive = alertFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAlertFilter(tab.id)}
                    className={`relative snap-start shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors duration-200 ${
                      isActive
                        ? 'text-[var(--accent-foreground)]'
                        : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#17191C] dark:hover:text-white'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="inventory-alert-filter-pill"
                        transition={LIQUID_SPRING}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-full bg-[var(--accent)] shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                    <span
                      className={`relative z-10 font-mono-num text-[10px] px-1.5 py-0.5 rounded-full ${
                        isActive
                          ? 'bg-white/20 dark:bg-black/15'
                          : 'bg-white/80 dark:bg-[#262932]'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-4 h-4 text-[#858B95] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={poolSearch}
                  onChange={(e) => setPoolSearch(e.target.value)}
                  placeholder="Search SKU or product..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                />
              </div>
              <AnimatedSelect
                value={poolSort}
                onChange={(e) => setPoolSort(e.target.value as typeof poolSort)}
                aria-label="Sort inventory products"
                className="px-3 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              >
                <option value="urgency">Sort: Alert Urgency</option>
                <option value="available">Sort: Lowest Available</option>
                <option value="name">Sort: Product Name</option>
                <option value="value">Sort: Stock Value</option>
              </AnimatedSelect>
            </div>
          </div>

          <div className="card-shell overflow-hidden">
            {evaluatedProducts.length === 0 ? (
              <EmptyState
                title="No matching inventory products"
                description="Try switching the alert filter or clearing your search query."
              />
            ) : (
              <>
                <div className="md:hidden divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                  {evaluatedProducts.map(({ product: p, evaluation }) => {
                    const stockColor =
                      evaluation.severity === 'out' || evaluation.severity === 'critical'
                        ? 'text-red-600 dark:text-red-400'
                        : evaluation.severity === 'low'
                        ? 'text-amber-600 dark:text-amber-400'
                        : evaluation.severity === 'watch'
                        ? 'text-sky-600 dark:text-sky-400'
                        : 'text-emerald-600 dark:text-emerald-400';
                    return (
                      <div key={p.id} className="p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-sm truncate">{p.name}</div>
                            <div className="text-[11px] text-[#858B95] font-mono-num truncate">
                              {p.sku}
                              {p.categoryName ? ` · ${p.categoryName}` : ''}
                            </div>
                          </div>
                          <StockWarningBadge
                            evaluation={evaluation}
                            showHealthy={lowStockConfig.showHealthyBadge}
                          />
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-xs">
                          <div className="p-2 rounded-xl bg-[#F7F8FA] dark:bg-[#101114]">
                            <div className="text-[10px] text-[#858B95]">Available</div>
                            <div className={`font-mono-num font-bold ${stockColor}`}>{p.availableStock}</div>
                          </div>
                          <div className="p-2 rounded-xl bg-[#F7F8FA] dark:bg-[#101114]">
                            <div className="text-[10px] text-[#858B95]">Min Alert</div>
                            <div className="font-mono-num font-semibold">{evaluation.threshold}</div>
                          </div>
                          <div className="p-2 rounded-xl bg-[#F7F8FA] dark:bg-[#101114]">
                            <div className="text-[10px] text-[#858B95]">Value</div>
                            <div className="font-mono-num font-semibold truncate">
                              {formatCurrency((p.availableStock + p.reservedStock) * p.purchaseCost, sym)}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setAdjProd(p);
                              setAdjType('purchase');
                              setAdjQty(
                                evaluation.deficit > 0
                                  ? Math.max(evaluation.deficit, 5)
                                  : Math.max(evaluation.threshold, 5)
                              );
                            }}
                            className="px-3.5 py-2 min-h-[38px] rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] inline-flex items-center gap-1.5"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>{evaluation.isAlert ? 'Restock' : 'Adjust Stock'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-[#858B95] border-b border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/70 dark:bg-[#22252B]/40">
                      <th className="py-3 px-4 font-medium">SKU / Product</th>
                      <th className="py-3 px-4 font-medium">Warning Status</th>
                      <th className="py-3 px-4 font-medium text-right">Available</th>
                      <th className="py-3 px-4 font-medium text-right">Reserved</th>
                      <th className="py-3 px-4 font-medium text-right">Damaged / Exp</th>
                      <th className="py-3 px-4 font-medium text-right">
                        {lowStockConfig.mode === 'global' ? 'Alert Threshold (Global)' : 'Alert Threshold'}
                      </th>
                      <th className="py-3 px-4 font-medium text-right">Stock Value</th>
                      <th className="py-3 px-4 font-medium text-right">Adjust</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                    {evaluatedProducts.map(({ product: p, evaluation }) => {
                      const isEditingMin = editingMinId === p.id;
                      const isSavingMin = savingMinId === p.id;
                      const rowHighlight =
                        evaluation.severity === 'out'
                          ? 'bg-red-50/45 dark:bg-red-950/15'
                          : evaluation.severity === 'critical'
                          ? 'bg-red-50/20 dark:bg-red-950/10'
                          : evaluation.severity === 'low'
                          ? 'bg-amber-50/20 dark:bg-amber-950/5'
                          : '';

                      const stockColor =
                        evaluation.severity === 'out' || evaluation.severity === 'critical'
                          ? 'text-red-600 dark:text-red-400'
                          : evaluation.severity === 'low'
                          ? 'text-amber-600 dark:text-amber-400'
                          : evaluation.severity === 'watch'
                          ? 'text-sky-600 dark:text-sky-400'
                          : 'text-emerald-600 dark:text-emerald-400';

                      return (
                        <tr key={p.id} className={rowHighlight}>
                          <td className="py-3 px-4">
                            <div className="font-medium">{p.name}</div>
                            <div className="text-xs text-[#858B95] font-mono-num">
                              {p.sku}
                              {p.categoryName ? ` · ${p.categoryName}` : ''}
                              {p.expiryDate ? ` · Exp ${p.expiryDate}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <StockWarningBadge
                              evaluation={evaluation}
                              showHealthy={lowStockConfig.showHealthyBadge}
                            />
                          </td>
                          <td className={`py-3 px-4 text-right font-mono-num font-semibold ${stockColor}`}>
                            {p.availableStock}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num text-[var(--accent)]">
                            {p.reservedStock}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num text-[#858B95]">
                            {p.damagedStock ?? 0} / {p.expiredStock ?? 0}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {lowStockConfig.mode === 'global' ? (
                              <button
                                type="button"
                                onClick={() => setThresholdModalOpen(true)}
                                title="Global threshold active — click to edit rules"
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-mono-num border border-dashed border-[#D1D5DB] dark:border-[#3A3E47] hover:border-[var(--accent)] text-[#4B5563] dark:text-[#D1D5DB]"
                              >
                                <span>{evaluation.threshold}</span>
                                <span className="text-[10px] font-sans text-[#858B95]">Global</span>
                              </button>
                            ) : isEditingMin ? (
                              <div className="inline-flex items-center justify-end gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  max={100000}
                                  autoFocus
                                  value={editingMinVal}
                                  onChange={(e) => setEditingMinVal(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void commitInlineMinEdit(p);
                                    } else if (e.key === 'Escape') {
                                      setEditingMinId(null);
                                    }
                                  }}
                                  aria-label={`Low stock threshold for ${p.name}`}
                                  className="w-16 px-2 py-1 text-xs text-right font-mono-num rounded-lg border border-[var(--accent)] bg-white dark:bg-[#101114] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => void commitInlineMinEdit(p)}
                                  aria-label={`Save threshold for ${p.name}`}
                                  className="p-1 rounded-md bg-[var(--accent)] text-[var(--accent-foreground)]"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingMinId(null)}
                                  aria-label="Cancel threshold edit"
                                  className="p-1 rounded-md border border-[#E9EBEF] dark:border-[#30333A] text-[#858B95]"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isSavingMin}
                                onClick={() => startInlineMinEdit(p)}
                                title="Click to customize low-stock threshold for this product"
                                className="group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-mono-num text-xs border border-transparent hover:border-[#E9EBEF] dark:hover:border-[#30333A] hover:bg-white dark:hover:bg-[#191B20] transition-colors"
                              >
                                {isSavingMin ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
                                ) : (
                                  <>
                                    <span>{p.minStockLevel}</span>
                                    <Edit3 className="w-3 h-3 text-[#858B95] opacity-60 group-hover:opacity-100 group-hover:text-[var(--accent)]" />
                                  </>
                                )}
                              </button>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num">
                            {formatCurrency((p.availableStock + p.reservedStock) * p.purchaseCost, sym)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setAdjProd(p);
                                setAdjType('purchase');
                                setAdjQty(
                                  evaluation.deficit > 0
                                    ? Math.max(evaluation.deficit, 5)
                                    : Math.max(evaluation.threshold, 5)
                                );
                              }}
                              className="px-3 py-1.5 rounded-lg text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)] inline-flex items-center gap-1"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                              <span>{evaluation.isAlert ? 'Restock' : 'Adjust'}</span>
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
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
            <div
              data-lenis-prevent
              onWheel={handleLandscapeRailWheel}
              className="landscape-scroll-rail flex items-center flex-nowrap overflow-x-auto max-w-full min-w-0 lg:flex-1 p-1 rounded-full bg-[#EFEFF2] dark:bg-[#1E2128] gap-0.5"
            >
              {['All', 'purchase', 'reserve', 'deduct', 'release', 'return', 'damage', 'expiry', 'adjustment'].map(
                (t) => {
                  const isActive = moveFilter === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setMoveFilter(t)}
                      className={`relative snap-start shrink-0 px-3 py-1.5 text-xs font-semibold rounded-full capitalize whitespace-nowrap transition-colors duration-200 ${
                        isActive
                          ? 'text-[var(--accent-foreground)]'
                          : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#17191C] dark:hover:text-white'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="inventory-move-filter-pill"
                          transition={LIQUID_SPRING}
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 rounded-full bg-[var(--accent)] shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{t}</span>
                    </button>
                  );
                }
              )}
            </div>
            <div className="flex items-center gap-2">
              <div className="relative w-56">
                <Search className="w-4 h-4 text-[#858B95] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={moveSearch}
                  onChange={(e) => setMoveSearch(e.target.value)}
                  placeholder="Filter product or note..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  exportRowsToCsv(
                    `stock-movements-${new Date().toISOString().slice(0, 10)}.csv`,
                    ['Timestamp', 'Product', 'Type', 'Delta', 'Reference', 'Note'],
                    filteredMovements.map((m) => [
                      m.createdAt,
                      m.productName,
                      m.type,
                      m.quantityDelta,
                      m.referenceId || '',
                      m.note || '',
                    ])
                  )
                }
                className="px-3 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
            </div>
          </div>

          <div className="card-shell overflow-hidden">
            {filteredMovements.length === 0 ? (
              <EmptyState title="No stock movements recorded" description="Every order reservation, deduction, and manual stock adjustment is logged here." />
            ) : (
              <>
                <div className="md:hidden divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                  {filteredMovements.map((m) => (
                    <div key={m.id} className="p-3.5 space-y-1.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{m.productName}</div>
                          <div className="text-[11px] font-mono-num text-[#858B95]">
                            {new Date(m.createdAt).toLocaleString('en-IN')} · <span className="capitalize font-semibold">{m.type}</span>
                          </div>
                        </div>
                        <span
                          className={`font-mono-num font-bold shrink-0 ${
                            m.quantityDelta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {m.quantityDelta >= 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                        </span>
                      </div>
                      {(m.note || m.referenceId) && (
                        <div className="text-[11px] text-[#858B95]">{m.note || m.referenceId}</div>
                      )}
                      <div className="flex items-center justify-end gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMove(m);
                            setEditMoveNote(m.note || '');
                          }}
                          aria-label={`Edit stock movement for ${m.productName}`}
                          className="px-2.5 py-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] text-xs inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteMoveTarget(m)}
                          aria-label={`Delete stock movement for ${m.productName}`}
                          className="px-2.5 py-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] text-red-600 text-xs inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[#858B95] border-b border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/70 dark:bg-[#22252B]/40">
                      <th className="py-3 px-4 font-medium">Timestamp</th>
                      <th className="py-3 px-4 font-medium">Product</th>
                      <th className="py-3 px-4 font-medium">Event</th>
                      <th className="py-3 px-4 font-medium text-right">Qty Delta</th>
                      <th className="py-3 px-4 font-medium">Audit Note</th>
                      <th className="py-3 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                    {filteredMovements.map((m) => (
                      <tr key={m.id}>
                        <td className="py-2.5 px-4 font-mono-num text-[#858B95] whitespace-nowrap">
                          {new Date(m.createdAt).toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-4 font-medium">{m.productName}</td>
                        <td className="py-2.5 px-4 capitalize font-semibold">{m.type}</td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono-num font-semibold ${
                            m.quantityDelta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {m.quantityDelta >= 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                        </td>
                        <td className="py-2.5 px-4 text-[#858B95]">{m.note || m.referenceId || '—'}</td>
                        <td className="py-2.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMove(m);
                                setEditMoveNote(m.note || '');
                              }}
                              aria-label={`Edit stock movement for ${m.productName}`}
                              title="Edit Note"
                              className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteMoveTarget(m)}
                              aria-label={`Delete stock movement for ${m.productName}`}
                              title="Delete Record"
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
        </div>
      )}

      <Modal open={Boolean(adjProd)} onClose={() => setAdjProd(null)} title={adjProd ? `Adjust Stock: ${adjProd.sku}` : ''} maxWidth="max-w-md">
        {adjProd && (
          <form onSubmit={handleAdjust} className="space-y-4">
            <div>
              <label className="block text-xs font-medium mb-1" htmlFor="adj-type">Adjustment Type</label>
              <AnimatedSelect id="adj-type" value={adjType} onChange={(e) => setAdjType(e.target.value as typeof adjType)} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]">
                <option value="purchase">Stock Replenishment (+)</option>
                <option value="return">Customer Return (+)</option>
                <option value="damage">Damaged Units (-)</option>
                <option value="expiry">Expired Units (-)</option>
                <option value="adjustment">Manual Count Delta (+/-)</option>
              </AnimatedSelect>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" htmlFor="adj-qty">Quantity</label>
              <input id="adj-qty" type="number" required value={adjQty} onChange={(e) => setAdjQty(Number(e.target.value))} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" htmlFor="adj-note">Audit Reason *</label>
              <input id="adj-note" required value={adjNote} onChange={(e) => setAdjNote(e.target.value)} placeholder="e.g. Damaged during transit unloading" className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAdjProd(null)} className="px-4 py-2 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A]">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)]">Apply Adjustment</button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(editingMove)}
        onClose={() => setEditingMove(null)}
        title="Edit Stock Movement Note"
        subtitle={editingMove ? `${editingMove.productName} · ${editingMove.type}` : undefined}
        maxWidth="max-w-md"
      >
        {editingMove && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await updateStockMovement(editingMove.id, { note: editMoveNote });
              setEditingMove(null);
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-medium mb-1" htmlFor="edit-move-note">Audit Note</label>
              <input
                id="edit-move-note"
                value={editMoveNote}
                onChange={(e) => setEditMoveNote(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingMove(null)} className="px-4 py-2 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A]">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)]">Save Note</button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteMoveTarget)}
        title="Delete Stock Movement Record"
        itemName={deleteMoveTarget ? `${deleteMoveTarget.productName} (${deleteMoveTarget.type})` : undefined}
        description="This removes this saved movement entry from the inventory log without altering current warehouse stock levels."
        onCancel={() => setDeleteMoveTarget(null)}
        onConfirm={async () => {
          if (deleteMoveTarget) await deleteStockMovement(deleteMoveTarget.id);
        }}
      />

      <LowStockThresholdModal
        open={thresholdModalOpen}
        onClose={() => setThresholdModalOpen(false)}
        config={lowStockConfig}
        activeProductsCount={alertSummary.totalActive}
        onSave={async (nextConfig) => {
          await updateSiteSettings({ lowStockConfig: nextConfig });
        }}
        onApplyAllProducts={async (threshold) => {
          await applyGlobalMinStockToAllProducts(threshold);
        }}
      />
    </div>
  );
}
