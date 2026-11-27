import { useEffect, useRef, useState } from 'react';

/**
 * Lightweight IntersectionObserver component that triggers CSS entrance animations
 * without heavy third-party animation libraries. Respects prefers-reduced-motion.
 */
export default function Reveal({ children, className = '', threshold = 0.15, delay = 0 }) {
  const ref = useRef(null);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    // Check if user prefers reduced motion
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      setRevealed(true);
      return;
    }

    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          if (delay) {
            setTimeout(() => setRevealed(true), delay);
          } else {
            setRevealed(true);
          }
          observer.unobserve(node);
        }
      },
      { threshold }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [threshold, delay]);

  return (
    <div ref={ref} className={`reveal-wrapper ${revealed ? 'revealed' : ''} ${className}`}>
      {children}
    </div>
  );
}
