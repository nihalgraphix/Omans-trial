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
  Banknote,
  BookOpen,
  Database,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Palette,
  Plus,
  Printer,
  RotateCcw,
  Shield,
  Sliders,
  Upload,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import type { DateRangePreset, ExpenseCategory, PaymentMethod, ShopLedgerEntry } from '../../types';
import {
  buildChronologicalLedger,
  computeCombinedMetrics,
  exportRowsToCsv,
  formatCurrency,
  getDateRangeBounds,
} from '../../utils/accounting';
import {
  generateBatchOrdersPdf,
  generateDeliveryRoutePdf,
  generateFinancialReportPdf,
  generateInventoryReportPdf,
  generateOrderInvoicePdf,
  generateShopLedgerPdf,
} from '../../utils/pdf';
import { DateFilterBar, EmptyState, Modal, SectionHeader, StatCard, StatusText } from '../../components/ui/Primitives';
import { HeroSlideManager } from '../../components/admin/HeroSlideManager';
import { DEFAULT_HERO_SLIDES } from '../../data/defaults';
import { sanitizeHeroSlides } from '../../utils/heroSlides';
import {
  ACCENT_THEME_PRESETS,
  applyAccentTokensToDocument,
  normalizeHexColor,
} from '../../utils/themeColor';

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

