import { jsPDF } from 'jspdf';
import type { SiteSettings } from '../types';
import {
  encodeCode128B,
  formatStickerDate,
  formatStickerPriceDisplay,
  type ProductStickerDraft,
} from './barcode128';
import { resolveBrandLogoUrl } from './brandLogo';
import { buildStatementFilename } from './statementPdfBuilder';
import {
  computeStickerSheetLayout,
  type StickerCutGuideStyle,
  type StickerLayoutConfig,
} from './stickerLayout';
import { hexToRgb } from './themeColor';
import { escapePrintHtml, printHtmlSheet } from './printEngine';

interface LoadedLogoAsset {
  dataUrl: string;
  aspectRatio: number;
}

/**
 * Loads the brand logo URL into a crisp PNG Data URL with its exact aspect ratio
 * so jsPDF embeds Oman's logo cleanly without CORS or distortion issues.
 */
async function loadLogoPngForPdf(logoUrl: string): Promise<LoadedLogoAsset | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  return new Promise((resolve) => {
    const img = new Image();
    if (!logoUrl.startsWith('data:') && !logoUrl.startsWith('/')) {
      img.crossOrigin = 'anonymous';
    }
    const timer = window.setTimeout(() => resolve(null), 4000);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const w = img.naturalWidth || img.width || 320;
        const h = img.naturalHeight || img.height || 160;
        const maxSide = 480;
        const scale = Math.min(1, maxSide / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * scale));
        const ch = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.clearRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          aspectRatio: w / Math.max(1, h),
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = logoUrl;
  });
}

function toPdfCurrencySymbol(symbol: string): string {
  return symbol === '₹' ? 'Rs.' : symbol || 'Rs.';
}

