import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUDIT_LOG_KEEP_RECENT,
  AUTO_JUNK_CLEANUP_INTERVAL_MS,
  DEFAULT_AUTO_JUNK_CLEANUP_STATE,
  NOTIFICATION_AUTO_KEEP_RECENT,
  computeStorageAnalytics,
  computeStoragePercentageBars,
  computeStoragePieWeights,
  formatStorageBytes,
  measureUtf8Bytes,
  parseAutoJunkCleanupState,
  partitionAuditLogsForCleanup,
  partitionHeroSlidesForCleanup,
  partitionNotificationsForAutoCleanup,
  partitionNotificationsForCleanup,
  shouldTriggerAutoJunkCleanup,
  type StorageSnapshotInput,
} from './storageAnalytics';
import { DEFAULT_SITE_SETTINGS } from '../data/defaults';
import type { AppNotification, AuditLog, HeroSlide, Product } from '../types';

function makeBaseSnapshot(): StorageSnapshotInput {
  return {
    settings: {
      ...DEFAULT_SITE_SETTINGS,
      logoUrl: 'data:image/png;base64,' + 'A'.repeat(2000),
      adminAvatarUrl: 'data:image/jpeg;base64,' + 'B'.repeat(600),
      heroSlides: [
        {
          id: 'slide-active',
          eyebrow: 'Fresh',
          title: 'Active Promo',
          description: 'Active banner description',
          imageUrl: 'data:image/jpeg;base64,' + 'C'.repeat(4000),
          active: true,
        },
        {
          id: 'slide-inactive',
          eyebrow: 'Old',
          title: 'Disabled Promo',
          description: 'Old disabled banner',
          imageUrl: 'data:image/jpeg;base64,' + 'D'.repeat(3000),
          active: false,
        },
      ],
    },
    users: [
      {
        uid: 'shop-1',
        email: 'shop1@example.com',
        fullName: 'Shop One',
        role: 'shop',
        businessTitle: 'Registered Shop',
        accountStatus: 'active',
        profileComplete: true,
        creditLimit: 5000,
        avatarUrl: 'data:image/png;base64,' + 'E'.repeat(500),
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    categories: [
      {
        id: 'cat-1',
        name: 'Spices',
        slug: 'spices',
        active: true,
        imageUrl: 'https://cdn.example.com/spices.jpg',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    products: [
      {
        id: 'prod-1',
        name: 'Whole Cardamom',
        sku: 'OM-CRD-01',
        categoryId: 'cat-1',
        categoryName: 'Spices',
        unitType: 'Kilogram',
        purchaseCost: 900,
        wholesalePrice: 1200,
        availableStock: 40,
        reservedStock: 2,
        minStockLevel: 10,
        enabled: true,
        featured: true,
        archived: false,
        imageUrl: 'data:image/jpeg;base64,' + 'F'.repeat(1500),
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      } as Product,
    ],
    orders: [],
    stockMovements: [],
    payments: [],
    shopLedgers: [],
    offlineSales: [],
    expenses: [],
    deliveryRoutes: [],
    conversations: [],
    messagesByConversation: {
      'shop-1': [
        {
          id: 'msg-1',
          senderUid: 'shop-1',
          senderRole: 'shop',
          senderName: 'Shop One',
          text: 'Sending receipt photo',
          attachmentType: 'image',
          attachmentUrl: 'data:image/png;base64,' + 'G'.repeat(900),
          read: true,
          createdAt: '2026-12-10T10:00:00.000Z',
        },
      ],
    },
    notifications: [
      {
        id: 'n-unread',
        recipientUid: 'admin',
        recipientRole: 'super_admin',
        title: 'New Order',
        body: 'Pending order needs review',
        category: 'order',
        read: false,
        createdAt: '2026-12-12T10:00:00.000Z',
      },
      {
        id: 'n-read',
        recipientUid: 'admin',
        recipientRole: 'super_admin',
        title: 'Old Alert',
        body: 'Already seen notification',
        category: 'system',
        read: true,
        createdAt: '2026-12-01T10:00:00.000Z',
      },
      {
        id: 'n-archived',
        recipientUid: 'admin',
        recipientRole: 'super_admin',
        title: 'Archived Alert',
        body: 'Archived item',
        category: 'system',
        read: false,
        archived: true,
        createdAt: '2026-12-02T10:00:00.000Z',
      },
    ],
    auditLogs: [],
    browserJunk: {
      localCacheKeys: ['verve_brand_cache_v1', 'verve_accent_color'],
      localCacheBytes: 2400,
      sessionTempKeys: ['tmp_filter'],
      sessionTempBytes: 120,
      cacheBucketNames: ['workbox-precache'],
      cacheBucketBytes: 4096,
      totalBytes: 6616,
      totalItems: 4,
    },
    nowMs: new Date('2026-12-13T00:00:00.000Z').getTime(),
  };
}

test('formatStorageBytes formats B, KB, and MB cleanly', () => {
  assert.equal(formatStorageBytes(0), '0 B');
  assert.equal(formatStorageBytes(512), '512 B');
  assert.equal(formatStorageBytes(2048), '2.0 KB');
  assert.equal(formatStorageBytes(1.5 * 1024 * 1024), '1.50 MB');
});

test('partitionNotificationsForCleanup separates read/archived alerts from unread ones', () => {
  const notifs: AppNotification[] = [
    {
      id: '1',
      recipientUid: 'a',
      recipientRole: 'super_admin',
      title: 'Unread',
      body: 'Keep',
      category: 'order',
      read: false,
      createdAt: '2026-12-12T00:00:00.000Z',
    },
    {
      id: '2',
      recipientUid: 'a',
      recipientRole: 'super_admin',
      title: 'Read',
      body: 'Remove',
      category: 'order',
      read: true,
      createdAt: '2026-12-11T00:00:00.000Z',
    },
    {
      id: '3',
      recipientUid: 'a',
      recipientRole: 'super_admin',
      title: 'Archived',
      body: 'Remove',
      category: 'order',
      read: false,
      archived: true,
      createdAt: '2026-12-10T00:00:00.000Z',
    },
  ];
  const { removable, active } = partitionNotificationsForCleanup(notifs);
  assert.deepEqual(
    removable.map((n) => n.id),
    ['2', '3']
  );
  assert.deepEqual(
    active.map((n) => n.id),
    ['1']
  );
});

test('partitionAuditLogsForCleanup keeps newest 25 recent logs and flags older/excess entries', () => {
  const nowMs = new Date('2026-12-13T00:00:00.000Z').getTime();
  const logs: AuditLog[] = [];
  // 30 recent logs (within last 10 days)
  for (let i = 0; i < 30; i++) {
    logs.push({
      id: `recent-${i}`,
      actorUid: 'admin',
      actorName: 'Admin',
      action: 'Updated Stock',
      entityType: 'product',
      details: `Entry ${i}`,
      createdAt: new Date(nowMs - i * 3600 * 1000).toISOString(),
    });
  }
  // 2 expired logs (45 days old)
  logs.push({
    id: 'expired-1',
    actorUid: 'admin',
    actorName: 'Admin',
    action: 'Old Event',
    entityType: 'system',
    details: '45 days old',
    createdAt: new Date(nowMs - 45 * 24 * 3600 * 1000).toISOString(),
  });

  const { removable, retained } = partitionAuditLogsForCleanup(logs, nowMs);
  assert.equal(retained.length, AUDIT_LOG_KEEP_RECENT);
  assert.equal(removable.length, 6); // 5 excess recent + 1 expired
  assert.ok(removable.some((l) => l.id === 'expired-1'));
  assert.ok(retained.some((l) => l.id === 'recent-0'));
});

test('partitionHeroSlidesForCleanup isolates disabled slides as junk while keeping active slides', () => {
  const slides: HeroSlide[] = [
    { id: 'a', eyebrow: '1', title: 'On', description: '', imageUrl: 'x', active: true },
    { id: 'b', eyebrow: '2', title: 'Off', description: '', imageUrl: 'y', active: false },
  ];
  const res = partitionHeroSlidesForCleanup(slides);
  assert.deepEqual(
    res.active.map((s) => s.id),
    ['a']
  );
  assert.deepEqual(
    res.inactive.map((s) => s.id),
    ['b']
  );
});

test('computeStorageAnalytics cleanly separates Image, Text, and Junk storage without double counting', () => {
  const snapshot = makeBaseSnapshot();
  const report = computeStorageAnalytics(snapshot);

  assert.equal(report.totalBytes, report.imageBytes + report.textBytes + report.junkBytes);
  assert.ok(report.imageBytes > 9000, 'Image storage should include logo, active hero, product, avatars, chat media');
  assert.ok(report.textBytes > 0, 'Text storage should include active structured records');
  assert.ok(report.junkBytes > 9600, 'Junk storage should include browser cache, stale notifications, and disabled hero slide');

  // Verify inactive slide is in junk and NOT in active brand/hero image bucket
  const brandHeroBucket = report.imageSubPie.find((b) => b.id === 'img_brand_hero');
  assert.equal(brandHeroBucket?.itemCount, 2); // logoUrl + slide-active only
  const inactiveSlideJunk = report.junkBuckets.find((b) => b.id === 'inactive_hero_slides');
  assert.deepEqual(inactiveSlideJunk?.targetIds, ['slide-inactive']);

  // Verify stale notifications bucket detects exactly n-read & n-archived
  const staleNotifJunk = report.junkBuckets.find((b) => b.id === 'stale_notifications');
  assert.deepEqual(staleNotifJunk?.targetIds, ['n-read', 'n-archived']);

  // Verify browser cache bucket reflects measured browser bytes
  const browserJunkBucket = report.junkBuckets.find((b) => b.id === 'browser_cache');
  assert.equal(browserJunkBucket?.bytes, 6616);
  assert.equal(browserJunkBucket?.itemCount, 4);

  // Verify percentages roughly sum to 100%
  const sumPct = report.imagePercent + report.textPercent + report.junkPercent;
  assert.ok(Math.abs(sumPct - 100) <= 0.3, `Expected percentages near 100%, got ${sumPct}`);

  // Verify UTF-8 measurement matches multibyte characters (₹ = 3 bytes)
  assert.equal(measureUtf8Bytes('₹'), 3);

  // Verify cloud storage capacity & free space math
  assert.equal(report.capacity.cloudCapacityBytes, 1024 * 1024 * 1024);
  assert.equal(
    report.capacity.cloudUsedBytes + report.capacity.cloudFreeBytes,
    report.capacity.cloudCapacityBytes
  );
  assert.ok(report.capacity.cloudFreePercent >= 99.9);

  // Verify Available Space is included in both Overall Storage Distribution pie chart and category bar graph
  const freePieSlice = report.primaryPie.find((s) => s.key === 'free');
  assert.ok(freePieSlice, 'primaryPie should include Available Space slice');
  assert.equal(freePieSlice.name, 'Available Space');
  assert.equal(freePieSlice.bytes, report.capacity.cloudFreeBytes);
  assert.equal(freePieSlice.percent, report.capacity.cloudFreePercent);

  const freeBarItem = report.topConsumersBar.find((b) => b.category === 'free');
  assert.ok(freeBarItem, 'topConsumersBar should include Available Space bar');
  assert.equal(freeBarItem.label, 'Available Space');
  assert.equal(freeBarItem.bytes, report.capacity.cloudFreeBytes);
});

test('computeStorageAnalytics calculates browser storage quota and clamps over-capacity safely', () => {
  const snapshot = makeBaseSnapshot();
  snapshot.cloudCapacityBytes = 5000; // intentionally smaller than cloud usage to test clamping
  snapshot.browserJunk = {
    ...snapshot.browserJunk!,
    browserQuotaBytes: 2 * 1024 * 1024 * 1024,
    browserUsageBytes: 512 * 1024 * 1024,
  };
  const report = computeStorageAnalytics(snapshot);
  assert.equal(report.capacity.cloudFreeBytes, 0);
  assert.equal(report.capacity.cloudUsedPercent, 100);
  assert.equal(report.capacity.cloudFreePercent, 0);
  assert.equal(report.primaryPie.find((s) => s.key === 'free')?.bytes, 0);
  assert.equal(report.topConsumersBar.some((b) => b.category === 'free'), false);
  assert.equal(report.capacity.browserQuotaBytes, 2 * 1024 * 1024 * 1024);
  assert.equal(report.capacity.browserFreeBytes, 1.5 * 1024 * 1024 * 1024);
  assert.equal(report.capacity.browserUsedPercent, 25);
});

test('computeStoragePieWeights orders slices proportionally to bar sizes while keeping Available Space dominant', () => {
  const weights = computeStoragePieWeights({
    imageBytes: 212 * 1024,
    junkBytes: 41 * 1024,
    textBytes: 2 * 1024,
    freeBytes: 1023 * 1024 * 1024,
  });
  assert.ok(weights.free > weights.image, 'Available Space slice should be largest');
  assert.ok(weights.image > weights.junk, 'Image slice (212 KB) should be wider than Junk (41 KB)');
  assert.ok(weights.junk > weights.text, 'Junk slice (41 KB) should be wider than Text (2 KB)');
  assert.ok(weights.text > 0, 'Non-zero Text slice should still remain visible');
  const sum = weights.image + weights.text + weights.junk + weights.free;
  assert.ok(Math.abs(sum - 100) <= 0.1, `Expected weights to sum to ~100, got ${sum}`);
});

test('computeStoragePercentageBars produces accurate 0%-100% rows for both used and capacity bases', () => {
  const snapshot = makeBaseSnapshot();
  const report = computeStorageAnalytics(snapshot);

  const usedRows = computeStoragePercentageBars(report, 'used');
  assert.ok(usedRows.length > 0);
  assert.equal(usedRows.some((r) => r.category === 'free'), false);
  for (const row of usedRows) {
    assert.ok(row.percentValue >= 0 && row.percentValue <= 100);
    assert.equal(row.percentValue, row.percentOfUsed);
  }
  const usedSum = usedRows.reduce((s, r) => s + r.percentValue, 0);
  assert.ok(usedSum > 90 && usedSum <= 100.5, `Expected top used buckets to sum near 100%, got ${usedSum}`);

  const capRows = computeStoragePercentageBars(report, 'capacity');
  const freeRow = capRows.find((r) => r.category === 'free');
  assert.ok(freeRow, 'capacity basis must include Available Space row');
  assert.ok(freeRow.percentValue >= 99.9);
  assert.equal(freeRow.percentOfUsed, 0);
});

test('partitionNotificationsForAutoCleanup keeps unread alerts and newest recent read alerts while removing old/archived junk', () => {
  const nowMs = new Date('2026-12-15T12:00:00.000Z').getTime();
  const list: AppNotification[] = [];
  // 20 recent read alerts (within 2 days) -> should keep newest 15 and remove oldest 5
  for (let i = 0; i < 20; i++) {
    list.push({
      id: `read-${i}`,
      recipientUid: 'admin',
      recipientRole: 'super_admin',
      title: `Read Alert ${i}`,
      body: 'Info',
      category: 'system',
      read: true,
      createdAt: new Date(nowMs - i * 3600 * 1000).toISOString(),
    });
  }
  // 1 unread alert (even if older) -> must ALWAYS keep
  list.push({
    id: 'unread-1',
    recipientUid: 'admin',
    recipientRole: 'super_admin',
    title: 'Unread Alert',
    body: 'Low stock',
    category: 'inventory',
    read: false,
    createdAt: new Date(nowMs - 20 * 24 * 3600 * 1000).toISOString(),
  });
  // 1 expired read alert (25 days old) + 1 archived alert -> both removable
  list.push({
    id: 'expired-read',
    recipientUid: 'admin',
    recipientRole: 'super_admin',
    title: 'Expired Read',
    body: 'Old',
    category: 'system',
    read: true,
    createdAt: new Date(nowMs - 25 * 24 * 3600 * 1000).toISOString(),
  });
  list.push({
    id: 'archived-1',
    recipientUid: 'admin',
    recipientRole: 'super_admin',
    title: 'Archived Alert',
    body: 'Done',
    category: 'system',
    read: false,
    archived: true,
    createdAt: new Date(nowMs - 1000).toISOString(),
  });

  const { removable, preserved } = partitionNotificationsForAutoCleanup(list, nowMs);
  assert.equal(preserved.length, NOTIFICATION_AUTO_KEEP_RECENT + 1); // 15 recent read + 1 unread
  assert.ok(preserved.some((n) => n.id === 'unread-1'));
  assert.ok(preserved.some((n) => n.id === 'read-0'));
  assert.ok(removable.some((n) => n.id === 'archived-1'));
  assert.ok(removable.some((n) => n.id === 'expired-read'));
  assert.ok(removable.some((n) => n.id === 'read-19'));
});

test('auto junk cleanup state parses safely and enforces interval timing', () => {
  assert.deepEqual(parseAutoJunkCleanupState(null), DEFAULT_AUTO_JUNK_CLEANUP_STATE);
  assert.deepEqual(parseAutoJunkCleanupState('{bad'), DEFAULT_AUTO_JUNK_CLEANUP_STATE);

  const nowMs = new Date('2026-12-15T12:00:00.000Z').getTime();
  assert.equal(shouldTriggerAutoJunkCleanup(DEFAULT_AUTO_JUNK_CLEANUP_STATE, nowMs), true);
  assert.equal(
    shouldTriggerAutoJunkCleanup({ ...DEFAULT_AUTO_JUNK_CLEANUP_STATE, enabled: false }, nowMs),
    false
  );
  assert.equal(
    shouldTriggerAutoJunkCleanup(
      {
        ...DEFAULT_AUTO_JUNK_CLEANUP_STATE,
        lastRunAt: new Date(nowMs - AUTO_JUNK_CLEANUP_INTERVAL_MS + 60_000).toISOString(),
      },
      nowMs
    ),
    false
  );
  assert.equal(
    shouldTriggerAutoJunkCleanup(
      {
        ...DEFAULT_AUTO_JUNK_CLEANUP_STATE,
        lastRunAt: new Date(nowMs - AUTO_JUNK_CLEANUP_INTERVAL_MS - 1000).toISOString(),
      },
      nowMs
    ),
    true
  );
});
