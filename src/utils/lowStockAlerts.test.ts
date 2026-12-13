import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_LOW_STOCK_CONFIG,
  evaluateProductStockStatus,
  getEffectiveLowStockThreshold,
  normalizeLowStockConfig,
  summarizeStockAlerts,
} from './lowStockAlerts';

test('Low Stock Threshold & Warning Badge Engine', async (t) => {
  await t.test('normalizes partial and invalid configs safely with bounds', () => {
    const normalized = normalizeLowStockConfig({
      mode: 'global',
      globalThreshold: -10,
      criticalPercent: 180,
      watchBufferPercent: -5,
      outOfStockLabel: '   ',
      lowLabel: '  Reorder Soon  ',
    });

    assert.equal(normalized.mode, 'global');
    assert.equal(normalized.globalThreshold, 0);
    assert.equal(normalized.criticalPercent, 100);
    assert.equal(normalized.watchBufferPercent, 0);
    assert.equal(normalized.outOfStockLabel, DEFAULT_LOW_STOCK_CONFIG.outOfStockLabel);
    assert.equal(normalized.lowLabel, 'Reorder Soon');
  });

  await t.test('evaluates Out of Stock, Critical, Low Stock, Near Low, and Healthy tiers accurately', () => {
    const cfg = {
      ...DEFAULT_LOW_STOCK_CONFIG,
      mode: 'per_product' as const,
      criticalPercent: 50,
      watchBufferPercent: 25,
    };

    const out = evaluateProductStockStatus({ availableStock: 0, minStockLevel: 10 }, cfg);
    assert.equal(out.severity, 'out');
    assert.equal(out.isAlert, true);
    assert.equal(out.deficit, 10);

    const crit = evaluateProductStockStatus({ availableStock: 4, minStockLevel: 10 }, cfg);
    assert.equal(crit.severity, 'critical');
    assert.equal(crit.isAlert, true);
    assert.equal(crit.deficit, 6);

    const low = evaluateProductStockStatus({ availableStock: 8, minStockLevel: 10 }, cfg);
    assert.equal(low.severity, 'low');
    assert.equal(low.isAlert, true);
    assert.equal(low.deficit, 2);

    const atMin = evaluateProductStockStatus({ availableStock: 10, minStockLevel: 10 }, cfg);
    assert.equal(atMin.severity, 'low');
    assert.equal(atMin.deficit, 0);

    const watch = evaluateProductStockStatus({ availableStock: 12, minStockLevel: 10 }, cfg);
    assert.equal(watch.severity, 'watch');
    assert.equal(watch.isAlert, false);

    const healthy = evaluateProductStockStatus({ availableStock: 25, minStockLevel: 10 }, cfg);
    assert.equal(healthy.severity, 'healthy');
    assert.equal(healthy.isAlert, false);
  });

  await t.test('applies global threshold mode and custom badge labels cleanly', () => {
    const globalCfg = {
      ...DEFAULT_LOW_STOCK_CONFIG,
      mode: 'global' as const,
      globalThreshold: 20,
      criticalPercent: 25,
      watchBufferPercent: 0,
      criticalLabel: 'Urgent Restock',
      lowLabel: 'Reorder Now',
    };

    assert.equal(getEffectiveLowStockThreshold({ minStockLevel: 3 }, globalCfg), 20);

    const urgent = evaluateProductStockStatus({ availableStock: 5, minStockLevel: 3 }, globalCfg);
    assert.equal(urgent.severity, 'critical');
    assert.equal(urgent.label, 'Urgent Restock');
    assert.equal(urgent.threshold, 20);

    const low = evaluateProductStockStatus({ availableStock: 14, minStockLevel: 3 }, globalCfg);
    assert.equal(low.severity, 'low');
    assert.equal(low.label, 'Reorder Now');

    // watchBufferPercent: 0 disables the watch tier
    const above = evaluateProductStockStatus({ availableStock: 21, minStockLevel: 3 }, globalCfg);
    assert.equal(above.severity, 'healthy');
  });

  await t.test('summarizes stock alerts across active products while ignoring archived SKUs', () => {
    const products = [
      { availableStock: 0, minStockLevel: 10, archived: false },
      { availableStock: 3, minStockLevel: 10, archived: false },
      { availableStock: 9, minStockLevel: 10, archived: false },
      { availableStock: 12, minStockLevel: 10, archived: false },
      { availableStock: 40, minStockLevel: 10, archived: false },
      { availableStock: 0, minStockLevel: 10, archived: true }, // archived -> ignored
    ];

    const summary = summarizeStockAlerts(products, DEFAULT_LOW_STOCK_CONFIG);
    assert.equal(summary.totalActive, 5);
    assert.equal(summary.out, 1);
    assert.equal(summary.critical, 1);
    assert.equal(summary.low, 1);
    assert.equal(summary.watch, 1);
    assert.equal(summary.healthy, 1);
    assert.equal(summary.totalAlerts, 3);
    assert.equal(summary.urgentAlerts, 2);
  });
});
