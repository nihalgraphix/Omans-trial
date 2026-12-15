import type { LowStockThresholdConfig, Product } from '../types';

export type StockAlertSeverity = 'out' | 'critical' | 'low' | 'watch' | 'healthy';

export const DEFAULT_LOW_STOCK_CONFIG: LowStockThresholdConfig = {
  mode: 'per_product',
  globalThreshold: 10,
  criticalPercent: 50,
  watchBufferPercent: 25,
  showHealthyBadge: true,
  outOfStockLabel: 'Out of Stock',
  criticalLabel: 'Critical',
  lowLabel: 'Low Stock',
  watchLabel: 'Near Low',
};

export interface StockWarningEvaluation {
  severity: StockAlertSeverity;
  rank: number;
  label: string;
  threshold: number;
  criticalCutoff: number;
  watchCutoff: number;
  deficit: number;
  fillPercent: number;
  hint: string;
  isAlert: boolean;
}

export interface StockAlertSummary {
  out: number;
  critical: number;
  low: number;
  watch: number;
  healthy: number;
  totalActive: number;
  totalAlerts: number;
  urgentAlerts: number;
}

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function sanitizeLabel(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim().slice(0, 28);
  return trimmed.length > 0 ? trimmed : fallback;
}

/**
 * Normalizes persisted or user-edited low-stock threshold settings safely.
 */
export function normalizeLowStockConfig(
  raw?: Partial<LowStockThresholdConfig> | null
): LowStockThresholdConfig {
  if (!raw) return { ...DEFAULT_LOW_STOCK_CONFIG };
  return {
    mode: raw.mode === 'global' ? 'global' : 'per_product',
    globalThreshold: clampInt(raw.globalThreshold, DEFAULT_LOW_STOCK_CONFIG.globalThreshold, 0, 100000),
    criticalPercent: clampInt(raw.criticalPercent, DEFAULT_LOW_STOCK_CONFIG.criticalPercent, 0, 100),
    watchBufferPercent: clampInt(raw.watchBufferPercent, DEFAULT_LOW_STOCK_CONFIG.watchBufferPercent, 0, 200),
    showHealthyBadge:
      typeof raw.showHealthyBadge === 'boolean'
        ? raw.showHealthyBadge
        : DEFAULT_LOW_STOCK_CONFIG.showHealthyBadge,
    outOfStockLabel: sanitizeLabel(raw.outOfStockLabel, DEFAULT_LOW_STOCK_CONFIG.outOfStockLabel),
    criticalLabel: sanitizeLabel(raw.criticalLabel, DEFAULT_LOW_STOCK_CONFIG.criticalLabel),
    lowLabel: sanitizeLabel(raw.lowLabel, DEFAULT_LOW_STOCK_CONFIG.lowLabel),
    watchLabel: sanitizeLabel(raw.watchLabel, DEFAULT_LOW_STOCK_CONFIG.watchLabel),
  };
}

/**
 * Resolves the active low-stock threshold for a product based on the current mode.
 */
export function getEffectiveLowStockThreshold(
  product: Pick<Product, 'minStockLevel'>,
  config: LowStockThresholdConfig
): number {
  const normalized = normalizeLowStockConfig(config);
  if (normalized.mode === 'global') {
    return normalized.globalThreshold;
  }
  const prodMin = Number(product.minStockLevel);
  return Number.isFinite(prodMin) ? Math.max(0, Math.round(prodMin)) : 0;
}

/**
 * Evaluates a product's available stock against the customizable threshold config
 * and returns severity, customized badge label, shortfall, and concise tooltip hint.
 */
