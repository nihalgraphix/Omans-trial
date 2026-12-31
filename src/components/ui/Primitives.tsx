import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { FolderKanban, Package, X } from 'lucide-react';
import type { DateRangePreset } from '../../types';
import {
  buildAvatarSrcCandidates,
  cacheRemoteAvatarDataUrl,
  getUserInitials,
  isGoogleHostedPhotoUrl,
} from '../../utils/profileUtils';
import { getBrandMonogram, resolveBrandLogoUrl } from '../../utils/brandLogo';
import { LIQUID_EASE, LIQUID_SPRING } from '../../utils/liquidMotion';
import { AnimatedNumber } from './AnimatedNumber';
import { handleLandscapeRailWheel } from '../../utils/scrollRail';

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-2xl',
  placement = 'default',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
  placement?: 'default' | 'top';
}) {
  const [viewportMetrics, setViewportMetrics] = useState<{
    height: number;
    offsetTop: number;
  } | null>(null);

  useEffect(() => {
    if (!open || placement !== 'top' || typeof window === 'undefined') {
      setViewportMetrics(null);
      return;
    }

    const updateMetrics = () => {
      const vv = window.visualViewport;
      if (vv) {
        setViewportMetrics({
          height: Math.round(vv.height),
          offsetTop: Math.max(0, Math.round(vv.offsetTop)),
        });
      } else {
        setViewportMetrics({
          height: window.innerHeight,
          offsetTop: 0,
        });
      }
    };

    updateMetrics();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateMetrics);
    vv?.addEventListener('scroll', updateMetrics);
    window.addEventListener('resize', updateMetrics);
    return () => {
      vv?.removeEventListener('resize', updateMetrics);
      vv?.removeEventListener('scroll', updateMetrics);
      window.removeEventListener('resize', updateMetrics);
    };
  }, [open, placement]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const isTop = placement === 'top';
  const topModalMaxHeight =
    isTop && viewportMetrics ? Math.max(220, viewportMetrics.height - 24) : undefined;

  const modalNode = (
    <AnimatePresence>
      {open && (
        <motion.div
          data-lenis-prevent
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: LIQUID_EASE }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          style={
            isTop && viewportMetrics
              ? {
                  top: `${viewportMetrics.offsetTop}px`,
                  height: `${viewportMetrics.height}px`,
                }
              : undefined
          }
          className={`fixed left-0 right-0 z-[60] flex justify-center bg-black/38 dark:bg-black/60 backdrop-blur-md ${
            isTop
              ? 'top-0 items-start pt-3 px-2.5 pb-3 sm:pt-12 sm:px-4'
              : 'inset-0 items-end sm:items-center p-2.5 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:pb-4'
          }`}
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: isTop ? -14 : 20, filter: 'blur(6px)' }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 0.96, y: isTop ? -10 : 14, filter: 'blur(4px)' }}
            transition={{ ...LIQUID_SPRING, filter: { duration: 0.22, ease: LIQUID_EASE } }}
            style={topModalMaxHeight ? { maxHeight: `${topModalMaxHeight}px` } : undefined}
            className={`w-full ${maxWidth} ${
              isTop ? 'max-h-[calc(100dvh-24px)]' : 'max-h-[92dvh]'
            } flex flex-col liquid-glass-panel rounded-[28px] overflow-hidden`}
          >
            <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 sm:py-5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold tracking-tight text-[#0B0B0D] dark:text-white truncate">{title}</h2>
                {subtitle && (
                  <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">{subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="w-9 h-9 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full bg-[#F4F5F6] dark:bg-[#232730] text-[#525866] dark:text-[#9CA3AF] hover:bg-[#EAECEF] dark:hover:bg-[#2C303A] hover:text-[#0B0B0D] dark:hover:text-white transition-colors shrink-0 active:scale-95"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              data-lenis-prevent
              className={`p-3.5 sm:p-6 pb-[max(1rem,env(safe-area-inset-bottom,0px))] sm:pb-6 ${
                isTop ? 'flex flex-col flex-1 min-h-0 overflow-hidden' : 'overflow-y-auto'
              }`}
            >
              {children}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
}

export function StatCard({
  label,
  value,
  subtext,
  tone = 'neutral',
  icon,
  tag,
  tagTone,
}: {
  label: string;
  value: string;
  subtext?: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'danger' | 'accent';
  icon?: React.ReactNode;
  tag?: string;
  tagTone?: 'neutral' | 'positive' | 'warning' | 'danger' | 'accent';
}) {
  const toneClass = {
    neutral: 'text-[#0B0B0D] dark:text-[#F5F5F5]',
    positive: 'text-[#0B0B0D] dark:text-[#F5F5F5]',
    warning: 'text-[#0B0B0D] dark:text-[#F5F5F5]',
    danger: 'text-red-600 dark:text-red-400',
    accent: 'text-[#0B0B0D] dark:text-[#F5F5F5]',
  }[tone];

  const resolvedTag = tag ?? (tone === 'positive' ? 'OK' : tone === 'danger' ? 'Alert' : undefined);
  const resolvedTagTone = tagTone ?? tone;
  const tagClass = {
    neutral: 'bg-[#E8EAEE] dark:bg-white/10 text-[#4B5563] dark:text-[#D1D5DB]',
    positive: 'bg-[#DCFCE7] dark:bg-emerald-500/15 text-[#15803D] dark:text-emerald-300',
    warning: 'bg-[#FEF3D1] dark:bg-amber-500/15 text-[#92400E] dark:text-amber-300',
    danger: 'bg-[#FEE2E2] dark:bg-red-500/15 text-[#B91C1C] dark:text-red-300',
    accent: 'bg-[var(--accent-soft)] text-[var(--accent)]',
  }[resolvedTagTone];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.985, filter: 'blur(3px)' }}
      animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
      whileTap={{ scale: 0.985 }}
      transition={{ ...LIQUID_SPRING, filter: { duration: 0.22, ease: LIQUID_EASE } }}
      className="group rounded-[22px] bg-[#EAECEF] dark:bg-[#1C1F26] border border-[#DFE3E8] dark:border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] liquid-card-hover p-4 sm:p-5 flex flex-col justify-between gap-3.5 min-w-0 hover:bg-[#E2E5EA] dark:hover:bg-[#22262E]"
    >
      <div className="flex items-center justify-between gap-2 w-full">
        <div
          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-transform duration-200 ${
            tone === 'warning'
              ? 'bg-white dark:bg-[#232730] text-[#B45309] dark:text-amber-300 shadow-[0_2px_6px_rgba(15,23,42,0.06)] dark:shadow-none'
              : tone === 'danger'
              ? 'bg-white dark:bg-[#232730] text-[#DC2626] dark:text-red-300 shadow-[0_2px_6px_rgba(15,23,42,0.06)] dark:shadow-none'
              : tone === 'accent'
              ? 'bg-white dark:bg-[#232730] text-[var(--accent)] shadow-[0_2px_6px_rgba(15,23,42,0.06)] dark:shadow-none'
              : tone === 'positive'
              ? 'bg-white dark:bg-[#232730] text-[#15803D] dark:text-emerald-300 shadow-[0_2px_6px_rgba(15,23,42,0.06)] dark:shadow-none'
              : 'bg-white dark:bg-[#232730] text-[#0B0B0D] dark:text-white shadow-[0_2px_6px_rgba(15,23,42,0.06)] dark:shadow-none'
          }`}
        >
          {icon || <Package className="w-4 h-4" />}
        </div>
        {resolvedTag && (
          <span
            className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold whitespace-nowrap shrink-0 ${tagClass}`}
          >
            {resolvedTag}
          </span>
        )}
      </div>
      <div className="space-y-0.5 min-w-0">
        <p className="text-[12.5px] font-medium text-[#525866] dark:text-[#9CA3AF] truncate">
          {label}
        </p>
        <div className={`text-[19px] sm:text-[22px] font-bold tracking-[-0.02em] font-mono-num truncate ${toneClass}`}>
          <AnimatedNumber value={value} />
        </div>
        {subtext && (
          <p className="text-[11px] sm:text-[11.5px] text-[#7A818D] dark:text-[#8E96A4] truncate">{subtext}</p>
        )}
      </div>
    </motion.div>
  );
}