function drawStickerAt(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  draft: ProductStickerDraft,
  settings: SiteSettings,
  logo: LoadedLogoAsset | null,
  cutGuide: StickerCutGuideStyle = 'border'
) {
  const scale = Math.min(w / 75, h / 50); // Proportional scale for any custom W x H
  const pad = Math.max(1.8, 2.6 * scale);
  const innerW = w - pad * 2;
  const accent = hexToRgb(settings.accentColor || '#2563EB');

  // Background fill
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(x, y, w, h, 1.6 * scale, 1.6 * scale, 'F');

  // Border / Cut Guide Styling
  if (cutGuide === 'border') {
    doc.setDrawColor(210, 214, 222);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, y, w, h, 1.6 * scale, 1.6 * scale, 'S');
  } else if (cutGuide === 'dashed') {
    doc.setDrawColor(170, 176, 188);
    doc.setLineWidth(0.22);
    const pdfDoc = doc as unknown as { setLineDashPattern?: (a: number[], p: number) => void };
    pdfDoc.setLineDashPattern?.([1.4, 1.2], 0);
    doc.rect(x, y, w, h, 'S');
    pdfDoc.setLineDashPattern?.([], 0);
  } else if (cutGuide === 'crop_marks') {
    const tick = Math.min(2.6, Math.max(1.4, 2 * scale));
    doc.setDrawColor(120, 127, 140);
    doc.setLineWidth(0.25);
    // Top-left, Top-right, Bottom-left, Bottom-right ticks
    doc.line(x, y, x + tick, y);
    doc.line(x, y, x, y + tick);
    doc.line(x + w - tick, y, x + w, y);
    doc.line(x + w, y, x + w, y + tick);
    doc.line(x, y + h, x + tick, y + h);
    doc.line(x, y + h - tick, x, y + h);
    doc.line(x + w - tick, y + h, x + w, y + h);
    doc.line(x + w, y + h - tick, x + w, y + h);
  }

  // Subtle top accent hairline
  doc.setFillColor(accent.r, accent.g, accent.b);
  doc.rect(x + 1.5 * scale, y, w - 3 * scale, 0.7 * scale, 'F');

  const headerY = y + pad;
  const headerH = 8.2 * scale;

  // Brand Logo (Left)
  if (draft.showLogo && logo) {
    const maxLogoH = headerH;
    const maxLogoW = 24 * scale;
    let drawW = maxLogoH * logo.aspectRatio;
    let drawH = maxLogoH;
    if (drawW > maxLogoW) {
      drawW = maxLogoW;
      drawH = drawW / Math.max(0.2, logo.aspectRatio);
    }
    const logoY = headerY + (headerH - drawH) / 2;
    doc.addImage(logo.dataUrl, 'PNG', x + pad, logoY, drawW, drawH);
  } else if (draft.showLogo) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5 * scale);
    doc.setTextColor(210, 24, 24);
    doc.text(settings.brandName || "Oman's", x + pad, headerY + 5.2 * scale);
  }

  // Price Badge (Right)
  const pdfPrice = formatStickerPriceDisplay(
    draft.priceText,
    toPdfCurrencySymbol(settings.currencySymbol),
    draft.unitLabel
  );
  const priceBoxW = Math.min(innerW * 0.56, Math.max(24 * scale, pdfPrice.length * 1.95 * scale + 5 * scale));
  const priceBoxX = x + w - pad - priceBoxW;
  doc.setFillColor(23, 25, 28);
  doc.roundedRect(priceBoxX, headerY + 0.5 * scale, priceBoxW, headerH - 1 * scale, 1.4 * scale, 1.4 * scale, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8 * scale);
  doc.setTextColor(255, 255, 255);
  doc.text(pdfPrice, priceBoxX + priceBoxW / 2, headerY + 5.2 * scale, {
    align: 'center',
    maxWidth: priceBoxW - 2.4 * scale,
  });

  // Divider below header
  const afterHeaderY = headerY + headerH + 1.2 * scale;
  doc.setDrawColor(232, 235, 240);
  doc.setLineWidth(0.2);
  doc.line(x + pad, afterHeaderY, x + w - pad, afterHeaderY);

  // Product Name
  const nameY = afterHeaderY + 3.8 * scale;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8 * scale);
  doc.setTextColor(20, 22, 26);
  const productLines = doc.splitTextToSize(
    (draft.productName || "Oman's Product").trim(),
    innerW
  ) as string[];
  const visibleNameLines = productLines.slice(0, 2);
  visibleNameLines.forEach((line, idx) => {
    doc.text(line, x + pad, nameY + idx * 3.6 * scale);
  });

  // Packed & Exp Date Strip
  const dateRowY = afterHeaderY + (visibleNameLines.length > 1 ? 9.2 : 6.4) * scale;
  const dateBoxH = 5.4 * scale;
  doc.setFillColor(246, 248, 250);
  doc.setDrawColor(228, 232, 238);
  doc.roundedRect(x + pad, dateRowY, innerW, dateBoxH, 1 * scale, 1 * scale, 'FD');

  const packedLabel = `PKD: ${formatStickerDate(draft.packedDate)}`;
  const expLabel = `EXP: ${formatStickerDate(draft.expiryDate)}`;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.1 * scale);
  doc.setTextColor(40, 44, 52);
  doc.text(packedLabel, x + pad + 2 * scale, dateRowY + 3.6 * scale, {
    maxWidth: innerW / 2 - 2 * scale,
  });
  doc.setTextColor(180, 55, 35);
  doc.text(expLabel, x + w - pad - 2 * scale, dateRowY + 3.6 * scale, {
    align: 'right',
    maxWidth: innerW / 2 - 2 * scale,
  });

  // Address footer height reservation
  const footerH = draft.showAddress ? 6.4 * scale : 0;
  const footerY = y + h - pad - footerH;

  // Code-128B Barcode Area
  const barcodeTopY = dateRowY + dateBoxH + 1.6 * scale;
  const barcodeTextH = 3.2 * scale;
  const barcodeBarsH = Math.max(4.5 * scale, footerY - barcodeTopY - barcodeTextH - 1.2 * scale);

  const encoded = encodeCode128B(draft.barcodeValue);
  const quietZoneModules = 8;
  const fullModules = encoded.totalModules + quietZoneModules * 2;
  const maxBarcodeW = innerW - 2 * scale;
  const moduleW = maxBarcodeW / fullModules;
  const barcodeStartX = x + pad + 1 * scale + quietZoneModules * moduleW;

  doc.setFillColor(15, 17, 20);
  for (const bar of encoded.bars) {
    doc.rect(
      barcodeStartX + bar.x * moduleW,
      barcodeTopY,
      bar.w * moduleW,
      barcodeBarsH,
      'F'
    );
  }

  doc.setFont('courier', 'bold');
  doc.setFontSize(6.5 * scale);
  doc.setTextColor(23, 25, 28);
  doc.text(encoded.encodedText, x + w / 2, barcodeTopY + barcodeBarsH + 2.7 * scale, {
    align: 'center',
    maxWidth: innerW,
  });

  // Footer: Address & Phone
  if (draft.showAddress) {
    doc.setDrawColor(232, 235, 240);
    doc.line(x + pad, footerY - 0.6 * scale, x + w - pad, footerY - 0.6 * scale);

    const addrParts = [draft.address.trim(), draft.phone.trim() ? `Ph: ${draft.phone.trim()}` : '']
      .filter(Boolean)
      .join('  |  ');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.4 * scale);
    doc.setTextColor(85, 91, 102);
    const addrLines = doc.splitTextToSize(addrParts, innerW) as string[];
    addrLines.slice(0, 2).forEach((line, idx) => {
      doc.text(line, x + w / 2, footerY + (2.3 + idx * 2.5) * scale, { align: 'center' });
    });
  }
}

