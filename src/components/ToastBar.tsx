import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { LIQUID_EASE, LIQUID_GLASS_SPRING } from '../utils/liquidMotion';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  type: ToastType;
  title?: string;
  message: string;
  durationMs?: number;
  notificationId?: string;
  bounce?: boolean;
  onClick?: () => void;
}

const DEFAULT_TITLES: Record<ToastType, string> = {
  info: 'Information',
  success: 'Success',
  warning: 'Warning',
  error: 'Error',
};

const VARIANT_STYLES: Record<
  ToastType,
  {
    surface: string;
    iconColor: string;
    ringHover: string;
    Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }
> = {
  info: {
    surface:
      'bg-[linear-gradient(100deg,rgba(224,244,255,0.88)_0%,rgba(243,251,255,0.82)_34%,rgba(255,255,255,0.8)_100%)] dark:bg-[linear-gradient(100deg,rgba(14,41,59,0.86)_0%,rgba(21,33,44,0.82)_38%,rgba(24,27,34,0.82)_100%)]',
    iconColor: 'text-[#0EA5E9] dark:text-[#38BDF8]',
    ringHover: 'hover:border-[#BAE6FD] dark:hover:border-[#1D4E6F]',
    Icon: Info,
  },
  success: {
    surface:
      'bg-[linear-gradient(100deg,rgba(220,250,235,0.88)_0%,rgba(242,252,247,0.82)_34%,rgba(255,255,255,0.8)_100%)] dark:bg-[linear-gradient(100deg,rgba(13,42,28,0.86)_0%,rgba(20,34,28,0.82)_38%,rgba(24,27,34,0.82)_100%)]',
    iconColor: 'text-[#16A34A] dark:text-[#4ADE80]',
    ringHover: 'hover:border-[#BBF7D0] dark:hover:border-[#1F5137]',
    Icon: CheckCircle2,
  },
  warning: {
    surface:
      'bg-[linear-gradient(100deg,rgba(255,244,212,0.9)_0%,rgba(255,251,240,0.84)_34%,rgba(255,255,255,0.8)_100%)] dark:bg-[linear-gradient(100deg,rgba(47,35,8,0.86)_0%,rgba(34,29,19,0.82)_38%,rgba(24,27,34,0.82)_100%)]',
    iconColor: 'text-[#D97706] dark:text-[#FBBF24]',
    ringHover: 'hover:border-[#FDE68A] dark:hover:border-[#5B4514]',
    Icon: AlertTriangle,
  },
  error: {
    surface:
      'bg-[linear-gradient(100deg,rgba(254,232,230,0.9)_0%,rgba(255,245,244,0.84)_34%,rgba(255,255,255,0.8)_100%)] dark:bg-[linear-gradient(100deg,rgba(48,19,20,0.86)_0%,rgba(34,24,25,0.82)_38%,rgba(24,27,34,0.82)_100%)]',
    iconColor: 'text-[#EF4444] dark:text-[#F87171]',
    ringHover: 'hover:border-[#FECACA] dark:hover:border-[#5C2324]',
    Icon: AlertCircle,
  },
};

