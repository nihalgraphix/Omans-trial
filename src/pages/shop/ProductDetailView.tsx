import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  Minus,
  Package,
  Plus,
  ShoppingCart,
  Tag,
  Truck,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { CategoryIcon, EmptyState, ProductImage } from '../../components/ui/Primitives';
import { formatCurrency } from '../../utils/accounting';
import {
  getEffectiveWholesalePrice,
  isStorefrontStockEnforced,
  MAX_UNRESTRICTED_ORDER_QTY,
} from '../../utils/inventory';
import {
  clampOrderQuantity,
  getProductGalleryImages,
  getRelatedProducts,
} from '../../utils/productCatalog';
import { LIQUID_EASE } from '../../utils/liquidMotion';
import { StockWarningBadge } from '../../components/admin/LowStockAlertControls';
import { evaluateProductStockStatus } from '../../utils/lowStockAlerts';
import { ProductShareButtons } from '../../components/shop/ProductShareButtons';
import { AnimatedCartBadge } from '../../components/shop/AnimatedCartBadge';
import { emitFlyingCartItem } from '../../utils/flyingCart';

interface ProductDetailViewProps {
  productId: string | null;
  onBackToCatalog: () => void;
  onSelectCategory: (categoryId: string) => void;
  onSelectProduct: (productId: string) => void;
  onOpenCart: () => void;
}

