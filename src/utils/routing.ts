import type { DeliveryStop, Order } from '../types';
import { roundMoney } from './accounting';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export function haversineDistanceKm(a: LatLngPoint, b: LatLngPoint): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function groupOrdersIntoStops(orders: Order[]): DeliveryStop[] {
  const grouped: Record<string, DeliveryStop> = {};
  for (const order of orders) {
    const key = order.shopId;
    const lat = order.deliveryLat ?? 12.9716;
    const lng = order.deliveryLng ?? 77.5946;
    if (!grouped[key]) {
      grouped[key] = {
        stopIndex: 0,
        shopId: order.shopId,
        shopName: order.shopName,
        address: order.deliveryAddress,
        lat,
        lng,
        orderIds: [order.id],
        orderNumbers: [order.orderNumber],
        expectedCash: roundMoney(order.outstandingBalance),
        status: 'pending',
      };
    } else {
      grouped[key].orderIds.push(order.id);
      grouped[key].orderNumbers.push(order.orderNumber);
      grouped[key].expectedCash = roundMoney(
        grouped[key].expectedCash + order.outstandingBalance
      );
    }
  }
  return Object.values(grouped).map((stop, idx) => ({ ...stop, stopIndex: idx + 1 }));
}

export function optimizeStopSequence(
  depot: LatLngPoint,
  stops: DeliveryStop[]
): {
  orderedStops: DeliveryStop[];
  estimatedDistanceKm: number;
  estimatedDurationMin: number;
} {
  if (stops.length === 0) {
    return { orderedStops: [], estimatedDistanceKm: 0, estimatedDurationMin: 0 };
  }

  // Nearest-neighbor greedy pass starting from depot
  const remaining = [...stops];
  const ordered: DeliveryStop[] = [];
  let current: LatLngPoint = depot;
  let totalKm = 0;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const dist = haversineDistanceKm(current, remaining[i]);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    const [next] = remaining.splice(bestIdx, 1);
    totalKm += bestDist;
    current = next;
    ordered.push(next);
  }

  // Road factor multiplier (~1.28x straight line) and avg city speed ~26 km/h + 8 min/stop unloading
  const roadDistanceKm = roundMoney(totalKm * 1.28);
  const estimatedDurationMin = Math.round((roadDistanceKm / 26) * 60 + ordered.length * 8);

  return {
    orderedStops: ordered.map((s, idx) => ({ ...s, stopIndex: idx + 1 })),
    estimatedDistanceKm: roadDistanceKm,
    estimatedDurationMin,
  };
}

export function calculateDriverSettlement(
  expectedCash: number,
  actualCashCollected: number
): {
  variance: number;
  shortage: number;
  excess: number;
  status: 'Balanced' | 'Shortage' | 'Excess';
} {
  const variance = roundMoney(actualCashCollected - expectedCash);
  if (Math.abs(variance) < 0.01) {
    return { variance: 0, shortage: 0, excess: 0, status: 'Balanced' };
  }
  if (variance < 0) {
    return { variance, shortage: roundMoney(Math.abs(variance)), excess: 0, status: 'Shortage' };
  }
  return { variance, shortage: 0, excess: variance, status: 'Excess' };
}
