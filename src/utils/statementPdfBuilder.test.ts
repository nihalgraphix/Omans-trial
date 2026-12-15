import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCustomerStatementFromLedger,
  buildStatementFilename,
  buildStatementNumber,
  prepareCustomerTradeStatementData,
  prepareOfflineCollectionStatementData,
  preparePaymentCollectionStatementData,
} from './statementPdfBuilder';
import type { OfflineSale, Order, PaymentRecord, ShopLedgerEntry, UserProfile } from '../types';

const sampleShop: UserProfile = {
  uid: 'shop-al-noor',
  email: 'noor@alnoor.om',
  fullName: 'Noor Al-Harthi',
  shopName: "Al Noor Traders & Market",
  phone: '+968 9123 4567',
  shopAddress: 'Ruwi High Street, Muscat',
  gstNumber: 'OM-VAT-88210',
  role: 'shop',
  accountStatus: 'active',
  businessTitle: 'Wholesale Grocery',
  profileComplete: true,
  creditLimit: 2000,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const sampleOrders: Order[] = [
  {
    id: 'ord-1',
    orderNumber: 'ORD-5001',
    shopId: 'shop-al-noor',
    shopName: "Al Noor Traders & Market",
    items: [
      {
        productId: 'p1',
        productName: 'Oman Dates 1kg',
        sku: 'OM-01',
        unitType: 'Box',
        quantity: 10,
        unitPrice: 120,
        purchaseCost: 85,
        discountPercent: 0,
        lineTotal: 1200,
        lineCost: 850,
      },
    ],
    subtotal: 1200,
    discountTotal: 0,
    deliveryAddress: 'Ruwi High Street',
    deliveryCharge: 0,
    grandTotal: 1200,
    costOfGoods: 850,
    cashReceived: 400,
    outstandingBalance: 800,
    status: 'Approved',
    paymentStatus: 'Partial',
    statusHistory: [],
    createdAt: '2026-04-10T09:00:00.000Z',
    updatedAt: '2026-04-10T09:00:00.000Z',
  },
  {
    id: 'ord-2',
    orderNumber: 'ORD-5002',
    shopId: 'shop-al-noor',
    shopName: "Al Noor Traders & Market",
    items: [
      {
        productId: 'p2',
        productName: 'Cardamom Tea Pack',
        sku: 'OM-02',
        unitType: 'Case',
        quantity: 5,
        unitPrice: 100,
        purchaseCost: 70,
        discountPercent: 0,
        lineTotal: 500,
        lineCost: 350,
      },
    ],
    subtotal: 500,
    discountTotal: 0,
    deliveryAddress: 'Ruwi High Street',
    deliveryCharge: 0,
    grandTotal: 500,
    costOfGoods: 350,
    cashReceived: 500,
    outstandingBalance: 0,
    status: 'Completed',
    paymentStatus: 'Paid',
    statusHistory: [],
    createdAt: '2026-04-08T09:00:00.000Z',
    updatedAt: '2026-04-08T12:00:00.000Z',
  },
];

const sampleLedgers: ShopLedgerEntry[] = [
  {
    id: 'l-1',
    shopId: 'shop-al-noor',
    shopName: "Al Noor Traders & Market",
    entryType: 'order_debit',
    referenceId: 'ORD-5002',
    description: 'Order ORD-5002 approved',
    debit: 500,
    credit: 0,
    createdAt: '2026-04-08T09:00:00.000Z',
  },
  {
    id: 'l-2',
    shopId: 'shop-al-noor',
    shopName: "Al Noor Traders & Market",
    entryType: 'cash_credit',
    referenceId: 'RCP-5002',
    description: 'Cash payment received',
    debit: 0,
    credit: 500,
    createdAt: '2026-04-08T12:00:00.000Z',
  },
  {
    id: 'l-3',
    shopId: 'shop-al-noor',
    shopName: "Al Noor Traders & Market",
    entryType: 'order_debit',
    referenceId: 'ORD-5001',
    description: 'Order ORD-5001 approved',
    debit: 1200,
    credit: 0,
    createdAt: '2026-04-10T09:00:00.000Z',
  },
  {
    id: 'l-4',
    shopId: 'shop-al-noor',
    shopName: "Al Noor Traders & Market",
    entryType: 'cash_credit',
    referenceId: 'RCP-5001',
    description: 'Partial cash collection',
    debit: 0,
    credit: 400,
    createdAt: '2026-04-10T11:30:00.000Z',
  },
];

test('buildStatementNumber and buildStatementFilename format clean safe identifiers', () => {
  const fixedDate = new Date(2026, 3, 15, 9, 5, 0);
  assert.equal(buildStatementNumber('LED', fixedDate), 'LED-20260415-0905');
  assert.equal(
    buildStatementFilename('Trade Statement', "Al Noor Traders & Market", new Date('2026-04-15T10:00:00.000Z')),
    'Trade-Statement-Al-Noor-Traders-Market-2026-04-15.pdf'
  );
});

test('buildCustomerStatementFromLedger computes accurate period totals, credit usage, and open orders', () => {
  const data = buildCustomerStatementFromLedger({
    shopId: 'shop-al-noor',
    shop: sampleShop,
    shopLedgers: sampleLedgers,
    orders: sampleOrders,
    periodPreset: 'all',
    now: new Date('2026-04-15T10:00:00.000Z'),
  });

  assert.equal(data.shopName, 'Al Noor Traders & Market');
  assert.equal(data.gstNumber, 'OM-VAT-88210');
  assert.equal(data.periodBilled, 1700);
  assert.equal(data.periodPaid, 900);
  assert.equal(data.closingBalance, 800);
  assert.equal(data.creditLimit, 2000);
  assert.equal(data.creditUsagePct, 40);
  assert.equal(data.rows.length, 4);
  assert.equal(data.openOrders.length, 1);
  assert.equal(data.openOrders[0].orderNumber, 'ORD-5001');
  assert.equal(data.totalOpenOrdersDue, 800);
});

test('prepareCustomerTradeStatementData preserves shop perspective and variance badge when present', () => {
  const data = prepareCustomerTradeStatementData({
    shopName: 'Al Noor',
    shop: sampleShop,
    rows: [],
    closingBalance: -150,
    isReconciled: false,
    reconciliationVariance: 25,
    perspective: 'shop',
  });

  assert.equal(data.accountStatusTone, 'positive');
  assert.equal(data.creditUsagePct, 0);
  assert.equal(data.reconciliationLabel, 'Variance (25)');
});

test('preparePaymentCollectionStatementData aggregates method breakdown, receipts, and open order dues', () => {
  const receipts: PaymentRecord[] = [
    {
      id: 'p1',
      receiptNumber: 'RCP-101',
      shopId: 'shop-al-noor',
      shopName: 'Al Noor Traders & Market',
      orderId: 'ord-1',
      orderNumber: 'ORD-5001',
      amount: 400,
      method: 'Cash Collection',
      source: 'online',
      idempotencyKey: 'k1',
      collectedBy: 'Salim',
      createdAt: '2026-04-10T11:30:00.000Z',
    },
    {
      id: 'p2',
      receiptNumber: 'RCP-102',
      shopId: 'shop-al-noor',
      shopName: 'Al Noor Traders & Market',
      orderId: 'ord-2',
      orderNumber: 'ORD-5002',
      amount: 500,
      method: 'Cash on Delivery',
      source: 'online',
      idempotencyKey: 'k2',
      createdAt: '2026-04-08T12:00:00.000Z',
    },
  ];

  const statement = preparePaymentCollectionStatementData({
    periodLabel: 'April 2026',
    filterSummary: 'All Statuses',
    totalReceivables: 1400,
    onlineReceivables: 800,
    offlineReceivables: 600,
    enrichedReceipts: [
      {
        payment: receipts[0],
        items: [
          {
            productId: 'p1',
            productName: 'Oman Dates 1kg',
            sku: 'OM-01',
            unitType: 'Box',
            quantity: 10,
            unitPrice: 120,
            lineTotal: 1200,
          },
        ],
        orderTotal: 1200,
        status: 'Pending Payment',
        remainingBalance: 800,
      },
      {
        payment: receipts[1],
        items: [],
        orderTotal: 500,
        status: 'Completed',
        remainingBalance: 0,
      },
    ],
    pendingOrders: [
      {
        order: sampleOrders[0],
        received: 400,
        remaining: 800,
        status: 'Pending Payment',
      },
    ],
  });

  assert.equal(statement.totalCollectedPeriod, 900);
  assert.equal(statement.receiptCount, 2);
  assert.equal(statement.openOrderCount, 1);
  assert.equal(statement.pendingOrderTotalDue, 800);
  assert.equal(statement.methodBreakdown.length, 2);
  assert.equal(statement.methodBreakdown[0].method, 'Cash on Delivery');
  assert.equal(statement.methodBreakdown[0].totalAmount, 500);
  assert.equal(statement.receipts[0].itemsSummary, 'Oman Dates 1kg x10');
});

test('prepareOfflineCollectionStatementData computes billed, collected, due, and settled counts accurately', () => {
  const sales: OfflineSale[] = [
    {
      id: 'off-1',
      transactionId: 'OFF-101',
      customerName: 'Muttrah Mini Mart',
      customerPhone: '+968 9000 1111',
      items: [
        {
          productId: 'p1',
          productName: 'Mango Juice Pack',
          sku: 'MJ-01',
          unitType: 'Pack',
          quantity: 12,
          unitPrice: 50,
          purchaseCost: 35,
          lineTotal: 600,
          lineCost: 420,
        },
      ],
      subtotal: 600,
      discount: 0,
      grandTotal: 600,
      costOfGoods: 420,
      cashReceived: 250,
      outstandingBalance: 350,
      paymentMethod: 'Cash Partial',
      reversed: false,
      createdAt: '2026-04-11T09:00:00.000Z',
    },
    {
      id: 'off-2',
      transactionId: 'OFF-102',
      customerName: 'Seeb Cash Buyer',
      items: [],
      subtotal: 300,
      discount: 0,
      grandTotal: 300,
      costOfGoods: 200,
      cashReceived: 300,
      outstandingBalance: 0,
      paymentMethod: 'Cash',
      reversed: false,
      createdAt: '2026-04-12T09:00:00.000Z',
    },
  ];

  const statement = prepareOfflineCollectionStatementData({
    sales,
    periodLabel: 'All Time',
    filterLabel: 'All Offline Bills',
  });

  assert.equal(statement.totalBilled, 900);
  assert.equal(statement.totalCollected, 550);
  assert.equal(statement.totalDue, 350);
  assert.equal(statement.openDueCount, 1);
  assert.equal(statement.settledCount, 1);
  assert.equal(statement.rows[0].itemsSummary, 'Mango Juice Pack x12');
});
