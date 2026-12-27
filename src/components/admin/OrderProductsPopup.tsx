import React, { useEffect, useState } from 'react';
import { ExternalLink, MapPin, Package } from 'lucide-react';
import type { Order, Product, UserProfile } from '../../types';
import { formatCurrency } from '../../utils/accounting';
import { summarizeOrderItems } from '../../utils/productCatalog';
import { DEFAULT_MAP_COORDS, resolveOrderCoordinates } from '../../utils/mapLocation';
import { OrderDeliveryRouteMap } from '../maps/DetailedMapViews';
import { Modal, ProductImage, StatusText, UserAvatar } from '../ui/Primitives';
import { ExpandableMobileCard } from '../ui/ExpandableMobileCard';
import { resolveEffectiveAvatarUrl } from '../../utils/profileUtils';

interface OrderProductsPopupProps {
  order: Order | null;
  shop?: UserProfile;
  products: Product[];
  currencySymbol: string;
  depotCoords?: { lat: number; lng: number; label?: string };
  accentColor?: string;
  onClose: () => void;
  onManageOrder?: (order: Order) => void;
}

export function OrderProductsPopup({
  order,
  shop,
  products,
  currencySymbol,
  depotCoords,
  accentColor,
  onClose,
  onManageOrder,
}: OrderProductsPopupProps) {
  const [showMap, setShowMap] = useState(false);

  useEffect(() => {
    setShowMap(false);
  }, [order?.id]);

  useEffect(() => {
    if (!order) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [order, onClose]);

  const summary = order ? summarizeOrderItems(order.items) : null;
  const resolvedDepot = depotCoords ?? { ...DEFAULT_MAP_COORDS, label: 'Depot HQ' };
  const resolvedCoords = order ? resolveOrderCoordinates(order, shop, resolvedDepot) : null;

  return (
    <Modal
      open={Boolean(order)}
      onClose={onClose}
      title={order ? `Ordered Products · ${order.orderNumber}` : 'Ordered Products'}
      subtitle={
        order
          ? `${order.shopName} · Placed ${new Date(order.createdAt).toLocaleString('en-IN')}`
          : undefined
      }
      maxWidth="max-w-2xl"
    >
      {order && summary && (
        <div className="space-y-5">
          {/* Shop / Customer identity & status */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E9EBEF] dark:border-[#30333A]">
            <div className="flex items-center gap-3 min-w-0">
              <UserAvatar
                src={resolveEffectiveAvatarUrl(shop)}
                name={order.shopName}
                fallbackName={shop?.fullName}
                size="md"
              />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#17191C] dark:text-[#F5F5F5] truncate">
                  {order.shopName}
                </div>
                <div className="text-xs text-[#858B95] dark:text-[#A1A5AE] truncate">
                  {shop?.ownerName || shop?.fullName || 'Shop Partner'}
                  {order.shopPhone || shop?.phone ? ` · ${order.shopPhone || shop?.phone}` : ''}
                </div>
                {order.deliveryAddress && (
                  <div className="flex items-center gap-1.5 text-xs text-[#858B95] dark:text-[#A1A5AE] mt-0.5 truncate">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span className="truncate">{order.deliveryAddress}</span>
                    {resolvedCoords && (
                      <button
                        type="button"
                        onClick={() => setShowMap((v) => !v)}
                        className="shrink-0 font-semibold text-[var(--accent)] hover:underline ml-1"
                      >
                        {showMap ? 'Hide Map' : 'View Map'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
              <StatusText status={order.status} />
              <span className="text-xs text-[#858B95] dark:text-[#A1A5AE]">
                {order.paymentStatus}
              </span>
            </div>
          </div>

          {showMap && resolvedCoords && (
            <OrderDeliveryRouteMap
              target={{
                lat: resolvedCoords.lat,
                lng: resolvedCoords.lng,
                label: `${order.orderNumber} · ${order.shopName}`,
                subtitle: `${order.status} · ${formatCurrency(order.grandTotal, currencySymbol)}`,
                address: order.deliveryAddress,
                pinSource: resolvedCoords.source,
              }}
              depot={resolvedDepot}
              accentColor={accentColor}
              heightClass="h-56"
              compact
            />
          )}

          {/* Summary KPI Strip */}
          <div className="grid grid-cols-3 divide-x divide-[#E9EBEF] dark:divide-[#30333A] rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/80 dark:bg-[#22252B]/60">
            <div className="px-3.5 py-2.5">
              <div className="text-[11px] text-[#858B95] dark:text-[#A1A5AE]">Products</div>
              <div className="text-base font-semibold font-mono-num text-[#17191C] dark:text-[#F5F5F5] mt-0.5">
                {summary.itemCount}
              </div>
            </div>
            <div className="px-3.5 py-2.5">
              <div className="text-[11px] text-[#858B95] dark:text-[#A1A5AE]">Total Qty</div>
              <div className="text-base font-semibold font-mono-num text-[var(--accent)] mt-0.5">
                {summary.totalQuantity}
              </div>
            </div>
            <div className="px-3.5 py-2.5">
              <div className="text-[11px] text-[#858B95] dark:text-[#A1A5AE]">Order Value</div>
              <div className="text-base font-semibold font-mono-num text-[#17191C] dark:text-[#F5F5F5] mt-0.5">
                {formatCurrency(order.grandTotal, currencySymbol)}
              </div>
            </div>
          </div>

          {/* Ordered Products & Quantities Table */}
          {order.items.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#858B95] flex flex-col items-center gap-2">
              <Package className="w-5 h-5 opacity-60" />
              <span>No products recorded on this order.</span>
            </div>
          ) : (
            <div className="md:border md:border-[#E9EBEF] dark:md:border-[#30333A] md:rounded-xl md:overflow-hidden">
              <div className="md:hidden space-y-2">
                {order.items.map((item, idx) => {
                  const catalogProduct = products.find((p) => p.id === item.productId);
                  return (
                    <ExpandableMobileCard
                      key={`m-op-${order.id}-${item.productId}-${idx}`}
                      index={idx}
                      leading={
                        <ProductImage
                          src={catalogProduct?.imageUrl}
                          alt={item.productName}
                          className="w-9 h-9 shrink-0"
                          compact
                        />
                      }
                      title={item.productName}
                      subtitle={item.sku}
                      primaryValue={formatCurrency(item.lineTotal, currencySymbol)}
                      primarySub={`${item.quantity} ${item.unitType}`}
                      details={[
                        { label: 'Quantity', value: `${item.quantity} ${item.unitType}` },
                        { label: 'Rate', value: formatCurrency(item.unitPrice, currencySymbol), align: 'right' },
                        { label: 'Subtotal', value: formatCurrency(item.lineTotal, currencySymbol), fullWidth: true },
                      ]}
                    />
                  );
                })}
                <div className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[#F7F8FA] dark:bg-[#22252B] text-xs font-semibold">
                  <span>
                    Total ({summary.itemCount} item{summary.itemCount === 1 ? '' : 's'} · {summary.totalQuantity} qty)
                  </span>
                  <span className="font-mono-num font-bold text-sm">
                    {formatCurrency(order.grandTotal, currencySymbol)}
                  </span>
                </div>
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs sm:text-sm">
                  <thead className="bg-[#F7F8FA] dark:bg-[#22252B] text-[11px] sm:text-xs text-[#858B95] dark:text-[#A1A5AE] border-b border-[#E9EBEF] dark:border-[#30333A]">
                    <tr>
                      <th className="py-2.5 pl-3.5 pr-2 text-left font-medium w-8">#</th>
                      <th className="py-2.5 px-2 text-left font-medium">Product</th>
                      <th className="py-2.5 px-3 text-right font-medium">Quantity</th>
                      <th className="py-2.5 px-3 text-right font-medium hidden sm:table-cell">Rate</th>
                      <th className="py-2.5 pl-2 pr-3.5 text-right font-medium">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                    {order.items.map((item, idx) => {
                      const catalogProduct = products.find((p) => p.id === item.productId);
                      return (
                        <tr
                          key={`${order.id}-${item.productId}-${idx}`}
                          className="hover:bg-[#F7F8FA]/50 dark:hover:bg-[#22252B]/30"
                        >
                          <td className="py-3 pl-3.5 pr-2 font-mono-num text-xs text-[#858B95]">
                            {idx + 1}
                          </td>
                          <td className="py-3 px-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <ProductImage
                                src={catalogProduct?.imageUrl}
                                alt={item.productName}
                                className="w-10 h-10 shrink-0"
                                compact
                              />
                              <div className="min-w-0">
                                <div className="font-semibold text-[#17191C] dark:text-[#F5F5F5] leading-snug">
                                  {item.productName}
                                </div>
                                <div className="text-[11px] text-[#858B95] dark:text-[#A1A5AE] font-mono-num">
                                  {item.sku}
                                  <span className="sm:hidden">
                                    {' '}
                                    · {formatCurrency(item.unitPrice, currencySymbol)}/{item.unitType}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono-num font-semibold text-[#17191C] dark:text-[#F5F5F5] whitespace-nowrap">
                            {item.quantity}{' '}
                            <span className="font-sans font-normal text-xs text-[#858B95] dark:text-[#A1A5AE]">
                              {item.unitType}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono-num text-[#858B95] dark:text-[#A1A5AE] whitespace-nowrap hidden sm:table-cell">
                            {formatCurrency(item.unitPrice, currencySymbol)}
                          </td>
                          <td className="py-3 pl-2 pr-3.5 text-right font-mono-num font-semibold text-[#17191C] dark:text-[#F5F5F5] whitespace-nowrap">
                            {formatCurrency(item.lineTotal, currencySymbol)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-[#F7F8FA]/90 dark:bg-[#22252B]/70 border-t border-[#E9EBEF] dark:border-[#30333A] font-semibold text-xs sm:text-sm">
                    <tr>
                      <td className="py-2.5 pl-3.5 pr-2" />
                      <td className="py-2.5 px-2 text-left text-[#17191C] dark:text-[#F5F5F5]">
                        Total ({summary.itemCount} product{summary.itemCount === 1 ? '' : 's'})
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-[var(--accent)] whitespace-nowrap">
                        {summary.totalQuantity} qty
                      </td>
                      <td className="py-2.5 px-3 hidden sm:table-cell" />
                      <td className="py-2.5 pl-2 pr-3.5 text-right font-mono-num text-[#17191C] dark:text-[#F5F5F5] whitespace-nowrap">
                        {formatCurrency(order.grandTotal, currencySymbol)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            {onManageOrder && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onManageOrder(order);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] text-[#17191C] dark:text-[#F5F5F5] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Manage Order</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 whitespace-nowrap transition-opacity"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
