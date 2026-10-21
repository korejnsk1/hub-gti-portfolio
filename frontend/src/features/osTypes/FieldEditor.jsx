import { useState } from "react";
import { Plus, Edit2, Trash2, ChevronUp, ChevronDown, X, GripVertical } from "lucide-react";

// Campos do formulário de um tipo de OS: o editor de um campo (tipo, rótulo, chave, opções, obrigatório).

export const FIELD_TYPES = [
  { value: "text",        label: "Texto curto"     },
  { value: "textarea",    label: "Texto longo"     },
  { value: "number",      label: "Número"          },
  { value: "date",        label: "Data"            },
  { value: "datetime",    label: "Data e hora"     },
  { value: "select",      label: "Lista de opções" },
  { value: "multiselect", label: "Múltipla escolha"},
  { value: "checkbox",    label: "Sim / Não"       },
  { value: "image",       label: "Imagem"          },
];

export const PRESET_COLORS = [
  "#6366f1","#0ea5e9","#10b981","#f59e0b","#ef4444","#8b5cf6","#ec4899","#14b8a6","#f97316","#64748b",
];

export function labelToKey(label) {
  return label
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "_")
    .replace(/_{2,}/g, "_")
    .replace(/^_|_$/g, "")
    || "campo";
}

// ── Editor de um único campo ──────────────────────────────────────────────────
export default function FieldEditor({ field, index, total, onChange, onRemove, onMoveUp, onMoveDown,
                       onDragStart, onDragOver, onDrop, onDragEnd, isDragging, isDropTarget }) {
  const [expanded, setExpanded] = useState(false);
  const [newOpt,   setNewOpt]   = useState("");

  function set(k, v) { onChange({ ...field, [k]: v }); }

  function addOption() {
    const t = newOpt.trim();
    if (!t) return;
    set("options", [...(field.options || []), t]);
    setNewOpt("");
  }

  function removeOption(i) {
    set("options", field.options.filter((_, idx) => idx !== i));
  }

  return (
    <div
      className={`border rounded-xl overflow-hidden transition-all ${
        isDragging    ? "opacity-40 scale-[0.98] border-slate-200 dark:border-gray-700" :
        isDropTarget  ? "border-brand-400 dark:border-brand-500 ring-2 ring-brand-300 dark:ring-brand-700 ring-offset-1 dark:ring-offset-gray-900" :
                        "border-slate-200 dark:border-gray-700"
      }`}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      {/* Row header — draggable */}
      <div
        className="flex items-center gap-2 px-3 py-2.5 bg-white dark:bg-gray-900 cursor-grab active:cursor-grabbing"
        draggable
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
      >
        <GripVertical size={14} className="text-slate-400 dark:text-gray-500 shrink-0" />
        <div className="flex-1 min-w-0">
          <span className="text-sm font-medium text-slate-700 dark:text-gray-300">{field.label || <span className="text-slate-400 italic">sem label</span>}</span>
          <span className="ml-2 text-xs text-slate-400 dark:text-gray-500">{FIELD_TYPES.find(t => t.value === field.type)?.label}</span>
          {field.required && <span className="ml-2 text-[10px] font-medium bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 rounded px-1 py-0.5">obrigatório</span>}
          {(field.type === "select" || field.type === "multiselect") && (field.options?.length ?? 0) === 0 && (
            <span className="ml-2 text-[10px] font-medium bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 rounded px-1 py-0.5">sem opções</span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0" onDragStart={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => onMoveUp(index)}   disabled={index === 0}          className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-gray-200 disabled:opacity-30 transition cursor-default"><ChevronUp   size={14} /></button>
          <button type="button" onClick={() => onMoveDown(index)} disabled={index === total - 1}  className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-gray-200 disabled:opacity-30 transition cursor-default"><ChevronDown size={14} /></button>
          <button type="button" onClick={() => setExpanded(e => !e)} className="p-1 rounded text-slate-400 hover:text-brand-600 dark:hover:text-brand-400 transition cursor-default"><Edit2 size={13} /></button>
          <button type="button" onClick={() => onRemove(index)}   className="p-1 rounded text-slate-400 hover:text-red-500 transition cursor-default"><Trash2 size={13} /></button>
        </div>
      </div>

      {/* Expanded editor */}
      {expanded && (
        <div className="px-3 pb-3 pt-1 bg-slate-50 dark:bg-gray-800/60 space-y-2.5 border-t border-slate-100 dark:border-gray-700/60">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="field-label">Label *</label>
              <input type="text" value={field.label} onChange={(e) => {
                const lbl = e.target.value;
                onChange({ ...field, label: lbl, key: field._keyEdited ? field.key : labelToKey(lbl) });
              }} className="field-input text-sm" />
            </div>
            <div>
              <label className="field-label">Chave (key)</label>
              <input type="text" value={field.key}
                onChange={(e) => onChange({ ...field, key: e.target.value.replace(/[^a-zA-Z0-9_]/g, ""), _keyEdited: true })}
                className="field-input text-sm font-mono" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="field-label">Tipo</label>
              <select value={field.type} onChange={(e) => set("type", e.target.value)} className="field-input text-sm">
                {FIELD_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-2 pt-5">
              <input type="checkbox" id={`req-${index}`} checked={!!field.required} onChange={(e) => set("required", e.target.checked)} className="h-4 w-4 rounded" />
              <label htmlFor={`req-${index}`} className="text-sm text-slate-700 dark:text-gray-300">Obrigatório</label>
            </div>
          </div>
          {field.type === "image" && (
            <div>
              <label className="field-label">Máximo de imagens</label>
              <input
                type="number" min="1" max="8" value={field.maxImages ?? 1}
                onChange={(e) => set("maxImages", Math.min(8, Math.max(1, Number(e.target.value) || 1)))}
                className="field-input text-sm w-24"
              />
            </div>
          )}
          {(field.type === "select" || field.type === "multiselect") && (
            <div>
              <label className="field-label">Opções</label>
              <div className="space-y-1 mb-2">
                {(field.options || []).map((opt, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="flex-1 text-sm text-slate-700 dark:text-gray-300 bg-white dark:bg-gray-900 rounded-lg px-2 py-1 border border-slate-200 dark:border-gray-700">{opt}</span>
                    <button type="button" onClick={() => removeOption(i)} className="text-slate-400 hover:text-red-500 transition"><X size={13} /></button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input type="text" value={newOpt} onChange={(e) => setNewOpt(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addOption(); } }}
                  placeholder="Nova opção..." className="field-input text-sm flex-1" />
                <button onClick={addOption} type="button"
                  className="inline-flex items-center gap-1 rounded-xl border border-brand-300 dark:border-brand-700 bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300 px-3 py-1.5 text-xs font-semibold transition">
                  <Plus size={12} /> Add
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
