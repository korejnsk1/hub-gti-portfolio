import { useEffect, useState, useRef } from "react";
import { X, Plus, Minus } from "lucide-react";

// ── Lightbox com zoom dinâmico e ajustável (100–200%) ─────────────────────────
const ZOOM_MIN = 100;
const ZOOM_MAX = 200;
const ZOOM_STEP = 10;

export default function Lightbox({ image, onClose }) {
  const [zoom, setZoom] = useState(ZOOM_MIN);
  const scrollRef = useRef(null);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === "Escape") onClose();
      else if (e.key === "+" || e.key === "=") setZoom((z) => Math.min(ZOOM_MAX, z + ZOOM_STEP));
      else if (e.key === "-" || e.key === "_") setZoom((z) => Math.max(ZOOM_MIN, z - ZOOM_STEP));
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // Listener nativo (não passivo) — o onWheel sintético do React é passivo por padrão,
  // então preventDefault() nele é ignorado e o scroll do navegador vaza por baixo do modal.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    function onWheel(e) {
      e.preventDefault();
      setZoom((z) => {
        const next = z + (e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP);
        return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next));
      });
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  if (!image) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <button
        onClick={onClose}
        className="absolute top-4 right-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition"
      >
        <X size={18} />
      </button>

      <div
        ref={scrollRef}
        className="max-h-[85vh] max-w-[95vw] overflow-auto rounded-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={image.url}
          alt={image.alt || ""}
          draggable={false}
          className="block max-h-[85vh] max-w-[95vw] object-contain select-none"
          style={{ transform: `scale(${zoom / 100})`, transformOrigin: "center center", transition: "transform 0.12s ease" }}
        />
      </div>

      {image.alt && (
        <div className="absolute bottom-16 left-1/2 -translate-x-1/2 text-xs text-white/60 truncate max-w-xs text-center">
          {image.alt}
        </div>
      )}

      <div
        className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-3 rounded-full bg-white/10 backdrop-blur px-4 py-2"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={() => setZoom((z) => Math.max(ZOOM_MIN, z - ZOOM_STEP))}
          disabled={zoom <= ZOOM_MIN}
          className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-30 transition"
          title="Diminuir zoom"
        >
          <Minus size={14} />
        </button>
        <input
          type="range"
          min={ZOOM_MIN}
          max={ZOOM_MAX}
          step={ZOOM_STEP}
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
          className="w-28 accent-brand-500"
        />
        <button
          onClick={() => setZoom((z) => Math.min(ZOOM_MAX, z + ZOOM_STEP))}
          disabled={zoom >= ZOOM_MAX}
          className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-30 transition"
          title="Aumentar zoom"
        >
          <Plus size={14} />
        </button>
        <span className="text-xs font-medium text-white/80 w-10 text-center tabular-nums">{zoom}%</span>
        {zoom !== ZOOM_MIN && (
          <button onClick={() => setZoom(ZOOM_MIN)} className="text-xs text-white/60 hover:text-white transition ml-1">
            Redefinir
          </button>
        )}
      </div>
    </div>
  );
}
