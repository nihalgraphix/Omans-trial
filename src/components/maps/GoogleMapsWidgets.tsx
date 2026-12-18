import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  Bike,
  Building2,
  Car,
  Check,
  Compass,
  Copy,
  Crosshair,
  ExternalLink,
  Eye,
  Hand,
  Layers,
  Loader2,
  LocateFixed,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  Navigation,
  Plus,
  RotateCcw,
  Route as RouteIcon,
  Search,
  SlidersHorizontal,
  Sparkles,
  TrainFront,
  X,
} from 'lucide-react';
import type { DeliveryStop } from '../../types';
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPinUrl,
  buildGoogleMapsStreetViewUrl,
  classifyMapsErrorMessage,
  computeHaversineKm,
  coordsChangedSignificantly,
  describeZoomLevel,
  formatCoordinatePair,
  type MapsRuntimeErrorReason,
  parseCoordinateSearchQuery,
  resolveAddressAfterPinMove,
  sanitizeCoordinates,
} from '../../utils/mapLocation';
import { getContrastingForeground, getDocumentAccentColor, normalizeHexColor } from '../../utils/themeColor';

export const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';
export const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

export type DetailedMapType = 'roadmap' | 'hybrid' | 'satellite' | 'terrain';

export interface ReferenceMapPin {
  id: string;
  label: string;
  lat: number;
  lng: number;
  address?: string;
}

type GmpRuntimeWindow = Window & {
  __gmpRuntimeErrorReason?: MapsRuntimeErrorReason;
};

export function checkQuotaError(err: unknown) {
  const text = err instanceof Error ? err.message : String(err);
  const reason = classifyMapsErrorMessage(text);
  if (reason) {
    const win = window as GmpRuntimeWindow;
    if (!win.__gmpRuntimeErrorReason || reason === 'billing') {
      win.__gmpRuntimeErrorReason = reason;
    }
    window.dispatchEvent(new CustomEvent('gmp-maps-error', { detail: { reason } }));
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded', { detail: { reason } }));
  }
}

export function useMapsRuntimeError(): MapsRuntimeErrorReason | null {
  const [reason, setReason] = useState<MapsRuntimeErrorReason | null>(() => {
    if (typeof window === 'undefined') return null;
    return (window as GmpRuntimeWindow).__gmpRuntimeErrorReason ?? null;
  });

  useEffect(() => {
    const onMapsError = (ev: Event) => {
      const custom = ev as CustomEvent<{ reason?: MapsRuntimeErrorReason }>;
      setReason(custom.detail?.reason ?? 'auth');
    };
    const onQuota = (ev: Event) => {
      const custom = ev as CustomEvent<{ reason?: MapsRuntimeErrorReason }>;
      setReason((prev) => custom.detail?.reason || prev || 'quota');
    };
    window.addEventListener('gmp-maps-error', onMapsError);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => {
      window.removeEventListener('gmp-maps-error', onMapsError);
      window.removeEventListener('gmp-quota-exceeded', onQuota);
    };
  }, []);

  return reason;
}

export function MapsProviderWrapper({ children }: { children: React.ReactNode }) {
  if (!MAPS_API_KEY) {
    return <>{children}</>;
  }
  return (
    <APIProvider apiKey={MAPS_API_KEY} language="en" region="IN">
      {children}
    </APIProvider>
  );
}

interface AutocompleteResult {
  formattedAddress: string;
  displayName?: string;
  lat: number;
  lng: number;
}

interface NearbyPlaceOption {
  id: string;
  displayName: string;
  formattedAddress: string;
  lat: number;
  lng: number;
}

/**
 * Real-time Google Maps Traffic, Transit, and Bicycling layers managed safely in useRefs.
 */
