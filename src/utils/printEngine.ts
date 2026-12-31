const PRINT_SHEET_ID = 'app-print-sheet';
const PRINT_PAGE_STYLE_ID = 'app-print-page-style';
const PRINTING_BODY_CLASS = 'app-printing-mode';

export interface PrintHtmlSheetOptions {
  /** Complete markup placed inside the dedicated print root `#app-print-sheet`. */
  html: string;
  /** Optional `@page` and scoped print CSS rules. */
  pageCss?: string;
  /** Temporary document title used by browser "Save as PDF". */
  title?: string;
  /** Optional fallback download triggered if `window.print()` throws or is blocked. */
  fallbackDownload?: () => void;
}

export function escapePrintHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function waitForImages(container: HTMLElement, timeoutMs = 1800): Promise<void> {
  const imgs = Array.from(container.querySelectorAll('img'));
  if (imgs.length === 0) return Promise.resolve();

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);

    Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((res) => {
            if (img.complete) {
              res();
              return;
            }
            img.addEventListener('load', () => res(), { once: true });
            img.addEventListener('error', () => res(), { once: true });
          })
      )
    ).then(() => {
      window.clearTimeout(timer);
      finish();
    });
  });
}

function waitTwoFrames(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window.requestAnimationFrame !== 'function') {
      window.setTimeout(resolve, 40);
      return;
    }
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => resolve());
    });
  });
}

/**
 * Mounts print-ready HTML directly inside a top-level `#app-print-sheet` container
 * and invokes `window.print()` so printing works reliably across desktop browsers,
 * iOS Safari, Android Chrome, installed PWAs, and iframe previews — without
 * relying on `window.open` or broken zero-sized PDF plugin iframes.
 */
export async function printHtmlSheet(options: PrintHtmlSheetOptions): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    options.fallbackDownload?.();
    return false;
  }

  // Clean up any leftover print artifacts from a prior run
  const prevSheet = document.getElementById(PRINT_SHEET_ID);
  if (prevSheet?.parentNode) prevSheet.parentNode.removeChild(prevSheet);
  const prevStyle = document.getElementById(PRINT_PAGE_STYLE_ID);
  if (prevStyle?.parentNode) prevStyle.parentNode.removeChild(prevStyle);

  const originalTitle = document.title;

  const sheet = document.createElement('div');
  sheet.id = PRINT_SHEET_ID;
  sheet.setAttribute('aria-hidden', 'true');
  sheet.innerHTML = options.html;

  const styleEl = document.createElement('style');
  styleEl.id = PRINT_PAGE_STYLE_ID;
  styleEl.textContent = options.pageCss || '@page { size: A4 portrait; margin: 10mm; }';

  document.head.appendChild(styleEl);
  document.body.appendChild(sheet);
  document.body.classList.add(PRINTING_BODY_CLASS);
  if (options.title) {
    document.title = options.title;
  }

  let cleaned = false;
  let fallbackTimer = 0;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    window.removeEventListener('afterprint', cleanup);
    if (fallbackTimer) window.clearTimeout(fallbackTimer);
    document.body.classList.remove(PRINTING_BODY_CLASS);
    if (options.title && document.title === options.title) {
      document.title = originalTitle;
    }
    if (sheet.parentNode) sheet.parentNode.removeChild(sheet);
    if (styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
  };

  window.addEventListener('afterprint', cleanup, { once: true });
  // Safety cleanup only if a browser never fires `afterprint` (long enough for users to preview)
  fallbackTimer = window.setTimeout(cleanup, 120000);

  try {
    await waitForImages(sheet);
    await waitTwoFrames();
    if (typeof window.print !== 'function') {
      cleanup();
      options.fallbackDownload?.();
      return false;
    }
    window.print();
    return true;
  } catch {
    cleanup();
    options.fallbackDownload?.();
    return false;
  }
}
