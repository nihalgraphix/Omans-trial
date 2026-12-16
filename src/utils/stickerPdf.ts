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

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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
 * Prints 1 or more stickers cleanly via a hidden same-origin iframe (never uses window.open),
 * positioned strictly using the exact ComputedStickerSheetLayout geometry.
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
    <div class="accent-bar"></div>
    <div class="sticker-header">
      ${
        draft.showLogo
          ? `<img class="sticker-logo" src="${escapeHtml(logoUrl)}" alt="${escapeHtml(settings.brandName || "Oman's")}" />`
          : `<span></span>`
      }
      <div class="sticker-price">${escapeHtml(priceDisplay)}</div>
    </div>
    <div class="sticker-name">${escapeHtml(draft.productName || "Oman's Product")}</div>
    <div class="sticker-dates">
      <span class="pkd">PKD: <strong>${escapeHtml(formatStickerDate(draft.packedDate))}</strong></span>
      <span class="exp">EXP: <strong>${escapeHtml(formatStickerDate(draft.expiryDate))}</strong></span>
    </div>
    <div class="sticker-barcode-wrap">
      <div class="sticker-barcode-svg">${barcodeSvg}</div>
      <div class="sticker-barcode-text">${escapeHtml(encodedText)}</div>
    </div>
    ${
      draft.showAddress && addrParts
        ? `<div class="sticker-footer">${escapeHtml(addrParts)}</div>`
        : ''
    }
    ${
      computed.cutGuide === 'crop_marks'
        ? '<span class="crop tl"></span><span class="crop tr"></span><span class="crop bl"></span><span class="crop br"></span>'
        : ''
    }
  `;

  // Group placements page-by-page with exact absolute mm positioning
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
            `<div class="sticker-card guide-${computed.cutGuide}" style="left:${item.xMm}mm;top:${item.yMm}mm;width:${item.wMm}mm;height:${item.hMm}mm;">${singleStickerInnerHtml}</div>`
        )
        .join('');
      return `<div class="print-page">${stickers}</div>`;
    })
    .join('');

  const pageRule = `@page { size: ${computed.paperWidthMm}mm ${computed.paperHeightMm}mm; margin: 0; }`;
  const scaleFactor = Math.min(computed.stickerWidthMm / 75, computed.stickerHeightMm / 50);

  const htmlDoc = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(draft.productName)} - Sticker Layout</title>
<style>
  ${pageRule}
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    background: #ffffff;
    color: #14161a;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .print-page {
    position: relative;
    width: ${computed.paperWidthMm}mm;
    height: ${computed.paperHeightMm}mm;
    overflow: hidden;
    page-break-after: always;
    break-after: page;
  }
  .print-page:last-child {
    page-break-after: auto;
    break-after: auto;
  }
  .sticker-card {
    position: absolute;
    padding: ${(2.4 * scaleFactor).toFixed(2)}mm ${(2.8 * scaleFactor).toFixed(2)}mm;
    background: #ffffff;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
  }
  .sticker-card.guide-border {
    border: 0.25mm solid #d2d6de;
    border-radius: ${(1.6 * scaleFactor).toFixed(2)}mm;
  }
  .sticker-card.guide-dashed {
    border: 0.22mm dashed #9ca3af;
  }
  .sticker-card.guide-none,
  .sticker-card.guide-crop_marks {
    border: none;
  }
  .crop {
    position: absolute;
    width: 2mm;
    height: 2mm;
    pointer-events: none;
  }
  .crop.tl { top: 0; left: 0; border-top: 0.25mm solid #6b7280; border-left: 0.25mm solid #6b7280; }
  .crop.tr { top: 0; right: 0; border-top: 0.25mm solid #6b7280; border-right: 0.25mm solid #6b7280; }
  .crop.bl { bottom: 0; left: 0; border-bottom: 0.25mm solid #6b7280; border-left: 0.25mm solid #6b7280; }
  .crop.br { bottom: 0; right: 0; border-bottom: 0.25mm solid #6b7280; border-right: 0.25mm solid #6b7280; }
  .accent-bar {
    position: absolute;
    top: 0;
    left: ${(1.5 * scaleFactor).toFixed(2)}mm;
    right: ${(1.5 * scaleFactor).toFixed(2)}mm;
    height: ${(0.65 * scaleFactor).toFixed(2)}mm;
    background: ${escapeHtml(settings.accentColor || '#2563EB')};
  }
  .sticker-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: ${(2 * scaleFactor).toFixed(2)}mm;
    padding-bottom: ${(1 * scaleFactor).toFixed(2)}mm;
    border-bottom: 0.2mm solid #e8ebf0;
  }
  .sticker-logo {
    max-height: ${(7.5 * scaleFactor).toFixed(2)}mm;
    max-width: ${(24 * scaleFactor).toFixed(2)}mm;
    object-fit: contain;
  }
  .sticker-price {
    background: #17191c;
    color: #ffffff;
    font-weight: 700;
    font-size: ${(8 * scaleFactor).toFixed(2)}pt;
    padding: ${(0.9 * scaleFactor).toFixed(2)}mm ${(2.2 * scaleFactor).toFixed(2)}mm;
    border-radius: ${(1.2 * scaleFactor).toFixed(2)}mm;
    white-space: nowrap;
  }
  .sticker-name {
    font-weight: 700;
    font-size: ${(8.8 * scaleFactor).toFixed(2)}pt;
    line-height: 1.15;
    color: #14161a;
    overflow: hidden;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }
  .sticker-dates {
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: #f6f8fa;
    border: 0.15mm solid #e4e8ee;
    border-radius: ${(1 * scaleFactor).toFixed(2)}mm;
    padding: ${(0.9 * scaleFactor).toFixed(2)}mm ${(1.8 * scaleFactor).toFixed(2)}mm;
    font-size: ${(6.2 * scaleFactor).toFixed(2)}pt;
  }
  .sticker-dates .pkd { color: #282c34; }
  .sticker-dates .exp { color: #b43723; }
  .sticker-barcode-wrap {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: ${(0.6 * scaleFactor).toFixed(2)}mm;
    flex: 1;
    min-height: 0;
    justify-content: center;
  }
  .sticker-barcode-svg {
    width: 100%;
    height: ${(8.5 * scaleFactor).toFixed(2)}mm;
  }
  .sticker-barcode-text {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: ${(6.6 * scaleFactor).toFixed(2)}pt;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: #17191c;
  }
  .sticker-footer {
    border-top: 0.2mm solid #e8ebf0;
    padding-top: ${(0.8 * scaleFactor).toFixed(2)}mm;
    font-size: ${(5.4 * scaleFactor).toFixed(2)}pt;
    line-height: 1.2;
    color: #555b66;
    text-align: center;
  }
</style>
</head>
<body>
  ${pagesHtml}
</body>
</html>`;

  return new Promise((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const cleanup = () => {
      window.setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1000);
    };

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      cleanup();
      resolve(false);
      return;
    }

    doc.open();
    doc.write(htmlDoc);
    doc.close();

    const triggerPrint = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        cleanup();
        resolve(true);
      } catch {
        cleanup();
        resolve(false);
      }
    };

    // Wait briefly for brand logo image to decode inside the hidden print frame
    const imgs = Array.from(doc.images || []);
    if (imgs.length === 0) {
      window.setTimeout(triggerPrint, 80);
      return;
    }
    let settled = false;
    const finishOnce = () => {
      if (settled) return;
      settled = true;
      window.setTimeout(triggerPrint, 60);
    };
    window.setTimeout(finishOnce, 1200);
    Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((res) => {
            if (img.complete) {
              res();
              return;
            }
            img.onload = () => res();
            img.onerror = () => res();
          })
      )
    ).then(finishOnce);
  });
}
