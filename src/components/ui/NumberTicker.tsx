import { useEffect, useRef, useState } from 'react';

interface NumberTickerProps {
  value: number;
  format?: (val: number) => string;
  durationMs?: number;
}

/**
 * Lightweight Magic UI-inspired number ticker.
 * Animates over 240ms using requestAnimationFrame and snaps immediately when
 * prefers-reduced-motion is enabled.
 */
export function NumberTicker({
  value,
  format = (v) => String(Math.round(v)),
  durationMs = 240,
}: NumberTickerProps) {
  const [displayValue, setDisplayValue] = useState(value);
  const previousRef = useRef(value);

  useEffect(() => {
    const startValue = previousRef.current;
    previousRef.current = value;

    if (
      startValue === value ||
      typeof window === 'undefined' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setDisplayValue(value);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // Ease out cubic
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayValue(startValue + (value - startValue) * eased);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setDisplayValue(value);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [value, durationMs]);

  return <span className="tabular-nums">{format(displayValue)}</span>;
}
