import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBackupFilename,
  buildBackupPayload,
  chunkArray,
  DEFAULT_AUTO_BACKUP_STATE,
  getLocalDateKey,
  parseAndValidateBackupJson,
  parseAutoBackupState,
  shouldTriggerDailyAutoBackup,
} from './backup';
import { DEFAULT_SITE_SETTINGS } from '../data/defaults';

test('Backup & Daily Auto-Backup utilities', async (t) => {
  await t.test('computes local YYYY-MM-DD key and filenames cleanly', () => {
    const dt = new Date(2026, 11, 12, 9, 30, 0); // Dec 12, 2026 local
    assert.equal(getLocalDateKey(dt), '2026-12-12');
    assert.equal(buildBackupFilename('manual', dt), 'omans-backup-2026-12-12.json');
    assert.equal(buildBackupFilename('auto', dt), 'omans-daily-backup-2026-12-12.json');
  });

  await t.test('triggers daily auto-backup once per local calendar day when enabled', () => {
    const day1 = new Date(2026, 11, 12, 8, 0, 0);
    const day1Evening = new Date(2026, 11, 12, 22, 15, 0);
    const day2Morning = new Date(2026, 11, 13, 0, 5, 0);

    // Never ran before -> should trigger
    assert.equal(shouldTriggerDailyAutoBackup(DEFAULT_AUTO_BACKUP_STATE, day1), true);

    // Already ran today -> should NOT trigger again today
    const afterRun = {
      ...DEFAULT_AUTO_BACKUP_STATE,
      lastAutoBackupDate: getLocalDateKey(day1),
      lastAutoBackupAt: day1.toISOString(),
    };
    assert.equal(shouldTriggerDailyAutoBackup(afterRun, day1Evening), false);

    // Next calendar day -> should trigger again
    assert.equal(shouldTriggerDailyAutoBackup(afterRun, day2Morning), true);

    // Disabled -> never triggers
    assert.equal(
      shouldTriggerDailyAutoBackup({ ...DEFAULT_AUTO_BACKUP_STATE, enabled: false }, day2Morning),
      false
    );
  });

  await t.test('parses auto-backup localStorage state safely with defaults', () => {
    assert.deepEqual(parseAutoBackupState(null), DEFAULT_AUTO_BACKUP_STATE);
    assert.deepEqual(parseAutoBackupState('{bad-json'), DEFAULT_AUTO_BACKUP_STATE);

    const parsed = parseAutoBackupState(
      JSON.stringify({
        enabled: false,
        lastAutoBackupDate: '2026-12-12',
        lastAutoBackupAt: '2026-12-12T10:00:00.000Z',
        lastFilename: 'omans-daily-backup-2026-12-12.json',
      })
    );
    assert.equal(parsed.enabled, false);
    assert.equal(parsed.lastAutoBackupDate, '2026-12-12');
    assert.equal(parsed.lastFilename, 'omans-daily-backup-2026-12-12.json');
  });

  await t.test('builds and validates full backup snapshots (including v1 & v2 formats)', () => {
    const payload = buildBackupPayload({
      settings: DEFAULT_SITE_SETTINGS,
      users: [
        {
          uid: 'shop-1',
          email: 'shop@example.com',
          fullName: 'Amina',
          shopName: 'Fresh Mart',
          role: 'shop',
          businessTitle: 'Retail Partner',
          accountStatus: 'active',
          profileComplete: true,
          creditLimit: 50000,
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      categories: [
        {
          id: 'cat-1',
          name: 'Snacks',
          slug: 'snacks',
          active: true,
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      products: [],
      orders: [],
      payments: [],
      shopLedgers: [],
      stockMovements: [],
      offlineSales: [],
      expenses: [],
      deliveryRoutes: [],
      conversations: [],
      messagesByConversation: {},
      notifications: [],
      auditLogs: [],
    });

    const json = JSON.stringify(payload);
    const result = parseAndValidateBackupJson(json);
    assert.equal(result.valid, true);
    if (result.valid) {
      assert.equal(result.counts.settings, 1);
      assert.equal(result.counts.users, 1);
      assert.equal(result.counts.categories, 1);
      assert.equal(result.totalRecords, 3);
      assert.equal(result.warnings.length, 0);
    }

    // Legacy v1 snapshot without backupVersion or counts still parses cleanly
    const legacyResult = parseAndValidateBackupJson(
      JSON.stringify({
        exportedAt: '2026-11-01T00:00:00.000Z',
        products: [{ id: 'p1', name: 'Chips' }, { bad: true }],
      })
    );
    assert.equal(legacyResult.valid, true);
    if (legacyResult.valid) {
      assert.equal(legacyResult.counts.products, 1);
      assert.equal(legacyResult.warnings.length, 1);
    }

    // Invalid JSON or unrelated schema fails cleanly
    assert.equal(parseAndValidateBackupJson('not json').valid, false);
    assert.equal(parseAndValidateBackupJson(JSON.stringify({ hello: 'world' })).valid, false);
    assert.equal(parseAndValidateBackupJson(JSON.stringify({ products: [] })).valid, false);
  });

  await t.test('chunks large restore write lists safely within Firestore batch limits', () => {
    const list = Array.from({ length: 750 }, (_, i) => i);
    const chunks = chunkArray(list, 350);
    assert.equal(chunks.length, 3);
    assert.equal(chunks[0].length, 350);
    assert.equal(chunks[1].length, 350);
    assert.equal(chunks[2].length, 50);
  });
});
