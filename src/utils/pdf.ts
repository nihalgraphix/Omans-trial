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
import {
  buildStatementFilename,
  prepareCustomerTradeStatementData,
  type CustomerTradeStatementData,
  type OfflineCollectionStatementData,
  type PaymentCollectionStatementData,
} from './statementPdfBuilder';
import { hexToRgb } from './themeColor';
import { resolveBrandLogoUrl } from './brandLogo';
import { escapePrintHtml, printHtmlSheet } from './printEngine';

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

function buildOrderBillPrintHtml(
  order: Order,
  settings: SiteSettings,
  shop?: UserProfile | null,
  isChallan = false
): string {
  const accentHex = escapePrintHtml(settings.accentColor || '#2563EB');
  const brandName = escapePrintHtml(settings.brandName || "Oman's");
  const logoUrl = escapePrintHtml(resolveBrandLogoUrl(settings.logoUrl));
  const invoiceNo = `INV-${order.orderNumber.replace(/^ORD-/, '')}`;
  const sym = settings.currencySymbol || '₹';
  const fmtCurrency = (val: number) =>
    `${sym === '₹' ? '₹' : `${escapePrintHtml(sym)} `}${Number(val || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const phoneLine = shop?.phone || order.shopPhone;
  const rowsHtml = order.items
    .map((item, idx) =>
      isChallan
        ? `<tr>
            <td class="c-idx">${idx + 1}</td>
            <td class="c-mono">${escapePrintHtml(item.sku || '—')}</td>
            <td>${escapePrintHtml(item.productName)}</td>
            <td class="c-right">${escapePrintHtml(item.unitType)}</td>
            <td class="c-right c-mono"><strong>${item.quantity}</strong></td>
            <td class="c-idx">[ &nbsp; ]</td>
          </tr>`
        : `<tr>
            <td class="c-idx">${idx + 1}</td>
            <td class="c-mono">${escapePrintHtml(item.sku || '—')}</td>
            <td>${escapePrintHtml(item.productName)}</td>
            <td class="c-right c-mono">${item.quantity} ${escapePrintHtml(item.unitType)}</td>
            <td class="c-right c-mono">${fmtCurrency(item.unitPrice)}</td>
            <td class="c-right c-mono">${Number(item.discountPercent || 0)}%</td>
            <td class="c-right c-mono"><strong>${fmtCurrency(item.lineTotal)}</strong></td>
          </tr>`
    )
    .join('');

  return `
    <div class="apb-root">
      <div class="apb-header">
        <div class="apb-brand">
          <img class="apb-logo" src="${logoUrl}" alt="${brandName}" />
          <div>
            <div class="apb-brand-name">${brandName}</div>
            <div class="apb-brand-meta">${escapePrintHtml(settings.businessAddress || '')} · ${escapePrintHtml(settings.contactPhone || '')} · ${escapePrintHtml(settings.contactEmail || '')}</div>
          </div>
        </div>
        <div class="apb-doc-meta">
          <div class="apb-doc-title">${isChallan ? 'DELIVERY CHALLAN' : 'WHOLESALE TAX INVOICE'}</div>
          <div class="apb-doc-sub">${isChallan ? 'Challan' : 'Invoice'}: ${escapePrintHtml(invoiceNo)} | Order: ${escapePrintHtml(order.orderNumber)}</div>
        </div>
      </div>
      <div class="apb-accent" style="background:${accentHex};"></div>

      <div class="apb-grid">
        <div>
          <div class="apb-label">Bill / Deliver To</div>
          <div class="apb-shop">${escapePrintHtml(order.shopName)}</div>
          <div class="apb-text">${escapePrintHtml(order.deliveryAddress || '')}</div>
          ${phoneLine ? `<div class="apb-text">Phone: ${escapePrintHtml(phoneLine)}</div>` : ''}
          ${shop?.gstNumber ? `<div class="apb-text">GSTIN: ${escapePrintHtml(shop.gstNumber)}</div>` : ''}
        </div>
        <div class="apb-order-meta">
          <div class="apb-label">Order Details</div>
          <div class="apb-text"><strong>Date:</strong> ${escapePrintHtml(new Date(order.createdAt).toLocaleDateString('en-IN'))}</div>
          <div class="apb-text"><strong>Order Status:</strong> ${escapePrintHtml(order.status)}</div>
          <div class="apb-text"><strong>Payment Status:</strong> ${escapePrintHtml(order.paymentStatus)}</div>
          ${order.driverName ? `<div class="apb-text"><strong>Driver:</strong> ${escapePrintHtml(order.driverName)}</div>` : ''}
        </div>
      </div>

      <table class="apb-table">
        <thead>
          ${
            isChallan
              ? '<tr><th class="c-idx">#</th><th>SKU</th><th>Product</th><th class="c-right">Unit</th><th class="c-right">Qty Ordered</th><th class="c-idx">Verified</th></tr>'
              : '<tr><th class="c-idx">#</th><th>SKU</th><th>Product</th><th class="c-right">Qty</th><th class="c-right">Unit Price</th><th class="c-right">Disc %</th><th class="c-right">Line Total</th></tr>'
          }
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>

      ${
        isChallan
          ? `<div class="apb-challan-sign">
              <div>Recipient Name &amp; Signature: ____________________________________</div>
              <div>Delivery Timestamp: _____________________ &nbsp;&nbsp; Cash Collected: _____________________</div>
            </div>`
          : `<div class="apb-totals">
              <div class="apb-total-row"><span>Subtotal</span><span class="c-mono">${fmtCurrency(order.subtotal)}</span></div>
              <div class="apb-total-row"><span>Discount</span><span class="c-mono">-${fmtCurrency(order.discountTotal)}</span></div>
              <div class="apb-total-row"><span>Delivery Charge</span><span class="c-mono">${fmtCurrency(order.deliveryCharge)}</span></div>
              <div class="apb-total-row apb-grand"><span>Grand Total</span><span class="c-mono">${fmtCurrency(order.grandTotal)}</span></div>
              <div class="apb-total-row apb-paid"><span>Cash Received</span><span class="c-mono">${fmtCurrency(order.cashReceived)}</span></div>
              <div class="apb-total-row apb-due"><span>Outstanding Balance</span><span class="c-mono">${fmtCurrency(order.outstandingBalance)}</span></div>
            </div>`
      }

      <div class="apb-footer">
        ${escapePrintHtml(settings.invoiceFooter || 'Authorized Wholesale Document — Cash Settlement Basis Only.')}
      </div>
    </div>
  `;
}

const ORDER_BILL_PAGE_CSS = `
  @page { size: A4 portrait; margin: 10mm; }
  .apb-root {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: #14161a;
    background: #ffffff;
    font-size: 11px;
    line-height: 1.4;
    width: 100%;
  }
  .apb-header {
    background: #17191c;
    color: #ffffff;
    padding: 16px 20px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .apb-brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
  .apb-logo { height: 38px; width: auto; max-width: 90px; object-fit: contain; background: #ffffff; border-radius: 6px; padding: 3px; }
  .apb-brand-name { font-size: 18px; font-weight: 800; letter-spacing: -0.01em; }
  .apb-brand-meta { font-size: 9.5px; opacity: 0.85; margin-top: 2px; }
  .apb-doc-meta { text-align: right; flex-shrink: 0; }
  .apb-doc-title { font-size: 14px; font-weight: 800; letter-spacing: 0.03em; }
  .apb-doc-sub { font-size: 9.5px; opacity: 0.85; margin-top: 2px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .apb-accent { height: 3px; width: 100%; }
  .apb-grid {
    display: flex;
    justify-content: space-between;
    gap: 24px;
    padding: 16px 4px 14px;
  }
  .apb-label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #5b606a; margin-bottom: 4px; }
  .apb-shop { font-size: 13px; font-weight: 700; margin-bottom: 2px; }
  .apb-text { font-size: 10.5px; color: #2d3138; }
  .apb-order-meta { text-align: right; white-space: nowrap; }
  .apb-table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  .apb-table th {
    background: #17191c;
    color: #ffffff;
    font-size: 9.5px;
    font-weight: 700;
    text-align: left;
    padding: 7px 8px;
    border: 1px solid #17191c;
  }
  .apb-table td {
    font-size: 10px;
    padding: 6px 8px;
    border: 1px solid #d7dce4;
    vertical-align: top;
  }
  .apb-table tbody tr:nth-child(even) { background: #f8f9fb; }
  .c-idx { text-align: center; width: 32px; }
  .c-right { text-align: right; }
  .c-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-variant-numeric: tabular-nums; }
  .apb-totals {
    margin-top: 14px;
    margin-left: auto;
    width: 260px;
    border: 1px solid #d7dce4;
    border-radius: 6px;
    padding: 10px 12px;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .apb-total-row {
    display: flex;
    justify-content: space-between;
    padding: 3px 0;
    font-size: 10.5px;
  }
  .apb-grand {
    font-size: 12.5px;
    font-weight: 800;
    border-top: 1.5px solid #17191c;
    border-bottom: 1px solid #e5e7eb;
    margin-top: 4px;
    padding: 6px 0;
  }
  .apb-paid { color: #15803d; font-weight: 700; padding-top: 5px; }
  .apb-due { color: #b91c1c; font-weight: 700; }
  .apb-challan-sign {
    margin-top: 28px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    font-size: 10.5px;
    page-break-inside: avoid;
  }
  .apb-footer {
    margin-top: 24px;
    padding-top: 8px;
    border-top: 1px solid #d7dce4;
    font-size: 9px;
    color: #6b7280;
    text-align: center;
  }
`;

export function printPdfBlobUrl(blobUrl: string, fallbackFilename = 'Document.pdf'): boolean {
  if (typeof document === 'undefined') return false;

  const triggerDownload = () => {
    try {
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = fallbackFilename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      // Ignore fallback errors
    }
  };

  try {
    // Use real viewport-sized offscreen iframe rather than 0x0 so Chrome/Safari render the PDF viewer
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.left = '-9999px';
    iframe.style.top = '0';
    iframe.style.width = '794px';
    iframe.style.height = '1123px';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.src = blobUrl;

    const cleanup = () => {
      try {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      } catch {
        // Ignore cleanup errors
      }
    };

    iframe.onload = () => {
      window.setTimeout(() => {
        try {
          if (!iframe.contentWindow) {
            cleanup();
            triggerDownload();
            return;
          }
          iframe.contentWindow.focus();
          iframe.contentWindow.print();
        } catch {
          triggerDownload();
        }
        window.setTimeout(cleanup, 120000);
      }, 250);
    };

    iframe.onerror = () => {
      cleanup();
      triggerDownload();
    };

    document.body.appendChild(iframe);
    return true;
  } catch {
    triggerDownload();
    return false;
  }
}

export function generateOrderInvoicePdf(
  order: Order,
  settings: SiteSettings,
  shop?: UserProfile | null,
  mode: 'download' | 'preview' | 'challan' | 'print' = 'download'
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
  if (mode === 'print') {
    const billHtml = buildOrderBillPrintHtml(order, settings, shop, isChallan);
    void printHtmlSheet({
      html: billHtml,
      pageCss: ORDER_BILL_PAGE_CSS,
      title: `${isChallan ? 'Challan' : 'Bill'}-${order.orderNumber}`,
      fallbackDownload: () => {
        doc.save(`Bill-${order.orderNumber}.pdf`);
      },
    });
    return;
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

function drawKpiStrip(
  doc: jsPDF,
  startY: number,
  cards: Array<{
    label: string;
    value: string;
    subtext?: string;
    highlightRgb?: [number, number, number];
  }>
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const gap = 3;
  const cardWidth = (pageWidth - marginX * 2 - gap * (cards.length - 1)) / cards.length;
  const cardHeight = 20;

  cards.forEach((card, idx) => {
    const x = marginX + idx * (cardWidth + gap);
    doc.setDrawColor(224, 228, 236);
    doc.setFillColor(248, 249, 251);
    doc.roundedRect(x, startY, cardWidth, cardHeight, 2.5, 2.5, 'FD');

    if (card.highlightRgb) {
      doc.setFillColor(card.highlightRgb[0], card.highlightRgb[1], card.highlightRgb[2]);
      doc.rect(x, startY + 2, 1.4, cardHeight - 4, 'F');
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(110, 117, 130);
    doc.text(card.label.toUpperCase(), x + 4, startY + 5.5, { maxWidth: cardWidth - 6 });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    if (card.highlightRgb) {
      doc.setTextColor(card.highlightRgb[0], card.highlightRgb[1], card.highlightRgb[2]);
    } else {
      doc.setTextColor(23, 25, 28);
    }
    doc.text(card.value, x + 4, startY + 12.2, { maxWidth: cardWidth - 6 });

    if (card.subtext) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(120, 127, 140);
      doc.text(card.subtext, x + 4, startY + 17.2, { maxWidth: cardWidth - 6 });
    }
  });

  doc.setTextColor(23, 25, 28);
  return startY + cardHeight;
}

function formatPdfDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getLastTableY(doc: jsPDF, fallback: number): number {
  return (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? fallback;
}

export function generateCustomerTradeStatementPdf(
  data: CustomerTradeStatementData,
  settings: SiteSettings
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const sym = settings.currencySymbol;
  const accent = hexToRgb(settings.accentColor || '#2563EB');

  addHeader(
    doc,
    settings,
    'CUSTOMER TRADE STATEMENT',
    `Stmt #${data.statementNumber} | Period: ${data.periodLabel}`
  );

  // 2-Column Customer & Statement Info Box
  const boxY = 36;
  const boxHeight = 29;
  doc.setDrawColor(220, 224, 232);
  doc.setFillColor(250, 251, 253);
  doc.roundedRect(14, boxY, 182, boxHeight, 3, 3, 'FD');

  // Vertical divider
  doc.setDrawColor(230, 233, 240);
  doc.line(110, boxY + 3, 110, boxY + boxHeight - 3);

  // Left: Customer details
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(120, 127, 140);
  doc.text('ACCOUNT HOLDER', 18, boxY + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(23, 25, 28);
  doc.text(data.shopName, 18, boxY + 11.2, { maxWidth: 88 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(75, 82, 95);
  const leftLines: string[] = [];
  if (data.contactName && data.contactName !== data.shopName) {
    leftLines.push(`Contact: ${data.contactName}`);
  }
  const contactLine = [data.phone, data.email].filter(Boolean).join('  |  ');
  if (contactLine) leftLines.push(contactLine);
  if (data.address) leftLines.push(data.address);
  if (data.gstNumber) leftLines.push(`Tax / GSTIN: ${data.gstNumber}`);

  let leftCursor = boxY + 15.8;
  leftLines.slice(0, 3).forEach((line) => {
    doc.text(line, 18, leftCursor, { maxWidth: 88 });
    leftCursor += 4.1;
  });

  // Right: Statement & Credit Metadata
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(120, 127, 140);
  doc.text('STATEMENT SUMMARY', 114, boxY + 5.5);

  const metaRows: Array<[string, string]> = [
    ['Generated:', `${formatPdfDate(data.generatedAtIso)} · ${new Date(data.generatedAtIso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`],
    ['Account Status:', data.accountStatusLabel],
    [
      'Credit Limit:',
      data.creditLimit > 0
        ? `${fmt(data.creditLimit, sym)} (${data.creditUsagePct}% used)`
        : 'Standard Cash Terms',
    ],
    ['Reconciliation:', `${data.reconciliationLabel} · ${data.collectionRatePct}% paid`],
  ];

  let rightCursor = boxY + 10.6;
  metaRows.forEach(([label, val]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(110, 117, 130);
    doc.text(label, 114, rightCursor);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(23, 25, 28);
    doc.text(val, 192, rightCursor, { align: 'right', maxWidth: 55 });
    rightCursor += 4.5;
  });

  // 4-Tile Financial Summary Strip
  const closingToneRgb: [number, number, number] =
    data.closingBalance > 0.01
      ? [180, 83, 9]
      : data.closingBalance < -0.01
      ? [5, 150, 105]
      : [5, 150, 105];

  const kpiEndY = drawKpiStrip(doc, boxY + boxHeight + 4, [
    {
      label: data.hasOpeningBroughtForward ? 'Opening B/F' : 'All-Time Billed',
      value: fmt(
        data.hasOpeningBroughtForward ? data.openingBroughtForward : data.allTimeBilled,
        sym
      ),
      subtext: data.hasOpeningBroughtForward ? 'Brought forward' : `${data.rows.length} entries`,
    },
    {
      label: 'Period Billed (+)',
      value: fmt(data.periodBilled, sym),
      subtext: data.periodLabel,
      highlightRgb: [180, 83, 9],
    },
    {
      label: 'Period Paid / Cr (-)',
      value: fmt(data.periodPaid, sym),
      subtext: `${data.collectionRatePct}% overall paid`,
      highlightRgb: [5, 150, 105],
    },
    {
      label: 'Closing Balance',
      value: fmt(Math.abs(data.closingBalance), sym),
      subtext:
        data.closingBalance > 0.01
          ? 'Amount Payable'
          : data.closingBalance < -0.01
          ? 'Advance Credit'
          : 'Account Settled',
      highlightRgb: closingToneRgb,
    },
  ]);

  // Ledger Transactions Section Title
  let cursorY = kpiEndY + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(23, 25, 28);
  doc.text(`Account Activity & Running Balance (${data.rows.length} entries)`, 14, cursorY);

  const tableBody: Array<Array<string>> = [];
  if (data.hasOpeningBroughtForward) {
    tableBody.push([
      '—',
      'Opening B/F',
      '—',
      `Opening Balance Brought Forward (${data.periodLabel})`,
      '-',
      '-',
      fmt(data.openingBroughtForward, sym),
    ]);
  }

  for (const r of data.rows) {
    tableBody.push([
      formatPdfDate(r.dateIso),
      r.typeLabel,
      r.referenceId,
      r.description,
      r.debit > 0 ? fmt(r.debit, sym) : '-',
      r.credit > 0 ? fmt(r.credit, sym) : '-',
      fmt(r.runningBalance, sym),
    ]);
  }

  if (tableBody.length === 0) {
    tableBody.push([
      '—',
      '—',
      '—',
      'No ledger transactions recorded in the selected period.',
      '-',
      '-',
      fmt(data.closingBalance, sym),
    ]);
  }

  // Totals Footer Row
  const totalsRow = [
    '',
    'TOTALS',
    '',
    `Closing Status: ${data.accountStatusLabel}`,
    fmt(data.periodBilled, sym),
    fmt(data.periodPaid, sym),
    fmt(data.closingBalance, sym),
  ];

  autoTable(doc, {
    startY: cursorY + 3,
    margin: { left: 14, right: 14, bottom: 22 },
    showHead: 'everyPage',
    head: [['Date', 'Type', 'Ref #', 'Description', 'Debit (+)', 'Credit (-)', 'Balance']],
    body: tableBody,
    foot: [totalsRow],
    theme: 'grid',
    headStyles: {
      fillColor: [23, 25, 28],
      textColor: 255,
      fontSize: 7.6,
      fontStyle: 'bold',
      cellPadding: 2.6,
    },
    bodyStyles: {
      fontSize: 7.5,
      textColor: [28, 31, 38],
      valign: 'middle',
      cellPadding: 2.3,
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [23, 25, 28],
      fontSize: 7.8,
      fontStyle: 'bold',
      cellPadding: 2.8,
    },
    alternateRowStyles: { fillColor: [250, 251, 253] },
    columnStyles: {
      0: { cellWidth: 21 },
      1: { cellWidth: 26 },
      2: { cellWidth: 23 },
      3: { cellWidth: 44 },
      4: { cellWidth: 22, halign: 'right' },
      5: { cellWidth: 22, halign: 'right' },
      6: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
    },
    didParseCell(hookData) {
      if (hookData.section === 'body') {
        if (data.hasOpeningBroughtForward && hookData.row.index === 0) {
          hookData.cell.styles.fillColor = [241, 245, 249];
          hookData.cell.styles.fontStyle = 'italic';
        }
        if (hookData.column.index === 4 && hookData.cell.raw !== '-') {
          hookData.cell.styles.textColor = [180, 83, 9];
        }
        if (hookData.column.index === 5 && hookData.cell.raw !== '-') {
          hookData.cell.styles.textColor = [5, 150, 105];
        }
      }
      if (hookData.section === 'foot') {
        if (hookData.column.index >= 4) {
          hookData.cell.styles.halign = 'right';
        }
        if (hookData.column.index === 6) {
          hookData.cell.styles.textColor = closingToneRgb;
        }
      }
    },
  });

  cursorY = getLastTableY(doc, 150) + 8;

  // Optional Section: Open / Pending Orders Breakdown
  if (data.openOrders.length > 0) {
    if (cursorY > 235) {
      doc.addPage();
      cursorY = 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(23, 25, 28);
    doc.text(
      `Open Invoices / Unpaid Orders (${data.openOrders.length} open · Due ${fmt(data.totalOpenOrdersDue, sym)})`,
      14,
      cursorY
    );

    autoTable(doc, {
      startY: cursorY + 3,
      margin: { left: 14, right: 14, bottom: 22 },
      head: [['Order #', 'Date', 'Order Status', 'Order Total', 'Paid So Far', 'Balance Due']],
      body: data.openOrders.map((ord) => [
        ord.orderNumber,
        formatPdfDate(ord.dateIso),
        ord.status,
        fmt(ord.grandTotal, sym),
        fmt(ord.cashReceived, sym),
        fmt(ord.outstandingBalance, sym),
      ]),
      foot: [
        [
          'TOTAL',
          '',
          `${data.openOrders.length} open`,
          fmt(data.openOrders.reduce((s, o) => s + o.grandTotal, 0), sym),
          fmt(data.openOrders.reduce((s, o) => s + o.cashReceived, 0), sym),
          fmt(data.totalOpenOrdersDue, sym),
        ],
      ],
      theme: 'striped',
      headStyles: { fillColor: [accent.r, accent.g, accent.b], textColor: 255, fontSize: 7.6 },
      bodyStyles: { fontSize: 7.6, textColor: [23, 25, 28] },
      footStyles: {
        fillColor: [248, 250, 252],
        textColor: [23, 25, 28],
        fontSize: 7.8,
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: 32, fontStyle: 'bold' },
        1: { cellWidth: 26 },
        2: { cellWidth: 32 },
        3: { cellWidth: 30, halign: 'right' },
        4: { cellWidth: 30, halign: 'right' },
        5: { cellWidth: 32, halign: 'right', fontStyle: 'bold', textColor: [180, 83, 9] },
      },
    });
    cursorY = getLastTableY(doc, cursorY + 30) + 8;
  }

  // Settlement Notice & Authorized Signatory Block
  if (cursorY > 248) {
    doc.addPage();
    cursorY = 24;
  }
  doc.setDrawColor(225, 229, 236);
  doc.setFillColor(249, 250, 252);
  doc.roundedRect(14, cursorY, 182, 24, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(23, 25, 28);
  doc.text('SETTLEMENT & VERIFICATION NOTE', 18, cursorY + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(95, 102, 115);
  doc.text(
    'Please verify this statement against your invoices and cash receipts. Report any discrepancy within 7 days.',
    18,
    cursorY + 10.2,
    { maxWidth: 112 }
  );
  doc.text(`Account Ref: ${data.statementNumber}`, 18, cursorY + 19.2);

  doc.setDrawColor(160, 168, 180);
  doc.line(142, cursorY + 16.5, 190, cursorY + 16.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(65, 72, 85);
  doc.text('Authorized Signatory', 166, cursorY + 20.8, { align: 'center' });

  addFooter(doc, settings);
  doc.save(buildStatementFilename('Trade-Statement', data.shopName));
}

export function generateShopLedgerPdf(
  shopName: string,
  rows: ComputedLedgerRow[],
  closingBalance: number,
  settings: SiteSettings,
  options?: {
    shop?: UserProfile | null;
    periodLabel?: string;
    openingBroughtForward?: number;
    hasOpeningBroughtForward?: boolean;
    totalBilled?: number;
    totalPaid?: number;
    allTimeBilled?: number;
    allTimePaid?: number;
    collectionRatePct?: number;
    isReconciled?: boolean;
    reconciliationVariance?: number;
    openOrders?: Order[];
    perspective?: 'admin' | 'shop';
  }
): void {
  const statementData = prepareCustomerTradeStatementData({
    shopName,
    shop: options?.shop,
    rows,
    closingBalance,
    periodLabel: options?.periodLabel,
    openingBroughtForward: options?.openingBroughtForward,
    hasOpeningBroughtForward: options?.hasOpeningBroughtForward,
    totalBilled: options?.totalBilled,
    totalPaid: options?.totalPaid,
    allTimeBilled: options?.allTimeBilled,
    allTimePaid: options?.allTimePaid,
    collectionRatePct: options?.collectionRatePct,
    isReconciled: options?.isReconciled,
    reconciliationVariance: options?.reconciliationVariance,
    openOrders: options?.openOrders,
    perspective: options?.perspective,
  });
  generateCustomerTradeStatementPdf(statementData, settings);
}

export function generatePaymentCollectionStatementPdf(
  data: PaymentCollectionStatementData,
  settings: SiteSettings
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const sym = settings.currencySymbol;
  const accent = hexToRgb(settings.accentColor || '#2563EB');

  addHeader(
    doc,
    settings,
    'PAYMENT COLLECTION STATEMENT',
    `Stmt #${data.statementNumber} | Period: ${data.periodLabel}`
  );

  // Meta strip
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(95, 102, 115);
  doc.text(
    `Generated: ${formatPdfDate(data.generatedAtIso)} · Scope: ${data.filterSummary}`,
    14,
    37.5
  );
  doc.text(
    `Online Dues: ${fmt(data.onlineReceivables, sym)}  |  Offline Dues: ${fmt(data.offlineReceivables, sym)}`,
    196,
    37.5,
    { align: 'right' }
  );

  const kpiEndY = drawKpiStrip(doc, 41, [
    {
      label: 'Total Receivables',
      value: fmt(data.totalReceivables, sym),
      subtext: 'Online + Offline live',
      highlightRgb: data.totalReceivables > 0.01 ? [180, 83, 9] : [5, 150, 105],
    },
    {
      label: 'Cash Collected',
      value: fmt(data.totalCollectedPeriod, sym),
      subtext: `${data.receiptCount} receipt${data.receiptCount === 1 ? '' : 's'} (${data.periodLabel})`,
      highlightRgb: [5, 150, 105],
    },
    {
      label: 'Open Order Queue',
      value: String(data.openOrderCount),
      subtext: `Pending: ${fmt(data.pendingOrderTotalDue, sym)}`,
      highlightRgb: data.openOrderCount > 0 ? [180, 83, 9] : [5, 150, 105],
    },
    {
      label: 'Collection Channels',
      value: `${data.methodBreakdown.length || 1} Active`,
      subtext: data.methodBreakdown[0]
        ? `Top: ${data.methodBreakdown[0].method}`
        : 'Cash Settlement',
      highlightRgb: [accent.r, accent.g, accent.b],
    },
  ]);

  let cursorY = kpiEndY + 6;

  // Compact Method Breakdown Banner
  if (data.methodBreakdown.length > 0) {
    doc.setDrawColor(225, 229, 236);
    doc.setFillColor(249, 250, 252);
    doc.roundedRect(14, cursorY, 182, 11, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(75, 82, 95);
    doc.text('BY PAYMENT METHOD:', 18, cursorY + 6.7);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(23, 25, 28);
    const breakdownText = data.methodBreakdown
      .map((m) => `${m.method}: ${fmt(m.totalAmount, sym)} (${m.count})`)
      .join('   |   ');
    doc.text(breakdownText, 52, cursorY + 6.7, { maxWidth: 140 });
    cursorY += 16;
  }

  // Section 1: Confirmed Payment Receipts
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(23, 25, 28);
  doc.text(`1. Confirmed Payment Receipts (${data.receiptCount})`, 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 3,
    margin: { left: 14, right: 14, bottom: 22 },
    showHead: 'everyPage',
    head: [['Receipt #', 'Date', 'Shop', 'Order #', 'Method', 'Collected', 'Balance Due', 'Status']],
    body:
      data.receipts.length > 0
        ? data.receipts.map((r) => [
            r.receiptNumber,
            formatPdfDate(r.dateIso),
            r.shopName,
            r.orderNumber,
            r.method,
            fmt(r.amountCollected, sym),
            fmt(r.remainingBalance, sym),
            r.status,
          ])
        : [['—', '—', 'No payment receipts in selected period', '—', '—', '-', '-', '—']],
    foot: [
      [
        'TOTAL',
        '',
        `${data.receiptCount} receipt${data.receiptCount === 1 ? '' : 's'}`,
        '',
        '',
        fmt(data.totalCollectedPeriod, sym),
        '',
        '',
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [23, 25, 28], textColor: 255, fontSize: 7.4, fontStyle: 'bold' },
    bodyStyles: { fontSize: 7.3, textColor: [28, 31, 38], valign: 'middle' },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [23, 25, 28],
      fontSize: 7.6,
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [250, 251, 253] },
    columnStyles: {
      0: { cellWidth: 23, fontStyle: 'bold' },
      1: { cellWidth: 20 },
      2: { cellWidth: 34 },
      3: { cellWidth: 22 },
      4: { cellWidth: 25 },
      5: { cellWidth: 21, halign: 'right', textColor: [5, 150, 105], fontStyle: 'bold' },
      6: { cellWidth: 19, halign: 'right' },
      7: { cellWidth: 18 },
    },
  });

  cursorY = getLastTableY(doc, 140) + 9;

  // Section 2: Outstanding / Pending Order Collections Queue
  if (cursorY > 235) {
    doc.addPage();
    cursorY = 20;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(23, 25, 28);
  doc.text(
    `2. Outstanding & Pending Order Collections (${data.openOrderCount} open · Due ${fmt(data.pendingOrderTotalDue, sym)})`,
    14,
    cursorY
  );

  autoTable(doc, {
    startY: cursorY + 3,
    margin: { left: 14, right: 14, bottom: 22 },
    showHead: 'everyPage',
    head: [['Order #', 'Date', 'Shop', 'Qty', 'Order Total', 'Paid', 'Balance Due', 'Status']],
    body:
      data.pendingOrders.length > 0
        ? data.pendingOrders.map((o) => [
            o.orderNumber,
            formatPdfDate(o.dateIso),
            o.shopName,
            String(o.itemCount),
            fmt(o.grandTotal, sym),
            fmt(o.cashReceived, sym),
            fmt(o.remainingBalance, sym),
            o.status,
          ])
        : [['—', '—', 'All active orders are fully settled', '-', '-', '-', fmt(0, sym), 'Completed']],
    foot: [
      [
        'TOTAL',
        '',
        `${data.openOrderCount} open order${data.openOrderCount === 1 ? '' : 's'}`,
        '',
        fmt(data.pendingOrders.reduce((s, o) => s + o.grandTotal, 0), sym),
        fmt(data.pendingOrders.reduce((s, o) => s + o.cashReceived, 0), sym),
        fmt(data.pendingOrderTotalDue, sym),
        '',
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [accent.r, accent.g, accent.b], textColor: 255, fontSize: 7.4, fontStyle: 'bold' },
    bodyStyles: { fontSize: 7.3, textColor: [28, 31, 38], valign: 'middle' },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [23, 25, 28],
      fontSize: 7.6,
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [250, 251, 253] },
    columnStyles: {
      0: { cellWidth: 23, fontStyle: 'bold' },
      1: { cellWidth: 20 },
      2: { cellWidth: 42 },
      3: { cellWidth: 12, halign: 'right' },
      4: { cellWidth: 22, halign: 'right' },
      5: { cellWidth: 21, halign: 'right', textColor: [5, 150, 105] },
      6: { cellWidth: 22, halign: 'right', textColor: [180, 83, 9], fontStyle: 'bold' },
      7: { cellWidth: 20 },
    },
  });

  addFooter(doc, settings);
  doc.save(buildStatementFilename('Payment-Collection-Statement', data.periodLabel));
}

export function generateOfflineCollectionStatementPdf(
  data: OfflineCollectionStatementData,
  settings: SiteSettings
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const sym = settings.currencySymbol;

  addHeader(
    doc,
    settings,
    'OFFLINE COLLECTIONS STATEMENT',
    `Stmt #${data.statementNumber} | Period: ${data.periodLabel}`
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(95, 102, 115);
  doc.text(
    `Generated: ${formatPdfDate(data.generatedAtIso)} · View: ${data.filterLabel}`,
    14,
    37.5
  );

  const kpiEndY = drawKpiStrip(doc, 41, [
    {
      label: 'Total Offline Billed',
      value: fmt(data.totalBilled, sym),
      subtext: `${data.billCount} bill${data.billCount === 1 ? '' : 's'}`,
    },
    {
      label: 'Offline Cash Collected',
      value: fmt(data.totalCollected, sym),
      subtext: `${data.settledCount} settled`,
      highlightRgb: [5, 150, 105],
    },
    {
      label: 'Pending Offline Dues',
      value: fmt(data.totalDue, sym),
      subtext: `${data.openDueCount} bill${data.openDueCount === 1 ? '' : 's'} due`,
      highlightRgb: data.totalDue > 0.01 ? [180, 83, 9] : [5, 150, 105],
    },
    {
      label: 'Collection Rate',
      value: `${data.totalBilled > 0 ? Math.min(100, Math.round((data.totalCollected / data.totalBilled) * 100)) : 100}%`,
      subtext: 'Counter wholesale',
    },
  ]);

  autoTable(doc, {
    startY: kpiEndY + 7,
    margin: { left: 14, right: 14, bottom: 22 },
    showHead: 'everyPage',
    head: [['TXN ID', 'Date', 'Offline Shop / Buyer', 'Products', 'Bill Total', 'Collected', 'Due', 'Status']],
    body:
      data.rows.length > 0
        ? data.rows.map((r) => [
            r.transactionId,
            formatPdfDate(r.dateIso),
            r.customerPhone ? `${r.customerName}\n${r.customerPhone}` : r.customerName,
            r.itemsSummary,
            fmt(r.grandTotal, sym),
            fmt(r.cashReceived, sym),
            fmt(r.remainingDue, sym),
            r.status,
          ])
        : [['—', '—', 'No offline bills match the selected filter', '—', '-', '-', '-', '—']],
    foot: [
      [
        'TOTAL',
        '',
        `${data.billCount} bill${data.billCount === 1 ? '' : 's'}`,
        '',
        fmt(data.totalBilled, sym),
        fmt(data.totalCollected, sym),
        fmt(data.totalDue, sym),
        '',
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [23, 25, 28], textColor: 255, fontSize: 7.4, fontStyle: 'bold' },
    bodyStyles: { fontSize: 7.3, textColor: [28, 31, 38], valign: 'middle' },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [23, 25, 28],
      fontSize: 7.6,
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [250, 251, 253] },
    columnStyles: {
      0: { cellWidth: 21, fontStyle: 'bold' },
      1: { cellWidth: 19 },
      2: { cellWidth: 33 },
      3: { cellWidth: 34 },
      4: { cellWidth: 19, halign: 'right' },
      5: { cellWidth: 19, halign: 'right', textColor: [5, 150, 105] },
      6: { cellWidth: 19, halign: 'right', textColor: [180, 83, 9], fontStyle: 'bold' },
      7: { cellWidth: 18 },
    },
  });

  addFooter(doc, settings);
  doc.save(buildStatementFilename('Offline-Collections-Statement', data.periodLabel));
}

