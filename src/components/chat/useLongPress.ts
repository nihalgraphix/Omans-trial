import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';

export interface LongPressOptions {
  delayMs?: number;
  moveThresholdPx?: number;
  disabled?: boolean;
  onLongPress: () => void;
  onContextMenu?: () => void;
}

/**
 * Reusable pointer long-press hook (~420ms hold) that:
 * - works reliably on both touch phones/tablets and mouse desktop
 * - cancels cleanly when the user scrolls or moves more than `moveThresholdPx`
 * - suppresses the trailing click immediately after a long-press triggers
 * - also supports right-click context menu on desktop
 */
export function useLongPress({
  delayMs = 420,
  moveThresholdPx = 10,
  disabled = false,
  onLongPress,
  onContextMenu,
}: LongPressOptions) {
  const timerRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const firedRef = useRef(false);
  const onLongPressRef = useRef(onLongPress);
  const onContextMenuRef = useRef(onContextMenu);
  onLongPressRef.current = onLongPress;
  onContextMenuRef.current = onContextMenu;

  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startPosRef.current = null;
  }, []);

  useEffect(() => clear, [clear]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (disabled) return;
      // Only primary button for mouse; touch/pen always pass button 0 or -1
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      // Ignore interactive child controls like audio seek sliders or buttons inside rich cards
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('button, a, input, textarea, audio, video, [role="slider"]')
      ) {
        return;
      }
      firedRef.current = false;
      startPosRef.current = { x: e.clientX, y: e.clientY };
      clear();
      startPosRef.current = { x: e.clientX, y: e.clientY };
      timerRef.current = window.setTimeout(() => {
        firedRef.current = true;
        timerRef.current = null;
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try {
            navigator.vibrate(14);
          } catch {
            // Ignore vibration restrictions
          }
        }
        onLongPressRef.current();
      }, delayMs);
    },
    [clear, delayMs, disabled]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!startPosRef.current || timerRef.current === null) return;
      const dx = Math.abs(e.clientX - startPosRef.current.x);
      const dy = Math.abs(e.clientY - startPosRef.current.y);
      if (dx > moveThresholdPx || dy > moveThresholdPx) {
        clear();
      }
    },
    [clear, moveThresholdPx]
  );

  const onPointerUp = useCallback(() => {
    clear();
  }, [clear]);

  const onPointerCancel = useCallback(() => {
    clear();
  }, [clear]);

  const onPointerLeave = useCallback(() => {
    clear();
  }, [clear]);

  const onClickCapture = useCallback((e: React.MouseEvent) => {
    if (firedRef.current) {
      e.preventDefault();
      e.stopPropagation();
      firedRef.current = false;
    }
  }, []);

  const handleContextMenu = useCallback(
    (e: React.MouseEvent) => {
      if (disabled) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('a, input, textarea')) return;
      e.preventDefault();
      clear();
      (onContextMenuRef.current ?? onLongPressRef.current)();
    },
    [clear, disabled]
  );

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onPointerLeave,
    onClickCapture,
    onContextMenu: handleContextMenu,
  };
}
