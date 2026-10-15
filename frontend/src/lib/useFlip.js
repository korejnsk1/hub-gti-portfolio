import { useLayoutEffect, useRef } from "react";

// Animação FLIP: quando os filhos de um contêiner mudam de lugar (um painel abre e a grade se
// reorganiza, um filtro tira cartões…), cada um desliza da posição antiga até a nova em vez de
// "pular". As posições são medidas em relação ao contêiner, então rolar a página não atrapalha.
// `key` é o que dispara a animação (ex.: "painel aberto + filtros"); sem mudança de `key`, só se
// atualiza a medição.

const EASE = "cubic-bezier(.22, 1, .36, 1)";

export default function useFlip(ref, key, { duration = 320 } = {}) {
  const prev = useRef(new Map());
  const lastKey = useRef(key);

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const origin = box.getBoundingClientRect();
    const kids = [...box.children];
    const next = new Map(kids.map((k) => { const r = k.getBoundingClientRect(); return [k, { x: r.left - origin.left, y: r.top - origin.top }]; }));

    const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (lastKey.current !== key && !reduce && prev.current.size) {
      const vh = window.innerHeight;
      for (const k of kids) {
        const a = prev.current.get(k);
        const b = next.get(k);
        if (!a || typeof k.animate !== "function") continue;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
        // Só vale a pena animar o que aparece na tela
        const r = k.getBoundingClientRect();
        if (r.bottom < -80 || r.top > vh + 80) continue;
        k.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration, easing: EASE });
      }
    }
    lastKey.current = key;
    prev.current = next;
  });
}
