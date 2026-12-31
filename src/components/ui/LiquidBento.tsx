import React, { useId, useState } from 'react';
import { motion } from 'motion/react';
import { ChevronRight, Eye, EyeOff } from 'lucide-react';
import {
  LIQUID_EASE,
  LIQUID_GLASS_SPRING,
  LIQUID_THUMB_SPRING,
} from '../../utils/liquidMotion';
import { AnimatedNumber } from './AnimatedNumber';
import { useSpotlightSurface } from '../../hooks/useSpotlightSurface';
import { handleLandscapeRailWheel } from '../../utils/scrollRail';

function splitFormattedCurrency(amount: number, currencySymbol: string): {
  whole: string;
  fraction: string;
} {
  const safe = Number.isFinite(amount) ? Math.abs(amount) : 0;
  const formatted = safe.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const [wholePart = '0', fracPart = '00'] = formatted.split('.');
  const sign = amount < 0 ? '-' : '';
  return {
    whole: `${sign}${currencySymbol}${wholePart}`,
    fraction: `.${fracPart}`,
  };
}

export function SplitAmount({
  amount,
  currencySymbol,
  hidden = false,
  size = 'lg',
  className = '',
}: {
  amount: number;
  currencySymbol: string;
  hidden?: boolean;
  size?: 'xl' | 'lg' | 'md' | 'sm';
  className?: string;
}) {
  if (hidden) {
    return (
      <span className={`font-mono-num tracking-widest select-none ${className}`}>
        {currencySymbol}••••
      </span>
    );
  }
  const { whole, fraction } = splitFormattedCurrency(amount, currencySymbol);
  const wholeClass = {
    xl: 'text-[34px] sm:text-[38px] font-bold tracking-[-0.03em] leading-none',
    lg: 'text-[28px] sm:text-[32px] font-bold tracking-[-0.025em] leading-none',
    md: 'text-[20px] font-bold tracking-[-0.02em] leading-tight',
    sm: 'text-[15px] font-bold tracking-[-0.015em] leading-tight',
  }[size];
  const fracClass = {
    xl: 'text-[20px] font-semibold opacity-65',
    lg: 'text-[17px] font-semibold opacity-65',
    md: 'text-[13px] font-semibold opacity-60',
    sm: 'text-[11px] font-semibold opacity-60',
  }[size];

  return (
    <span className={`font-mono-num inline-flex items-baseline ${wholeClass} ${className}`}>
      <AnimatedNumber value={whole} />
      <span className={fracClass}>{fraction}</span>
    </span>
  );
}

