import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  MapPin,
  Navigation,
  Search,
  AlertCircle,
  LocateFixed,
  Layers,
  ExternalLink,
} from 'lucide-react';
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
    <div className="relative flex-1 min-w-0">
      <div className="relative">
        <Search className="w-4 h-4 text-[#858B95] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          placeholder="Search street address, landmark, or area..."
          aria-label="Search delivery address"
          className="w-full pl-10 pr-4 py-2.5 min-h-[42px] text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
        />
      </div>
      {loading && <p className="text-xs text-[#858B95] mt-1">Searching places...</p>}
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
  heightClass = 'h-64',
  accentColor = '#2563EB',
  depotCoords,
  pinLabel = 'Shop',
}: {
  lat: number;
  lng: number;
  address: string;
  onChange: (next: { lat: number; lng: number; address: string }) => void;
  heightClass?: string;
  accentColor?: string;
  depotCoords?: { lat: number; lng: number; label?: string };
  pinLabel?: string;
}) {
  const [center, setCenter] = useState({ lat, lng });
  const [mapType, setMapType] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  useEffect(() => {
    setCenter({ lat, lng });
  }, [lat, lng]);

  const handleUseCurrentGps = () => {
    setGeoError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Browser geolocation is unavailable on this device.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        setCenter({ lat: nextLat, lng: nextLng });
        onChange({
          lat: nextLat,
          lng: nextLng,
          address: address || `GPS Pin (${nextLat.toFixed(5)}, ${nextLng.toFixed(5)})`,
        });
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setGeoError(
          err.code === err.PERMISSION_DENIED
            ? 'Location access denied. Allow browser location permission or drop the pin manually on the map.'
            : 'Unable to determine your GPS location right now. Click on the map to place the pin.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  if (!MAPS_API_KEY) {
    return (
      <div className="rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] p-4 space-y-3 bg-[#F7F8FA] dark:bg-[#101114]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[#858B95]">
            Google Maps interactive preview unavailable in this build. Use GPS or enter delivery address and coordinates directly:
          </p>
          <button
            type="button"
            onClick={handleUseCurrentGps}
            disabled={locating}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] transition-colors"
          >
            <LocateFixed className="w-3.5 h-3.5 text-[var(--accent)]" />
            {locating ? 'Locating...' : 'Use Current GPS'}
          </button>
        </div>
        {geoError && <p className="text-xs text-amber-600 dark:text-amber-400">{geoError}</p>}
        <input
          type="text"
          value={address}
          onChange={(e) => onChange({ lat, lng, address: e.target.value })}
          placeholder="Full delivery address, building & landmark"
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
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <PlacesSearchInput
          initialValue={address}
          onSelect={(res) => {
            setCenter({ lat: res.lat, lng: res.lng });
            onChange({ lat: res.lat, lng: res.lng, address: res.formattedAddress });
          }}
        />
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleUseCurrentGps}
            disabled={locating}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[42px] rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] transition-colors whitespace-nowrap"
          >
            <LocateFixed className={`w-3.5 h-3.5 text-[var(--accent)] ${locating ? 'animate-pulse' : ''}`} />
            <span>{locating ? 'Locating...' : 'Use GPS'}</span>
          </button>
          <button
            type="button"
            onClick={() => setMapType((t) => (t === 'roadmap' ? 'hybrid' : 'roadmap'))}
            aria-label={`Switch map view to ${mapType === 'roadmap' ? 'satellite' : 'roadmap'}`}
            className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[42px] rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] transition-colors whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5 text-[#858B95]" />
            <span>{mapType === 'roadmap' ? 'Satellite' : 'Map'}</span>
          </button>
        </div>
      </div>

      {geoError && (
        <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{geoError}</span>
        </p>
      )}

      <div className={`${heightClass} w-full rounded-2xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] relative`}>
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={center}
          center={center}
          defaultZoom={15}
          mapTypeId={mapType}
          gestureHandling="greedy"
          disableDefaultUI={false}
          internalUsageAttributionIds={ATTRIBUTION_IDS}
          onClick={(ev) => {
            const pos = ev.detail.latLng;
            if (!pos) return;
            const nextLat = Number(pos.lat.toFixed(6));
            const nextLng = Number(pos.lng.toFixed(6));
            setCenter({ lat: nextLat, lng: nextLng });
            onChange({
              lat: nextLat,
              lng: nextLng,
              address: address || `${nextLat.toFixed(5)}, ${nextLng.toFixed(5)}`,
            });
          }}
        >
          {depotCoords && (
            <AdvancedMarker
              position={{ lat: depotCoords.lat, lng: depotCoords.lng }}
              title={depotCoords.label || 'OMANS Central Depot'}
            >
              <Pin background="#17191C" glyphColor="#FFFFFF" borderColor="#FFFFFF" glyphText="HQ" />
            </AdvancedMarker>
          )}
          <AdvancedMarker
            position={{ lat, lng }}
            title={pinLabel}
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
            <Pin background={accentColor} glyphColor="#FFFFFF" borderColor="#FFFFFF" />
          </AdvancedMarker>
        </GoogleMap>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#858B95]">
        <span>Drag the pin, tap anywhere on the map, or tap Use GPS to mark your exact unloading gate.</span>
        <div className="flex items-center gap-3">
          <span className="font-mono-num text-[#17191C] dark:text-[#F5F5F5]">
            {lat.toFixed(5)}, {lng.toFixed(5)}
          </span>
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
          >
            <span>Verify Pin</span>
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
