import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Spinner } from "../../components/ui";
import backdropClose from "../../lib/backdropClose";

// Recorte da foto de perfil: o usuário arrasta e dá zoom dentro de um quadro quadrado; o que
// aparece no círculo é o que vira avatar. Gera um JPEG 512×512 (o servidor ainda reduz para 256).

const VIEW = 256;   // lado do quadro de edição, em px
const OUT = 512;    // lado da imagem enviada
const MAX_ZOOM = 4;

export default function PhotoCropper({ file, onCancel, onSave }) {
  const [img, setImg] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const drag = useRef(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const el = new Image();
    el.onload = () => setImg(el);
    el.onerror = () => setError("Não foi possível abrir essa imagem.");
    el.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Menor escala que ainda cobre o quadro inteiro; o zoom parte dela
  const base = img ? Math.max(VIEW / img.naturalWidth, VIEW / img.naturalHeight) : 1;
  const scale = base * zoom;
  const w = img ? img.naturalWidth * scale : 0;
  const h = img ? img.naturalHeight * scale : 0;
  const clamp = (o, z = zoom) => {
    if (!img) return o;
    const s = base * z;
    const mx = Math.max(0, (img.naturalWidth * s - VIEW) / 2);
    const my = Math.max(0, (img.naturalHeight * s - VIEW) / 2);
    return { x: Math.min(mx, Math.max(-mx, o.x)), y: Math.min(my, Math.max(-my, o.y)) };
  };

  function onPointerDown(e) {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, start: offset };
  }
  function onPointerMove(e) {
    if (!drag.current) return;
    setOffset(clamp({ x: drag.current.start.x + e.clientX - drag.current.x, y: drag.current.start.y + e.clientY - drag.current.y }));
  }
  const endDrag = () => { drag.current = null; };

  function changeZoom(z) {
    setZoom(z);
    setOffset((o) => clamp(o, z));
  }

  async function save() {
    if (!img) return;
    setSaving(true);
    setError("");
    try {
      const canvas = document.createElement("canvas");
      canvas.width = OUT;
      canvas.height = OUT;
      const ctx = canvas.getContext("2d");
      const k = OUT / VIEW;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, OUT, OUT);
      ctx.drawImage(img, ((VIEW - w) / 2 + offset.x) * k, ((VIEW - h) / 2 + offset.y) * k, w * k, h * k);
      await onSave(canvas.toDataURL("image/jpeg", 0.9));
    } catch (e) {
      setError(e.response?.data?.error || e.message || "Não foi possível salvar a foto.");
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" {...backdropClose(onCancel, { disabled: saving, keep: true })}>
      <div className="card w-full max-w-sm space-y-4 p-5">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-slate-900 dark:text-gray-100">Ajustar foto</h3>
          <button type="button" onClick={onCancel} disabled={saving} aria-label="Fechar" className="text-slate-400 transition hover:text-slate-600 dark:hover:text-gray-200"><X size={18} /></button>
        </div>

        <div className="flex justify-center">
          <div
            data-testid="crop-area"
            className="relative cursor-grab touch-none select-none overflow-hidden rounded-xl bg-slate-100 active:cursor-grabbing dark:bg-gray-800"
            style={{ width: VIEW, height: VIEW }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            {img ? (
              <>
                <img
                  src={img.src}
                  alt="Pré-visualização"
                  draggable={false}
                  className="pointer-events-none absolute max-w-none"
                  style={{ width: w, height: h, left: (VIEW - w) / 2 + offset.x, top: (VIEW - h) / 2 + offset.y }}
                />
                {/* Máscara: escurece fora do círculo que vira o avatar */}
                <div className="pointer-events-none absolute inset-0 rounded-full ring-[999px] ring-black/45" style={{ margin: 8 }} />
              </>
            ) : (
              <div className="flex h-full items-center justify-center"><Spinner className="h-6 w-6" /></div>
            )}
          </div>
        </div>

        <label className="block text-xs text-slate-500 dark:text-gray-400">
          Zoom
          <input type="range" min="1" max={MAX_ZOOM} step="0.01" value={zoom} onChange={(e) => changeZoom(Number(e.target.value))} disabled={!img} className="mt-1 w-full accent-brand-600" />
        </label>
        <p className="text-[11px] text-slate-400 dark:text-gray-500">Arraste a imagem para enquadrar o rosto dentro do círculo.</p>
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} disabled={saving} className="btn-secondary px-4 py-2 text-sm">Cancelar</button>
          <button type="button" onClick={save} disabled={!img || saving} className="btn-primary px-4 py-2 text-sm disabled:opacity-50">
            {saving && <Spinner className="h-4 w-4 !text-white" />} Salvar foto
          </button>
        </div>
      </div>
    </div>
  );
}
