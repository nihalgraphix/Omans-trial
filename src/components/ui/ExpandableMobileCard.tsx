import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown } from 'lucide-react';
import { LIQUID_EASE, LIQUID_SPRING } from '../../utils/liquidMotion';

export interface MobileCardDetail {
  label: string;
  value: React.ReactNode;
  fullWidth?: boolean;
  align?: 'left' | 'right';
}

/**
 * Minimal expandable summary card for mobile (< md) replacements of wide tables.
 * Shows only the title, compact subtitle, primary value, and status on load;
 * tapping expands full secondary fields and row actions smoothly.
 */
export function ExpandableMobileCard({
  title,
  subtitle,
  primaryValue,
  primaryValueClassName = 'text-[#0B0B0D] dark:text-white',
  primarySub,
  badge,
  leading,
  details = [],
  actions,
  index = 0,
  defaultExpanded = false,
  className = '',
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  primaryValue?: React.ReactNode;
  primaryValueClassName?: string;
  primarySub?: React.ReactNode;
  badge?: React.ReactNode;
  leading?: React.ReactNode;
  details?: MobileCardDetail[];
  actions?: React.ReactNode;
  index?: number;
  defaultExpanded?: boolean;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const hasExpandableContent = details.length > 0 || Boolean(actions);
  const staggerDelay = Math.min(index, 10) * 0.035;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay: staggerDelay, ease: LIQUID_EASE }}
      className={`rounded-2xl bg-white dark:bg-[#191B20] border border-[#ECEEF2] dark:border-[#262A33] transition-colors ${
        expanded ? 'border-[var(--accent-border)] shadow-[0_8px_22px_-12px_var(--accent-ring)]' : ''
      } ${className}`}
    >
      <button
        type="button"
        onClick={() => hasExpandableContent && setExpanded((prev) => !prev)}
        aria-expanded={hasExpandableContent ? expanded : undefined}
        className={`w-full px-3.5 py-3 flex items-center gap-2.5 text-left ${
          hasExpandableContent ? 'cursor-pointer active:bg-[#F7F8FA] dark:active:bg-[#20242C] rounded-2xl' : 'cursor-default'
        }`}
      >
        {leading && <div className="shrink-0">{leading}</div>}
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold text-[#0B0B0D] dark:text-white truncate">
            {title}
          </div>
          {(subtitle || badge) && (
            <div className="mt-0.5 flex items-center gap-2 text-[11.5px] text-[#6B7280] dark:text-[#9CA3AF] min-w-0">
              {subtitle && <span className="truncate">{subtitle}</span>}
              {badge && <span className="shrink-0">{badge}</span>}
            </div>
          )}
        </div>
        {(primaryValue !== undefined || primarySub !== undefined) && (
          <div className="text-right shrink-0">
            {primaryValue !== undefined && (
              <div className={`text-[13px] font-bold font-mono-num whitespace-nowrap ${primaryValueClassName}`}>
                {primaryValue}
              </div>
            )}
            {primarySub && (
              <div className="text-[10.5px] text-[#858B95] dark:text-[#9CA3AF] whitespace-nowrap mt-0.5">
                {primarySub}
              </div>
            )}
          </div>
        )}
        {hasExpandableContent && (
          <motion.span
            animate={{ rotate: expanded ? 180 : 0 }}
            transition={LIQUID_SPRING}
            className="w-6 h-6 rounded-full bg-[#F4F5F7] dark:bg-[#232730] text-[#6B7280] dark:text-[#9CA3AF] flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </motion.span>
        )}
      </button>

      <AnimatePresence initial={false}>
        {expanded && hasExpandableContent && (
          <motion.div
            key="expand-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: LIQUID_EASE }}
            className="overflow-hidden"
          >
            <div className="px-3.5 pb-3.5 pt-2 border-t border-[#F1F3F6] dark:border-[#242830] space-y-3">
              {details.length > 0 && (
                <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 text-[11.5px]">
                  {details.map((item, idx) => (
                    <div
                      key={`${item.label}-${idx}`}
                      className={`${item.fullWidth ? 'col-span-2' : ''} ${
                        item.align === 'right' ? 'text-right' : 'text-left'
                      } min-w-0`}
                    >
                      <div className="text-[10.5px] font-medium uppercase tracking-wide text-[#858B95] dark:text-[#8E96A4]">
                        {item.label}
                      </div>
                      <div className="mt-0.5 text-[12px] font-semibold text-[#17191C] dark:text-[#F3F4F6] break-words">
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {actions && (
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#F5F6F8] dark:border-[#22262E]">
                  {actions}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
