import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeInventoryForecasts,
  computeProductProfitability,
  computeReceivablesAging,
  parseBulkProductsCsv,
  parseQuickOrderCsv,
} from './intelligence';
import type { Category, OfflineSale, Order, Product, ShopLedgerEntry, UserProfile } from '../types';

const NOW = new Date('2026-06-30T12:00:00Z').getTime();
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

const sampleProducts: Product[] = [
  {
    id: 'p1',
    name: 'Refined Sunflower Oil 15L',
    sku: 'OIL-15L',
    categoryId: 'cat-1',
    categoryName: 'Edible Oils',
    unitType: 'Tin',
    purchaseCost: 1500,
    wholesalePrice: 2000,
    availableStock: 10,
    reservedStock: 2,
    minStockLevel: 12,
    enabled: true,
    featured: true,
    archived: false,
    createdAt: daysAgo(90),
    updatedAt: daysAgo(1),
  },
  {
    id: 'p2',
    name: 'Premium Basmati Rice 25kg',
    sku: 'RICE-25',
    categoryId: 'cat-2',
    categoryName: 'Grains',
    unitType: 'Bag',
    purchaseCost: 2200,
    wholesalePrice: 2800,
    availableStock: 60,
    reservedStock: 0,
    minStockLevel: 10,
    enabled: true,
    featured: false,
    archived: false,
    createdAt: daysAgo(90),
    updatedAt: daysAgo(1),
  },
  {
    id: 'p3',
    name: 'Slow Moving Spice Carton',
    sku: 'SPC-09',
    categoryId: 'cat-2',
    categoryName: 'Grains',
    unitType: 'Carton',
    purchaseCost: 500,
    wholesalePrice: 700,
    availableStock: 120,
    reservedStock: 0,
    minStockLevel: 10,
    enabled: true,
    featured: false,
    archived: false,
    createdAt: daysAgo(90),
    updatedAt: daysAgo(1),
  },
];

const sampleOrders: Order[] = [
  {
    id: 'o1',
    orderNumber: 'ORD-001',
    shopId: 'shop-1',
    shopName: 'Metro Mart',
    deliveryAddress: 'MG Road',
    status: 'Delivered',
    items: [
      {
        productId: 'p1',
        productName: 'Refined Sunflower Oil 15L',
        sku: 'OIL-15L',
        unitType: 'Tin',
        quantity: 60,
        unitPrice: 2000,
        purchaseCost: 1500,
        discountPercent: 0,
        lineTotal: 120000,
        lineCost: 90000,
      },
    ],
    subtotal: 120000,
    discountTotal: 0,
    deliveryCharge: 0,
    grandTotal: 120000,
    costOfGoods: 90000,
    cashReceived: 40000,
    outstandingBalance: 80000,
    paymentStatus: 'Partial',
    statusHistory: [],
    createdAt: daysAgo(20),
    updatedAt: daysAgo(19),
  },
  {
    id: 'o2',
    orderNumber: 'ORD-002',
    shopId: 'shop-2',
    shopName: 'City Grocers',
    deliveryAddress: 'Link Road',
    status: 'Approved',
    items: [
      {
        productId: 'p2',
        productName: 'Premium Basmati Rice 25kg',
        sku: 'RICE-25',
        unitType: 'Bag',
        quantity: 10,
        unitPrice: 2800,
        purchaseCost: 2200,
        discountPercent: 0,
        lineTotal: 28000,
        lineCost: 22000,
      },
    ],
    subtotal: 28000,
    discountTotal: 0,
    deliveryCharge: 0,
    grandTotal: 28000,
    costOfGoods: 22000,
    cashReceived: 28000,
    outstandingBalance: 0,
    paymentStatus: 'Paid',
    statusHistory: [],
    createdAt: daysAgo(5),
    updatedAt: daysAgo(4),
  },
  {
    id: 'o3',
    orderNumber: 'ORD-003',
    shopId: 'shop-1',
    shopName: 'Metro Mart',
    deliveryAddress: 'MG Road',
    status: 'Delivered',
    items: [],
    subtotal: 30000,
    discountTotal: 0,
    deliveryCharge: 0,
    grandTotal: 30000,
    costOfGoods: 20000,
    cashReceived: 0,
    outstandingBalance: 30000,
    paymentStatus: 'Unpaid',
    statusHistory: [],
    createdAt: daysAgo(40),
    updatedAt: daysAgo(39),
  },
];

