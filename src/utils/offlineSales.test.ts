import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyOfflineDueCollection,
  calculateOfflineSaleSummary,
  createDraftLineForProduct,
  getOfflineSaleCollectionStatus,
  pickNextAvailableProduct,
  selectProductOnDraftLine,
  setOfflineSaleCashReceived,
  validateAndBuildOfflineSaleItems,
} from './offlineSales';
import { OfflineSale, Product } from '../types';

const sampleProducts: Product[] = [
  {
    id: 'prod-1',
    name: 'Oman Premium Dates 5kg',
    sku: 'OMN-DAT-001',
    barcode: '890123456001',
    categoryId: 'cat-1',
    categoryName: 'Dates',
    unitType: 'Box',
    purchaseCost: 420,
    wholesalePrice: 550,
    availableStock: 20,
    reservedStock: 0,
    minStockLevel: 5,
    enabled: true,
    featured: false,
    archived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'prod-2',
    name: 'Sparkling Mango Juice Case',
    sku: 'OMN-BEV-002',
    barcode: '890123456002',
    categoryId: 'cat-2',
    categoryName: 'Beverages',
    unitType: 'Case',
    purchaseCost: 260,
    wholesalePrice: 340,
    availableStock: 10,
    reservedStock: 0,
    minStockLevel: 3,
    enabled: true,
    featured: false,
    archived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

test('createDraftLineForProduct & selectProductOnDraftLine auto-fill selling price from product wholesalePrice', () => {
  const line = createDraftLineForProduct(sampleProducts[0], 'row-1', 3);
  assert.equal(line.productId, 'prod-1');
  assert.equal(line.unitPrice, 550);
  assert.equal(line.quantity, 3);

  const switched = selectProductOnDraftLine({ ...line, quantity: 15 }, sampleProducts[1]);
  assert.equal(switched.productId, 'prod-2');
  assert.equal(switched.unitPrice, 340);
  // Clamped to product 2 availableStock (10)
  assert.equal(switched.quantity, 10);
});

test('pickNextAvailableProduct chooses an unselected catalog product first', () => {
  const firstRow = createDraftLineForProduct(sampleProducts[0], 'row-1', 1);
  const next = pickNextAvailableProduct(sampleProducts, [firstRow]);
  assert.equal(next?.id, 'prod-2');
});

test('validateAndBuildOfflineSaleItems supports multiple products and consolidates identical product+price rows', () => {
  const result = validateAndBuildOfflineSaleItems(
    [
      { rowId: 'r1', productId: 'prod-1', quantity: 2, unitPrice: 550 },
      { rowId: 'r2', productId: 'prod-2', quantity: 3, unitPrice: 340 },
      { rowId: 'r3', productId: 'prod-1', quantity: 1, unitPrice: 550 },
    ],
    sampleProducts
  );
  assert.equal(result.valid, true);
  if (!result.valid) return;
  assert.equal(result.items.length, 2);
  assert.equal(result.items[0].quantity, 3);
  assert.equal(result.items[0].lineTotal, 1650);
  assert.equal(result.items[1].quantity, 3);
  assert.equal(result.items[1].lineTotal, 1020);
  assert.equal(result.subtotal, 2670);
  assert.equal(result.costOfGoods, 420 * 3 + 260 * 3);
});

test('validateAndBuildOfflineSaleItems blocks combined overselling across duplicate rows', () => {
  const result = validateAndBuildOfflineSaleItems(
    [
      { rowId: 'r1', productId: 'prod-2', quantity: 6, unitPrice: 340 },
      { rowId: 'r2', productId: 'prod-2', quantity: 5, unitPrice: 340 },
    ],
    sampleProducts
  );
  assert.equal(result.valid, false);
  if (result.valid) return;
  assert.match(result.error, /Insufficient stock/i);
});

test('calculateOfflineSaleSummary computes multi-product subtotal, discount, due balance, and paymentStatus', () => {
  const summary = calculateOfflineSaleSummary(
    [
      { rowId: 'r1', productId: 'prod-1', quantity: 2, unitPrice: 550 },
      { rowId: 'r2', productId: 'prod-2', quantity: 4, unitPrice: 340 },
    ],
    sampleProducts,
    60,
    1000
  );
  // Subtotal = 1100 + 1360 = 2460, Discount = 60 => Grand Total = 2400
  assert.equal(summary.lineCount, 2);
  assert.equal(summary.totalUnits, 6);
  assert.equal(summary.subtotal, 2460);
  assert.equal(summary.grandTotal, 2400);
  assert.equal(summary.cashReceived, 1000);
  assert.equal(summary.outstandingBalance, 1400);
  assert.equal(summary.paymentStatus, 'Partial');
});

test('applyOfflineDueCollection settles partial and full offline dues with history trail', () => {
  const baseSale: OfflineSale = {
    id: 'off-1',
    transactionId: 'OFF-4012',
    customerName: 'Al Noor Hypermarket',
    customerPhone: '+968 9123 4567',
    items: [
      {
        productId: 'prod-1',
        productName: 'Oman Premium Dates 5kg',
        sku: 'OMN-DAT-001',
        unitType: 'Box',
        quantity: 4,
        unitPrice: 550,
        purchaseCost: 420,
        lineTotal: 2200,
        lineCost: 1680,
      },
    ],
    subtotal: 2200,
    discount: 0,
    grandTotal: 2200,
    costOfGoods: 1680,
    cashReceived: 1000,
    outstandingBalance: 1200,
    paymentStatus: 'Partial',
    paymentMethod: 'Cash Partial',
    reversed: false,
    createdAt: '2026-04-01T10:00:00.000Z',
  };

  assert.equal(getOfflineSaleCollectionStatus(baseSale), 'Pending Payment');

  // Overpayment rejected
  const over = applyOfflineDueCollection(baseSale, 1500, {
    id: 'col-0',
    receiptNumber: 'OFC-1000',
    createdAt: '2026-04-02T10:00:00.000Z',
  });
  assert.equal(over.valid, false);

  // Partial collection accepted
  const partial = applyOfflineDueCollection(baseSale, 500, {
    id: 'col-1',
    receiptNumber: 'OFC-1001',
    collectedBy: 'Driver Ali',
    notes: 'First installment',
    createdAt: '2026-04-02T10:00:00.000Z',
  });
  assert.equal(partial.valid, true);
  if (!partial.valid) return;
  assert.equal(partial.cashReceived, 1500);
  assert.equal(partial.outstandingBalance, 700);
  assert.equal(partial.paymentStatus, 'Partial');
  assert.equal(partial.collectionHistory.length, 1);

  // Final settlement marks Paid / Completed
  const updatedSale: OfflineSale = {
    ...baseSale,
    cashReceived: partial.cashReceived,
    outstandingBalance: partial.outstandingBalance,
    paymentStatus: partial.paymentStatus,
    collectionHistory: partial.collectionHistory,
  };
  const final = applyOfflineDueCollection(updatedSale, 700, {
    id: 'col-2',
    receiptNumber: 'OFC-1002',
    createdAt: '2026-04-03T10:00:00.000Z',
  });
  assert.equal(final.valid, true);
  if (!final.valid) return;
  assert.equal(final.cashReceived, 2200);
  assert.equal(final.outstandingBalance, 0);
  assert.equal(final.paymentStatus, 'Paid');
  assert.equal(final.collectionHistory.length, 2);
  assert.equal(
    getOfflineSaleCollectionStatus({
      grandTotal: 2200,
      cashReceived: final.cashReceived,
      outstandingBalance: final.outstandingBalance,
    }),
    'Completed'
  );
});

test('setOfflineSaleCashReceived replaces total cash received directly instead of adding', () => {
  const baseSale: OfflineSale = {
    id: 'off-2',
    transactionId: 'OFF-5001',
    customerName: 'Gulf Mart',
    items: [],
    subtotal: 2000,
    discount: 0,
    grandTotal: 2000,
    costOfGoods: 1400,
    cashReceived: 800,
    outstandingBalance: 1200,
    paymentStatus: 'Partial',
    paymentMethod: 'Cash Partial',
    reversed: false,
    createdAt: '2026-04-01T10:00:00.000Z',
  };

  // Editing from 800 to 1500 sets total to 1500 (delta +700), not 2300
  const raised = setOfflineSaleCashReceived(baseSale, 1500, {
    id: 'col-a',
    receiptNumber: 'OFC-2001',
    createdAt: '2026-04-02T10:00:00.000Z',
  });
  assert.equal(raised.valid, true);
  if (!raised.valid) return;
  assert.equal(raised.cashReceived, 1500);
  assert.equal(raised.outstandingBalance, 500);
  assert.equal(raised.paymentStatus, 'Partial');
  assert.equal(raised.delta, 700);
  assert.equal(raised.entry.amount, 700);

  // Editing downward from 1500 to 600 adjusts cleanly (delta -900)
  const lowered = setOfflineSaleCashReceived(
    { ...baseSale, cashReceived: 1500, outstandingBalance: 500 },
    600,
    { id: 'col-b', receiptNumber: 'OFC-2002', createdAt: '2026-04-03T10:00:00.000Z' }
  );
  assert.equal(lowered.valid, true);
  if (!lowered.valid) return;
  assert.equal(lowered.cashReceived, 600);
  assert.equal(lowered.outstandingBalance, 1400);
  assert.equal(lowered.delta, -900);

  // Full settlement
  const paid = setOfflineSaleCashReceived(baseSale, 2000, {
    id: 'col-c',
    receiptNumber: 'OFC-2003',
    createdAt: '2026-04-04T10:00:00.000Z',
  });
  assert.equal(paid.valid, true);
  if (!paid.valid) return;
  assert.equal(paid.paymentStatus, 'Paid');
  assert.equal(paid.outstandingBalance, 0);

  // Reject unchanged, negative, and over-total amounts
  assert.equal(
    setOfflineSaleCashReceived(baseSale, 800, {
      id: 'col-d',
      receiptNumber: 'OFC-2004',
      createdAt: '2026-04-04T10:00:00.000Z',
    }).valid,
    false
  );
  assert.equal(
    setOfflineSaleCashReceived(baseSale, 2500, {
      id: 'col-e',
      receiptNumber: 'OFC-2005',
      createdAt: '2026-04-04T10:00:00.000Z',
    }).valid,
    false
  );
  assert.equal(
    setOfflineSaleCashReceived(baseSale, -50, {
      id: 'col-f',
      receiptNumber: 'OFC-2006',
      createdAt: '2026-04-04T10:00:00.000Z',
    }).valid,
    false
  );
});

