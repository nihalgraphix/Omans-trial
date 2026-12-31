import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { LIQUID_EASE, LIQUID_GLASS_SPRING } from '../utils/liquidMotion';
import {
  SWIPE_DISMISS_MEDIA_QUERY,
  computeDeckSlotStyle,
  computeRubberBandOffset,
  computeSwipeDismissTarget,
  evaluateSwipeDismiss,
  resolveSwipeAxis,
  type SwipeAxis,
  type SwipeDismissDirection,
} from '../utils/toastDeck';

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
      'bg-[linear-gradient(100deg,rgba(224,244,255,0.99)_0%,rgba(243,251,255,0.98)_34%,rgba(255,255,255,0.97)_100%)] dark:bg-[linear-gradient(100deg,rgba(14,41,59,0.99)_0%,rgba(21,33,44,0.98)_38%,rgba(24,27,34,0.97)_100%)]',
    iconColor: 'text-[#0EA5E9] dark:text-[#38BDF8]',
    ringHover: 'hover:border-[#BAE6FD] dark:hover:border-[#1D4E6F]',
    Icon: Info,
  },
  success: {
    surface:
      'bg-[linear-gradient(100deg,rgba(220,250,235,0.99)_0%,rgba(242,252,247,0.98)_34%,rgba(255,255,255,0.97)_100%)] dark:bg-[linear-gradient(100deg,rgba(13,42,28,0.99)_0%,rgba(20,34,28,0.98)_38%,rgba(24,27,34,0.97)_100%)]',
    iconColor: 'text-[#16A34A] dark:text-[#4ADE80]',
    ringHover: 'hover:border-[#BBF7D0] dark:hover:border-[#1F5137]',
    Icon: CheckCircle2,
  },
  warning: {
    surface:
      'bg-[linear-gradient(100deg,rgba(255,244,212,0.99)_0%,rgba(255,251,240,0.98)_34%,rgba(255,255,255,0.97)_100%)] dark:bg-[linear-gradient(100deg,rgba(47,35,8,0.99)_0%,rgba(34,29,19,0.98)_38%,rgba(24,27,34,0.97)_100%)]',
    iconColor: 'text-[#D97706] dark:text-[#FBBF24]',
    ringHover: 'hover:border-[#FDE68A] dark:hover:border-[#5B4514]',
    Icon: AlertTriangle,
  },
  error: {
    surface:
      'bg-[linear-gradient(100deg,rgba(254,232,230,0.99)_0%,rgba(255,245,244,0.98)_34%,rgba(255,255,255,0.97)_100%)] dark:bg-[linear-gradient(100deg,rgba(48,19,20,0.99)_0%,rgba(34,24,25,0.98)_38%,rgba(24,27,34,0.97)_100%)]',
    iconColor: 'text-[#EF4444] dark:text-[#F87171]',
    ringHover: 'hover:border-[#FECACA] dark:hover:border-[#5C2324]',
    Icon: AlertCircle,
  },
};