const sampleOffline: OfflineSale[] = [
  {
    id: 'off-1',
    transactionId: 'OFF-1',
    customerName: 'Counter Cash',
    items: [
      {
        productId: 'p2',
        productName: 'Premium Basmati Rice 25kg',
        sku: 'RICE-25',
        quantity: 5,
        unitPrice: 2800,
        purchaseCost: 2200,
        lineTotal: 14000,
        lineCost: 11000,
      },
    ],
    subtotal: 14000,
    discount: 0,
    grandTotal: 14000,
    costOfGoods: 11000,
    cashReceived: 14000,
    outstandingBalance: 0,
    paymentMethod: 'Cash',
    reversed: false,
    createdAt: daysAgo(3),
  },
];

const sampleShops: UserProfile[] = [
  {
    uid: 'shop-1',
    email: 'metro@example.com',
    fullName: 'Metro Owner',
    role: 'vip_shop',
    businessTitle: 'VIP Wholesale Shop',
    accountStatus: 'active',
    profileComplete: true,
    shopName: 'Metro Mart',
    creditLimit: 100000,
    createdAt: daysAgo(120),
    updatedAt: daysAgo(1),
  },
  {
    uid: 'shop-2',
    email: 'city@example.com',
    fullName: 'City Owner',
    role: 'shop',
    businessTitle: 'Registered Shop',
    accountStatus: 'active',
    profileComplete: true,
    shopName: 'City Grocers',
    creditLimit: 50000,
    createdAt: daysAgo(120),
    updatedAt: daysAgo(1),
  },
];

const sampleCategories: Category[] = [
  { id: 'cat-1', name: 'Edible Oils', slug: 'edible-oils', active: true, createdAt: daysAgo(90), updatedAt: daysAgo(90) },
  { id: 'cat-2', name: 'Grains', slug: 'grains', active: true, createdAt: daysAgo(90), updatedAt: daysAgo(90) },
];

