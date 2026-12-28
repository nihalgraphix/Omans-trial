import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_USER_SNAPSHOT_CHARS,
  getCustomStickersStorageKey,
  getUserSnapshotStorageKey,
  mergeCartItems,
  parseUserDataSnapshot,
  preserveSnapshotArraysIfUnconfirmed,
  serializeUserDataSnapshot,
  shouldFlushAdminOrdersMerge,
  shouldPreserveHydratedRecordsOnCacheEmpty,
} from './userPersistence';
import type { Order, UserProfile } from '../types';

const makeProfile = (overrides: Partial<UserProfile> = {}): UserProfile => ({
  uid: 'shop-uid-1',
  email: 'shop@example.com',
  fullName: 'Aarav Nair',
  role: 'shop',
  businessTitle: 'Registered Shop',
  accountStatus: 'active',
  profileComplete: true,
  shopName: 'Banyan Provisions',
  phone: '+91 9845000000',
  deliveryAddress: 'MG Road, Cochin',
  creditLimit: 0,
  savedLists: [
    {
      id: 'list-1',
      name: 'Weekly Tea Order',
      items: [{ productId: 'prod-1', quantity: 5 }],
      createdAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...overrides,
});

const makeOrder = (overrides: Partial<Order> = {}): Order => ({
  id: 'ord-1',
  orderNumber: 'ORD-1051',
  shopId: 'shop-uid-1',
  shopName: 'Banyan Provisions',
  deliveryAddress: 'MG Road, Cochin',
  status: 'Pending',
  items: [
    {
      productId: 'prod-1',
      productName: 'Assam Tea',
      sku: 'AT-1',
      unitType: 'Case',
      unitPrice: 500,
      discountPercent: 0,
      quantity: 2,
      lineTotal: 1000,
      purchaseCost: 350,
      lineCost: 700,
    },
  ],
  subtotal: 1000,
  discountTotal: 0,
  deliveryCharge: 0,
  grandTotal: 1000,
  costOfGoods: 700,
  cashReceived: 0,
  outstandingBalance: 1000,
  paymentStatus: 'Unpaid',
  statusHistory: [{ status: 'Pending', timestamp: '2026-12-01T00:00:00.000Z', actor: 'Aarav Nair' }],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...overrides,
});

test('userPersistence utilities', async (t) => {
  await t.test('round-trips a shop user snapshot across sign-out and sign-in with strict UID isolation', () => {
    const raw = serializeUserDataSnapshot({
      uid: 'shop-uid-1',
      profile: makeProfile(),
      cart: [{ productId: 'prod-1', quantity: 3 }],
      orders: [makeOrder()],
      payments: [],
      shopLedgers: [],
      conversations: [
        {
          id: 'shop-uid-1',
          shopId: 'shop-uid-1',
          shopName: 'Banyan Provisions',
          lastMessage: 'Need delivery by morning',
          unreadByAdmin: 0,
          unreadByShop: 1,
          updatedAt: '2026-12-02T00:00:00.000Z',
        },
      ],
      messagesByConversation: {
        'shop-uid-1': [
          {
            id: 'msg-1',
            senderUid: 'shop-uid-1',
            senderRole: 'shop',
            senderName: 'Banyan Provisions',
            text: 'Need delivery by morning',
            read: false,
            createdAt: '2026-12-02T00:00:00.000Z',
          },
        ],
      },
      notifications: [],
      lastActiveTab: 'shop-orders',
      updatedAt: 1700000000000,
    });

    assert.equal(getUserSnapshotStorageKey('shop-uid-1'), 'omans_user_data_v1_shop-uid-1');
    assert.equal(getCustomStickersStorageKey('shop-uid-1'), 'omans_chat_custom_stickers_v1_shop-uid-1');

    // Hydrates cleanly for matching UID
    const restored = parseUserDataSnapshot(raw, 'shop-uid-1');
    assert.ok(restored);
    assert.equal(restored.profile.shopName, 'Banyan Provisions');
    assert.equal(restored.profile.savedLists?.length, 1);
    assert.deepEqual(restored.cart, [{ productId: 'prod-1', quantity: 3 }]);
    assert.equal(restored.orders.length, 1);
    assert.equal(restored.messagesByConversation['shop-uid-1']?.length, 1);
    assert.equal(restored.lastActiveTab, 'shop-orders');

    // Strictly rejects hydration for a different user UID
    assert.equal(parseUserDataSnapshot(raw, 'shop-uid-2'), null);
  });

  await t.test('keeps serialized snapshot within storage size budget when messages have large media data URLs', () => {
    const hugeMedia = 'data:image/png;base64,' + 'B'.repeat(400_000);
    const raw = serializeUserDataSnapshot({
      uid: 'shop-uid-1',
      profile: makeProfile(),
      cart: [{ productId: 'prod-1', quantity: 2 }],
      orders: [makeOrder()],
      payments: [],
      shopLedgers: [],
      conversations: [],
      messagesByConversation: {
        'shop-uid-1': Array.from({ length: 4 }, (_, idx) => ({
          id: `m-${idx}`,
          senderUid: 'shop-uid-1',
          senderRole: 'shop',
          senderName: 'Banyan Provisions',
          text: 'Photo attachment',
          attachmentName: 'photo.png',
          attachmentType: 'image',
          attachmentUrl: hugeMedia,
          read: true,
          createdAt: '2026-12-02T00:00:00.000Z',
        })),
      },
      notifications: [],
    });

    assert.ok(raw.length <= MAX_USER_SNAPSHOT_CHARS);
    const restored = parseUserDataSnapshot(raw, 'shop-uid-1');
    assert.ok(restored);
    assert.deepEqual(restored.cart, [{ productId: 'prod-1', quantity: 2 }]);
    assert.equal(restored.orders.length, 1);
  });

  await t.test('merges saved account cart with temporary guest items without losing saved items', () => {
    assert.deepEqual(
      mergeCartItems(
        [
          { productId: 'prod-1', quantity: 4 },
          { productId: 'prod-2', quantity: 2 },
        ],
        [
          { productId: 'prod-2', quantity: 5 },
          { productId: 'prod-3', quantity: 1 },
        ]
      ),
      [
        { productId: 'prod-1', quantity: 4 },
        { productId: 'prod-2', quantity: 5 },
        { productId: 'prod-3', quantity: 1 },
      ]
    );
    assert.deepEqual(mergeCartItems([{ productId: 'prod-1', quantity: 2 }], []), [
      { productId: 'prod-1', quantity: 2 },
    ]);
  });

  await t.test('protects hydrated records from initial empty fromCache snapshots until server confirms', () => {
    // Initial empty cache emission must NOT wipe hydrated snapshot records
    assert.equal(
      shouldPreserveHydratedRecordsOnCacheEmpty({
        snapEmpty: true,
        fromCache: true,
        hasServerConfirmed: false,
        currentCount: 2,
      }),
      true
    );

    // Authoritative live server empty snapshot (e.g. after full web reset) MUST clear state
    assert.equal(
      shouldPreserveHydratedRecordsOnCacheEmpty({
        snapEmpty: true,
        fromCache: false,
        hasServerConfirmed: false,
        currentCount: 2,
      }),
      false
    );

    // Already server-confirmed empty state stays allowed
    assert.equal(
      shouldPreserveHydratedRecordsOnCacheEmpty({
        snapEmpty: true,
        fromCache: true,
        hasServerConfirmed: true,
        currentCount: 2,
      }),
      false
    );
  });

  await t.test('preserves saved snapshot arrays until server confirms each collection is empty', () => {
    const existing = parseUserDataSnapshot(
      serializeUserDataSnapshot({
        uid: 'admin-1',
        profile: makeProfile({ uid: 'admin-1', role: 'super_admin' }),
        cart: [{ productId: 'prod-1', quantity: 2 }],
        orders: [makeOrder({ id: 'ord-a' })],
        payments: [],
        shopLedgers: [],
        conversations: [],
        messagesByConversation: {
          'shop-1': [
            {
              id: 'm1',
              senderUid: 'shop-1',
              senderRole: 'shop',
              senderName: 'Shop',
              text: 'Hello',
              read: false,
              createdAt: '2026-12-01T00:00:00.000Z',
            },
          ],
        },
        notifications: [],
        users: [makeProfile()],
      }),
      'admin-1'
    );
    assert.ok(existing);

    const preserved = preserveSnapshotArraysIfUnconfirmed(
      existing,
      {
        uid: 'admin-1',
        profile: existing.profile,
        cart: [],
        orders: [],
        payments: [],
        shopLedgers: [],
        conversations: [],
        messagesByConversation: {},
        notifications: [],
        users: [],
      },
      {}
    );
    assert.equal(preserved.orders.length, 1);
    assert.equal(preserved.cart.length, 1);
    assert.equal(preserved.users?.length, 1);
    assert.equal(preserved.messagesByConversation['shop-1']?.length, 1);

    const clearedAfterConfirm = preserveSnapshotArraysIfUnconfirmed(
      existing,
      {
        uid: 'admin-1',
        profile: existing.profile,
        cart: [],
        orders: [],
        payments: [],
        shopLedgers: [],
        conversations: [],
        messagesByConversation: {},
        notifications: [],
        users: [],
      },
      { orders: true, adminOrders: true, groupOrders: true, cart: true, users: true }
    );
    assert.equal(clearedAfterConfirm.orders.length, 0);
    assert.equal(clearedAfterConfirm.cart.length, 0);
    assert.equal(clearedAfterConfirm.users?.length, 0);
  });

  await t.test('blocks flushing empty admin orders until both adminOrders and groupOrders confirm', () => {
    assert.equal(
      shouldFlushAdminOrdersMerge({
        mergedCount: 0,
        currentCount: 3,
        adminOrdersConfirmed: true,
        groupOrdersConfirmed: false,
      }),
      false
    );
    assert.equal(
      shouldFlushAdminOrdersMerge({
        mergedCount: 0,
        currentCount: 3,
        adminOrdersConfirmed: true,
        groupOrdersConfirmed: true,
      }),
      true
    );
    assert.equal(
      shouldFlushAdminOrdersMerge({
        mergedCount: 2,
        currentCount: 3,
        adminOrdersConfirmed: false,
        groupOrdersConfirmed: false,
      }),
      true
    );
  });
});
