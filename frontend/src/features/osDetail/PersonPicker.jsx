import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";

// Escolha de uma pessoa pelo nome (autorizador, destinatário do termo): busca com atraso, lista de
// resultados, e "Confirmar" só depois de escolher. `onSave(pessoa)` devolve algo verdadeiro se deu certo.

export default function PersonPicker({ onSave, onCancel, autoFocusLabel = "Buscar por nome..." }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!q.trim()) { setResults([]); setLoading(false); return undefined; }
    setLoading(true);
    const t = setTimeout(async () => {
      try { setResults((await api.get("/users/search", { params: { q, limit: 10 } })).data); } catch { /* sem resultados */ } finally { setLoading(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  async function confirm() {
    if (!selected) return;
    setSaving(true);
    const ok = await onSave(selected);
    setSaving(false);
    if (ok) onCancel();
  }

  return (
    <div className="space-y-2 pt-1">
      {selected ? (
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-gray-700 dark:bg-gray-800">
          <span className="text-sm text-slate-800 dark:text-gray-100">{selected.name}</span>
          <button type="button" onClick={() => setSelected(null)} aria-label="Trocar pessoa" className="text-slate-400 transition hover:text-red-500"><X size={14} /></button>
        </div>
      ) : (
        <div className="relative">
          <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder={autoFocusLabel} aria-label="Buscar pessoa" className="field-input text-sm" autoFocus />
          {loading && <div className="absolute right-2.5 top-1/2 -translate-y-1/2"><Spinner className="h-4 w-4" /></div>}
          {results.length > 0 && (
            <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900">
              {results.map((u) => (
                <button type="button" key={u.id} onClick={() => { setSelected(u); setQ(""); setResults([]); }} className="w-full px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-50 dark:text-gray-300 dark:hover:bg-gray-800">{u.name}</button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="flex-1 rounded-lg border border-slate-200 py-1.5 text-xs text-slate-600 transition hover:bg-slate-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800">Cancelar</button>
        <button type="button" onClick={confirm} disabled={!selected || saving} className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-brand-600 py-1.5 text-xs font-medium text-white transition hover:bg-brand-700 disabled:opacity-50">
          {saving ? <Spinner className="h-3.5 w-3.5 !text-white" /> : <Check size={13} />} Confirmar
        </button>
      </div>
    </div>
  );
}