export async function generateProductStickerPdf(
  draft: ProductStickerDraft,
  settings: SiteSettings,
  layoutConfig: StickerLayoutConfig
): Promise<void> {
  const computed = computeStickerSheetLayout(layoutConfig);
  const logoUrl = resolveBrandLogoUrl(settings.logoUrl);
  const loadedLogo = draft.showLogo ? await loadLogoPngForPdf(logoUrl) : null;

  const orientation =
    computed.paperWidthMm >= computed.paperHeightMm ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: [computed.paperWidthMm, computed.paperHeightMm],
  });

  let currentPage = 0;
  for (const placement of computed.placements) {
    while (currentPage < placement.pageIndex) {
      doc.addPage([computed.paperWidthMm, computed.paperHeightMm], orientation);
      currentPage += 1;
    }
    drawStickerAt(
      doc,
      placement.xMm,
      placement.yMm,
      placement.wMm,
      placement.hMm,
      draft,
      settings,
      loadedLogo,
      computed.cutGuide
    );
  }

  const labelTag = computed.isThermalSingle
    ? `Product-Sticker-${computed.copies}x`
    : `Sticker-Sheet-${computed.paperId.toUpperCase()}-${computed.copies}x`;

  doc.save(buildStatementFilename(labelTag, draft.productName || draft.barcodeValue));
}

function buildBarcodeSvgMarkup(value: string): string {
  const encoded = encodeCode128B(value);
  const qz = 6;
  const totalW = encoded.totalModules + qz * 2;
  const rects = encoded.bars
    .map((b) => `<rect x="${b.x + qz}" y="0" width="${b.w}" height="40" fill="#0F1114" />`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} 40" preserveAspectRatio="none" style="width:100%;height:100%;display:block;shape-rendering:crispEdges">${rects}</svg>`;
}

/**
 * Prints 1 or more stickers cleanly via `#app-print-sheet` + `window.print()`
 * (works on desktop, mobile, PWA, and iframe previews — never uses `window.open`
 * or destroys the print surface before the dialog closes), with automatic PDF
 * download fallback if printing is blocked.
 */
