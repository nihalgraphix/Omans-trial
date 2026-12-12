import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowRight,
  Banknote,
  CheckSquare,
  Download,
  Edit3,
  Eye,
  FileText,
  History,
  Kanban,
  LayoutGrid,
  List,
  Package,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import type { Order, OrderStatus, Product, UnitType } from '../../types';
import { exportRowsToCsv, formatCurrency } from '../../utils/accounting';
import { ALLOWED_ADMIN_TRANSITIONS, computeInventoryValuation } from '../../utils/inventory';
import { parseBulkProductsCsv } from '../../utils/intelligence';
import { generateBatchOrdersPdf, generateInventoryReportPdf, generateOrderInvoicePdf } from '../../utils/pdf';
import {
  EmptyState,
  Modal,
  ProductImage,
  SectionHeader,
  StatCard,
  StatusText,
  UserAvatar,
} from '../../components/ui/Primitives';

const UNIT_TYPES: UnitType[] = [
  'Piece',
  'Kilogram',
  'Gram',
  'Litre',
  'Millilitre',
  'Box',
  'Packet',
  'Carton',
  'Dozen',
  'Custom',
];

const PIPELINE_STAGES: { status: OrderStatus; label: string; next?: OrderStatus; nextLabel?: string }[] = [
  { status: 'Pending', label: 'Pending', next: 'Approved', nextLabel: 'Approve' },
  { status: 'Approved', label: 'Approved', next: 'Processing', nextLabel: 'Process' },
  { status: 'Processing', label: 'Processing', next: 'Packed', nextLabel: 'Pack' },
  { status: 'Packed', label: 'Packed', next: 'Dispatched', nextLabel: 'Dispatch' },
  { status: 'Dispatched', label: 'Dispatched', next: 'Delivered', nextLabel: 'Deliver' },
  { status: 'Delivered', label: 'Delivered', next: 'Completed', nextLabel: 'Complete' },
];