export function evaluateProductStockStatus(
  product: Pick<Product, 'availableStock' | 'minStockLevel'>,
  rawConfig?: Partial<LowStockThresholdConfig> | null
): StockWarningEvaluation {
  const config = normalizeLowStockConfig(rawConfig);
  const available = Math.max(0, Math.round(Number(product.availableStock) || 0));
  const threshold = getEffectiveLowStockThreshold(product, config);

  const criticalCutoff =
    threshold > 0 && config.criticalPercent > 0
      ? Math.max(1, Math.floor((threshold * config.criticalPercent) / 100))
      : 0;

  const watchCutoff =
    threshold > 0 && config.watchBufferPercent > 0
      ? Math.ceil(threshold * (1 + config.watchBufferPercent / 100))
      : threshold;

  const deficit = Math.max(0, threshold - available);
  const fillPercent =
    threshold <= 0
      ? available > 0
        ? 100
        : 0
      : Math.min(100, Math.round((available / Math.max(threshold, 1)) * 100));

  if (available <= 0) {
    return {
      severity: 'out',
      rank: 0,
      label: config.outOfStockLabel,
      threshold,
      criticalCutoff,
      watchCutoff,
      deficit,
      fillPercent: 0,
      hint: threshold > 0 ? `0 left · Restock ${threshold}+` : '0 units available',
      isAlert: true,
    };
  }

  if (threshold > 0 && criticalCutoff > 0 && available <= criticalCutoff) {
    return {
      severity: 'critical',
      rank: 1,
      label: config.criticalLabel,
      threshold,
      criticalCutoff,
      watchCutoff,
      deficit,
      fillPercent,
      hint: `${available} / ${threshold} min · Need ${deficit}`,
      isAlert: true,
    };
  }

  if (threshold > 0 && available <= threshold) {
    return {
      severity: 'low',
      rank: 2,
      label: config.lowLabel,
      threshold,
      criticalCutoff,
      watchCutoff,
      deficit,
      fillPercent,
      hint: deficit > 0 ? `${available} / ${threshold} min · Need ${deficit}` : `At min (${threshold})`,
      isAlert: true,
    };
  }

  if (threshold > 0 && config.watchBufferPercent > 0 && available <= watchCutoff) {
    const buffer = available - threshold;
    return {
      severity: 'watch',
      rank: 3,
      label: config.watchLabel,
      threshold,
      criticalCutoff,
      watchCutoff,
      deficit: 0,
      fillPercent: 100,
      hint: `+${buffer} above min (${threshold})`,
      isAlert: false,
    };
  }

  return {
    severity: 'healthy',
    rank: 4,
    label: 'In Stock',
    threshold,
    criticalCutoff,
    watchCutoff,
    deficit: 0,
    fillPercent: 100,
    hint: threshold > 0 ? `${available} available · Min ${threshold}` : `${available} available`,
    isAlert: false,
  };
}

/**
 * Aggregates alert counts across all active (non-archived) products.
 */
export function summarizeStockAlerts(
  products: Pick<Product, 'availableStock' | 'minStockLevel' | 'archived'>[],
  rawConfig?: Partial<LowStockThresholdConfig> | null
): StockAlertSummary {
  const config = normalizeLowStockConfig(rawConfig);
  const summary: StockAlertSummary = {
    out: 0,
    critical: 0,
    low: 0,
    watch: 0,
    healthy: 0,
    totalActive: 0,
    totalAlerts: 0,
    urgentAlerts: 0,
  };

  for (const p of products) {
    if (p.archived) continue;
    summary.totalActive++;
    const ev = evaluateProductStockStatus(p, config);
    summary[ev.severity]++;
    if (ev.isAlert) {
      summary.totalAlerts++;
    }
    if (ev.severity === 'out' || ev.severity === 'critical') {
      summary.urgentAlerts++;
    }
  }

  return summary;
}

export interface ExecutiveLowStockDigestItem {
  id: string;
  name: string;
  sku: string;
  unitType: string;
  availableStock: number;
  evaluation: StockWarningEvaluation;
}

export interface ExecutiveLowStockDigest {
  summary: StockAlertSummary;
  items: ExecutiveLowStockDigestItem[];
  totalAlertItems: number;
  signature: string;
  shouldAlert: boolean;
}

/**
 * Builds an ordered low-stock alert digest exclusively for the Executive Admin popup.
 */
export function buildExecutiveLowStockDigest(
  products: Pick<Product, 'id' | 'name' | 'sku' | 'unitType' | 'availableStock' | 'minStockLevel' | 'archived'>[],
  rawConfig?: Partial<LowStockThresholdConfig> | null,
  maxItems = 8
): ExecutiveLowStockDigest {
  const config = normalizeLowStockConfig(rawConfig);
  const summary = summarizeStockAlerts(products, config);
  const alerted: ExecutiveLowStockDigestItem[] = [];

  for (const prod of products) {
    if (prod.archived) continue;
    const evaluation = evaluateProductStockStatus(prod, config);
    if (!evaluation.isAlert) continue;
    alerted.push({
      id: prod.id,
      name: prod.name,
      sku: prod.sku,
      unitType: prod.unitType,
      availableStock: Math.max(0, Math.round(Number(prod.availableStock) || 0)),
      evaluation,
    });
  }

  alerted.sort((a, b) => {
    if (a.evaluation.rank !== b.evaluation.rank) {
      return a.evaluation.rank - b.evaluation.rank;
    }
    if (a.availableStock !== b.availableStock) {
      return a.availableStock - b.availableStock;
    }
    return a.name.localeCompare(b.name);
  });

  const signature =
    alerted.length === 0
      ? ''
      : `${summary.out}:${summary.critical}:${summary.low}|${alerted
          .map((item) => `${item.id}:${item.availableStock}:${item.evaluation.severity}`)
          .join(',')}`;

  return {
    summary,
    items: alerted.slice(0, Math.max(1, maxItems)),
    totalAlertItems: alerted.length,
    signature,
    shouldAlert: alerted.length > 0,
  };
}

