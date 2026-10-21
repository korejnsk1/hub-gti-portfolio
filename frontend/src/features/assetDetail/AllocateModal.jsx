import { useState } from "react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import { SetorPicker, ResponsavelPicker } from "../../components/LocationPickers";
import { Check, History } from "lucide-react";
import { STATUS_LABEL, STATUS_OPTIONS } from "./constants";
import backdropClose from "../../lib/backdropClose";

// ── Modal de movimentação (nova alocação) ─────────────────────────────────────
export default function AllocateModal({ asset, onClose, onSaved }) {
  const [form, setForm] = useState({
    setor:       asset.setor       || "",
    responsavel: asset.responsavel || "",
    status:      asset.status,
    notes:       "",
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr]       = useState("");

  function set(k, v) { setForm((p) => ({ ...p, [k]: v })); }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true); setErr("");
    try {
      const res = await api.post(`/assets/${asset.id}/allocate`, {
        setor:       form.setor       || null,
        responsavel: form.responsavel || null,
        status:      form.status,
        notes:       form.notes       || null,
      });
      onSaved(res.data);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao registrar movimentação");
    } finally { setSaving(false); }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      {...backdropClose(onClose, { keep: true })}
    >
      <div className="card w-full max-w-md p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600">
            <History size={20} />
          </span>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Registrar Movimentação</h3>
            <p className="text-xs text-slate-500 dark:text-gray-400 font-mono">{[asset.tombo, asset.hostname].filter(Boolean).join(" · ")}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="field-label">Status</label>
            <select value={form.status} onChange={(e) => set("status", e.target.value)} className="field-input text-sm">
              {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </div>
          <SetorPicker label="Setor de destino" value={form.setor} onChange={(v) => set("setor", v)} />
          <ResponsavelPicker value={form.responsavel} onChange={(v) => set("responsavel", v)} />
          <div>
            <label className="field-label">Observação</label>
            <textarea rows={2} value={form.notes} onChange={(e) => set("notes", e.target.value)}
              placeholder="Motivo da movimentação, condições do equipamento..."
              className="field-input text-sm resize-none" />
          </div>

          {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}

          <div className="flex gap-2 justify-end pt-1">
            <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
            <button
              type="submit" disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
            >
              {saving ? <Spinner className="h-4 w-4" /> : <Check size={14} />}
              Registrar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
