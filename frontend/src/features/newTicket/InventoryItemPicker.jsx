import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import { Package, X as XIcon } from "lucide-react";

// ── Seletor de item de inventário (busca + quantidade desejada) ──────────────
// Com `allowedItems` (itens pré-definidos na subcategoria) o solicitante só escolhe entre
// eles; sem, busca livremente no inventário solicitável.
export default function InventoryItemPicker({ value, onChange, allowedItems = [] }) {
  const [search,  setSearch]  = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!search.trim()) { setResults([]); setLoading(false); return; }
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/inventory/search-lite", { params: { q: search, limit: 10 } });
        setResults(res.data ?? []);
      } catch {} finally { setLoading(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  // Um chamado pode pedir vários itens: o valor é uma lista. Chamados antigos gravaram um
  // único objeto, então normalizamos aqui para os dois formatos conviverem.
  const items = Array.isArray(value) ? value : (value?.itemId ? [value] : []);

  function addItem(item) {
    setSearch("");
    setResults([]);
    if (items.some((i) => i.itemId === item.id)) return;
    onChange([...items, { __type: "inventory_item", itemId: item.id, itemName: item.name, unitMeasure: item.unitMeasure, quantity: 1 }]);
  }

  // Um único item pré-definido já vem selecionado — o solicitante só informa a quantidade.
  const singleAllowed = allowedItems.length === 1 ? allowedItems[0] : null;
  useEffect(() => {
    if (singleAllowed && items.length === 0) addItem(singleAllowed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [singleAllowed?.id]);

  function updateItem(itemId, patch) {
    onChange(items.map((i) => (i.itemId === itemId ? { ...i, ...patch } : i)));
  }

  function removeItem(itemId) {
    const rest = items.filter((i) => i.itemId !== itemId);
    onChange(rest.length > 0 ? rest : null);
  }

  return (
    <div className="space-y-2">
      {items.map((it) => (
        <div key={it.itemId} className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Package size={13} className="text-brand-500 shrink-0" />
            <span className="text-sm font-medium text-slate-800 dark:text-gray-100 truncate">{it.itemName}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              type="number"
              min="1"
              className="field-input w-20 py-1 text-sm"
              value={it.quantity ?? 1}
              onChange={(e) => updateItem(it.itemId, { quantity: Number(e.target.value) || 1 })}
            />
            <span className="text-xs text-slate-400 dark:text-gray-500">{it.unitMeasure}</span>
            {!singleAllowed && (
              <button type="button" onClick={() => removeItem(it.itemId)} className="text-slate-400 hover:text-red-500 transition">
                <XIcon size={14} />
              </button>
            )}
          </div>
        </div>
      ))}

      {allowedItems.length > 1 && allowedItems.some((a) => !items.some((i) => i.itemId === a.id)) && (
        <select
          className="field-input"
          value=""
          onChange={(e) => {
            const item = allowedItems.find((a) => String(a.id) === e.target.value);
            if (item) addItem(item);
          }}
        >
          <option value="">{items.length > 0 ? "Adicionar outro item..." : "Selecione o item..."}</option>
          {allowedItems.filter((a) => !items.some((i) => i.itemId === a.id)).map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
      )}

      {allowedItems.length === 0 && (
      <div className="relative">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={items.length > 0 ? "Adicionar outro item..." : "Buscar item do inventário..."}
          className="field-input pr-8"
        />
        {loading && (
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
            <Spinner className="h-4 w-4" />
          </div>
        )}
        {results.length > 0 && (
          <div className="absolute z-20 left-0 right-0 top-full mt-1 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg max-h-48 overflow-y-auto">
            {results.map((item) => {
              const alreadyAdded = items.some((i) => i.itemId === item.id);
              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => addItem(item)}
                  disabled={alreadyAdded}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 transition disabled:opacity-50 disabled:hover:bg-transparent flex items-center justify-between gap-2"
                >
                  <span className="text-sm text-slate-700 dark:text-gray-300">{item.name}</span>
                  {alreadyAdded && <span className="text-xs text-slate-400 dark:text-gray-500 shrink-0">já adicionado</span>}
                </button>
              );
            })}
          </div>
        )}
        {!loading && search.trim() && results.length === 0 && (
          <p className="mt-1.5 text-xs text-slate-400 dark:text-gray-500">Nenhum item encontrado.</p>
        )}
      </div>
      )}
    </div>
  );
}
