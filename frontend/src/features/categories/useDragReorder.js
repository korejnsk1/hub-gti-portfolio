import { useEffect, useState, useRef } from "react";

// ── Drag-to-reorder ───────────────────────────────────────────────────────────
export default function useDragReorder(items, onReorder) {
  const [drag, setDrag]   = useState(null);
  const dragRef  = useRef(null);
  const itemsRef = useRef(items);
  const listRef  = useRef(null);

  useEffect(() => { itemsRef.current = items; }, [items]);

  function startDrag(e, idx) {
    e.preventDefault();
    const container = listRef.current;
    if (!container) return;
    const itemEl = [...container.children][idx];
    if (!itemEl) return;
    const rect    = itemEl.getBoundingClientRect();
    const offsetY = e.clientY - rect.top;
    const clone   = itemEl.cloneNode(true);
    clone.style.cssText = [
      `position:fixed`, `left:${rect.left}px`, `top:${rect.top}px`,
      `width:${rect.width}px`, `margin:0`, `z-index:9999`, `pointer-events:none`,
      `opacity:0.93`, `transform:scale(1.025) rotate(0.5deg)`,
      `box-shadow:0 24px 48px -8px rgba(0,0,0,0.35),0 12px 24px -6px rgba(0,0,0,0.2)`,
      `transition:none`,
    ].join(';');
    document.body.appendChild(clone);
    dragRef.current = { fromIdx: idx, overIdx: idx };
    setDrag({ fromIdx: idx, overIdx: idx });
    function computeOver(clientY) {
      const children = [...container.children];
      let over = 0, bestDist = Infinity;
      children.forEach((el, i) => {
        const r = el.getBoundingClientRect();
        const dist = Math.abs(clientY - (r.top + r.height / 2));
        if (dist < bestDist) { bestDist = dist; over = i; }
      });
      return over;
    }
    function onMove(ev) {
      clone.style.top = (ev.clientY - offsetY) + 'px';
      const over = computeOver(ev.clientY);
      if (over !== dragRef.current?.overIdx) {
        dragRef.current = { ...dragRef.current, overIdx: over };
        setDrag({ ...dragRef.current });
      }
    }
    function onUp() {
      document.body.removeChild(clone);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const { fromIdx, overIdx } = dragRef.current || {};
      dragRef.current = null;
      setDrag(null);
      if (fromIdx != null && overIdx != null && fromIdx !== overIdx && onReorder) {
        const next = [...itemsRef.current];
        const [moved] = next.splice(fromIdx, 1);
        next.splice(overIdx, 0, moved);
        onReorder(next);
      }
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  return { listRef, startDrag, fromIdx: drag?.fromIdx ?? null, overIdx: drag?.overIdx ?? null };
}
