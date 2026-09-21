import { useState } from "react";
import { Plus, Trash2, X } from "lucide-react";

// Campos estruturados opcionais de um InventoryItem (trackingMode = UNITS) — mesmo
// conceito de AssetSubcategory.fields, usado pra diferenciar unidades dentro do mesmo
// item (ex: "Notebook Dell" com campos Modelo/Cor em vez de só o tombo).
export const INVENTORY_FIELD_TYPES = [
  { value: "text",     label: "Texto curto" },
  { value: "textarea", label: "Texto longo" },
  { value: "number",   label: "Número"      },
  { value: "date",     label: "Data"        },
  { value: "select",   label: "Lista de opções" },
  { value: "checkbox", label: "Sim / Não"   },
];

export function labelToFieldKey(label) {
  return label
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "_")
    .replace(/_{2,}/g, "_")
    .replace(/^_|_$/g, "");
}

const inputCls = "w-full rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-slate-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-brand-500";
const labelCls = "block text-xs font-medium text-slate-600 dark:text-gray-400 mb-1";

// ── Editor de definição de campos (usado ao criar/editar o item) ───────────────────
export function InventoryFieldsEditor({ fields, onChange }) {
  const [newOpt, setNewOpt] = useState({});

  function set(i, patch) {
    onChange(fields.map((f, idx) => (idx === i ? { ...f, ...patch } : f)));
  }
  function addField() {
    onChange([...fields, { key: `campo_${fields.length + 1}`, label: "", type: "text", required: false, _keyEdited: false }]);
  }
  function removeField(i) {
    onChange(fields.filter((_, idx) => idx !== i));
  }
  function addOption(i) {
    const t = (newOpt[i] || "").trim();
    if (!t) return;
    set(i, { options: [...(fields[i].options || []), t] });
    setNewOpt((o) => ({ ...o, [i]: "" }));
  }
  function removeOption(i, oi) {
    set(i, { options: fields[i].options.filter((_, idx) => idx !== oi) });
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className={`${labelCls} mb-0`}>Campos extras das unidades</label>
        <button type="button" onClick={addField} className="flex items-center gap-1 text-xs text-brand-600 dark:text-brand-400 hover:underline font-medium">
          <Plus size={12} /> Adicionar campo
        </button>
      </div>
      {fields.length === 0 && (
        <p className="text-xs text-slate-400 dark:text-gray-500 italic py-1">
          Nenhum campo extra. Sem isso, cada unidade só tem o tombo/SN pra identificar. Adicione campos como "Modelo" ou "Cor" pra diferenciar unidades do mesmo item.
        </p>
      )}
      <div className="space-y-2">
        {fields.map((field, i) => (
          <div key={i} className="rounded-lg border border-slate-200 dark:border-gray-700 p-2.5 space-y-2 bg-slate-50 dark:bg-gray-800/60">
            <div className="flex items-center gap-2">
              <input
                className={`${inputCls} flex-1`}
                value={field.label}
                onChange={(e) => {
                  const lbl = e.target.value;
                  set(i, { label: lbl, key: field._keyEdited ? field.key : labelToFieldKey(lbl) });
                }}
                placeholder="Ex: Modelo"
              />
              <select className={inputCls} style={{ width: "auto" }} value={field.type} onChange={(e) => set(i, { type: e.target.value })}>
                {INVENTORY_FIELD_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
              <button type="button" onClick={() => removeField(i)} className="shrink-0 p-1.5 rounded text-slate-400 hover:text-red-500 transition">
                <Trash2 size={14} />
              </button>
            </div>
            {field.type === "select" && (
              <div>
                <div className="flex flex-wrap gap-1.5 mb-1.5">
                  {(field.options || []).map((opt, oi) => (
                    <span key={oi} className="inline-flex items-center gap-1 text-xs bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-700 rounded-full px-2 py-0.5">
                      {opt}
                      <button type="button" onClick={() => removeOption(i, oi)} className="text-slate-400 hover:text-red-500"><X size={11} /></button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <input
                    className={`${inputCls} text-xs py-1`}
                    value={newOpt[i] || ""}
                    onChange={(e) => setNewOpt((o) => ({ ...o, [i]: e.target.value }))}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addOption(i); } }}
                    placeholder="Nova opção..."
                  />
                  <button type="button" onClick={() => addOption(i)} className="text-xs text-brand-600 dark:text-brand-400 font-medium px-2">Add</button>
                </div>
              </div>
            )}
            <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-gray-400">
              <input type="checkbox" checked={!!field.required} onChange={(e) => set(i, { required: e.target.checked })} />
              Obrigatório
            </label>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Formulário pra preencher attributes de UMA unidade, conforme os fields do item ──
export function InventoryAttributesForm({ fields, values, onChange }) {
  if (!fields || fields.length === 0) return null;
  function set(key, v) { onChange({ ...values, [key]: v }); }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {fields.map((field) => (
        <div key={field.key}>
          <label className={labelCls}>{field.label}{field.required && " *"}</label>
          {field.type === "textarea" ? (
            <textarea className={`${inputCls} resize-none`} rows={2} value={values?.[field.key] ?? ""} onChange={(e) => set(field.key, e.target.value)} />
          ) : field.type === "select" ? (
            <select className={inputCls} value={values?.[field.key] ?? ""} onChange={(e) => set(field.key, e.target.value)}>
              <option value="">Selecione...</option>
              {(field.options || []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
            </select>
          ) : field.type === "checkbox" ? (
            <input type="checkbox" className="h-4 w-4 rounded" checked={!!values?.[field.key]} onChange={(e) => set(field.key, e.target.checked)} />
          ) : (
            <input
              type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
              className={inputCls}
              value={values?.[field.key] ?? ""}
              onChange={(e) => set(field.key, e.target.value)}
            />
          )}
        </div>
      ))}
    </div>
  );
}

// ── Exibição compacta dos attributes de uma unidade (tabela de tombos) ─────────────
export function InventoryAttributesChips({ fields, attributes }) {
  if (!fields || fields.length === 0 || !attributes) return null;
  const filled = fields.filter((f) => attributes[f.key] !== undefined && attributes[f.key] !== "" && attributes[f.key] !== false);
  if (filled.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {filled.map((f) => (
        <span key={f.key} className="text-[11px] bg-slate-100 dark:bg-gray-800 text-slate-600 dark:text-gray-300 rounded px-1.5 py-0.5">
          <span className="text-slate-400 dark:text-gray-500">{f.label}:</span> {f.type === "checkbox" ? "Sim" : String(attributes[f.key])}
        </span>
      ))}
    </div>
  );
}