export function LiquidReveal({
  children,
  delay = 0,
  className = '',
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14, scale: 0.985, filter: 'blur(4px)' }}
      animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
      transition={{ ...LIQUID_GLASS_SPRING, delay, filter: { duration: 0.28, ease: LIQUID_EASE, delay } }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function BentoHeroCard({
  eyebrow,
  amount,
  currencySymbol,
  metaText,
  hideable = false,
  primaryAction,
  secondaryAction,
  className = '',
}: {
  eyebrow: string;
  amount: number;
  currencySymbol: string;
  metaText?: string;
  hideable?: boolean;
  primaryAction?: { label: string; icon?: React.ReactNode; onClick: () => void };
  secondaryAction?: { label: string; icon?: React.ReactNode; onClick: () => void };
  className?: string;
}) {
  const [hidden, setHidden] = useState(false);
  const spotlight = useSpotlightSurface<HTMLElement>();

  return (
    <motion.section
      initial={{ opacity: 0, y: 14, scale: 0.975, filter: 'blur(6px)' }}
      animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
      transition={{ ...LIQUID_GLASS_SPRING, filter: { duration: 0.28, ease: LIQUID_EASE } }}
      onPointerMove={spotlight.onPointerMove}
      onPointerLeave={spotlight.onPointerLeave}
      className={`spotlight-surface relative overflow-hidden rounded-[26px] bg-[#0B0B0D] dark:bg-[#161920] text-white p-5 sm:p-6 border border-white/[0.1] shadow-[0_22px_48px_-18px_rgba(10,10,12,0.52),inset_0_1px_0_rgba(255,255,255,0.18)] liquid-card-hover space-y-4 ${className}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 -right-16 w-56 h-56 rounded-full opacity-35 blur-3xl"
        style={{ background: 'radial-gradient(circle, var(--accent) 0%, transparent 70%)' }}
      />
      <div className="relative z-10 flex items-start justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <p className="text-[12px] font-medium text-white/65 tracking-wide">{eyebrow}</p>
          <SplitAmount amount={amount} currencySymbol={currencySymbol} hidden={hidden} size="xl" />
          {metaText && (
            <p className="text-[11.5px] text-white/55 pt-0.5 truncate">{metaText}</p>
          )}
        </div>
        {hideable && (
          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            onClick={() => setHidden((prev) => !prev)}
            aria-label={hidden ? 'Show amount' : 'Hide amount'}
            className="w-9 h-9 rounded-full bg-white/12 hover:bg-white/20 text-white/85 flex items-center justify-center shrink-0 transition-colors"
          >
            {hidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </motion.button>
        )}
      </div>

      {(secondaryAction || primaryAction) && (
        <div className="relative z-10 grid grid-cols-2 gap-2.5 pt-1">
          {secondaryAction && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={secondaryAction.onClick}
              className="h-[46px] px-3 rounded-full border border-white/25 bg-white/[0.04] hover:bg-white/[0.1] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            >
              {secondaryAction.icon}
              <span className="truncate">{secondaryAction.label}</span>
            </motion.button>
          )}
          {primaryAction && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={primaryAction.onClick}
              className={`h-[46px] px-3 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-90 text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-opacity ${
                secondaryAction ? '' : 'col-span-2'
              }`}
            >
              {primaryAction.icon}
              <span className="truncate">{primaryAction.label}</span>
            </motion.button>
          )}
        </div>
      )}
    </motion.section>
  );
}

export function LiquidSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  variant = 'accent',
  size = 'md',
  className = '',
  ariaLabel,
  fullWidth = false,
}: {
  options: ReadonlyArray<{
    id: T;
    label: string;
    icon?: React.ReactNode;
    badge?: React.ReactNode;
    ariaLabel?: string;
  }>;
  value: T;
  onChange: (next: T) => void;
  variant?: 'light' | 'accent' | 'dark-thumb';
  size?: 'sm' | 'md';
  className?: string;
  ariaLabel?: string;
  fullWidth?: boolean;
}) {
  const groupId = useId();
  const useAccent = variant === 'accent' || variant === 'dark-thumb';
  const sizeClass =
    size === 'sm'
      ? 'px-3 py-1.5 text-[11.5px] gap-1.5'
      : 'px-3.5 py-1.5 text-xs gap-1.5';

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      data-lenis-prevent={!fullWidth || undefined}
      onWheel={!fullWidth ? handleLandscapeRailWheel : undefined}
      className={`${
        fullWidth
          ? 'grid'
          : 'landscape-scroll-rail inline-flex flex-nowrap overflow-x-auto max-w-full min-w-0'
      } items-center p-1 rounded-full bg-[#E8EAEE]/85 dark:bg-[#1B1E25]/85 backdrop-blur-md border border-black/[0.04] dark:border-white/[0.06] shadow-[inset_0_1px_2px_rgba(15,23,42,0.06)] gap-0.5 ${className}`}
      style={fullWidth ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` } : undefined}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={opt.ariaLabel}
            onClick={() => onChange(opt.id)}
            className={`relative ${sizeClass} ${
              fullWidth ? '' : 'snap-start shrink-0'
            } inline-flex items-center justify-center font-semibold rounded-full whitespace-nowrap transition-colors duration-200 ${
              active
                ? useAccent
                  ? 'text-[var(--accent-foreground)]'
                  : 'text-[#0B0B0D] dark:text-white'
                : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#17191C] dark:hover:text-white'
            }`}
          >
            {active && (
              <motion.span
                layoutId={`liquid-seg-${groupId}`}
                transition={LIQUID_THUMB_SPRING}
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 rounded-full ${
                  useAccent
                    ? 'bg-[var(--accent)] shadow-xs'
                    : 'bg-white dark:bg-[#2C303A] shadow-[0_2px_8px_rgba(15,23,42,0.1)]'
                }`}
              />
            )}
            <span className="relative z-10 inline-flex items-center justify-center gap-1.5">
              {opt.icon}
              {opt.label && <span>{opt.label}</span>}
              {opt.badge}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function SemiCircleGauge({
  primaryValue,
  secondaryValue,
  totalValue,
  currencySymbol,
  subtitle,
}: {
  primaryValue: number;
  secondaryValue?: number;
  totalValue: number;
  currencySymbol: string;
  subtitle: string;
}) {
  const safeTotal = Math.max(0, totalValue);
  const safePrimary = Math.max(0, Math.min(safeTotal || primaryValue, primaryValue));
  const safeSecondary = Math.max(0, Math.min(Math.max(0, safeTotal - safePrimary), secondaryValue ?? 0));

  const radius = 84;
  const strokeWidth = 14;
  const circumference = Math.PI * radius;

  const primaryRatio = safeTotal > 0 ? Math.min(1, safePrimary / safeTotal) : 0;
  const secondaryRatio = safeTotal > 0 ? Math.min(1 - primaryRatio, safeSecondary / safeTotal) : 0;

  const primaryLen = primaryRatio * circumference;
  const secondaryLen = secondaryRatio * circumference;

  return (
    <div className="relative w-full max-w-[260px] mx-auto pt-2 pb-1 flex flex-col items-center">
      <svg
        viewBox="0 0 210 118"
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label={`${subtitle}`}
      >
        {/* Background track */}
        <path
          d="M 21 104 A 84 84 0 0 1 189 104"
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="butt"
          className="text-[#E3E5EA] dark:text-[#2A2E37]"
        />
        {/* Mid-gray secondary arc (pending / in progress) */}
        {secondaryLen > 0.5 && (
          <motion.path
            d="M 21 104 A 84 84 0 0 1 189 104"
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            strokeLinecap="butt"
            strokeDasharray={`${secondaryLen} ${circumference}`}
            initial={{ strokeDashoffset: secondaryLen }}
            animate={{ strokeDashoffset: -primaryLen }}
            transition={{ duration: 0.9, ease: LIQUID_EASE, delay: 0.12 }}
            className="text-[#8E939D] dark:text-[#6B7280]"
          />
        )}
        {/* Primary accent arc (collected / completed) */}
        {primaryLen > 0.5 && (
          <motion.path
            d="M 21 104 A 84 84 0 0 1 189 104"
            fill="none"
            stroke="var(--accent)"
            strokeWidth={strokeWidth}
            strokeLinecap="butt"
            strokeDasharray={`${primaryLen} ${circumference}`}
            initial={{ strokeDashoffset: primaryLen }}
            animate={{ strokeDashoffset: 0 }}
            transition={{ duration: 0.85, ease: LIQUID_EASE }}
          />
        )}
      </svg>
      <div className="absolute bottom-2 inset-x-0 flex flex-col items-center text-center pointer-events-none">
        <SplitAmount
          amount={primaryValue}
          currencySymbol={currencySymbol}
          size="md"
          className="text-[#0B0B0D] dark:text-white"
        />
        <span className="text-[11px] font-medium text-[#7A818D] dark:text-[#9CA3AF] mt-0.5">
          {subtitle}
        </span>
      </div>
    </div>
  );
}

export function BentoTile({
  icon,
  title,
  value,
  subtext,
  tag,
  tagTone = 'neutral',
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  value: string | React.ReactNode;
  subtext?: string;
  tag?: string;
  tagTone?: 'neutral' | 'warning' | 'positive' | 'accent';
  onClick?: () => void;
}) {
  const tagClass = {
    neutral: 'bg-[#E8EAEE] dark:bg-white/10 text-[#4B5563] dark:text-[#D1D5DB]',
    warning: 'bg-[#FEF3D1] dark:bg-amber-500/15 text-[#92400E] dark:text-amber-300',
    positive: 'bg-[#DCFCE7] dark:bg-emerald-500/15 text-[#166534] dark:text-emerald-300',
    accent: 'bg-[#DBEAFE] dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300',
  }[tagTone];

  const spotlight = useSpotlightSurface<HTMLElement>();
  const Tag = onClick ? motion.button : motion.div;

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      onPointerMove={spotlight.onPointerMove}
      onPointerLeave={spotlight.onPointerLeave}
      whileTap={onClick ? { scale: 0.97 } : undefined}
      transition={LIQUID_GLASS_SPRING}
      className={`spotlight-surface text-left w-full rounded-[22px] bg-[#EAECEF] dark:bg-[#1C1F26] border border-[#DFE3E8] dark:border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] liquid-card-hover p-4 flex flex-col justify-between gap-3.5 ${
        onClick ? 'hover:bg-[#E2E5EA] dark:hover:bg-[#22262E] cursor-pointer' : 'hover:bg-[#E2E5EA] dark:hover:bg-[#22262E]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 w-full">
        <span className="w-8 h-8 rounded-full bg-white dark:bg-[#232730] text-[#0B0B0D] dark:text-white flex items-center justify-center shrink-0 shadow-[0_2px_8px_rgba(15,23,42,0.07),inset_0_1px_0_rgba(255,255,255,0.95)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
          {icon}
        </span>
        {tag && (
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${tagClass}`}
          >
            {tag}
          </span>
        )}
      </div>
      <div className="space-y-0.5 min-w-0">
        <p className="text-[12.5px] font-medium text-[#525866] dark:text-[#9CA3AF] truncate">
          {title}
        </p>
        <div className="text-[17px] font-bold font-mono-num tracking-tight text-[#0B0B0D] dark:text-white truncate">
          {typeof value === 'string' || typeof value === 'number' ? (
            <AnimatedNumber value={value} />
          ) : (
            value
          )}
        </div>
        {subtext && (
          <p className="text-[11px] text-[#7A818D] dark:text-[#8E96A4] truncate">{subtext}</p>
        )}
      </div>
    </Tag>
  );
}

