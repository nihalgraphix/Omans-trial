import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAP_COORDS,
  buildGoogleMapsPinUrl,
  coordsChangedSignificantly,
  formatCoordinatePair,
  isAutoCoordinateAddress,
  isValidCoordinate,
  parseCoordinateSearchQuery,
  resolveAddressAfterPinMove,
  sanitizeCoordinates,
} from './mapLocation.ts';

describe('mapLocation coordinate utilities', () => {
  it('validates WGS84 coordinates and rejects NaN or out-of-range values', () => {
    assert.equal(isValidCoordinate(12.9716, 77.5946), true);
    assert.equal(isValidCoordinate(-90, 180), true);
    assert.equal(isValidCoordinate(91, 77.5), false);
    assert.equal(isValidCoordinate(12.9, -181), false);
    assert.equal(isValidCoordinate(Number.NaN, 77.5), false);
    assert.equal(isValidCoordinate(undefined, 77.5), false);
  });

  it('sanitizes and rounds coordinates to 6 decimals with fallback', () => {
    assert.deepEqual(sanitizeCoordinates(12.971598765, 77.594562789), {
      lat: 12.971599,
      lng: 77.594563,
    });
    assert.deepEqual(sanitizeCoordinates(Number.NaN, 77.5, { lat: 10.5, lng: 76.2 }), {
      lat: 10.5,
      lng: 76.2,
    });
    assert.deepEqual(sanitizeCoordinates(null, null, { lat: 999, lng: 999 }), DEFAULT_MAP_COORDS);
  });

  it('detects significant coordinate deltas to avoid drag feedback loops', () => {
    assert.equal(
      coordsChangedSignificantly({ lat: 12.9716, lng: 77.5946 }, { lat: 12.971601, lng: 77.594602 }),
      false
    );
    assert.equal(
      coordsChangedSignificantly({ lat: 12.9716, lng: 77.5946 }, { lat: 12.972, lng: 77.5946 }),
      true
    );
  });

  it('parses direct coordinate pairs and pasted Google Maps links', () => {
    assert.deepEqual(parseCoordinateSearchQuery('12.9716, 77.5946'), {
      lat: 12.9716,
      lng: 77.5946,
    });
    assert.deepEqual(
      parseCoordinateSearchQuery('https://www.google.com/maps/@11.258753,75.780411,17z'),
      { lat: 11.258753, lng: 75.780411 }
    );
    assert.deepEqual(
      parseCoordinateSearchQuery('https://www.google.com/maps/search/?api=1&query=9.931233,76.267304'),
      { lat: 9.931233, lng: 76.267304 }
    );
    assert.deepEqual(
      parseCoordinateSearchQuery('https://maps.google.com/maps/place/Test/data=!3d13.08268!4d80.270718'),
      { lat: 13.08268, lng: 80.270718 }
    );
    assert.equal(parseCoordinateSearchQuery('MG Road Bengaluru'), null);
  });

  it('formats coordinates, pin URLs, and drag-resolved addresses cleanly', () => {
    assert.equal(formatCoordinatePair(12.9716, 77.5946, 5), '12.97160, 77.59460');
    assert.equal(
      buildGoogleMapsPinUrl(12.9716, 77.5946),
      'https://www.google.com/maps/search/?api=1&query=12.9716,77.5946'
    );
    assert.equal(isAutoCoordinateAddress('Pinned Location (12.97160, 77.59460)'), true);
    assert.equal(isAutoCoordinateAddress('12.97160, 77.59460'), true);
    assert.equal(isAutoCoordinateAddress('42 MG Road, Bengaluru'), false);

    assert.equal(
      resolveAddressAfterPinMove('42 MG Road, Bengaluru', '18 Brigade Road, Bengaluru', 12.97, 77.6),
      '18 Brigade Road, Bengaluru'
    );
    assert.equal(
      resolveAddressAfterPinMove('42 MG Road, Bengaluru', null, 12.97, 77.6),
      '42 MG Road, Bengaluru'
    );
    assert.equal(
      resolveAddressAfterPinMove('', null, 12.9716, 77.5946),
      'Pinned Location (12.97160, 77.59460)'
    );
  });

  it('computes Haversine distance and describes zoom precision levels accurately', async () => {
    const { computeHaversineKm, describeZoomLevel } = await import('./mapLocation.ts');
    assert.equal(
      computeHaversineKm({ lat: 12.9716, lng: 77.5946 }, { lat: 12.9716, lng: 77.5946 }),
      0
    );
    // ~1.5 km east in Bengaluru
    const dist = computeHaversineKm(
      { lat: 12.9716, lng: 77.5946 },
      { lat: 12.9716, lng: 77.6085 }
    );
    assert.ok(dist > 1.3 && dist < 1.7, `Expected ~1.5 km, got ${dist}`);

    assert.equal(describeZoomLevel(19), 'Gate Precision');
    assert.equal(describeZoomLevel(17), 'Building Detail');
    assert.equal(describeZoomLevel(15), 'Street View');
    assert.equal(describeZoomLevel(13), 'City District');
    assert.equal(describeZoomLevel(9), 'Regional');
    assert.equal(describeZoomLevel(5), 'Country Scale');
  });

  it('builds directions URLs, resolves order pins with fallback, and computes day plan & network pins', async () => {
    const {
      buildDayPlanDeliveryStops,
      buildGoogleMapsDirectionsUrl,
      buildNetworkMapPins,
      estimateViewportForPoints,
      resolveOrderCoordinates,
    } = await import('./mapLocation.ts');

    const depot = { lat: 12.9716, lng: 77.5946 };

    assert.equal(
      buildGoogleMapsDirectionsUrl(depot, { lat: 12.9352, lng: 77.6245 }),
      'https://www.google.com/maps/dir/?api=1&origin=12.9716,77.5946&destination=12.9352,77.6245&travelmode=driving'
    );

    // Order coords win -> else shop coords -> else depot
    assert.deepEqual(
      resolveOrderCoordinates(
        { deliveryLat: 13.01, deliveryLng: 77.61 },
        { deliveryLat: 12.99, deliveryLng: 77.59 },
        depot
      ),
      { lat: 13.01, lng: 77.61, source: 'order' }
    );
    assert.deepEqual(
      resolveOrderCoordinates({}, { deliveryLat: 12.99, deliveryLng: 77.59 }, depot),
      { lat: 12.99, lng: 77.59, source: 'shop' }
    );
    assert.deepEqual(resolveOrderCoordinates({}, undefined, depot), {
      lat: 12.9716,
      lng: 77.5946,
      source: 'depot',
    });

    const users = [
      {
        uid: 'admin-1',
        role: 'super_admin',
        accountStatus: 'active',
        fullName: 'HQ Admin',
        businessTitle: 'Admin',
      },
      {
        uid: 'shop-1',
        role: 'vip_shop',
        accountStatus: 'active',
        shopName: 'Fresh Mart',
        fullName: 'Asha',
        businessTitle: 'VIP Partner',
        deliveryAddress: 'Indiranagar 100ft Rd',
        deliveryLat: 12.9784,
        deliveryLng: 77.6408,
      },
      {
        uid: 'shop-2',
        role: 'shop',
        accountStatus: 'pending',
        shopName: 'Corner Grocers',
        fullName: 'Ravi',
        businessTitle: 'Registered Shop',
        shopAddress: 'Jayanagar 4th Block',
      },
    ];
    const orders = [
      {
        id: 'ord-1',
        orderNumber: 'ORD-1001',
        shopId: 'shop-1',
        shopName: 'Fresh Mart',
        status: 'Pending',
        grandTotal: 4500,
        outstandingBalance: 4500,
        deliveryAddress: 'Indiranagar Gate 2',
        deliveryLat: 12.979,
        deliveryLng: 77.641,
      },
      {
        id: 'ord-2',
        orderNumber: 'ORD-1002',
        shopId: 'shop-1',
        shopName: 'Fresh Mart',
        status: 'Approved',
        grandTotal: 2000,
        outstandingBalance: 1200,
        deliveryAddress: 'Indiranagar Gate 2',
      },
    ];

    const allPins = buildNetworkMapPins({ users, orders, depot, filter: 'all' });
    assert.equal(allPins.length, 3); // 2 shops + 1 Pending order (Approved excluded in 'all' view)
    assert.equal(allPins.find((p) => p.id === 'shop-shop-2')?.hasExactPin, false);

    const duesPins = buildNetworkMapPins({ users, orders, depot, filter: 'dues' });
    assert.equal(duesPins.length, 1);
    assert.equal(duesPins[0].outstandingBalance, 1200);

    const pendingOrderPins = buildNetworkMapPins({
      users,
      orders,
      depot,
      filter: 'pending_orders',
    });
    assert.equal(pendingOrderPins.length, 2); // Pending + Approved

    const dayStops = buildDayPlanDeliveryStops(
      [
        { order: orders[0], deliveredDateKey: '2026-12-17' },
        { order: orders[1], deliveredDateKey: null },
      ],
      { 'shop-1': users[1] },
      depot
    );
    assert.equal(dayStops.length, 1);
    assert.equal(dayStops[0].orderIds.length, 2);
    assert.equal(dayStops[0].status, 'pending');

    const viewport = estimateViewportForPoints([depot, { lat: 12.9784, lng: 77.6408 }]);
    assert.ok(viewport.zoom >= 12 && viewport.zoom <= 14);
  });

  it('defaults depot to Chakkaraparambu Road, Cochin 682 032 and migrates legacy defaults safely', async () => {
    const {
      DEFAULT_DEPOT_ADDRESS,
      isLegacyDefaultDepot,
      resolveDepotDefaults,
    } = await import('./mapLocation.ts');

    assert.equal(DEFAULT_DEPOT_ADDRESS, 'Chakkaraparambu Road, Chakkaraparambu, Cochin 682 032');
    assert.deepEqual(DEFAULT_MAP_COORDS, { lat: 9.990231, lng: 76.317781 });

    assert.equal(isLegacyDefaultDepot('Central Distribution Hub', 12.9716, 77.5946), true);
    assert.equal(isLegacyDefaultDepot('', null, null), true);
    assert.equal(isLegacyDefaultDepot('Custom Hub Kochi', 9.9816, 76.2999), false);

    assert.deepEqual(
      resolveDepotDefaults({
        businessAddress: 'Central Distribution Hub',
        depotLat: 12.9716,
        depotLng: 77.5946,
      }),
      {
        businessAddress: DEFAULT_DEPOT_ADDRESS,
        depotLat: 9.990231,
        depotLng: 76.317781,
        migratedFromLegacy: true,
      }
    );

    // Preserves explicitly customized admin depot locations
    assert.deepEqual(
      resolveDepotDefaults({
        businessAddress: 'Palarivattom Hub, Kochi',
        depotLat: 10.0012,
        depotLng: 76.3065,
      }),
      {
        businessAddress: 'Palarivattom Hub, Kochi',
        depotLat: 10.0012,
        depotLng: 76.3065,
        migratedFromLegacy: false,
      }
    );
  });

  it('builds external Street View URLs and classifies Maps billing, quota, and auth errors', async () => {
    const { buildGoogleMapsStreetViewUrl, classifyMapsErrorMessage } = await import('./mapLocation.ts');

    assert.equal(
      buildGoogleMapsStreetViewUrl(9.990231, 76.317781),
      'https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=9.990231,76.317781'
    );

    assert.equal(
      classifyMapsErrorMessage(
        'You must enable Billing on the Google Cloud Project at https://console.cloud.google.com/project/_/billing/enable'
      ),
      'billing'
    );
    assert.equal(classifyMapsErrorMessage('Google Maps JavaScript API error: BillingNotEnabledMapError'), 'billing');
    assert.equal(classifyMapsErrorMessage('Google Maps JavaScript API error: OverQuotaMapError'), 'quota');
    assert.equal(classifyMapsErrorMessage('Request failed with status 429 RESOURCE_EXHAUSTED'), 'quota');
    assert.equal(classifyMapsErrorMessage('Google Maps JavaScript API error: RefererNotAllowedMapError'), 'auth');
    assert.equal(classifyMapsErrorMessage('Normal unrelated log message'), null);
    assert.equal(classifyMapsErrorMessage('Order OM-429 saved cleanly for ₹429'), null);
  });
});

