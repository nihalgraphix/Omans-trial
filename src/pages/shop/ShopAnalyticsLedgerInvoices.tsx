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
import { CheckCircle2, Clock, Download, Eye, FileText, Plus, Printer, Wallet } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { formatCurrency } from '../../utils/accounting';
import { generateOrderInvoicePdf } from '../../utils/pdf';
import { computeShopPendingDuesSummary } from '../../utils/shopDues';
import { UserProfileHub, type ProfileTab } from '../../components/profile/UserProfileHub';
import { EmptyState, Modal, SectionHeader, StatCard, StatusText } from '../../components/ui/Primitives';
import {
  BentoDashedButton,
  BentoHeroCard,
  BentoTile,
  LiquidReveal,
  LiquidSegmentedControl,
} from '../../components/ui/LiquidBento';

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
  const COLORS = [settings.accentColor || '#2563EB', '#10B981', '#F59E0B', '#0F766E', '#64748B'];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Shop Purchase Analytics"
        description="Analyze your wholesale spend trends, category breakdown, and settlement ratio."
      />
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        <StatCard label="Total Wholesale Spend" value={formatCurrency(totalSpend, settings.currencySymbol)} />
        <StatCard label="Average Order Value" value={formatCurrency(avgOrder, settings.currencySymbol)} tone="accent" />
        <div className="col-span-2 lg:col-span-1">
          <StatCard label="Active Orders Analyzed" value={String(activeOrders.length)} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 card-shell p-4 sm:p-5 space-y-3">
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

        <div className="lg:col-span-5 card-shell p-4 sm:p-5 space-y-3">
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

