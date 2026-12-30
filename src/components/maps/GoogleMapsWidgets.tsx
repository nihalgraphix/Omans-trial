import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Building2,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  Search,
  X,
} from 'lucide-react';
import type { DeliveryStop } from '../../types';
import {
  buildGoogleMapsDirectionsUrl,
  computeHaversineKm,
  formatCoordinatePair,
  isValidCoordinate,
  type MapsRuntimeErrorReason,
  parseCoordinateSearchQuery,
  resolveAddressAfterPinMove,
  sanitizeCoordinates,
} from '../../utils/mapLocation';
import {
  buildExternalAddressMapsUrl,
  type DetailedMapType,
  type PlaceSuggestion,
  reverseGeocodeFree,
  searchFreePlaces,
} from './addressLookup';

// Kept for backward compatibility across the codebase (maps replaced with direct address entry)
export const MAPS_API_KEY = 'address-entry';
export const ATTRIBUTION_IDS: string[] = [];

export type { DetailedMapType };

export interface ReferenceMapPin {
  id: string;
  label: string;
  lat: number;
  lng: number;
  address?: string;
}

export function checkQuotaError(_err: unknown): void {
  // No map API quota applies to direct address typing
}

export function useMapsRuntimeError(): MapsRuntimeErrorReason | null {
  return null;
}

