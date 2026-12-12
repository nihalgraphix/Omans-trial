import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { MapPin, Navigation, Search, AlertCircle } from 'lucide-react';
import type { DeliveryStop } from '../../types';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';
const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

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
  lat: number;
  lng: number;
}

function PlacesSearchInput({
  initialValue,
  onSelect,
}: {
  initialValue: string;
  onSelect: (result: AutocompleteResult) => void;
}) {
  const placesLib = useMapsLibrary('places');
  const [queryText, setQueryText] = useState(initialValue);
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedRef = useRef<string | null>(initialValue.trim());

  useEffect(() => {
    setQueryText(initialValue);
    lastFetchedRef.current = initialValue.trim();
  }, [initialValue]);

  const trimmed = queryText.trim();

  useEffect(() => {
    if (!placesLib) return;
    if (trimmed.length < 3) {
      setSuggestions([]);
      setError(null);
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
      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
      })
        .then((res) => {
          if (cancelled) return;
          setSuggestions(res.suggestions ?? []);
          setLoading(false);
        })
        .catch((err) => {
          if (cancelled) return;
          checkQuotaError(err);
          setSuggestions([]);
          setLoading(false);
          setError('Address suggestions unavailable. You can click directly on the map.');
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, trimmed]);

  const handleChoose = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!suggestion.placePrediction) return;
      const place = suggestion.placePrediction.toPlace();
      try {
        await place.fetchFields({ fields: ['formattedAddress', 'location', 'displayName'] });
        const loc = place.location;
        if (loc) {
          const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
          const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
          const formatted =
            place.formattedAddress ||
            suggestion.placePrediction.text.text ||
            `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
          setQueryText(formatted);
          setSuggestions([]);
          sessionTokenRef.current = null;
          lastFetchedRef.current = formatted;
          onSelect({ formattedAddress: formatted, lat, lng });
        }
      } catch (err) {
        checkQuotaError(err);
        setError('Could not load coordinates for selected place.');
      }
    },
    [onSelect]
  );

  return (
    <div className="relative">
      <div className="relative">
        <Search className="w-4 h-4 text-[#858B95] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          placeholder="Search street address or area..."
          aria-label="Search delivery address"
          className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
        />
      </div>
      {loading && (
        <p className="text-xs text-[#858B95] mt-1">Searching places...</p>
      )}
      {error && (
        <p className="text-xs text-amber-600 dark:text-amber-400 mt-1 flex items-center gap-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          {error}
        </p>
      )}
      {suggestions.length > 0 && (
        <ul className="absolute z-30 mt-1 w-full rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] shadow-xl overflow-hidden max-h-56 overflow-y-auto">
          {suggestions.map((s) => {
            const pred = s.placePrediction;
            if (!pred) return null;
            return (
              <li key={pred.placeId || pred.text.text}>
                <button
                  type="button"
                  onClick={() => void handleChoose(s)}
                  className="w-full text-left px-3.5 py-2.5 text-sm hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] flex items-start gap-2.5 transition-colors"
                >
                  <MapPin className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
                  <span className="truncate">{pred.text.text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function DeliveryLocationPicker({
  lat,
  lng,
  address,
  onChange,
}: {
  lat: number;
  lng: number;
  address: string;
  onChange: (next: { lat: number; lng: number; address: string }) => void;
}) {
  const [center, setCenter] = useState({ lat, lng });

  useEffect(() => {
    setCenter({ lat, lng });
  }, [lat, lng]);

  if (!MAPS_API_KEY) {
    return (
      <div className="rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] p-4 space-y-3 bg-[#F7F8FA] dark:bg-[#101114]">
        <p className="text-xs text-[#858B95]">
          Google Maps API key not detected in environment. Enter formatted delivery address and coordinates manually:
        </p>
        <input
          type="text"
          value={address}
          onChange={(e) => onChange({ lat, lng, address: e.target.value })}
          placeholder="Full delivery address"
          className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
        />
        <div className="grid grid-cols-2 gap-3">
          <input
            type="number"
            step="0.0001"
            value={lat}
            onChange={(e) => onChange({ lat: Number(e.target.value), lng, address })}
            aria-label="Latitude"
            className="px-3 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num"
          />
          <input
            type="number"
            step="0.0001"
            value={lng}
            onChange={(e) => onChange({ lat, lng: Number(e.target.value), address })}
            aria-label="Longitude"
            className="px-3 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] font-mono-num"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <PlacesSearchInput
        initialValue={address}
        onSelect={(res) => {
          setCenter({ lat: res.lat, lng: res.lng });
          onChange({ lat: res.lat, lng: res.lng, address: res.formattedAddress });
        }}
      />
      <div className="h-64 w-full rounded-2xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A]">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={center}
          center={center}
          defaultZoom={14}
          gestureHandling="greedy"
          disableDefaultUI={false}
          internalUsageAttributionIds={ATTRIBUTION_IDS}
          onClick={(ev) => {
            const pos = ev.detail.latLng;
            if (!pos) return;
            setCenter({ lat: pos.lat, lng: pos.lng });
            onChange({
              lat: Number(pos.lat.toFixed(6)),
              lng: Number(pos.lng.toFixed(6)),
              address: address || `${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}`,
            });
          }}
        >
          <AdvancedMarker
            position={{ lat, lng }}
            draggable
            onDragEnd={(ev) => {
              const pos = ev.latLng;
              if (!pos) return;
              const newLat = Number(pos.lat().toFixed(6));
              const newLng = Number(pos.lng().toFixed(6));
              setCenter({ lat: newLat, lng: newLng });
              onChange({
                lat: newLat,
                lng: newLng,
                address: address || `${newLat}, ${newLng}`,
              });
            }}
          >
            <Pin background="#2563EB" glyphColor="#FFFFFF" borderColor="#1D4ED8" />
          </AdvancedMarker>
        </GoogleMap>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#858B95]">
        <span>Drag pin or click map to set exact delivery gate.</span>
        <span className="font-mono-num">
          {lat.toFixed(5)}, {lng.toFixed(5)}
        </span>
      </div>
    </div>
  );
}

function LiveRoutesPolyline({
  depot,
  stops,
  onComputed,
}: {
  depot: { lat: number; lng: number };
  stops: DeliveryStop[];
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
        newLines.forEach((line: google.maps.Polyline) => {
          line.setOptions({ strokeColor: '#2563EB', strokeWeight: 5, strokeOpacity: 0.85 });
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
  }, [routesLib, map, depotKey, stopsKey, depot.lat, depot.lng, stops]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

export function DeliveryRouteMap({
  depot,
  stops,
  onRouteMetrics,
}: {
  depot: { lat: number; lng: number; label?: string };
  stops: DeliveryStop[];
  onRouteMetrics?: (info: { distanceKm: number; durationMin: number }) => void;
}) {
  if (!MAPS_API_KEY) {
    return (
      <div className="h-[380px] rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114] flex flex-col items-center justify-center p-6 text-center gap-2">
        <Navigation className="w-7 h-7 text-[var(--accent)]" />
        <p className="text-sm font-medium">Interactive Route Map</p>
        <p className="text-xs text-[#858B95] max-w-md">
          Depot ({depot.lat.toFixed(4)}, {depot.lng.toFixed(4)}) with {stops.length} delivery stops configured.
        </p>
      </div>
    );
  }

  return (
    <div className="h-[380px] w-full rounded-2xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A]">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        defaultCenter={{ lat: depot.lat, lng: depot.lng }}
        defaultZoom={12}
        gestureHandling="greedy"
        internalUsageAttributionIds={ATTRIBUTION_IDS}
      >
        <AdvancedMarker position={{ lat: depot.lat, lng: depot.lng }} title={depot.label || 'Wholesale Depot'}>
          <Pin background="#17191C" glyphColor="#FFFFFF" borderColor="#17191C" glyphText="HQ" />
        </AdvancedMarker>
        {stops.map((stop) => (
          <AdvancedMarker
            key={`${stop.shopId}-${stop.stopIndex}`}
            position={{ lat: stop.lat, lng: stop.lng }}
            title={`Stop ${stop.stopIndex}: ${stop.shopName}`}
          >
            <Pin
              background={stop.status === 'delivered' ? '#16A34A' : '#2563EB'}
              glyphColor="#FFFFFF"
              borderColor="#FFFFFF"
              glyphText={String(stop.stopIndex)}
            />
          </AdvancedMarker>
        ))}
        <LiveRoutesPolyline depot={depot} stops={stops} onComputed={onRouteMetrics} />
      </GoogleMap>
    </div>
  );
}
