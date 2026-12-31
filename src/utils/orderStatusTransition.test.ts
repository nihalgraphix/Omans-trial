import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOrderStatusTransitionFlags,
  describeOrderStatusTransition,
} from './orderStatusTransition';

test('computeOrderStatusTransitionFlags approves a pending order and marks ledger debit needed', () => {
  const flags = computeOrderStatusTransitionFlags('Pending', 'Approved', []);
  assert.equal(flags.statusChanged, true);
  assert.equal(flags.wasRecognized, false);
  assert.equal(flags.isNowApproved, true);
  assert.equal(flags.isNowDelivered, false);
  assert.equal(flags.clearsOutstanding, false);
});

test('computeOrderStatusTransitionFlags deducts stock on Approved -> Delivered and respects legacy Dispatched history', () => {
  const normal = computeOrderStatusTransitionFlags('Approved', 'Delivered', []);
  assert.equal(normal.isNowDelivered, true);
  assert.equal(normal.wasStockDeducted, false);

  const legacy = computeOrderStatusTransitionFlags('Approved', 'Delivered', [
    { status: 'Dispatched' as never },
  ]);
  assert.equal(legacy.hadLegacyDispatchDeduction, true);
  assert.equal(legacy.wasStockDeducted, true);
  assert.equal(legacy.isNowDelivered, false);
});

test('computeOrderStatusTransitionFlags releases stock and clears balance on cancel/reject/return', () => {
  const cancelApproved = computeOrderStatusTransitionFlags('Approved', 'Cancelled', []);
  assert.equal(cancelApproved.wasRecognized, true);
  assert.equal(cancelApproved.isNowRejectedOrCancelled, true);
  assert.equal(cancelApproved.clearsOutstanding, true);

  const returnDelivered = computeOrderStatusTransitionFlags('Delivered', 'Returned', []);
  assert.equal(returnDelivered.isNowReturned, true);
  assert.equal(returnDelivered.clearsOutstanding, true);
});

test('describeOrderStatusTransition returns null when unchanged and clear summary when changed', () => {
  assert.equal(describeOrderStatusTransition('Approved', 'Approved', []), null);
  const summary = describeOrderStatusTransition('Pending', 'Approved', []);
  assert.ok(summary?.includes('Pending → Approved'));
  assert.ok(summary?.includes('shop ledger'));
  assert.ok(summary?.includes('notify the shop'));
});
