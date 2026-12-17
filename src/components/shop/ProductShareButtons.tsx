import React, { useEffect, useRef, useState } from 'react';
import { Check, Link2, Share2 } from 'lucide-react';
import type { Product } from '../../types';
import { useApp } from '../../contexts/AppContext';
import {
  buildProductSharePayload,
  buildProductShareUrl,
  copyTextToClipboard,
  shareProductLink,
} from '../../utils/productShare';

interface ProductShareButtonsProps {
  product: Pick<Product, 'id' | 'name' | 'sku' | 'unitType' | 'wholesalePrice'>;
  unitPrice?: number;
  variant?: 'pill' | 'compact' | 'inline';
  className?: string;
}

export function ProductShareButtons({
  product,
  unitPrice,
  variant = 'pill',
  className = '',
}: ProductShareButtonsProps) {
  const { settings, notifyToast } = useApp();
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setCopied(false);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [product.id]);

  const markCopiedTemporarily = () => {
    setCopied(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, 1800);
  };

  const handleCopyLink = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const url = buildProductShareUrl(product.id);
    const ok = await copyTextToClipboard(url);
    if (ok) {
      markCopiedTemporarily();
      notifyToast('success', `Link copied for ${product.name}.`);
    } else {
      notifyToast('error', 'Could not copy product link on this browser.');
    }
  };

  const handleShare = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (sharing) return;
    setSharing(true);
    try {
      const payload = buildProductSharePayload(product, {
        brandName: settings.brandName,
        currencySymbol: settings.currencySymbol,
        unitPrice,
      });
      const outcome = await shareProductLink(payload);
      if (outcome === 'shared') {
        notifyToast('success', `Shared ${product.name}.`);
      } else if (outcome === 'copied') {
        markCopiedTemporarily();
        notifyToast('success', `Share link copied for ${product.name}.`);
      } else if (outcome === 'failed') {
        notifyToast('error', 'Unable to share or copy this product link.');
      }
    } finally {
      setSharing(false);
    }
  };

  if (variant === 'compact') {
    return (
      <div className={`inline-flex items-center gap-1 ${className}`}>
        <button
          type="button"
          onClick={handleShare}
          disabled={sharing}
          aria-label={`Share ${product.name}`}
          title={`Share ${product.name}`}
          className="w-7 h-7 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-full border border-[#E9EBEF] dark:border-[#30333A] bg-white/95 dark:bg-[#191B20]/95 text-[#5A6170] dark:text-[#C4C8D0] hover:text-[var(--accent)] hover:border-[var(--accent)] transition-colors shadow-xs disabled:opacity-60"
        >
          <Share2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleCopyLink}
          aria-label={`Copy link for ${product.name}`}
          title={copied ? 'Link copied' : `Copy link for ${product.name}`}
          className={`w-7 h-7 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-full border transition-colors shadow-xs ${
            copied
              ? 'border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
              : 'border-[#E9EBEF] dark:border-[#30333A] bg-white/95 dark:bg-[#191B20]/95 text-[#5A6170] dark:text-[#C4C8D0] hover:text-[var(--accent)] hover:border-[var(--accent)]'
          }`}
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
        </button>
      </div>
    );
  }

  if (variant === 'inline') {
    return (
      <div className={`inline-flex items-center gap-1.5 ${className}`}>
        <button
          type="button"
          onClick={handleShare}
          disabled={sharing}
          aria-label={`Share ${product.name}`}
          title={`Share ${product.name}`}
          className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] text-[#5A6170] dark:text-[#C4C8D0] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors disabled:opacity-60"
        >
          <Share2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleCopyLink}
          aria-label={`Copy link for ${product.name}`}
          title={copied ? 'Link copied' : `Copy link for ${product.name}`}
          className={`p-1.5 rounded-lg border transition-colors ${
            copied
              ? 'border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
              : 'border-[#E9EBEF] dark:border-[#30333A] text-[#5A6170] dark:text-[#C4C8D0] hover:border-[var(--accent)] hover:text-[var(--accent)]'
          }`}
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
        </button>
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center gap-2 ${className}`}>
      <button
        type="button"
        onClick={handleShare}
        disabled={sharing}
        aria-label={`Share ${product.name}`}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-xs font-medium text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
      >
        <Share2 className="w-3.5 h-3.5" />
        <span>Share</span>
      </button>
      <button
        type="button"
        onClick={handleCopyLink}
        aria-label={`Copy link for ${product.name}`}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
          copied
            ? 'border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
            : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)] hover:text-[var(--accent)]'
        }`}
      >
        {copied ? (
          <>
            <Check className="w-3.5 h-3.5" />
            <span>Copied!</span>
          </>
        ) : (
          <>
            <Link2 className="w-3.5 h-3.5" />
            <span>Copy Link</span>
          </>
        )}
      </button>
    </div>
  );
}
