import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  Building2,
  Car,
  Crosshair,
  ExternalLink,
  Hand,
  Layers,
  Loader2,
  LocateFixed,
  MapPin,
  Minus,
  Navigation,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { DeliveryStop } from '../../types';
import {
  buildGoogleMapsPinUrl,
  coordsChangedSignificantly,
  formatCoordinatePair,
  parseCoordinateSearchQuery,
  resolveAddressAfterPinMove,
  sanitizeCoordinates,
} from '../../utils/mapLocation';
import { getContrastingForeground, getDocumentAccentColor, normalizeHexColor } from '../../utils/themeColor';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';
const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

type DetailedMapType = 'roadmap' | 'hybrid' | 'terrain';

function checkQuotaError(err: unknown) {
  const text = err instanceof Error ? err.message : String(err);
  if (
    text.includes('429') ||
    text.includes('RESOURCE_EXHAUSTED') ||
    text.includes('OVER_QUERY_LIMIT') ||
    text.includes('QuotaExceeded')
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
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
 * Real-time Google Maps TrafficLayer managed safely in a useRef.
 */
function GoogleTrafficLayerOverlay({ visible }: { visible: boolean }) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const layerRef = useRef<google.maps.TrafficLayer | null>(null);

  useEffect(() => {
    if (!map || !mapsLib) return;
    if (!layerRef.current) {
      layerRef.current = new mapsLib.TrafficLayer();
    }
    layerRef.current.setMap(visible ? map : null);
    return () => {
      layerRef.current?.setMap(null);
    };
  }, [map, mapsLib, visible]);

  return null;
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
          className="w-full pl-10 pr-9 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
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
  onMapReady,
}: {
  cameraRequest: { lat: number; lng: number; zoom?: number; seq: number } | null;
  onMapReady: (map: google.maps.Map | null) => void;
}) {
  const map = useMap();

  useEffect(() => {
    onMapReady(map);
    return () => onMapReady(null);
  }, [map, onMapReady]);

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
}) {
  const safeCoords = sanitizeCoordinates(lat, lng);
  const [locatingFallback, setLocatingFallback] = useState(false);
  const [geoErrorFallback, setGeoErrorFallback] = useState<string | null>(null);

  if (!MAPS_API_KEY) {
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

    return (
      <div className="rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] p-4 space-y-3 bg-[#F7F8FA] dark:bg-[#101114]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[#858B95]">
            Google Maps API key is required to display the detailed interactive map. Use GPS or enter coordinates below:
          </p>
          <button
            type="button"
            onClick={handleFallbackGps}
            disabled={locatingFallback}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
          >
            <LocateFixed className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>{locatingFallback ? 'Locating...' : 'Use GPS'}</span>
          </button>
        </div>
        {geoErrorFallback && <p className="text-xs text-amber-600 dark:text-amber-400">{geoErrorFallback}</p>}
        <input
          type="text"
          value={address}
          onChange={(e) => onChange({ lat: safeCoords.lat, lng: safeCoords.lng, address: e.target.value })}
          placeholder="Full delivery address, building & landmark"
          className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
        />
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
}) {
  const placesLib = useMapsLibrary('places');
  const safeCoords = sanitizeCoordinates(lat, lng);
  const [initialCenter] = useState(safeCoords);
  const [mapType, setMapType] = useState<DetailedMapType>('roadmap');
  const [showTraffic, setShowTraffic] = useState(false);
  const [interactionMode, setInteractionMode] = useState<'drag-map' | 'drag-pin'>('drag-map');
  const [isDraggingMap, setIsDraggingMap] = useState(false);
  const [locating, setLocating] = useState(false);
  const [identifyingSpot, setIdentifyingSpot] = useState(false);
  const [nearbyPlaces, setNearbyPlaces] = useState<NearbyPlaceOption[]>([]);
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

  const triggerPan = useCallback((nextLat: number, nextLng: number, zoom?: number) => {
    const clean = sanitizeCoordinates(nextLat, nextLng);
    programmaticPanRef.current = true;
    seqRef.current += 1;
    setCameraRequest({ lat: clean.lat, lng: clean.lng, zoom, seq: seqRef.current });
  }, []);

  // Pan smoothly when external props change (e.g., manual lat/lng edit or switching selected shop)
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

  /**
   * Clicking any shop, building, or landmark POI icon on Google Maps fetches its
   * real Google Maps name, formatted address, and exact entrance coordinates.
   */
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

  /**
   * On-demand Google Maps Places API (New) Nearby Search at the pinned coordinates
   * so users can snap to the exact shop/building address after dragging the map.
   */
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
          radius: 80,
        },
        maxResultCount: 4,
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
        setGeoError('No named landmarks found within 80 m. You can edit the delivery address manually below.');
      } else if (list.length === 1) {
        const only = list[0];
        const full = only.formattedAddress.toLowerCase().includes(only.displayName.toLowerCase())
          ? only.formattedAddress
          : `${only.displayName}, ${only.formattedAddress}`;
        setSelectedPlaceName(only.displayName);
        setNearbyPlaces([]);
        triggerPan(only.lat, only.lng, 18);
        emitLocation(only.lat, only.lng, full);
      } else {
        setNearbyPlaces(list);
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

  const handleMapReady = useCallback((map: google.maps.Map | null) => {
    mapRef.current = map;
  }, []);

  return (
    <div className="space-y-2.5">
      {/* Search + Quick Actions Bar */}
      <div className={`flex flex-col ${compact ? '' : 'sm:flex-row sm:items-center'} items-stretch gap-2`}>
        <PlacesSearchInput
          initialValue={address}
          biasCenter={safeCoords}
          onSelect={(res) => {
            setSelectedPlaceName(res.displayName || null);
            setNearbyPlaces([]);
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
            title="Detect nearest shop or building on Google Maps at this pin"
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
            onClick={() => setShowTraffic((v) => !v)}
            aria-pressed={showTraffic}
            title="Toggle live Google Maps traffic"
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 min-h-[40px] rounded-xl text-xs font-medium border transition-colors whitespace-nowrap ${
              showTraffic
                ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#525866] dark:text-[#A1A5AE] hover:border-[var(--accent)]'
            }`}
          >
            <Car className="w-3.5 h-3.5" />
            <span>Traffic</span>
          </button>
        </div>
      </div>

      {/* Detailed Map Type Tabs + Interaction Mode */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 rounded-xl bg-[#F7F8FA] dark:bg-[#15171C] p-1 border border-[#E9EBEF] dark:border-[#30333A]">
          {(
            [
              { id: 'roadmap', label: 'Map' },
              { id: 'hybrid', label: 'Satellite + Labels' },
              { id: 'terrain', label: 'Terrain' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMapType(opt.id)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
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

        <div className="inline-flex items-center gap-1 rounded-xl bg-[#F7F8FA] dark:bg-[#15171C] p-1 border border-[#E9EBEF] dark:border-[#30333A]">
          <button
            type="button"
            onClick={() => setInteractionMode('drag-map')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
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
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
              interactionMode === 'drag-pin'
                ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                : 'text-[#525866] dark:text-[#A1A5AE] hover:text-[#17191C] dark:hover:text-white'
            }`}
          >
            <MapPin className="w-3 h-3" />
            <span>Drag Pin</span>
          </button>
        </div>
      </div>

      {geoError && (
        <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{geoError}</span>
        </p>
      )}

      {/* Detailed Google Maps Container */}
      <div
        data-lenis-prevent
        className={`${heightClass} min-h-[260px] w-full rounded-2xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] relative isolate bg-[#EEF1F5] dark:bg-[#15171C]`}
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={initialCenter}
          defaultZoom={17}
          mapTypeId={mapType}
          gestureHandling="greedy"
          clickableIcons={true}
          mapTypeControl={false}
          zoomControl={false}
          streetViewControl={true}
          fullscreenControl={true}
          scaleControl={true}
          rotateControl={true}
          internalUsageAttributionIds={ATTRIBUTION_IDS}
          onDragstart={() => {
            programmaticPanRef.current = false;
            setIsDraggingMap(true);
            setNearbyPlaces([]);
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
            triggerPan(clean.lat, clean.lng);
            emitLocation(clean.lat, clean.lng);
          }}
        >
          <GoogleMapCameraBridge cameraRequest={cameraRequest} onMapReady={handleMapReady} />
          <GoogleTrafficLayerOverlay visible={showTraffic} />

          {depotCoords && (
            <AdvancedMarker
              position={sanitizeCoordinates(depotCoords.lat, depotCoords.lng)}
              title={depotCoords.label || 'Central Depot'}
            >
              <Pin background="#17191C" glyphColor="#FFFFFF" borderColor="#FFFFFF" glyphText="HQ" />
            </AdvancedMarker>
          )}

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

        {/* Left-Side Zoom & Recenter Controls (keeps right side clear for Google Fullscreen & Street View Pegman) */}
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
            title="Recenter on pin (street detail)"
            className="p-2 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md shadow-sm text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)]"
          >
            <Crosshair className="w-3.5 h-3.5 text-[var(--accent)]" />
          </button>
        </div>

        {/* Bottom Floating Coordinate Readout */}
        {!compact && (
          <div className="pointer-events-none absolute bottom-7 left-3 z-30">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md border border-[#E9EBEF] dark:border-[#30333A] shadow-sm text-[11px]">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: accentColor }} />
              <span className="font-mono-num font-semibold text-[#17191C] dark:text-[#F5F5F5]">
                {formatCoordinatePair(safeCoords.lat, safeCoords.lng, 5)}
              </span>
              {selectedPlaceName && (
                <span className="text-[#525866] dark:text-[#A1A5AE] truncate max-w-[180px]">
                  · {selectedPlaceName}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Nearby Google Maps Places Picker (from Identify Spot) */}
      {nearbyPlaces.length > 0 && (
        <div className="rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#858B95] px-1">
            <span>Select exact Google Maps landmark near your pin:</span>
            <button
              type="button"
              onClick={() => setNearbyPlaces([])}
              className="text-[#858B95] hover:text-[#17191C] dark:hover:text-white"
            >
              Dismiss
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {nearbyPlaces.map((np) => (
              <button
                key={np.id}
                type="button"
                onClick={() => {
                  const full = np.formattedAddress.toLowerCase().includes(np.displayName.toLowerCase())
                    ? np.formattedAddress
                    : `${np.displayName}, ${np.formattedAddress}`;
                  setSelectedPlaceName(np.displayName);
                  setNearbyPlaces([]);
                  triggerPan(np.lat, np.lng, 18);
                  emitLocation(np.lat, np.lng, full);
                }}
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
            ? 'Drag Google Maps, tap any shop icon or road, drop Street View, or click Identify Spot.'
            : 'Drag the pin marker directly, tap any shop icon, or search Google Maps above.'}
        </span>
        <div className="flex items-center gap-3 shrink-0">
          <span className="font-mono-num text-[#17191C] dark:text-[#F5F5F5]">
            {formatCoordinatePair(safeCoords.lat, safeCoords.lng, 5)}
          </span>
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
  accentColor,
  isOpen,
  onOpen,
  onClose,
}: {
  stop: DeliveryStop;
  accentColor: string;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const safePos = sanitizeCoordinates(stop.lat, stop.lng);
  const pinColor = stop.status === 'delivered' ? '#16A34A' : accentColor;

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
        />
      </AdvancedMarker>
      {isOpen && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose} maxWidth={260}>
          <div className="p-1 space-y-1.5 text-[#17191C]">
            <div className="text-xs font-bold">
              Stop #{stop.stopIndex} · {stop.shopName}
            </div>
            {stop.address && <div className="text-[11px] text-[#525866] leading-snug">{stop.address}</div>}
            <div className="text-[11px] font-mono-num text-[#525866]">
              {formatCoordinatePair(safePos.lat, safePos.lng, 5)} · {stop.orderIds.length} order
              {stop.orderIds.length === 1 ? '' : 's'}
            </div>
            <a
              href={buildGoogleMapsPinUrl(safePos.lat, safePos.lng)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline pt-0.5"
            >
              <span>Navigate in Google Maps</span>
              <ExternalLink className="w-3 h-3" />
            </a>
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
  onRouteMetrics,
}: {
  depot: { lat: number; lng: number; label?: string };
  stops: DeliveryStop[];
  accentColor?: string;
  onRouteMetrics?: (info: { distanceKm: number; durationMin: number }) => void;
}) {
  const resolvedAccent = normalizeHexColor(accentColor || getDocumentAccentColor());
  const [mapType, setMapType] = useState<DetailedMapType>('roadmap');
  const [showTraffic, setShowTraffic] = useState(true);
  const [openStopKey, setOpenStopKey] = useState<string | null>(null);
  const safeDepot = sanitizeCoordinates(depot.lat, depot.lng);

  if (!MAPS_API_KEY) {
    return (
      <div className="h-[380px] rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114] flex flex-col items-center justify-center p-6 text-center gap-2">
        <Navigation className="w-7 h-7 text-[var(--accent)]" />
        <p className="text-sm font-medium">Detailed Google Maps Route View</p>
        <p className="text-xs text-[#858B95] max-w-md">
          Depot ({formatCoordinatePair(safeDepot.lat, safeDepot.lng, 4)}) with {stops.length} delivery stop
          {stops.length === 1 ? '' : 's'} configured.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 rounded-xl bg-[#F7F8FA] dark:bg-[#15171C] p-1 border border-[#E9EBEF] dark:border-[#30333A]">
          {(
            [
              { id: 'roadmap', label: 'Map' },
              { id: 'hybrid', label: 'Satellite + Labels' },
              { id: 'terrain', label: 'Terrain' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMapType(opt.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                mapType === opt.id
                  ? 'bg-white dark:bg-[#22252B] text-[#17191C] dark:text-white shadow-xs'
                  : 'text-[#858B95] hover:text-[#17191C] dark:hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setShowTraffic((v) => !v)}
          aria-pressed={showTraffic}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
            showTraffic
              ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
              : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#525866] dark:text-[#A1A5AE]'
          }`}
        >
          <Car className="w-3.5 h-3.5" />
          <span>{showTraffic ? 'Live Traffic On' : 'Live Traffic Off'}</span>
        </button>
      </div>

      <div
        data-lenis-prevent
        className="h-[420px] w-full rounded-2xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] isolate relative"
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={safeDepot}
          defaultZoom={13}
          mapTypeId={mapType}
          gestureHandling="greedy"
          clickableIcons={true}
          mapTypeControl={false}
          streetViewControl={true}
          fullscreenControl={true}
          scaleControl={true}
          internalUsageAttributionIds={ATTRIBUTION_IDS}
          onClick={() => setOpenStopKey(null)}
        >
          <GoogleTrafficLayerOverlay visible={showTraffic} />

          <AdvancedMarker position={safeDepot} title={depot.label || 'Wholesale Depot'}>
            <Pin background="#17191C" glyphColor="#FFFFFF" borderColor="#17191C" glyphText="HQ" />
          </AdvancedMarker>

          {stops.map((stop) => {
            const key = `${stop.shopId}-${stop.stopIndex}`;
            return (
              <RouteStopMarkerWithInfo
                key={key}
                stop={stop}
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
            onComputed={onRouteMetrics}
          />
        </GoogleMap>
      </div>
    </div>
  );
}
