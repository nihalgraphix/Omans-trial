export interface GeoCoords {
  lat: number;
  lng: number;
}

export const DEFAULT_DEPOT_ADDRESS = 'Chakkaraparambu Road, Chakkaraparambu, Cochin 682 032';

export const DEFAULT_MAP_COORDS: GeoCoords = {
  lat: 9.990231,
  lng: 76.317781,
};

const LEGACY_PLACEHOLDER_ADDRESSES = new Set(['central distribution hub', '']);

export function isLegacyDefaultDepot(
  address?: string | null,
  lat?: number | null,
  lng?: number | null
): boolean {
  const normalizedAddress = (address || '').trim().toLowerCase();
  const hasPlaceholderAddr = LEGACY_PLACEHOLDER_ADDRESSES.has(normalizedAddress);
  const hasMissingCoords =
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng);
  const hasLegacyCoords =
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Math.abs(lat - 12.9716) < 0.0002 &&
    Math.abs(lng - 77.5946) < 0.0002;
  return (hasPlaceholderAddr && (hasMissingCoords || hasLegacyCoords)) || (hasLegacyCoords && hasPlaceholderAddr);
}

export function resolveDepotDefaults(raw: {
  businessAddress?: string | null;
  depotLat?: number | null;
  depotLng?: number | null;
}): {
  businessAddress: string;
  depotLat: number;
  depotLng: number;
  migratedFromLegacy: boolean;
} {
  if (isLegacyDefaultDepot(raw.businessAddress, raw.depotLat, raw.depotLng)) {
    return {
      businessAddress: DEFAULT_DEPOT_ADDRESS,
      depotLat: DEFAULT_MAP_COORDS.lat,
      depotLng: DEFAULT_MAP_COORDS.lng,
      migratedFromLegacy: true,
    };
  }
  const cleanAddr = (raw.businessAddress || '').trim();
  const validCoords = isValidCoordinate(raw.depotLat, raw.depotLng);
  return {
    businessAddress:
      !cleanAddr || cleanAddr.toLowerCase() === 'central distribution hub'
        ? DEFAULT_DEPOT_ADDRESS
        : cleanAddr,
    depotLat: validCoords ? Number((raw.depotLat as number).toFixed(6)) : DEFAULT_MAP_COORDS.lat,
    depotLng: validCoords ? Number((raw.depotLng as number).toFixed(6)) : DEFAULT_MAP_COORDS.lng,
    migratedFromLegacy: false,
  };
}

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
 * Builds an external Google Maps Street View panorama URL without invoking the billed JS StreetViewPanorama tile service.
 */
export function buildGoogleMapsStreetViewUrl(lat: number, lng: number): string {
  const safe = sanitizeCoordinates(lat, lng);
  return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${safe.lat},${safe.lng}`;
}

export type MapsRuntimeErrorReason = 'billing' | 'quota' | 'auth';

/**
 * Classifies Google Maps Platform SDK / console errors into billing, quota, or auth categories.
 */
export function classifyMapsErrorMessage(rawMessage: string): MapsRuntimeErrorReason | null {
  const msg = rawMessage || '';
  if (
    msg.includes('BillingNotEnabledMapError') ||
    msg.includes('You must enable Billing') ||
    msg.includes('billing/enable')
  ) {
    return 'billing';
  }
  if (
    msg.includes('OverQuotaMapError') ||
    msg.includes('QuotaExceeded') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    (/\b429\b/.test(msg) && /(google|maps|places|routes|http|status|api|quota)/i.test(msg))
  ) {
    return 'quota';
  }
  if (
    msg.includes('ApiNotActivatedMapError') ||
    msg.includes('RefererNotAllowedMapError') ||
    msg.includes('InvalidKeyMapError') ||
    msg.includes('ApiProjectMapError') ||
    msg.includes('gm_authFailure')
  ) {
    return 'auth';
  }
  return null;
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

/**
 * Computes straight-line distance in kilometers between two coordinates using Haversine formula.
 */
export function computeHaversineKm(a: GeoCoords, b: GeoCoords): number {
  const safeA = sanitizeCoordinates(a.lat, a.lng);
  const safeB = sanitizeCoordinates(b.lat, b.lng);
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(safeB.lat - safeA.lat);
  const dLng = toRad(safeB.lng - safeA.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(safeA.lat)) * Math.cos(toRad(safeB.lat)) * sinLng * sinLng;
  const km = 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  return Math.round(km * 100) / 100;
}

/**
 * Returns a human-readable map detail scale label for the active Google Maps zoom level.
 */
export function describeZoomLevel(zoom: number): string {
  const z = Math.round(zoom);
  if (z >= 19) return 'Gate Precision';
  if (z >= 17) return 'Building Detail';
  if (z >= 15) return 'Street View';
  if (z >= 12) return 'City District';
  if (z >= 8) return 'Regional';
  return 'Country Scale';
}

export interface DirectionsEndpoint {
  lat: number;
  lng: number;
}

/**
 * Builds an external Google Maps turn-by-turn driving directions URL between depot and destination.
 */
export function buildGoogleMapsDirectionsUrl(
  origin: DirectionsEndpoint,
  destination: DirectionsEndpoint
): string {
  const safeOrigin = sanitizeCoordinates(origin.lat, origin.lng);
  const safeDest = sanitizeCoordinates(destination.lat, destination.lng);
  return `https://www.google.com/maps/dir/?api=1&origin=${safeOrigin.lat},${safeOrigin.lng}&destination=${safeDest.lat},${safeDest.lng}&travelmode=driving`;
}

