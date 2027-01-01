import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BrandLogo } from './Primitives';
import { LIQUID_EASE } from '../../utils/liquidMotion';

const STARTUP_STAGES = [
  'Preparing catalog',
  'Syncing live inventory',
  'Loading ledger records',
  'Opening workspace',
] as const;

export function BrandStartupSplash({
  visible,
  brandName,
  tagline,
  logoUrl,
  progress,
}: {
  visible: boolean;
  brandName: string;
  tagline?: string;
  logoUrl?: string;
  progress?: number;
}) {
  const [stageIdx, setStageIdx] = useState(0);

  useEffect(() => {
    if (!visible) return;
    const timer = window.setInterval(() => {
      setStageIdx((prev) => (prev + 1) % STARTUP_STAGES.length);
    }, 680);
    return () => window.clearInterval(timer);
  }, [visible]);

  const currentStage = STARTUP_STAGES[stageIdx];
  const clampedProgress =
    typeof progress === 'number' ? Math.max(6, Math.min(100, Math.round(progress))) : null;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="brand-startup-splash"
          role="status"
          aria-live="polite"
          aria-label={`Loading ${brandName}`}
          data-testid="brand-startup-splash"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.01 }}
          transition={{ duration: 0.16, ease: LIQUID_EASE }}
          className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-[#F8F9FB] dark:bg-[#0B0C0E] px-6 overflow-hidden select-none"
        >
          {/* Whisper-soft ambient accent wash — no card, no borders */}
          <motion.div
            aria-hidden="true"
            animate={{ scale: [1, 1.08, 1], opacity: [0.55, 0.9, 0.55] }}
            transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute w-[520px] h-[520px] rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(var(--accent-rgb, 37, 99, 235), 0.11) 0%, transparent 66%)',
            }}
          />

          {/* Centered unboxed brand lockup */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.46, ease: LIQUID_EASE }}
            className="relative z-10 flex flex-col items-center text-center"
          >
            {/* Standalone logo with delicate hairline breath halo */}
            <div className="relative flex items-center justify-center mb-9">
              <motion.span
                aria-hidden="true"
                animate={{ scale: [0.92, 1.18], opacity: [0.34, 0] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: [0.16, 1, 0.3, 1] }}
                className="pointer-events-none absolute w-[116px] h-[116px] rounded-full border border-[var(--accent)]"
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: [1, 1.028, 1] }}
                transition={{
                  opacity: { duration: 0.42, ease: LIQUID_EASE },
                  scale: { duration: 3.2, repeat: Infinity, ease: 'easeInOut' },
                }}
                className="relative flex items-center justify-center"
              >
                <BrandLogo
                  src={logoUrl}
                  brandName={brandName}
                  size="xl"
                  className="h-[68px] sm:h-[76px] w-auto max-w-[200px] object-contain"
                />
              </motion.div>
            </div>

            {/* Minimal typography */}
            <motion.h1
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.08, ease: LIQUID_EASE }}
              className="text-[22px] sm:text-[24px] font-semibold tracking-[-0.03em] text-[#0E1014] dark:text-white leading-tight"
            >
              {brandName}
            </motion.h1>

            {tagline && (
              <motion.p
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.14, ease: LIQUID_EASE }}
                className="mt-1.5 text-[12.5px] font-medium tracking-[0.01em] text-[#6B7280] dark:text-[#9CA3AF]"
              >
                {tagline}
              </motion.p>
            )}

            {/* Ultra-thin minimal progress track */}
            <div className="mt-8 relative h-[2.5px] w-[168px] rounded-full bg-black/[0.08] dark:bg-white/[0.10] overflow-hidden">
              {clampedProgress !== null ? (
                <motion.div
                  initial={{ width: '6%' }}
                  animate={{ width: `${clampedProgress}%` }}
                  transition={{ duration: 0.35, ease: LIQUID_EASE }}
                  className="h-full rounded-full bg-[var(--accent)]"
                />
              ) : (
                <motion.div
                  initial={{ x: '-35%' }}
                  animate={{ x: ['-45%', '125%', '-45%'] }}
                  transition={{ duration: 1.85, repeat: Infinity, ease: [0.45, 0.05, 0.55, 0.95] }}
                  className="h-full w-[52%] rounded-full"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent 0%, var(--accent) 45%, var(--accent) 55%, transparent 100%)',
                  }}
                />
              )}
            </div>

            {/* Quiet cycling status line */}
            <div className="relative mt-4 h-5 w-[220px] flex items-center justify-center overflow-hidden">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.p
                  key={currentStage}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.16, ease: LIQUID_EASE }}
                  className="absolute inset-0 flex items-center justify-center gap-2 text-[11.5px] font-medium tracking-[0.02em] text-[#6B7280] dark:text-[#9CA3AF] whitespace-nowrap"
                >
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0"
                  />
                  <span>{currentStage}</span>
                </motion.p>
              </AnimatePresence>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