export async function printProductStickerSheet(
  draft: ProductStickerDraft,
  settings: SiteSettings,
  layoutConfig: StickerLayoutConfig
): Promise<boolean> {
  if (typeof document === 'undefined') return false;

  const computed = computeStickerSheetLayout(layoutConfig);
  const logoUrl = resolveBrandLogoUrl(settings.logoUrl);
  const priceDisplay = formatStickerPriceDisplay(
    draft.priceText,
    settings.currencySymbol || '₹',
    draft.unitLabel
  );
  const barcodeSvg = buildBarcodeSvgMarkup(draft.barcodeValue);
  const encodedText = encodeCode128B(draft.barcodeValue).encodedText;
  const addrParts = [
    draft.address.trim(),
    draft.phone.trim() ? `Ph: ${draft.phone.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const singleStickerInnerHtml = `
    <div class="aps-accent-bar"></div>
    <div class="aps-header">
      ${
        draft.showLogo
          ? `<img class="aps-logo" src="${escapePrintHtml(logoUrl)}" alt="${escapePrintHtml(settings.brandName || "Oman's")}" />`
          : `<span></span>`
      }
      <div class="aps-price">${escapePrintHtml(priceDisplay)}</div>
    </div>
    <div class="aps-name">${escapePrintHtml(draft.productName || "Oman's Product")}</div>
    <div class="aps-dates">
      <span class="aps-pkd">PKD: <strong>${escapePrintHtml(formatStickerDate(draft.packedDate))}</strong></span>
      <span class="aps-exp">EXP: <strong>${escapePrintHtml(formatStickerDate(draft.expiryDate))}</strong></span>
    </div>
    <div class="aps-barcode-wrap">
      <div class="aps-barcode-svg">${barcodeSvg}</div>
      <div class="aps-barcode-text">${escapePrintHtml(encodedText)}</div>
    </div>
    ${
      draft.showAddress && addrParts
        ? `<div class="aps-footer">${escapePrintHtml(addrParts)}</div>`
        : ''
    }
    ${
      computed.cutGuide === 'crop_marks'
        ? '<span class="aps-crop aps-tl"></span><span class="aps-crop aps-tr"></span><span class="aps-crop aps-bl"></span><span class="aps-crop aps-br"></span>'
        : ''
    }
  `;

  const pagesMap = new Map<number, typeof computed.placements>();
  for (const p of computed.placements) {
    const arr = pagesMap.get(p.pageIndex) || [];
    arr.push(p);
    pagesMap.set(p.pageIndex, arr);
  }

  const pagesHtml = Array.from(pagesMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, items]) => {
      const stickers = items
        .map(
          (item) =>
            `<div class="aps-card aps-guide-${computed.cutGuide}" style="left:${item.xMm}mm;top:${item.yMm}mm;width:${item.wMm}mm;height:${item.hMm}mm;">${singleStickerInnerHtml}</div>`
        )
        .join('');
      return `<div class="aps-page">${stickers}</div>`;
    })
    .join('');

  const scaleFactor = Math.min(computed.stickerWidthMm / 75, computed.stickerHeightMm / 50);

  const pageCss = `
    @page { size: ${computed.paperWidthMm}mm ${computed.paperHeightMm}mm; margin: 0; }
    .aps-root {
      background: #ffffff;
      color: #14161a;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .aps-root * { box-sizing: border-box; margin: 0; padding: 0; }
    .aps-root .aps-page {
      position: relative;
      width: ${computed.paperWidthMm}mm;
      height: ${computed.paperHeightMm}mm;
      overflow: hidden;
      background: #ffffff;
      page-break-after: always;
      break-after: page;
    }
    .aps-root .aps-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .aps-root .aps-card {
      position: absolute;
      padding: ${(2.4 * scaleFactor).toFixed(2)}mm ${(2.8 * scaleFactor).toFixed(2)}mm;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
    }
    .aps-root .aps-guide-border {
      border: 0.25mm solid #d2d6de;
      border-radius: ${(1.6 * scaleFactor).toFixed(2)}mm;
    }
    .aps-root .aps-guide-dashed {
      border: 0.22mm dashed #9ca3af;
    }
    .aps-root .aps-guide-none,
    .aps-root .aps-guide-crop_marks {
      border: none;
    }
    .aps-root .aps-crop {
      position: absolute;
      width: 2mm;
      height: 2mm;
      pointer-events: none;
    }
    .aps-root .aps-tl { top: 0; left: 0; border-top: 0.25mm solid #6b7280; border-left: 0.25mm solid #6b7280; }
    .aps-root .aps-tr { top: 0; right: 0; border-top: 0.25mm solid #6b7280; border-right: 0.25mm solid #6b7280; }
    .aps-root .aps-bl { bottom: 0; left: 0; border-bottom: 0.25mm solid #6b7280; border-left: 0.25mm solid #6b7280; }
    .aps-root .aps-br { bottom: 0; right: 0; border-bottom: 0.25mm solid #6b7280; border-right: 0.25mm solid #6b7280; }
    .aps-root .aps-accent-bar {
      position: absolute;
      top: 0;
      left: ${(1.5 * scaleFactor).toFixed(2)}mm;
      right: ${(1.5 * scaleFactor).toFixed(2)}mm;
      height: ${(0.65 * scaleFactor).toFixed(2)}mm;
      background: ${escapePrintHtml(settings.accentColor || '#2563EB')};
    }
    .aps-root .aps-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: ${(2 * scaleFactor).toFixed(2)}mm;
      padding-bottom: ${(1 * scaleFactor).toFixed(2)}mm;
      border-bottom: 0.2mm solid #e8ebf0;
    }
    .aps-root .aps-logo {
      max-height: ${(7.5 * scaleFactor).toFixed(2)}mm;
      max-width: ${(24 * scaleFactor).toFixed(2)}mm;
      object-fit: contain;
    }
    .aps-root .aps-price {
      background: #17191c;
      color: #ffffff;
      font-weight: 700;
      font-size: ${(8 * scaleFactor).toFixed(2)}pt;
      padding: ${(0.9 * scaleFactor).toFixed(2)}mm ${(2.2 * scaleFactor).toFixed(2)}mm;
      border-radius: ${(1.2 * scaleFactor).toFixed(2)}mm;
      white-space: nowrap;
    }
    .aps-root .aps-name {
      font-weight: 700;
      font-size: ${(8.8 * scaleFactor).toFixed(2)}pt;
      line-height: 1.15;
      color: #14161a;
      overflow: hidden;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
    .aps-root .aps-dates {
      display: flex;
      align-items: center;
      justify-content: space-between;
      background: #f6f8fa;
      border: 0.15mm solid #e4e8ee;
      border-radius: ${(1 * scaleFactor).toFixed(2)}mm;
      padding: ${(0.9 * scaleFactor).toFixed(2)}mm ${(1.8 * scaleFactor).toFixed(2)}mm;
      font-size: ${(6.2 * scaleFactor).toFixed(2)}pt;
    }
    .aps-root .aps-pkd { color: #282c34; }
    .aps-root .aps-exp { color: #b43723; }
    .aps-root .aps-barcode-wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: ${(0.6 * scaleFactor).toFixed(2)}mm;
      flex: 1;
      min-height: 0;
      justify-content: center;
    }
    .aps-root .aps-barcode-svg {
      width: 100%;
      height: ${(8.5 * scaleFactor).toFixed(2)}mm;
    }
    .aps-root .aps-barcode-text {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: ${(6.6 * scaleFactor).toFixed(2)}pt;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: #17191c;
    }
    .aps-root .aps-footer {
      border-top: 0.2mm solid #e8ebf0;
      padding-top: ${(0.8 * scaleFactor).toFixed(2)}mm;
      font-size: ${(5.4 * scaleFactor).toFixed(2)}pt;
      line-height: 1.2;
      color: #555b66;
      text-align: center;
    }
  `;

  return printHtmlSheet({
    html: `<div class="aps-root">${pagesHtml}</div>`,
    pageCss,
    title: `${draft.productName || 'Product'} - Sticker Layout`,
    fallbackDownload: () => {
      void generateProductStickerPdf(draft, settings, layoutConfig);
    },
  });
}