export function GoogleMapDataLayers({
  traffic,
  transit,
  bicycling,
}: {
  traffic: boolean;
  transit: boolean;
  bicycling: boolean;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const trafficRef = useRef<google.maps.TrafficLayer | null>(null);
  const transitRef = useRef<google.maps.TransitLayer | null>(null);
  const bikeRef = useRef<google.maps.BicyclingLayer | null>(null);

  useEffect(() => {
    if (!map || !mapsLib) return;
    if (!trafficRef.current) trafficRef.current = new mapsLib.TrafficLayer();
    trafficRef.current.setMap(traffic ? map : null);
    return () => {
      trafficRef.current?.setMap(null);
    };
  }, [map, mapsLib, traffic]);

  useEffect(() => {
    if (!map || !mapsLib) return;
    if (!transitRef.current) transitRef.current = new mapsLib.TransitLayer();
    transitRef.current.setMap(transit ? map : null);
    return () => {
      transitRef.current?.setMap(null);
    };
  }, [map, mapsLib, transit]);

  useEffect(() => {
    if (!map || !mapsLib) return;
    if (!bikeRef.current) bikeRef.current = new mapsLib.BicyclingLayer();
    bikeRef.current.setMap(bicycling ? map : null);
    return () => {
      bikeRef.current?.setMap(null);
    };
  }, [map, mapsLib, bicycling]);

  return null;
}

/**
 * Imperatively controls zoom tracking, 3D tilt, map instance handoff, and multi-point fitBounds.
 */
export function MapViewportBridge({
  points,
  fitNonce,
  focusRequest,
  tilt,
  onMapReady,
  onZoomChange,
}: {
  points: { lat: number; lng: number }[];
  fitNonce: number;
  focusRequest?: { lat: number; lng: number; zoom?: number; seq: number } | null;
  tilt: number;
  onMapReady?: (map: google.maps.Map | null) => void;
  onZoomChange?: (zoom: number) => void;
}) {
  const map = useMap();
  const lastFitRef = useRef<number>(-1);
  const lastFocusSeqRef = useRef<number>(0);

  useEffect(() => {
    onMapReady?.(map ?? null);
  }, [map, onMapReady]);

  useEffect(() => {
    if (!map) return;
    map.setTilt(tilt);
  }, [map, tilt]);

  useEffect(() => {
    if (!map || !onZoomChange) return;
    onZoomChange(map.getZoom() ?? 13);
    const listener = map.addListener('zoom_changed', () => {
      onZoomChange(map.getZoom() ?? 13);
    });
    return () => listener.remove();
  }, [map, onZoomChange]);

  useEffect(() => {
    if (!map || fitNonce === lastFitRef.current || points.length === 0) return;
    lastFitRef.current = fitNonce;
    if (points.length === 1) {
      map.panTo(sanitizeCoordinates(points[0].lat, points[0].lng));
      map.setZoom(16);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    points.forEach((p) => {
      bounds.extend(sanitizeCoordinates(p.lat, p.lng));
    });
    map.fitBounds(bounds, 56);
  }, [map, fitNonce, points]);

  useEffect(() => {
    if (!map || !focusRequest || focusRequest.seq === lastFocusSeqRef.current) return;
    lastFocusSeqRef.current = focusRequest.seq;
    const clean = sanitizeCoordinates(focusRequest.lat, focusRequest.lng);
    map.panTo(clean);
    if (typeof focusRequest.zoom === 'number') {
      map.setZoom(focusRequest.zoom);
    }
  }, [map, focusRequest]);

  return null;
}

/**
 * On-demand driving route preview between Depot and the active pinned location
 * using modern Routes API (`routesLib.Route.computeRoutes`), memoized by primitive keys.
 */
export function PickerDepotRoutePreview({
  enabled,
  depot,
  target,
  accentColor,
  onResult,
}: {
  enabled: boolean;
  depot: { lat: number; lng: number };
  target: { lat: number; lng: number };
  accentColor: string;
  onResult: (summary: { distanceKm: number; durationMin: number } | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastKeyRef = useRef<string | null>(null);
  const onResultRef = useRef(onResult);

  useEffect(() => {
    onResultRef.current = onResult;
  });

  const originKey = `${depot.lat.toFixed(5)},${depot.lng.toFixed(5)}`;
  const destKey = `${target.lat.toFixed(5)},${target.lng.toFixed(5)}`;

  useEffect(() => {
    if (!enabled || !routesLib || !map) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastKeyRef.current = null;
      if (!enabled) onResultRef.current(null);
      return;
    }

    const requestKey = `${originKey}->${destKey}`;
    if (lastKeyRef.current === requestKey) return;
    lastKeyRef.current = requestKey;

    let cancelled = false;
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    routesLib.Route.computeRoutes({
      origin: { lat: depot.lat, lng: depot.lng },
      destination: { lat: target.lat, lng: target.lng },
      travelMode: 'DRIVING',
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
    })
      .then(({ routes }) => {
        if (cancelled) return;
        const primary = routes?.[0];
        if (!primary) return;
        const strokeAccent = normalizeHexColor(accentColor || getDocumentAccentColor());
        const newLines = primary.createPolylines();
        newLines.forEach((line: google.maps.Polyline) => {
          line.setOptions({ strokeColor: strokeAccent, strokeWeight: 5, strokeOpacity: 0.85 });
          line.setMap(map);
        });
        polylinesRef.current = newLines;
        if (primary.viewport) {
          map.fitBounds(primary.viewport, 48);
        }
        onResultRef.current({
          distanceKm: Number(((primary.distanceMeters ?? 0) / 1000).toFixed(1)),
          durationMin: Math.max(1, Math.round((primary.durationMillis ?? 0) / 60000)),
        });
      })
      .catch((err) => {
        if (cancelled) return;
        checkQuotaError(err);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, routesLib, map, originKey, destKey, depot.lat, depot.lng, target.lat, target.lng, accentColor]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

/**
 * Clickable nearby Google Maps landmark pin with InfoWindow + "Pin Here" snap button.
 */
function NearbyLandmarkMarker({
  place,
  isOpen,
  onOpen,
  onClose,
  onSnap,
}: {
  place: NearbyPlaceOption;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSnap: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: place.lat, lng: place.lng }}
        title={place.displayName}
        onClick={onOpen}
      >
        <Pin background="#0EA5E9" glyphColor="#FFFFFF" borderColor="#FFFFFF" scale={0.85} />
      </AdvancedMarker>
      {isOpen && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose}>
          <div className="p-1 max-w-[220px] text-[#17191C] space-y-1.5">
            <div className="text-xs font-semibold">{place.displayName}</div>
            <div className="text-[11px] text-[#525866] leading-snug">{place.formattedAddress}</div>
            <button
              type="button"
              onClick={onSnap}
              className="w-full px-2.5 py-1 rounded-lg bg-[#2563EB] text-white text-[11px] font-semibold"
            >
              Snap Pin Here
            </button>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

/**
 * Reference marker for neighboring registered shops so admins can verify spacing & coverage.
 */
function ReferenceShopMarker({
  pin,
  isOpen,
  onOpen,
  onClose,
}: {
  pin: ReferenceMapPin;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const safe = sanitizeCoordinates(pin.lat, pin.lng);
  return (
    <>
      <AdvancedMarker ref={markerRef} position={safe} title={pin.label} onClick={onOpen}>
        <Pin background="#64748B" glyphColor="#FFFFFF" borderColor="#FFFFFF" scale={0.78} />
      </AdvancedMarker>
      {isOpen && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose}>
          <div className="p-1 max-w-[200px] text-[#17191C]">
            <div className="text-xs font-semibold">{pin.label}</div>
            {pin.address && <div className="text-[11px] text-[#525866] mt-0.5">{pin.address}</div>}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

/**
 * Modern Places API (New) search input using AutocompleteSuggestion + Place.fetchFields
 * with AutocompleteSessionToken and direct coordinate/Google Maps link support.
 */
function PlacesSearchInput({
  initialValue,
  biasCenter,
  onSelect,
}: {
  initialValue: string;
  biasCenter?: { lat: number; lng: number };
  onSelect: (result: AutocompleteResult) => void;
}) {
  const placesLib = useMapsLibrary('places');
  const [queryText, setQueryText] = useState(initialValue);
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [error, setError] = useState<string | null>(null);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedRef = useRef<string | null>(initialValue.trim());
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const biasCenterRef = useRef(biasCenter);

  useEffect(() => {
    biasCenterRef.current = biasCenter;
  }, [biasCenter]);

  useEffect(() => {
    setQueryText(initialValue);
    lastFetchedRef.current = initialValue.trim();
  }, [initialValue]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const trimmed = queryText.trim();
  const parsedCoords = parseCoordinateSearchQuery(trimmed);
  const hasParsedCoords = Boolean(parsedCoords);

  useEffect(() => {
    if (!placesLib) return;
    if (trimmed.length < 3 || hasParsedCoords) {
      setSuggestions([]);
      setError(null);
      setLoading(false);
      return;
    }
    if (lastFetchedRef.current === trimmed) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedRef.current = trimmed;
      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }
      setLoading(true);
      setError(null);

      const request: google.maps.places.AutocompleteRequest = {
        input: trimmed,
        sessionToken: sessionTokenRef.current,
        ...(biasCenterRef.current
          ? {
              locationBias: {
                center: biasCenterRef.current,
                radius: 50000,
              },
            }
          : {}),
      };

      AutocompleteSuggestion.fetchAutocompleteSuggestions(request)
        .then((res) => {
          if (cancelled) return;
          setSuggestions(res.suggestions ?? []);
          setOpen(true);
          setActiveIndex(-1);
          setLoading(false);
        })
        .catch((err) => {
          if (cancelled) return;
          checkQuotaError(err);
          setError('Unable to fetch place suggestions right now. Drag the Google Map to pin your exact spot.');
          setLoading(false);
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, trimmed, hasParsedCoords]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      const prediction = suggestion.placePrediction;
      if (!prediction) return;
      try {
        const place = prediction.toPlace();
        await place.fetchFields({
          fields: ['formattedAddress', 'location', 'displayName'],
        });
        sessionTokenRef.current = null;
        const loc = place.location;
        if (!loc) return;
        const name = typeof place.displayName === 'string' ? place.displayName.trim() : '';
        const formatted = place.formattedAddress || prediction.text.text;
        const combined =
          name && !formatted.toLowerCase().includes(name.toLowerCase())
            ? `${name}, ${formatted}`
            : formatted;
        setQueryText(combined);
        lastFetchedRef.current = combined.trim();
        setSuggestions([]);
        setOpen(false);
        onSelect({
          formattedAddress: combined,
          displayName: name || undefined,
          lat: Number(loc.lat().toFixed(6)),
          lng: Number(loc.lng().toFixed(6)),
        });
      } catch (err) {
        checkQuotaError(err);
        setError('Could not load details for this place.');
      }
    },
    [onSelect]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (suggestions.length > 0) {
        setOpen(true);
        setActiveIndex((prev) => (prev + 1) % suggestions.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (suggestions.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
    } else if (e.key === 'Enter') {
      if (parsedCoords) {
        e.preventDefault();
        const label = `Pinned Location (${formatCoordinatePair(parsedCoords.lat, parsedCoords.lng, 5)})`;
        setQueryText(label);
        lastFetchedRef.current = label;
        setOpen(false);
        onSelect({
          formattedAddress: label,
          lat: parsedCoords.lat,
          lng: parsedCoords.lng,
        });
        return;
      }
      if (open && suggestions.length > 0) {
        e.preventDefault();
        void handleSelectSuggestion(suggestions[activeIndex >= 0 ? activeIndex : 0]);
      }
    }
  };

  return (
    <div ref={wrapperRef} className="relative flex-1 min-w-0">
      <div className="relative">
        <Search className="w-4 h-4 text-[#858B95] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={queryText}
          onFocus={() => {
            if (suggestions.length > 0 || parsedCoords) setOpen(true);
          }}
          onChange={(e) => {
            setQueryText(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Search Google Maps for shop, building, street, or paste Maps link..."
          aria-label="Search Google Maps location"
          className="w-full pl-10 pr-9 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] focus:outline-none"
        />
        {loading ? (
          <Loader2 className="w-4 h-4 text-[var(--accent)] animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
        ) : queryText ? (
          <button
            type="button"
            onClick={() => {
              setQueryText('');
              setSuggestions([]);
              setOpen(false);
              lastFetchedRef.current = '';
            }}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[#858B95] hover:text-[#17191C] dark:hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : null}
      </div>

      {error && (
        <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      {open && parsedCoords && (
        <div className="absolute z-40 left-0 right-0 mt-1.5 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] shadow-xl overflow-hidden">
          <button
            type="button"
            onClick={() => {
              const label = `Pinned Location (${formatCoordinatePair(parsedCoords.lat, parsedCoords.lng, 5)})`;
              setQueryText(label);
              lastFetchedRef.current = label;
              setOpen(false);
              onSelect({
                formattedAddress: label,
                lat: parsedCoords.lat,
                lng: parsedCoords.lng,
              });
            }}
            className="w-full text-left px-3.5 py-2.5 hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] flex items-center gap-2.5 text-xs"
          >
            <Crosshair className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <div className="min-w-0">
              <div className="font-semibold text-[#17191C] dark:text-[#F5F5F5]">
                Jump directly to coordinates
              </div>
              <div className="text-[11px] font-mono-num text-[#858B95]">
                {formatCoordinatePair(parsedCoords.lat, parsedCoords.lng, 6)}
              </div>
            </div>
          </button>
        </div>
      )}

      {open && !parsedCoords && suggestions.length > 0 && (
        <div
          data-lenis-prevent
          className="absolute z-40 left-0 right-0 mt-1.5 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] shadow-xl overflow-hidden max-h-60 overflow-y-auto"
        >
          {suggestions.map((s, i) => {
            const pred = s.placePrediction;
            if (!pred) return null;
            return (
              <button
                key={pred.placeId || i}
                type="button"
                onClick={() => void handleSelectSuggestion(s)}
                className={`w-full text-left px-3.5 py-2.5 flex items-start gap-2.5 transition-colors border-b last:border-b-0 border-[#E9EBEF]/60 dark:border-[#30333A]/60 ${
                  i === activeIndex
                    ? 'bg-[var(--accent)]/10'
                    : 'hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]'
                }`}
              >
                <MapPin className="w-4 h-4 text-[var(--accent)] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#17191C] dark:text-[#F5F5F5] truncate">
                    {pred.mainText?.text || pred.text.text}
                  </div>
                  {pred.secondaryText?.text && (
                    <div className="text-[11px] text-[#858B95] truncate">
                      {pred.secondaryText.text}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Imperative camera controller for GoogleMap so dragging/panning is never
 * locked by a controlled `center` prop while still panning smoothly on
 * search selection, POI click, GPS lock, recenter, or external coordinate edits.
 */
function GoogleMapCameraBridge({
  cameraRequest,
  tilt,
  onMapReady,
  onZoomChange,
}: {
  cameraRequest: { lat: number; lng: number; zoom?: number; seq: number } | null;
  tilt: number;
  onMapReady: (map: google.maps.Map | null) => void;
  onZoomChange: (zoom: number) => void;
}) {
  const map = useMap();

  useEffect(() => {
    onMapReady(map);
    if (!map) return;
    const z = map.getZoom();
    if (typeof z === 'number') onZoomChange(z);
    const listener = map.addListener('zoom_changed', () => {
      const nextZ = map.getZoom();
      if (typeof nextZ === 'number') onZoomChange(nextZ);
    });
    return () => {
      listener.remove();
      onMapReady(null);
    };
  }, [map, onMapReady, onZoomChange]);

  useEffect(() => {
    if (!map) return;
    map.setTilt(tilt);
  }, [map, tilt]);

  useEffect(() => {
    if (!map || !cameraRequest) return;
    map.panTo({ lat: cameraRequest.lat, lng: cameraRequest.lng });
    if (typeof cameraRequest.zoom === 'number') {
      map.setZoom(cameraRequest.zoom);
    }
  }, [map, cameraRequest?.seq, cameraRequest?.lat, cameraRequest?.lng, cameraRequest?.zoom]);

  return null;
}

export function DeliveryLocationPicker({
  lat,
  lng,
  address,
  onChange,
  heightClass = 'h-72',
  accentColor = '#2563EB',
  depotCoords,
  pinLabel = 'Shop',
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
  const mapsRuntimeError = useMapsRuntimeError();
  const [locatingFallback, setLocatingFallback] = useState(false);
  const [geoErrorFallback, setGeoErrorFallback] = useState<string | null>(null);

  if (!MAPS_API_KEY || mapsRuntimeError) {
    const handleFallbackGps = () => {
      setGeoErrorFallback(null);
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGeoErrorFallback('Browser geolocation is unavailable on this device.');
        return;
      }
      setLocatingFallback(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const clean = sanitizeCoordinates(pos.coords.latitude, pos.coords.longitude);
          onChange({
            lat: clean.lat,
            lng: clean.lng,
            address: resolveAddressAfterPinMove(address, null, clean.lat, clean.lng),
          });
          setLocatingFallback(false);
        },
        () => {
          setLocatingFallback(false);
          setGeoErrorFallback('Unable to determine GPS position right now.');
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    };

    const noticeText =
      mapsRuntimeError === 'billing'
        ? 'Embedded Google Map tiles require Google Cloud Billing. Use GPS, paste a Google Maps link/coordinates, or open Google Maps externally:'
        : mapsRuntimeError
        ? 'Interactive map tiles are currently unavailable. Use GPS, edit address/coordinates, or open Google Maps externally:'
        : 'Google Maps API key is required to display the detailed interactive map. Use GPS or enter address below:';

    return (
      <div className="rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] p-4 space-y-3 bg-[#F7F8FA] dark:bg-[#101114]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[#858B95] flex-1 min-w-[200px]">{noticeText}</p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleFallbackGps}
              disabled={locatingFallback}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)]"
            >
              <LocateFixed className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>{locatingFallback ? 'Locating...' : 'Use GPS'}</span>
            </button>
            <a
              href={buildGoogleMapsPinUrl(safeCoords.lat, safeCoords.lng)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[var(--accent)] hover:border-[var(--accent)]"
            >
              <span>Open Maps</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
        {geoErrorFallback && <p className="text-xs text-amber-600 dark:text-amber-400">{geoErrorFallback}</p>}
        <input
          type="text"
          value={address}
          onChange={(e) => onChange({ lat: safeCoords.lat, lng: safeCoords.lng, address: e.target.value })}
          placeholder="Full delivery address, building & landmark"
          className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
        />
        <div className="flex items-center justify-between text-[11px] font-mono-num text-[#858B95]">
          <span>GPS: {formatCoordinatePair(safeCoords.lat, safeCoords.lng, 5)}</span>
          <a
            href={buildGoogleMapsStreetViewUrl(safeCoords.lat, safeCoords.lng)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline font-sans font-medium"
          >
            <Eye className="w-3 h-3" />
            <span>Street View</span>
          </a>
        </div>
      </div>
    );
  }

  return (
    <GoogleDeliveryLocationPicker
      lat={safeCoords.lat}
      lng={safeCoords.lng}
      address={address}
      onChange={onChange}
      heightClass={heightClass}
      accentColor={accentColor}
      depotCoords={depotCoords}
      pinLabel={pinLabel}
      compact={compact}
      referencePins={referencePins}
    />
  );
}

function GoogleDeliveryLocationPicker({
  lat,
  lng,
  address,
  onChange,
  heightClass = 'h-72',
  accentColor = '#2563EB',
  depotCoords,
  pinLabel = 'Shop',
  compact = false,
  referencePins = [],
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
  const placesLib = useMapsLibrary('places');
  const safeCoords = sanitizeCoordinates(lat, lng);
  const [initialCenter] = useState(safeCoords);
  const savedOriginRef = useRef({ lat: safeCoords.lat, lng: safeCoords.lng, address });
  const [mapType, setMapType] = useState<DetailedMapType>('roadmap');
  const [showTraffic, setShowTraffic] = useState(false);
  const [showTransit, setShowTransit] = useState(false);
  const [showBicycling, setShowBicycling] = useState(false);
  const [tilt45, setTilt45] = useState(false);
  const [showDepotRoute, setShowDepotRoute] = useState(false);
  const [routeSummary, setRouteSummary] = useState<{ distanceKm: number; durationMin: number } | null>(null);
  const [showCoordEditor, setShowCoordEditor] = useState(false);
  const [manualLat, setManualLat] = useState(String(safeCoords.lat));
  const [manualLng, setManualLng] = useState(String(safeCoords.lng));
  const [copiedCoords, setCopiedCoords] = useState(false);
  const [expandedStudio, setExpandedStudio] = useState(false);
  const [activeZoom, setActiveZoom] = useState(17);
  const [interactionMode, setInteractionMode] = useState<'drag-map' | 'drag-pin'>('drag-map');
  const [isDraggingMap, setIsDraggingMap] = useState(false);
  const [locating, setLocating] = useState(false);
  const [identifyingSpot, setIdentifyingSpot] = useState(false);
  const [nearbyPlaces, setNearbyPlaces] = useState<NearbyPlaceOption[]>([]);
  const [openLandmarkId, setOpenLandmarkId] = useState<string | null>(null);
  const [openRefPinId, setOpenRefPinId] = useState<string | null>(null);
  const [selectedPlaceName, setSelectedPlaceName] = useState<string | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [cameraRequest, setCameraRequest] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    seq: number;
  } | null>(null);

  const mapRef = useRef<google.maps.Map | null>(null);
  const lastEmittedCoordsRef = useRef(safeCoords);
  const programmaticPanRef = useRef(false);
  const seqRef = useRef(0);

  useEffect(() => {
    setManualLat(safeCoords.lat.toFixed(6));
    setManualLng(safeCoords.lng.toFixed(6));
  }, [safeCoords.lat, safeCoords.lng]);

  useEffect(() => {
    if (!expandedStudio) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpandedStudio(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [expandedStudio]);

  const directDepotKm = useMemo(
    () => (depotCoords ? computeHaversineKm(depotCoords, safeCoords) : null),
    [depotCoords, safeCoords.lat, safeCoords.lng]
  );

  const visibleReferencePins = useMemo(
    () =>
      referencePins
        .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
        .slice(0, 30),
    [referencePins]
  );

  const triggerPan = useCallback((nextLat: number, nextLng: number, zoom?: number) => {
    const clean = sanitizeCoordinates(nextLat, nextLng);
    programmaticPanRef.current = true;
    seqRef.current += 1;
    setCameraRequest({ lat: clean.lat, lng: clean.lng, zoom, seq: seqRef.current });
  }, []);

  useEffect(() => {
    if (coordsChangedSignificantly(safeCoords, lastEmittedCoordsRef.current)) {
      lastEmittedCoordsRef.current = safeCoords;
      triggerPan(safeCoords.lat, safeCoords.lng);
    }
  }, [safeCoords.lat, safeCoords.lng, triggerPan]);

  const emitLocation = useCallback(
    (nextLat: number, nextLng: number, nextAddress?: string) => {
      const clean = sanitizeCoordinates(nextLat, nextLng);
      lastEmittedCoordsRef.current = clean;
      onChange({
        lat: clean.lat,
        lng: clean.lng,
        address:
          nextAddress !== undefined
            ? nextAddress
            : resolveAddressAfterPinMove(address, null, clean.lat, clean.lng),
      });
    },
    [address, onChange]
  );

  const resolveGooglePlaceId = useCallback(
    async (placeId: string, fallbackLat: number, fallbackLng: number) => {
      if (!placesLib) {
        triggerPan(fallbackLat, fallbackLng, 18);
        emitLocation(fallbackLat, fallbackLng);
        return;
      }
      setIdentifyingSpot(true);
      setGeoError(null);
      try {
        const place = new placesLib.Place({ id: placeId });
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location'],
        });
        const loc = place.location;
        const resolvedLat = loc ? Number(loc.lat().toFixed(6)) : fallbackLat;
        const resolvedLng = loc ? Number(loc.lng().toFixed(6)) : fallbackLng;
        const name = typeof place.displayName === 'string' ? place.displayName.trim() : '';
        const formatted = (place.formattedAddress || '').trim();
        const fullAddress =
          name && formatted && !formatted.toLowerCase().includes(name.toLowerCase())
            ? `${name}, ${formatted}`
            : formatted || name;

        setSelectedPlaceName(name || null);
        setNearbyPlaces([]);
        setOpenLandmarkId(null);
        triggerPan(resolvedLat, resolvedLng, 18);
        emitLocation(resolvedLat, resolvedLng, fullAddress || undefined);
      } catch (err) {
        checkQuotaError(err);
        triggerPan(fallbackLat, fallbackLng);
        emitLocation(fallbackLat, fallbackLng);
      } finally {
        setIdentifyingSpot(false);
      }
    },
    [placesLib, triggerPan, emitLocation]
  );

  const handleIdentifyNearestPlaces = async () => {
    if (!placesLib) {
      setGeoError('Google Maps Places library is still loading. Try again in a moment.');
      return;
    }
    setGeoError(null);
    setIdentifyingSpot(true);
    try {
      const { places } = await placesLib.Place.searchNearby({
        fields: ['id', 'displayName', 'formattedAddress', 'location'],
        locationRestriction: {
          center: safeCoords,
          radius: 120,
        },
        maxResultCount: 6,
        rankPreference: placesLib.SearchNearbyRankPreference.DISTANCE,
      });

      const list: NearbyPlaceOption[] = (places ?? [])
        .map((p) => {
          const loc = p.location;
          if (!loc) return null;
          const name = typeof p.displayName === 'string' ? p.displayName.trim() : '';
          const addr = (p.formattedAddress || '').trim();
          if (!name && !addr) return null;
          return {
            id: p.id || `${loc.lat()}-${loc.lng()}`,
            displayName: name || addr.split(',')[0],
            formattedAddress: addr || name,
            lat: Number(loc.lat().toFixed(6)),
            lng: Number(loc.lng().toFixed(6)),
          };
        })
        .filter((item): item is NearbyPlaceOption => Boolean(item));

      if (list.length === 0) {
        setNearbyPlaces([]);
        setOpenLandmarkId(null);
        setGeoError('No named landmarks found within 120 m. You can edit the delivery address manually below.');
      } else if (list.length === 1) {
        const only = list[0];
        const full = only.formattedAddress.toLowerCase().includes(only.displayName.toLowerCase())
          ? only.formattedAddress
          : `${only.displayName}, ${only.formattedAddress}`;
        setSelectedPlaceName(only.displayName);
        setNearbyPlaces([]);
        setOpenLandmarkId(null);
        triggerPan(only.lat, only.lng, 18);
        emitLocation(only.lat, only.lng, full);
      } else {
        setNearbyPlaces(list);
        setOpenLandmarkId(list[0].id);
      }
    } catch (err) {
      checkQuotaError(err);
      setGeoError('Could not inspect nearby Google Maps places right now.');
    } finally {
      setIdentifyingSpot(false);
    }
  };

  const handleUseCurrentGps = () => {
    setGeoError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Browser geolocation is unavailable on this device.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const clean = sanitizeCoordinates(pos.coords.latitude, pos.coords.longitude);
        setSelectedPlaceName(null);
        setNearbyPlaces([]);
        setOpenLandmarkId(null);
        triggerPan(clean.lat, clean.lng, 18);
        emitLocation(clean.lat, clean.lng);
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setGeoError(
          err.code === err.PERMISSION_DENIED
            ? 'Location access denied. Allow browser location permission or drag the Google Map to place the pin.'
            : 'Unable to determine your GPS location right now. Drag or tap the Google Map to place the pin.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleApplyManualCoords = () => {
    const parsedLat = Number(manualLat.trim());
    const parsedLng = Number(manualLng.trim());
    if (
      !Number.isFinite(parsedLat) ||
      !Number.isFinite(parsedLng) ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      parsedLng < -180 ||
      parsedLng > 180
    ) {
      setGeoError('Enter valid coordinates: Latitude between -90 and 90, Longitude between -180 and 180.');
      return;
    }
    setGeoError(null);
    const clean = sanitizeCoordinates(parsedLat, parsedLng);
    setSelectedPlaceName(null);
    triggerPan(clean.lat, clean.lng, 18);
    emitLocation(clean.lat, clean.lng);
  };

  const handleCopyCoords = async () => {
    const text = formatCoordinatePair(safeCoords.lat, safeCoords.lng, 6);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCoords(true);
      window.setTimeout(() => setCopiedCoords(false), 1800);
    } catch {
      // Clipboard may be blocked in sandboxed iframe
    }
  };

  const handleResetPin = () => {
    const orig = savedOriginRef.current;
    setSelectedPlaceName(null);
    setNearbyPlaces([]);
    setOpenLandmarkId(null);
    triggerPan(orig.lat, orig.lng, 17);
    emitLocation(orig.lat, orig.lng, orig.address);
  };

  const handleSnapNearby = (np: NearbyPlaceOption) => {
    const full = np.formattedAddress.toLowerCase().includes(np.displayName.toLowerCase())
      ? np.formattedAddress
      : `${np.displayName}, ${np.formattedAddress}`;
    setSelectedPlaceName(np.displayName);
    setNearbyPlaces([]);
    setOpenLandmarkId(null);
    triggerPan(np.lat, np.lng, 18);
    emitLocation(np.lat, np.lng, full);
  };

  const handleMapReady = useCallback((map: google.maps.Map | null) => {
    mapRef.current = map;
  }, []);

  const handleZoomChange = useCallback((z: number) => {
    setActiveZoom(z);
  }, []);

  const hasMovedFromSaved = coordsChangedSignificantly(safeCoords, savedOriginRef.current);

  const renderStudioBody = (isFullscreen: boolean) => (
    <div className={isFullscreen ? 'flex flex-col h-full gap-3' : 'space-y-2.5'}>
      {/* Search + Quick Actions Bar */}
      <div className={`flex flex-col ${compact && !isFullscreen ? '' : 'sm:flex-row sm:items-center'} items-stretch gap-2`}>
        <PlacesSearchInput
          initialValue={address}
          biasCenter={safeCoords}
          onSelect={(res) => {
            setSelectedPlaceName(res.displayName || null);
            setNearbyPlaces([]);
            setOpenLandmarkId(null);
            triggerPan(res.lat, res.lng, 18);
            emitLocation(res.lat, res.lng, res.formattedAddress);
          }}
        />
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleUseCurrentGps}
            disabled={locating}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] transition-colors whitespace-nowrap"
          >
            <LocateFixed className={`w-3.5 h-3.5 text-[var(--accent)] ${locating ? 'animate-pulse' : ''}`} />
            <span>{locating ? 'Locating...' : 'Use GPS'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleIdentifyNearestPlaces()}
            disabled={identifyingSpot}
            title="Detect nearest shops, landmarks, and buildings on Google Maps at this pin"
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {identifyingSpot ? (
              <Loader2 className="w-3.5 h-3.5 text-[var(--accent)] animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
            )}
            <span>{identifyingSpot ? 'Detecting...' : 'Identify Spot'}</span>
          </button>
          <button
            type="button"
            onClick={() => setExpandedStudio((v) => !v)}
            title={isFullscreen ? 'Exit fullscreen map studio' : 'Expand fullscreen interactive map studio'}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 min-h-[40px] rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)] transition-colors whitespace-nowrap"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-[var(--accent)]" /> : <Maximize2 className="w-3.5 h-3.5 text-[var(--accent)]" />}
            <span>{isFullscreen ? 'Close Studio' : 'Expand Map'}</span>
          </button>
        </div>
      </div>

      {/* Detailed Map Layers, Live Overlays & Precision Modes */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center gap-0.5 rounded-xl bg-[#F7F8FA] dark:bg-[#15171C] p-1 border border-[#E9EBEF] dark:border-[#30333A]">
            {(
              [
                { id: 'roadmap', label: 'Street' },
                { id: 'hybrid', label: 'Hybrid' },
                { id: 'satellite', label: 'Satellite' },
                { id: 'terrain', label: 'Terrain' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMapType(opt.id)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                  mapType === opt.id
                    ? 'bg-white dark:bg-[#22252B] text-[#17191C] dark:text-white shadow-xs'
                    : 'text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
                }`}
              >
                {opt.id === 'hybrid' && <Layers className="w-3 h-3" />}
                <span>{opt.label}</span>
              </button>
            ))}
          </div>

          <div className="inline-flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setShowTraffic((v) => !v)}
              aria-pressed={showTraffic}
              title="Toggle live Google Maps traffic"
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                showTraffic
                  ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                  : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#616771] dark:text-[#A1A5AE] hover:border-[var(--accent)]'
              }`}
            >
              <Car className="w-3 h-3" />
              <span>Traffic</span>
            </button>
            <button
              type="button"
              onClick={() => setShowTransit((v) => !v)}
              aria-pressed={showTransit}
              title="Toggle transit & bus routes"
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                showTransit
                  ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                  : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#616771] dark:text-[#A1A5AE] hover:border-[var(--accent)]'
              }`}
            >
              <TrainFront className="w-3 h-3" />
              <span>Transit</span>
            </button>
            <button
              type="button"
              onClick={() => setShowBicycling((v) => !v)}
              aria-pressed={showBicycling}
              title="Toggle cycling & narrow lane overlay"
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                showBicycling
                  ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                  : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#616771] dark:text-[#A1A5AE] hover:border-[var(--accent)]'
              }`}
            >
              <Bike className="w-3 h-3" />
              <span>Lanes</span>
            </button>
            <button
              type="button"
              onClick={() => setTilt45((v) => !v)}
              aria-pressed={tilt45}
              title="Toggle 45-degree 3D aerial view (Satellite / Hybrid)"
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                tilt45
                  ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                  : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#616771] dark:text-[#A1A5AE] hover:border-[var(--accent)]'
              }`}
            >
              <Compass className="w-3 h-3" />
              <span>3D Tilt</span>
            </button>
            {depotCoords && (
              <button
                type="button"
                onClick={() => setShowDepotRoute((v) => !v)}
                aria-pressed={showDepotRoute}
                title="Preview live driving route & ETA from Central Depot"
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                  showDepotRoute
                    ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                    : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#616771] dark:text-[#A1A5AE] hover:border-[var(--accent)]'
                }`}
              >
                <RouteIcon className="w-3 h-3" />
                <span>Depot Route</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex items-center gap-0.5 rounded-xl bg-[#F7F8FA] dark:bg-[#15171C] p-1 border border-[#E9EBEF] dark:border-[#30333A]">
            <button
              type="button"
              onClick={() => setInteractionMode('drag-map')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                interactionMode === 'drag-map'
                  ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                  : 'text-[#525866] dark:text-[#A1A5AE] hover:text-[#17191C] dark:hover:text-white'
              }`}
            >
              <Hand className="w-3 h-3" />
              <span>Drag Map</span>
            </button>
            <button
              type="button"
              onClick={() => setInteractionMode('drag-pin')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                interactionMode === 'drag-pin'
                  ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                  : 'text-[#525866] dark:text-[#A1A5AE] hover:text-[#17191C] dark:hover:text-white'
              }`}
            >
              <MapPin className="w-3 h-3" />
              <span>Drag Pin</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowCoordEditor((v) => !v)}
            aria-expanded={showCoordEditor}
            title="Manually edit exact Latitude and Longitude"
            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-[11px] font-medium border transition-colors ${
              showCoordEditor
                ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#616771] dark:text-[#A1A5AE] hover:border-[var(--accent)]'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>Coords</span>
          </button>
        </div>
      </div>

      {/* Inline Precision Coordinate Quick Editor */}
      {showCoordEditor && (
        <div className="rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#14161B] p-2.5 flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[120px]">
            <label className="block text-[10px] font-semibold text-[#858B95] mb-1">Latitude</label>
            <input
              type="number"
              step="0.00001"
              value={manualLat}
              onChange={(e) => setManualLat(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
            />
          </div>
          <div className="flex-1 min-w-[120px]">
            <label className="block text-[10px] font-semibold text-[#858B95] mb-1">Longitude</label>
            <input
              type="number"
              step="0.00001"
              value={manualLng}
              onChange={(e) => setManualLng(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
            />
          </div>
          <button
            type="button"
            onClick={handleApplyManualCoords}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)]"
          >
            Apply Pin
          </button>
          <button
            type="button"
            onClick={() => void handleCopyCoords()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
          >
            {copiedCoords ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedCoords ? 'Copied' : 'Copy'}</span>
          </button>
          {hasMovedFromSaved && (
            <button
              type="button"
              onClick={handleResetPin}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#616771] dark:text-[#A1A5AE]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      )}

      {geoError && (
        <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{geoError}</span>
        </p>
      )}

      {/* Detailed Google Maps Container */}
      <div
        data-lenis-prevent
        className={`${
          isFullscreen ? 'flex-1 min-h-[420px]' : `${heightClass} min-h-[300px]`
        } w-full rounded-2xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] relative isolate bg-[#EEF1F5] dark:bg-[#15171C]`}
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={isFullscreen ? safeCoords : initialCenter}
          defaultZoom={isFullscreen ? Math.max(17, activeZoom) : 17}
          mapTypeId={mapType}
          gestureHandling="greedy"
          clickableIcons={true}
          mapTypeControl={false}
          zoomControl={false}
          streetViewControl={false}
          fullscreenControl={false}
          scaleControl={true}
          rotateControl={true}
          internalUsageAttributionIds={ATTRIBUTION_IDS}
          onDragstart={() => {
            programmaticPanRef.current = false;
            setIsDraggingMap(true);
            setOpenLandmarkId(null);
          }}
          onIdle={(ev) => {
            setIsDraggingMap(false);
            if (programmaticPanRef.current) {
              programmaticPanRef.current = false;
              return;
            }
            if (interactionMode === 'drag-map') {
              const center = ev.map.getCenter();
              if (!center) return;
              const next = sanitizeCoordinates(center.lat(), center.lng());
              if (coordsChangedSignificantly(next, lastEmittedCoordsRef.current)) {
                setSelectedPlaceName(null);
                emitLocation(next.lat, next.lng);
              }
            }
          }}
          onClick={(ev) => {
            const pos = ev.detail.latLng;
            if (!pos) return;
            const clean = sanitizeCoordinates(pos.lat, pos.lng);
            if (ev.detail.placeId) {
              ev.stop();
              void resolveGooglePlaceId(ev.detail.placeId, clean.lat, clean.lng);
              return;
            }
            setSelectedPlaceName(null);
            setNearbyPlaces([]);
            setOpenLandmarkId(null);
            triggerPan(clean.lat, clean.lng);
            emitLocation(clean.lat, clean.lng);
          }}
        >
          <GoogleMapCameraBridge
            cameraRequest={cameraRequest}
            tilt={tilt45 ? 45 : 0}
            onMapReady={handleMapReady}
            onZoomChange={handleZoomChange}
          />
          <GoogleMapDataLayers
            traffic={showTraffic}
            transit={showTransit}
            bicycling={showBicycling}
          />

          {depotCoords && (
            <>
              <PickerDepotRoutePreview
                enabled={showDepotRoute}
                depot={sanitizeCoordinates(depotCoords.lat, depotCoords.lng)}
                target={safeCoords}
                accentColor={accentColor}
                onResult={setRouteSummary}
              />
              <AdvancedMarker
                position={sanitizeCoordinates(depotCoords.lat, depotCoords.lng)}
                title={depotCoords.label || 'Central Depot'}
              >
                <Pin background="#17191C" glyphColor="#FFFFFF" borderColor="#FFFFFF" glyphText="HQ" />
              </AdvancedMarker>
            </>
          )}

          {visibleReferencePins.map((refPin) => (
            <ReferenceShopMarker
              key={refPin.id}
              pin={refPin}
              isOpen={openRefPinId === refPin.id}
              onOpen={() => setOpenRefPinId(refPin.id)}
              onClose={() => setOpenRefPinId(null)}
            />
          ))}

          {nearbyPlaces.map((np) => (
            <NearbyLandmarkMarker
              key={np.id}
              place={np}
              isOpen={openLandmarkId === np.id}
              onOpen={() => setOpenLandmarkId(np.id)}
              onClose={() => setOpenLandmarkId(null)}
              onSnap={() => handleSnapNearby(np)}
            />
          ))}

          {interactionMode === 'drag-pin' && (
            <AdvancedMarker
              position={safeCoords}
              title={pinLabel}
              draggable
              onDragEnd={(ev) => {
                const pos = ev.latLng;
                if (!pos) return;
                const clean = sanitizeCoordinates(pos.lat(), pos.lng());
                setSelectedPlaceName(null);
                setNearbyPlaces([]);
                setOpenLandmarkId(null);
                triggerPan(clean.lat, clean.lng);
                emitLocation(clean.lat, clean.lng);
              }}
            >
              <Pin background={accentColor} glyphColor="#FFFFFF" borderColor="#FFFFFF" />
            </AdvancedMarker>
          )}
        </GoogleMap>

        {/* Precision Center Crosshair Pin in Drag-Map Mode */}
        {interactionMode === 'drag-map' && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <div className="relative flex flex-col items-center -translate-y-4">
              <div
                className={`px-2 py-0.5 mb-1 rounded-md text-[10px] font-semibold text-white shadow-md whitespace-nowrap transition-all duration-150 ${
                  isDraggingMap ? 'opacity-95 -translate-y-1.5 scale-105' : 'opacity-90'
                }`}
                style={{ backgroundColor: accentColor }}
              >
                {isDraggingMap ? 'Release to pin here' : selectedPlaceName || pinLabel}
              </div>
              <div
                className={`w-8 h-8 rounded-full rounded-bl-none -rotate-45 border-[2.5px] border-white shadow-lg flex items-center justify-center transition-transform duration-150 ${
                  isDraggingMap ? '-translate-y-2 scale-110' : 'translate-y-0 scale-100'
                }`}
                style={{ backgroundColor: accentColor }}
              >
                <div className="w-2.5 h-2.5 rounded-full bg-white rotate-45" />
              </div>
              <div
                className={`mt-1.5 rounded-full bg-black/35 blur-[1px] transition-all duration-150 ${
                  isDraggingMap ? 'w-4 h-1.5 opacity-45' : 'w-2.5 h-1 opacity-70'
                }`}
              />
            </div>
          </div>
        )}

        {/* Left-Side Zoom, Street View & Recenter Controls */}
        <div className="absolute top-3 left-3 z-30 flex flex-col gap-1.5">
          <div className="flex flex-col rounded-xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md shadow-sm">
            <button
              type="button"
              onClick={() => {
                const m = mapRef.current;
                if (m) m.setZoom(Math.min(21, (m.getZoom() ?? 17) + 1));
              }}
              aria-label="Zoom in map"
              className="p-2 text-[#17191C] dark:text-[#F5F5F5] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] border-b border-[#E9EBEF] dark:border-[#30333A]"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                const m = mapRef.current;
                if (m) m.setZoom(Math.max(3, (m.getZoom() ?? 17) - 1));
              }}
              aria-label="Zoom out map"
              className="p-2 text-[#17191C] dark:text-[#F5F5F5] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => triggerPan(safeCoords.lat, safeCoords.lng, 18)}
            aria-label="Recenter map on pinned location"
            title="Recenter on pin (building detail)"
            className="p-2 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md shadow-sm text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)]"
          >
            <Crosshair className="w-3.5 h-3.5 text-[var(--accent)]" />
          </button>
          <a
            href={buildGoogleMapsStreetViewUrl(safeCoords.lat, safeCoords.lng)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open pinned location in Google Street View"
            title="Open Street View in Google Maps"
            className="p-2 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md shadow-sm text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)] inline-flex items-center justify-center"
          >
            <Eye className="w-3.5 h-3.5 text-[var(--accent)]" />
          </a>
        </div>

        {/* Bottom Floating Telemetry HUD (Zoom Detail, Coordinates & Depot Distance/ETA) */}
        <div className="pointer-events-none absolute bottom-7 left-3 right-14 z-30 flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md border border-[#E9EBEF] dark:border-[#30333A] shadow-sm text-[11px]">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: accentColor }} />
            <span className="font-mono-num font-semibold text-[#17191C] dark:text-[#F5F5F5]">
              {formatCoordinatePair(safeCoords.lat, safeCoords.lng, 5)}
            </span>
            <span className="text-[#858B95] hidden sm:inline">
              · Z{Math.round(activeZoom)} {describeZoomLevel(activeZoom)}
            </span>
            {selectedPlaceName && (
              <span className="text-[#525866] dark:text-[#A1A5AE] truncate max-w-[160px]">
                · {selectedPlaceName}
              </span>
            )}
          </div>
          {depotCoords && (routeSummary || directDepotKm !== null) && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md border border-[#E9EBEF] dark:border-[#30333A] shadow-sm text-[11px] font-mono-num text-[#17191C] dark:text-[#F5F5F5]">
              <Navigation className="w-3 h-3 text-[var(--accent)] shrink-0" />
              {routeSummary ? (
                <span>
                  {routeSummary.distanceKm} km · ~{routeSummary.durationMin} min from HQ
                </span>
              ) : (
                <span>{directDepotKm} km straight-line from HQ</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Nearby Google Maps Places Picker (from Identify Spot) */}
      {nearbyPlaces.length > 0 && (
        <div className="rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#858B95] px-1">
            <span>Detected Google Maps landmarks near your pin (click pin or card to snap):</span>
            <button
              type="button"
              onClick={() => {
                setNearbyPlaces([]);
                setOpenLandmarkId(null);
              }}
              className="text-[#858B95] hover:text-[#17191C] dark:hover:text-white"
            >
              Dismiss
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
            {nearbyPlaces.map((np) => (
              <button
                key={np.id}
                type="button"
                onClick={() => handleSnapNearby(np)}
                className="text-left px-2.5 py-2 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] transition-colors flex items-start gap-2"
              >
                <Building2 className="w-3.5 h-3.5 text-[var(--accent)] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{np.displayName}</div>
                  <div className="text-[11px] text-[#858B95] truncate">{np.formattedAddress}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Footer Guidance + External Google Maps Link */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#858B95]">
        <span>
          {interactionMode === 'drag-map'
            ? 'Drag Google Maps, tap any shop icon, switch to Hybrid/Satellite or Street View, or click Identify Spot.'
            : 'Drag the pin marker directly, tap any building icon, or search Google Maps above.'}
        </span>
        <div className="flex items-center gap-3 shrink-0">
          {visibleReferencePins.length > 0 && (
            <span className="text-[11px] text-[#858B95]">
              {visibleReferencePins.length} nearby shop pin{visibleReferencePins.length === 1 ? '' : 's'} shown
            </span>
          )}
          <a
            href={buildGoogleMapsPinUrl(safeCoords.lat, safeCoords.lng)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
          >
            <span>Open in Google Maps</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {!expandedStudio ? (
        renderStudioBody(false)
      ) : (
        <div className="rounded-2xl border border-dashed border-[var(--accent)]/50 bg-[#F7F8FA] dark:bg-[#14161B] p-6 text-center space-y-2">
          <div className="text-xs font-semibold text-[#17191C] dark:text-[#F5F5F5]">
            Map Studio is open in fullscreen view
          </div>
          <button
            type="button"
            onClick={() => setExpandedStudio(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            <span>Return to inline map</span>
          </button>
        </div>
      )}

      {expandedStudio &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Expanded interactive location map studio"
            className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          >
            <div className="w-full max-w-[1360px] h-[90vh] rounded-3xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] shadow-2xl p-4 sm:p-5 flex flex-col">
              <div className="flex items-center justify-between gap-3 pb-3 mb-3 border-b border-[#E9EBEF] dark:border-[#30333A]">
                <div>
                  <h3 className="text-sm sm:text-base font-semibold tracking-tight">
                    Location Studio · {pinLabel}
                  </h3>
                  <p className="text-xs text-[#858B95]">
                    Pinpoint exact entrance, inspect Street View & Satellite layers, or preview Depot driving route.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setExpandedStudio(false)}
                  aria-label="Close fullscreen map studio"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)]"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Done Editing</span>
                </button>
              </div>
              <div className="flex-1 min-h-0">{renderStudioBody(true)}</div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

function LiveRoutesPolyline({
  depot,
  stops,
  accentColor,
  onComputed,
}: {
  depot: { lat: number; lng: number };
  stops: DeliveryStop[];
  accentColor?: string;
  onComputed?: (info: { distanceKm: number; durationMin: number }) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastKeyRef = useRef<string | null>(null);
  const onComputedRef = useRef(onComputed);

  useEffect(() => {
    onComputedRef.current = onComputed;
  });

  useEffect(() => {
    const strokeAccent = normalizeHexColor(accentColor || getDocumentAccentColor());
    polylinesRef.current.forEach((line) => {
      line.setOptions({ strokeColor: strokeAccent });
    });
  }, [accentColor]);

  const stopsKey = stops.map((s) => `${s.lat.toFixed(5)},${s.lng.toFixed(5)}`).join('|');
  const depotKey = `${depot.lat.toFixed(5)},${depot.lng.toFixed(5)}`;

  useEffect(() => {
    if (!routesLib || !map || stops.length === 0) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      return;
    }

    const requestKey = `${depotKey}->${stopsKey}`;
    if (lastKeyRef.current === requestKey) return;

    let cancelled = false;
    lastKeyRef.current = requestKey;

    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    const lastStop = stops[stops.length - 1];
    const intermediates = stops.slice(0, -1).map((s) => ({
      location: { lat: s.lat, lng: s.lng },
    }));

    const request: google.maps.routes.ComputeRoutesRequest = {
      origin: { lat: depot.lat, lng: depot.lng },
      destination: { lat: lastStop.lat, lng: lastStop.lng },
      ...(intermediates.length > 0 ? { intermediates } : {}),
      travelMode: 'DRIVING',
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
    };

    routesLib.Route.computeRoutes(request)
      .then(({ routes }) => {
        if (cancelled) return;
        const primary = routes?.[0];
        if (!primary) return;
        const newLines = primary.createPolylines();
        const strokeAccent = normalizeHexColor(accentColor || getDocumentAccentColor());
        newLines.forEach((line: google.maps.Polyline) => {
          line.setOptions({ strokeColor: strokeAccent, strokeWeight: 5, strokeOpacity: 0.85 });
          line.setMap(map);
        });
        polylinesRef.current = newLines;
        if (primary.viewport) {
          map.fitBounds(primary.viewport);
        }
        onComputedRef.current?.({
          distanceKm: Number(((primary.distanceMeters ?? 0) / 1000).toFixed(1)),
          durationMin: Math.round((primary.durationMillis ?? 0) / 60000),
        });
      })
      .catch((err) => {
        if (cancelled) return;
        checkQuotaError(err);
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, depotKey, stopsKey, depot.lat, depot.lng, stops, accentColor]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

function RouteStopMarkerWithInfo({
  stop,
  depot,
  accentColor,
  isOpen,
  onOpen,
  onClose,
}: {
  stop: DeliveryStop;
  depot: { lat: number; lng: number };
  accentColor: string;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const safePos = sanitizeCoordinates(stop.lat, stop.lng);
  const pinColor = stop.status === 'delivered' ? '#16A34A' : accentColor;
  const straightKm = computeHaversineKm(depot, safePos);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={safePos}
        title={`Stop ${stop.stopIndex}: ${stop.shopName}`}
        onClick={onOpen}
      >
        <Pin
          background={pinColor}
          glyphColor={getContrastingForeground(pinColor)}
          borderColor="#FFFFFF"
          glyphText={String(stop.stopIndex)}
          scale={isOpen ? 1.15 : 1}
        />
      </AdvancedMarker>
      {isOpen && marker && (
        <InfoWindow
          anchor={marker}
          onCloseClick={onClose}
          maxWidth={260}
          headerContent={
            <div className="flex items-center gap-2 pr-1 text-[#17191C]">
              <span className="text-xs font-bold leading-snug">
                Stop #{stop.stopIndex} · {stop.shopName}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                  stop.status === 'delivered'
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-amber-100 text-amber-700'
                }`}
              >
                {stop.status === 'delivered' ? 'Delivered' : 'Scheduled'}
              </span>
            </div>
          }
        >
          <div className="space-y-1.5 text-[#17191C]">
            {stop.address && <div className="text-[11px] text-[#525866] leading-snug">{stop.address}</div>}
            <div className="text-[11px] font-mono-num text-[#525866]">
              {formatCoordinatePair(safePos.lat, safePos.lng, 5)} · {straightKm} km from HQ ·{' '}
              {stop.orderIds.length} order{stop.orderIds.length === 1 ? '' : 's'}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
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
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#2563EB] text-white text-[11px] font-semibold"
              >
                <span>Directions</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function DeliveryRouteMap({
  depot,
  stops,
  accentColor,
  title = 'Delivery Route Map',
  activeStopKey,
  onSelectStop,
  onRouteMetrics,
  heightClass = 'h-[420px]',
  compact = false,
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
  const resolvedAccent = normalizeHexColor(accentColor || getDocumentAccentColor());
  const mapsRuntimeError = useMapsRuntimeError();
  const [mapType, setMapType] = useState<DetailedMapType>('roadmap');
  const [showTraffic, setShowTraffic] = useState(true);
  const [showTransit, setShowTransit] = useState(false);
  const [showBicycling, setShowBicycling] = useState(false);
  const [tilt45, setTilt45] = useState(false);
  const [internalOpenStopKey, setInternalOpenStopKey] = useState<string | null>(null);
  const [routeSummary, setRouteSummary] = useState<{ distanceKm: number; durationMin: number } | null>(
    null
  );
  const [expandedStudio, setExpandedStudio] = useState(false);
  const [activeZoom, setActiveZoom] = useState(13);
  const [fitNonce, setFitNonce] = useState(1);
  const [focusRequest, setFocusRequest] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    seq: number;
  } | null>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const focusSeqRef = useRef(0);

  const openStopKey = activeStopKey !== undefined ? activeStopKey : internalOpenStopKey;
  const setOpenStopKey = useCallback(
    (next: string | null) => {
      if (onSelectStop) onSelectStop(next);
      else setInternalOpenStopKey(next);
    },
    [onSelectStop]
  );

  const safeDepot = sanitizeCoordinates(depot.lat, depot.lng);
  const allPoints = useMemo(
    () => [safeDepot, ...stops.map((s) => sanitizeCoordinates(s.lat, s.lng))],
    [safeDepot, stops]
  );

  const activeStop = useMemo(
    () => stops.find((s) => `${s.shopId}-${s.stopIndex}` === openStopKey) ?? stops[0] ?? null,
    [stops, openStopKey]
  );

  const handleMapReady = useCallback((m: google.maps.Map | null) => {
    mapRef.current = m;
  }, []);

  const handleZoomChange = useCallback((z: number) => {
    setActiveZoom(z);
  }, []);

  const focusStop = useCallback(
    (stop: DeliveryStop) => {
      const key = `${stop.shopId}-${stop.stopIndex}`;
      setOpenStopKey(key);
      const clean = sanitizeCoordinates(stop.lat, stop.lng);
      setFocusRequest({ lat: clean.lat, lng: clean.lng, zoom: 17, seq: ++focusSeqRef.current });
    },
    [setOpenStopKey]
  );

  const streetViewTarget = useMemo(() => {
    if (activeStop) return sanitizeCoordinates(activeStop.lat, activeStop.lng);
    return safeDepot;
  }, [activeStop, safeDepot]);

  const handleRouteComputed = useCallback(
    (info: { distanceKm: number; durationMin: number }) => {
      setRouteSummary(info);
      onRouteMetrics?.(info);
    },
    [onRouteMetrics]
  );

  if (!MAPS_API_KEY || mapsRuntimeError) {
    return (
      <div className={`${heightClass} rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114] flex flex-col items-center justify-center p-6 text-center gap-3 overflow-y-auto`}>
        <Navigation className="w-7 h-7 text-[var(--accent)]" />
        <div className="space-y-1">
          <p className="text-sm font-medium">{title}</p>
          <p className="text-xs text-[#858B95] max-w-md">
            Depot ({formatCoordinatePair(safeDepot.lat, safeDepot.lng, 4)}) with {stops.length} delivery stop
            {stops.length === 1 ? '' : 's'} configured.
          </p>
        </div>
        {stops.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-2 max-w-lg">
            {stops.slice(0, 6).map((st) => (
              <a
                key={`${st.shopId}-${st.stopIndex}`}
                href={buildGoogleMapsDirectionsUrl(safeDepot, { lat: st.lat, lng: st.lng })}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[var(--accent)] hover:border-[var(--accent)]"
              >
                <span>#{st.stopIndex} {st.shopName}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ))}
          </div>
        )}
      </div>
    );
  }

  const renderRouteBody = (isFullscreen: boolean) => (
    <div className={isFullscreen ? 'flex flex-col h-full gap-3' : 'space-y-2.5'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center gap-0.5 rounded-xl bg-[#F7F8FA] dark:bg-[#15171C] p-1 border border-[#E9EBEF] dark:border-[#30333A]">
            {(
              [
                { id: 'roadmap', label: 'Street' },
                { id: 'hybrid', label: 'Hybrid' },
                { id: 'satellite', label: 'Satellite' },
                { id: 'terrain', label: 'Terrain' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMapType(opt.id)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                  mapType === opt.id
                    ? 'bg-white dark:bg-[#22252B] text-[#17191C] dark:text-white shadow-xs'
                    : 'text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
                }`}
              >
                {opt.id === 'hybrid' && <Layers className="w-3 h-3" />}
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

          {!compact && (
            <>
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
                onClick={() => setShowBicycling((v) => !v)}
                aria-pressed={showBicycling}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors ${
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
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors ${
                  tilt45
                    ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                    : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#525866] dark:text-[#A1A5AE]'
                }`}
              >
                <Compass className="w-3 h-3" />
                <span>3D Tilt</span>
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFitNonce((n) => n + 1)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)]"
          >
            <Crosshair className="w-3 h-3 text-[var(--accent)]" />
            <span>Fit Route</span>
          </button>
          <button
            type="button"
            onClick={() => setExpandedStudio((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)]"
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

      {/* Interactive Stop Quick-Jump Strip */}
      {stops.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => {
              setOpenStopKey(null);
              setFocusRequest({
                lat: safeDepot.lat,
                lng: safeDepot.lng,
                zoom: 16,
                seq: ++focusSeqRef.current,
              });
            }}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-[#17191C] text-white"
          >
            <span>HQ</span>
            <span className="opacity-80">{depot.label || 'Depot'}</span>
          </button>
          {stops.map((st) => {
            const key = `${st.shopId}-${st.stopIndex}`;
            const selected = openStopKey === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => focusStop(st)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                  selected
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]'
                    : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)]'
                }`}
              >
                <span className="font-mono-num">#{st.stopIndex}</span>
                <span className="truncate max-w-[130px]">{st.shopName}</span>
              </button>
            );
          })}
        </div>
      )}

      <div
        data-lenis-prevent
        className={`${
          isFullscreen ? 'flex-1 min-h-[420px]' : `${heightClass} min-h-[300px]`
        } w-full rounded-2xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] isolate relative bg-[#EEF1F5] dark:bg-[#15171C]`}
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={safeDepot}
          defaultZoom={13}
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
          onClick={() => setOpenStopKey(null)}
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
            bicycling={showBicycling}
          />

          <AdvancedMarker position={safeDepot} title={depot.label || 'Wholesale Depot'}>
            <Pin background="#17191C" glyphColor="#FFFFFF" borderColor="#17191C" glyphText="HQ" />
          </AdvancedMarker>

          {stops.map((stop) => {
            const key = `${stop.shopId}-${stop.stopIndex}`;
            return (
              <RouteStopMarkerWithInfo
                key={key}
                stop={stop}
                depot={safeDepot}
                accentColor={resolvedAccent}
                isOpen={openStopKey === key}
                onOpen={() => setOpenStopKey(key)}
                onClose={() => setOpenStopKey(null)}
              />
            );
          })}

          <LiveRoutesPolyline
            depot={safeDepot}
            stops={stops}
            accentColor={resolvedAccent}
            onComputed={handleRouteComputed}
          />
        </GoogleMap>

        {/* Left-Side Zoom & Street View Controls */}
        <div className="absolute top-3 left-3 z-30 flex flex-col gap-1.5">
          <div className="flex flex-col rounded-xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md shadow-sm">
            <button
              type="button"
              onClick={() => {
                const m = mapRef.current;
                if (m) m.setZoom(Math.min(21, (m.getZoom() ?? 13) + 1));
              }}
              aria-label="Zoom in route map"
              className="p-2 text-[#17191C] dark:text-[#F5F5F5] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] border-b border-[#E9EBEF] dark:border-[#30333A]"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                const m = mapRef.current;
                if (m) m.setZoom(Math.max(3, (m.getZoom() ?? 13) - 1));
              }}
              aria-label="Zoom out route map"
              className="p-2 text-[#17191C] dark:text-[#F5F5F5] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
          </div>
          <a
            href={buildGoogleMapsStreetViewUrl(streetViewTarget.lat, streetViewTarget.lng)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open Street View on route"
            title="Open Street View in Google Maps"
            className="p-2 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md shadow-sm text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)] inline-flex items-center justify-center"
          >
            <Eye className="w-3.5 h-3.5 text-[var(--accent)]" />
          </a>
        </div>

        {/* Bottom Route Telemetry Pill */}
        <div className="pointer-events-none absolute bottom-8 left-3 right-14 z-30 flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md border border-[#E9EBEF] dark:border-[#30333A] shadow-sm text-[11px]">
            <RouteIcon className="w-3 h-3 text-[var(--accent)] shrink-0" />
            <span className="font-mono-num font-semibold text-[#17191C] dark:text-[#F5F5F5]">
              {stops.length} stop{stops.length === 1 ? '' : 's'}
            </span>
            {routeSummary && (
              <span className="font-mono-num text-[#525866] dark:text-[#A1A5AE]">
                · {routeSummary.distanceKm} km · ~{routeSummary.durationMin} min driving
              </span>
            )}
            <span className="text-[#858B95] hidden sm:inline">
              · Z{Math.round(activeZoom)} {describeZoomLevel(activeZoom)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {!expandedStudio ? (
        renderRouteBody(false)
      ) : (
        <div className="rounded-2xl border border-dashed border-[var(--accent)]/50 bg-[#F7F8FA] dark:bg-[#14161B] p-6 text-center space-y-2">
          <div className="text-xs font-semibold text-[#17191C] dark:text-[#F5F5F5]">
            {title} is open in fullscreen view
          </div>
          <button
            type="button"
            onClick={() => setExpandedStudio(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            <span>Return to inline map</span>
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
                <div>
                  <h3 className="text-sm sm:text-base font-semibold tracking-tight">{title}</h3>
                  <p className="text-xs text-[#858B95]">
                    Inspect multi-stop driving corridor, live traffic, Street View gates, and Google Maps directions.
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
              <div className="flex-1 min-h-0">{renderRouteBody(true)}</div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