export interface ResolvedOrderCoordinates {
  lat: number;
  lng: number;
  source: 'order' | 'shop' | 'depot';
}

/**
 * Resolves exact delivery coordinates for an order, preferring order pin -> shop pin -> central depot.
 */
export function resolveOrderCoordinates(
  order: { deliveryLat?: unknown; deliveryLng?: unknown },
  shop: { deliveryLat?: unknown; deliveryLng?: unknown } | undefined,
  depot: GeoCoords
): ResolvedOrderCoordinates {
  const safeDepot = sanitizeCoordinates(depot.lat, depot.lng);
  if (isValidCoordinate(order.deliveryLat, order.deliveryLng)) {
    const coords = sanitizeCoordinates(order.deliveryLat, order.deliveryLng, safeDepot);
    return { lat: coords.lat, lng: coords.lng, source: 'order' };
  }
  if (shop && isValidCoordinate(shop.deliveryLat, shop.deliveryLng)) {
    const coords = sanitizeCoordinates(shop.deliveryLat, shop.deliveryLng, safeDepot);
    return { lat: coords.lat, lng: coords.lng, source: 'shop' };
  }
  return { lat: safeDepot.lat, lng: safeDepot.lng, source: 'depot' };
}

export type NetworkPinFilter = 'all' | 'active' | 'pending_orders' | 'dues' | 'vip';

export interface NetworkMapPin {
  id: string;
  kind: 'shop' | 'order';
  shopId: string;
  orderId?: string;
  orderNumber?: string;
  label: string;
  subtitle: string;
  address: string;
  lat: number;
  lng: number;
  status: string;
  role?: string;
  totalOrders: number;
  outstandingBalance: number;
  totalVolume: number;
  distanceFromDepotKm: number;
  hasExactPin: boolean;
}

export interface BuildNetworkPinsInput {
  users: Array<{
    uid: string;
    role: string;
    accountStatus: string;
    shopName?: string;
    fullName: string;
    businessTitle: string;
    phone?: string;
    shopAddress?: string;
    deliveryAddress?: string;
    deliveryLat?: number;
    deliveryLng?: number;
  }>;
  orders: Array<{
    id: string;
    orderNumber: string;
    shopId: string;
    shopName: string;
    status: string;
    grandTotal: number;
    outstandingBalance: number;
    deliveryAddress: string;
    deliveryLat?: number;
    deliveryLng?: number;
  }>;
  depot: GeoCoords;
  filter?: NetworkPinFilter;
}

/**
 * Builds normalized map pins for registered shops and incoming/pending orders
 * with distance from Depot HQ and filter support. Uses plain Records (no Map shadowing).
 */
export function buildNetworkMapPins({
  users,
  orders,
  depot,
  filter = 'all',
}: BuildNetworkPinsInput): NetworkMapPin[] {
  const safeDepot = sanitizeCoordinates(depot.lat, depot.lng);
  const usersById: Record<string, BuildNetworkPinsInput['users'][number]> = {};
  const shopStatsById: Record<
    string,
    { totalOrders: number; outstanding: number; volume: number }
  > = {};

  for (const u of users) {
    if (u.role === 'super_admin') continue;
    usersById[u.uid] = u;
  }

  for (const o of orders) {
    const bucket = shopStatsById[o.shopId] ?? { totalOrders: 0, outstanding: 0, volume: 0 };
    bucket.totalOrders += 1;
    if (!['Pending', 'Rejected', 'Cancelled', 'Returned'].includes(o.status)) {
      bucket.volume += o.grandTotal;
      bucket.outstanding += Math.max(0, o.outstandingBalance || 0);
    }
    shopStatsById[o.shopId] = bucket;
  }

  const pins: NetworkMapPin[] = [];

  if (filter !== 'pending_orders') {
    for (const u of users) {
      if (u.role === 'super_admin') continue;
      const stats = shopStatsById[u.uid] ?? { totalOrders: 0, outstanding: 0, volume: 0 };
      if (filter === 'active' && u.accountStatus !== 'active') continue;
      if (filter === 'dues' && stats.outstanding <= 0) continue;
      if (filter === 'vip' && u.role !== 'vip_shop' && u.role !== 'distributor') continue;

      const hasExactPin = isValidCoordinate(u.deliveryLat, u.deliveryLng);
      const coords = hasExactPin
        ? sanitizeCoordinates(u.deliveryLat, u.deliveryLng, safeDepot)
        : safeDepot;

      pins.push({
        id: `shop-${u.uid}`,
        kind: 'shop',
        shopId: u.uid,
        label: u.shopName || u.fullName,
        subtitle: u.businessTitle,
        address: u.deliveryAddress || u.shopAddress || 'Location pending pin setup',
        lat: coords.lat,
        lng: coords.lng,
        status: u.accountStatus,
        role: u.role,
        totalOrders: stats.totalOrders,
        outstandingBalance: Math.round(stats.outstanding * 100) / 100,
        totalVolume: Math.round(stats.volume * 100) / 100,
        distanceFromDepotKm: computeHaversineKm(safeDepot, coords),
        hasExactPin,
      });
    }
  }

  if (filter === 'all' || filter === 'pending_orders') {
    for (const o of orders) {
      if (o.status !== 'Pending' && o.status !== 'Amendment Requested' && o.status !== 'Approved') {
        continue;
      }
      if (filter === 'all' && o.status === 'Approved') continue;
      const shop = usersById[o.shopId];
      const resolved = resolveOrderCoordinates(o, shop, safeDepot);
      pins.push({
        id: `order-${o.id}`,
        kind: 'order',
        shopId: o.shopId,
        orderId: o.id,
        orderNumber: o.orderNumber,
        label: `${o.orderNumber} · ${o.shopName}`,
        subtitle: `${o.status} Order`,
        address: o.deliveryAddress || shop?.deliveryAddress || shop?.shopAddress || '',
        lat: resolved.lat,
        lng: resolved.lng,
        status: o.status,
        totalOrders: 1,
        outstandingBalance: Math.round((o.outstandingBalance || 0) * 100) / 100,
        totalVolume: Math.round((o.grandTotal || 0) * 100) / 100,
        distanceFromDepotKm: computeHaversineKm(safeDepot, resolved),
        hasExactPin: resolved.source !== 'depot',
      });
    }
  }

  return pins;
}

