import { useState } from "react";
import { Spinner } from "../../components/ui";
import { X, ImageIcon } from "lucide-react";
import { TRANSITION_CONFIG } from "./constants";
import backdropClose from "../../lib/backdropClose";

// ── Transition modal ──────────────────────────────────────────────────────────
export default function TransitionModal({ toStatus, onConfirm, onClose, initialProblema = "", initialSolucao = "", requiresDeliveryPhoto = false }) {
  const [note, setNote]           = useState("");
  const [relatorio, setRelatorio] = useState("");
  const [problema, setProblema]   = useState(initialProblema);
  const [solucao, setSolucao]     = useState(initialSolucao);
  const [deliveryPhoto, setDeliveryPhoto] = useState("");
  const [photoErr, setPhotoErr]   = useState("");
  const [saving, setSaving]       = useState(false);
  const [err, setErr]             = useState("");
  const isConcluida = toStatus === "CONCLUIDA";

  function handlePhotoFile(e, setPhoto) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setPhotoErr("Imagem muito grande. Máximo 5 MB.");
      return;
    }
    setPhotoErr("");
    const reader = new FileReader();
    reader.onload = (ev) => setPhoto(ev.target.result);
    reader.readAsDataURL(file);
  }

  async function confirm() {
    if (requiresDeliveryPhoto && !deliveryPhoto) {
      setErr("Anexe uma foto da entrega do equipamento para concluir esta OS.");
      return;
    }
    setErr("");
    setSaving(true);
    try {
      await onConfirm({
        toStatus,
        note:      note     || null,
        relatorio: relatorio || null,
        problema:  problema  || null,
        solucao:   solucao   || null,
        deliveryPhoto: requiresDeliveryPhoto ? deliveryPhoto : undefined,
      });
    } finally { setSaving(false); }
  }

  const cfg  = TRANSITION_CONFIG[toStatus];
  const Icon = cfg?.icon;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      {...backdropClose(onClose, { keep: true })}
    >
      <div className="card w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            toStatus === "CANCELADA" ? "bg-red-100 dark:bg-red-900/40 text-red-600" : "bg-brand-100 dark:bg-brand-900/40 text-brand-600"
          }`}>
            {Icon && <Icon size={20} />}
          </span>
          <h3 className="font-semibold text-slate-900 dark:text-gray-100">{cfg?.label} OS</h3>
        </div>

        {isConcluida && (
          <>
            <div>
              <label className="field-label">Problema identificado</label>
              <textarea
                rows={2} value={problema}
                onChange={(e) => setProblema(e.target.value)}
                placeholder="Qual foi o problema encontrado?..."
                className="field-input resize-none text-sm"
              />
            </div>
            <div>
              <label className="field-label">Solução aplicada</label>
              <textarea
                rows={2} value={solucao}
                onChange={(e) => setSolucao(e.target.value)}
                placeholder="O que foi feito para resolver?..."
                className="field-input resize-none text-sm"
              />
            </div>
            <div>
              <label className="field-label">Relatório de conclusão <span className="text-slate-400 font-normal">(opcional)</span></label>
              <textarea
                rows={2} value={relatorio}
                onChange={(e) => setRelatorio(e.target.value)}
                placeholder="Observações adicionais..."
                className="field-input resize-none text-sm"
              />
            </div>
            {requiresDeliveryPhoto && (
              <div>
                <label className="field-label">Foto da entrega do equipamento *</label>
                {deliveryPhoto ? (
                  <div className="relative inline-block">
                    <img src={deliveryPhoto} alt="Foto da entrega" className="max-h-40 rounded-lg border border-slate-200 dark:border-gray-700 object-contain" />
                    <button
                      type="button"
                      onClick={() => setDeliveryPhoto("")}
                      className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition"
                      title="Remover foto"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 dark:border-gray-700 py-4 cursor-pointer hover:border-brand-400 dark:hover:border-brand-600 transition text-slate-400 dark:text-gray-500">
                    <ImageIcon size={18} />
                    <span className="text-xs">Selecionar foto do equipamento entregue</span>
                    <input type="file" accept="image/*" className="sr-only" onChange={(e) => handlePhotoFile(e, setDeliveryPhoto)} />
                  </label>
                )}
                {photoErr && <p className="text-xs text-red-500 dark:text-red-400 mt-1">{photoErr}</p>}
              </div>
            )}
          </>
        )}

        <div>
          <label className="field-label">Observação {isConcluida ? "(histórico)" : ""}</label>
          <textarea
            rows={2} value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Observação para o histórico..."
            className="field-input resize-none text-sm"
          />
        </div>

        {err && <p className="text-sm text-red-600 dark:text-red-400">{err}</p>}

        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
          <button
            onClick={confirm} disabled={saving}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-60 ${cfg?.cls}`}
          >
            {saving ? <Spinner className="h-4 w-4" /> : Icon && <Icon size={14} />}
            {cfg?.label === "Cancelar" ? "Cancelar OS" : cfg?.label}
          </button>
        </div>
      </div>
    </div>
  );
}
