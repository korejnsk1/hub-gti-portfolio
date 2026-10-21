import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import { Check, X, Package } from "lucide-react";
import backdropClose from "../../lib/backdropClose";

// ── Vincular ao Estoque ────────────────────────────────────────────────────────
// Um ativo do Parqueamento pode virar um item buscável no Estoque (ex: pra ser
// vinculado a uma OS de Evento) de duas formas: vinculando a um InventoryItem já
// existente, ou criando um novo (1 unidade, nomeado como o ativo). Antes, só dava pra
// fazer isso na hora do cadastro em lote (availableInStock em AssetsPage.jsx) — este
// modal cobre o caso de um ativo que já existe.
export default function LinkInventoryModal({ asset, onClose, onSaved }) {
  const [mode, setMode]         = useState("existing");
  const [search, setSearch]     = useState("");
  const [results, setResults]   = useState([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState(null);
  const [saving, setSaving]     = useState(false);
  const [err, setErr]           = useState("");

  useEffect(() => {
    if (mode !== "existing" || !search.trim()) { setResults([]); return; }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/inventory", { params: { search, status: "ATIVO", limit: 20 } });
        setResults(res.data.items ?? []);
      } catch {} finally { setSearching(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [search, mode]);

  async function linkExisting() {
    if (!selected) return;
    setSaving(true); setErr("");
    try {
      const res = await api.patch(`/assets/${asset.id}`, { inventoryItemId: selected.id });
      onSaved(res.data);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao vincular ao item de estoque");
    } finally { setSaving(false); }
  }

  async function createNew() {
    setSaving(true); setErr("");
    try {
      const res = await api.post(`/assets/${asset.id}/inventory-item`);
      onSaved(res.data);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao disponibilizar no estoque");
    } finally { setSaving(false); }
  }

  const suggestedName = asset.hostname || asset.subcategory?.name || asset.tombo || `Ativo #${asset.id}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      {...backdropClose(onClose)}
    >
      <div className="card w-full max-w-md p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600">
            <Package size={20} />
          </span>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Vincular ao Estoque</h3>
            <p className="text-xs text-slate-500 dark:text-gray-400 font-mono">{[asset.tombo, asset.hostname].filter(Boolean).join(" · ")}</p>
          </div>
        </div>

        <div className="flex rounded-lg border border-slate-200 dark:border-gray-700 p-0.5 text-xs">
          <button
            type="button" onClick={() => { setMode("existing"); setErr(""); }}
            className={`flex-1 rounded-md py-1.5 font-medium transition ${mode === "existing" ? "bg-brand-600 text-white" : "text-slate-500 dark:text-gray-400"}`}
          >
            Item já existente
          </button>
          <button
            type="button" onClick={() => { setMode("new"); setErr(""); }}
            className={`flex-1 rounded-md py-1.5 font-medium transition ${mode === "new" ? "bg-brand-600 text-white" : "text-slate-500 dark:text-gray-400"}`}
          >
            Criar novo item
          </button>
        </div>

        {mode === "existing" ? (
          <div className="space-y-2">
            {selected ? (
              <div className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-gray-700 px-3 py-2 text-sm">
                <span className="text-slate-700 dark:text-gray-200">{selected.name}</span>
                <button type="button" onClick={() => setSelected(null)} className="text-slate-400 hover:text-red-500 transition"><X size={14} /></button>
              </div>
            ) : (
              <div className="relative">
                <input
                  type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar item do estoque..." className="field-input text-sm"
                />
                {searching && <Spinner className="h-3.5 w-3.5 absolute right-2.5 top-2.5" />}
                {results.length > 0 && (
                  <div className="absolute z-20 mt-1 w-full max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg">
                    {results.map((r) => (
                      <button
                        key={r.id} type="button" onClick={() => { setSelected(r); setSearch(""); setResults([]); }}
                        className="flex w-full items-center justify-between px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-gray-800 text-left transition"
                      >
                        <span className="text-slate-700 dark:text-gray-200">{r.name}</span>
                        <span className="text-xs text-slate-400 shrink-0 ml-2">{r.quantity} {r.unitMeasure}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-slate-600 dark:text-gray-300">
            Cria um novo item de estoque chamado <span className="font-medium">"{suggestedName}"</span>, com 1 unidade,
            vinculado a este ativo — assim ele passa a poder ser encontrado pelo nome ao buscar itens do estoque
            (ex: ao vincular itens a uma OS de Evento).
          </p>
        )}

        {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}

        <div className="flex gap-2 justify-end pt-1">
          <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
          <button
            type="button" onClick={mode === "existing" ? linkExisting : createNew}
            disabled={saving || (mode === "existing" && !selected)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
          >
            {saving ? <Spinner className="h-4 w-4" /> : <Check size={14} />}
            {mode === "existing" ? "Vincular" : "Disponibilizar"}
          </button>
        </div>
      </div>
    </div>
  );
}