export function SectionHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10, filter: 'blur(3px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      transition={{ duration: 0.28, ease: LIQUID_EASE }}
      className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 mb-4 sm:mb-6"
    >
      <div className="min-w-0">
        <h1 className="text-[22px] sm:text-2xl font-bold tracking-[-0.025em] text-[#0B0B0D] dark:text-[#F5F5F5]">
          {title}
        </h1>
        {description && (
          <p className="text-[12.5px] sm:text-sm text-[#6B7280] dark:text-[#9CA3AF] mt-1">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </motion.div>
  );
}

const DATE_PRESETS: { key: DateRangePreset; label: string }[] = [
  { key: 'all', label: 'All Time' },
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'last7', label: 'Last 7 Days' },
  { key: 'thisMonth', label: 'This Month' },
  { key: 'prevMonth', label: 'Prev Month' },
  { key: 'thisYear', label: 'This Year' },
  { key: 'custom', label: 'Custom' },
];

export function DateFilterBar({
  preset,
  onPresetChange,
  customStart,
  customEnd,
  onCustomStartChange,
  onCustomEndChange,
}: {
  preset: DateRangePreset;
  onPresetChange: (p: DateRangePreset) => void;
  customStart: string;
  customEnd: string;
  onCustomStartChange: (v: string) => void;
  onCustomEndChange: (v: string) => void;
}) {
  const layoutGroupId = useId();
  return (
    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 max-w-full">
      <div
        data-lenis-prevent
        onWheel={handleLandscapeRailWheel}
        className="landscape-scroll-rail max-w-full min-w-0 overflow-x-auto pb-0.5 sm:pb-0 -mx-1 px-1"
      >
        <div className="inline-flex flex-nowrap items-center gap-1 p-1 rounded-full bg-[#E8EAEE]/85 dark:bg-[#1B1E25]/85 backdrop-blur-md border border-black/[0.04] dark:border-white/[0.06] shadow-[inset_0_1px_2px_rgba(15,23,42,0.06)] w-max">
          {DATE_PRESETS.map((item) => {
            const active = preset === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onPresetChange(item.key)}
                className={`relative snap-start px-3.5 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-[var(--accent-foreground)]'
                    : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#0B0B0D] dark:hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={`date-preset-pill-${layoutGroupId}`}
                    transition={LIQUID_SPRING}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-full bg-[var(--accent)] shadow-xs"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
      <AnimatePresence>
        {preset === 'custom' && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.2, ease: LIQUID_EASE }}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="date"
              aria-label="Start date"
              value={customStart}
              onChange={(e) => onCustomStartChange(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
            />
            <span className="text-xs text-[#858B95]">to</span>
            <input
              type="date"
              aria-label="End date"
              value={customEnd}
              onChange={(e) => onCustomEndChange(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function StatusText({ status }: { status: string }) {
  const s = status.toLowerCase();
  let color = 'text-[#858B95] dark:text-[#A1A5AE]';
  if (['completed', 'delivered', 'paid', 'active', 'available', 'received'].includes(s)) {
    color = 'text-emerald-600 dark:text-emerald-400';
  } else if (['pending', 'pending payment', 'partial', 'amendment requested', 'planned', 'on_route', 'ordered'].includes(s)) {
    color = 'text-amber-600 dark:text-amber-400';
  } else if (['approved', 'in_progress'].includes(s)) {
    color = 'text-[var(--accent)]';
  } else if (['not completed', 'rejected', 'cancelled', 'delivery failed', 'returned', 'suspended', 'deactivated', 'unpaid', 'maintenance'].includes(s)) {
    color = 'text-red-600 dark:text-red-400';
  }
  const formatted = status
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  return <span className={`text-xs font-semibold whitespace-nowrap ${color}`}>{formatted}</span>;
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.985, filter: 'blur(4px)' }}
      animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
      transition={{ duration: 0.3, ease: LIQUID_EASE }}
      className="rounded-[26px] bg-[#EAECEF] dark:bg-[#1C1F26] border border-[#DFE3E8] dark:border-white/[0.08] shadow-[0_8px_28px_-16px_rgba(15,23,42,0.1),inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[0_14px_32px_-16px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.06)] p-8 sm:p-12 text-center flex flex-col items-center justify-center gap-3"
    >
      <div className="empty-icon-float w-12 h-12 rounded-full bg-white dark:bg-[#232730] border border-black/[0.04] dark:border-white/[0.08] shadow-[0_6px_18px_-4px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.95)] dark:shadow-[0_6px_18px_-4px_rgba(0,0,0,0.4)] text-[#0B0B0D] dark:text-white flex items-center justify-center">
        <Package className="w-5 h-5" />
      </div>
      <h3 className="text-[16px] sm:text-[17px] font-bold tracking-tight text-[#0B0B0D] dark:text-white">{title}</h3>
      <p className="text-[12.5px] sm:text-sm text-[#6B7280] dark:text-[#9CA3AF] max-w-md leading-relaxed">{description}</p>
      {action && <div className="mt-2">{action}</div>}
    </motion.div>
  );
}

export function ProductImage({
  src,
  alt,
  className = 'w-full h-44',
  compact = false,
}: {
  src?: string;
  alt: string;
  className?: string;
  compact?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setFailed(false);
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src]);

  const cleanSrc = (src || '').trim();
  const radiusClass = compact ? 'rounded-xl' : 'rounded-2xl';

  if (!cleanSrc || failed) {
    return (
      <div
        className={`${className} ${compact ? 'rounded-xl p-1.5' : 'rounded-2xl p-3 gap-1.5'} bg-gradient-to-br from-[#F1F3F7] to-[#E5E8EF] dark:from-[#22252B] dark:to-[#191B20] flex flex-col items-center justify-center text-[#858B95] text-center overflow-hidden`}
      >
        <Package className={compact ? 'w-4 h-4 opacity-65' : 'w-6 h-6 opacity-60'} />
        {!compact && <span className="text-[11px] font-medium line-clamp-2 max-w-[140px]">{alt}</span>}
      </div>
    );
  }

  return (
    <div
      className={`${className} ${radiusClass} relative overflow-hidden bg-[#E5E8EE] dark:bg-[#22252B] ${
        !loaded ? 'liquid-shimmer' : ''
      }`}
    >
      <img
        ref={imgRef}
        src={cleanSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover transition-[opacity,transform,filter] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          loaded
            ? 'opacity-100 scale-100 blur-0'
            : 'opacity-0 scale-[1.03] blur-[6px]'
        }`}
      />
    </div>
  );
}

export function UserAvatar({
  src,
  fallbackSrc,
  name,
  fallbackName,
  size = 'sm',
  shape = 'circle',
  tone = 'neutral',
  className = '',
}: {
  src?: string;
  fallbackSrc?: string;
  name?: string;
  fallbackName?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'hero';
  shape?: 'circle' | 'squircle';
  tone?: 'neutral' | 'accent' | 'dark';
  className?: string;
}) {
  const candidates = useMemo(
    () => buildAvatarSrcCandidates(src, fallbackSrc),
    [src, fallbackSrc]
  );
  const candidateKey = candidates.join('|');
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    setCandidateIdx(0);
    setRetryCount(0);
  }, [candidateKey]);

  const allExhausted = candidates.length > 0 && candidateIdx >= candidates.length;

  useEffect(() => {
    if (!allExhausted || typeof window === 'undefined') return;
    const handleOnline = () => setCandidateIdx(0);
    window.addEventListener('online', handleOnline);
    let timerId: number | undefined;
    if (retryCount < 2 && (typeof navigator === 'undefined' || navigator.onLine)) {
      timerId = window.setTimeout(() => {
        setRetryCount((c) => c + 1);
        setCandidateIdx(0);
      }, 6000);
    }
    return () => {
      window.removeEventListener('online', handleOnline);
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [allExhausted, retryCount]);

  const sizeClass = {
    xs: 'w-6 h-6 text-[10px]',
    sm: 'w-8 h-8 text-[11px]',
    md: 'w-10 h-10 text-xs',
    lg: 'w-12 h-12 text-sm',
    xl: 'w-20 h-20 text-xl font-display font-bold',
    hero: 'w-full h-full text-2xl sm:text-4xl font-display font-bold',
  }[size];

  const radiusClass =
    shape === 'squircle' ? (size === 'xl' || size === 'hero' ? 'rounded-2xl' : 'rounded-xl') : 'rounded-full';

  const toneClass = {
    neutral:
      'bg-[#F1F3F7] text-[#17191C] dark:bg-[#262A32] dark:text-[#F5F5F5] border-[#E9EBEF] dark:border-[#343841]',
    accent:
      'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]/25',
    dark:
      'bg-[#17191C] text-white dark:bg-[#F5F5F5] dark:text-[#101114] border-[#17191C]/15 dark:border-white/20',
  }[tone];

  const activeSrc = !allExhausted ? candidates[candidateIdx] : '';
  const initials = getUserInitials(name, fallbackName);

  if (activeSrc) {
    return (
      <img
        src={activeSrc}
        alt={name || fallbackName || 'Profile picture'}
        referrerPolicy="no-referrer"
        onLoad={() => {
          if (isGoogleHostedPhotoUrl(activeSrc)) {
            void cacheRemoteAvatarDataUrl(activeSrc);
          }
        }}
        onError={() => setCandidateIdx((idx) => idx + 1)}
        className={`${sizeClass} ${radiusClass} object-cover shrink-0 border border-[#E9EBEF] dark:border-[#343841] bg-[#F7F8FA] dark:bg-[#22252B] ${className}`}
      />
    );
  }

  return (
    <span
      aria-label={name || fallbackName || 'User avatar'}
      className={`${sizeClass} ${radiusClass} ${toneClass} border font-semibold inline-flex items-center justify-center shrink-0 select-none ${className}`}
    >
      {initials}
    </span>
  );
}

export function CategoryIcon({
  src,
  name,
  size = 'md',
  className = '',
}: {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const cleanSrc = (src || '').trim();

  const sizeMap = {
    xs: { box: 'w-4 h-4 rounded-md', icon: 'w-3 h-3' },
    sm: { box: 'w-8 h-8 rounded-xl', icon: 'w-4 h-4' },
    md: { box: 'w-11 h-11 rounded-2xl', icon: 'w-5 h-5' },
    lg: { box: 'w-14 h-14 rounded-2xl', icon: 'w-6 h-6' },
  }[size];

  if (cleanSrc && !failed) {
    return (
      <img
        src={cleanSrc}
        alt={`${name} icon`}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeMap.box} object-cover shrink-0 border border-[#E9EBEF] dark:border-[#343841] bg-[#F7F8FA] dark:bg-[#22252B] ${className}`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${sizeMap.box} bg-[var(--accent-soft)] text-[var(--accent)] inline-flex items-center justify-center shrink-0 ${className}`}
    >
      <FolderKanban className={sizeMap.icon} />
    </span>
  );
}

export function BrandLogo({
  src,
  brandName,
  size = 'md',
  className = '',
}: {
  src?: string;
  brandName?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const cleanSrc = resolveBrandLogoUrl(src);
  const monogram = getBrandMonogram(brandName);

  const imageSizeClass = {
    sm: 'h-9 max-w-[116px]',
    md: 'h-12 max-w-[144px]',
    lg: 'h-14 max-w-[180px]',
    xl: 'h-20 max-w-[240px]',
  }[size];

  const fallbackSizeClass = {
    sm: 'w-9 h-9 rounded-lg text-xs',
    md: 'w-11 h-11 rounded-xl text-sm',
    lg: 'w-14 h-14 rounded-2xl text-base',
    xl: 'w-20 h-20 rounded-2xl text-lg',
  }[size];

  if (cleanSrc && !failed) {
    return (
      <img
        src={cleanSrc}
        alt={`${brandName || 'Brand'} logo`}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${imageSizeClass} w-auto object-contain shrink-0 select-none ${className}`}
      />
    );
  }

  return (
    <span
      aria-label={`${brandName || 'Brand'} logo`}
      className={`${fallbackSizeClass} bg-[var(--accent)] text-[var(--accent-foreground)] inline-flex items-center justify-center font-bold shrink-0 select-none ${className}`}
    >
      {monogram}
    </span>
  );
}
