import React, { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertCircle,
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

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  name?: string;
}

function createPinIcon(color: string, label?: string, isHq = false) {
  const safeColor = color || '#2563EB';
  const badgeText = isHq ? 'HQ' : label ? label.slice(0, 2).toUpperCase() : '';
  return L.divIcon({
    className: 'verve-leaflet-pin',
    html: isHq
      ? `<div style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9999px;background:#17191C;color:#FFFFFF;border:2.5px solid #FFFFFF;font-size:10px;font-weight:700;box-shadow:0 4px 12px rgba(0,0,0,0.28);transform:translate(-50%,-50%);">${badgeText}</div>`
      : `<div style="position:relative;display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
           <div style="width:32px;height:32px;border-radius:9999px 9999px 9999px 0;transform:rotate(-45deg);background:${safeColor};border:2.5px solid #FFFFFF;box-shadow:0 6px 16px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;">
             <div style="width:10px;height:10px;border-radius:9999px;background:#FFFFFF;transform:rotate(45deg);"></div>
           </div>
           <div style="width:8px;height:3px;border-radius:9999px;background:rgba(0,0,0,0.28);margin-top:2px;"></div>
         </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function createStopNumberIcon(stopIndex: number, delivered: boolean) {
  const bg = delivered ? '#16A34A' : '#2563EB';
  return L.divIcon({
    className: 'verve-leaflet-stop-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:${bg};color:#FFFFFF;border:2px solid #FFFFFF;font-size:11px;font-weight:700;box-shadow:0 4px 12px rgba(0,0,0,0.25);transform:translate(-50%,-50%);">${stopIndex}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

export function OpenMapLocationPicker({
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
  const [queryText, setQueryText] = useState(address);
  const [suggestions, setSuggestions] = useState<NominatimResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [mapType, setMapType] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [interactionMode, setInteractionMode] = useState<'drag-map' | 'drag-pin'>('drag-map');
  const [isDraggingMap, setIsDraggingMap] = useState(false);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const pinMarkerRef = useRef<L.Marker | null>(null);
  const depotMarkerRef = useRef<L.Marker | null>(null);
  const searchWrapperRef = useRef<HTMLDivElement | null>(null);

  const onChangeRef = useRef(onChange);
  const addressRef = useRef(address);
  const interactionModeRef = useRef(interactionMode);
  const programmaticMoveRef = useRef(false);
  const lastEmittedCoordsRef = useRef(safeCoords);
  const reverseAbortRef = useRef<AbortController | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const lastSearchedQueryRef = useRef<string>(address.trim());

  useEffect(() => {
    onChangeRef.current = onChange;
    addressRef.current = address;
    interactionModeRef.current = interactionMode;
  }, [onChange, address, interactionMode]);

  useEffect(() => {
    setQueryText(address);
    lastSearchedQueryRef.current = address.trim();
  }, [address]);

  // Close suggestions dropdown on outside click
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (searchWrapperRef.current && !searchWrapperRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  const reverseGeocodeAndEmit = useCallback((nextLat: number, nextLng: number, overrideAddress?: string) => {
    const clean = sanitizeCoordinates(nextLat, nextLng);
    lastEmittedCoordsRef.current = clean;

    if (overrideAddress !== undefined) {
      onChangeRef.current({
        lat: clean.lat,
        lng: clean.lng,
        address: overrideAddress,
      });
      return;
    }

    // Immediately emit updated coordinates so UI feels instant
    const immediateAddress = resolveAddressAfterPinMove(addressRef.current, null, clean.lat, clean.lng);
    onChangeRef.current({
      lat: clean.lat,
      lng: clean.lng,
      address: immediateAddress,
    });

    // Then attempt gentle reverse geocoding to populate readable street address
    if (reverseAbortRef.current) {
      reverseAbortRef.current.abort();
    }
    const controller = new AbortController();
    reverseAbortRef.current = controller;
    setResolvingAddress(true);

    fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(clean.lat)}&lon=${encodeURIComponent(clean.lng)}&zoom=18&addressdetails=1`,
      {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { display_name?: string } | null) => {
        if (controller.signal.aborted) return;
        const resolved = typeof data?.display_name === 'string' ? data.display_name.trim() : '';
        if (resolved) {
          onChangeRef.current({
            lat: clean.lat,
            lng: clean.lng,
            address: resolved,
          });
        }
      })
      .catch(() => {
        // Ignore abort/network errors; coordinates are already saved cleanly
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setResolvingAddress(false);
        }
      });
  }, []);

  // Initialize Leaflet map once
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapInstanceRef.current) return;

    const map = L.map(container, {
      center: [safeCoords.lat, safeCoords.lng],
      zoom: 15,
      zoomControl: false,
      attributionControl: true,
      scrollWheelZoom: true,
      dragging: true,
    });

    map.attributionControl.setPrefix('');

    const roadmapLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    tileLayerRef.current = roadmapLayer;
    mapInstanceRef.current = map;

    const handleMoveStart = () => {
      if (!programmaticMoveRef.current) {
        setIsDraggingMap(true);
      }
    };

    const handleMoveEnd = () => {
      setIsDraggingMap(false);
      if (programmaticMoveRef.current) {
        programmaticMoveRef.current = false;
        return;
      }
      if (interactionModeRef.current === 'drag-map') {
        const c = map.getCenter();
        const next = sanitizeCoordinates(c.lat, c.lng);
        if (coordsChangedSignificantly(next, lastEmittedCoordsRef.current)) {
          reverseGeocodeAndEmit(next.lat, next.lng);
        }
      }
    };

    const handleMapClick = (ev: L.LeafletMouseEvent) => {
      const next = sanitizeCoordinates(ev.latlng.lat, ev.latlng.lng);
      programmaticMoveRef.current = true;
      map.panTo([next.lat, next.lng], { animate: true, duration: 0.35 });
      reverseGeocodeAndEmit(next.lat, next.lng);
    };

    map.on('movestart', handleMoveStart);
    map.on('moveend', handleMoveEnd);
    map.on('click', handleMapClick);

    // Ensure tiles size correctly inside animated modals/drawers
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    resizeObserver.observe(container);
    const settleTimer = window.setTimeout(() => {
      map.invalidateSize({ animate: false });
    }, 240);

    return () => {
      window.clearTimeout(settleTimer);
      resizeObserver.disconnect();
      reverseAbortRef.current?.abort();
      searchAbortRef.current?.abort();
      map.off('movestart', handleMoveStart);
      map.off('moveend', handleMoveEnd);
      map.off('click', handleMapClick);
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      pinMarkerRef.current = null;
      depotMarkerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch Roadmap / Satellite tiles
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const nextLayer =
      mapType === 'hybrid'
        ? L.tileLayer(
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            {
              maxZoom: 19,
              attribution: 'Imagery &copy; Esri',
            }
          )
        : L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap contributors',
          });
    nextLayer.addTo(map);
    tileLayerRef.current = nextLayer;
  }, [mapType]);

  // Sync external lat/lng changes & draggable marker visibility
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (coordsChangedSignificantly(safeCoords, lastEmittedCoordsRef.current)) {
      lastEmittedCoordsRef.current = safeCoords;
      programmaticMoveRef.current = true;
      map.panTo([safeCoords.lat, safeCoords.lng], { animate: true, duration: 0.4 });
    }

    if (interactionMode === 'drag-pin') {
      if (!pinMarkerRef.current) {
        const marker = L.marker([safeCoords.lat, safeCoords.lng], {
          draggable: true,
          title: pinLabel,
          icon: createPinIcon(accentColor, pinLabel, false),
        }).addTo(map);
        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          const next = sanitizeCoordinates(pos.lat, pos.lng);
          programmaticMoveRef.current = true;
          map.panTo([next.lat, next.lng], { animate: true, duration: 0.3 });
          reverseGeocodeAndEmit(next.lat, next.lng);
        });
        pinMarkerRef.current = marker;
      } else {
        pinMarkerRef.current.setLatLng([safeCoords.lat, safeCoords.lng]);
        pinMarkerRef.current.setIcon(createPinIcon(accentColor, pinLabel, false));
      }
    } else if (pinMarkerRef.current) {
      map.removeLayer(pinMarkerRef.current);
      pinMarkerRef.current = null;
    }
  }, [safeCoords.lat, safeCoords.lng, interactionMode, accentColor, pinLabel, reverseGeocodeAndEmit]);

  // Render optional depot HQ reference marker
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (depotMarkerRef.current) {
      map.removeLayer(depotMarkerRef.current);
      depotMarkerRef.current = null;
    }
    if (depotCoords) {
      const safeDepot = sanitizeCoordinates(depotCoords.lat, depotCoords.lng);
      depotMarkerRef.current = L.marker([safeDepot.lat, safeDepot.lng], {
        interactive: false,
        title: depotCoords.label || 'Central Depot',
        icon: createPinIcon('#17191C', 'HQ', true),
      }).addTo(map);
    }
  }, [depotCoords?.lat, depotCoords?.lng, depotCoords?.label]);

  // Debounced place search
  const trimmedQuery = queryText.trim();
  useEffect(() => {
    if (trimmedQuery.length < 3) {
      setSuggestions([]);
      setSearchError(null);
      setSearching(false);
      return;
    }
    if (lastSearchedQueryRef.current === trimmedQuery) return;
    if (parseCoordinateSearchQuery(trimmedQuery)) {
      setSuggestions([]);
      setSearchError(null);
      setSearching(false);
      return;
    }

    const timer = window.setTimeout(() => {
      lastSearchedQueryRef.current = trimmedQuery;
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;
      setSearching(true);
      setSearchError(null);

      fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&addressdetails=1&q=${encodeURIComponent(trimmedQuery)}`,
        {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        }
      )
        .then((res) => {
          if (!res.ok) throw new Error('Search service unavailable');
          return res.json() as Promise<NominatimResult[]>;
        })
        .then((rows) => {
          if (controller.signal.aborted) return;
          setSuggestions(Array.isArray(rows) ? rows : []);
          setSearchOpen(true);
          setActiveIndex(-1);
          setSearching(false);
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          setSearching(false);
          setSearchError(err instanceof Error ? 'Unable to load search results right now. Drag the map to place the pin.' : null);
        });
    }, 340);

    return () => window.clearTimeout(timer);
  }, [trimmedQuery]);

  const jumpToLocation = useCallback(
    (nextLat: number, nextLng: number, nextAddress: string, zoomLevel = 17) => {
      const clean = sanitizeCoordinates(nextLat, nextLng);
      setQueryText(nextAddress);
      lastSearchedQueryRef.current = nextAddress.trim();
      setSuggestions([]);
      setSearchOpen(false);
      setSearchError(null);

      const map = mapInstanceRef.current;
      if (map) {
        programmaticMoveRef.current = true;
        map.setView([clean.lat, clean.lng], zoomLevel, { animate: true });
      }
      reverseGeocodeAndEmit(clean.lat, clean.lng, nextAddress);
    },
    [reverseGeocodeAndEmit]
  );

  const handleSelectSuggestion = (item: NominatimResult) => {
    const parsedLat = Number(item.lat);
    const parsedLng = Number(item.lon);
    jumpToLocation(parsedLat, parsedLng, item.display_name, 17);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (suggestions.length > 0) {
        setSearchOpen(true);
        setActiveIndex((prev) => (prev + 1) % suggestions.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (suggestions.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
      }
    } else if (e.key === 'Escape') {
      setSearchOpen(false);
    } else if (e.key === 'Enter') {
      const parsedCoords = parseCoordinateSearchQuery(queryText);
      if (parsedCoords) {
        e.preventDefault();
        const label = `Pinned Location (${formatCoordinatePair(parsedCoords.lat, parsedCoords.lng, 5)})`;
        jumpToLocation(parsedCoords.lat, parsedCoords.lng, label, 17);
        reverseGeocodeAndEmit(parsedCoords.lat, parsedCoords.lng);
        return;
      }
      if (searchOpen && suggestions.length > 0) {
        e.preventDefault();
        handleSelectSuggestion(suggestions[activeIndex >= 0 ? activeIndex : 0]);
      }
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
        const map = mapInstanceRef.current;
        if (map) {
          programmaticMoveRef.current = true;
          map.setView([clean.lat, clean.lng], 17, { animate: true });
        }
        reverseGeocodeAndEmit(clean.lat, clean.lng);
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setGeoError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Search an address or drag the map to pin your exact spot.'
            : 'Unable to determine GPS position right now. Drag the map to place the pin.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleRecenter = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    programmaticMoveRef.current = true;
    map.setView([safeCoords.lat, safeCoords.lng], Math.max(map.getZoom(), 16), { animate: true });
  };

  const parsedCoordMatch = parseCoordinateSearchQuery(queryText);

  return (
    <div className="space-y-2.5">
      {/* Search + Quick Actions Bar */}
      <div className={`flex flex-col ${compact ? '' : 'sm:flex-row sm:items-center'} items-stretch gap-2`}>
        <div ref={searchWrapperRef} className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-[#858B95] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={queryText}
            onFocus={() => {
              if (suggestions.length > 0) setSearchOpen(true);
            }}
            onChange={(e) => {
              setQueryText(e.target.value);
              setSearchOpen(true);
            }}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search shop, street, area, or paste coordinates / Maps link..."
            aria-label="Search map location"
            className="w-full pl-10 pr-9 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
          />
          {searching ? (
            <Loader2 className="w-4 h-4 text-[var(--accent)] animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
          ) : queryText ? (
            <button
              type="button"
              onClick={() => {
                setQueryText('');
                setSuggestions([]);
                setSearchOpen(false);
                lastSearchedQueryRef.current = '';
              }}
              aria-label="Clear location search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[#858B95] hover:text-[#17191C] dark:hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : null}

          {parsedCoordMatch && searchOpen && (
            <div className="absolute z-40 left-0 right-0 mt-1.5 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] shadow-xl overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  const label = `Pinned Location (${formatCoordinatePair(parsedCoordMatch.lat, parsedCoordMatch.lng, 5)})`;
                  jumpToLocation(parsedCoordMatch.lat, parsedCoordMatch.lng, label, 17);
                  reverseGeocodeAndEmit(parsedCoordMatch.lat, parsedCoordMatch.lng);
                }}
                className="w-full text-left px-3.5 py-2.5 hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] flex items-center gap-2.5 text-xs"
              >
                <Crosshair className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <div className="min-w-0">
                  <div className="font-semibold text-[#17191C] dark:text-[#F5F5F5]">
                    Jump directly to coordinates
                  </div>
                  <div className="text-[11px] font-mono-num text-[#858B95]">
                    {formatCoordinatePair(parsedCoordMatch.lat, parsedCoordMatch.lng, 6)}
                  </div>
                </div>
              </button>
            </div>
          )}

          {searchOpen && !parsedCoordMatch && suggestions.length > 0 && (
            <div
              data-lenis-prevent
              className="absolute z-40 left-0 right-0 mt-1.5 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] shadow-xl overflow-hidden max-h-60 overflow-y-auto"
            >
              {suggestions.map((item, idx) => (
                <button
                  key={item.place_id}
                  type="button"
                  onClick={() => handleSelectSuggestion(item)}
                  className={`w-full text-left px-3.5 py-2.5 flex items-start gap-2.5 transition-colors border-b last:border-b-0 border-[#E9EBEF]/60 dark:border-[#30333A]/60 ${
                    idx === activeIndex
                      ? 'bg-[var(--accent)]/10'
                      : 'hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]'
                  }`}
                >
                  <MapPin className="w-4 h-4 text-[var(--accent)] mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#17191C] dark:text-[#F5F5F5] truncate">
                      {item.name || item.display_name.split(',')[0]}
                    </div>
                    <div className="text-[11px] text-[#858B95] line-clamp-2">{item.display_name}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleUseCurrentGps}
            disabled={locating}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 min-h-[42px] rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] transition-colors whitespace-nowrap"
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

      {(geoError || searchError) && (
        <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{geoError || searchError}</span>
        </p>
      )}

      {/* Interactive Map Container */}
      <div
        data-lenis-prevent
        className={`${heightClass} min-h-[240px] w-full rounded-2xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] relative isolate bg-[#EEF1F5] dark:bg-[#15171C]`}
      >
        <div ref={mapContainerRef} className="w-full h-full z-0" />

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
                {isDraggingMap ? 'Release to pin here' : pinLabel}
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

        {/* Top-Left Mode Switcher */}
        <div className="absolute top-3 left-3 z-30 flex items-center gap-1 rounded-xl bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md p-1 border border-[#E9EBEF] dark:border-[#30333A] shadow-sm">
          <button
            type="button"
            onClick={() => setInteractionMode('drag-map')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
              interactionMode === 'drag-map'
                ? 'bg-[var(--accent)] text-white'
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
                ? 'bg-[var(--accent)] text-white'
                : 'text-[#525866] dark:text-[#A1A5AE] hover:text-[#17191C] dark:hover:text-white'
            }`}
          >
            <MapPin className="w-3 h-3" />
            <span>Drag Pin</span>
          </button>
        </div>

        {/* Right Zoom & Recenter Controls */}
        <div className="absolute top-3 right-3 z-30 flex flex-col gap-1.5">
          <div className="flex flex-col rounded-xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md shadow-sm">
            <button
              type="button"
              onClick={() => mapInstanceRef.current?.zoomIn()}
              aria-label="Zoom in map"
              className="p-2 text-[#17191C] dark:text-[#F5F5F5] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] border-b border-[#E9EBEF] dark:border-[#30333A]"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => mapInstanceRef.current?.zoomOut()}
              aria-label="Zoom out map"
              className="p-2 text-[#17191C] dark:text-[#F5F5F5] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={handleRecenter}
            aria-label="Recenter map on pinned location"
            title="Recenter on pin"
            className="p-2 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md shadow-sm text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)]"
          >
            <Crosshair className="w-3.5 h-3.5 text-[var(--accent)]" />
          </button>
        </div>

        {/* Bottom Floating Coordinate Badge */}
        {!compact && (
          <div className="pointer-events-none absolute bottom-3 left-3 z-30 max-w-[calc(100%-6rem)]">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md border border-[#E9EBEF] dark:border-[#30333A] shadow-sm text-[11px]">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: accentColor }} />
              <span className="font-mono-num font-semibold text-[#17191C] dark:text-[#F5F5F5]">
                {formatCoordinatePair(safeCoords.lat, safeCoords.lng, 5)}
              </span>
              {resolvingAddress && (
                <span className="text-[#858B95] inline-flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Resolving...</span>
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Helper Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#858B95]">
        <span>
          {interactionMode === 'drag-map'
            ? 'Drag the map under the pin, tap any spot, or search above to locate precisely.'
            : 'Drag the pin marker directly, tap anywhere on the map, or search above.'}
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
            <span>Verify Pin</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </div>
  );
}

export function OpenMapRouteViewer({
  depot,
  stops,
}: {
  depot: { lat: number; lng: number; label?: string };
  stops: DeliveryStop[];
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const safeDepot = sanitizeCoordinates(depot.lat, depot.lng);
    const map = L.map(container, {
      center: [safeDepot.lat, safeDepot.lng],
      zoom: 12,
      zoomControl: true,
      scrollWheelZoom: true,
    });
    map.attributionControl.setPrefix('');

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const safeDepot = sanitizeCoordinates(depot.lat, depot.lng);
    const points: [number, number][] = [[safeDepot.lat, safeDepot.lng]];

    L.marker([safeDepot.lat, safeDepot.lng], {
      icon: createPinIcon('#17191C', 'HQ', true),
      title: depot.label || 'Wholesale Depot',
    })
      .bindPopup(`<strong>${depot.label || 'Wholesale Depot'}</strong>`)
      .addTo(group);

    stops.forEach((stop) => {
      const safeStop = sanitizeCoordinates(stop.lat, stop.lng);
      points.push([safeStop.lat, safeStop.lng]);
      L.marker([safeStop.lat, safeStop.lng], {
        icon: createStopNumberIcon(stop.stopIndex, stop.status === 'delivered'),
        title: `Stop ${stop.stopIndex}: ${stop.shopName}`,
      })
        .bindPopup(`<strong>Stop ${stop.stopIndex}: ${stop.shopName}</strong><br/>${stop.address || ''}`)
        .addTo(group);
    });

    if (points.length > 1) {
      L.polyline(points, {
        color: '#2563EB',
        weight: 4,
        opacity: 0.85,
        dashArray: '8 6',
      }).addTo(group);
      map.fitBounds(L.latLngBounds(points), { padding: [36, 36] });
    } else {
      map.setView([safeDepot.lat, safeDepot.lng], 13);
    }
  }, [depot.lat, depot.lng, depot.label, stops]);

  return (
    <div
      data-lenis-prevent
      className="h-[380px] w-full rounded-2xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] relative isolate bg-[#EEF1F5] dark:bg-[#15171C]"
    >
      <div ref={containerRef} className="w-full h-full z-0" />
      <div className="pointer-events-none absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md border border-[#E9EBEF] dark:border-[#30333A] text-[11px] font-medium shadow-sm">
        <Navigation className="w-3.5 h-3.5 text-[var(--accent)]" />
        <span>{stops.length} delivery stop{stops.length === 1 ? '' : 's'}</span>
      </div>
    </div>
  );
}
