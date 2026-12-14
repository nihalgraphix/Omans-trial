import type { Category, OfflineSale, Order, Product, ShopLedgerEntry, UserProfile } from '../types';
import { buildChronologicalLedger, RECOGNIZED_REVENUE_STATUSES, roundMoney } from './accounting';

export type StockRiskLevel = 'Critical' | 'Watch' | 'Healthy' | 'Overstock';

export interface InventoryForecastRow {
  productId: string;
  sku: string;
  productName: string;
  categoryName: string;
  unitType: string;
  availableStock: number;
  reservedStock: number;
  minStockLevel: number;
  unitsSoldWindow: number;
  dailyVelocity: number;
  daysOfCover: number | null; // null = no recent sales velocity
  riskLevel: StockRiskLevel;
  suggestedReorderQty: number;
  estimatedReorderCost: number;
  purchaseCost: number;
}

export interface InventoryForecastSummary {
  rows: InventoryForecastRow[];
  criticalCount: number;
  watchCount: number;
  healthyCount: number;
  overstockCount: number;
  totalSuggestedUnits: number;
  totalSuggestedCost: number;
}

export function computeInventoryForecasts(
  products: Product[],
  orders: Order[],
  offlineSales: OfflineSale[],
  options?: { lookbackDays?: number; targetCoverDays?: number; nowMs?: number }
): InventoryForecastSummary {
  const lookbackDays = Math.max(1, options?.lookbackDays ?? 30);
  const targetCoverDays = Math.max(7, options?.targetCoverDays ?? 30);
  const nowMs = options?.nowMs ?? Date.now();
  const cutoffMs = nowMs - lookbackDays * 86_400_000;

  const soldByProduct: Record<string, number> = {};

  for (const ord of orders) {
    if (!RECOGNIZED_REVENUE_STATUSES.has(ord.status)) continue;
    const ts = new Date(ord.createdAt).getTime();
    if (Number.isFinite(ts) && ts < cutoffMs) continue;
    for (const item of ord.items) {
      soldByProduct[item.productId] = (soldByProduct[item.productId] ?? 0) + Math.max(0, item.quantity);
    }
  }

  for (const sale of offlineSales) {
    if (sale.reversed) continue;
    const ts = new Date(sale.createdAt).getTime();
    if (Number.isFinite(ts) && ts < cutoffMs) continue;
    for (const item of sale.items) {
      soldByProduct[item.productId] = (soldByProduct[item.productId] ?? 0) + Math.max(0, item.quantity);
    }
  }

  const rows: InventoryForecastRow[] = products
    .filter((p) => !p.archived)
    .map((p) => {
      const unitsSoldWindow = soldByProduct[p.id] ?? 0;
      const dailyVelocity = Math.round((unitsSoldWindow / lookbackDays) * 100) / 100;
      const daysOfCover =
        dailyVelocity > 0 ? Math.round((p.availableStock / dailyVelocity) * 10) / 10 : null;

      let riskLevel: StockRiskLevel = 'Healthy';
      if (
        p.availableStock <= 0 ||
        p.availableStock <= p.minStockLevel ||
        (daysOfCover !== null && daysOfCover <= 7)
      ) {
        riskLevel = 'Critical';
      } else if (
        p.availableStock <= Math.ceil(p.minStockLevel * 1.5) ||
        (daysOfCover !== null && daysOfCover <= 15)
      ) {
        riskLevel = 'Watch';
      } else if (
        dailyVelocity === 0 &&
        p.availableStock > Math.max(30, p.minStockLevel * 5)
      ) {
        riskLevel = 'Overstock';
      }

      const targetFromVelocity = dailyVelocity > 0 ? Math.ceil(dailyVelocity * targetCoverDays) : 0;
      const targetFloor = Math.max(p.minStockLevel * 2, targetFromVelocity);
      const suggestedReorderQty =
        riskLevel === 'Critical' || riskLevel === 'Watch'
          ? Math.max(0, targetFloor - p.availableStock)
          : 0;
      const estimatedReorderCost = roundMoney(suggestedReorderQty * p.purchaseCost);

      return {
        productId: p.id,
        sku: p.sku,
        productName: p.name,
        categoryName: p.categoryName,
        unitType: String(p.unitType),
        availableStock: p.availableStock,
        reservedStock: p.reservedStock,
        minStockLevel: p.minStockLevel,
        unitsSoldWindow,
        dailyVelocity,
        daysOfCover,
        riskLevel,
        suggestedReorderQty,
        estimatedReorderCost,
        purchaseCost: p.purchaseCost,
      };
    });

  const riskOrder: Record<StockRiskLevel, number> = {
    Critical: 0,
    Watch: 1,
    Healthy: 2,
    Overstock: 3,
  };
  rows.sort((a, b) => {
    const diff = riskOrder[a.riskLevel] - riskOrder[b.riskLevel];
    if (diff !== 0) return diff;
    return b.dailyVelocity - a.dailyVelocity;
  });

  return {
    rows,
    criticalCount: rows.filter((r) => r.riskLevel === 'Critical').length,
    watchCount: rows.filter((r) => r.riskLevel === 'Watch').length,
    healthyCount: rows.filter((r) => r.riskLevel === 'Healthy').length,
    overstockCount: rows.filter((r) => r.riskLevel === 'Overstock').length,
    totalSuggestedUnits: rows.reduce((s, r) => s + r.suggestedReorderQty, 0),
    totalSuggestedCost: roundMoney(rows.reduce((s, r) => s + r.estimatedReorderCost, 0)),
  };
}