export function ShopDuesView({ onNavigate }: { onNavigate?: (tab: string) => void }) {
  const { orders, currentUser, settings } = useApp();
  const [filter, setFilter] = useState<'all' | 'unpaid' | 'partial'>('all');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');

  const summary = useMemo(
    () => computeShopPendingDuesSummary(orders, currentUser?.creditLimit ?? 0),
    [orders, currentUser?.creditLimit]
  );

  const filteredDues = useMemo(() => {
    if (filter === 'unpaid') return summary.dueOrders.filter((d) => d.dueStatus === 'Unpaid');
    if (filter === 'partial') return summary.dueOrders.filter((d) => d.dueStatus === 'Partial');
    return summary.dueOrders;
  }, [summary.dueOrders, filter]);

  const sym = settings.currencySymbol;
  const creditLimit = currentUser?.creditLimit ?? 0;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Pending Dues"
        description="Track orders with unpaid or partial balances and download wholesale invoices."
      />

      {/* Mobile Bills-inspired Monochrome Bento */}
      <div className="md:hidden space-y-4">
        <BentoHeroCard
          eyebrow="Total pending due"
          amount={summary.totalDue}
          currencySymbol={sym}
          metaText={
            summary.dueOrders.length > 0
              ? `${summary.unpaidCount} unpaid · ${summary.partialCount} partial`
              : 'All wholesale invoices settled'
          }
          primaryAction={
            onNavigate
              ? {
                  label: 'Browse products',
                  icon: <Plus className="w-3.5 h-3.5" />,
                  onClick: () => onNavigate('shop-products'),
                }
              : undefined
          }
        />

        <LiquidReveal delay={0.07}>
          <div className="space-y-2.5">
            <h2 className="text-[15px] font-bold tracking-tight text-[#0B0B0D] dark:text-white px-0.5">
              Account dues
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              <BentoTile
                icon={<Clock className="w-4 h-4" />}
                title="Unpaid orders"
                value={String(summary.unpaidCount)}
                subtext="Zero cash confirmed"
                tag={summary.unpaidCount > 0 ? 'Due' : 'Clear'}
                tagTone={summary.unpaidCount > 0 ? 'warning' : 'positive'}
              />
              <BentoTile
                icon={<FileText className="w-4 h-4" />}
                title="Partial orders"
                value={String(summary.partialCount)}
                subtext="Remaining balance"
                tag={summary.partialCount > 0 ? 'Open' : undefined}
                tagTone="accent"
              />
              <BentoTile
                icon={<CheckCircle2 className="w-4 h-4" />}
                title="Total paid"
                value={formatCurrency(summary.totalPaid, sym)}
                subtext="Confirmed to date"
                tag="Verified"
                tagTone="positive"
              />
              <BentoTile
                icon={<Wallet className="w-4 h-4" />}
                title="Credit limit"
                value={creditLimit > 0 ? formatCurrency(creditLimit, sym) : 'None'}
                subtext={
                  creditLimit > 0
                    ? `${summary.creditUtilizationPct ?? 0}% used`
                    : 'Cash on delivery'
                }
              />
            </div>
          </div>
        </LiquidReveal>

        {onNavigate && (
          <BentoDashedButton
            icon={<Plus className="w-4 h-4" />}
            label="Browse products"
            onClick={() => onNavigate('shop-products')}
          />
        )}
      </div>

      {/* Desktop KPI Grid */}
      <div className="hidden md:grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          label="Total Pending Due"
          value={formatCurrency(summary.totalDue, sym)}
          subtext={summary.dueOrders.length > 0 ? `${summary.dueOrders.length} pending orders` : 'All settled'}
          tone={summary.totalDue > 0 ? 'warning' : 'positive'}
          icon={<Wallet className="w-4 h-4" />}
        />
        <StatCard
          label="Unpaid Orders"
          value={String(summary.unpaidCount)}
          subtext="Zero cash confirmed yet"
          tone={summary.unpaidCount > 0 ? 'warning' : 'positive'}
          icon={<Clock className="w-4 h-4" />}
        />
        <StatCard
          label="Partial Orders"
          value={String(summary.partialCount)}
          subtext="Remaining balance due"
          tone="accent"
          icon={<FileText className="w-4 h-4" />}
        />
        <StatCard
          label="Total Paid"
          value={formatCurrency(summary.totalPaid, sym)}
          subtext="Cash confirmed to date"
          tone="positive"
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
      </div>

      {creditLimit > 0 && (
        <div className="hidden md:block card-shell p-4 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[#5B606A] dark:text-[#A1A5AE]">
              Wholesale Credit Utilization
            </span>
            <span className="font-mono-num font-semibold">
              {formatCurrency(summary.totalDue, sym)} / {formatCurrency(creditLimit, sym)} (
              {summary.creditUtilizationPct ?? 0}%)
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#E9EBEF] dark:bg-[#2A2E37] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                (summary.creditUtilizationPct ?? 0) >= 90
                  ? 'bg-red-500'
                  : (summary.creditUtilizationPct ?? 0) >= 70
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.min(100, summary.creditUtilizationPct ?? 0)}%` }}
            />
          </div>
        </div>
      )}

      {summary.dueOrders.length > 0 && (
        <LiquidSegmentedControl
          value={filter}
          onChange={setFilter}
          variant="dark-thumb"
          options={[
            { id: 'all', label: `All (${summary.dueOrders.length})` },
            { id: 'unpaid', label: `Unpaid (${summary.unpaidCount})` },
            { id: 'partial', label: `Partial (${summary.partialCount})` },
          ]}
        />
      )}

      {filteredDues.length === 0 ? (
        <EmptyState
          title="All caught up — no pending dues"
          description={
            summary.dueOrders.length === 0
              ? 'You have no unpaid or partial wholesale orders pending right now.'
              : 'No pending dues match this filter.'
          }
          action={
            onNavigate ? (
              <button
                type="button"
                onClick={() => onNavigate('shop-products')}
                className="px-5 py-2.5 rounded-full text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-90 transition-opacity"
              >
                Browse Products
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredDues.map((entry) => {
            const ord = entry.order;
            const totalUnits = ord.items.reduce((s, it) => s + it.quantity, 0);
            const isPartial = entry.dueStatus === 'Partial';
            return (
              <article key={ord.id} className="card-shell p-4 sm:p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-num text-sm font-bold text-[#0B0B0D] dark:text-white">
                        {ord.orderNumber}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          isPartial
                            ? 'bg-[#FEF3D1] text-[#92400E] dark:bg-amber-500/15 dark:text-amber-300'
                            : 'bg-[#FEE2E2] text-[#B91C1C] dark:bg-red-500/15 dark:text-red-300'
                        }`}
                      >
                        {isPartial ? 'Partial Payment' : 'Unpaid'}
                      </span>
                    </div>
                    <div className="text-xs text-[#858B95] mt-1">
                      {new Date(ord.createdAt).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}{' '}
                      · <StatusText status={ord.status} />
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] text-[#858B95]">Balance Due</div>
                    <div className="text-lg font-bold font-mono-num text-amber-600 dark:text-amber-400">
                      {formatCurrency(entry.remaining, sym)}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono-num text-[#858B95]">
                    <span>Paid {formatCurrency(entry.paid, sym)}</span>
                    <span>Total {formatCurrency(entry.total, sym)}</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#E9EBEF] dark:bg-[#2A2E37] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${isPartial ? 'bg-amber-500' : 'bg-red-500'}`}
                      style={{ width: `${Math.max(entry.percentPaid, isPartial ? 8 : 0)}%` }}
                    />
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#F7F8FA] dark:bg-[#101114] text-xs space-y-1">
                  <div className="font-semibold text-[#5B606A] dark:text-[#C4C8D0]">
                    {ord.items.length} item{ord.items.length === 1 ? '' : 's'} ({totalUnits} units)
                  </div>
                  <div className="text-[#858B95] line-clamp-2">
                    {ord.items.map((it) => `${it.productName} × ${it.quantity} ${it.unitType}`).join(', ')}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const url = generateOrderInvoicePdf(ord, settings, currentUser, 'preview');
                      if (typeof url === 'string') {
                        setPreviewTitle(`Invoice ${ord.orderNumber}`);
                        setPreviewUrl(url);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview Invoice</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => generateOrderInvoicePdf(ord, settings, currentUser, 'print')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Bill</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => generateOrderInvoicePdf(ord, settings, currentUser, 'download')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Bill</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal open={Boolean(previewUrl)} onClose={() => setPreviewUrl(null)} title={previewTitle} maxWidth="max-w-4xl">
        {previewUrl && (
          <iframe src={previewUrl} title={previewTitle} className="w-full h-[68vh] rounded-2xl border border-[#E9EBEF] dark:border-[#30333A]" />
        )}
      </Modal>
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
      <div className="card-shell p-4 sm:p-5">
        {orders.length === 0 ? (
          <EmptyState title="No invoices available" description="Invoices are generated automatically when you place an order." />
        ) : (
          <>
            <div className="md:hidden space-y-2.5">
              {orders.map((ord) => (
                <div key={ord.id} className="bento-inner p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono-num font-bold text-sm text-[#0B0B0D] dark:text-white">
                        INV-{ord.orderNumber.replace(/^ORD-/, '')}
                      </div>
                      <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
                        {new Date(ord.createdAt).toLocaleDateString('en-IN')} · <StatusText status={ord.paymentStatus} />
                      </div>
                    </div>
                    <div className="font-mono-num font-bold text-sm text-[#0B0B0D] dark:text-white">
                      {formatCurrency(ord.grandTotal, settings.currencySymbol)}
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const url = generateOrderInvoicePdf(ord, settings, currentUser, 'preview');
                        if (typeof url === 'string') {
                          setPreviewTitle(`Invoice ${ord.orderNumber}`);
                          setPreviewUrl(url);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[36px] text-xs font-semibold rounded-full bg-[#F4F5F6] dark:bg-[#2A2E37] text-[#0B0B0D] dark:text-white"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => generateOrderInvoicePdf(ord, settings, currentUser, 'print')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[36px] text-xs font-semibold rounded-full bg-[#F4F5F6] dark:bg-[#2A2E37] text-[#0B0B0D] dark:text-white"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print
                    </button>
                    <button
                      type="button"
                      onClick={() => generateOrderInvoicePdf(ord, settings, currentUser, 'download')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[36px] text-xs font-semibold rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-90 transition-opacity"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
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
                            onClick={() => generateOrderInvoicePdf(ord, settings, currentUser, 'print')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Print
                          </button>
                          <button
                            type="button"
                            onClick={() => generateOrderInvoicePdf(ord, settings, currentUser, 'download')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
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
            </div>
          </>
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

export function ShopProfileView({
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
