import { useState } from "react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import { X, ImageIcon, PackageCheck } from "lucide-react";

// ── Devolução de itens de uma OS de Evento ──────────────────────────────────────
export default function ReturnItemsModal({ os, activeRows, onClose, onConfirmed }) {
  const [resolutions, setResolutions] = useState(() =>
    Object.fromEntries(activeRows.map((r) => [r.id, { returned: true, note: "" }])),
  );
  const [photos, setPhotos]     = useState([]);
  const [photoErr, setPhotoErr] = useState("");
  const [saving, setSaving]     = useState(false);
  const [err, setErr]           = useState("");

  function toggle(rowId) {
    setResolutions((prev) => ({ ...prev, [rowId]: { ...prev[rowId], returned: !prev[rowId].returned } }));
  }
  function setNote(rowId, note) {
    setResolutions((prev) => ({ ...prev, [rowId]: { ...prev[rowId], note } }));
  }
  function handlePhotoFile(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (photos.length >= 5) { setPhotoErr("Máximo de 5 fotos."); return; }
    if (file.size > 5 * 1024 * 1024) { setPhotoErr("Imagem muito grande. Máximo 5 MB."); return; }
    setPhotoErr("");
    const reader = new FileReader();
    reader.onload = (ev) => setPhotos((p) => [...p, ev.target.result]);
    reader.readAsDataURL(file);
  }

  async function confirm() {
    setErr("");
    for (const row of activeRows) {
      if (!resolutions[row.id].returned && !resolutions[row.id].note.trim()) {
        setErr(`Informe uma observação para "${row.inventoryItem?.name}" (não devolvido).`);
        return;
      }
    }
    if (photos.length === 0) { setErr("Anexe ao menos uma foto dos itens devolvidos."); return; }
    setSaving(true);
    try {
      const res = await api.post(`/work-orders/${os.id}/inventory-items/return`, {
        resolutions: activeRows.map((row) => ({
          rowId:    row.id,
          returned: resolutions[row.id].returned,
          note:     resolutions[row.id].note.trim() || undefined,
        })),
        photos,
      });
      onConfirmed(res.data);
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao registrar devolução");
    } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="card w-full max-w-lg p-6 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600 dark:text-brand-400">
              <PackageCheck size={20} />
            </span>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-gray-100">Devolução de Itens do Evento</h3>
              <p className="text-xs text-slate-500 dark:text-gray-400">OS {os.osNumber}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-red-500 transition shrink-0"><X size={18} /></button>
        </div>

        <div className="space-y-2">
          {activeRows.map((row) => {
            const resolution = resolutions[row.id];
            return (
              <div key={row.id} className="rounded-xl border border-slate-200 dark:border-gray-700 p-3 space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={resolution.returned} onChange={() => toggle(row.id)} className="h-4 w-4 rounded" />
                  <span className="text-sm text-slate-800 dark:text-gray-100">
                    {row.inventoryItem?.name} <span className="text-slate-400">({row.quantity} {row.inventoryItem?.unitMeasure})</span>
                  </span>
                </label>
                {!resolution.returned && (
                  <input
                    type="text" placeholder="Observação (obrigatória) — ex: extraviado, danificado..."
                    value={resolution.note} onChange={(e) => setNote(row.id, e.target.value)}
                    className="field-input text-xs"
                  />
                )}
              </div>
            );
          })}
        </div>

        <div>
          <label className="field-label">
            Fotos dos itens devolvidos * <span className="ml-1 text-xs font-normal text-slate-400">({photos.length}/5)</span>
          </label>
          <div className="flex flex-wrap gap-2">
            {photos.map((src, i) => (
              <div key={i} className="relative">
                <img src={src} alt={`Foto ${i + 1}`} className="h-20 w-20 rounded-lg border border-slate-200 dark:border-gray-700 object-cover" />
                <button
                  type="button" onClick={() => setPhotos((p) => p.filter((_, idx) => idx !== i))}
                  className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition"
                >
                  <X size={11} />
                </button>
              </div>
            ))}
            {photos.length < 5 && (
              <label className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-200 dark:border-gray-700 cursor-pointer hover:border-brand-400 dark:hover:border-brand-600 transition text-slate-400 dark:text-gray-500">
                <ImageIcon size={16} />
                <span className="text-[10px]">Adicionar</span>
                <input type="file" accept="image/*" className="sr-only" onChange={handlePhotoFile} />
              </label>
            )}
          </div>
          {photoErr && <p className="text-xs text-red-500 dark:text-red-400 mt-1">{photoErr}</p>}
        </div>

        {err && <p className="text-sm text-red-600 dark:text-red-400">{err}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
          <button
            type="button" onClick={confirm} disabled={saving}
            className="btn-primary text-sm py-2 px-4 flex items-center gap-1.5 disabled:opacity-50"
          >
            {saving && <Spinner className="h-4 w-4" />} Registrar Devolução
          </button>
        </div>
      </div>
    </div>
  );
}