export interface AgingBucket {
  key: '0-7d' | '8-15d' | '16-30d' | '30+d';
  label: string;
  amount: number;
  orderCount: number;
}

export type CreditRiskTier = 'Over Limit' | 'High Risk' | 'Moderate' | 'Healthy';

export interface ShopCreditRiskRow {
  shopId: string;
  shopName: string;
  businessTitle: string;
  creditLimit: number;
  totalBilled: number;
  cashCollected: number;
  outstandingBalance: number;
  overdue15Plus: number;
  creditUtilizationPct: number;
  openOrdersCount: number;
  riskTier: CreditRiskTier;
}

export interface ReceivablesAgingSummary {
  buckets: AgingBucket[];
  shopRisks: ShopCreditRiskRow[];
  totalReceivables: number;
  totalOverdue15Plus: number;
  collectionEfficiencyPct: number;
  overLimitShopsCount: number;
}

export function computeReceivablesAging(
  orders: Order[],
  users: UserProfile[],
  shopLedgers: ShopLedgerEntry[],
  nowMs: number = Date.now()
): ReceivablesAgingSummary {
  const bucketsMap: Record<AgingBucket['key'], AgingBucket> = {
    '0-7d': { key: '0-7d', label: '0–7 Days', amount: 0, orderCount: 0 },
    '8-15d': { key: '8-15d', label: '8–15 Days', amount: 0, orderCount: 0 },
    '16-30d': { key: '16-30d', label: '16–30 Days', amount: 0, orderCount: 0 },
    '30+d': { key: '30+d', label: '30+ Days Overdue', amount: 0, orderCount: 0 },
  };

  let totalBilledAll = 0;
  let totalCollectedAll = 0;

  const shopStats: Record<
    string,
    { billed: number; collected: number; outstanding: number; overdue15Plus: number; openOrders: number }
  > = {};

  for (const ord of orders) {
    if (!RECOGNIZED_REVENUE_STATUSES.has(ord.status)) continue;
    totalBilledAll += ord.grandTotal;
    totalCollectedAll += ord.cashReceived;

    if (!shopStats[ord.shopId]) {
      shopStats[ord.shopId] = { billed: 0, collected: 0, outstanding: 0, overdue15Plus: 0, openOrders: 0 };
    }
    shopStats[ord.shopId].billed += ord.grandTotal;
    shopStats[ord.shopId].collected += ord.cashReceived;

    if (ord.outstandingBalance > 0) {
      shopStats[ord.shopId].outstanding += ord.outstandingBalance;
      shopStats[ord.shopId].openOrders += 1;

      const createdMs = new Date(ord.createdAt).getTime();
      const ageDays = Number.isFinite(createdMs) ? Math.max(0, (nowMs - createdMs) / 86_400_000) : 0;

      if (ageDays <= 7) {
        bucketsMap['0-7d'].amount = roundMoney(bucketsMap['0-7d'].amount + ord.outstandingBalance);
        bucketsMap['0-7d'].orderCount += 1;
      } else if (ageDays <= 15) {
        bucketsMap['8-15d'].amount = roundMoney(bucketsMap['8-15d'].amount + ord.outstandingBalance);
        bucketsMap['8-15d'].orderCount += 1;
      } else if (ageDays <= 30) {
        bucketsMap['16-30d'].amount = roundMoney(bucketsMap['16-30d'].amount + ord.outstandingBalance);
        bucketsMap['16-30d'].orderCount += 1;
        shopStats[ord.shopId].overdue15Plus = roundMoney(
          shopStats[ord.shopId].overdue15Plus + ord.outstandingBalance
        );
      } else {
        bucketsMap['30+d'].amount = roundMoney(bucketsMap['30+d'].amount + ord.outstandingBalance);
        bucketsMap['30+d'].orderCount += 1;
        shopStats[ord.shopId].overdue15Plus = roundMoney(
          shopStats[ord.shopId].overdue15Plus + ord.outstandingBalance
        );
      }
    }
  }

  const shops = users.filter((u) => u.role !== 'super_admin');
  const shopRisks: ShopCreditRiskRow[] = shops.map((shop) => {
    const stat = shopStats[shop.uid] ?? {
      billed: 0,
      collected: 0,
      outstanding: 0,
      overdue15Plus: 0,
      openOrders: 0,
    };
    const ledgerBalance = buildChronologicalLedger(shopLedgers, shop.uid).closingBalance;
    const effectiveOutstanding = roundMoney(Math.max(stat.outstanding, Math.max(0, ledgerBalance)));
    const creditLimit = Math.max(0, shop.creditLimit ?? 0);
    const creditUtilizationPct =
      creditLimit > 0
        ? Math.round((effectiveOutstanding / creditLimit) * 1000) / 10
        : effectiveOutstanding > 0
        ? 100
        : 0;

    let riskTier: CreditRiskTier = 'Healthy';
    if (creditLimit > 0 && effectiveOutstanding > creditLimit) {
      riskTier = 'Over Limit';
    } else if (stat.overdue15Plus > 0 || creditUtilizationPct >= 80) {
      riskTier = 'High Risk';
    } else if (creditUtilizationPct >= 50 || effectiveOutstanding > 0) {
      riskTier = 'Moderate';
    }

    return {
      shopId: shop.uid,
      shopName: shop.shopName || shop.fullName,
      businessTitle: shop.businessTitle,
      creditLimit,
      totalBilled: roundMoney(stat.billed),
      cashCollected: roundMoney(stat.collected),
      outstandingBalance: effectiveOutstanding,
      overdue15Plus: roundMoney(stat.overdue15Plus),
      creditUtilizationPct,
      openOrdersCount: stat.openOrders,
      riskTier,
    };
  });

  const tierRank: Record<CreditRiskTier, number> = {
    'Over Limit': 0,
    'High Risk': 1,
    Moderate: 2,
    Healthy: 3,
  };
  shopRisks.sort((a, b) => {
    const diff = tierRank[a.riskTier] - tierRank[b.riskTier];
    if (diff !== 0) return diff;
    return b.outstandingBalance - a.outstandingBalance;
  });

  const buckets: AgingBucket[] = [
    bucketsMap['0-7d'],
    bucketsMap['8-15d'],
    bucketsMap['16-30d'],
    bucketsMap['30+d'],
  ];

  const totalReceivables = roundMoney(buckets.reduce((s, b) => s + b.amount, 0));
  const totalOverdue15Plus = roundMoney(bucketsMap['16-30d'].amount + bucketsMap['30+d'].amount);
  const collectionEfficiencyPct =
    totalBilledAll > 0 ? Math.min(100, Math.round((totalCollectedAll / totalBilledAll) * 1000) / 10) : 100;

  return {
    buckets,
    shopRisks,
    totalReceivables,
    totalOverdue15Plus,
    collectionEfficiencyPct,
    overLimitShopsCount: shopRisks.filter((s) => s.riskTier === 'Over Limit').length,
  };
}