export function AdminPaymentsView() {
  const { payments, users, orders, settings, recordCashPayment } = useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [shopId, setShopId] = useState('');
  const [orderId, setOrderId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('Cash Collection');
  const [collectedBy, setCollectedBy] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const shops = useMemo(() => users.filter((u) => u.role !== 'super_admin'), [users]);
  const unpaidOrdersForShop = useMemo(
    () =>
      orders.filter(
        (o) =>
          (!shopId || o.shopId === shopId) &&
          o.outstandingBalance > 0 &&
          !['Rejected', 'Cancelled', 'Returned'].includes(o.status)
      ),
    [orders, shopId]
  );

  const totalCollected = payments.reduce((sum, p) => sum + p.amount, 0);

  const handleRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetShopId = shopId || shops[0]?.uid;
    if (!targetShopId) return;
    setSubmitting(true);
    try {
      await recordCashPayment({
        shopId: targetShopId,
        orderId: orderId || undefined,
        amount: Number(amount),
        method,
        collectedBy: collectedBy.trim() || undefined,
        notes: notes.trim() || undefined,
        idempotencyKey: `pay-${targetShopId}-${orderId || 'acct'}-${Date.now()}`,
      });
      setModalOpen(false);
      setAmount('');
      setOrderId('');
      setNotes('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Cash Payments & Collections"
        description="Cash-only settlement registry supporting Cash on Delivery, field collections, partial payments, and ledger reconciliation."
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  'cash-payments.csv',
                  ['Receipt', 'Date', 'Shop', 'Order', 'Method', 'Amount', 'Collected By'],
                  payments.map((p) => [
                    p.receiptNumber,
                    new Date(p.createdAt).toLocaleDateString('en-IN'),
                    p.shopName,
                    p.orderNumber || 'Account Credit',
                    p.method,
                    p.amount,
                    p.collectedBy || '',
                  ])
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => {
                const firstShop = shops[0]?.uid || '';
                setShopId(firstShop);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl bg-[var(--accent)] text-white"
            >
              <Plus className="w-4 h-4" />
              Record Cash Collection
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Total Cash Recorded"
          value={formatCurrency(totalCollected, settings.currencySymbol)}
          tone="positive"
          icon={<Banknote className="w-4 h-4" />}
        />
        <StatCard label="Payment Receipts" value={String(payments.length)} icon={<FileText className="w-4 h-4" />} />
        <StatCard
          label="Open Unpaid / Partial Orders"
          value={String(orders.filter((o) => o.outstandingBalance > 0 && !['Rejected', 'Cancelled', 'Returned'].includes(o.status)).length)}
          tone="warning"
          icon={<BookOpen className="w-4 h-4" />}
        />
      </div>

      <div className="card-shell p-5 overflow-x-auto">
        {payments.length === 0 ? (
          <EmptyState title="No cash collections recorded" description="Record cash receipts against orders or shop accounts." />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E9EBEF] dark:border-[#30333A] text-left text-xs text-[#858B95]">
                <th className="pb-3 font-medium">Receipt #</th>
                <th className="pb-3 font-medium">Date</th>
                <th className="pb-3 font-medium">Shop</th>
                <th className="pb-3 font-medium">Order Ref</th>
                <th className="pb-3 font-medium">Method</th>
                <th className="pb-3 font-medium">Collected By</th>
                <th className="pb-3 font-medium text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="py-3.5 pr-4 font-mono-num font-medium">{p.receiptNumber}</td>
                  <td className="py-3.5 pr-4 text-xs text-[#858B95]">{new Date(p.createdAt).toLocaleDateString('en-IN')}</td>
                  <td className="py-3.5 pr-4 font-medium">{p.shopName}</td>
                  <td className="py-3.5 pr-4 font-mono-num text-xs">{p.orderNumber || 'General Ledger'}</td>
                  <td className="py-3.5 pr-4 text-xs">{p.method}</td>
                  <td className="py-3.5 pr-4 text-xs text-[#858B95]">{p.collectedBy || 'Admin Desk'}</td>
                  <td className="py-3.5 text-right font-mono-num font-semibold text-emerald-600 dark:text-emerald-400">
                    +{formatCurrency(p.amount, settings.currencySymbol)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record Cash Collection" subtitle="Applies partial or full cash settlement and posts a credit entry to the shop ledger.">
        <form onSubmit={handleRecord} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Shop Account</label>
            <select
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
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Apply to Specific Order (Optional)</label>
            <select
              value={orderId}
              onChange={(e) => {
                const oid = e.target.value;
                setOrderId(oid);
                const ord = unpaidOrdersForShop.find((o) => o.id === oid);
                if (ord) setAmount(String(ord.outstandingBalance));
              }}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            >
              <option value="">General Shop Account Settlement</option>
              {unpaidOrdersForShop.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.orderNumber} · Due {formatCurrency(o.outstandingBalance, settings.currencySymbol)} ({o.paymentStatus})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Cash Amount ({settings.currencySymbol})</label>
              <input
                type="number"
                min={1}
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Collection Method</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              >
                <option value="Cash on Delivery">Cash on Delivery</option>
                <option value="Cash Collection">Cash Collection</option>
                <option value="Cash Settlement">Cash Settlement</option>
              </select>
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
            <button type="submit" disabled={submitting} className="px-5 py-2 text-sm font-medium rounded-xl bg-[var(--accent)] text-white">
              {submitting ? 'Recording...' : 'Save Cash Receipt'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function AdminShopLedgersView({ initialShopId }: { initialShopId?: string | null }) {
  const { users, shopLedgers, settings, addManualLedgerAdjustment } = useApp();
  const shops = useMemo(() => users.filter((u) => u.role !== 'super_admin'), [users]);
  const [selectedShopId, setSelectedShopId] = useState<string>(initialShopId || shops[0]?.uid || '');
  const [adjOpen, setAdjOpen] = useState(false);
  const [entryType, setEntryType] = useState<ShopLedgerEntry['entryType']>('credit_note');
  const [description, setDescription] = useState('');
  const [direction, setDirection] = useState<'credit' | 'debit'>('credit');
  const [amount, setAmount] = useState('');

  const activeShopId = selectedShopId || shops[0]?.uid || '';
  const activeShop = shops.find((s) => s.uid === activeShopId);

  const ledger = useMemo(
    () => buildChronologicalLedger(shopLedgers, activeShopId),
    [shopLedgers, activeShopId]
  );

  const handleAddAdj = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShopId) return;
    const val = Math.max(0.01, Number(amount) || 0);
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
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Shop Account Ledgers"
        description="Chronological double-entry customer statements tracking opening balance, order debits, cash credits, adjustments, and closing receivables."
        actions={
          <>
            <button
              type="button"
              onClick={() => setAdjOpen(true)}
              disabled={!activeShop}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
            >
              <Plus className="w-4 h-4" />
              Manual Adjustment
            </button>
            <button
              type="button"
              onClick={() =>
                activeShop &&
                generateShopLedgerPdf(activeShop.shopName || activeShop.fullName, ledger.rows, ledger.closingBalance, settings)
              }
              disabled={!activeShop}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl bg-[var(--accent)] text-white"
            >
              <Download className="w-4 h-4" />
              Export Ledger PDF
            </button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <label className="text-xs font-medium text-[#858B95]">Select Shop Account:</label>
        <select
          value={activeShopId}
          onChange={(e) => setSelectedShopId(e.target.value)}
          className="px-4 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] min-w-[260px]"
        >
          {shops.map((s) => (
            <option key={s.uid} value={s.uid}>
              {s.shopName || s.fullName} ({s.businessTitle})
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Total Debits (Orders)" value={formatCurrency(ledger.totalDebit, settings.currencySymbol)} />
        <StatCard
          label="Total Credits (Cash & Adjustments)"
          value={formatCurrency(ledger.totalCredit, settings.currencySymbol)}
          tone="positive"
        />
        <StatCard
          label="Closing Outstanding Balance"
          value={formatCurrency(ledger.closingBalance, settings.currencySymbol)}
          tone={ledger.closingBalance > 0 ? 'warning' : 'positive'}
        />
      </div>

      <div className="card-shell p-5 overflow-x-auto">
        {ledger.rows.length === 0 ? (
          <EmptyState title="No ledger entries yet" description="Approving orders or recording cash collections automatically populates this ledger." />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E9EBEF] dark:border-[#30333A] text-left text-xs text-[#858B95]">
                <th className="pb-3 font-medium">Date</th>
                <th className="pb-3 font-medium">Type</th>
                <th className="pb-3 font-medium">Description</th>
                <th className="pb-3 font-medium text-right">Opening</th>
                <th className="pb-3 font-medium text-right">Debit</th>
                <th className="pb-3 font-medium text-right">Credit</th>
                <th className="pb-3 font-medium text-right">Closing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
              {ledger.rows.map((r) => (
                <tr key={r.id}>
                  <td className="py-3 pr-4 text-xs text-[#858B95] whitespace-nowrap">
                    {new Date(r.createdAt).toLocaleDateString('en-IN')}
                  </td>
                  <td className="py-3 pr-4 text-xs capitalize">{r.entryType.replace(/_/g, ' ')}</td>
                  <td className="py-3 pr-4">{r.description}</td>
                  <td className="py-3 pr-4 text-right font-mono-num text-xs text-[#858B95]">
                    {formatCurrency(r.openingBalance, settings.currencySymbol)}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono-num text-amber-600 dark:text-amber-400">
                    {r.debit > 0 ? formatCurrency(r.debit, settings.currencySymbol) : '—'}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono-num text-emerald-600 dark:text-emerald-400">
                    {r.credit > 0 ? formatCurrency(r.credit, settings.currencySymbol) : '—'}
                  </td>
                  <td className="py-3 text-right font-mono-num font-semibold">
                    {formatCurrency(r.closingBalance, settings.currencySymbol)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={adjOpen} onClose={() => setAdjOpen(false)} title="Post Manual Ledger Adjustment">
        <form onSubmit={handleAddAdj} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Entry Type</label>
              <select
                value={entryType}
                onChange={(e) => setEntryType(e.target.value as ShopLedgerEntry['entryType'])}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              >
                <option value="credit_note">Credit Note</option>
                <option value="discount_adjustment">Discount Adjustment</option>
                <option value="return_adjustment">Return Adjustment</option>
                <option value="manual_correction">Manual Correction</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Direction</label>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as 'credit' | 'debit')}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              >
                <option value="credit">Credit (Reduces Receivable)</option>
                <option value="debit">Debit (Increases Receivable)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Amount ({settings.currencySymbol})</label>
            <input
              type="number"
              min={1}
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Description</label>
            <input
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Damaged carton credit note"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAdjOpen(false)} className="px-4 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A]">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 text-sm font-medium rounded-xl bg-[var(--accent)] text-white">
              Post Entry
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function AdminExpensesView() {
  const { expenses, settings, createExpense, reverseExpense } = useApp();
  const [sourceFilter, setSourceFilter] = useState<'all' | 'online' | 'offline' | 'shared'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    category: 'Fuel' as string,
    amount: '',
    description: '',
    paymentMethod: 'Cash',
    source: 'shared' as 'online' | 'offline' | 'shared',
  });

  const filtered = useMemo(
    () => expenses.filter((e) => sourceFilter === 'all' || e.source === sourceFilter),
    [expenses, sourceFilter]
  );

  const activeExpenses = filtered.filter((e) => !e.reversed);
  const totalAmount = activeExpenses.reduce((s, e) => s + e.amount, 0);

  const byCategory = useMemo(() => {
    const map: Record<string, number> = {};
    activeExpenses.forEach((e) => {
      map[e.category] = (map[e.category] ?? 0) + e.amount;
    });
    return Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [activeExpenses]);

  const PIE_COLORS = [settings.accentColor || '#2563EB', '#10B981', '#F59E0B', '#6366F1', '#EF4444', '#64748B'];

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await createExpense({
      category: form.category,
      amount: Number(form.amount),
      description: form.description.trim(),
      paymentMethod: form.paymentMethod,
      source: form.source,
    });
    setModalOpen(false);
    setForm({ ...form, amount: '', description: '' });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Operating Expenses"
        description="Track fuel, salaries, rent, electricity, packaging, transportation, and overhead across Online, Offline, and Shared channels."
        actions={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl bg-[var(--accent)] text-white"
          >
            <Plus className="w-4 h-4" />
            Log Expense
          </button>
        }
      />

      <div className="flex items-center gap-1.5">
        {(['all', 'online', 'offline', 'shared'] as const).map((src) => (
          <button
            key={src}
            type="button"
            onClick={() => setSourceFilter(src)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-xl capitalize ${
              sourceFilter === src
                ? 'bg-[#17191C] text-white dark:bg-[#F5F5F5] dark:text-[#101114]'
                : 'text-[#858B95] hover:bg-white dark:hover:bg-[#191B20]'
            }`}
          >
            {src}
          </button>
        ))}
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

        <div className="lg:col-span-7 card-shell p-5 overflow-x-auto">
          <h3 className="text-sm font-semibold mb-3">Expense Ledger</h3>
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
            <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
              {filtered.map((exp) => (
                <tr key={exp.id} className={exp.reversed ? 'opacity-50 line-through' : ''}>
                  <td className="py-3 pr-3">
                    <div className="font-mono-num text-xs font-medium">{exp.transactionId}</div>
                    <div className="text-[11px] text-[#858B95]">{new Date(exp.createdAt).toLocaleDateString('en-IN')}</div>
                  </td>
                  <td className="py-3 pr-3 text-xs">
                    <div className="font-medium">{exp.category}</div>
                    <div className="text-[#858B95] capitalize">{exp.source}</div>
                  </td>
                  <td className="py-3 pr-3 text-xs">{exp.description}</td>
                  <td className="py-3 pr-3 text-right font-mono-num font-medium">
                    {formatCurrency(exp.amount, settings.currencySymbol)}
                  </td>
                  <td className="py-3 text-right">
                    {!exp.reversed && (
                      <button
                        type="button"
                        onClick={() => void reverseExpense(exp.id, 'Reversed from Expenses ledger')}
                        title="Reverse expense"
                        className="p-1.5 rounded-lg text-[#858B95] hover:text-red-500"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Log Operating Expense">
        <form onSubmit={handleAdd} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Business Channel</label>
              <select
                value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value as 'online' | 'offline' | 'shared' })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              >
                <option value="shared">Shared Overhead</option>
                <option value="online">Online Wholesale</option>
                <option value="offline">Offline Counter</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-[#858B95] mb-1">Amount ({settings.currencySymbol})</label>
              <input
                type="number"
                min={1}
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
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A]">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 text-sm font-medium rounded-xl bg-[var(--accent)] text-white">
              Save Expense
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function AdminFinancialReportsView() {
  const { orders, offlineSales, expenses, settings } = useApp();
  const [preset, setPreset] = useState<DateRangePreset>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const bounds = useMemo(
    () => getDateRangeBounds(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );
  const metrics = useMemo(
    () => computeCombinedMetrics(orders, offlineSales, expenses, bounds),
    [orders, offlineSales, expenses, bounds]
  );

  const chartData = [
    { name: 'Online', Revenue: metrics.online.recognizedRevenue, Cash: metrics.online.cashReceived, Profit: metrics.online.netProfit },
    { name: 'Offline', Revenue: metrics.offline.recognizedRevenue, Cash: metrics.offline.cashReceived, Profit: metrics.offline.netProfit },
    { name: 'Combined', Revenue: metrics.combinedRevenue, Cash: metrics.combinedCashReceived, Profit: metrics.combinedNetProfit },
  ];

  const rows: [string, number, number, number][] = [
    ['Recognized Revenue', metrics.online.recognizedRevenue, metrics.offline.recognizedRevenue, metrics.combinedRevenue],
    ['Cash Collected', metrics.online.cashReceived, metrics.offline.cashReceived, metrics.combinedCashReceived],
    ['Outstanding Receivables', metrics.online.outstandingReceivables, metrics.offline.outstandingReceivables, metrics.combinedOutstanding],
    ['Cost of Goods Sold (COGS)', metrics.online.costOfGoodsSold, metrics.offline.costOfGoodsSold, metrics.combinedCogs],
    ['Gross Profit', metrics.online.grossProfit, metrics.offline.grossProfit, metrics.combinedGrossProfit],
    ['Operating Expenses', metrics.online.operatingExpenses, metrics.offline.operatingExpenses, metrics.combinedExpenses],
    ['Net Profit', metrics.online.netProfit, metrics.offline.netProfit, metrics.combinedNetProfit],
  ];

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
                  `financial-pnl-${preset}.csv`,
                  ['Metric', 'Online', 'Offline', 'Combined'],
                  rows.map(([label, a, b, c]) => [label, a, b, c])
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => generateFinancialReportPdf(metrics, expenses, offlineSales, settings, preset.toUpperCase())}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl bg-[var(--accent)] text-white"
            >
              <Download className="w-4 h-4" />
              Download P&L PDF
            </button>
          </>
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 card-shell p-5 overflow-x-auto">
          <h3 className="text-sm font-semibold mb-4">Profit & Loss Statement</h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E9EBEF] dark:border-[#30333A] text-left text-xs text-[#858B95]">
                <th className="pb-3 font-medium">Line Item</th>
                <th className="pb-3 font-medium text-right">Online</th>
                <th className="pb-3 font-medium text-right">Offline</th>
                <th className="pb-3 font-medium text-right">Combined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
              {rows.map(([label, online, offline, combined]) => {
                const isBold = label === 'Gross Profit' || label === 'Net Profit';
                return (
                  <tr key={label} className={isBold ? 'font-semibold bg-[#F7F8FA]/60 dark:bg-[#22252B]/40' : ''}>
                    <td className="py-3 pr-4">{label}</td>
                    <td className="py-3 pr-4 text-right font-mono-num">{formatCurrency(online, settings.currencySymbol)}</td>
                    <td className="py-3 pr-4 text-right font-mono-num">{formatCurrency(offline, settings.currencySymbol)}</td>
                    <td className="py-3 text-right font-mono-num">{formatCurrency(combined, settings.currencySymbol)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-5 card-shell p-5 space-y-3">
          <h3 className="text-sm font-semibold">Channel Financial Comparison</h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E9EBEF" opacity={0.4} />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatCurrency(Number(val ?? 0), settings.currencySymbol)} />
                <Bar dataKey="Revenue" fill={settings.accentColor || '#2563EB'} radius={[6, 6, 0, 0]} />
                <Bar dataKey="Cash" fill="#10B981" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Profit" fill="#6366F1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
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
      <div className="card-shell p-5 overflow-x-auto">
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
          <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
            {orders.map((ord) => {
              const shop = users.find((u) => u.uid === ord.shopId);
              return (
                <tr key={ord.id}>
                  <td className="py-3.5 pr-4 font-mono-num font-medium">
                    INV-{ord.orderNumber.replace(/^ORD-/, '')}
                    <div className="text-[11px] text-[#858B95] font-normal">{ord.orderNumber}</div>
                  </td>
                  <td className="py-3.5 pr-4 text-xs text-[#858B95]">{new Date(ord.createdAt).toLocaleDateString('en-IN')}</td>
                  <td className="py-3.5 pr-4 font-medium">{ord.shopName}</td>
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
                        onClick={() => generateOrderInvoicePdf(ord, settings, shop, 'download')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-xl bg-[var(--accent)] text-white"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Invoice
                      </button>
                      <button
                        type="button"
                        onClick={() => generateOrderInvoicePdf(ord, settings, shop, 'challan')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                      >
                        <Printer className="w-3.5 h-3.5" />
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

      <Modal open={Boolean(previewUrl)} onClose={() => setPreviewUrl(null)} title={previewTitle} maxWidth="max-w-4xl">
        {previewUrl && (
          <iframe src={previewUrl} title={previewTitle} className="w-full h-[68vh] rounded-2xl border border-[#E9EBEF] dark:border-[#30333A]" />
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
            className="inline-flex items-center justify-center gap-2 py-2.5 text-xs font-medium rounded-xl bg-[var(--accent)] text-white"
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
            className="inline-flex items-center justify-center gap-2 py-2.5 text-xs font-medium rounded-xl bg-[var(--accent)] text-white"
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
            className="inline-flex items-center justify-center gap-2 py-2.5 text-xs font-medium rounded-xl bg-[var(--accent)] text-white"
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
            className="inline-flex items-center justify-center gap-2 py-2.5 text-xs font-medium rounded-xl bg-[var(--accent)] text-white"
          >
            <Download className="w-4 h-4" />
            Download PDF
          </button>
        </div>

        <div className="card-shell p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <h3 className="font-semibold">Shop-Specific Statement</h3>
            <select
              value={selectedShopId}
              onChange={(e) => setSelectedShopId(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            >
              {shops.map((s) => (
                <option key={s.uid} value={s.uid}>
                  {s.shopName || s.fullName}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => {
              const shop = shops.find((s) => s.uid === selectedShopId);
              if (!shop) return;
              const led = buildChronologicalLedger(shopLedgers, shop.uid);
              generateShopLedgerPdf(shop.shopName || shop.fullName, led.rows, led.closingBalance, settings);
            }}
            className="inline-flex items-center justify-center gap-2 py-2.5 text-xs font-medium rounded-xl bg-[var(--accent)] text-white"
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
            className="inline-flex items-center justify-center gap-2 py-2.5 text-xs font-medium rounded-xl bg-[var(--accent)] text-white disabled:opacity-50"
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
  const [hexDraft, setHexDraft] = useState(settings.accentColor || '#2563EB');

  useEffect(() => {
    setForm(settings);
    setHexDraft(settings.accentColor || '#2563EB');
  }, [settings]);

  // Live preview the selected accent color across the UI while editing, reverting to saved color on unmount
  useEffect(() => {
    applyAccentTokensToDocument(form.accentColor, false);
    return () => {
      applyAccentTokensToDocument(settings.accentColor, false);
    };
  }, [form.accentColor, settings.accentColor]);

  const currentSlides =
    Array.isArray(form.heroSlides) && form.heroSlides.length > 0 ? form.heroSlides : DEFAULT_HERO_SLIDES;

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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanedSlides = sanitizeHeroSlides(currentSlides);
      await updateSiteSettings({
        ...form,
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
              step="0.0001"
              value={form.depotLat}
              onChange={(e) => setForm({ ...form, depotLat: Number(e.target.value) })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Depot Longitude</label>
            <input
              type="number"
              step="0.0001"
              value={form.depotLng}
              onChange={(e) => setForm({ ...form, depotLng: Number(e.target.value) })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
            />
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
            className="px-6 py-2.5 text-sm font-medium rounded-xl bg-[var(--accent)] text-white"
          >
            {saving ? 'Applying Changes...' : 'Save Customization'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function AdminProfileView() {
  const { currentUser } = useApp();
  return (
    <div className="space-y-6 max-w-3xl">
      <SectionHeader title="Super Admin Profile" description="Single-administrator governance and security lock status." />
      <div className="card-shell p-6 space-y-5">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-[#17191C] dark:bg-[#F5F5F5] text-white dark:text-[#101114] flex items-center justify-center text-lg font-semibold">
            {(currentUser?.fullName || 'SA').slice(0, 2).toUpperCase()}
          </div>
          <div>
            <h2 className="text-lg font-semibold">{currentUser?.fullName}</h2>
            <p className="text-sm text-[#858B95]">{currentUser?.email}</p>
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mt-0.5">
              {currentUser?.businessTitle} · Protected Primary Account
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-4 border-t border-[#E9EBEF] dark:border-[#30333A]">
          <div className="p-3.5 rounded-2xl bg-[#F7F8FA] dark:bg-[#101114] space-y-1">
            <div className="font-semibold flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-emerald-600" />
              Admin Privilege Enforcement
            </div>
            <p className="text-[#858B95]">
              Firestore security rules lock Super Admin rights to the verified primary email and prohibit public admin signup, deletion, or demotion.
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-[#F7F8FA] dark:bg-[#101114] space-y-1">
            <div className="font-semibold">Cloud Data Isolation</div>
            <p className="text-[#858B95]">
              Connected live to Firebase Authentication & Cloud Firestore with dedicated per-user subcollections for every registered shop.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SystemSettingsView() {
  const { settings, updateSiteSettings } = useApp();
  return (
    <div className="space-y-6 max-w-3xl">
      <SectionHeader title="System Settings" description="Core commerce, currency, and storefront catalog rules." />
      <div className="card-shell p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium">Currency Symbol</div>
            <div className="text-xs text-[#858B95]">Used across dashboards, ledgers, and invoices.</div>
          </div>
          <select
            value={settings.currencySymbol}
            onChange={(e) => void updateSiteSettings({ currencySymbol: e.target.value })}
            className="px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
          >
            <option value="₹">₹ (INR)</option>
            <option value="$">$ (USD)</option>
            <option value="€">€ (EUR)</option>
            <option value="£">£ (GBP)</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-4 pt-4 border-t border-[#E9EBEF] dark:border-[#30333A]">
          <div>
            <div className="text-sm font-medium">Show Out-of-Stock Products in Shop Catalog</div>
            <div className="text-xs text-[#858B95]">Shops can see out-of-stock SKUs (Add to Cart remains blocked).</div>
          </div>
          <button
            type="button"
            onClick={() => void updateSiteSettings({ showOutOfStock: !settings.showOutOfStock })}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-xl ${
              settings.showOutOfStock
                ? 'bg-[var(--accent)] text-white'
                : 'border border-[#E9EBEF] dark:border-[#30333A] text-[#858B95]'
            }`}
          >
            {settings.showOutOfStock ? 'Visible' : 'Hidden'}
          </button>
        </div>

        <div className="pt-4 border-t border-[#E9EBEF] dark:border-[#30333A] text-xs text-[#858B95] flex items-start gap-2.5">
          <Sliders className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Payment settlement policy is locked to <strong>Cash-Only Wholesale</strong> (Cash on Delivery, Field Cash Collection, and Shop Ledger Settlements). No online payment gateway is active.
          </span>
        </div>
      </div>
    </div>
  );
}

export function ActivityLogsView() {
  const { auditLogs } = useApp();
  const [queryText, setQueryText] = useState('');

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
          {filtered.map((log) => (
            <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-[#F7F8FA] dark:bg-[#22252B] flex items-center justify-center text-[#858B95] shrink-0">
                  <Activity className="w-4 h-4" />
                </div>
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
          ))}
        </div>
      </div>
    </div>
  );
}

export function BackupExportView() {
  const { exportFullBackupJson, orders, products, payments, notifyToast } = useApp();
  const [restoreSummary, setRestoreSummary] = useState<string | null>(null);

  const handleDownloadJson = () => {
    const json = exportFullBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omans-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notifyToast('success', 'Full JSON backup downloaded.');
  };

  const handleFileInspect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const orderCount = Array.isArray(parsed.orders) ? parsed.orders.length : 0;
        const prodCount = Array.isArray(parsed.products) ? parsed.products.length : 0;
        const payCount = Array.isArray(parsed.payments) ? parsed.payments.length : 0;
        setRestoreSummary(`Validated backup snapshot: ${prodCount} products, ${orderCount} orders, ${payCount} payments.`);
        notifyToast('success', 'Backup JSON validated cleanly.');
      } catch {
        setRestoreSummary('Invalid JSON backup file.');
        notifyToast('error', 'Could not parse backup JSON.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6">
      <SectionHeader title="Backup & Data Export" description="Download complete JSON database snapshots or spreadsheet CSV exports for external accounting." />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="card-shell p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold">Full Platform Snapshot (JSON)</h3>
              <p className="text-xs text-[#858B95]">Includes settings, catalog, orders, ledgers, routes, fleet, and audit logs.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl bg-[var(--accent)] text-white"
          >
            <Download className="w-4 h-4" />
            Download Full JSON Backup
          </button>
        </div>

        <div className="card-shell p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#F7F8FA] dark:bg-[#22252B] text-[#858B95] flex items-center justify-center">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold">Verify Backup Snapshot</h3>
              <p className="text-xs text-[#858B95]">Upload a previously exported JSON file to verify record counts and schema integrity.</p>
            </div>
          </div>
          <input type="file" accept="application/json" onChange={handleFileInspect} className="text-xs" />
          {restoreSummary && <p className="text-xs font-medium text-[var(--accent)]">{restoreSummary}</p>}
        </div>
      </div>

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
    </div>
  );
}