export interface DayPlanStopInput {
  order: {
    id: string;
    orderNumber: string;
    shopId: string;
    shopName: string;
    deliveryAddress: string;
    deliveryLat?: number;
    deliveryLng?: number;
  };
  deliveredDateKey?: string | null;
}

export interface DayPlanMapStop {
  stopIndex: number;
  shopId: string;
  shopName: string;
  address: string;
  lat: number;
  lng: number;
  orderIds: string[];
  orderNumbers: string[];
  status: 'pending' | 'delivered';
}

/**
 * Groups Daily Delivery Plan entries by shop into numbered map stops with resolved coordinates.
 */
export function buildDayPlanDeliveryStops(
  entries: DayPlanStopInput[],
  usersByUid: Record<string, { deliveryLat?: number; deliveryLng?: number } | undefined>,
  depot: GeoCoords
): DayPlanMapStop[] {
  const safeDepot = sanitizeCoordinates(depot.lat, depot.lng);
  const grouped: Record<string, DayPlanMapStop> = {};
  const shopOrder: string[] = [];

  for (const entry of entries) {
    const shop = usersByUid[entry.order.shopId];
    const resolved = resolveOrderCoordinates(entry.order, shop, safeDepot);
    const key = entry.order.shopId || entry.order.id;

    if (!grouped[key]) {
      shopOrder.push(key);
      grouped[key] = {
        stopIndex: shopOrder.length,
        shopId: entry.order.shopId,
        shopName: entry.order.shopName,
        address: entry.order.deliveryAddress,
        lat: resolved.lat,
        lng: resolved.lng,
        orderIds: [entry.order.id],
        orderNumbers: [entry.order.orderNumber],
        status: entry.deliveredDateKey ? 'delivered' : 'pending',
      };
    } else {
      grouped[key].orderIds.push(entry.order.id);
      grouped[key].orderNumbers.push(entry.order.orderNumber);
      if (!entry.deliveredDateKey) {
        grouped[key].status = 'pending';
      }
    }
  }

  return shopOrder.map((key) => grouped[key]);
}

/**
 * Estimates initial center and zoom level to frame a list of map coordinates cleanly.
 */
export function estimateViewportForPoints(
  points: GeoCoords[],
  fallback: GeoCoords = DEFAULT_MAP_COORDS
): { center: GeoCoords; zoom: number } {
  if (points.length === 0) {
    return { center: sanitizeCoordinates(fallback.lat, fallback.lng), zoom: 13 };
  }

  let minLat = 90;
  let maxLat = -90;
  let minLng = 180;
  let maxLng = -180;

  for (const pt of points) {
    const safe = sanitizeCoordinates(pt.lat, pt.lng, fallback);
    if (safe.lat < minLat) minLat = safe.lat;
    if (safe.lat > maxLat) maxLat = safe.lat;
    if (safe.lng < minLng) minLng = safe.lng;
    if (safe.lng > maxLng) maxLng = safe.lng;
  }

  const center = sanitizeCoordinates((minLat + maxLat) / 2, (minLng + maxLng) / 2, fallback);
  const span = Math.max(maxLat - minLat, maxLng - minLng);

  let zoom = 13;
  if (points.length === 1 || span < 0.002) zoom = 16;
  else if (span < 0.02) zoom = 14;
  else if (span < 0.08) zoom = 12;
  else if (span < 0.35) zoom = 10;
  else if (span < 1.5) zoom = 8;
  else zoom = 6;

  return { center, zoom };
}