export type AbcClass = 'A' | 'B' | 'C';

export interface ProductProfitabilityRow {
  productId: string;
  sku: string;
  productName: string;
  categoryName: string;
  unitsSold: number;
  revenue: number;
  cogs: number;
  grossProfit: number;
  marginPct: number;
  sellThroughPct: number;
  abcClass: AbcClass;
}

export function computeProductProfitability(
  products: Product[],
  orders: Order[],
  offlineSales: OfflineSale[]
): ProductProfitabilityRow[] {
  const agg: Record<string, { units: number; revenue: number; cogs: number }> = {};

  for (const ord of orders) {
    if (!RECOGNIZED_REVENUE_STATUSES.has(ord.status)) continue;
    for (const item of ord.items) {
      if (!agg[item.productId]) agg[item.productId] = { units: 0, revenue: 0, cogs: 0 };
      agg[item.productId].units += item.quantity;
      agg[item.productId].revenue += item.lineTotal;
      agg[item.productId].cogs += item.lineCost;
    }
  }

  for (const sale of offlineSales) {
    if (sale.reversed) continue;
    for (const item of sale.items) {
      if (!agg[item.productId]) agg[item.productId] = { units: 0, revenue: 0, cogs: 0 };
      agg[item.productId].units += item.quantity;
      agg[item.productId].revenue += item.lineTotal;
      agg[item.productId].cogs += item.lineCost;
    }
  }

  const rawRows = products
    .filter((p) => !p.archived)
    .map((p) => {
      const st = agg[p.id] ?? { units: 0, revenue: 0, cogs: 0 };
      const revenue = roundMoney(st.revenue);
      const cogs = roundMoney(st.cogs);
      const grossProfit = roundMoney(revenue - cogs);
      const marginPct =
        revenue > 0
          ? Math.round((grossProfit / revenue) * 1000) / 10
          : p.wholesalePrice > 0
          ? Math.round(((p.wholesalePrice - p.purchaseCost) / p.wholesalePrice) * 1000) / 10
          : 0;
      const denom = st.units + p.availableStock;
      const sellThroughPct = denom > 0 ? Math.round((st.units / denom) * 1000) / 10 : 0;

      return {
        productId: p.id,
        sku: p.sku,
        productName: p.name,
        categoryName: p.categoryName,
        unitsSold: st.units,
        revenue,
        cogs,
        grossProfit,
        marginPct,
        sellThroughPct,
        abcClass: 'C' as AbcClass,
      };
    });

  rawRows.sort((a, b) => b.revenue - a.revenue || b.grossProfit - a.grossProfit);

  const totalRev = rawRows.reduce((s, r) => s + r.revenue, 0);
  if (totalRev > 0) {
    let running = 0;
    for (const row of rawRows) {
      const prevShare = running / totalRev;
      running += row.revenue;
      if (row.revenue <= 0) {
        row.abcClass = 'C';
      } else if (prevShare < 0.8) {
        row.abcClass = 'A';
      } else if (prevShare < 0.95) {
        row.abcClass = 'B';
      } else {
        row.abcClass = 'C';
      }
    }
  }

  return rawRows;
}