describe('Business Intelligence Engine', () => {
  it('computes inventory velocity, days of cover, risk levels, and reorder qty', () => {
    const res = computeInventoryForecasts(sampleProducts, sampleOrders, sampleOffline, {
      lookbackDays: 30,
      targetCoverDays: 30,
      nowMs: NOW,
    });
    assert.equal(res.criticalCount, 1);
    assert.equal(res.overstockCount, 1);

    const oil = res.rows.find((r) => r.productId === 'p1');
    assert.ok(oil);
    assert.equal(oil.riskLevel, 'Critical');
    assert.equal(oil.dailyVelocity, 2);
    assert.equal(oil.daysOfCover, 5);
    assert.equal(oil.suggestedReorderQty, 50);
    assert.equal(oil.estimatedReorderCost, 75000);

    const spice = res.rows.find((r) => r.productId === 'p3');
    assert.ok(spice);
    assert.equal(spice.riskLevel, 'Overstock');
  });

  it('buckets receivables aging and flags over-limit shops', () => {
    const ledgers: ShopLedgerEntry[] = [];
    const aging = computeReceivablesAging(sampleOrders, sampleShops, ledgers, NOW);
    assert.equal(aging.totalReceivables, 110000);
    assert.equal(aging.totalOverdue15Plus, 110000);
    assert.equal(aging.overLimitShopsCount, 1);

    const b1630 = aging.buckets.find((b) => b.key === '16-30d');
    const b30p = aging.buckets.find((b) => b.key === '30+d');
    assert.equal(b1630?.amount, 80000);
    assert.equal(b30p?.amount, 30000);

    const metro = aging.shopRisks.find((s) => s.shopId === 'shop-1');
    assert.ok(metro);
    assert.equal(metro.riskTier, 'Over Limit');
    assert.equal(metro.creditUtilizationPct, 110);
  });

  it('computes SKU gross margin, sell-through, and ABC revenue classes', () => {
    const rows = computeProductProfitability(sampleProducts, sampleOrders, sampleOffline);
    const oil = rows.find((r) => r.productId === 'p1');
    const rice = rows.find((r) => r.productId === 'p2');
    const spice = rows.find((r) => r.productId === 'p3');

    assert.ok(oil && rice && spice);
    assert.equal(oil.abcClass, 'A');
    assert.equal(oil.revenue, 120000);
    assert.equal(oil.grossProfit, 30000);
    assert.equal(oil.marginPct, 25);

    assert.equal(rice.unitsSold, 15);
    assert.equal(rice.revenue, 42000);
    assert.equal(rice.abcClass, 'A');

    assert.equal(spice.abcClass, 'C');
    assert.equal(spice.unitsSold, 0);
  });

  it('parses shop quick-order CSV/text and caps quantities to available stock', () => {
    const raw = [
      'SKU, Quantity',
      'oil-15l, 15',
      'RICE-25, 4',
      'UNKNOWN-SKU, 2',
      'RICE-25, abc',
    ].join('\n');

    const parsed = parseQuickOrderCsv(raw, sampleProducts);
    assert.equal(parsed.matched.length, 2);
    assert.equal(parsed.errors.length, 2);

    const oilLine = parsed.matched.find((m) => m.productId === 'p1');
    assert.ok(oilLine);
    assert.equal(oilLine.requestedQty, 15);
    assert.equal(oilLine.acceptedQty, 10);
    assert.equal(oilLine.cappedToStock, true);
    assert.equal(parsed.totalUnits, 14);

    // When stock enforcement is OFF, 0-stock SKUs and above-stock quantities are accepted without capping
    const withZeroStock = [
      ...sampleProducts,
      { ...sampleProducts[0], id: 'p-oos', sku: 'OOS-01', name: 'Zero Stock Oil', availableStock: 0 },
    ];
    const unrestricted = parseQuickOrderCsv('oil-15l, 25\nOOS-01, 6', withZeroStock, {
      enforceStock: false,
    });
    assert.equal(unrestricted.errors.length, 0);
    assert.equal(unrestricted.matched.length, 2);
    assert.equal(unrestricted.matched[0].acceptedQty, 25);
    assert.equal(unrestricted.matched[0].cappedToStock, false);
    assert.equal(unrestricted.matched[1].acceptedQty, 6);
    assert.equal(unrestricted.totalUnits, 31);
  });

  it('parses bulk admin product import CSV with validation and category lookup', () => {
    const csv = [
      'SKU,Name,Category,Unit,PurchaseCost,WholesalePrice,Stock,MinStock,Barcode',
      'NEW-01,"Cold Pressed Oil, 5L",Edible Oils,Tin,800,1050,40,10,8901234',
      'NEW-02,Wheat Flour 50kg,Grains,Bag,1400,1750,25,8,',
      'BAD-01,Missing Price,Grains,Bag,100,0,10,5,',
    ].join('\n');

    const res = parseBulkProductsCsv(csv, sampleCategories);
    assert.equal(res.validRows.length, 2);
    assert.equal(res.errors.length, 1);
    assert.equal(res.validRows[0].name, 'Cold Pressed Oil, 5L');
    assert.equal(res.validRows[0].categoryId, 'cat-1');
    assert.equal(res.validRows[0].wholesalePrice, 1050);
  });
});