function useSwipeDismissEnabled(): boolean {
  const [enabled, setEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia(SWIPE_DISMISS_MEDIA_QUERY).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia(SWIPE_DISMISS_MEDIA_QUERY);
    const update = () => setEnabled(mq.matches);
    update();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  return enabled;
}

interface SwipeState {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  lastTime: number;
  velocityX: number;
  velocityY: number;
  axis: SwipeAxis;
  moved: boolean;
}

function ToastCard({
  toast,
  depth,
  frontHeight,
  isSwipeDismissing,
  swipeEnabled,
  onMeasureFrontHeight,
  onStartSwipeDismiss,
  onDismiss,
}: {
  toast: ToastItem;
  depth: number;
  frontHeight: number;
  isSwipeDismissing: boolean;
  swipeEnabled: boolean;
  onMeasureFrontHeight: (height: number) => void;
  onStartSwipeDismiss: (id: string) => void;
  onDismiss: (id: string) => void;
}) {
  const prefersReduced = useReducedMotion();
  const cardSurfaceRef = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [hasSettled, setHasSettled] = useState(false);

  const remainingRef = useRef<number>(toast.durationMs ?? 5000);
  const startedAtRef = useRef<number>(Date.now());
  const swipeRef = useRef<SwipeState | null>(null);
  const didSwipeRef = useRef(false);
  const dismissTimerRef = useRef<number | null>(null);

  const dragX = useMotionValue(0);
  const dragY = useMotionValue(0);
  const dragRotate = useTransform(dragX, [-260, 0, 260], [-7, 0, 7]);
  const swipeFade = useTransform([dragX, dragY], (values: number[]) => {
    const x = values[0] ?? 0;
    const y = values[1] ?? 0;
    const xFade = Math.min(1, Math.abs(x) / 220);
    const yFade = y < 0 ? Math.min(1, Math.abs(y) / 130) : 0;
    return Math.max(0.18, 1 - Math.max(xFade, yFade) * 0.72);
  });

  const slot = computeDeckSlotStyle(depth);
  const isBounce = Boolean(toast.bounce);
  const playArrivalBounce = isBounce && !hasSettled && depth === 0 && !prefersReduced;

  useEffect(() => {
    if (hasSettled || depth > 0) return;
    const ms = isBounce ? 820 : 420;
    const id = window.setTimeout(() => setHasSettled(true), ms);
    return () => window.clearTimeout(id);
  }, [depth, hasSettled, isBounce]);

  useEffect(() => {
    if (depth > 0 && !hasSettled) {
      setHasSettled(true);
    }
  }, [depth, hasSettled]);

  // Keep buried cards matched to the frontmost card height so deck edges peek evenly
  useEffect(() => {
    if (depth !== 0 || isSwipeDismissing) return;
    const node = cardSurfaceRef.current;
    if (!node) return;
    const report = () => {
      const h = Math.round(node.getBoundingClientRect().height);
      if (h > 0) onMeasureFrontHeight(h);
    };
    report();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(report);
    observer.observe(node);
    return () => observer.disconnect();
  }, [depth, isSwipeDismissing, onMeasureFrontHeight, toast.message, toast.title, swipeEnabled]);

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
      }
    };
  }, []);

  // Pause countdown while hovered, actively dragged, buried under a newer toast, or sliding out
  useEffect(() => {
    if (hovered || isDragging || depth > 0 || isSwipeDismissing) return;
    startedAtRef.current = Date.now();
    const timer = window.setTimeout(() => {
      onDismiss(toast.id);
    }, Math.max(400, remainingRef.current));

    return () => {
      window.clearTimeout(timer);
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(400, remainingRef.current - elapsed);
    };
  }, [depth, hovered, isDragging, isSwipeDismissing, onDismiss, toast.id]);

  const style = VARIANT_STYLES[toast.type] ?? VARIANT_STYLES.info;
  const Icon = style.Icon;
  const heading = toast.title?.trim() || DEFAULT_TITLES[toast.type] || 'Information';
  const clickable = typeof toast.onClick === 'function';
  const canSwipe = swipeEnabled && depth === 0 && !isSwipeDismissing;

  const triggerSwipeDismiss = useCallback(
    (direction: SwipeDismissDirection) => {
      onStartSwipeDismiss(toast.id);
      const width = typeof window !== 'undefined' ? window.innerWidth : 420;
      const target = computeSwipeDismissTarget(direction, width);

      const duration = prefersReduced ? 0.12 : 0.22;
      const ease = [0.22, 1, 0.36, 1] as const;

      animate(dragX, target.x, { duration, ease });
      animate(dragY, target.y, { duration, ease });

      dismissTimerRef.current = window.setTimeout(() => {
        onDismiss(toast.id);
      }, Math.round(duration * 1000) + 16);
    },
    [dragX, dragY, onDismiss, onStartSwipeDismiss, prefersReduced, toast.id]
  );

  const springBack = useCallback(() => {
    animate(dragX, 0, { type: 'spring', stiffness: 420, damping: 32 });
    animate(dragY, 0, { type: 'spring', stiffness: 420, damping: 32 });
  }, [dragX, dragY]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canSwipe) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) return;

    const now = performance.now();
    swipeRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTime: now,
      velocityX: 0,
      velocityY: 0,
      axis: 'none',
      moved: false,
    };
    didSwipeRef.current = false;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events where pointer capture is unavailable
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = swipeRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    const now = performance.now();
    const dt = Math.max(1, now - state.lastTime);

    state.velocityX = (e.clientX - state.lastX) / dt;
    state.velocityY = (e.clientY - state.lastY) / dt;
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    state.lastTime = now;

    if (state.axis === 'none') {
      const nextAxis = resolveSwipeAxis(dx, dy, 8);
      if (nextAxis === 'none') return;
      state.axis = nextAxis;
      state.moved = true;
      didSwipeRef.current = true;
      setIsDragging(true);
    }

    if (state.axis === 'x') {
      dragX.set(dx);
      dragY.set(0);
    } else if (state.axis === 'y') {
      dragX.set(0);
      dragY.set(computeRubberBandOffset(dy));
    }
  };

  const finishSwipe = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const state = swipeRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore capture cleanup errors on synthetic events
    }

    swipeRef.current = null;
    setIsDragging(false);

    if (cancelled || state.axis === 'none') {
      springBack();
      return;
    }

    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    const dismissDir = evaluateSwipeDismiss({
      dx,
      dy,
      velocityX: state.velocityX,
      velocityY: state.velocityY,
      axis: state.axis,
    });

    if (dismissDir) {
      triggerSwipeDismiss(dismissDir);
    } else {
      springBack();
    }
  };

  const handleCardClick = () => {
    if (didSwipeRef.current) {
      didSwipeRef.current = false;
      return;
    }
    if (!clickable || depth > 0 || isSwipeDismissing) return;
    toast.onClick?.();
    onDismiss(toast.id);
  };

  return (
    <motion.div
      role={toast.type === 'error' ? 'alert' : 'status'}
      data-testid="live-notification-bar"
      data-toast-id={toast.id}
      data-toast-type={toast.type}
      data-toast-depth={depth}
      data-toast-bounce={isBounce ? 'true' : undefined}
      data-swipe-enabled={canSwipe ? 'true' : 'false'}
      aria-hidden={depth > 0 ? true : undefined}
      style={{
        zIndex: isSwipeDismissing ? 50 : slot.zIndex,
        transformOrigin: 'top center',
      }}
      initial={
        prefersReduced
          ? { opacity: 0 }
          : isBounce
          ? { opacity: 0, y: -44, scale: 0.92, filter: 'blur(6px)' }
          : { opacity: 0, y: -36, scale: 0.95, filter: 'blur(6px)' }
      }
      animate={
        isSwipeDismissing
          ? { opacity: 0 }
          : prefersReduced
          ? { opacity: slot.opacity, y: slot.y, scale: slot.scale }
          : playArrivalBounce
          ? {
              opacity: [0, 1, 1, 1, 1],
              y: [-44, 7, -3.5, 1.5, 0],
              scale: [0.92, 1.03, 0.986, 1.006, 1],
              filter: ['blur(6px)', 'blur(0px)', 'blur(0px)', 'blur(0px)', 'blur(0px)'],
            }
          : {
              opacity: slot.opacity,
              y: slot.y,
              scale: slot.scale,
              filter: 'blur(0px)',
            }
      }
      exit={
        prefersReduced
          ? { opacity: 0 }
          : { opacity: 0, y: -26, scale: 0.94, filter: 'blur(5px)' }
      }
      transition={
        isSwipeDismissing
          ? { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
          : playArrivalBounce
          ? {
              duration: 0.72,
              times: [0, 0.36, 0.62, 0.82, 1],
              ease: [0.22, 1, 0.36, 1],
            }
          : {
              ...LIQUID_GLASS_SPRING,
              filter: { duration: 0.2, ease: LIQUID_EASE },
              opacity: { duration: 0.22, ease: LIQUID_EASE },
            }
      }
      className={`absolute inset-x-0 top-0 w-full ${
        slot.interactive && !isSwipeDismissing ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
    >
      {/* Inner swipe layer keeps gesture transforms decoupled from deck stacking transforms */}
      <motion.div
        ref={cardSurfaceRef}
        style={{
          x: dragX,
          y: dragY,
          rotate: dragRotate,
          opacity: swipeFade,
          height: depth > 0 && frontHeight > 0 ? frontHeight : undefined,
          touchAction: canSwipe ? 'none' : undefined,
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishSwipe(e, false)}
        onPointerCancel={(e) => finishSwipe(e, true)}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={clickable ? handleCardClick : undefined}
        className={`relative w-full overflow-hidden rounded-[26px] backdrop-blur-2xl saturate-[175%] border border-white/85 dark:border-white/[0.14] px-3.5 pt-3 ${
          swipeEnabled ? 'pb-[18px]' : 'pb-3'
        } shadow-[0_18px_42px_-12px_rgba(15,23,42,0.22),0_4px_14px_-4px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.94)] dark:shadow-[0_22px_48px_-10px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.11)] flex items-center gap-3.5 select-none transition-colors ${style.surface} ${
          clickable && slot.interactive ? `cursor-pointer ${style.ringHover}` : ''
        } ${canSwipe ? 'cursor-grab active:cursor-grabbing' : ''}`}
      >
        {/* Content dims smoothly when tucked underneath so older text doesn't ghost through */}
        <div
          style={{ opacity: slot.contentOpacity }}
          className="flex items-center gap-3.5 w-full min-w-0 transition-opacity duration-250"
        >
          {/* Rounded Icon Tile */}
          <motion.div
            animate={
              playArrivalBounce
                ? {
                    scale: [0.84, 1.16, 0.95, 1.04, 1],
                    rotate: [0, -9, 7, -3.5, 0],
                  }
                : undefined
            }
            transition={
              playArrivalBounce
                ? {
                    duration: 0.76,
                    times: [0, 0.32, 0.56, 0.78, 1],
                    ease: [0.22, 1, 0.36, 1],
                  }
                : undefined
            }
            className="w-11 h-11 rounded-[16px] bg-white/92 dark:bg-[#22262F]/92 shadow-[0_4px_14px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.95)] dark:shadow-[0_4px_14px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.08)] border border-black/[0.04] dark:border-white/[0.07] flex items-center justify-center shrink-0"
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
            tabIndex={slot.interactive ? 0 : -1}
            onClick={(e) => {
              e.stopPropagation();
              onDismiss(toast.id);
            }}
            aria-label="Dismiss notification"
            className="w-8 h-8 rounded-full text-[#8B93A1] hover:text-[#14171A] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] flex items-center justify-center shrink-0 transition-colors self-start mt-0.5"
          >
            <X className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>

        {/* Subtle mobile & tablet slide-to-dismiss handle */}
        {canSwipe && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 w-8 h-[3px] rounded-full bg-black/[0.12] dark:bg-white/[0.18]"
          />
        )}
      </motion.div>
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
  const swipeEnabled = useSwipeDismissEnabled();
  const [swipeDismissingIds, setSwipeDismissingIds] = useState<Record<string, true>>({});
  const [frontHeight, setFrontHeight] = useState(0);

  // Prune dismissed IDs once removed from the parent queue
  useEffect(() => {
    setSwipeDismissingIds((prev) => {
      const liveIds = new Set(toasts.map((t) => t.id));
      let changed = false;
      const next: Record<string, true> = {};
      for (const id of Object.keys(prev)) {
        if (liveIds.has(id)) {
          next[id] = true;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [toasts]);

  const handleStartSwipeDismiss = useCallback((id: string) => {
    setSwipeDismissingIds((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  }, []);

  // Only active (non-swiping) cards occupy deck depth so the next card promotes immediately on flick
  const activeToasts = toasts.filter((t) => !swipeDismissingIds[t.id]);

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed top-[max(1rem,env(safe-area-inset-top,0px))] left-1/2 -translate-x-1/2 z-[120] w-[calc(100%-1.5rem)] max-w-[440px] pointer-events-none"
    >
      <div className="relative w-full">
        <AnimatePresence initial={false}>
          {toasts.map((toast) => {
            const isSwipeDismissing = Boolean(swipeDismissingIds[toast.id]);
            const activeIdx = isSwipeDismissing
              ? activeToasts.length
              : activeToasts.findIndex((t) => t.id === toast.id);
            const depth = isSwipeDismissing
              ? 0
              : Math.max(0, activeToasts.length - 1 - activeIdx);

            return (
              <ToastCard
                key={toast.id}
                toast={toast}
                depth={depth}
                frontHeight={frontHeight}
                isSwipeDismissing={isSwipeDismissing}
                swipeEnabled={swipeEnabled}
                onMeasureFrontHeight={setFrontHeight}
                onStartSwipeDismiss={handleStartSwipeDismiss}
                onDismiss={onDismiss}
              />
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}