export interface QuickOrderMatchedLine {
  lineNumber: number;
  productId: string;
  sku: string;
  productName: string;
  requestedQty: number;
  acceptedQty: number;
  cappedToStock: boolean;
}

export interface QuickOrderParseResult {
  matched: QuickOrderMatchedLine[];
  errors: { lineNumber: number; raw: string; reason: string }[];
  totalUnits: number;
}

export function parseQuickOrderCsv(
  rawText: string,
  products: Product[],
  options?: { enforceStock?: boolean }
): QuickOrderParseResult {
  const enforceStock = options?.enforceStock !== false;
  const bySku = new Map<string, Product>();
  for (const p of products) {
    if (!p.archived && p.enabled) {
      bySku.set(p.sku.trim().toUpperCase(), p);
    }
  }

  const lines = rawText.split(/\r?\n/);
  const matchedMap = new Map<string, QuickOrderMatchedLine>();
  const errors: QuickOrderParseResult['errors'] = [];

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return;
    const lineNumber = idx + 1;

    const parts = trimmed
      .split(/[,;\t]+/)
      .map((s) => s.replace(/^"|"$/g, '').trim())
      .filter(Boolean);
    const tokens = parts.length >= 2 ? parts : trimmed.split(/\s+/);

    const firstLower = tokens[0]?.toLowerCase() ?? '';
    if (lineNumber === 1 && (firstLower === 'sku' || firstLower === 'product_sku' || firstLower === 'code')) {
      return;
    }

    if (tokens.length < 2) {
      errors.push({ lineNumber, raw: trimmed, reason: 'Expected "SKU, Quantity" format' });
      return;
    }

    const skuKey = tokens[0].toUpperCase();
    const qtyNum = Math.floor(Number(tokens[1]));
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      errors.push({ lineNumber, raw: trimmed, reason: `Invalid quantity "${tokens[1]}"` });
      return;
    }

    const prod = bySku.get(skuKey);
    if (!prod) {
      errors.push({ lineNumber, raw: trimmed, reason: `SKU "${tokens[0]}" not found in active catalog` });
      return;
    }

    if (enforceStock && prod.availableStock <= 0) {
      errors.push({ lineNumber, raw: trimmed, reason: `${prod.name} (${prod.sku}) is currently out of stock` });
      return;
    }

    const existing = matchedMap.get(prod.id);
    const combinedRequested = (existing?.requestedQty ?? 0) + qtyNum;
    const acceptedQty = enforceStock
      ? Math.min(combinedRequested, prod.availableStock)
      : Math.min(combinedRequested, 100000);

    matchedMap.set(prod.id, {
      lineNumber: existing?.lineNumber ?? lineNumber,
      productId: prod.id,
      sku: prod.sku,
      productName: prod.name,
      requestedQty: combinedRequested,
      acceptedQty,
      cappedToStock: enforceStock && combinedRequested > prod.availableStock,
    });
  });

  const matched = Array.from(matchedMap.values());
  const totalUnits = matched.reduce((s, m) => s + m.acceptedQty, 0);

  return { matched, errors, totalUnits };
}

