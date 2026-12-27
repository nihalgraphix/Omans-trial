import { sanitizeCoordinates, type GeoCoords } from '../../utils/mapLocation';

export type DetailedMapType = 'roadmap' | 'hybrid' | 'satellite' | 'terrain';

export interface PlaceSuggestion {
  id: string;
  title: string;
  subtitle: string;
  fullAddress: string;
  lat: number;
  lng: number;
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    name?: string;
    street?: string;
    housenumber?: string;
    locality?: string;
    district?: string;
    city?: string;
    state?: string;
    postcode?: string;
  };
}

interface NominatimItem {
  place_id?: number;
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  address?: {
    house_number?: string;
    road?: string;
    suburb?: string;
    neighbourhood?: string;
    city?: string;
    town?: string;
    village?: string;
    state?: string;
    postcode?: string;
  };
}

function formatNominatimAddress(item: NominatimItem): string {
  const addr = item.address;
  if (!addr) return (item.display_name || '').trim();
  const street = [addr.house_number, addr.road].filter(Boolean).join(' ').trim();
  const area = addr.neighbourhood || addr.suburb || '';
  const city = addr.city || addr.town || addr.village || '';
  const tail = [city, addr.postcode].filter(Boolean).join(' ').trim();
  const parts = [item.name && item.name !== street ? item.name : '', street, area, tail].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : (item.display_name || '').trim();
}

export async function searchFreePlaces(
  query: string,
  bias?: GeoCoords,
  signal?: AbortSignal
): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  try {
    const params = new URLSearchParams({ q: trimmed, limit: '6', lang: 'en' });
    if (bias) {
      const safeBias = sanitizeCoordinates(bias.lat, bias.lng);
      params.set('lat', String(safeBias.lat));
      params.set('lon', String(safeBias.lng));
    }
    const res = await fetch(`https://photon.komoot.io/api/?${params.toString()}`, { signal });
    if (res.ok) {
      const data = (await res.json()) as { features?: PhotonFeature[] };
      const features = Array.isArray(data.features) ? data.features : [];
      const results = features
        .map((f, idx): PlaceSuggestion | null => {
          const coords = f.geometry?.coordinates;
          if (!coords || coords.length < 2) return null;
          const [lng, lat] = coords;
          const p = f.properties || {};
          const streetLine = [p.housenumber, p.street].filter(Boolean).join(' ').trim();
          const title = (p.name || streetLine || p.city || 'Location').trim();
          const subtitleParts = [
            p.name && streetLine ? streetLine : '',
            p.district || p.locality || '',
            p.city || '',
            p.state || '',
            p.postcode || '',
          ].filter((part) => Boolean(part) && part !== title);
          const subtitle = subtitleParts.join(', ');
          const fullAddress = [title, subtitle].filter(Boolean).join(', ');
          return {
            id: `photon-${p.osm_id ?? idx}-${lat.toFixed(4)}-${lng.toFixed(4)}`,
            title,
            subtitle: subtitle || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
            fullAddress,
            lat,
            lng,
          };
        })
        .filter((x): x is PlaceSuggestion => x !== null);
      if (results.length > 0) return results;
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
  }

  try {
    const params = new URLSearchParams({
      q: trimmed,
      format: 'jsonv2',
      addressdetails: '1',
      limit: '6',
    });
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      signal,
      headers: { 'Accept-Language': 'en' },
    });
    if (res.ok) {
      const items = (await res.json()) as NominatimItem[];
      return items
        .map((item, idx): PlaceSuggestion | null => {
          const lat = Number(item.lat);
          const lng = Number(item.lon);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
          const fullAddress = formatNominatimAddress(item);
          const firstComma = fullAddress.indexOf(',');
          const title =
            item.name?.trim() || (firstComma > 0 ? fullAddress.slice(0, firstComma) : fullAddress);
          const subtitle =
            firstComma > 0 ? fullAddress.slice(firstComma + 1).trim() : item.display_name || '';
          return {
            id: `nom-${item.place_id ?? idx}`,
            title,
            subtitle,
            fullAddress,
            lat,
            lng,
          };
        })
        .filter((x): x is PlaceSuggestion => x !== null);
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
  }

  return [];
}

export async function reverseGeocodeFree(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<string | null> {
  const safe = sanitizeCoordinates(lat, lng);
  try {
    const params = new URLSearchParams({
      format: 'jsonv2',
      lat: String(safe.lat),
      lon: String(safe.lng),
      zoom: '18',
      addressdetails: '1',
    });
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`, {
      signal,
      headers: { 'Accept-Language': 'en' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as NominatimItem;
    const formatted = formatNominatimAddress(data);
    return formatted || null;
  } catch {
    return null;
  }
}

export function buildExternalAddressMapsUrl(address: string, lat?: number, lng?: number): string {
  const cleanAddr = (address || '').trim();
  if (cleanAddr) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cleanAddr)}`;
  }
  const safe = sanitizeCoordinates(lat, lng);
  return `https://www.google.com/maps/search/?api=1&query=${safe.lat},${safe.lng}`;
}
