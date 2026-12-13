export interface GeoCoords {
  lat: number;
  lng: number;
}

export const DEFAULT_MAP_COORDS: GeoCoords = {
  lat: 12.9716,
  lng: 77.5946,
};

/**
 * Checks whether lat/lng are finite numbers within valid WGS84 geographic bounds.
 */
export function isValidCoordinate(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

/**
 * Normalizes and rounds coordinates to 6 decimal places (~0.11m precision),
 * falling back cleanly when inputs are missing, NaN, or out of range.
 */
export function sanitizeCoordinates(
  lat: unknown,
  lng: unknown,
  fallback: GeoCoords = DEFAULT_MAP_COORDS
): GeoCoords {
  if (isValidCoordinate(lat, lng)) {
    return {
      lat: Number((lat as number).toFixed(6)),
      lng: Number((lng as number).toFixed(6)),
    };
  }
  if (isValidCoordinate(fallback.lat, fallback.lng)) {
    return {
      lat: Number(fallback.lat.toFixed(6)),
      lng: Number(fallback.lng.toFixed(6)),
    };
  }
  return { ...DEFAULT_MAP_COORDS };
}

/**
 * Returns true only when two coordinates differ beyond a tiny sub-meter threshold,
 * preventing camera-sync feedback loops while dragging the map.
 */
export function coordsChangedSignificantly(
  a: GeoCoords,
  b: GeoCoords,
  threshold = 0.000005
): boolean {
  return Math.abs(a.lat - b.lat) > threshold || Math.abs(a.lng - b.lng) > threshold;
}

/**
 * Formats coordinates into a clean fixed-precision display pair.
 */
export function formatCoordinatePair(lat: number, lng: number, decimals = 5): string {
  const safe = sanitizeCoordinates(lat, lng);
  return `${safe.lat.toFixed(decimals)}, ${safe.lng.toFixed(decimals)}`;
}

/**
 * Builds an external Google Maps verification URL for a pinned coordinate.
 */
export function buildGoogleMapsPinUrl(lat: number, lng: number): string {
  const safe = sanitizeCoordinates(lat, lng);
  return `https://www.google.com/maps/search/?api=1&query=${safe.lat},${safe.lng}`;
}

/**
 * Parses direct latitude/longitude input or pasted Google Maps / geo share URLs
 * (e.g., "12.9716, 77.5946", "@12.9716,77.5946,17z", "?q=12.9716,77.5946").
 */
export function parseCoordinateSearchQuery(rawQuery: string): GeoCoords | null {
  const query = rawQuery.trim();
  if (!query) return null;

  // Match plain "lat, lng" or "lat lng"
  const plainMatch = query.match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (plainMatch) {
    const lat = Number(plainMatch[1]);
    const lng = Number(plainMatch[2]);
    if (isValidCoordinate(lat, lng)) {
      return sanitizeCoordinates(lat, lng);
    }
  }

  // Match Google Maps URLs containing @lat,lng or query=lat,lng or q=lat,lng or !3dLAT!4dLNG
  const urlPatterns = [
    /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/,
    /[?&](?:q|query|ll|center)=(-?\d{1,2}\.\d+)(?:%2C|,)(-?\d{1,3}\.\d+)/i,
    /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/,
  ];
  for (const pattern of urlPatterns) {
    const m = query.match(pattern);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (isValidCoordinate(lat, lng)) {
        return sanitizeCoordinates(lat, lng);
      }
    }
  }

  return null;
}

/**
 * Checks if an address string is an auto-generated coordinate placeholder
 * rather than a human-readable street or shop address.
 */
export function isAutoCoordinateAddress(address: string): boolean {
  const trimmed = address.trim();
  if (!trimmed) return true;
  return (
    /^(?:GPS|Pinned|Map)\s+(?:Pin|Location)\s*\(-?\d/.test(trimmed) ||
    /^-?\d{1,2}\.\d+\s*,\s*-?\d{1,3}\.\d+$/.test(trimmed)
  );
}

/**
 * Resolves the next address text when the map pin moves via drag or tap.
 * If reverse geocoding returns a real street label, prefer it; otherwise keep
 * existing custom text or fall back to formatted coordinates.
 */
export function resolveAddressAfterPinMove(
  currentAddress: string,
  reverseGeocodedAddress: string | null,
  lat: number,
  lng: number
): string {
  const cleanReverse = (reverseGeocodedAddress || '').trim();
  if (cleanReverse) {
    return cleanReverse;
  }
  const cleanCurrent = currentAddress.trim();
  if (cleanCurrent && !isAutoCoordinateAddress(cleanCurrent)) {
    return cleanCurrent;
  }
  return `Pinned Location (${formatCoordinatePair(lat, lng, 5)})`;
}
