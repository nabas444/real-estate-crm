import { useEffect, useRef, useState } from 'react';

/**
 * Intelligent number formatter for real estate counters.
 * Examples:
 *   12, suffix '+' -> '12+'
 *   3, suffix '' -> '3'
 *   98, suffix '%' -> '98%'
 *   880000, prefix '$', suffix '+' -> '$880K+'
 *   84000000, prefix '$', suffix '+' -> '$84M+'
 */
export function formatCounterValue(numVal, prefix = '', suffix = '') {
  const n = Number(numVal);
  if (isNaN(n)) return `${prefix}${numVal}${suffix}`;

  let formattedNum = '';
  let autoSuffix = suffix;

  if (n >= 1000000) {
    const millions = (n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 1);
    formattedNum = millions;
    if (!suffix.includes('M')) {
      autoSuffix = `M${suffix}`;
    }
  } else if (n >= 100000) {
    const thousands = Math.round(n / 1000);
    formattedNum = thousands;
    if (!suffix.includes('K')) {
      autoSuffix = `K${suffix}`;
    }
  } else {
    formattedNum = n.toLocaleString();
  }

  return `${prefix}${formattedNum}${autoSuffix}`;
}

export default function AnimatedCounter({
  value,
  prefix = '',
  suffix = '',
  duration = 1600,
  animate = true,
  className = '',
  style = {},
}) {
  const [displayNum, setDisplayNum] = useState(0);
  const containerRef = useRef(null);
  const [hasTriggered, setHasTriggered] = useState(false);
  const target = Number(value) || 0;

  useEffect(() => {
    if (!animate) {
      setDisplayNum(target);
      return;
    }

    // Respect reduced motion
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      setDisplayNum(target);
      return;
    }

    if (!containerRef.current || typeof IntersectionObserver === 'undefined') {
      setDisplayNum(target);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !hasTriggered) {
          setHasTriggered(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15 }
    );

    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [hasTriggered, target, animate]);

  useEffect(() => {
    if (!animate) {
      setDisplayNum(target);
      return;
    }

    if (!hasTriggered) {
      setDisplayNum(0);
      return;
    }

    let startTimestamp = null;
    let animationFrameId;

    const step = (timestamp) => {
      if (!startTimestamp) startTimestamp = timestamp;
      const elapsed = timestamp - startTimestamp;
      const progress = Math.min(elapsed / duration, 1);

      // Smooth ease-out cubic curve
      const ease = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(ease * target);
      setDisplayNum(current);

      if (progress < 1) {
        animationFrameId = requestAnimationFrame(step);
      } else {
        setDisplayNum(target);
      }
    };

    animationFrameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animationFrameId);
  }, [hasTriggered, target, duration, animate]);

  return (
    <span
      ref={containerRef}
      className={className}
      style={{ fontVariantNumeric: 'tabular-nums', ...style }}
    >
      {formatCounterValue(displayNum, prefix, suffix)}
    </span>
  );
}
