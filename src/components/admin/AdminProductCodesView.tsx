import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Check,
  Copy,
  Download,
  ExternalLink,
  Package,
  Printer,
  QrCode,
  Search,
  Tag,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import type { Product } from '../../types';
import { exportRowsToCsv, formatCurrency } from '../../utils/accounting';
import {
  buildProductCodesCsvData,
  computeProductCodeStats,
  filterAndSortProductCodes,
  type ProductCodeSortBy,
  type ProductCodeStatusFilter,
} from '../../utils/productCodes';
import { ProductStickerModal } from './ProductStickerModal';
import { handleLandscapeRailWheel } from '../../utils/scrollRail';
import { EmptyState, SectionHeader, StatCard } from '../ui/Primitives';
import { AnimatedSelect } from '../ui/AnimatedSelect';

export function AdminProductCodesView({
  onNavigate,
}: {
  onNavigate?: (tab: string) => void;
}) {
  const { products, categories, settings, notifyToast } = useApp();
  const sym = settings.currencySymbol;

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<ProductCodeStatusFilter>('all');
  const [sortBy, setSortBy] = useState<ProductCodeSortBy>('sku');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [stickerOpen, setStickerOpen] = useState(false);
  const [stickerProduct, setStickerProduct] = useState<Product | null>(null);

  const stats = useMemo(() => computeProductCodeStats(products), [products]);

  const filteredProducts = useMemo(
    () =>
      filterAndSortProductCodes(products, {
        search,
        categoryId: categoryFilter,
        statusFilter,
        sortBy,
      }),
    [products, search, categoryFilter, statusFilter, sortBy]
  );

  const duplicateSkuSet = useMemo(
    () => new Set(stats.duplicateSkus),
    [stats.duplicateSkus]
  );

  const handleCopyText = async (value: string, key: string, label: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      notifyToast('success', `${label} copied: ${value}`);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      notifyToast('info', `${label}: ${value}`);
    }
  };

  const handleExportCsv = () => {
    const csv = buildProductCodesCsvData(filteredProducts);
    exportRowsToCsv('product-codes-sheet.csv', csv.headers, csv.rows);
  };

  const handlePrintSheet = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Product Codes Directory"
        description="Dedicated reference sheet of every SKU product code and barcode added by admin, with one-click copy and export."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setStickerProduct(filteredProducts[0] || products[0] || null);
                setStickerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-90"
            >
              <Tag className="w-3.5 h-3.5" />
              <span>Print Product Sticker</span>
            </button>
            <button
              type="button"
              onClick={handlePrintSheet}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Sheet</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Manage Products</span>
              </button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          label="Total Catalog Products"
          value={String(stats.totalProducts)}
          subtext={`${stats.activeProducts} active for sale`}
          icon={<Package className="w-4 h-4" />}
        />
        <StatCard
          label="Assigned Product Codes"
          value={String(stats.codedSkuCount)}
          subtext="SKU identifiers registered"
          tone="accent"
          icon={<QrCode className="w-4 h-4" />}
        />
        <StatCard
          label="Barcodes Assigned"
          value={String(stats.barcodeAssignedCount)}
          subtext={
            stats.totalProducts > 0
              ? `${Math.round((stats.barcodeAssignedCount / stats.totalProducts) * 100)}% coverage`
              : '0% coverage'
          }
          tone="positive"
          icon={<Barcode className="w-4 h-4" />}
        />
        <StatCard
          label="Missing Barcodes"
          value={String(stats.missingBarcodeCount)}
          subtext={
            stats.duplicateSkus.length > 0
              ? `${stats.duplicateSkus.length} duplicate SKU${stats.duplicateSkus.length === 1 ? '' : 's'} detected`
              : 'All SKUs unique'
          }
          tone={stats.duplicateSkus.length > 0 ? 'danger' : stats.missingBarcodeCount > 0 ? 'warning' : 'positive'}
          icon={<AlertTriangle className="w-4 h-4" />}
        />
      </div>

      {stats.duplicateSkus.length > 0 && (
        <div className="p-3.5 rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <strong className="font-semibold">Duplicate Product Code Detected:</strong>{' '}
            The following SKU code{stats.duplicateSkus.length === 1 ? ' is' : 's are'} used on more than one product:{' '}
            <span className="font-mono-num font-semibold">{stats.duplicateSkus.join(', ')}</span>.
          </div>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="card-shell p-4 sm:p-5 space-y-4">
        <div
          data-lenis-prevent
          onWheel={handleLandscapeRailWheel}
          className="landscape-scroll-rail flex items-center flex-nowrap overflow-x-auto max-w-full min-w-0 gap-2.5 pb-0.5"
        >
          <div className="relative flex-1 min-w-[220px] snap-start">
            <Search className="w-4 h-4 text-[#858B95] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU code, barcode, product name..."
              aria-label="Search product codes"
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>

          <div className="shrink-0 min-w-[164px] snap-start">
            <AnimatedSelect
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </AnimatedSelect>
          </div>

          <div className="shrink-0 min-w-[152px] snap-start">
            <AnimatedSelect
              aria-label="Filter by code status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as ProductCodeStatusFilter)}
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="disabled">Disabled</option>
              <option value="archived">Archived</option>
              <option value="missing_barcode">Missing Barcode</option>
            </AnimatedSelect>
          </div>

          <div className="shrink-0 min-w-[168px] snap-start">
            <AnimatedSelect
              aria-label="Sort product codes"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ProductCodeSortBy)}
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            >
              <option value="sku">Sort: Code (SKU)</option>
              <option value="name">Sort: Product Name</option>
              <option value="category">Sort: Category</option>
              <option value="price">Sort: Price High-Low</option>
              <option value="stock">Sort: Stock High-Low</option>
            </AnimatedSelect>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-[#858B95]">
          <span>
            Showing <strong className="text-[#17191C] dark:text-white">{filteredProducts.length}</strong> of{' '}
            {products.length} product{products.length === 1 ? '' : 's'}
          </span>
          {(search || categoryFilter !== 'all' || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategoryFilter('all');
                setStatusFilter('all');
              }}
              className="text-[var(--accent)] font-semibold hover:underline"
            >
              Reset filters
            </button>
          )}
        </div>

        {filteredProducts.length === 0 ? (
          <EmptyState
            title="No product codes found"
            description="Add products in the Products tab or adjust your search and filter criteria."
          />
        ) : (
          <>
            <div className="md:hidden divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
              {filteredProducts.map((p) => {
                const normalizedSku = (p.sku || '').trim().toUpperCase();
                const isDup = Boolean(normalizedSku && duplicateSkuSet.has(normalizedSku));
                const skuCopied = copiedKey === `sku-${p.id}`;
                return (
                  <div key={p.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {p.imageUrl ? (
                          <img
                            src={p.imageUrl}
                            alt={p.name}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-lg object-cover border border-[#E9EBEF] dark:border-[#30333A] shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-[#F7F8FA] dark:bg-[#22252B] border border-[#E9EBEF] dark:border-[#30333A] flex items-center justify-center shrink-0 text-[#858B95]">
                            <Package className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-sm truncate">{p.name}</div>
                          <div className="text-[11px] text-[#858B95] truncate">
                            {p.categoryName || 'Uncategorized'} · {p.unitType}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-num text-sm font-bold shrink-0">
                        {formatCurrency(p.wholesalePrice, sym)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`font-mono-num text-xs font-semibold px-2 py-0.5 rounded-lg border ${
                            isDup
                              ? 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/40'
                              : 'bg-[var(--accent-soft)] text-[var(--accent)] border-transparent'
                          }`}
                        >
                          {p.sku || 'UNASSIGNED'}
                        </span>
                        {p.barcode && (
                          <span className="font-mono-num text-[11px] px-2 py-0.5 rounded-md bg-[#F7F8FA] dark:bg-[#22252B] border border-[#E9EBEF] dark:border-[#30333A]">
                            {p.barcode}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {p.sku && (
                          <button
                            type="button"
                            onClick={() => void handleCopyText(p.sku, `sku-${p.id}`, 'Product code')}
                            aria-label={`Copy product code ${p.sku}`}
                            className="p-2 min-h-[38px] rounded-xl border border-[#E9EBEF] dark:border-[#30333A] text-[#858B95]"
                          >
                            {skuCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setStickerProduct(p);
                            setStickerOpen(true);
                          }}
                          aria-label={`Open sticker studio for ${p.name}`}
                          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[var(--accent)]"
                        >
                          <Tag className="w-3.5 h-3.5" />
                          <span>Sticker</span>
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
                <tr className="border-b border-[#E9EBEF] dark:border-[#30333A] text-left text-xs text-[#858B95]">
                  <th className="pb-3 pr-3 font-medium">Product Code (SKU)</th>
                  <th className="pb-3 pr-3 font-medium">Barcode</th>
                  <th className="pb-3 pr-3 font-medium">Product</th>
                  <th className="pb-3 pr-3 font-medium">Category &amp; Unit</th>
                  <th className="pb-3 pr-3 font-medium text-right">Wholesale Price</th>
                  <th className="pb-3 pr-3 font-medium text-right">Stock</th>
                  <th className="pb-3 pr-3 font-medium text-right">Status</th>
                  <th className="pb-3 font-medium text-right">Sticker</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                {filteredProducts.map((p) => {
                  const normalizedSku = (p.sku || '').trim().toUpperCase();
                  const isDup = Boolean(normalizedSku && duplicateSkuSet.has(normalizedSku));
                  const skuCopied = copiedKey === `sku-${p.id}`;
                  const bcCopied = copiedKey === `bc-${p.id}`;

                  return (
                    <tr key={p.id} className="hover:bg-[#F7F8FA]/60 dark:hover:bg-[#22252B]/30">
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <span
                            className={`font-mono-num text-xs font-semibold px-2.5 py-1 rounded-lg border ${
                              isDup
                                ? 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/40'
                                : 'bg-[var(--accent-soft)] text-[var(--accent)] border-transparent'
                            }`}
                          >
                            {p.sku || 'UNASSIGNED'}
                          </span>
                          {p.sku && (
                            <button
                              type="button"
                              onClick={() => void handleCopyText(p.sku, `sku-${p.id}`, 'Product code')}
                              aria-label={`Copy product code ${p.sku}`}
                              title="Copy SKU"
                              className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] text-[#858B95] hover:text-[var(--accent)] hover:border-[var(--accent)]"
                            >
                              {skuCopied ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        {p.barcode ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="font-mono-num text-xs px-2 py-0.5 rounded-md bg-[#F7F8FA] dark:bg-[#22252B] border border-[#E9EBEF] dark:border-[#30333A]">
                              {p.barcode}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyText(p.barcode || '', `bc-${p.id}`, 'Barcode')
                              }
                              aria-label={`Copy barcode ${p.barcode}`}
                              title="Copy Barcode"
                              className="p-1 rounded-lg text-[#858B95] hover:text-[var(--accent)]"
                            >
                              {bcCopied ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-[#858B95] italic">Not set</span>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2.5 min-w-[180px]">
                          {p.imageUrl ? (
                            <img
                              src={p.imageUrl}
                              alt={p.name}
                              className="w-9 h-9 rounded-lg object-cover border border-[#E9EBEF] dark:border-[#30333A] shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-[#F7F8FA] dark:bg-[#22252B] border border-[#E9EBEF] dark:border-[#30333A] flex items-center justify-center shrink-0 text-[#858B95]">
                              <Package className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-medium text-xs sm:text-sm truncate">{p.name}</div>
                            {p.promoLabel && (
                              <div className="text-[11px] text-[#858B95] truncate">{p.promoLabel}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <div className="text-xs font-medium">{p.categoryName || 'Uncategorized'}</div>
                        <div className="text-[11px] text-[#858B95]">{p.unitType}</div>
                      </td>
                      <td className="py-3 pr-3 text-right font-mono-num text-xs sm:text-sm font-semibold whitespace-nowrap">
                        {formatCurrency(p.wholesalePrice, sym)}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono-num text-xs whitespace-nowrap">
                        <span
                          className={
                            p.availableStock <= 0
                              ? 'text-red-600 dark:text-red-400 font-semibold'
                              : p.availableStock <= p.minStockLevel
                              ? 'text-amber-600 dark:text-amber-400 font-semibold'
                              : ''
                          }
                        >
                          {p.availableStock} {p.unitType}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            p.archived
                              ? 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300'
                              : p.enabled
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                              : 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                          }`}
                        >
                          {p.archived ? 'Archived' : p.enabled ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setStickerProduct(p);
                            setStickerOpen(true);
                          }}
                          aria-label={`Open sticker studio for ${p.name}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] text-[var(--accent)]"
                        >
                          <Tag className="w-3.5 h-3.5" />
                          <span>Sticker</span>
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

      <ProductStickerModal
        open={stickerOpen}
        product={stickerProduct}
        products={products}
        onClose={() => setStickerOpen(false)}
      />
    </div>
  );
}