export interface BulkProductImportRow {
  lineNumber: number;
  sku: string;
  name: string;
  categoryId: string;
  categoryName: string;
  unitType: string;
  purchaseCost: number;
  wholesalePrice: number;
  availableStock: number;
  minStockLevel: number;
  barcode?: string;
}

export interface BulkProductCsvResult {
  validRows: BulkProductImportRow[];
  errors: { lineNumber: number; raw: string; reason: string }[];
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseBulkProductsCsv(
  rawText: string,
  categories: Category[],
  maxRows: number = 100
): BulkProductCsvResult {
  const catByName = new Map<string, Category>();
  for (const c of categories) {
    catByName.set(c.name.trim().toLowerCase(), c);
  }
  const fallbackCategory = categories[0];

  const lines = rawText.split(/\r?\n/);
  const validRows: BulkProductImportRow[] = [];
  const errors: BulkProductCsvResult['errors'] = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    const lineNumber = i + 1;
    const cols = splitCsvLine(trimmed);

    if (
      lineNumber === 1 &&
      (cols[0]?.toLowerCase() === 'sku' || cols[1]?.toLowerCase() === 'name')
    ) {
      continue;
    }

    if (validRows.length >= maxRows) {
      errors.push({
        lineNumber,
        raw: trimmed,
        reason: `Row limit (${maxRows}) reached; remaining rows skipped`,
      });
      break;
    }

    const [sku, name, catInput, unitInput, costRaw, priceRaw, stockRaw, minRaw, barcodeRaw] = cols;
    if (!sku || !name) {
      errors.push({ lineNumber, raw: trimmed, reason: 'Both SKU and Product Name are required' });
      continue;
    }

    const purchaseCost = Number(costRaw);
    const wholesalePrice = Number(priceRaw);
    const availableStock = stockRaw === undefined || stockRaw === '' ? 0 : Math.floor(Number(stockRaw));
    const minStockLevel = minRaw === undefined || minRaw === '' ? 5 : Math.floor(Number(minRaw));

    if (!Number.isFinite(purchaseCost) || purchaseCost < 0) {
      errors.push({ lineNumber, raw: trimmed, reason: `Invalid purchase cost "${costRaw ?? ''}"` });
      continue;
    }
    if (!Number.isFinite(wholesalePrice) || wholesalePrice <= 0) {
      errors.push({ lineNumber, raw: trimmed, reason: `Wholesale price must be > 0 (got "${priceRaw ?? ''}")` });
      continue;
    }
    if (!Number.isFinite(availableStock) || availableStock < 0) {
      errors.push({ lineNumber, raw: trimmed, reason: `Invalid stock quantity "${stockRaw ?? ''}"` });
      continue;
    }

    const matchedCat = catInput ? catByName.get(catInput.toLowerCase()) : undefined;
    const chosenCat = matchedCat ?? fallbackCategory;
    if (!chosenCat) {
      errors.push({ lineNumber, raw: trimmed, reason: 'Create at least one Category before importing products' });
      continue;
    }

    validRows.push({
      lineNumber,
      sku: sku.trim(),
      name: name.trim(),
      categoryId: chosenCat.id,
      categoryName: chosenCat.name,
      unitType: unitInput?.trim() || 'Carton',
      purchaseCost: roundMoney(purchaseCost),
      wholesalePrice: roundMoney(wholesalePrice),
      availableStock,
      minStockLevel: Math.max(0, Number.isFinite(minStockLevel) ? minStockLevel : 5),
      barcode: barcodeRaw?.trim() || undefined,
    });
  }

  return { validRows, errors };
}
