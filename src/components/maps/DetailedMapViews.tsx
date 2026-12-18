import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import {
  Bike,
  Building2,
  Car,
  Check,
  Compass,
  Copy,
  Crosshair,
  ExternalLink,
  Eye,
  Layers,
  MapPin,
  Maximize2,
  MessageSquare,
  Minimize2,
  Minus,
  Navigation,
  Plus,
  Route as RouteIcon,
  Search,
  Store,
  TrainFront,
  Wallet,
} from 'lucide-react';
import {
  ATTRIBUTION_IDS,
  DetailedMapType,
  GoogleMapDataLayers,
  MAPS_API_KEY,
  MapViewportBridge,
  PickerDepotRoutePreview,
  useMapsRuntimeError,
} from './GoogleMapsWidgets';
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPinUrl,
  buildGoogleMapsStreetViewUrl,
  computeHaversineKm,
  describeZoomLevel,
  estimateViewportForPoints,
  formatCoordinatePair,
  NetworkMapPin,
  NetworkPinFilter,
  sanitizeCoordinates,
} from '../../utils/mapLocation';
import { formatCurrency } from '../../utils/accounting';
import { getContrastingForeground, getDocumentAccentColor, normalizeHexColor } from '../../utils/themeColor';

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

export function OrderDeliveryRouteMap({
  target,
  depot,
  accentColor,
  title = 'Delivery Gate & Live Route',
  heightClass = 'h-64',
  compact = false,
  defaultShowRoute = true,
  defaultShowInfoWindow = false,
}: OrderDeliveryRouteMapProps) {
  const resolvedAccent = normalizeHexColor(accentColor || getDocumentAccentColor());
  const mapsRuntimeError = useMapsRuntimeError();
  const safeTarget = sanitizeCoordinates(target.lat, target.lng);
  const safeDepot = sanitizeCoordinates(depot.lat, depot.lng);
  const sameAsDepot =
    Math.abs(safeTarget.lat - safeDepot.lat) < 0.0001 &&
    Math.abs(safeTarget.lng - safeDepot.lng) < 0.0001;

  const [mapType, setMapType] = useState<DetailedMapType>('roadmap');
  const [showTraffic, setShowTraffic] = useState(true);
  const [showTransit, setShowTransit] = useState(false);
  const [showBicycling, setShowBicycling] = useState(false);
  const [tilt45, setTilt45] = useState(false);
  const [showRoute, setShowRoute] = useState(defaultShowRoute && !sameAsDepot);
  const [routeSummary, setRouteSummary] = useState<{ distanceKm: number; durationMin: number } | null>(
    null
  );
  const [infoOpen, setInfoOpen] = useState(defaultShowInfoWindow);
  const [copied, setCopied] = useState(false);
  const [expandedStudio, setExpandedStudio] = useState(false);
  const [activeZoom, setActiveZoom] = useState(sameAsDepot ? 16 : 14);
  const [fitNonce, setFitNonce] = useState(1);
  const [focusRequest, setFocusRequest] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    seq: number;
  } | null>(null);

  const mapRef = useRef<google.maps.Map | null>(null);
  const focusSeqRef = useRef(0);
  const [markerRef, targetMarker] = useAdvancedMarkerRef();

  const straightKm = useMemo(
    () => computeHaversineKm(safeDepot, safeTarget),
    [safeDepot, safeTarget]
  );

  const points = useMemo(
    () => (sameAsDepot ? [safeTarget] : [safeDepot, safeTarget]),
    [sameAsDepot, safeDepot, safeTarget]
  );

  const initialView = useMemo(
    () => estimateViewportForPoints(points, safeTarget),
    [points, safeTarget]
  );

  const handleMapReady = useCallback((m: google.maps.Map | null) => {
    mapRef.current = m;
  }, []);

  const handleZoomChange = useCallback((z: number) => {
    setActiveZoom(z);
  }, []);

  const handleCopyCoords = async () => {
    try {
      await navigator.clipboard.writeText(formatCoordinatePair(safeTarget.lat, safeTarget.lng, 6));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in sandboxed context
    }
  };

  if (!MAPS_API_KEY || mapsRuntimeError) {
    return (
      <div
        className={`${heightClass} min-h-[180px] rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114] flex flex-col items-center justify-center p-4 text-center gap-2`}
      >
        <MapPin className="w-6 h-6 text-[var(--accent)]" />
        <div className="text-xs font-semibold">{target.label}</div>
        {target.address && <div className="text-[11px] text-[#858B95] max-w-sm">{target.address}</div>}
        <div className="text-[11px] font-mono-num text-[#858B95]">
          {formatCoordinatePair(safeTarget.lat, safeTarget.lng, 5)}
          {!sameAsDepot ? ` · ${straightKm} km from HQ` : ''}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-0.5">
          <a
            href={buildGoogleMapsDirectionsUrl(safeDepot, safeTarget)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline"
          >
            <span>Open Directions in Google Maps</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={buildGoogleMapsStreetViewUrl(safeTarget.lat, safeTarget.lng)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#525866] dark:text-[#A1A5AE] hover:text-[var(--accent)]"
          >
            <Eye className="w-3 h-3" />
            <span>Street View</span>
          </a>
        </div>
      </div>
    );
  }

  const renderMapBody = (isFullscreen: boolean) => (
    <div className={isFullscreen ? 'flex flex-col h-full gap-3' : 'space-y-2'}>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center gap-0.5 rounded-xl bg-[#F7F8FA] dark:bg-[#15171C] p-1 border border-[#E9EBEF] dark:border-[#30333A]">
            {(
              [
                { id: 'roadmap', label: 'Street' },
                { id: 'hybrid', label: 'Hybrid' },
                { id: 'satellite', label: 'Sat' },
                { id: 'terrain', label: 'Terrain' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMapType(opt.id)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-colors ${
                  mapType === opt.id
                    ? 'bg-white dark:bg-[#22252B] text-[#17191C] dark:text-white shadow-xs'
                    : 'text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
                }`}
              >
                {opt.id === 'hybrid' && <Layers className="w-2.5 h-2.5" />}
                <span>{opt.label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowTraffic((v) => !v)}
            aria-pressed={showTraffic}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-semibold border transition-colors ${
              showTraffic
                ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#525866] dark:text-[#A1A5AE]'
            }`}
          >
            <Car className="w-3 h-3" />
            <span>Traffic</span>
          </button>

          {(!compact || isFullscreen) && (
            <>
              <button
                type="button"
                onClick={() => setShowTransit((v) => !v)}
                aria-pressed={showTransit}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-semibold border transition-colors ${
                  showTransit
                    ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                    : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#525866] dark:text-[#A1A5AE]'
                }`}
              >
                <TrainFront className="w-3 h-3" />
                <span>Transit</span>
              </button>
              <button
                type="button"
                onClick={() => setShowBicycling((v) => !v)}
                aria-pressed={showBicycling}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-semibold border transition-colors ${
                  showBicycling
                    ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                    : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#525866] dark:text-[#A1A5AE]'
                }`}
              >
                <Bike className="w-3 h-3" />
                <span>Cycling</span>
              </button>
              <button
                type="button"
                onClick={() => setTilt45((v) => !v)}
                aria-pressed={tilt45}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-semibold border transition-colors ${
                  tilt45
                    ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                    : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#525866] dark:text-[#A1A5AE]'
                }`}
              >
                <Compass className="w-3 h-3" />
                <span>3D</span>
              </button>
            </>
          )}

          {!sameAsDepot && (
            <button
              type="button"
              onClick={() => setShowRoute((v) => !v)}
              aria-pressed={showRoute}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-semibold border transition-colors ${
                showRoute
                  ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                  : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#525866] dark:text-[#A1A5AE]'
              }`}
            >
              <RouteIcon className="w-3 h-3" />
              <span>Route</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setExpandedStudio((v) => !v)}
            title={isFullscreen ? 'Close fullscreen map' : 'Expand fullscreen interactive map'}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)]"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3 h-3 text-[var(--accent)]" />
            ) : (
              <Maximize2 className="w-3 h-3 text-[var(--accent)]" />
            )}
            {!compact && <span>{isFullscreen ? 'Close' : 'Expand'}</span>}
          </button>
        </div>
      </div>

      {/* Viewport */}
      <div
        data-lenis-prevent
        className={`${
          isFullscreen ? 'flex-1 min-h-[420px]' : `${heightClass} min-h-[220px]`
        } w-full rounded-2xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] relative isolate bg-[#EEF1F5] dark:bg-[#15171C]`}
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={initialView.center}
          defaultZoom={initialView.zoom}
          mapTypeId={mapType}
          gestureHandling="greedy"
          clickableIcons={true}
          mapTypeControl={false}
          zoomControl={false}
          cameraControl={false}
          streetViewControl={false}
          fullscreenControl={false}
          scaleControl={true}
          rotateControl={true}
          internalUsageAttributionIds={ATTRIBUTION_IDS}
          onClick={() => setInfoOpen(false)}
        >
          <MapViewportBridge
            points={points}
            fitNonce={fitNonce}
            focusRequest={focusRequest}
            tilt={tilt45 ? 45 : 0}
            onMapReady={handleMapReady}
            onZoomChange={handleZoomChange}
          />
          <GoogleMapDataLayers
            traffic={showTraffic}
            transit={showTransit}
            bicycling={showBicycling}
          />

          {!sameAsDepot && (
            <>
              <PickerDepotRoutePreview
                enabled={showRoute}
                depot={safeDepot}
                target={safeTarget}
                accentColor={resolvedAccent}
                onResult={setRouteSummary}
              />
              <AdvancedMarker position={safeDepot} title={depot.label || 'Central Depot HQ'}>
                <Pin background="#17191C" glyphColor="#FFFFFF" borderColor="#FFFFFF" glyphText="HQ" />
              </AdvancedMarker>
            </>
          )}

          <AdvancedMarker
            ref={markerRef}
            position={safeTarget}
            title={target.label}
            onClick={() => setInfoOpen(true)}
          >
            <Pin
              background={resolvedAccent}
              glyphColor={getContrastingForeground(resolvedAccent)}
              borderColor="#FFFFFF"
            />
          </AdvancedMarker>

          {infoOpen && targetMarker && (
            <InfoWindow
              anchor={targetMarker}
              onCloseClick={() => setInfoOpen(false)}
              maxWidth={240}
              headerContent={
                <div className="text-xs font-bold text-[#17191C] leading-snug pr-1">
                  {target.label}
                </div>
              }
            >
              <div className="space-y-1.5 text-[#17191C]">
                {target.subtitle && (
                  <div className="text-[11px] font-medium text-[#525866]">{target.subtitle}</div>
                )}
                {target.address && (
                  <div className="text-[11px] text-[#525866] leading-snug">{target.address}</div>
                )}
                <div className="text-[11px] font-mono-num text-[#525866]">
                  {formatCoordinatePair(safeTarget.lat, safeTarget.lng, 5)}
                  {routeSummary
                    ? ` · ${routeSummary.distanceKm} km (~${routeSummary.durationMin} min)`
                    : !sameAsDepot
                    ? ` · ${straightKm} km from HQ`
                    : ''}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <a
                    href={buildGoogleMapsStreetViewUrl(safeTarget.lat, safeTarget.lng)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F1F3F7] text-[#17191C] text-[11px] font-semibold hover:bg-[#E2E6EE]"
                  >
                    <Eye className="w-3 h-3" />
                    <span>Street View</span>
                  </a>
                  <a
                    href={buildGoogleMapsDirectionsUrl(safeDepot, safeTarget)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#2563EB] text-white text-[11px] font-semibold"
                  >
                    <span>Directions</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>

        {/* Left Controls */}
        <div className="absolute top-2.5 left-2.5 z-30 flex flex-col gap-1.5">
          <div className="flex flex-col rounded-xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md shadow-sm">
            <button
              type="button"
              onClick={() => {
                const m = mapRef.current;
                if (m) m.setZoom(Math.min(21, (m.getZoom() ?? 15) + 1));
              }}
              aria-label="Zoom in delivery map"
              className="p-1.5 text-[#17191C] dark:text-[#F5F5F5] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] border-b border-[#E9EBEF] dark:border-[#30333A]"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                const m = mapRef.current;
                if (m) m.setZoom(Math.max(3, (m.getZoom() ?? 15) - 1));
              }}
              aria-label="Zoom out delivery map"
              className="p-1.5 text-[#17191C] dark:text-[#F5F5F5] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() =>
              setFocusRequest({
                lat: safeTarget.lat,
                lng: safeTarget.lng,
                zoom: 17,
                seq: ++focusSeqRef.current,
              })
            }
            aria-label="Focus delivery gate pin"
            title="Zoom to delivery gate"
            className="p-1.5 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md shadow-sm text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)]"
          >
            <Crosshair className="w-3.5 h-3.5 text-[var(--accent)]" />
          </button>
          <a
            href={buildGoogleMapsStreetViewUrl(safeTarget.lat, safeTarget.lng)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open Street View at delivery gate"
            title="Open Street View in Google Maps"
            className="p-1.5 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md shadow-sm text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)] inline-flex items-center justify-center"
          >
            <Eye className="w-3.5 h-3.5 text-[var(--accent)]" />
          </a>
        </div>

        {/* Bottom HUD */}
        <div className="pointer-events-none absolute bottom-8 left-2.5 right-12 z-30 flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-xl bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md border border-[#E9EBEF] dark:border-[#30333A] shadow-sm text-[11px]">
            <Navigation className="w-3 h-3 text-[var(--accent)] shrink-0" />
            {routeSummary ? (
              <span className="font-mono-num font-semibold text-[#17191C] dark:text-[#F5F5F5]">
                {routeSummary.distanceKm} km · ~{routeSummary.durationMin} min
              </span>
            ) : sameAsDepot ? (
              <span className="font-mono-num text-[#17191C] dark:text-[#F5F5F5]">
                {formatCoordinatePair(safeTarget.lat, safeTarget.lng, 4)}
              </span>
            ) : (
              <span className="font-mono-num text-[#17191C] dark:text-[#F5F5F5]">
                {straightKm} km from HQ
              </span>
            )}
            <span className="text-[#858B95] hidden sm:inline">
              · Z{Math.round(activeZoom)} {describeZoomLevel(activeZoom)}
            </span>
          </div>
          {target.pinSource === 'depot' && (
            <div className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-amber-50/95 dark:bg-amber-950/90 border border-amber-200 dark:border-amber-800 text-[10px] font-semibold text-amber-800 dark:text-amber-200">
              <span>Shop gate GPS not pinned yet (showing HQ fallback)</span>
            </div>
          )}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#858B95]">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setFitNonce((n) => n + 1)}
            className="hover:text-[var(--accent)] font-medium shrink-0"
          >
            Fit Route
          </button>
          <span>·</span>
          <button
            type="button"
            onClick={() => void handleCopyCoords()}
            className="inline-flex items-center gap-1 hover:text-[var(--accent)] font-mono-num truncate"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied GPS' : formatCoordinatePair(safeTarget.lat, safeTarget.lng, 5)}</span>
          </button>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <a
            href={buildGoogleMapsPinUrl(safeTarget.lat, safeTarget.lng)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[#525866] dark:text-[#A1A5AE] hover:text-[var(--accent)]"
          >
            <span>Open Pin</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={buildGoogleMapsDirectionsUrl(safeDepot, safeTarget)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline"
          >
            <span>Directions from HQ</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {!expandedStudio ? (
        renderMapBody(false)
      ) : (
        <div className="rounded-2xl border border-dashed border-[var(--accent)]/50 bg-[#F7F8FA] dark:bg-[#14161B] p-5 text-center space-y-2">
          <div className="text-xs font-semibold text-[#17191C] dark:text-[#F5F5F5]">
            {title} is open in fullscreen view
          </div>
          <button
            type="button"
            onClick={() => setExpandedStudio(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            <span>Return to inline view</span>
          </button>
        </div>
      )}

      {expandedStudio &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Fullscreen ${title}`}
            className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          >
            <div className="w-full max-w-[1360px] h-[90vh] rounded-3xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] shadow-2xl p-4 sm:p-5 flex flex-col">
              <div className="flex items-center justify-between gap-3 pb-3 mb-3 border-b border-[#E9EBEF] dark:border-[#30333A]">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-semibold tracking-tight truncate">
                    {title} · {target.label}
                  </h3>
                  <p className="text-xs text-[#858B95] truncate">
                    {target.address || formatCoordinatePair(safeTarget.lat, safeTarget.lng, 5)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setExpandedStudio(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Done</span>
                </button>
              </div>
              <div className="flex-1 min-h-0">{renderMapBody(true)}</div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

function resolveNetworkPinPalette(pin: NetworkMapPin, accentColor: string) {
  if (pin.kind === 'order') {
    if (pin.status === 'Approved') {
      return { background: '#16A34A', glyph: 'OR' };
    }
    return { background: accentColor, glyph: 'IN' };
  }
  if (pin.status === 'pending') {
    return { background: '#D97706', glyph: 'PN' };
  }
  if (pin.status === 'suspended' || pin.status === 'deactivated') {
    return { background: '#64748B', glyph: 'OF' };
  }
  if (pin.role === 'vip_shop' || pin.role === 'distributor') {
    return { background: accentColor, glyph: 'VP' };
  }
  if (pin.outstandingBalance > 0) {
    return { background: '#EA580C', glyph: 'DU' };
  }
  return { background: '#059669', glyph: 'SH' };
}

function NetworkPinMarker({
  pin,
  depot,
  accentColor,
  currencySymbol,
  isOpen,
  isRouteActive,
  onOpen,
  onClose,
  onToggleRoute,
  onOpenShop,
  onOpenChat,
  onOpenLedger,
  onInspectOrder,
}: {
  pin: NetworkMapPin;
  depot: { lat: number; lng: number };
  accentColor: string;
  currencySymbol: string;
  isOpen: boolean;
  isRouteActive: boolean;
  onOpen: () => void;
  onClose: () => void;
  onToggleRoute: () => void;
  onOpenShop?: (shopId: string) => void;
  onOpenChat?: (shopId: string) => void;
  onOpenLedger?: (shopId: string) => void;
  onInspectOrder?: (orderId: string) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const safePos = sanitizeCoordinates(pin.lat, pin.lng);
  const palette = resolveNetworkPinPalette(pin, accentColor);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={safePos}
        title={pin.label}
        onClick={onOpen}
      >
        <Pin
          background={palette.background}
          glyphColor={getContrastingForeground(palette.background)}
          borderColor="#FFFFFF"
          glyphText={palette.glyph}
          scale={isOpen ? 1.18 : pin.kind === 'order' ? 1.06 : 0.96}
        />
      </AdvancedMarker>
      {isOpen && marker && (
        <InfoWindow
          anchor={marker}
          onCloseClick={onClose}
          maxWidth={270}
          headerContent={
            <div className="flex items-center gap-2 pr-1 text-[#17191C]">
              <span className="text-xs font-bold leading-snug truncate max-w-[165px]">{pin.label}</span>
              <span className="px-1.5 py-0.5 rounded bg-[#F1F3F7] text-[10px] font-semibold uppercase shrink-0">
                {pin.status}
              </span>
            </div>
          }
        >
          <div className="space-y-2 text-[#17191C]">
            <div className="text-[11px] text-[#525866] font-medium">{pin.subtitle}</div>

            {pin.address && <div className="text-[11px] text-[#525866] leading-snug">{pin.address}</div>}

            <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#F7F8FA] p-2 text-[11px]">
              <div>
                <div className="text-[10px] text-[#858B95]">From HQ</div>
                <div className="font-mono-num font-semibold">{pin.distanceFromDepotKm} km</div>
              </div>
              <div>
                <div className="text-[10px] text-[#858B95]">
                  {pin.kind === 'order' ? 'Order Value' : 'Outstanding Due'}
                </div>
                <div className="font-mono-num font-semibold">
                  {formatCurrency(
                    pin.kind === 'order' ? pin.totalVolume : pin.outstandingBalance,
                    currencySymbol
                  )}
                </div>
              </div>
            </div>

            {!pin.hasExactPin && (
              <div className="text-[10px] text-amber-700 bg-amber-50 px-2 py-1 rounded">
                Approximate location — pin shop delivery gate to calibrate GPS.
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={onToggleRoute}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold ${
                  isRouteActive
                    ? 'bg-[#17191C] text-white'
                    : 'bg-[#F1F3F7] text-[#17191C] hover:bg-[#E2E6EE]'
                }`}
              >
                <RouteIcon className="w-3 h-3" />
                <span>{isRouteActive ? 'Hide Route' : 'Route from HQ'}</span>
              </button>
              <a
                href={buildGoogleMapsStreetViewUrl(safePos.lat, safePos.lng)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F1F3F7] text-[#17191C] text-[11px] font-semibold hover:bg-[#E2E6EE]"
              >
                <Eye className="w-3 h-3" />
                <span>Street View</span>
              </a>
              <a
                href={buildGoogleMapsDirectionsUrl(depot, safePos)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F1F3F7] text-[#17191C] text-[11px] font-semibold hover:bg-[#E2E6EE]"
              >
                <span>Maps</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {(onOpenShop || onOpenChat || onOpenLedger || (pin.orderId && onInspectOrder)) && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#E9EBEF]">
                {pin.orderId && onInspectOrder && (
                  <button
                    type="button"
                    onClick={() => onInspectOrder(pin.orderId!)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#2563EB] text-white text-[11px] font-semibold"
                  >
                    <Building2 className="w-3 h-3" />
                    <span>Inspect Order</span>
                  </button>
                )}
                {onOpenShop && (
                  <button
                    type="button"
                    onClick={() => onOpenShop(pin.shopId)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#2563EB] text-white text-[11px] font-semibold"
                  >
                    <Store className="w-3 h-3" />
                    <span>Manage Shop</span>
                  </button>
                )}
                {onOpenLedger && (
                  <button
                    type="button"
                    onClick={() => onOpenLedger(pin.shopId)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E9EBEF] text-[11px] font-semibold text-[#17191C]"
                  >
                    <Wallet className="w-3 h-3" />
                    <span>Payments</span>
                  </button>
                )}
                {onOpenChat && (
                  <button
                    type="button"
                    onClick={() => onOpenChat(pin.shopId)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E9EBEF] text-[11px] font-semibold text-[#17191C]"
                  >
                    <MessageSquare className="w-3 h-3" />
                    <span>Chat</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </InfoWindow>
      )}
    </>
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

export function NetworkCoverageMap({
  pins,
  depot,
  currencySymbol,
  accentColor,
  title = 'Wholesale Territory & Delivery Network Map',
  subtitle,
  filter,
  onFilterChange,
  availableFilters,
  heightClass = 'h-[400px]',
  onOpenShop,
  onOpenChat,
  onOpenLedger,
  onInspectOrder,
}: NetworkCoverageMapProps) {
  const resolvedAccent = normalizeHexColor(accentColor || getDocumentAccentColor());
  const mapsRuntimeError = useMapsRuntimeError();
  const safeDepot = sanitizeCoordinates(depot.lat, depot.lng);

  const [mapType, setMapType] = useState<DetailedMapType>('roadmap');
  const [showTraffic, setShowTraffic] = useState(true);
  const [showTransit, setShowTransit] = useState(false);
  const [tilt45, setTilt45] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [openPinId, setOpenPinId] = useState<string | null>(null);
  const [routeTargetPinId, setRouteTargetPinId] = useState<string | null>(null);
  const [routeSummary, setRouteSummary] = useState<{ distanceKm: number; durationMin: number } | null>(
    null
  );
  const [expandedStudio, setExpandedStudio] = useState(false);
  const [activeZoom, setActiveZoom] = useState(12);
  const [fitNonce, setFitNonce] = useState(1);
  const [focusRequest, setFocusRequest] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    seq: number;
  } | null>(null);

  const mapRef = useRef<google.maps.Map | null>(null);
  const focusSeqRef = useRef(0);

  const filteredPins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return pins;
    return pins.filter(
      (p) =>
        p.label.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q)
    );
  }, [pins, searchQuery]);

  const activeRoutePin = useMemo(
    () => filteredPins.find((p) => p.id === routeTargetPinId) ?? null,
    [filteredPins, routeTargetPinId]
  );

  useEffect(() => {
    if (!activeRoutePin) setRouteSummary(null);
  }, [activeRoutePin]);

  const allPoints = useMemo(
    () => [safeDepot, ...filteredPins.map((p) => sanitizeCoordinates(p.lat, p.lng))],
    [safeDepot, filteredPins]
  );

  const initialView = useMemo(
    () => estimateViewportForPoints(allPoints, safeDepot),
    [allPoints, safeDepot]
  );

  const handleMapReady = useCallback((m: google.maps.Map | null) => {
    mapRef.current = m;
  }, []);

  const handleZoomChange = useCallback((z: number) => {
    setActiveZoom(z);
  }, []);

  const handleFocusPin = useCallback((pin: NetworkMapPin) => {
    setOpenPinId(pin.id);
    const clean = sanitizeCoordinates(pin.lat, pin.lng);
    setFocusRequest({ lat: clean.lat, lng: clean.lng, zoom: 16, seq: ++focusSeqRef.current });
  }, []);

  const filtersToRender = availableFilters ?? [
    { id: 'all' as NetworkPinFilter, label: 'All Network' },
    { id: 'active' as NetworkPinFilter, label: 'Active Shops' },
    { id: 'pending_orders' as NetworkPinFilter, label: 'Active Orders' },
    { id: 'dues' as NetworkPinFilter, label: 'With Dues' },
    { id: 'vip' as NetworkPinFilter, label: 'VIP & Distributors' },
  ];

  const renderTerritoryBody = (isFullscreen: boolean) => (
    <div className={isFullscreen ? 'flex flex-col h-full gap-3' : 'space-y-3'}>
      {/* Header Filters + Quick Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {onFilterChange &&
            filtersToRender.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  onFilterChange(f.id);
                  setOpenPinId(null);
                  setRouteTargetPinId(null);
                  setFitNonce((n) => n + 1);
                }}
                className={`px-2.5 py-1 rounded-xl text-xs font-semibold transition-colors ${
                  filter === f.id
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                    : 'bg-[#F7F8FA] dark:bg-[#15171C] text-[#616771] dark:text-[#A1A5AE] border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]'
                }`}
              >
                {f.label}
                {typeof f.count === 'number' ? ` (${f.count})` : ''}
              </button>
            ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[215px] flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-[#858B95] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter shops or orders..."
              aria-label="Filter map pins by shop or order"
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>

          <div className="inline-flex items-center gap-0.5 rounded-xl bg-[#F7F8FA] dark:bg-[#15171C] p-1 border border-[#E9EBEF] dark:border-[#30333A]">
            {(
              [
                { id: 'roadmap', label: 'Street' },
                { id: 'hybrid', label: 'Hybrid' },
                { id: 'satellite', label: 'Sat' },
                { id: 'terrain', label: 'Terrain' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMapType(opt.id)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-colors ${
                  mapType === opt.id
                    ? 'bg-white dark:bg-[#22252B] text-[#17191C] dark:text-white shadow-xs'
                    : 'text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
                }`}
              >
                {opt.id === 'hybrid' && <Layers className="w-2.5 h-2.5" />}
                <span>{opt.label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowTraffic((v) => !v)}
            aria-pressed={showTraffic}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors ${
              showTraffic
                ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#525866] dark:text-[#A1A5AE]'
            }`}
          >
            <Car className="w-3 h-3" />
            <span>Traffic</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTransit((v) => !v)}
            aria-pressed={showTransit}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors ${
              showTransit
                ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#525866] dark:text-[#A1A5AE]'
            }`}
          >
            <TrainFront className="w-3 h-3" />
            <span>Transit</span>
          </button>

          <button
            type="button"
            onClick={() => setTilt45((v) => !v)}
            aria-pressed={tilt45}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors ${
              tilt45
                ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#525866] dark:text-[#A1A5AE]'
            }`}
          >
            <Compass className="w-3 h-3" />
            <span>3D</span>
          </button>

          <button
            type="button"
            onClick={() => setFitNonce((n) => n + 1)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]"
          >
            <Crosshair className="w-3 h-3 text-[var(--accent)]" />
            <span>Fit All</span>
          </button>

          <button
            type="button"
            onClick={() => setExpandedStudio((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3 h-3 text-[var(--accent)]" />
            ) : (
              <Maximize2 className="w-3 h-3 text-[var(--accent)]" />
            )}
            <span>{isFullscreen ? 'Close' : 'Expand'}</span>
          </button>
        </div>
      </div>

      {/* Quick-Jump Pin Strip */}
      {filteredPins.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => {
              setOpenPinId(null);
              setFocusRequest({
                lat: safeDepot.lat,
                lng: safeDepot.lng,
                zoom: 15,
                seq: ++focusSeqRef.current,
              });
            }}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#17191C] text-white"
          >
            <span>HQ</span>
            <span className="opacity-80">{depot.label || 'Central Depot'}</span>
          </button>
          {filteredPins.slice(0, 14).map((p) => {
            const selected = openPinId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleFocusPin(p)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                  selected
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)] font-semibold'
                    : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)]'
                }`}
              >
                <span className="truncate max-w-[140px]">{p.label}</span>
                <span className="font-mono-num text-[10px] opacity-75">{p.distanceFromDepotKm}km</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Map Canvas */}
      {!MAPS_API_KEY || mapsRuntimeError ? (
        <div
          className={`${heightClass} rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114] flex flex-col items-center justify-center p-6 text-center gap-3 overflow-y-auto`}
        >
          <MapPin className="w-7 h-7 text-[var(--accent)]" />
          <div className="space-y-1">
            <div className="text-sm font-medium">{title}</div>
            <div className="text-xs text-[#858B95]">
              Depot ({formatCoordinatePair(safeDepot.lat, safeDepot.lng, 4)}) · {filteredPins.length} pins plotted.
            </div>
          </div>
          {filteredPins.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-2 max-w-xl">
              {filteredPins.slice(0, 6).map((p) => (
                <a
                  key={p.id}
                  href={buildGoogleMapsDirectionsUrl(safeDepot, { lat: p.lat, lng: p.lng })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[var(--accent)] hover:border-[var(--accent)]"
                >
                  <span>{p.label}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div
          data-lenis-prevent
          className={`${
            isFullscreen ? 'flex-1 min-h-[420px]' : `${heightClass} min-h-[300px]`
          } w-full rounded-2xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] isolate relative bg-[#EEF1F5] dark:bg-[#15171C]`}
        >
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={initialView.center}
            defaultZoom={initialView.zoom}
            mapTypeId={mapType}
            gestureHandling="greedy"
            clickableIcons={true}
            mapTypeControl={false}
            zoomControl={false}
            cameraControl={false}
            streetViewControl={false}
            fullscreenControl={false}
            scaleControl={true}
            rotateControl={true}
            internalUsageAttributionIds={ATTRIBUTION_IDS}
            onClick={() => setOpenPinId(null)}
          >
            <MapViewportBridge
              points={allPoints}
              fitNonce={fitNonce}
              focusRequest={focusRequest}
              tilt={tilt45 ? 45 : 0}
              onMapReady={handleMapReady}
              onZoomChange={handleZoomChange}
            />
            <GoogleMapDataLayers
              traffic={showTraffic}
              transit={showTransit}
              bicycling={false}
            />

            <AdvancedMarker position={safeDepot} title={depot.label || 'Central Depot HQ'}>
              <Pin background="#17191C" glyphColor="#FFFFFF" borderColor="#FFFFFF" glyphText="HQ" />
            </AdvancedMarker>

            {activeRoutePin && (
              <PickerDepotRoutePreview
                enabled={true}
                depot={safeDepot}
                target={sanitizeCoordinates(activeRoutePin.lat, activeRoutePin.lng)}
                accentColor={resolvedAccent}
                onResult={setRouteSummary}
              />
            )}

            {filteredPins.map((pin) => (
              <NetworkPinMarker
                key={pin.id}
                pin={pin}
                depot={safeDepot}
                accentColor={resolvedAccent}
                currencySymbol={currencySymbol}
                isOpen={openPinId === pin.id}
                isRouteActive={routeTargetPinId === pin.id}
                onOpen={() => setOpenPinId(pin.id)}
                onClose={() => setOpenPinId(null)}
                onToggleRoute={() =>
                  setRouteTargetPinId((cur) => (cur === pin.id ? null : pin.id))
                }
                onOpenShop={onOpenShop}
                onOpenChat={onOpenChat}
                onOpenLedger={onOpenLedger}
                onInspectOrder={onInspectOrder}
              />
            ))}
          </GoogleMap>

          {/* Left Zoom Controls */}
          <div className="absolute top-3 left-3 z-30 flex flex-col gap-1.5">
            <div className="flex flex-col rounded-xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md shadow-sm">
              <button
                type="button"
                onClick={() => {
                  const m = mapRef.current;
                  if (m) m.setZoom(Math.min(21, (m.getZoom() ?? 12) + 1));
                }}
                aria-label="Zoom in network map"
                className="p-2 text-[#17191C] dark:text-[#F5F5F5] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] border-b border-[#E9EBEF] dark:border-[#30333A]"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const m = mapRef.current;
                  if (m) m.setZoom(Math.max(3, (m.getZoom() ?? 12) - 1));
                }}
                aria-label="Zoom out network map"
                className="p-2 text-[#17191C] dark:text-[#F5F5F5] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Bottom Legend & Route HUD */}
          <div className="pointer-events-none absolute bottom-8 left-3 right-14 z-30 flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md border border-[#E9EBEF] dark:border-[#30333A] shadow-sm text-[11px]">
              <span className="font-mono-num font-semibold text-[#17191C] dark:text-[#F5F5F5]">
                {filteredPins.length} pin{filteredPins.length === 1 ? '' : 's'}
              </span>
              {activeRoutePin && routeSummary && (
                <span className="font-mono-num text-[var(--accent)] font-semibold">
                  · Route to {activeRoutePin.label}: {routeSummary.distanceKm} km (~{routeSummary.durationMin} min)
                </span>
              )}
              <span className="text-[#858B95] hidden sm:inline">
                · Z{Math.round(activeZoom)} {describeZoomLevel(activeZoom)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Color Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#858B95]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#17191C] dark:bg-white inline-block" />
            HQ Depot
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#059669] inline-block" />
            Active Shop
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#EA580C] inline-block" />
            Due / Balance
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#D97706] inline-block" />
            Pending Shop
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-full inline-block"
              style={{ backgroundColor: resolvedAccent }}
            />
            VIP / Incoming Order
          </span>
        </div>
        {subtitle && <span className="hidden sm:inline">{subtitle}</span>}
      </div>
    </div>
  );

  return (
    <>
      {!expandedStudio ? (
        renderTerritoryBody(false)
      ) : (
        <div className="rounded-2xl border border-dashed border-[var(--accent)]/50 bg-[#F7F8FA] dark:bg-[#14161B] p-6 text-center space-y-2">
          <div className="text-xs font-semibold text-[#17191C] dark:text-[#F5F5F5]">
            {title} is open in fullscreen mode
          </div>
          <button
            type="button"
            onClick={() => setExpandedStudio(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            <span>Return to inline view</span>
          </button>
        </div>
      )}

      {expandedStudio &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Fullscreen ${title}`}
            className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          >
            <div className="w-full max-w-[1380px] h-[90vh] rounded-3xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] shadow-2xl p-4 sm:p-5 flex flex-col">
              <div className="flex items-center justify-between gap-3 pb-3 mb-3 border-b border-[#E9EBEF] dark:border-[#30333A]">
                <div>
                  <h3 className="text-sm sm:text-base font-semibold tracking-tight">{title}</h3>
                  <p className="text-xs text-[#858B95]">
                    Inspect registered shops, incoming orders, live traffic, Street View gates, and driving routes from Depot HQ.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setExpandedStudio(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)]"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Done</span>
                </button>
              </div>
              <div className="flex-1 min-h-0">{renderTerritoryBody(true)}</div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
