import { useEffect, useRef, useState } from "react";

// Anima um número até o novo valor (contagem suave). Sem animação para quem pede menos
// movimento no sistema (prefers-reduced-motion).

// `startAt` é o valor inicial na primeira exibição (0 faz o número contar a partir do zero).
export default function useAnimatedNumber(target, duration = 500, startAt = target) {
  const [value, setValue] = useState(startAt);
  const fromRef = useRef(startAt);

  useEffect(() => {
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const from = fromRef.current;
    if (reduce || from === target) {
      fromRef.current = target;
      setValue(target);
      return undefined;
    }
    let raf;
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - p) ** 3; // desacelera no fim
      const current = Math.round(from + (target - from) * eased);
      fromRef.current = current;
      setValue(current);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);

  return value;
}
