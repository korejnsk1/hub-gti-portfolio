import { useEffect, useState } from "react";
import { X, GripHorizontal, Package } from "lucide-react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import { CUSTOM_FIELD_TYPES } from "./constants";

// ── Custom field row (construtor de campos) ───────────────────────────────────
export function CustomFieldRow({ field, onChange, onRemove, isDragging, onGripPointerDown }) {
  const [optionsText, setOptionsText] = useState((field.options || []).join("\n"));

  function slugify(str) {
    return str.toLowerCase()
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")
      || `campo_${Date.now()}`;
  }

  return (
    <div className={`rounded-xl border border-slate-200 dark:border-gray-700 p-3 space-y-2.5 bg-white dark:bg-gray-900 transition-opacity ${isDragging ? "opacity-30" : ""}`}>
      <div className="flex items-center gap-2">
        <div
          onPointerDown={onGripPointerDown}
          className="flex h-6 w-5 items-center justify-center cursor-grab active:cursor-grabbing touch-none text-slate-300 hover:text-slate-500 dark:text-gray-600 dark:hover:text-gray-400 shrink-0"
          title="Arrastar para reordenar"
        >
          <GripHorizontal size={13} />
        </div>
        <input
          className="field-input flex-1 text-sm py-1.5"
          placeholder="Label do campo *"
          value={field.label}
          onChange={(e) => {
            const label = e.target.value;
            onChange({ ...field, label, key: slugify(label) });
          }}
        />
        <select
          className="field-input w-36 text-sm py-1.5 shrink-0"
          value={field.type}
          onChange={(e) => {
            setOptionsText("");
            onChange({ ...field, type: e.target.value, options: [], inventoryItems: [] });
          }}
        >
          {CUSTOM_FIELD_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-gray-300 cursor-pointer shrink-0 select-none">
          <input
            type="checkbox"
            checked={field.required}
            onChange={(e) => onChange({ ...field, required: e.target.checked })}
            className="accent-brand-600 rounded"
          />
          Obrig.
        </label>
        <button
          onClick={onRemove}
          className="flex h-6 w-6 items-center justify-center rounded-lg text-slate-300 dark:text-gray-600 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition"
        >
          <X size={12} />
        </button>
      </div>
      {field.type === "select" && (
        <div>
          <label className="field-label text-[10px]">Opções (uma por linha)</label>
          <textarea
            rows={3}
            className="field-input text-xs resize-none"
            placeholder={"Opção 1\nOpção 2\nOpção 3"}
            value={optionsText}
            onChange={(e) => {
              const raw = e.target.value;
              setOptionsText(raw);
              const opts = raw.split("\n").map(s => s.trim()).filter(Boolean);
              onChange({ ...field, options: opts });
            }}
          />
        </div>
      )}
      {field.type === "inventory_item" && (
        <InventoryOptionsEditor
          value={field.inventoryItems || []}
          onChange={(inventoryItems) => onChange({ ...field, inventoryItems })}
        />
      )}
    </div>
  );
}

// ── Itens de inventário pré-definidos de um campo "Item de inventário" ───────
// O solicitante só pode escolher entre os itens listados aqui. Lista vazia mantém o
// comportamento antigo (busca livre em todo o inventário solicitável).
export function InventoryOptionsEditor({ value, onChange }) {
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

  function addItem(item) {
    setSearch("");
    setResults([]);
    if (value.some((i) => i.id === item.id)) return;
    onChange([...value, { id: item.id, name: item.name, unitMeasure: item.unitMeasure }]);
  }

  return (
    <div className="space-y-1.5">
      <label className="field-label text-[10px]">Itens disponíveis para o solicitante</label>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((it) => (
            <span key={it.id} className="inline-flex items-center gap-1 rounded-lg border border-brand-200 dark:border-brand-700 bg-brand-50 dark:bg-brand-900/20 px-2 py-1 text-xs text-brand-700 dark:text-brand-300">
              <Package size={11} className="shrink-0" />
              {it.name}
              <button type="button" onClick={() => onChange(value.filter((i) => i.id !== it.id))} className="text-brand-400 hover:text-red-500 transition">
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar item do inventário para adicionar..."
          className="field-input text-xs py-1.5 pr-8"
        />
        {loading && (
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
            <Spinner className="h-3.5 w-3.5" />
          </div>
        )}
        {results.length > 0 && (
          <div className="absolute z-20 left-0 right-0 top-full mt-1 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg max-h-48 overflow-y-auto">
            {results.map((item) => {
              const added = value.some((i) => i.id === item.id);
              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => addItem(item)}
                  disabled={added}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 transition disabled:opacity-50 disabled:hover:bg-transparent flex items-center justify-between gap-2"
                >
                  <span className="text-xs text-slate-700 dark:text-gray-300">{item.name}</span>
                  {added && <span className="text-[10px] text-slate-400 dark:text-gray-500 shrink-0">já adicionado</span>}
                </button>
              );
            })}
          </div>
        )}
        {!loading && search.trim() && results.length === 0 && (
          <p className="mt-1 text-[10px] text-slate-400 dark:text-gray-500">Nenhum item solicitável encontrado.</p>
        )}
      </div>
      {value.length === 0 && (
        <p className="text-[10px] text-slate-400 dark:text-gray-500">Nenhum item definido — o solicitante poderá buscar qualquer item do inventário.</p>
      )}
    </div>
  );
}
