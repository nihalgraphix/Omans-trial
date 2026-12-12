import React, { useMemo, useState } from 'react';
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
import { Download, Eye, MapPin, Save } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { buildChronologicalLedger, formatCurrency } from '../../utils/accounting';
import { generateOrderInvoicePdf, generateShopLedgerPdf } from '../../utils/pdf';
import { DeliveryLocationPicker } from '../../components/maps/GoogleMapsWidgets';
import { EmptyState, Modal, SectionHeader, StatCard, StatusText } from '../../components/ui/Primitives';

export function ShopAnalyticsView() {
  const { orders, products, settings } = useApp();

  const activeOrders = useMemo(
    () => orders.filter((o) => !['Rejected', 'Cancelled', 'Returned'].includes(o.status)),
    [orders]
  );

  const byCategory = useMemo(() => {
    const prodMap: Record<string, string> = {};
    products.forEach((p) => {
      prodMap[p.id] = p.categoryName;
    });
    const map: Record<string, number> = {};
    activeOrders.forEach((o) => {
      o.items.forEach((it) => {
        const cat = prodMap[it.productId] || 'Wholesale';
        map[cat] = (map[cat] ?? 0) + it.lineTotal;
      });
    });
    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [activeOrders, products]);

  const orderBars = useMemo(
    () =>
      activeOrders.slice(0, 8).map((o) => ({
        order: o.orderNumber,
        Total: o.grandTotal,
        Paid: o.cashReceived,
      })),
    [activeOrders]
  );

  const totalSpend = activeOrders.reduce((s, o) => s + o.grandTotal, 0);
  const avgOrder = activeOrders.length > 0 ? totalSpend / activeOrders.length : 0;
  const COLORS = [settings.accentColor || '#2563EB', '#10B981', '#F59E0B', '#6366F1', '#64748B'];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Shop Purchase Analytics"
        description="Analyze your wholesale spend trends, category breakdown, and settlement ratio."
      />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Total Wholesale Spend" value={formatCurrency(totalSpend, settings.currencySymbol)} />
        <StatCard label="Average Order Value" value={formatCurrency(avgOrder, settings.currencySymbol)} tone="accent" />
        <StatCard label="Active Orders Analyzed" value={String(activeOrders.length)} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 card-shell p-5 space-y-3">
          <h3 className="text-sm font-semibold">Order Total vs Cash Settled</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={orderBars}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E9EBEF" opacity={0.4} />
                <XAxis dataKey="order" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatCurrency(Number(val ?? 0), settings.currencySymbol)} />
                <Bar dataKey="Total" fill={settings.accentColor || '#2563EB'} radius={[6, 6, 0, 0]} />
                <Bar dataKey="Paid" fill="#10B981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 card-shell p-5 space-y-3">
          <h3 className="text-sm font-semibold">Spend by Department</h3>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={byCategory} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={2}>
                  {byCategory.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(val) => formatCurrency(Number(val ?? 0), settings.currencySymbol)} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-1 text-xs">
            {byCategory.map((c, idx) => (
              <div key={c.name} className="flex justify-between">
                <span className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COLORS[idx % COLORS.length] }} />
                  {c.name}
                </span>
                <span className="font-mono-num font-medium">{formatCurrency(c.value, settings.currencySymbol)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ShopLedgerView() {
  const { currentUser, shopLedgers, settings } = useApp();
  const ledger = useMemo(
    () => (currentUser ? buildChronologicalLedger(shopLedgers, currentUser.uid) : { rows: [], totalDebit: 0, totalCredit: 0, closingBalance: 0 }),
    [shopLedgers, currentUser]
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="My Account Ledger"
        description="Real-time statement of all approved wholesale orders, cash payments, and credits."
        actions={
          <button
            type="button"
            onClick={() =>
              currentUser &&
              generateShopLedgerPdf(
                currentUser.shopName || currentUser.fullName,
                ledger.rows,
                ledger.closingBalance,
                settings
              )
            }
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl bg-[var(--accent)] text-white"
          >
            <Download className="w-4 h-4" />
            Download Statement PDF
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Total Billed (Debits)" value={formatCurrency(ledger.totalDebit, settings.currencySymbol)} />
        <StatCard label="Total Paid (Credits)" value={formatCurrency(ledger.totalCredit, settings.currencySymbol)} tone="positive" />
        <StatCard
          label="Closing Balance Due"
          value={formatCurrency(ledger.closingBalance, settings.currencySymbol)}
          tone={ledger.closingBalance > 0 ? 'warning' : 'positive'}
        />
      </div>

      <div className="card-shell p-5 overflow-x-auto">
        {ledger.rows.length === 0 ? (
          <EmptyState title="No ledger transactions yet" description="Approved orders and cash receipts will appear chronologically here." />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E9EBEF] dark:border-[#30333A] text-left text-xs text-[#858B95]">
                <th className="pb-3 font-medium">Date</th>
                <th className="pb-3 font-medium">Entry</th>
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
                  <td className="py-3 pr-4">
                    <div className="font-medium text-xs">{r.description}</div>
                    <div className="text-[11px] text-[#858B95] capitalize">{r.entryType.replace(/_/g, ' ')}</div>
                  </td>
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
    </div>
  );
}

export function ShopInvoicesView() {
  const { orders, currentUser, settings } = useApp();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');

  return (
    <div className="space-y-6">
      <SectionHeader title="My Wholesale Invoices" description="Preview or download PDF tax invoices for your orders." />
      <div className="card-shell p-5 overflow-x-auto">
        {orders.length === 0 ? (
          <EmptyState title="No invoices available" description="Invoices are generated automatically when you place an order." />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E9EBEF] dark:border-[#30333A] text-left text-xs text-[#858B95]">
                <th className="pb-3 font-medium">Invoice #</th>
                <th className="pb-3 font-medium">Date</th>
                <th className="pb-3 font-medium">Status</th>
                <th className="pb-3 font-medium text-right">Amount</th>
                <th className="pb-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
              {orders.map((ord) => (
                <tr key={ord.id}>
                  <td className="py-3.5 pr-4 font-mono-num font-medium">INV-{ord.orderNumber.replace(/^ORD-/, '')}</td>
                  <td className="py-3.5 pr-4 text-xs text-[#858B95]">{new Date(ord.createdAt).toLocaleDateString('en-IN')}</td>
                  <td className="py-3.5 pr-4">
                    <StatusText status={ord.paymentStatus} />
                  </td>
                  <td className="py-3.5 pr-4 text-right font-mono-num font-semibold">
                    {formatCurrency(ord.grandTotal, settings.currencySymbol)}
                  </td>
                  <td className="py-3.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const url = generateOrderInvoicePdf(ord, settings, currentUser, 'preview');
                          if (typeof url === 'string') {
                            setPreviewTitle(`Invoice ${ord.orderNumber}`);
                            setPreviewUrl(url);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => generateOrderInvoicePdf(ord, settings, currentUser, 'download')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-xl bg-[var(--accent)] text-white"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={Boolean(previewUrl)} onClose={() => setPreviewUrl(null)} title={previewTitle} maxWidth="max-w-4xl">
        {previewUrl && (
          <iframe src={previewUrl} title={previewTitle} className="w-full h-[68vh] rounded-2xl border border-[#E9EBEF] dark:border-[#30333A]" />
        )}
      </Modal>
    </div>
  );
}

export function ShopProfileView() {
  const { currentUser, completeShopProfile } = useApp();
  const [form, setForm] = useState({
    shopName: currentUser?.shopName || '',
    ownerName: currentUser?.ownerName || currentUser?.fullName || '',
    phone: currentUser?.phone || '',
    contactPerson: currentUser?.contactPerson || '',
    gstNumber: currentUser?.gstNumber || '',
    shopAddress: currentUser?.shopAddress || '',
    deliveryAddress: currentUser?.deliveryAddress || '',
    deliveryLat: currentUser?.deliveryLat ?? 12.9716,
    deliveryLng: currentUser?.deliveryLng ?? 77.5946,
    notifyOrders: currentUser?.notifyOrders ?? true,
    notifyPayments: currentUser?.notifyPayments ?? true,
    notifyChat: currentUser?.notifyChat ?? true,
  });
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await completeShopProfile(form);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <SectionHeader
        title="Shop Profile & Delivery Pin"
        description="Maintain accurate business contact info and your exact Google Maps unloading coordinates."
      />
      <form onSubmit={handleSave} className="card-shell p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Shop Name</label>
            <input
              required
              value={form.shopName}
              onChange={(e) => setForm({ ...form, shopName: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Owner Name</label>
            <input
              required
              value={form.ownerName}
              onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">Phone Number</label>
            <input
              required
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#858B95] mb-1">GST / Business Registration</label>
            <input
              value={form.gstNumber}
              onChange={(e) => setForm({ ...form, gstNumber: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-semibold text-[#858B95] flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" />
            Verified Delivery Location (Google Maps)
          </label>
          <DeliveryLocationPicker
            lat={form.deliveryLat}
            lng={form.deliveryLng}
            address={form.deliveryAddress}
            onChange={(loc) =>
              setForm((prev) => ({
                ...prev,
                deliveryLat: loc.lat,
                deliveryLng: loc.lng,
                deliveryAddress: loc.address,
              }))
            }
          />
        </div>

        <div className="flex flex-wrap gap-5 pt-2 text-xs">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.notifyOrders}
              onChange={(e) => setForm({ ...form, notifyOrders: e.target.checked })}
            />
            Order Status Alerts
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.notifyPayments}
              onChange={(e) => setForm({ ...form, notifyPayments: e.target.checked })}
            />
            Cash Receipt Alerts
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.notifyChat}
              onChange={(e) => setForm({ ...form, notifyChat: e.target.checked })}
            />
            Admin Messages
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium rounded-xl bg-[var(--accent)] text-white"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving Profile...' : 'Save Shop Profile'}
          </button>
        </div>
      </form>
    </div>
  );
}
