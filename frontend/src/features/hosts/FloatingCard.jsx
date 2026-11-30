import { useLayoutEffect, useRef, useState } from "react";
import { Overlay } from "./NetworkMap";

const EDGE = 12;
const TOP = 64; // abaixo da barra flutuante do topo
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

// Cartão sobre o mapa. Com `anchor` (ponto na tela) abre ao lado dele e o acompanha quando o mapa
// se move; sem `anchor` fica preso no canto direito. Em tela estreita vira uma folha no pé do mapa.
export default function FloatingCard({ anchor, offset = 0, container, label, children }) {
  const ref = useRef(null);
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const h = (ref.current?.offsetHeight ?? 0) + 40; // + o p-5 do cartão
    if (h !== height) setHeight(h);
  });

  const width = Math.min(360, container.width - EDGE * 2);
  let style;
  if (container.width < 760) {
    style = { left: EDGE, right: EDGE, bottom: EDGE, maxHeight: Math.round(container.height * 0.62) };
  } else if (!anchor) {
    style = { right: EDGE, top: TOP, width, maxHeight: container.height - TOP - EDGE };
  } else {
    const maxHeight = container.height - TOP - EDGE;
    const h = Math.min(height || 320, maxHeight);
    let left = anchor.x + offset;
    if (left + width > container.width - EDGE) left = anchor.x - offset - width;
    style = {
      left: clamp(left, EDGE, container.width - width - EDGE),
      top: clamp(anchor.y - h / 2, TOP, container.height - h - EDGE),
      width,
      maxHeight,
    };
  }

  return (
    <Overlay
      role="dialog"
      aria-label={label}
      className="z-30 cursor-auto select-text overflow-y-auto overscroll-contain rounded-2xl bg-white p-5 shadow-2xl ring-1 ring-slate-200 motion-pop dark:bg-gray-900 dark:ring-gray-700"
      style={style}
    >
      <div ref={ref}>{children}</div>
    </Overlay>
  );
}
