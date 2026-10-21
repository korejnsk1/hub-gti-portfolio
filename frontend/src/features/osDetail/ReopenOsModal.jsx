import { useState } from "react";
import { Spinner } from "../../components/ui";
import { RotateCcw } from "lucide-react";
import backdropClose from "../../lib/backdropClose";

// ── Reopen confirmation modal ─────────────────────────────────────────────────
export default function ReopenOsModal({ osNumber, onConfirm, onClose }) {
  const [note, setNote]       = useState("");
  const [saving, setSaving]   = useState(false);
  const [err, setErr]         = useState("");

  async function confirm() {
    setSaving(true);
    setErr("");
    try { await onConfirm(note); }
    catch (e) { setErr(e.response?.data?.error || "Erro ao reabrir OS"); }
    finally { setSaving(false); }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      {...backdropClose(onClose)}
    >
      <div className="card w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600">
            <RotateCcw size={20} />
          </span>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Reabrir OS</h3>
            <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">
              <span className="font-mono font-medium">{osNumber}</span> voltará para "Aberta".
            </p>
          </div>
        </div>

        <div>
          <label className="field-label">Motivo <span className="text-slate-400 font-normal">(opcional)</span></label>
          <textarea
            rows={2} value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Por que esta OS está sendo reaberta?..."
            className="field-input resize-none text-sm"
            autoFocus
          />
        </div>

        {err && <p className="text-sm text-red-600 dark:text-red-400">{err}</p>}

        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
          <button
            onClick={confirm} disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
          >
            {saving ? <Spinner className="h-4 w-4" /> : <RotateCcw size={14} />}
            Reabrir
          </button>
        </div>
      </div>
    </div>
  );
}
