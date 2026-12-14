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
});
