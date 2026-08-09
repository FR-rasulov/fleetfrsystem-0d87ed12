import { useCallback, useEffect, useRef, useState } from "react";

interface UseLongPressOptions {
  /** How long the pointer must be held down (ms) before firing. */
  delay?: number;
  /** Invoked once the hold threshold is reached. */
  onLongPress: () => void;
}

/**
 * Detects a press-and-hold gesture on a single element.
 *
 * - Holds the pointer down for `delay` ms to trigger `onLongPress`.
 * - Releasing, leaving or cancelling before the threshold cancels the hold.
 * - A completed long-press suppresses the synthetic click that follows the
 *   release via `suppressClick`, so it never interferes with normal
 *   click/navigation behavior on the host element.
 *
 * Works with both mouse (desktop) and touch (mobile) via pointer events.
 */
export function useLongPress({ delay = 2000, onLongPress }: UseLongPressOptions) {
  const [pressing, setPressing] = useState(false);
  const timerRef = useRef<number | null>(null);
  const triggeredRef = useRef(false);
  const onLongPressRef = useRef(onLongPress);
  onLongPressRef.current = onLongPress;

  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setPressing(false);
  }, []);

  const onPointerDown = useCallback(() => {
    if (timerRef.current !== null) return;
    triggeredRef.current = false;
    setPressing(true);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      triggeredRef.current = true;
      onLongPressRef.current();
    }, delay);
  }, [delay]);

  const onPointerUp = useCallback(() => {
    clear();
  }, [clear]);

  /** Swallow the click event that follows a completed long-press. */
  const suppressClick = useCallback((e: { preventDefault(): void; stopPropagation(): void }) => {
    if (!triggeredRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    triggeredRef.current = false;
  }, []);

  // Never leak a pending timer if the host unmounts mid-press.
  useEffect(() => clear, [clear]);

  return {
    /** True while the pointer is held down (for visual feedback). */
    pressing,
    onPointerDown,
    onPointerUp,
    onPointerCancel: clear,
    onPointerLeave: clear,
    suppressClick,
  };
}
