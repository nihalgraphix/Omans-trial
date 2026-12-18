import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RESET_CONFIRMATION_PHRASE,
  collectLocalStorageKeysToClear,
  computeResetSummary,
  isResetConfirmationValid,
  shouldDeleteUserOnReset,
} from './systemReset';

test('System Reset utilities', async (t) => {
  await t.test('validates exact confirmation phrase with whitespace trimming', () => {
    assert.equal(isResetConfirmationValid(RESET_CONFIRMATION_PHRASE), true);
    assert.equal(isResetConfirmationValid(`  ${RESET_CONFIRMATION_PHRASE}  `), true);
    assert.equal(isResetConfirmationValid('delete all data'), false);
    assert.equal(isResetConfirmationValid('DELETE ALL'), false);
    assert.equal(isResetConfirmationValid(''), false);
  });

  await t.test('computes accurate record summary and respects deleteShopAccounts toggle', () => {
    const counts = {
      shopAccounts: 4,
      categories: 3,
      products: 12,
      orders: 20,
      payments: 15,
      ledgers: 35,
      stockMovements: 18,
      offlineSales: 5,
      expenses: 6,
      deliveryRoutes: 2,
      conversations: 4,
      notifications: 9,
      auditLogs: 40,
    };

    const full = computeResetSummary(counts, { deleteShopAccounts: true });
    assert.equal(full.totalRecords, 173);
    assert.equal(full.hasAnyData, true);
    assert.equal(full.items.length, 6);
    assert.equal(full.items[0]?.count, 4);

    const keepShops = computeResetSummary(counts, { deleteShopAccounts: false });
    assert.equal(keepShops.totalRecords, 169);
    assert.equal(keepShops.items.length, 5);
  });

  await t.test('never deletes Executive Admin or super_admin records', () => {
    assert.equal(
      shouldDeleteUserOnReset(
        { uid: 'admin-1', role: 'super_admin', email: 'nihal.graphix@gmail.com' },
        'admin-1',
        'nihal.graphix@gmail.com'
      ),
      false
    );
    assert.equal(
      shouldDeleteUserOnReset(
        { uid: 'other-uid', role: 'super_admin', email: 'other@example.com' },
        'admin-1',
        'nihal.graphix@gmail.com'
      ),
      false
    );
    assert.equal(
      shouldDeleteUserOnReset(
        { uid: 'alt-admin', role: 'shop', email: 'NIHAL.GRAPHIX@GMAIL.COM' },
        'admin-1',
        'nihal.graphix@gmail.com'
      ),
      false
    );
    assert.equal(
      shouldDeleteUserOnReset(
        { uid: 'shop-123', role: 'shop', email: 'freshmart@example.com' },
        'admin-1',
        'nihal.graphix@gmail.com'
      ),
      true
    );
  });

  await t.test('clears OMANS local cache keys while preserving theme and optional brand cache', () => {
    const keys = [
      'omans_theme',
      'omans_brand_cache_v1',
      'omans_daily_auto_backup_v1',
      'omans_guest_cart',
      'omans_user_data_v1_shop123',
      'omans_chat_custom_stickers_v1_shop123',
      'unrelated_app_key',
    ];

    assert.deepEqual(collectLocalStorageKeysToClear(keys, { resetWebSettings: true }), [
      'omans_brand_cache_v1',
      'omans_daily_auto_backup_v1',
      'omans_guest_cart',
      'omans_user_data_v1_shop123',
      'omans_chat_custom_stickers_v1_shop123',
    ]);

    assert.deepEqual(collectLocalStorageKeysToClear(keys, { resetWebSettings: false }), [
      'omans_daily_auto_backup_v1',
      'omans_guest_cart',
      'omans_user_data_v1_shop123',
      'omans_chat_custom_stickers_v1_shop123',
    ]);
  });
});
