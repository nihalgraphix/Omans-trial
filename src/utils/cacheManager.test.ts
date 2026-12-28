import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTO_JUNK_CLEANUP_STORAGE_KEY,
  estimateStorageBytes,
  formatCacheSize,
  isDisposableCacheKey,
  isProtectedStorageKey,
  partitionLocalStorageKeys,
  partitionSessionStorageKeys,
} from './cacheManager';
import { AUTO_BACKUP_STORAGE_KEY } from './backup';
import { BRAND_CACHE_KEY } from './brandLogo';
import { ACCENT_CACHE_KEY } from './themeColor';

describe('Safe App Cache Manager', () => {
  it('protects Firebase Auth, theme preferences, and daily auto-backup state', () => {
    assert.equal(isProtectedStorageKey('firebase:authUser:AIza:[DEFAULT]'), true);
    assert.equal(isProtectedStorageKey('firebase:host:project.firebaseio.com'), true);
    assert.equal(isProtectedStorageKey('__firebase_pending_redirect'), true);
    assert.equal(isProtectedStorageKey('verve_theme'), true);
    assert.equal(isProtectedStorageKey('omans_theme'), true);
    assert.equal(isProtectedStorageKey('theme'), true);
    assert.equal(isProtectedStorageKey(AUTO_BACKUP_STORAGE_KEY), true);
    assert.equal(isProtectedStorageKey(AUTO_JUNK_CLEANUP_STORAGE_KEY), true);
    assert.equal(isProtectedStorageKey('omans_user_data_v1_shop123'), true);
    assert.equal(isProtectedStorageKey('omans_quick_notes_v1_shop123'), true);
    assert.equal(isProtectedStorageKey('omans_quick_notes_v1_guest'), true);
    assert.equal(isProtectedStorageKey('omans_public_catalog_cache_v1'), true);
    assert.equal(isProtectedStorageKey('omans_last_role_v1'), true);
    assert.equal(isProtectedStorageKey('omans_chat_custom_stickers_v1_shop123'), true);
    assert.equal(isProtectedStorageKey('omans_google_photo_v1_shop123'), true);

    assert.equal(isDisposableCacheKey('firebase:authUser:AIza:[DEFAULT]'), false);
    assert.equal(isDisposableCacheKey('verve_theme'), false);
    assert.equal(isDisposableCacheKey(AUTO_BACKUP_STORAGE_KEY), false);
    assert.equal(isDisposableCacheKey(AUTO_JUNK_CLEANUP_STORAGE_KEY), false);
    assert.equal(isDisposableCacheKey('omans_user_data_v1_shop123'), false);
    assert.equal(isDisposableCacheKey('omans_quick_notes_v1_shop123'), false);
    assert.equal(isDisposableCacheKey('omans_public_catalog_cache_v1'), false);
    assert.equal(isDisposableCacheKey('omans_last_role_v1'), false);
    assert.equal(isDisposableCacheKey('omans_chat_custom_stickers_v1_shop123'), false);
  });

  it('preserves recent brand & accent startup caches when preserveRecentStartupCache is enabled', () => {
    const keys = [
      BRAND_CACHE_KEY,
      ACCENT_CACHE_KEY,
      'omans_temp_preview_cache',
      'tmp_draft_filter',
      AUTO_JUNK_CLEANUP_STORAGE_KEY,
    ];
    const { removable, preserved } = partitionLocalStorageKeys(keys, {
      preserveRecentStartupCache: true,
    });
    assert.deepEqual(removable, ['omans_temp_preview_cache', 'tmp_draft_filter']);
    assert.deepEqual(preserved, [BRAND_CACHE_KEY, ACCENT_CACHE_KEY, AUTO_JUNK_CLEANUP_STORAGE_KEY]);
  });

  it('targets disposable UI/brand/accent caches while preserving unrelated & protected keys', () => {
    const keys = [
      BRAND_CACHE_KEY,
      ACCENT_CACHE_KEY,
      'verve_guest_cart',
      'omans_temp_preview_cache',
      'verve_theme',
      AUTO_BACKUP_STORAGE_KEY,
      'firebase:authUser:key:[DEFAULT]',
      'custom_user_note_other_app',
    ];

    const { removable, preserved } = partitionLocalStorageKeys(keys);

    assert.deepEqual(removable, [
      BRAND_CACHE_KEY,
      ACCENT_CACHE_KEY,
      'verve_guest_cart',
      'omans_temp_preview_cache',
    ]);
    assert.deepEqual(preserved, [
      'verve_theme',
      AUTO_BACKUP_STORAGE_KEY,
      'firebase:authUser:key:[DEFAULT]',
      'custom_user_note_other_app',
    ]);
  });

  it('clears temporary sessionStorage keys without touching Firebase session auth keys', () => {
    const sessionKeys = [
      'firebase:redirectUser:key:[DEFAULT]',
      'temp_scroll_pos',
      'draft_search_filter',
    ];
    const { removable, preserved } = partitionSessionStorageKeys(sessionKeys);
    assert.deepEqual(removable, ['temp_scroll_pos', 'draft_search_filter']);
    assert.deepEqual(preserved, ['firebase:redirectUser:key:[DEFAULT]']);
  });

  it('estimates storage size and formats human-readable byte labels', () => {
    const bytes = estimateStorageBytes([
      ['abc', '12345'], // 8 chars * 2 = 16 bytes
      ['k', null], // 1 char * 2 = 2 bytes
    ]);
    assert.equal(bytes, 18);
    assert.equal(formatCacheSize(0), '0 B');
    assert.equal(formatCacheSize(512), '512 B');
    assert.equal(formatCacheSize(2048), '2.0 KB');
    assert.equal(formatCacheSize(1.5 * 1024 * 1024), '1.50 MB');
  });
});