export function BentoReminderRow({
  icon,
  title,
  subtitle,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  onClick?: () => void;
}) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileTap={{ scale: 0.97 }}
      transition={LIQUID_GLASS_SPRING}
      className="w-full rounded-[20px] bg-[#EAECEF] dark:bg-[#1C1F26] border border-[#DFE3E8] dark:border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] liquid-card-hover hover:bg-[#E2E5EA] dark:hover:bg-[#22262E] px-4 py-3.5 flex items-center gap-3 text-left"
    >
      <span className="w-9 h-9 rounded-full bg-white dark:bg-[#232730] text-[#0B0B0D] dark:text-white flex items-center justify-center shrink-0 shadow-[0_2px_8px_rgba(15,23,42,0.07),inset_0_1px_0_rgba(255,255,255,0.95)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
        {icon}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-bold text-[#0B0B0D] dark:text-white truncate">{title}</p>
        <p className="text-[11.5px] text-[#6B7280] dark:text-[#9CA3AF] truncate">{subtitle}</p>
      </div>
      <ChevronRight className="w-4 h-4 text-[#8E96A4] shrink-0" />
    </motion.button>
  );
}

export function BentoDashedButton({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileTap={{ scale: 0.975 }}
      transition={LIQUID_GLASS_SPRING}
      className="w-full h-[52px] rounded-[20px] border border-dashed border-[#CFD4DC] dark:border-[#323640] bg-white dark:bg-[#121418] hover:bg-[#F7F8FA] dark:hover:bg-[#181B21] text-[13.5px] font-semibold text-[#0B0B0D] dark:text-white inline-flex items-center justify-center gap-2 transition-colors"
    >
      {icon}
      <span>{label}</span>
    </motion.button>
  );
}
