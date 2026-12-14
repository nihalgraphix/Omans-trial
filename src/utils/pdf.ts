import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  DeliveryRoute,
  Expense,
  OfflineSale,
  Order,
  Product,
  SiteSettings,
  UserProfile,
} from '../types';
import type { CombinedFinancialMetrics, ComputedLedgerRow } from './accounting';
import { formatDisplayDate, formatLongDisplayDate, type DailyDeliveryPlan } from './deliveryDayPlan';
import { classifyBalanceStatus, getLedgerEntryMeta } from './ledgerEngine';
import { hexToRgb } from './themeColor';

function fmt(amount: number, symbol = 'Rs.'): string {
  const safeSymbol = symbol === '₹' ? 'Rs.' : symbol;
  return `${safeSymbol} ${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function addHeader(doc: jsPDF, settings: SiteSettings, title: string, subtitle: string) {
  const accent = hexToRgb(settings.accentColor || '#2563EB');
  doc.setFillColor(23, 25, 28);
  doc.rect(0, 0, 210, 30, 'F');
  doc.setFillColor(accent.r, accent.g, accent.b);
  doc.rect(0, 30, 210, 2.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.setFont('helvetica', 'bold');
  doc.text(settings.brandName || "Oman's", 14, 14);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`${settings.businessAddress} | ${settings.contactPhone} | ${settings.contactEmail}`, 14, 21);

  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(title, 196, 14, { align: 'right' });
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(subtitle, 196, 21, { align: 'right' });
  doc.setTextColor(23, 25, 28);
}

function addFooter(doc: jsPDF, settings: SiteSettings) {
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(133, 139, 149);
    doc.text(
      settings.invoiceFooter || 'Authorized Wholesale Document — Cash Settlement Basis Only.',
      14,
      288
    );
    doc.text(`Page ${i} of ${pageCount}`, 196, 288, { align: 'right' });
  }
}

export function generateOrderInvoicePdf(
  order: Order,
  settings: SiteSettings,
  shop?: UserProfile | null,
  mode: 'download' | 'preview' | 'challan' = 'download'
): string | void {
  const doc = new jsPDF();
  const isChallan = mode === 'challan';
  const invoiceNo = `INV-${order.orderNumber.replace(/^ORD-/, '')}`;
  addHeader(
    doc,
    settings,
    isChallan ? 'DELIVERY CHALLAN' : 'WHOLESALE TAX INVOICE',
    `${isChallan ? 'Challan' : 'Invoice'}: ${invoiceNo} | Order: ${order.orderNumber}`
  );

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('Bill / Deliver To:', 14, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(order.shopName, 14, 48);
  doc.text(order.deliveryAddress, 14, 54, { maxWidth: 95 });
  if (shop?.phone || order.shopPhone) {
    doc.text(`Phone: ${shop?.phone || order.shopPhone}`, 14, 65);
  }
  if (shop?.gstNumber) {
    doc.text(`GSTIN: ${shop.gstNumber}`, 14, 71);
  }

  doc.setFont('helvetica', 'bold');
  doc.text('Order Details:', 130, 42);
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${new Date(order.createdAt).toLocaleDateString('en-IN')}`, 130, 48);
  doc.text(`Order Status: ${order.status}`, 130, 54);
  doc.text(`Payment Status: ${order.paymentStatus}`, 130, 60);
  if (order.driverName) {
    doc.text(`Driver: ${order.driverName}`, 130, 66);
  }

  const head = isChallan
    ? [['#', 'SKU', 'Product', 'Unit', 'Qty Ordered', 'Verified']]
    : [['#', 'SKU', 'Product', 'Qty', 'Unit Price', 'Disc %', 'Line Total']];

  const body = order.items.map((item, idx) =>
    isChallan
      ? [String(idx + 1), item.sku, item.productName, item.unitType, String(item.quantity), '[   ]']
      : [
          String(idx + 1),
          item.sku,
          item.productName,
          `${item.quantity} ${item.unitType}`,
          fmt(item.unitPrice, settings.currencySymbol),
          `${item.discountPercent}%`,
          fmt(item.lineTotal, settings.currencySymbol),
        ]
  );

  autoTable(doc, {
    startY: 78,
    head,
    body,
    theme: 'grid',
    headStyles: { fillColor: [23, 25, 28], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [23, 25, 28] },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;

  if (!isChallan) {
    const rightX = 196;
    doc.setFontSize(9.5);
    doc.text(`Subtotal: ${fmt(order.subtotal, settings.currencySymbol)}`, rightX, finalY + 10, { align: 'right' });
    doc.text(`Discount: -${fmt(order.discountTotal, settings.currencySymbol)}`, rightX, finalY + 16, { align: 'right' });
    doc.text(`Delivery Charge: ${fmt(order.deliveryCharge, settings.currencySymbol)}`, rightX, finalY + 22, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(`Grand Total: ${fmt(order.grandTotal, settings.currencySymbol)}`, rightX, finalY + 30, { align: 'right' });
    doc.setFontSize(9.5);
    doc.setTextColor(22, 163, 74);
    doc.text(`Cash Received: ${fmt(order.cashReceived, settings.currencySymbol)}`, rightX, finalY + 37, { align: 'right' });
    doc.setTextColor(220, 38, 38);
    doc.text(`Outstanding Balance: ${fmt(order.outstandingBalance, settings.currencySymbol)}`, rightX, finalY + 43, { align: 'right' });
    doc.setTextColor(23, 25, 28);
  } else {
    doc.setFontSize(9);
    doc.text('Recipient Name & Signature: _______________________________', 14, finalY + 18);
    doc.text('Delivery Timestamp: ___________________   Cash Collected: _______________', 14, finalY + 28);
  }

  addFooter(doc, settings);

  if (mode === 'preview') {
    return doc.output('bloburl').toString();
  }
  doc.save(`${isChallan ? 'Challan' : 'Invoice'}-${order.orderNumber}.pdf`);
}

export function generateBatchOrdersPdf(
  orders: Order[],
  settings: SiteSettings,
  title = 'CONSOLIDATED ORDERS REPORT'
): void {
  const doc = new jsPDF();
  addHeader(doc, settings, title, `Generated: ${new Date().toLocaleDateString('en-IN')} | ${orders.length} Orders`);

  autoTable(doc, {
    startY: 40,
    head: [['Order #', 'Date', 'Shop', 'Status', 'Order Total', 'Cash Recd', 'Outstanding']],
    body: orders.map((o) => [
      o.orderNumber,
      new Date(o.createdAt).toLocaleDateString('en-IN'),
      o.shopName,
      o.status,
      fmt(o.grandTotal, settings.currencySymbol),
      fmt(o.cashReceived, settings.currencySymbol),
      fmt(o.outstandingBalance, settings.currencySymbol),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [23, 25, 28], fontSize: 8.5 },
    bodyStyles: { fontSize: 8 },
  });

  addFooter(doc, settings);
  doc.save(`Orders-Report-${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function generateDeliveryRoutePdf(
  route: DeliveryRoute,
  settings: SiteSettings
): void {
  const doc = new jsPDF();
  addHeader(
    doc,
    settings,
    'DELIVERY ROUTE MANIFEST',
    `${route.routeName} | Driver: ${route.driverName}`
  );

  doc.setFontSize(9.5);
  doc.text(`Status: ${route.status.toUpperCase()}`, 14, 42);
  doc.text(`Est. Distance: ${route.estimatedDistanceKm} km   |   Est. Time: ${route.estimatedDurationMin} mins`, 14, 48);
  doc.text(`Expected COD Collection: ${fmt(route.expectedCash, settings.currencySymbol)}`, 14, 54);
  if (typeof route.actualCashCollected === 'number') {
    doc.text(`Actual Cash Settled: ${fmt(route.actualCashCollected, settings.currencySymbol)}`, 120, 54);
  }

  // Schematic route vector diagram for printed reference
  doc.setDrawColor(210, 214, 222);
  doc.setFillColor(247, 248, 250);
  doc.roundedRect(14, 60, 182, 34, 4, 4, 'FD');
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.text('OPTIMIZED STOP SEQUENCE (DEPOT -> STOPS)', 18, 67);
  doc.setFont('helvetica', 'normal');
  const stopSummary = route.stops
    .map((s) => `#${s.stopIndex} ${s.shopName} (${s.lat.toFixed(4)}, ${s.lng.toFixed(4)})`)
    .join('  ->  ');
  doc.text(`Depot (${settings.depotLat.toFixed(4)}, ${settings.depotLng.toFixed(4)})  ->  ${stopSummary || 'No stops'}`, 18, 74, {
    maxWidth: 174,
  });

  autoTable(doc, {
    startY: 100,
    head: [['Stop #', 'Shop & Address', 'Orders', 'Coordinates', 'Expected Cash', 'Status']],
    body: route.stops.map((s) => [
      String(s.stopIndex),
      `${s.shopName}\n${s.address}`,
      s.orderNumbers.join(', '),
      `${s.lat.toFixed(4)}, ${s.lng.toFixed(4)}`,
      fmt(s.expectedCash, settings.currencySymbol),
      s.status,
    ]),
    theme: 'grid',
    headStyles: { fillColor: [23, 25, 28], fontSize: 8.5 },
    bodyStyles: { fontSize: 8 },
  });

  addFooter(doc, settings);
  doc.save(`Route-${route.routeName.replace(/\s+/g, '-')}.pdf`);
}

export function generateDailyDeliveryPlanPdf(
  plan: DailyDeliveryPlan,
  settings: SiteSettings
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const longDate = formatLongDisplayDate(plan.dateKey);
  addHeader(
    doc,
    settings,
    'DAILY DELIVERY DAY PLAN',
    `${longDate} | ${plan.totalOrders} Orders | ${plan.totalQuantity} Total Qty`
  );

  // Compact executive summary box
  doc.setDrawColor(218, 222, 230);
  doc.setFillColor(247, 248, 250);
  doc.roundedRect(14, 37, 182, 18, 3, 3, 'FD');

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(23, 25, 28);
  doc.text(`Plan Date: ${longDate}`, 18, 43.5);
  doc.text(`Expected COD: ${fmt(plan.expectedCashTotal, settings.currencySymbol)}`, 192, 43.5, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(80, 86, 98);
  doc.text(
    `Total Orders: ${plan.totalOrders}   |   Carry-Over (Unconfirmed): ${plan.carryOverCount}   |   Pending Delivery: ${plan.pendingDeliveryCount}   |   Confirmed Delivered: ${plan.confirmedDeliveredCount}   |   Total Units: ${plan.totalQuantity}`,
    18,
    50.5
  );
  doc.setTextColor(23, 25, 28);

  if (plan.entries.length === 0) {
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text('No approved delivery orders scheduled for this date.', 14, 68);
    addFooter(doc, settings);
    doc.save(`Delivery-Day-Plan-${plan.dateKey}.pdf`);
    return;
  }

  autoTable(doc, {
    startY: 60,
    margin: { left: 14, right: 14 },
    head: [
      [
        '#',
        'Order # & Ordered Date',
        'Delivering Shop Name',
        'Products & Quantity',
        'Total Qty',
        'Status',
        'Tick',
      ],
    ],
    body: plan.entries.map((entry, idx) => {
      const orderMeta = [
        entry.order.orderNumber,
        `Ordered: ${formatDisplayDate(entry.orderedDateKey)}`,
        entry.isCarryOver ? `Carry-Over (${entry.carryOverDays}d)` : 'Same-Day Order',
      ].join('\n');

      const shopLines = [
        entry.order.shopName,
        entry.order.deliveryAddress,
        entry.order.shopPhone ? `Ph: ${entry.order.shopPhone}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const statusText = entry.confirmedOnThisDate
        ? 'Delivered'
        : entry.confirmedLaterDateKey
        ? `Pending on day\n(Deliv. ${formatDisplayDate(entry.confirmedLaterDateKey)})`
        : entry.dayStatus;

      return [
        String(idx + 1),
        orderMeta,
        shopLines,
        entry.itemsSummaryText,
        String(entry.totalQuantity),
        statusText,
        '',
      ];
    }),
    theme: 'grid',
    headStyles: {
      fillColor: [23, 25, 28],
      textColor: 255,
      fontSize: 8,
      fontStyle: 'bold',
      halign: 'left',
      cellPadding: 2.5,
    },
    bodyStyles: {
      fontSize: 7.8,
      textColor: [23, 25, 28],
      valign: 'middle',
      cellPadding: 2.5,
      lineColor: [215, 219, 226],
      lineWidth: 0.25,
    },
    alternateRowStyles: {
      fillColor: [250, 251, 253],
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 32 },
      2: { cellWidth: 44 },
      3: { cellWidth: 49 },
      4: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
      5: { cellWidth: 21, halign: 'center' },
      6: { cellWidth: 14, halign: 'center' },
    },
    didDrawCell: (data) => {
      // Draw a crisp printable checkbox square in the Executive Tick column
      if (data.section === 'body' && data.column.index === 6) {
        const boxSize = 5.2;
        const x = data.cell.x + (data.cell.width - boxSize) / 2;
        const y = data.cell.y + (data.cell.height - boxSize) / 2;
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(55, 62, 74);
        doc.setLineWidth(0.35);
        doc.rect(x, y, boxSize, boxSize, 'FD');
      }
    },
  });

  // Consolidated Product Loading Summary
  let afterTableY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;

  if (plan.productTotals.length > 0) {
    if (afterTableY > 225) {
      doc.addPage();
      afterTableY = 20;
    } else {
      afterTableY += 10;
    }

    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(23, 25, 28);
    doc.text('CONSOLIDATED PRODUCT LOAD SUMMARY (TOTAL QUANTITIES FOR THE DAY)', 14, afterTableY);

    autoTable(doc, {
      startY: afterTableY + 4,
      margin: { left: 14, right: 14 },
      head: [['#', 'SKU', 'Product Name', 'Unit', 'Orders', 'Total Qty', 'Tick']],
      body: plan.productTotals.map((p, idx) => [
        String(idx + 1),
        p.sku,
        p.productName,
        p.unitType,
        String(p.orderCount),
        String(p.totalQuantity),
        '',
      ]),
      theme: 'grid',
      headStyles: {
        fillColor: [44, 49, 58],
        textColor: 255,
        fontSize: 8,
        fontStyle: 'bold',
        cellPadding: 2.2,
      },
      bodyStyles: {
        fontSize: 8,
        textColor: [23, 25, 28],
        valign: 'middle',
        cellPadding: 2.2,
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 28 },
        2: { cellWidth: 74 },
        3: { cellWidth: 22, halign: 'center' },
        4: { cellWidth: 16, halign: 'center' },
        5: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
        6: { cellWidth: 14, halign: 'center' },
      },
      didDrawCell: (data) => {
        if (data.section === 'body' && data.column.index === 6) {
          const boxSize = 4.6;
          const x = data.cell.x + (data.cell.width - boxSize) / 2;
          const y = data.cell.y + (data.cell.height - boxSize) / 2;
          doc.setFillColor(255, 255, 255);
          doc.setDrawColor(55, 62, 74);
          doc.setLineWidth(0.35);
          doc.rect(x, y, boxSize, boxSize, 'FD');
        }
      },
    });

    afterTableY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? afterTableY + 30;
  }

  // Executive Sign-Off Footer Block
  if (afterTableY > 258) {
    doc.addPage();
    afterTableY = 24;
  } else {
    afterTableY += 12;
  }

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(55, 62, 74);
  doc.text(
    'Executive Signature: _____________________________    Date: _______________',
    14,
    afterTableY
  );
  doc.text(
    'Driver / Vehicle No.: _____________________________    Verified By: _______________________',
    14,
    afterTableY + 8
  );

  addFooter(doc, settings);
  doc.save(`Delivery-Day-Plan-${plan.dateKey}.pdf`);
}

export function generateFinancialReportPdf(
  metrics: CombinedFinancialMetrics,
  expenses: Expense[],
  offlineSales: OfflineSale[],
  settings: SiteSettings,
  periodLabel: string
): void {
  const doc = new jsPDF();
  addHeader(doc, settings, 'FINANCIAL STATEMENT', `Period: ${periodLabel} | Generated ${new Date().toLocaleDateString('en-IN')}`);

  autoTable(doc, {
    startY: 40,
    head: [['Accounting Metric', 'Online Business', 'Offline Business', 'Combined Total']],
    body: [
      ['Recognized Revenue', fmt(metrics.online.recognizedRevenue, settings.currencySymbol), fmt(metrics.offline.recognizedRevenue, settings.currencySymbol), fmt(metrics.combinedRevenue, settings.currencySymbol)],
      ['Cash Received', fmt(metrics.online.cashReceived, settings.currencySymbol), fmt(metrics.offline.cashReceived, settings.currencySymbol), fmt(metrics.combinedCashReceived, settings.currencySymbol)],
      ['Outstanding Receivables', fmt(metrics.online.outstandingReceivables, settings.currencySymbol), fmt(metrics.offline.outstandingReceivables, settings.currencySymbol), fmt(metrics.combinedOutstanding, settings.currencySymbol)],
      ['Cost of Goods Sold (COGS)', fmt(metrics.online.costOfGoodsSold, settings.currencySymbol), fmt(metrics.offline.costOfGoodsSold, settings.currencySymbol), fmt(metrics.combinedCogs, settings.currencySymbol)],
      ['Gross Profit', fmt(metrics.online.grossProfit, settings.currencySymbol), fmt(metrics.offline.grossProfit, settings.currencySymbol), fmt(metrics.combinedGrossProfit, settings.currencySymbol)],
      ['Operating Expenses', fmt(metrics.online.operatingExpenses, settings.currencySymbol), fmt(metrics.offline.operatingExpenses, settings.currencySymbol), fmt(metrics.combinedExpenses, settings.currencySymbol)],
      ['Net Profit', fmt(metrics.online.netProfit, settings.currencySymbol), fmt(metrics.offline.netProfit, settings.currencySymbol), fmt(metrics.combinedNetProfit, settings.currencySymbol)],
    ],
    theme: 'grid',
    headStyles: { fillColor: [23, 25, 28], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
  });

  const yAfterSummary = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(`Recent Expenses (${expenses.filter((e) => !e.reversed).length}) & Offline Sales (${offlineSales.filter((s) => !s.reversed).length})`, 14, yAfterSummary + 10);

  autoTable(doc, {
    startY: yAfterSummary + 14,
    head: [['TXN ID', 'Date', 'Category', 'Source', 'Description', 'Amount']],
    body: expenses
      .filter((e) => !e.reversed)
      .slice(0, 20)
      .map((e) => [
        e.transactionId,
        new Date(e.createdAt).toLocaleDateString('en-IN'),
        e.category,
        e.source,
        e.description,
        fmt(e.amount, settings.currencySymbol),
      ]),
    theme: 'striped',
    headStyles: { fillColor: [23, 25, 28], fontSize: 8 },
    bodyStyles: { fontSize: 8 },
  });

  addFooter(doc, settings);
  doc.save(`Financial-Report-${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function generateInventoryReportPdf(products: Product[], settings: SiteSettings): void {
  const doc = new jsPDF();
  addHeader(doc, settings, 'INVENTORY & VALUATION REPORT', `${products.length} Active SKUs`);

  autoTable(doc, {
    startY: 40,
    head: [['SKU', 'Product', 'Category', 'Avail', 'Resv', 'Cost', 'Wholesale', 'Stock Value']],
    body: products
      .filter((p) => !p.archived)
      .map((p) => [
        p.sku,
        p.name,
        p.categoryName,
        String(p.availableStock),
        String(p.reservedStock),
        fmt(p.purchaseCost, settings.currencySymbol),
        fmt(p.wholesalePrice, settings.currencySymbol),
        fmt((p.availableStock + p.reservedStock) * p.purchaseCost, settings.currencySymbol),
      ]),
    theme: 'striped',
    headStyles: { fillColor: [23, 25, 28], fontSize: 8 },
    bodyStyles: { fontSize: 8 },
  });

  addFooter(doc, settings);
  doc.save(`Inventory-Report-${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function generateShopLedgerPdf(
  shopName: string,
  rows: ComputedLedgerRow[],
  closingBalance: number,
  settings: SiteSettings,
  options?: {
    periodLabel?: string;
    openingBroughtForward?: number;
    hasOpeningBroughtForward?: boolean;
    totalBilled?: number;
    totalPaid?: number;
  }
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const periodLabel = options?.periodLabel || 'All Time';
  const statusInfo = classifyBalanceStatus(closingBalance);
  addHeader(
    doc,
    settings,
    'ACCOUNT LEDGER STATEMENT',
    `Shop: ${shopName} | Period: ${periodLabel}`
  );

  const totalBilled =
    options?.totalBilled ?? rows.reduce((sum, r) => sum + (Number(r.debit) || 0), 0);
  const totalPaid =
    options?.totalPaid ?? rows.reduce((sum, r) => sum + (Number(r.credit) || 0), 0);

  // Executive summary box
  doc.setDrawColor(218, 222, 230);
  doc.setFillColor(247, 248, 250);
  doc.roundedRect(14, 37, 182, 18, 3, 3, 'FD');

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(23, 25, 28);
  doc.text(`Account: ${shopName}`, 18, 43.5);
  doc.text(`Status: ${statusInfo.adminLabel.toUpperCase()}`, 192, 43.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(80, 86, 98);
  const openingSnippet = options?.hasOpeningBroughtForward
    ? `Opening B/F: ${fmt(options.openingBroughtForward || 0, settings.currencySymbol)}   |   `
    : '';
  doc.text(
    `${openingSnippet}Billed (+): ${fmt(totalBilled, settings.currencySymbol)}   |   Paid / Credit (-): ${fmt(totalPaid, settings.currencySymbol)}   |   Closing: ${fmt(closingBalance, settings.currencySymbol)}`,
    18,
    50.5
  );
  doc.setTextColor(23, 25, 28);

  const tableBody: string[][] = [];
  if (options?.hasOpeningBroughtForward) {
    tableBody.push([
      '—',
      'Opening B/F',
      `Opening Balance Brought Forward (${periodLabel})`,
      '-',
      '-',
      fmt(options.openingBroughtForward || 0, settings.currencySymbol),
    ]);
  }

  for (const r of rows) {
    const meta = getLedgerEntryMeta(r.entryType);
    const desc = r.referenceId ? `${r.description}\nRef: ${r.referenceId}` : r.description;
    tableBody.push([
      new Date(r.createdAt).toLocaleDateString('en-IN'),
      meta.label,
      desc,
      r.debit > 0 ? fmt(r.debit, settings.currencySymbol) : '-',
      r.credit > 0 ? fmt(r.credit, settings.currencySymbol) : '-',
      fmt(r.closingBalance, settings.currencySymbol),
    ]);
  }

  autoTable(doc, {
    startY: 60,
    margin: { left: 14, right: 14 },
    head: [['Date', 'Type', 'Description', 'Billed (+)', 'Paid / Credit (-)', 'Balance']],
    body: tableBody.length > 0 ? tableBody : [['—', '—', 'No transactions in selected period', '-', '-', fmt(closingBalance, settings.currencySymbol)]],
    theme: 'grid',
    headStyles: { fillColor: [23, 25, 28], textColor: 255, fontSize: 8, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8, textColor: [23, 25, 28], valign: 'middle' },
    alternateRowStyles: { fillColor: [250, 251, 253] },
    columnStyles: {
      0: { cellWidth: 22 },
      1: { cellWidth: 32 },
      2: { cellWidth: 56 },
      3: { cellWidth: 24, halign: 'right' },
      4: { cellWidth: 24, halign: 'right' },
      5: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(
    `${statusInfo.adminLabel}: ${fmt(Math.abs(closingBalance), settings.currencySymbol)}${
      closingBalance < -0.01 ? ' (Credit)' : ''
    }`,
    196,
    finalY + 11,
    { align: 'right' }
  );

  addFooter(doc, settings);
  doc.save(`Ledger-${shopName.replace(/\s+/g, '-')}-${new Date().toISOString().slice(0, 10)}.pdf`);
}
