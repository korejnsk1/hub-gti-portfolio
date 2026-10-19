import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import { Edit2, Check, X, Plus, Trash2, Package } from "lucide-react";
import { fmtDate } from "./format";

// ── Itens do estoque de uma OS de Evento ────────────────────────────────────────
const ITEM_HISTORY_ACTION_LABEL = {
  ADDED:            "Adicionado",
  QUANTITY_CHANGED: "Quantidade alterada",
  REMOVED:          "Removido",
  RETURNED:         "Devolvido",
  NOT_RETURNED:     "Não devolvido",
};

export default function EventItemsCard({ os, canEdit, onUpdated }) {
  const [showPicker, setShowPicker]   = useState(false);
  const [search, setSearch]           = useState("");
  const [results, setResults]         = useState([]);
  const [searching, setSearching]     = useState(false);
  const [selected, setSelected]       = useState([]);
  const [adding, setAdding]           = useState(false);
  const [addErr, setAddErr]           = useState("");
  const [editingRowId, setEditingRowId] = useState(null);
  const [editQty, setEditQty]         = useState("");
  const [savingQty, setSavingQty]     = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState(null);
  const [removingId, setRemovingId]   = useState(null);
  const [cardErr, setCardErr]         = useState("");
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    if (!search.trim()) { setResults([]); setSearching(false); return; }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/inventory", { params: { search, status: "ATIVO", limit: 20 } });
        // Itens controlados por tombo/unidade não têm como ser selecionados aqui (esse
        // fluxo só baixa por quantidade, sem escolha de unidade) — backend rejeita, então
        // já tiramos da lista pra não levar a um erro no fim do fluxo.
        setResults((res.data.items ?? []).filter((it) => it.trackingMode !== "UNITS" && (it.quantity ?? 0) > 0));
      } catch {} finally { setSearching(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  function addSelected(item) {
    setSelected((prev) => [...prev, { itemId: item.id, itemName: item.name, unitMeasure: item.unitMeasure, available: item.quantity, quantity: 1 }]);
    setSearch(""); setResults([]);
  }
  function removeSelected(itemId) {
    setSelected((prev) => prev.filter((s) => s.itemId !== itemId));
  }
  function updateSelectedQty(itemId, value) {
    const qty = Math.max(1, Math.min(Number(value) || 1, selected.find((s) => s.itemId === itemId)?.available ?? 1));
    setSelected((prev) => prev.map((s) => (s.itemId === itemId ? { ...s, quantity: qty } : s)));
  }

  async function submitAdd() {
    setAdding(true); setAddErr("");
    try {
      const res = await api.post(`/work-orders/${os.id}/inventory-items`, {
        items: selected.map((s) => ({ itemId: s.itemId, quantity: s.quantity })),
      });
      onUpdated(res.data);
      setSelected([]); setSearch(""); setResults([]); setShowPicker(false);
    } catch (e) {
      setAddErr(e.response?.data?.error || "Erro ao vincular itens do estoque");
    } finally { setAdding(false); }
  }

  async function saveQty(rowId) {
    const qty = Number(editQty);
    if (!qty || qty < 1) return;
    setSavingQty(true); setCardErr("");
    try {
      const res = await api.patch(`/work-orders/${os.id}/inventory-items/${rowId}`, { quantity: qty });
      onUpdated(res.data);
      setEditingRowId(null);
    } catch (e) {
      setCardErr(e.response?.data?.error || "Erro ao atualizar quantidade");
    } finally { setSavingQty(false); }
  }

  async function removeRow(rowId) {
    setRemovingId(rowId); setCardErr("");
    try {
      const res = await api.delete(`/work-orders/${os.id}/inventory-items/${rowId}`);
      onUpdated(res.data);
    } catch (e) {
      setCardErr(e.response?.data?.error || "Erro ao remover item");
    } finally { setRemovingId(null); setConfirmRemoveId(null); }
  }

  const activeItems = (os.requestedItems ?? []).filter((r) => !r.removedAt);
  const history      = os.requestedItemsHistory ?? [];

  return (
    <div className="card p-5 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300 flex items-center gap-2">
          <Package size={14} className="text-brand-600" />
          Itens do Estoque
          {activeItems.length > 0 && <span className="text-xs font-normal text-slate-400">({activeItems.length})</span>}
        </h2>
        {canEdit && !showPicker && (
          <button onClick={() => setShowPicker(true)} className="flex items-center gap-1 text-xs text-brand-600 dark:text-brand-400 hover:underline">
            <Plus size={12} /> Adicionar item
          </button>
        )}
      </div>

      {showPicker && (
        <div className="rounded-xl border border-slate-200 dark:border-gray-700 p-3 space-y-2 bg-slate-50 dark:bg-gray-800/40">
          {selected.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {selected.map((s) => (
                <span key={s.itemId} className="inline-flex items-center gap-1.5 rounded-full bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-700 pl-2.5 pr-1.5 py-1 text-xs">
                  {s.itemName}
                  <input
                    type="number" min={1} max={s.available} value={s.quantity}
                    onChange={(e) => updateSelectedQty(s.itemId, e.target.value)}
                    className="w-12 rounded border border-slate-200 dark:border-gray-700 bg-transparent px-1 py-0.5 text-xs text-center"
                  />
                  <button type="button" onClick={() => removeSelected(s.itemId)} className="text-slate-400 hover:text-red-500 transition"><X size={12} /></button>
                </span>
              ))}
            </div>
          )}
          <div className="relative">
            <input
              type="text" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar item do estoque..." className="field-input text-sm"
            />
            {searching && <Spinner className="h-3.5 w-3.5 absolute right-2.5 top-2.5" />}
            {results.length > 0 && (
              <div className="absolute z-20 mt-1 w-full max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg">
                {results.filter((r) => !selected.some((s) => s.itemId === r.id)).map((r) => (
                  <button
                    key={r.id} type="button" onClick={() => addSelected(r)}
                    className="flex w-full items-center justify-between px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-gray-800 text-left transition"
                  >
                    <span className="text-slate-700 dark:text-gray-200">{r.name}</span>
                    <span className="text-xs text-slate-400 shrink-0 ml-2">{r.quantity} {r.unitMeasure} disp.</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {addErr && <p className="text-xs text-red-500 dark:text-red-400">{addErr}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => { setShowPicker(false); setSelected([]); setSearch(""); setResults([]); setAddErr(""); }}
              className="btn-secondary text-xs py-1.5 px-3"
            >
              Cancelar
            </button>
            <button
              type="button" onClick={submitAdd} disabled={selected.length === 0 || adding}
              className="btn-primary text-xs py-1.5 px-3 disabled:opacity-50 flex items-center gap-1.5"
            >
              {adding && <Spinner className="h-3.5 w-3.5" />} Confirmar itens
            </button>
          </div>
        </div>
      )}

      {cardErr && <p className="text-xs text-red-500 dark:text-red-400">{cardErr}</p>}

      {activeItems.length === 0 && !showPicker && (
        <p className="text-sm text-slate-400 dark:text-gray-500">Nenhum item do estoque vinculado a este evento.</p>
      )}

      {activeItems.length > 0 && (
        <div className="space-y-2">
          {activeItems.map((row) => (
            <div key={row.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-gray-700 px-3 py-2">
              <div className="min-w-0">
                <p className="text-sm text-slate-800 dark:text-gray-100 truncate">{row.inventoryItem?.name}</p>
                <p className="text-xs text-slate-400 dark:text-gray-500">
                  Adicionado por {row.addedBy?.name ?? "—"} · {fmtDate(row.createdAt)}
                </p>
                {row.returnedAt && (
                  <span className={`inline-flex mt-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    row.returned
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                      : "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300"
                  }`}>
                    {row.returned ? "Devolvido" : `Não devolvido${row.returnNote ? `: ${row.returnNote}` : ""}`}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {canEdit && !row.returnedAt && editingRowId === row.id ? (
                  <>
                    <input
                      type="number" min={1} value={editQty} onChange={(e) => setEditQty(e.target.value)}
                      className="w-16 field-input text-sm py-1"
                    />
                    <button onClick={() => saveQty(row.id)} disabled={savingQty} className="text-emerald-600 hover:text-emerald-700 transition disabled:opacity-50">
                      {savingQty ? <Spinner className="h-3.5 w-3.5" /> : <Check size={15} />}
                    </button>
                    <button onClick={() => setEditingRowId(null)} className="text-slate-400 hover:text-red-500 transition"><X size={15} /></button>
                  </>
                ) : (
                  <span className="text-sm font-medium text-slate-700 dark:text-gray-200">
                    {row.quantity} {row.inventoryItem?.unitMeasure}
                  </span>
                )}
                {canEdit && !row.returnedAt && editingRowId !== row.id && confirmRemoveId !== row.id && (
                  <>
                    <button
                      onClick={() => { setEditingRowId(row.id); setEditQty(String(row.quantity)); }}
                      title="Editar quantidade" className="text-slate-400 hover:text-brand-600 transition"
                    >
                      <Edit2 size={13} />
                    </button>
                    <button onClick={() => setConfirmRemoveId(row.id)} title="Remover" className="text-slate-400 hover:text-red-500 transition">
                      <Trash2 size={13} />
                    </button>
                  </>
                )}
                {confirmRemoveId === row.id && (
                  <>
                    <span className="text-xs text-slate-500 dark:text-gray-400">Remover?</span>
                    <button
                      onClick={() => removeRow(row.id)} disabled={removingId === row.id}
                      className="text-red-600 hover:text-red-700 transition disabled:opacity-50"
                    >
                      {removingId === row.id ? <Spinner className="h-3.5 w-3.5" /> : <Check size={15} />}
                    </button>
                    <button onClick={() => setConfirmRemoveId(null)} className="text-slate-400 hover:text-slate-600 transition"><X size={15} /></button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {history.length > 0 && (
        <div className="pt-1">
          <button onClick={() => setShowHistory((v) => !v)} className="text-xs text-slate-500 dark:text-gray-400 hover:underline">
            {showHistory ? "Ocultar histórico" : `Ver histórico (${history.length})`}
          </button>
          {showHistory && (
            <ul className="mt-2 space-y-1.5 text-xs text-slate-500 dark:text-gray-400 border-t border-slate-100 dark:border-gray-800 pt-2">
              {[...history].reverse().map((h) => (
                <li key={h.id}>
                  <span className="font-medium text-slate-700 dark:text-gray-300">{ITEM_HISTORY_ACTION_LABEL[h.action] ?? h.action}</span>
                  {" — "}{h.itemName}
                  {h.action === "QUANTITY_CHANGED" && ` (${h.previousQuantity ?? "—"} → ${h.quantity})`}
                  {h.note && ` — "${h.note}"`}
                  {" · "}{h.actor?.name ?? "—"} · {fmtDate(h.createdAt)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
