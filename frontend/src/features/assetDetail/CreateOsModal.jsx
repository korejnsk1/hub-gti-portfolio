import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import { Plus, ClipboardList } from "lucide-react";
import OsImageField from "../newTicket/OsImageField";
import backdropClose from "../../lib/backdropClose";

// ── Modal criar OS para este ativo ────────────────────────────────────────────
export default function CreateOsModal({ asset, types, onClose, onCreate }) {
  const [tipoId,   setTipoId]   = useState(types[0]?.id ?? "");
  const [formData, setFormData] = useState({});
  const [unitId,   setUnitId]   = useState("");
  const [units,    setUnits]    = useState([]);
  const [saving,   setSaving]   = useState(false);
  const [err,      setErr]      = useState("");

  useEffect(() => {
    api.get("/units").then((r) => setUnits(r.data)).catch(() => {});
  }, []);

  const selectedType = types.find((t) => t.id === Number(tipoId));
  const fields = selectedType?.fields ?? [];

  function setField(k, v) { setFormData((p) => ({ ...p, [k]: v })); }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true); setErr("");
    try {
      const res = await api.post("/work-orders", {
        tipoId:  Number(tipoId),
        formData,
        unitId:   unitId ? Number(unitId) : null,
        assetIds: [asset.id],
      });
      onCreate(res.data);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao criar OS");
    } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      {...backdropClose(onClose, { keep: true })}>
      <div className="card w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600">
            <ClipboardList size={20} />
          </span>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Nova OS para este ativo</h3>
            <p className="text-xs text-slate-500 dark:text-gray-400 font-mono">{[asset.tombo, asset.hostname].filter(Boolean).join(" · ")}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="field-label">Tipo *</label>
              <select value={tipoId} onChange={(e) => { setTipoId(e.target.value); setFormData({}); }}
                className="field-input" required>
                {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div>
              <label className="field-label">Núcleo responsável</label>
              <select value={unitId} onChange={(e) => setUnitId(e.target.value)} className="field-input">
                <option value="">A definir</option>
                {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </div>
          </div>

          {fields.map((field) => {
            const cls = "field-input text-sm";
            const val = formData[field.key] ?? "";
            if (field.type === "textarea") return (
              <div key={field.key}>
                <label className="field-label">{field.label}{field.required && " *"}</label>
                <textarea rows={3} value={val} onChange={(e) => setField(field.key, e.target.value)}
                  required={field.required} className={`${cls} resize-none`} />
              </div>
            );
            if (field.type === "select") return (
              <div key={field.key}>
                <label className="field-label">{field.label}{field.required && " *"}</label>
                <select value={val} onChange={(e) => setField(field.key, e.target.value)} required={field.required} className={cls}>
                  <option value="">Selecione...</option>
                  {(field.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
            );
            if (field.type === "multiselect") {
              if (!field.options || field.options.length === 0) return (
                <div key={field.key}>
                  <label className="field-label">{field.label}{field.required && " *"}</label>
                  <p className="text-xs text-slate-400 dark:text-gray-500 italic">Nenhuma opção configurada para este campo.</p>
                </div>
              );
              const arr = Array.isArray(val) ? val : [];
              return (
                <div key={field.key}>
                  <label className="field-label">{field.label}{field.required && " *"}</label>
                  <div className="flex flex-col gap-1.5">
                    {field.options.map((opt) => {
                      const checked = arr.includes(opt);
                      return (
                        <label key={opt} className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm cursor-pointer transition ${
                          checked
                            ? "border-brand-400 dark:border-brand-600 bg-brand-50 dark:bg-brand-900/20 text-brand-700 dark:text-brand-300"
                            : "border-slate-200 dark:border-gray-700 text-slate-600 dark:text-gray-300"
                        }`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => setField(field.key, checked ? arr.filter((o) => o !== opt) : [...arr, opt])}
                            className="h-3.5 w-3.5 rounded"
                          />
                          {opt}
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            }
            if (field.type === "image") return (
              <OsImageField
                key={field.key}
                label={field.label}
                required={field.required}
                value={val}
                onChange={(v) => setField(field.key, v)}
              />
            );
            if (field.type === "checkbox") return (
              <div key={field.key} className="flex items-center gap-2 pt-1">
                <input type="checkbox" checked={!!val} onChange={(e) => setField(field.key, e.target.checked)} className="h-4 w-4 rounded" />
                <label className="text-sm text-slate-700 dark:text-gray-300">{field.label}</label>
              </div>
            );
            const inputType = field.type === "datetime" ? "datetime-local" : field.type === "date" ? "date" : field.type === "number" ? "number" : "text";
            return (
              <div key={field.key}>
                <label className="field-label">{field.label}{field.required && " *"}</label>
                <input type={inputType} value={val} onChange={(e) => setField(field.key, e.target.value)}
                  required={field.required} className={cls} />
              </div>
            );
          })}

          {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}

          <div className="flex gap-2 justify-end pt-1">
            <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
            <button type="submit" disabled={saving || !tipoId}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60">
              {saving ? <Spinner className="h-4 w-4" /> : <Plus size={14} />}
              Criar OS
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
