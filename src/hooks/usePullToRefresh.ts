import { useEffect, useRef, useState } from 'react';

interface Options {
  /** Async refetch handler. Resolve when fresh data is in. */
  onRefresh: () => Promise<void> | void;
  /** Pixels of pull required to trigger refresh. */
  threshold?: number;
  /** Disable on desktop (no touch). */
  enabled?: boolean;
}

/**
 * Mobile pull-to-refresh gesture for any scrollable container (or window).
 * Returns the pull distance (0..threshold+overscroll) and refreshing state
 * so the caller can render a spinner. Only fires when the user starts
 * the gesture from the very top of the scroll area.
 */
export function usePullToRefresh<T extends HTMLElement>({
  onRefresh,
  threshold = 70,
  enabled = true,
}: Options) {
  const ref = useRef<T | null>(null);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startY = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const el = ref.current;
    const target: HTMLElement | Window = el || window;

    const getScrollTop = () =>
      el ? el.scrollTop : (document.scrollingElement?.scrollTop ?? window.scrollY);

    const onTouchStart = (e: TouchEvent) => {
      if (refreshing) return;
      if (getScrollTop() > 0) { startY.current = null; return; }
      startY.current = e.touches[0].clientY;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (startY.current == null || refreshing) return;
      const dy = e.touches[0].clientY - startY.current;
      if (dy <= 0) { setPull(0); return; }
      // Resistance curve so it feels native.
      const resisted = Math.min(threshold * 1.6, dy * 0.5);
      setPull(resisted);
    };
    const onTouchEnd = async () => {
      if (startY.current == null) return;
      const triggered = pull >= threshold;
      startY.current = null;
      if (triggered) {
        setRefreshing(true);
        setPull(threshold);
        try { await onRefresh(); } finally {
          setRefreshing(false);
          setPull(0);
        }
      } else {
        setPull(0);
      }
    };

    target.addEventListener('touchstart', onTouchStart as any, { passive: true });
    target.addEventListener('touchmove', onTouchMove as any, { passive: true });
    target.addEventListener('touchend', onTouchEnd as any);
    return () => {
      target.removeEventListener('touchstart', onTouchStart as any);
      target.removeEventListener('touchmove', onTouchMove as any);
      target.removeEventListener('touchend', onTouchEnd as any);
    };
  }, [enabled, onRefresh, pull, refreshing, threshold]);

  return { ref, pull, refreshing, threshold };
}