export function MapsProviderWrapper({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

/**
 * Clean, map-free address typing input with optional autocomplete suggestions,
 * GPS auto-fill, and paste-coordinates support. Never renders a nested <form>.
 */
export function DeliveryLocationPicker({
  lat,
  lng,
  address,
  onChange,
  accentColor: _accentColor,
  depotCoords,
  pinLabel = 'Delivery Address',
  compact = false,
  referencePins,
}: {
  lat: number;
  lng: number;
  address: string;
  onChange: (next: { lat: number; lng: number; address: string }) => void;
  heightClass?: string;
  accentColor?: string;
  depotCoords?: { lat: number; lng: number; label?: string };
  pinLabel?: string;
  compact?: boolean;
  referencePins?: ReferenceMapPin[];
}) {
  const safeCoords = sanitizeCoordinates(lat, lng);
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showCoordsEditor, setShowCoordsEditor] = useState(false);
  const [coordDraft, setCoordDraft] = useState('');

  const distanceFromDepot = useMemo(() => {
    if (!depotCoords || !isValidCoordinate(lat, lng)) return null;
    const km = computeHaversineKm(depotCoords, safeCoords);
    return km >= 0.05 ? km : null;
  }, [depotCoords, lat, lng, safeCoords]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 3 || parseCoordinateSearchQuery(q)) {
      setSuggestions([]);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await searchFreePlaces(q, safeCoords, controller.signal);
        if (!controller.signal.aborted) {
          setSuggestions(res);
          setDropdownOpen(res.length > 0);
        }
      } catch {
        // Ignore aborts and transient lookup issues
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  const applySuggestion = (item: PlaceSuggestion) => {
    const clean = sanitizeCoordinates(item.lat, item.lng);
    setDropdownOpen(false);
    setSearchQuery('');
    setSuggestions([]);
    setGeoError(null);
    onChange({ lat: clean.lat, lng: clean.lng, address: item.fullAddress });
  };

  const handleLookupAction = async () => {
    const q = searchQuery.trim();
    if (!q) return;
    setGeoError(null);

    const parsed = parseCoordinateSearchQuery(q);
    if (parsed) {
      setDropdownOpen(false);
      setSearchQuery('');
      onChange({
        lat: parsed.lat,
        lng: parsed.lng,
        address: resolveAddressAfterPinMove(address, null, parsed.lat, parsed.lng),
      });
      return;
    }

    if (suggestions.length > 0) {
      applySuggestion(suggestions[0]);
      return;
    }

    setSearching(true);
    try {
      const res = await searchFreePlaces(q, safeCoords);
      if (res.length > 0) {
        applySuggestion(res[0]);
      } else {
        setGeoError('No suggestion found — you can type the full address directly below.');
      }
    } finally {
      setSearching(false);
    }
  };

  const handleUseGps = () => {
    setGeoError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('GPS is unavailable on this device. Please type the address below.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const clean = sanitizeCoordinates(pos.coords.latitude, pos.coords.longitude);
        const resolved = await reverseGeocodeFree(clean.lat, clean.lng);
        onChange({
          lat: clean.lat,
          lng: clean.lng,
          address: resolveAddressAfterPinMove(address, resolved, clean.lat, clean.lng),
        });
        setLocating(false);
      },
      () => {
        setLocating(false);
        setGeoError('Unable to read GPS location. Please type the address manually below.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleApplyCoordsDraft = () => {
    const parsed = parseCoordinateSearchQuery(coordDraft);
    if (!parsed) {
      setGeoError('Enter valid coordinates like "9.99023, 76.31778" or paste a map link.');
      return;
    }
    setGeoError(null);
    onChange({
      lat: parsed.lat,
      lng: parsed.lng,
      address: address.trim() || resolveAddressAfterPinMove('', null, parsed.lat, parsed.lng),
    });
    setCoordDraft('');
    setShowCoordsEditor(false);
  };

  const handleCopyAddress = async () => {
    try {
      const value = address.trim() || formatCoordinatePair(safeCoords.lat, safeCoords.lng, 5);
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard denial
    }
  };

  return (
    <div className="rounded-2xl bg-[#F4F5F6] dark:bg-[#17191D] border border-[#E6E8EC] dark:border-[#2A2D36] p-3.5 sm:p-4 space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-8 h-8 rounded-full bg-white dark:bg-[#232730] text-[var(--accent)] flex items-center justify-center shrink-0 shadow-[0_1px_4px_rgba(15,23,42,0.06)]">
            <MapPin className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="text-[13px] font-bold text-[#0B0B0D] dark:text-white truncate">
              {pinLabel}
            </div>
            <div className="text-[11px] text-[#7A818D] dark:text-[#9CA3AF] truncate">
              Type street, shop, landmark, city & PIN code
              {distanceFromDepot ? ` · ${distanceFromDepot.toFixed(1)} km from HQ` : ''}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleUseGps}
          disabled={locating}
          className="h-8 px-3 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 hover:opacity-90 disabled:opacity-60 transition-opacity"
        >
          {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LocateFixed className="w-3.5 h-3.5" />}
          <span>{locating ? 'Detecting...' : 'Use GPS'}</span>
        </button>
      </div>

      {/* Main Direct Address Typing Box */}
      <div className="space-y-1.5">
        <textarea
          rows={compact ? 2 : 3}
          value={address}
          onChange={(e) => {
            onChange({ lat: safeCoords.lat, lng: safeCoords.lng, address: e.target.value });
          }}
          placeholder="Building / shop name, street, landmark, area, city, PIN code..."
          aria-label={pinLabel}
          className="w-full px-3.5 py-2.5 rounded-2xl bg-white dark:bg-[#21242B] text-[13.5px] leading-relaxed text-[#0B0B0D] dark:text-white placeholder:text-[#8E96A4] border border-[#E5E7EB] dark:border-[#30333A] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 resize-y"
        />
      </div>

      {/* Optional Quick Address Suggestion Search (uses div + Enter handler, never nested <form>) */}
      {!compact && (
        <div className="relative">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-[#8E96A4] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => suggestions.length > 0 && setDropdownOpen(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    void handleLookupAction();
                  } else if (e.key === 'Escape') {
                    setDropdownOpen(false);
                  }
                }}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setGeoError(null);
                }}
                placeholder="Optional: search place to auto-fill address..."
                aria-label="Search place to auto-fill address"
                className="w-full h-9 pl-8 pr-8 rounded-full bg-white dark:bg-[#21242B] text-xs text-[#0B0B0D] dark:text-white placeholder:text-[#8E96A4] border border-[#E5E7EB] dark:border-[#30333A] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20"
              />
              {searching ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)] absolute right-3 top-1/2 -translate-y-1/2" />
              ) : searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSuggestions([]);
                    setDropdownOpen(false);
                  }}
                  aria-label="Clear address search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E96A4] hover:text-[#0B0B0D] dark:hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => void handleLookupAction()}
              disabled={!searchQuery.trim() || searching}
              className="h-9 px-3 rounded-full bg-white dark:bg-[#21242B] border border-[#E5E7EB] dark:border-[#30333A] text-[11px] font-semibold text-[#374151] dark:text-[#E5E7EB] hover:text-[var(--accent)] disabled:opacity-45 shrink-0"
            >
              Find
            </button>
          </div>

          <AnimatePresence>
            {dropdownOpen && suggestions.length > 0 && (
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: -8, filter: 'blur(3px)' }}
                animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, scale: 0.97, y: -6, filter: 'blur(2px)' }}
                transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.72 }}
                style={{ transformOrigin: 'top center' }}
                data-lenis-prevent
                className="dropdown-glass-panel absolute left-0 right-0 top-11 rounded-2xl p-1.5 overflow-hidden max-h-60 overflow-y-auto z-50 space-y-0.5"
              >
                {suggestions.map((item, idx) => (
                  <motion.button
                    key={item.id}
                    type="button"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.18,
                      delay: Math.min(idx * 0.02, 0.12),
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    onClick={() => applySuggestion(item)}
                    className="w-full px-3 py-2 rounded-xl text-left hover:bg-black/[0.045] dark:hover:bg-white/[0.08] flex items-start gap-2.5 transition-colors"
                  >
                    <MapPin className="w-3.5 h-3.5 text-[var(--accent)] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0B0B0D] dark:text-white truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-[#7A818D] dark:text-[#9CA3AF] truncate">
                        {item.subtitle}
                      </div>
                    </div>
                  </motion.button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {referencePins && referencePins.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {referencePins.slice(0, 4).map((refPin) => (
            <button
              key={refPin.id}
              type="button"
              onClick={() => {
                onChange({
                  lat: refPin.lat,
                  lng: refPin.lng,
                  address: refPin.address || refPin.label,
                });
              }}
              className="px-2.5 py-1 rounded-full bg-white dark:bg-[#21242B] text-[10.5px] font-semibold text-[#525866] dark:text-[#D1D5DB] hover:text-[var(--accent)] border border-[#E5E7EB] dark:border-[#30333A]"
            >
              Use: {refPin.label}
            </button>
          ))}
        </div>
      )}

      {geoError && (
        <div className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 text-[11.5px] text-amber-800 dark:text-amber-300">
          {geoError}
        </div>
      )}

      {/* Optional Coordinates Paste Panel */}
      {showCoordsEditor && (
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={coordDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                handleApplyCoordsDraft();
              }
            }}
            onChange={(e) => setCoordDraft(e.target.value)}
            placeholder="Paste lat, lng or map link..."
            aria-label="Paste coordinates or map link"
            className="flex-1 min-w-0 h-8 px-3 rounded-full bg-white dark:bg-[#21242B] text-[11.5px] font-mono-num border border-[#E5E7EB] dark:border-[#30333A] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20"
          />
          <button
            type="button"
            onClick={handleApplyCoordsDraft}
            className="h-8 px-3 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-[11px] font-semibold shrink-0"
          >
            Set
          </button>
        </div>
      )}

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7A818D] dark:text-[#9CA3AF]">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void handleCopyAddress()}
            className="inline-flex items-center gap-1 font-semibold text-[#525866] dark:text-[#CBD5E1] hover:text-[var(--accent)]"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'Copy address'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCoordsEditor((v) => !v)}
            className="font-semibold text-[#525866] dark:text-[#CBD5E1] hover:text-[var(--accent)]"
          >
            {showCoordsEditor ? 'Hide coordinates' : 'Paste coordinates'}
          </button>
        </div>

        <a
          href={buildExternalAddressMapsUrl(address, safeCoords.lat, safeCoords.lng)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline"
        >
          <span>Open in Maps</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </div>
  );
}

