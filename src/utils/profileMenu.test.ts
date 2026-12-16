import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProfileMenuActions, buildStoreSharePayload } from './profileMenu';

test('buildProfileMenuActions returns admin-specific profile actions and badges', () => {
  const items = buildProfileMenuActions({
    isSuperAdmin: true,
    unreadMessages: 3,
    pendingOrdersCount: 5,
  });

  assert.deepEqual(
    items.map((i) => ({ id: i.id, label: i.label, nav: i.targetNavTab, profileTab: i.targetProfileTab, badge: i.badge })),
    [
      { id: 'my-profile', label: 'My profile', nav: 'admin-profile', profileTab: 'overview', badge: undefined },
      { id: 'orders', label: 'Orders', nav: 'orders', profileTab: undefined, badge: 5 },
      { id: 'messages', label: 'Messages', nav: 'messages', profileTab: undefined, badge: 3 },
      { id: 'account-settings', label: 'Account settings', nav: 'system-settings', profileTab: undefined, badge: undefined },
    ]
  );
});

test('buildProfileMenuActions returns shop-specific profile actions routing Account settings to account tab', () => {
  const items = buildProfileMenuActions({
    isSuperAdmin: false,
    unreadMessages: 0,
    pendingOrdersCount: 2,
  });

  assert.deepEqual(
    items.map((i) => ({ id: i.id, label: i.label, nav: i.targetNavTab, profileTab: i.targetProfileTab, badge: i.badge })),
    [
      { id: 'my-profile', label: 'My profile', nav: 'shop-profile', profileTab: 'overview', badge: undefined },
      { id: 'orders', label: 'My orders', nav: 'shop-orders', profileTab: undefined, badge: undefined },
      { id: 'messages', label: 'Messages', nav: 'messages', profileTab: undefined, badge: undefined },
      { id: 'account-settings', label: 'Account settings', nav: 'shop-profile', profileTab: 'account', badge: undefined },
    ]
  );
});

test('buildStoreSharePayload formats brand title, optional tagline, and origin URL', () => {
  assert.deepEqual(
    buildStoreSharePayload({
      brandName: "Oman's",
      tagline: 'Foods & Beverages',
      origin: 'https://example.com',
    }),
    {
      title: "Oman's",
      text: "Browse and order wholesale products from Oman's — Foods & Beverages.",
      url: 'https://example.com',
    }
  );
});
