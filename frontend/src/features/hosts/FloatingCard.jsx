import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Overlay } from "./NetworkMap";

const EDGE = 12;
const TOP = 64; // abaixo da barra flutuante do topo
const HANDLE = 22;
const KEY_STEP = 24;
const MIN_VISIBLE = 180;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

// Cartão sobre o mapa. Com `anchor` (ponto na tela) abre ao lado dele e o acompanha quando o mapa
// se move; sem `anchor` fica preso no canto direito. Arrastado pelos três pontinhos do topo, fica
// onde foi solto (sempre dentro do mapa) até um duplo clique na alça ou até `resetKey` mudar (outro
// computador). Em tela estreita vira uma folha no pé do mapa, sem arrastar.
export default function FloatingCard({ anchor, offset = 0, container, label, resetKey, children }) {
  const ref = useRef(null);
  const [height, setHeight] = useState(0);
  const [moved, setMoved] = useState(null);
  const [dragging, setDragging] = useState(false);
  const drag = useRef(null);

  useLayoutEffect(() => {
    const h = (ref.current?.offsetHeight ?? 0) + HANDLE + 20; // + alça e o pb-5
    if (h !== height) setHeight(h);
  });

  useEffect(() => { setMoved(null); }, [resetKey]);

  const compact = container.width < 760;
  const width = Math.min(360, container.width - EDGE * 2);
  const h = Math.min(height || 320, container.height - EDGE * 2);

  // Onde o cartão ficaria sozinho: ao lado do ponto, ou preso no canto direito
  let auto;
  if (!anchor) {
    auto = { left: container.width - width - EDGE, top: TOP };
  } else {
    let left = anchor.x + offset;
    if (left + width > container.width - EDGE) left = anchor.x - offset - width;
    auto = { left, top: anchor.y - h / 2 };
  }
  // Arrastado, pode descer além da altura dele: encolhe e o conteúdo rola, sempre com um pedaço à vista
  const minTop = moved ? EDGE : TOP;
  const pos = moved ?? auto;
  const left = clamp(pos.left, EDGE, container.width - width - EDGE);
  const top = clamp(pos.top, minTop, Math.max(minTop, container.height - (moved ? Math.min(h, MIN_VISIBLE) : h) - EDGE));

  const style = compact
    ? { left: EDGE, right: EDGE, bottom: EDGE, maxHeight: Math.round(container.height * 0.62) }
    : { left, top, width, maxHeight: container.height - top - EDGE };

  const startDrag = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, left, top };
    setDragging(true);
  };
  const moveDrag = (e) => {
    const d = drag.current;
    if (!d) return;
    setMoved({ left: d.left + e.clientX - d.x, top: d.top + e.clientY - d.y });
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };
  const onKey = (e) => {
    const step = { ArrowLeft: [-KEY_STEP, 0], ArrowRight: [KEY_STEP, 0], ArrowUp: [0, -KEY_STEP], ArrowDown: [0, KEY_STEP] }[e.key];
    if (step) {
      e.preventDefault();
      setMoved({ left: left + step[0], top: top + step[1] });
    } else if (e.key === "Home") {
      e.preventDefault();
      setMoved(null);
    }
  };

  return (
    <Overlay
      role="dialog"
      aria-label={label}
      className={`z-30 flex cursor-auto select-text flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200 dark:bg-gray-900 dark:ring-gray-700 motion-pop ${dragging ? "select-none ring-brand-300 dark:ring-brand-700" : ""}`}
      style={style}
    >
      {compact ? (
        <div className="h-3 shrink-0" />
      ) : (
        <div
          role="button"
          tabIndex={0}
          aria-label="Mover a janela (arraste ou use as setas; duplo clique ou Home volta ao lugar)"
          title="Arraste para mover · duplo clique volta ao lugar"
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onDoubleClick={() => setMoved(null)}
          onKeyDown={onKey}
          style={{ height: HANDLE }}
          className={`group flex shrink-0 touch-none items-center justify-center outline-none focus-visible:bg-brand-50 dark:focus-visible:bg-brand-900/30 ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
        >
          <span className="flex items-center gap-1 rounded-full px-2 py-1 transition group-hover:bg-slate-100 dark:group-hover:bg-white/10">
            {[0, 1, 2].map((i) => (
              <span key={i} className={`h-1.5 w-1.5 rounded-full transition ${dragging ? "bg-brand-500" : "bg-slate-300 group-hover:bg-slate-400 dark:bg-gray-600 dark:group-hover:bg-gray-500"}`} />
            ))}
          </span>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">
        <div ref={ref}>{children}</div>
      </div>
    </Overlay>
  );
}
