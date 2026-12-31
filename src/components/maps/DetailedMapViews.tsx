import React, { useState } from 'react';
import { Check, Copy, ExternalLink, MapPin, Navigation } from 'lucide-react';
import {
  buildGoogleMapsDirectionsUrl,
  computeHaversineKm,
  formatCoordinatePair,
  isValidCoordinate,
  type NetworkMapPin,
  type NetworkPinFilter,
  sanitizeCoordinates,
} from '../../utils/mapLocation';
import { formatCurrency } from '../../utils/accounting';
import { buildExternalAddressMapsUrl } from './addressLookup';
import { handleLandscapeRailWheel } from '../../utils/scrollRail';

export interface OrderDeliveryRouteMapProps {
  target: {
    lat: number;
    lng: number;
    label: string;
    address?: string;
    subtitle?: string;
    pinSource?: 'order' | 'shop' | 'depot';
  };
  depot: {
    lat: number;
    lng: number;
    label?: string;
  };
  accentColor?: string;
  title?: string;
  heightClass?: string;
  compact?: boolean;
  defaultShowRoute?: boolean;
  defaultShowInfoWindow?: boolean;
}

/**
 * Clean, map-free delivery address card displaying full typed address, copy, and external directions.
 */
export function OrderDeliveryRouteMap({
  target,
  depot,
  title = 'Delivery Address',
  compact = false,
}: OrderDeliveryRouteMapProps) {
  const safeTarget = sanitizeCoordinates(target.lat, target.lng);
  const safeDepot = sanitizeCoordinates(depot.lat, depot.lng);
  const [copied, setCopied] = useState(false);

  const hasValidCoords = isValidCoordinate(target.lat, target.lng);
  const distanceKm = hasValidCoords ? computeHaversineKm(safeDepot, safeTarget) : 0;
  const displayAddress = (target.address || '').trim() || formatCoordinatePair(safeTarget.lat, safeTarget.lng, 5);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(displayAddress);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard denial
    }
  };

  return (
    <div className="rounded-2xl bg-[#F4F5F6] dark:bg-[#17191D] border border-[#E6E8EC] dark:border-[#2A2D36] p-3.5 sm:p-4 space-y-2.5">
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-full bg-white dark:bg-[#232730] text-[var(--accent)] flex items-center justify-center shrink-0 shadow-[0_1px_4px_rgba(15,23,42,0.06)]">
            <MapPin className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[12.5px] font-bold text-[#0B0B0D] dark:text-white">
                {title}
              </span>
              {distanceKm >= 0.05 && (
                <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#232730] text-[10px] font-semibold font-mono-num text-[#525866] dark:text-[#D1D5DB]">
                  {distanceKm.toFixed(1)} km from HQ
                </span>
              )}
            </div>
            <div className="text-[12.5px] font-semibold text-[#17191C] dark:text-[#F3F4F6] mt-0.5">
              {target.label}
            </div>
            {target.subtitle && (
              <div className="text-[11px] text-[var(--accent)] font-medium">{target.subtitle}</div>
            )}
            <p className="text-[12px] text-[#525866] dark:text-[#CBD5E1] leading-relaxed mt-1 break-words">
              {displayAddress}
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#E6E8EC] dark:border-white/[0.06] text-[11px]">
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white dark:bg-[#232730] font-semibold text-[#525866] dark:text-[#D1D5DB] hover:text-[var(--accent)]"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy address'}</span>
        </button>

        <div className="flex items-center gap-2">
          <a
            href={
              target.address?.trim()
                ? buildExternalAddressMapsUrl(target.address, safeTarget.lat, safeTarget.lng)
                : buildGoogleMapsDirectionsUrl(safeDepot, safeTarget)
            }
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] font-semibold hover:opacity-90"
          >
            <Navigation className="w-3 h-3" />
            <span>{compact ? 'Maps' : 'Open Directions'}</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </div>
  );
}

export interface NetworkCoverageMapProps {
  pins: NetworkMapPin[];
  depot: { lat: number; lng: number; label?: string };
  currencySymbol: string;
  accentColor?: string;
  title?: string;
  subtitle?: string;
  filter: NetworkPinFilter;
  onFilterChange?: (next: NetworkPinFilter) => void;
  availableFilters?: { id: NetworkPinFilter; label: string; count?: number }[];
  heightClass?: string;
  onOpenShop?: (shopId: string) => void;
  onOpenChat?: (shopId: string) => void;
  onOpenLedger?: (shopId: string) => void;
  onInspectOrder?: (orderId: string) => void;
}

/**
 * Clean, map-free delivery network address directory with filter pills and direct shop/order actions.
 */
export function NetworkCoverageMap({
  pins,
  depot,
  currencySymbol,
  title = 'Wholesale Delivery Address Directory',
  subtitle,
  filter,
  onFilterChange,
  availableFilters,
  onOpenShop,
  onOpenChat,
  onOpenLedger,
  onInspectOrder,
}: NetworkCoverageMapProps) {
  return (
    <div className="rounded-[24px] bg-white dark:bg-[#17191D] border border-[#E9EBEF] dark:border-[#2A2D36] overflow-hidden">
      <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-[#F0F1F4] dark:border-white/[0.06]">
        <div className="min-w-0">
          <h3 className="text-[14.5px] font-bold tracking-tight text-[#0B0B0D] dark:text-white truncate">
            {title}
          </h3>
          <p className="text-[11.5px] text-[#7A818D] dark:text-[#9CA3AF] truncate">
            {subtitle ||
              `${pins.length} address${pins.length === 1 ? '' : 'es'} · Dispatch HQ: ${depot.label || 'Depot HQ'}`}
          </p>
        </div>

        {availableFilters && availableFilters.length > 0 && onFilterChange && (
          <div
            data-lenis-prevent
            onWheel={handleLandscapeRailWheel}
            className="landscape-scroll-rail max-w-full min-w-0 overflow-x-auto -mx-1 px-1"
          >
            <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[#F4F5F6] dark:bg-[#232730] flex-nowrap w-max">
              {availableFilters.map((f) => {
                const active = filter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onFilterChange(f.id)}
                    className={`snap-start shrink-0 px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                        : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#0B0B0D] dark:hover:text-white'
                    }`}
                  >
                    {f.label}
                    {typeof f.count === 'number' ? ` (${f.count})` : ''}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {pins.length === 0 ? (
        <div className="px-4 py-10 text-center text-xs text-[#7A818D] dark:text-[#9CA3AF]">
          No shops or orders match this filter.
        </div>
      ) : (
        <div className="p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[460px] overflow-y-auto">
          {pins.map((pin) => (
            <div
              key={pin.id}
              className="rounded-2xl bg-[#F4F5F6] dark:bg-[#21242B] p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[13px] font-bold text-[#0B0B0D] dark:text-white truncate">
                    {pin.label}
                  </div>
                  <div className="text-[11px] text-[#7A818D] dark:text-[#9CA3AF] truncate">
                    {pin.subtitle}
                    {pin.distanceFromDepotKm >= 0.05
                      ? ` · ${pin.distanceFromDepotKm.toFixed(1)} km from HQ`
                      : ''}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#2B2F38] text-[10px] font-semibold font-mono-num text-[#374151] dark:text-[#E5E7EB] shrink-0">
                  {pin.kind === 'order' ? 'Order' : 'Shop'}
                </span>
              </div>

              <p className="text-[11.5px] text-[#525866] dark:text-[#CBD5E1] line-clamp-2">
                {pin.address || 'Address not set yet'}
              </p>

              <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num text-[#525866] dark:text-[#CBD5E1]">
                <span>
                  {pin.totalOrders} ord · {formatCurrency(pin.totalVolume, currencySymbol)}
                </span>
                {pin.outstandingBalance > 0 && (
                  <span className="font-semibold text-red-600 dark:text-red-400">
                    Due {formatCurrency(pin.outstandingBalance, currencySymbol)}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {pin.kind === 'order' && pin.orderId && onInspectOrder && (
                  <button
                    type="button"
                    onClick={() => onInspectOrder(pin.orderId!)}
                    className="px-2.5 py-1 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-[10.5px] font-semibold"
                  >
                    Inspect
                  </button>
                )}
                {onOpenShop && (
                  <button
                    type="button"
                    onClick={() => onOpenShop(pin.shopId)}
                    className="px-2.5 py-1 rounded-full bg-white dark:bg-[#2B2F38] text-[#0B0B0D] dark:text-white text-[10.5px] font-semibold"
                  >
                    Shop
                  </button>
                )}
                {onOpenChat && (
                  <button
                    type="button"
                    onClick={() => onOpenChat(pin.shopId)}
                    className="px-2.5 py-1 rounded-full bg-white dark:bg-[#2B2F38] text-[#0B0B0D] dark:text-white text-[10.5px] font-semibold"
                  >
                    Chat
                  </button>
                )}
                {onOpenLedger && (
                  <button
                    type="button"
                    onClick={() => onOpenLedger(pin.shopId)}
                    className="px-2.5 py-1 rounded-full bg-white dark:bg-[#2B2F38] text-[#0B0B0D] dark:text-white text-[10.5px] font-semibold"
                  >
                    Ledger
                  </button>
                )}
                <a
                  href={buildExternalAddressMapsUrl(pin.address, pin.lat, pin.lng)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 rounded-full bg-white dark:bg-[#2B2F38] text-[var(--accent)] text-[10.5px] font-semibold inline-flex items-center gap-1"
                >
                  <Navigation className="w-3 h-3" />
                  <span>Maps</span>
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