export function ProductDetailView({
  productId,
  onBackToCatalog,
  onSelectCategory,
  onSelectProduct,
  onOpenCart,
}: ProductDetailViewProps) {
  const { products, categories, currentUser, settings, cart, addToCart } = useApp();

  const product = useMemo(
    () => products.find((p) => p.id === productId && !p.archived && p.enabled) || null,
    [products, productId]
  );

  const category = useMemo(
    () => (product ? categories.find((c) => c.id === product.categoryId) || null : null),
    [categories, product]
  );

  const gallery = useMemo(
    () => (product ? getProductGalleryImages(product) : []),
    [product]
  );

  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [qty, setQty] = useState(1);
  const [justAdded, setJustAdded] = useState(false);

  const enforceStock = isStorefrontStockEnforced(settings);

  // Reset local selection and scroll to top when switching products
  useEffect(() => {
    setSelectedImageIdx(0);
    setQty(product && (!enforceStock || product.availableStock > 0) ? 1 : 0);
    setJustAdded(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [productId, product?.availableStock, enforceStock]);

  const relatedProducts = useMemo(() => {
    if (!product) return [];
    return getRelatedProducts(product, products, {
      showOutOfStock: settings.showOutOfStock,
      enforceStock,
      limit: 6,
    });
  }, [product, products, settings.showOutOfStock, enforceStock]);

  if (!product) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBackToCatalog}
          className="inline-flex items-center gap-2 text-xs font-medium text-[#858B95] hover:text-[#17191C] dark:hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Products</span>
        </button>
        <EmptyState
          title="Product not found"
          description="This wholesale product may have been archived or is no longer available in the catalog."
          action={
            <button
              type="button"
              onClick={onBackToCatalog}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)]"
            >
              Return to Catalog
            </button>
          }
        />
      </div>
    );
  }

  const { unitPrice, discountPercent } = getEffectiveWholesalePrice(product, currentUser);
  const outOfStock = product.availableStock <= 0;
  const orderBlocked = enforceStock && outOfStock;
  const maxOrderQty = enforceStock ? product.availableStock : MAX_UNRESTRICTED_ORDER_QTY;
  const stockEval = evaluateProductStockStatus(product, settings.lowStockConfig);
  const lowStock = stockEval.isAlert && !outOfStock;
  const inCartQty = cart.find((item) => item.productId === product.id)?.quantity || 0;
  const safeQty = clampOrderQuantity(qty, product.availableStock, enforceStock);
  const lineTotal = unitPrice * safeQty;
  const activeImage = gallery[selectedImageIdx] || product.imageUrl;

  const handleAdd = (sourceEl?: HTMLElement | null) => {
    if (orderBlocked || safeQty <= 0) return;
    addToCart(product.id, safeQty);
    emitFlyingCartItem({
      sourceEl,
      imageUrl: activeImage || product.imageUrl,
      label: product.name,
    });
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1800);
  };

  const quickIncrements = enforceStock
    ? [5, 10, 25].filter((step) => product.availableStock >= step)
    : [5, 10, 25];

  return (
    <div className="space-y-8 pb-6">
      {/* Top Back & Clean Breadcrumb Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-[#858B95] min-w-0">
          <button
            type="button"
            onClick={onBackToCatalog}
            className="inline-flex items-center gap-1.5 font-medium text-[#17191C] dark:text-[#F5F5F5] hover:text-[var(--accent)] transition-colors whitespace-nowrap shrink-0 min-h-[36px] pr-1"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Products</span>
          </button>
          <span aria-hidden="true" className="opacity-50">/</span>
          <button
            type="button"
            onClick={() => onSelectCategory(product.categoryId || 'all')}
            className="hover:text-[#17191C] dark:hover:text-white transition-colors truncate"
          >
            {product.categoryName || category?.name || 'Catalog'}
          </button>
          <span aria-hidden="true" className="opacity-50 hidden sm:inline">/</span>
          <span className="truncate text-[#17191C] dark:text-[#E5E7EB] font-medium hidden sm:inline">
            {product.name}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <ProductShareButtons product={product} unitPrice={unitPrice} variant="pill" />
          {inCartQty > 0 && (
            <button
              type="button"
              onClick={onOpenCart}
              className="inline-flex items-center gap-2 px-3 py-1.5 min-h-[36px] rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-xs font-medium hover:border-[var(--accent)] transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingCart className="w-3.5 h-3.5 text-[var(--accent)]" />
              <AnimatedCartBadge
                count={inCartQty}
                signature={`${product.id}:${inCartQty}`}
                wrapperClassName="inline-flex shrink-0"
                badgeClassName="font-mono-num font-semibold"
                label={`${inCartQty} in cart`}
              />
              <span className="text-[var(--accent)] font-semibold">View</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Two-Column Contiguous Product Detail Module */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
        {/* Left: Product Gallery */}
        <div className="lg:col-span-6 lg:sticky lg:top-20 space-y-3">
          <div className="card-shell p-3 sm:p-4 overflow-hidden">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeImage || 'fallback'}
                initial={{ opacity: 0, scale: 0.985 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.01 }}
                transition={{ duration: 0.22, ease: LIQUID_EASE }}
              >
                <ProductImage
                  src={activeImage}
                  alt={product.name}
                  className="w-full aspect-square sm:aspect-[4/3]"
                />
              </motion.div>
            </AnimatePresence>
          </div>

          {gallery.length > 1 && (
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-2.5">
              {gallery.map((imgUrl, idx) => {
                const active = idx === selectedImageIdx;
                return (
                  <button
                    key={imgUrl}
                    type="button"
                    onClick={() => setSelectedImageIdx(idx)}
                    aria-label={`View image ${idx + 1} of ${product.name}`}
                    className={`rounded-xl overflow-hidden border-2 transition-all aspect-square bg-white dark:bg-[#191B20] ${
                      active
                        ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/20'
                        : 'border-[#E9EBEF] dark:border-[#30333A] opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={imgUrl}
                      alt={`${product.name} thumbnail ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Contiguous Purchase & Specification Module */}
        <div className="lg:col-span-6 space-y-6">
          <div className="card-shell p-5 sm:p-7 space-y-6">
            {/* Unboxed Metadata + Title */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#858B95]">
                <button
                  type="button"
                  onClick={() => onSelectCategory(product.categoryId || 'all')}
                  className="inline-flex items-center gap-1.5 font-medium hover:text-[var(--accent)] transition-colors"
                >
                  {category?.imageUrl && (
                    <CategoryIcon src={category.imageUrl} name={category.name} size="xs" />
                  )}
                  <span>{product.categoryName || category?.name || 'Wholesale'}</span>
                </button>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">SKU {product.sku}</span>
                {product.promoLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[var(--accent)] font-semibold">{product.promoLabel}</span>
                  </>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-balance">
                {product.name}
              </h1>

              {product.description && (
                <p className="text-sm text-[#5A6170] dark:text-[#A8B0BE] leading-relaxed">
                  {product.description}
                </p>
              )}
            </div>

            {/* Pricing & Availability */}
            <div className="pt-4 border-t border-[#E9EBEF] dark:border-[#30333A] flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold font-mono-num">
                    {formatCurrency(unitPrice, settings.currencySymbol)}
                  </span>
                  <span className="text-sm text-[#858B95]">/ {product.unitType}</span>
                </div>
                {discountPercent > 0 && (
                  <div className="flex items-center gap-2 text-xs font-mono-num">
                    <span className="line-through text-[#858B95]">
                      {formatCurrency(product.wholesalePrice, settings.currencySymbol)}
                    </span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                      Save {discountPercent}%
                    </span>
                  </div>
                )}
              </div>

              {(enforceStock || stockEval.isAlert) && (
                <div className="text-right space-y-1">
                  {stockEval.isAlert && (
                    <div className="flex justify-end">
                      <StockWarningBadge evaluation={stockEval} compact />
                    </div>
                  )}
                  {enforceStock && (
                    <>
                      <div
                        className={`text-xs font-semibold font-mono-num ${
                          outOfStock || stockEval.severity === 'critical'
                            ? 'text-red-600 dark:text-red-400'
                            : lowStock
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {outOfStock
                          ? 'Out of stock'
                          : lowStock
                          ? `Only ${product.availableStock} left`
                          : `${product.availableStock} ${product.unitType.toLowerCase()}s available`}
                      </div>
                      {product.reservedStock > 0 && (
                        <div className="text-[11px] text-[#858B95] font-mono-num mt-0.5">
                          {product.reservedStock} currently reserved
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Quantity & Primary Purchase Controls */}
            <div className="pt-4 border-t border-[#E9EBEF] dark:border-[#30333A] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label
                  htmlFor="product-detail-qty"
                  className="text-xs font-semibold text-[#5A6170] dark:text-[#A8B0BE]"
                >
                  Order Quantity ({product.unitType})
                </label>
                {quickIncrements.length > 0 && !orderBlocked && (
                  <div className="flex items-center gap-1.5">
                    {quickIncrements.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setQty(clampOrderQuantity(preset, product.availableStock, enforceStock))}
                        className={`px-2.5 py-1 text-[11px] font-mono-num font-semibold rounded-lg border transition-colors ${
                          safeQty === preset
                            ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent)]/5'
                            : 'border-[#E9EBEF] dark:border-[#30333A] text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
                        }`}
                      >
                        {preset} {product.unitType}s
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <div className="flex items-center justify-between sm:justify-start border border-[#E9EBEF] dark:border-[#30333A] rounded-xl overflow-hidden bg-[#F7F8FA] dark:bg-[#101114] min-h-[46px]">
                  <button
                    type="button"
                    disabled={orderBlocked || safeQty <= 1}
                    onClick={() => setQty(Math.max(1, safeQty - 1))}
                    aria-label={`Decrease ${product.name} quantity`}
                    className="px-4 py-3 hover:bg-[#ECEFF4] dark:hover:bg-[#22252B] disabled:opacity-40 transition-colors"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    id="product-detail-qty"
                    type="number"
                    min={orderBlocked ? 0 : 1}
                    max={maxOrderQty}
                    disabled={orderBlocked}
                    value={orderBlocked ? 0 : safeQty}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setQty(clampOrderQuantity(val, product.availableStock, enforceStock));
                    }}
                    className="w-16 text-center text-sm font-mono-num font-semibold bg-transparent focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={orderBlocked || safeQty >= maxOrderQty}
                    onClick={() => setQty(Math.min(maxOrderQty, safeQty + 1))}
                    aria-label={`Increase ${product.name} quantity`}
                    className="px-4 py-3 hover:bg-[#ECEFF4] dark:hover:bg-[#22252B] disabled:opacity-40 transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={orderBlocked}
                  onClick={(e) => handleAdd(e.currentTarget)}
                  className={`flex-1 min-h-[46px] px-6 py-3 rounded-xl text-sm font-semibold transition-all inline-flex items-center justify-center gap-2 whitespace-nowrap ${
                    orderBlocked
                      ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/50 cursor-not-allowed opacity-75'
                      : 'text-[var(--accent-foreground)] bg-[var(--accent)] hover:opacity-95'
                  }`}
                >
                  {justAdded ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Added to Cart</span>
                    </>
                  ) : (
                    <>
                      <ShoppingCart className="w-4 h-4" />
                      <span>
                        {orderBlocked
                          ? 'Out of Stock'
                          : `Add to Cart · ${formatCurrency(lineTotal, settings.currencySymbol)}`}
                      </span>
                    </>
                  )}
                </button>
              </div>

              {inCartQty > 0 && (
                <div className="flex items-center justify-between pt-1 text-xs text-[#5A6170] dark:text-[#A8B0BE]">
                  <span className="font-mono-num">
                    Currently <strong className="text-[#17191C] dark:text-white">{inCartQty}</strong> {product.unitType.toLowerCase()}(s) in your cart
                  </span>
                  <button
                    type="button"
                    onClick={onOpenCart}
                    className="font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                  >
                    Go to Cart
                  </button>
                </div>
              )}
            </div>

            {/* Clean Hairline Specifications List */}
            <div className="pt-4 border-t border-[#E9EBEF] dark:border-[#30333A] space-y-2.5 text-xs">
              <div className="flex items-center justify-between py-1.5 border-b border-[#E9EBEF]/60 dark:border-[#30333A]/60">
                <span className="text-[#858B95] inline-flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5" />
                  <span>Packaging Unit</span>
                </span>
                <span className="font-medium">{product.unitType}</span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-[#E9EBEF]/60 dark:border-[#30333A]/60">
                <span className="text-[#858B95] inline-flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5" />
                  <span>SKU Code</span>
                </span>
                <span className="font-mono-num font-medium">{product.sku}</span>
              </div>
              {product.barcode && (
                <div className="flex items-center justify-between py-1.5 border-b border-[#E9EBEF]/60 dark:border-[#30333A]/60">
                  <span className="text-[#858B95]">Barcode</span>
                  <span className="font-mono-num font-medium">{product.barcode}</span>
                </div>
              )}
              {product.expiryDate && (
                <div className="flex items-center justify-between py-1.5 border-b border-[#E9EBEF]/60 dark:border-[#30333A]/60">
                  <span className="text-[#858B95]">Best Before / Expiry</span>
                  <span className="font-mono-num font-medium">{product.expiryDate}</span>
                </div>
              )}
              <div className="flex items-center justify-between py-1.5">
                <span className="text-[#858B95] inline-flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5" />
                  <span>Fulfillment & Payment</span>
                </span>
                <span className="font-medium text-right">Cash on Delivery</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Related Products Section */}
      {relatedProducts.length > 0 && (
        <section className="space-y-4 pt-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-semibold">
              More in {product.categoryName || 'Wholesale Catalog'}
            </h2>
            <button
              type="button"
              onClick={onBackToCatalog}
              className="text-xs font-medium text-[var(--accent)] hover:underline whitespace-nowrap"
            >
              Browse All
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5 sm:gap-4">
            {relatedProducts.map((rel) => {
              const { unitPrice: relPrice } = getEffectiveWholesalePrice(rel, currentUser);
              const relOut = rel.availableStock <= 0;
              const relEval = evaluateProductStockStatus(rel, settings.lowStockConfig);
              return (
                <button
                  key={rel.id}
                  type="button"
                  onClick={() => onSelectProduct(rel.id)}
                  className="card-shell p-2 sm:p-3 text-left flex flex-col justify-between gap-2 hover:border-[var(--accent)] transition-all group"
                >
                  <div className="space-y-1.5 sm:space-y-2">
                    <ProductImage
                      src={rel.imageUrl}
                      alt={rel.name}
                      compact
                      className="w-full aspect-square"
                    />
                    <h3 className="text-[11px] sm:text-xs font-semibold leading-tight line-clamp-2 group-hover:text-[var(--accent)] transition-colors">
                      {rel.name}
                    </h3>
                  </div>
                  <div className="space-y-1">
                    {relEval.isAlert && (
                      <div>
                        <StockWarningBadge evaluation={relEval} compact />
                      </div>
                    )}
                    <div className="text-xs sm:text-sm font-semibold font-mono-num">
                      {formatCurrency(relPrice, settings.currencySymbol)}
                    </div>
                    {enforceStock && (
                      <div
                        className={`text-[10px] font-mono-num truncate ${
                          relOut ? 'text-red-500' : 'text-[#858B95]'
                        }`}
                      >
                        {relOut ? 'Out of stock' : `${rel.availableStock} ${rel.unitType}`}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