function ToastCard({
  toast,
  onDismiss,
}: {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const remainingRef = useRef<number>(toast.durationMs ?? 5000);
  const startedAtRef = useRef<number>(Date.now());

  useEffect(() => {
    if (hovered) return;
    startedAtRef.current = Date.now();
    const timer = window.setTimeout(() => {
      onDismiss(toast.id);
    }, Math.max(400, remainingRef.current));

    return () => {
      window.clearTimeout(timer);
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(400, remainingRef.current - elapsed);
    };
  }, [hovered, onDismiss, toast.id]);

  const style = VARIANT_STYLES[toast.type] ?? VARIANT_STYLES.info;
  const Icon = style.Icon;
  const heading = toast.title?.trim() || DEFAULT_TITLES[toast.type] || 'Information';
  const clickable = typeof toast.onClick === 'function';

  const handleCardClick = () => {
    if (!clickable) return;
    toast.onClick?.();
    onDismiss(toast.id);
  };

  const isBounce = Boolean(toast.bounce);

  return (
    <motion.div
      layout
      role={toast.type === 'error' ? 'alert' : 'status'}
      data-testid="live-notification-bar"
      data-toast-type={toast.type}
      data-toast-bounce={isBounce ? 'true' : undefined}
      initial={
        isBounce
          ? { opacity: 0, y: -34, scale: 0.88, filter: 'blur(6px)' }
          : { opacity: 0, y: -22, scale: 0.92, filter: 'blur(7px)' }
      }
      animate={
        isBounce
          ? {
              opacity: [0, 1, 1, 1, 1],
              y: [-34, 8, -4, 2, 0],
              scale: [0.88, 1.035, 0.985, 1.008, 1],
              filter: ['blur(6px)', 'blur(0px)', 'blur(0px)', 'blur(0px)', 'blur(0px)'],
            }
          : { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }
      }
      exit={{ opacity: 0, y: -16, scale: 0.94, filter: 'blur(5px)' }}
      transition={
        isBounce
          ? {
              duration: 0.78,
              times: [0, 0.36, 0.62, 0.82, 1],
              ease: [0.22, 1, 0.36, 1],
            }
          : { ...LIQUID_GLASS_SPRING, filter: { duration: 0.22, ease: LIQUID_EASE } }
      }
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={clickable ? handleCardClick : undefined}
      className={`pointer-events-auto relative w-full rounded-[26px] backdrop-blur-2xl saturate-[175%] border border-white/80 dark:border-white/[0.12] px-3.5 py-3 shadow-[0_18px_42px_-12px_rgba(15,23,42,0.2),0_4px_14px_-4px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.94)] dark:shadow-[0_20px_46px_-10px_rgba(0,0,0,0.62),inset_0_1px_0_rgba(255,255,255,0.1)] flex items-center gap-3.5 transition-colors ${style.surface} ${
        clickable ? `cursor-pointer ${style.ringHover}` : ''
      }`}
    >
      {/* Rounded Icon Tile */}
      <motion.div
        animate={
          isBounce
            ? {
                scale: [0.82, 1.18, 0.95, 1.05, 1],
                rotate: [0, -10, 8, -4, 0],
              }
            : undefined
        }
        transition={
          isBounce
            ? {
                duration: 0.82,
                times: [0, 0.32, 0.56, 0.78, 1],
                ease: [0.22, 1, 0.36, 1],
              }
            : undefined
        }
        className="w-11 h-11 rounded-[16px] bg-white/90 dark:bg-[#22262F]/90 shadow-[0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.95)] dark:shadow-[0_4px_14px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.08)] border border-black/[0.04] dark:border-white/[0.07] flex items-center justify-center shrink-0"
      >
        <Icon className={`w-[22px] h-[22px] ${style.iconColor}`} strokeWidth={1.85} />
      </motion.div>

      {/* Title & Message */}
      <div className="flex-1 min-w-0 pr-1">
        <p className="text-[14.5px] font-bold text-[#14171A] dark:text-[#F5F7FA] leading-tight truncate">
          {heading}
        </p>
        <p className="text-[13px] text-[#5B6472] dark:text-[#A6AFBC] leading-snug mt-0.5 line-clamp-2 break-words">
          {toast.message}
        </p>
      </div>

      {/* Dismiss X Button */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDismiss(toast.id);
        }}
        aria-label="Dismiss notification"
        className="w-8 h-8 rounded-full text-[#8B93A1] hover:text-[#14171A] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] flex items-center justify-center shrink-0 transition-colors self-start mt-0.5"
      >
        <X className="w-4 h-4" strokeWidth={2} />
      </button>
    </motion.div>
  );
}

export function ToastBar({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed top-[max(1rem,env(safe-area-inset-top,0px))] left-1/2 -translate-x-1/2 z-[120] w-[calc(100%-1.5rem)] max-w-[440px] pointer-events-none flex flex-col items-center gap-2.5"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <ToastCard key={toast.id} toast={toast} onDismiss={onDismiss} />
        ))}
      </AnimatePresence>
    </div>
  );
}