export function AdminOrdersView() {
  const {
    settings,
    orders,
    users,
    adminUpdateOrderStatus,
    recordCashPayment,
    notifyToast,
  } = useApp();

  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'pipeline'>('table');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [driverName, setDriverName] = useState('');
  const [recipientName, setRecipientName] = useState('');

  // Quick Cash Collection modal
  const [payOrder, setPayOrder] = useState<Order | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payNotes, setPayNotes] = useState('');

  const sym = settings.currencySymbol;

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (statusFilter !== 'All' && o.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.shopName.toLowerCase().includes(q) ||
          o.deliveryAddress.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [orders, statusFilter, search]);

  const liveSelected = selectedOrder ? orders.find((o) => o.id === selectedOrder.id) ?? selectedOrder : null;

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
      Approved: 'Processing',
      Processing: 'Packed',
      Packed: 'Dispatched',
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
      ['OrderNumber', 'Date', 'Shop', 'Status', 'PaymentStatus', 'GrandTotal', 'CashReceived', 'Outstanding', 'DeliveryAddress'],
      target.map((o) => [
        o.orderNumber,
        o.createdAt.slice(0, 10),
        o.shopName,
        o.status,
        o.paymentStatus,
        o.grandTotal,
        o.cashReceived,
        o.outstandingBalance,
        o.deliveryAddress,
      ])
    );
  };

  const handleTransition = async (order: Order, nextStatus: OrderStatus) => {
    await adminUpdateOrderStatus(order.id, nextStatus, actionNote || undefined, {
      driverName: driverName.trim() || undefined,
      recipientName: nextStatus === 'Delivered' ? recipientName || order.shopName : undefined,
    });
    setActionNote('');
    setDriverName('');
    setRecipientName('');
  };

  const handleRecordCash = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payOrder || payAmount <= 0) return;
    await recordCashPayment({
      shopId: payOrder.shopId,
      orderId: payOrder.id,
      amount: payAmount,
      method: 'Cash on Delivery',
      notes: payNotes || `Cash collected against ${payOrder.orderNumber}`,
    });
    setPayOrder(null);
    setPayAmount(0);
    setPayNotes('');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Orders Management"
        description="Real-time order approval, bulk fulfillment actions, pipeline board, stock deduction, cash collection, and PDF invoicing."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 rounded-xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A]">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                  viewMode === 'table'
                    ? 'bg-[#17191C] text-white dark:bg-[#F5F5F5] dark:text-[#101114]'
                    : 'text-[#858B95]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>Table</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('pipeline')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                  viewMode === 'pipeline'
                    ? 'bg-[#17191C] text-white dark:bg-[#F5F5F5] dark:text-[#101114]'
                    : 'text-[#858B95]'
                }`}
              >
                <Kanban className="w-3.5 h-3.5" />
                <span>Pipeline</span>
              </button>
            </div>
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

      <div className="flex flex-wrap items-center justify-between gap-3">
        {viewMode === 'table' ? (
          <div className="inline-flex flex-wrap p-1 rounded-xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A] gap-1">
            {['All', 'Pending', 'Approved', 'Processing', 'Packed', 'Dispatched', 'Delivered', 'Completed', 'Amendment Requested', 'Cancelled'].map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-[#17191C] text-white dark:bg-white dark:text-[#101114]'
                      : 'text-[#858B95]'
                  }`}
                >
                  {st}
                </button>
              )
            )}
          </div>
        ) : (
          <p className="text-xs text-[#858B95]">
            Fulfillment Pipeline · Advance orders across stages in one click or inspect any order card.
          </p>
        )}
        <div className="relative w-64">
          <Search className="w-4 h-4 text-[#858B95] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order # or shop..."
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
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent)] text-white disabled:opacity-50 whitespace-nowrap"
            >
              Bulk Approve Pending
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void handleBulkAdvance()}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#17191C] text-white dark:bg-white dark:text-[#101114] disabled:opacity-50 whitespace-nowrap"
            >
              Advance Stage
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
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6 gap-4">
          {PIPELINE_STAGES.map((stage) => {
            const stageOrders = orders.filter((o) => {
              if (o.status !== stage.status) return false;
              if (!search.trim()) return true;
              const q = search.toLowerCase();
              return (
                o.orderNumber.toLowerCase().includes(q) ||
                o.shopName.toLowerCase().includes(q)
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
                      return (
                      <div
                        key={ord.id}
                        className="p-3 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/70 dark:bg-[#22252B]/60 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <UserAvatar
                              src={ordShop?.avatarUrl}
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
                        <div className="flex items-center justify-between text-[11px] font-mono-num">
                          <span className="font-semibold">{formatCurrency(ord.grandTotal, sym)}</span>
                          <span className="text-[#858B95]">{ord.items.length} SKUs</span>
                        </div>
                        {stage.next && (
                          <button
                            type="button"
                            onClick={() =>
                              void adminUpdateOrderStatus(
                                ord.id,
                                stage.next!,
                                `Advanced to ${stage.next} from pipeline`
                              )
                            }
                            className="w-full py-1.5 rounded-lg text-[11px] font-semibold bg-[var(--accent)] text-white hover:opacity-95 inline-flex items-center justify-center gap-1"
                          >
                            <span>{stage.nextLabel}</span>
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
            <div className="overflow-x-auto">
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
                    return (
                      <tr
                        key={o.id}
                        className={`hover:bg-[#F7F8FA]/60 dark:hover:bg-[#22252B]/30 ${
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
                          <div className="font-mono-num text-xs font-semibold">{o.orderNumber}</div>
                          <div className="text-[11px] text-[#858B95]">
                            {new Date(o.createdAt).toLocaleDateString('en-IN')}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <UserAvatar
                              src={shop?.avatarUrl}
                              name={o.shopName}
                              fallbackName={shop?.fullName}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="font-medium truncate">{o.shopName}</div>
                              <div className="text-xs text-[#858B95] truncate max-w-[210px]">{o.deliveryAddress}</div>
                            </div>
                          </div>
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
                                onClick={() => void adminUpdateOrderStatus(o.id, 'Approved', 'Order approved for fulfillment')}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-[var(--accent)] hover:opacity-95"
                              >
                                Approve
                              </button>
                            )}
                            {o.outstandingBalance > 0 && !['Pending', 'Rejected', 'Cancelled', 'Returned'].includes(o.status) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayOrder(o);
                                  setPayAmount(o.outstandingBalance);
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
                              onClick={() => generateOrderInvoicePdf(o, settings, shop, 'download')}
                              aria-label={`Download invoice ${o.orderNumber}`}
                              className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                              title="Download Invoice PDF"
                            >
                              <FileText className="w-4 h-4" />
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
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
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
                src={modalShop?.avatarUrl}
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

            <div>
              <h3 className="text-xs font-semibold text-[#858B95] mb-2">Line Items</h3>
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
                        <td className="py-2 px-3 text-right font-mono-num">{item.quantity} {item.unitType}</td>
                        <td className="py-2 px-3 text-right font-mono-num">{formatCurrency(item.unitPrice, sym)}</td>
                        <td className="py-2 px-3 text-right font-mono-num font-semibold">{formatCurrency(item.lineTotal, sym)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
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
                {liveSelected.status === 'Dispatched' && (
                  <input
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Delivery Proof: Recipient full name"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                  />
                )}
                <div className="flex flex-wrap gap-2">
                  {ALLOWED_ADMIN_TRANSITIONS[liveSelected.status].map((nextSt) => (
                    <button
                      key={nextSt}
                      type="button"
                      onClick={() => void handleTransition(liveSelected, nextSt)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-opacity ${
                        nextSt === 'Rejected' || nextSt === 'Cancelled' || nextSt === 'Returned'
                          ? 'border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10'
                          : 'bg-[var(--accent)] text-white hover:opacity-95'
                      }`}
                    >
                      Mark as {nextSt}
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
                      'download'
                    )
                  }
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] inline-flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Invoice PDF</span>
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
        title="Record Cash Collection"
        subtitle={payOrder ? `${payOrder.orderNumber} · ${payOrder.shopName}` : ''}
        maxWidth="max-w-md"
      >
        {payOrder && (
          <form onSubmit={handleRecordCash} className="space-y-4">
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
              <label className="block text-xs font-medium mb-1" htmlFor="pay-cash-amt">
                Cash Collected Now ({sym}) *
              </label>
              <input
                id="pay-cash-amt"
                type="number"
                required
                min={1}
                max={payOrder.outstandingBalance}
                step="0.01"
                value={payAmount}
                onChange={(e) => setPayAmount(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num"
              />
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
              <button type="submit" className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700">
                Confirm Cash Receipt
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export function AdminProductsView() {
  const { settings, products, categories, saveProduct, deleteOrArchiveProduct, notifyToast } = useApp();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'newest' | 'margin' | 'lowStock' | 'price'>('newest');
  const [layoutMode, setLayoutMode] = useState<'grid' | 'table'>('grid');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<Product> | null>(null);

  // Bulk CSV Import Modal
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvRawText, setCsvRawText] = useState('');
  const [importingCsv, setImportingCsv] = useState(false);

  const sym = settings.currencySymbol;

  const filtered = useMemo(() => {
    const base = products.filter((p) => {
      if (p.archived) return false;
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
  }, [products, catFilter, search, sortBy]);

  const parsedCsv = useMemo(
    () => (csvRawText.trim() ? parseBulkProductsCsv(csvRawText, categories) : { validRows: [], errors: [] }),
    [csvRawText, categories]
  );

  const openNew = () => {
    setEditing({
      name: '',
      sku: `VW-${Math.floor(1000 + Math.random() * 8999)}`,
      barcode: '',
      description: '',
      categoryId: categories[0]?.id || '',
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
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing?.name?.trim() || !editing?.sku?.trim() || !editing?.categoryId) return;
    await saveProduct({
      ...editing,
      name: editing.name,
      sku: editing.sku,
      categoryId: editing.categoryId,
    });
    setModalOpen(false);
    setEditing(null);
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
              className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[var(--accent)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Product</span>
            </button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap p-1 rounded-xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A] gap-1">
          <button
            type="button"
            onClick={() => setCatFilter('All')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
              catFilter === 'All' ? 'bg-[#17191C] text-white dark:bg-white dark:text-[#101114]' : 'text-[#858B95]'
            }`}
          >
            All Categories
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCatFilter(c.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                catFilter === c.id ? 'bg-[#17191C] text-white dark:bg-white dark:text-[#101114]' : 'text-[#858B95]'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Sort catalog"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
          >
            <option value="newest">Sort: Newest</option>
            <option value="margin">Sort: Highest Margin</option>
            <option value="lowStock">Sort: Lowest Stock</option>
            <option value="price">Sort: Highest Price</option>
          </select>
          <div className="inline-flex p-1 rounded-xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A]">
            <button
              type="button"
              onClick={() => setLayoutMode('grid')}
              aria-label="Grid view"
              className={`p-1.5 rounded-lg ${layoutMode === 'grid' ? 'bg-[#17191C] text-white dark:bg-white dark:text-[#101114]' : 'text-[#858B95]'}`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('table')}
              aria-label="Table view"
              className={`p-1.5 rounded-lg ${layoutMode === 'table' ? 'bg-[#17191C] text-white dark:bg-white dark:text-[#101114]' : 'text-[#858B95]'}`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="relative w-56">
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

      {filtered.length === 0 ? (
        <EmptyState
          title="No products in catalog"
          description="Add individual wholesale SKUs or use Bulk Import CSV to populate your catalog in seconds."
        />
      ) : layoutMode === 'table' ? (
        <div className="card-shell overflow-hidden">
          <div className="overflow-x-auto">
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
                  const isLow = p.availableStock <= p.minStockLevel;
                  return (
                    <tr key={p.id} className="hover:bg-[#F7F8FA]/60 dark:hover:bg-[#22252B]/30">
                      <td className="py-3 px-4">
                        <div className="font-medium">{p.name}</div>
                        <div className="text-xs text-[#858B95] font-mono-num">
                          {p.sku} · Per {p.unitType}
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
                      <td className={`py-3 px-4 text-right font-mono-num font-semibold ${isLow ? 'text-red-600' : ''}`}>
                        {p.availableStock} / {p.reservedStock}r
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(p);
                              setModalOpen(true);
                            }}
                            aria-label={`Edit ${p.name}`}
                            className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteOrArchiveProduct(p.id, false)}
                            aria-label={`Archive ${p.name}`}
                            className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-amber-500 text-amber-600"
                          >
                            <Archive className="w-3.5 h-3.5" />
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
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((p) => {
            const margin = p.wholesalePrice > 0 ? Math.round(((p.wholesalePrice - p.purchaseCost) / p.wholesalePrice) * 100) : 0;
            const isLow = p.availableStock <= p.minStockLevel;
            return (
              <div key={p.id} className="card-shell p-4 flex flex-col gap-3.5">
                <ProductImage src={p.imageUrl} alt={p.name} className="w-full h-44" />
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs text-[#858B95]">
                    <span>{p.categoryName} · {p.sku}</span>
                    {p.featured && <span className="font-semibold text-[var(--accent)]">Featured</span>}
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
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(p);
                        setModalOpen(true);
                      }}
                      aria-label={`Edit ${p.name}`}
                      className="p-2 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteOrArchiveProduct(p.id, false)}
                      aria-label={`Archive ${p.name}`}
                      className="p-2 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] hover:border-amber-500 text-amber-600"
                    >
                      <Archive className="w-3.5 h-3.5" />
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
              <label className="px-3 py-1.5 rounded-lg bg-[#17191C] text-white dark:bg-white dark:text-[#101114] font-semibold cursor-pointer inline-flex items-center gap-1.5">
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
                className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-[var(--accent)] disabled:opacity-40"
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
      >
        {editing && (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1" htmlFor="prod-name">Product Name *</label>
                <input id="prod-name" required value={editing.name || ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="prod-sku">SKU *</label>
                <input id="prod-sku" required value={editing.sku || ''} onChange={(e) => setEditing({ ...editing, sku: e.target.value })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="prod-bar">Barcode</label>
                <input id="prod-bar" value={editing.barcode || ''} onChange={(e) => setEditing({ ...editing, barcode: e.target.value })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="prod-cat">Category *</label>
                <select id="prod-cat" value={editing.categoryId || ''} onChange={(e) => setEditing({ ...editing, categoryId: e.target.value })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]">
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="prod-unit">Unit Type</label>
                <select id="prod-unit" value={editing.unitType || 'Carton'} onChange={(e) => setEditing({ ...editing, unitType: e.target.value })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]">
                  {UNIT_TYPES.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="prod-cost">Purchase Cost ({sym}) *</label>
                <input id="prod-cost" type="number" required min={0} value={editing.purchaseCost ?? 0} onChange={(e) => setEditing({ ...editing, purchaseCost: Number(e.target.value) })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="prod-price">Wholesale Price ({sym}) *</label>
                <input id="prod-price" type="number" required min={0} value={editing.wholesalePrice ?? 0} onChange={(e) => setEditing({ ...editing, wholesalePrice: Number(e.target.value) })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="prod-stock">Available Stock *</label>
                <input id="prod-stock" type="number" required min={0} value={editing.availableStock ?? 0} onChange={(e) => setEditing({ ...editing, availableStock: Number(e.target.value) })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="prod-min">Minimum Stock Alert</label>
                <input id="prod-min" type="number" min={0} value={editing.minStockLevel ?? 5} onChange={(e) => setEditing({ ...editing, minStockLevel: Number(e.target.value) })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="prod-disc">Discount (%)</label>
                <input id="prod-disc" type="number" min={0} max={50} value={editing.discountPercent ?? 0} onChange={(e) => setEditing({ ...editing, discountPercent: Number(e.target.value) })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="prod-exp">Expiry Date</label>
                <input id="prod-exp" type="date" value={editing.expiryDate || ''} onChange={(e) => setEditing({ ...editing, expiryDate: e.target.value })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1" htmlFor="prod-desc">Description</label>
                <textarea id="prod-desc" rows={2} value={editing.description || ''} onChange={(e) => setEditing({ ...editing, description: e.target.value })} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]" />
              </div>
              <div className="sm:col-span-2 flex items-center gap-6 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={editing.enabled ?? true} onChange={(e) => setEditing({ ...editing, enabled: e.target.checked })} />
                  <span>Active on Food Products Catalog</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={editing.featured ?? false} onChange={(e) => setEditing({ ...editing, featured: e.target.checked })} />
                  <span>Featured Product</span>
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A]">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-[var(--accent)]">Save Product</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export function AdminCategoriesView() {
  const { categories, products, saveCategory, deleteCategory } = useApp();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await saveCategory({ name, description });
    setName('');
    setDescription('');
  };

  return (
    <div className="space-y-6">
      <SectionHeader title="Categories" description="Organize wholesale catalog departments for shop browsing and sales reporting." />
      <form onSubmit={handleAdd} className="card-shell p-5 flex flex-col sm:flex-row gap-3">
        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="New category name" aria-label="New category name" className="flex-1 px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]" />
        <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Short description (optional)" aria-label="Category description" className="flex-1 px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]" />
        <button type="submit" className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-[var(--accent)] whitespace-nowrap">Add Category</button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {categories.map((cat) => {
          const count = products.filter((p) => !p.archived && p.categoryId === cat.id).length;
          return (
            <div key={cat.id} className="card-shell p-5 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">{cat.name}</h3>
                <p className="text-xs text-[#858B95] mt-1">{cat.description || 'Wholesale product group'}</p>
                <p className="text-xs font-mono-num text-[var(--accent)] mt-2">{count} active SKUs</p>
              </div>
              <button
                type="button"
                onClick={() => void deleteCategory(cat.id)}
                aria-label={`Delete category ${cat.name}`}
                className="p-2 rounded-xl text-[#858B95] hover:text-red-600"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AdminInventoryView() {
  const { settings, products, stockMovements, adjustProductStock } = useApp();
  const [invTab, setInvTab] = useState<'pools' | 'movements'>('pools');
  const [moveFilter, setMoveFilter] = useState<string>('All');
  const [moveSearch, setMoveSearch] = useState('');

  const [adjProd, setAdjProd] = useState<Product | null>(null);
  const [adjType, setAdjType] = useState<'purchase' | 'damage' | 'expiry' | 'return' | 'adjustment'>('purchase');
  const [adjQty, setAdjQty] = useState(5);
  const [adjNote, setAdjNote] = useState('');

  const val = useMemo(() => computeInventoryValuation(products), [products]);
  const sym = settings.currencySymbol;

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

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Inventory Control"
        description="Track available, reserved, damaged, expired, and returned stock pools with atomic order reservations and a live movement audit trail."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 rounded-xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A]">
              <button
                type="button"
                onClick={() => setInvTab('pools')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                  invTab === 'pools'
                    ? 'bg-[#17191C] text-white dark:bg-white dark:text-[#101114]'
                    : 'text-[#858B95]'
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                <span>Stock Pools</span>
              </button>
              <button
                type="button"
                onClick={() => setInvTab('movements')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                  invTab === 'movements'
                    ? 'bg-[#17191C] text-white dark:bg-white dark:text-[#101114]'
                    : 'text-[#858B95]'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Audit Ledger ({stockMovements.length})</span>
              </button>
            </div>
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

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Stock Purchase Valuation" value={formatCurrency(val.totalPurchaseValue, sym)} icon={<Package className="w-4 h-4" />} />
        <StatCard label="Wholesale Retail Valuation" value={formatCurrency(val.totalWholesaleValue, sym)} tone="accent" />
        <StatCard label="Available / Reserved Units" value={`${val.totalUnitsAvailable} / ${val.totalUnitsReserved}`} />
        <StatCard label="Low-Stock SKUs" value={String(val.lowStockProducts.length)} tone={val.lowStockProducts.length > 0 ? 'danger' : 'positive'} />
      </div>

      {invTab === 'pools' ? (
        <div className="card-shell overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-[#858B95] border-b border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/70 dark:bg-[#22252B]/40">
                  <th className="py-3 px-4 font-medium">SKU / Product</th>
                  <th className="py-3 px-4 font-medium text-right">Available</th>
                  <th className="py-3 px-4 font-medium text-right">Reserved</th>
                  <th className="py-3 px-4 font-medium text-right">Damaged / Exp</th>
                  <th className="py-3 px-4 font-medium text-right">Min Level</th>
                  <th className="py-3 px-4 font-medium text-right">Stock Value</th>
                  <th className="py-3 px-4 font-medium text-right">Adjust</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                {products.filter((p) => !p.archived).map((p) => {
                  const isLow = p.availableStock <= p.minStockLevel;
                  return (
                    <tr key={p.id}>
                      <td className="py-3 px-4">
                        <div className="font-medium">{p.name}</div>
                        <div className="text-xs text-[#858B95] font-mono-num">
                          {p.sku} {p.expiryDate ? `· Exp ${p.expiryDate}` : ''}
                        </div>
                      </td>
                      <td className={`py-3 px-4 text-right font-mono-num font-semibold ${isLow ? 'text-red-600' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {p.availableStock}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-[var(--accent)]">{p.reservedStock}</td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#858B95]">
                        {p.damagedStock ?? 0} / {p.expiredStock ?? 0}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num">{p.minStockLevel}</td>
                      <td className="py-3 px-4 text-right font-mono-num">
                        {formatCurrency((p.availableStock + p.reservedStock) * p.purchaseCost, sym)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setAdjProd(p)}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)] inline-flex items-center gap-1"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>Adjust</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap p-1 rounded-xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A] gap-1">
              {['All', 'purchase', 'reserve', 'deduct', 'release', 'return', 'damage', 'expiry', 'adjustment'].map(
                (t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setMoveFilter(t)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-lg capitalize ${
                      moveFilter === t
                        ? 'bg-[#17191C] text-white dark:bg-white dark:text-[#101114]'
                        : 'text-[#858B95]'
                    }`}
                  >
                    {t}
                  </button>
                )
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
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[#858B95] border-b border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/70 dark:bg-[#22252B]/40">
                      <th className="py-3 px-4 font-medium">Timestamp</th>
                      <th className="py-3 px-4 font-medium">Product</th>
                      <th className="py-3 px-4 font-medium">Event</th>
                      <th className="py-3 px-4 font-medium text-right">Qty Delta</th>
                      <th className="py-3 px-4 font-medium">Audit Note</th>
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <Modal open={Boolean(adjProd)} onClose={() => setAdjProd(null)} title={adjProd ? `Adjust Stock: ${adjProd.sku}` : ''} maxWidth="max-w-md">
        {adjProd && (
          <form onSubmit={handleAdjust} className="space-y-4">
            <div>
              <label className="block text-xs font-medium mb-1" htmlFor="adj-type">Adjustment Type</label>
              <select id="adj-type" value={adjType} onChange={(e) => setAdjType(e.target.value as typeof adjType)} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]">
                <option value="purchase">Stock Replenishment (+)</option>
                <option value="return">Customer Return (+)</option>
                <option value="damage">Damaged Units (-)</option>
                <option value="expiry">Expired Units (-)</option>
                <option value="adjustment">Manual Count Delta (+/-)</option>
              </select>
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
              <button type="submit" className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-[var(--accent)]">Apply Adjustment</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