/**
 * Clean, map-free multi-stop delivery route address list replacing the embedded route map.
 */
export function DeliveryRouteMap({
  depot,
  stops,
  title = 'Delivery Stops & Addresses',
  activeStopKey,
  onSelectStop,
  onRouteMetrics,
}: {
  depot: { lat: number; lng: number; label?: string };
  stops: DeliveryStop[];
  accentColor?: string;
  title?: string;
  activeStopKey?: string | null;
  onSelectStop?: (stopKey: string | null) => void;
  onRouteMetrics?: (info: { distanceKm: number; durationMin: number }) => void;
  heightClass?: string;
  compact?: boolean;
}) {
  const safeDepot = sanitizeCoordinates(depot.lat, depot.lng);
  const onRouteMetricsRef = useRef(onRouteMetrics);
  onRouteMetricsRef.current = onRouteMetrics;

  const estimatedTotalKm = useMemo(() => {
    let total = 0;
    let prev = safeDepot;
    for (const stop of stops) {
      const next = sanitizeCoordinates(stop.lat, stop.lng, safeDepot);
      total += computeHaversineKm(prev, next) * 1.25;
      prev = next;
    }
    return Math.round(total * 100) / 100;
  }, [stops, safeDepot]);

  const estimatedMin = useMemo(
    () => (estimatedTotalKm > 0 ? Math.max(5, Math.round((estimatedTotalKm / 26) * 60)) : 0),
    [estimatedTotalKm]
  );

  useEffect(() => {
    if (stops.length > 0) {
      onRouteMetricsRef.current?.({ distanceKm: estimatedTotalKm, durationMin: estimatedMin });
    }
  }, [stops.length, estimatedTotalKm, estimatedMin]);

  const deliveredCount = stops.filter((s) => s.status === 'delivered').length;

  return (
    <div className="rounded-2xl bg-white dark:bg-[#17191D] border border-[#E9EBEF] dark:border-[#2A2D36] overflow-hidden">
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#F0F1F4] dark:border-white/[0.06]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <Building2 className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="text-[13.5px] font-bold text-[#0B0B0D] dark:text-white truncate">
              {title}
            </div>
            <div className="text-[11px] text-[#7A818D] dark:text-[#9CA3AF] font-mono-num">
              Start: {depot.label || 'Depot HQ'} · {stops.length} stop{stops.length === 1 ? '' : 's'}
              {stops.length > 0 ? ` · ${deliveredCount} delivered` : ''}
            </div>
          </div>
        </div>
        {estimatedTotalKm > 0 && (
          <span className="px-2.5 py-1 rounded-full bg-[#F4F5F6] dark:bg-[#232730] text-[10.5px] font-semibold font-mono-num text-[#374151] dark:text-[#E5E7EB]">
            ~{estimatedTotalKm.toFixed(1)} km · ~{estimatedMin} min
          </span>
        )}
      </div>

      {stops.length === 0 ? (
        <div className="px-4 py-8 text-center text-xs text-[#7A818D] dark:text-[#9CA3AF]">
          No delivery stops assigned yet.
        </div>
      ) : (
        <div className="divide-y divide-[#F0F1F4] dark:divide-white/[0.05] max-h-[380px] overflow-y-auto">
          {stops.map((stop, idx) => {
            const key = `${stop.shopId}-${stop.stopIndex ?? idx}`;
            const isActive = activeStopKey === key || activeStopKey === stop.shopId;
            const coords = sanitizeCoordinates(stop.lat, stop.lng, safeDepot);
            const statusClass =
              stop.status === 'delivered'
                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : stop.status === 'failed'
                ? 'bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300'
                : 'bg-[var(--accent-soft)] text-[var(--accent)]';

            return (
              <div
                key={key}
                className={`px-4 py-3 flex items-start gap-3 transition-colors ${
                  isActive ? 'bg-[var(--accent-soft)]/50' : 'hover:bg-[#F8F9FA] dark:hover:bg-[#1E2128]'
                }`}
              >
                <span className="w-7 h-7 rounded-full bg-[#0B0B0D] dark:bg-white text-white dark:text-[#0B0B0D] text-[11px] font-bold font-mono-num flex items-center justify-center shrink-0 mt-0.5">
                  {stop.stopIndex ?? idx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => onSelectStop?.(key)}
                  className="flex-1 min-w-0 text-left space-y-0.5"
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[13px] font-bold text-[#0B0B0D] dark:text-white truncate">
                      {stop.shopName}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${statusClass}`}>
                      {stop.status}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[#525866] dark:text-[#CBD5E1] break-words">
                    {stop.address || 'Address not entered'}
                  </p>
                </button>
                <a
                  href={
                    stop.address?.trim()
                      ? buildExternalAddressMapsUrl(stop.address, coords.lat, coords.lng)
                      : buildGoogleMapsDirectionsUrl(safeDepot, coords)
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 rounded-full bg-[#F4F5F6] dark:bg-[#232730] text-[10.5px] font-semibold text-[#0B0B0D] dark:text-white inline-flex items-center gap-1 hover:text-[var(--accent)] shrink-0 mt-0.5"
                >
                  <Navigation className="w-3 h-3" />
                  <span>Go</span>
                </a>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
