import { useEffect, useState, useRef } from "react";
import { Pencil, Check, X } from "lucide-react";

// ── Inline name editor ────────────────────────────────────────────────────────
export function InlineName({ value, onSave, className = "" }) {
  const [editing, setEditing] = useState(false);
  const [draft,   setDraft]   = useState(value);
  const inputRef = useRef(null);

  function start(e) { e.stopPropagation(); setDraft(value); setEditing(true); }
  function cancel()  { setEditing(false); }
  function confirm() {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== value) onSave(trimmed);
    setEditing(false);
  }

  useEffect(() => { if (editing) inputRef.current?.focus(); }, [editing]);

  if (editing) {
    return (
      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") confirm(); if (e.key === "Escape") cancel(); }}
          className="field-input py-1 text-sm min-w-0 w-40"
          maxLength={80}
        />
        <button onClick={confirm} className="flex h-7 w-7 items-center justify-center rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition"><Check size={14} /></button>
        <button onClick={cancel}  className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-gray-700 transition"><X size={14} /></button>
      </div>
    );
  }
  return (
    <button onClick={start} className={`group flex items-center gap-1.5 text-left ${className}`} title="Clique para editar">
      <span>{value}</span>
      <Pencil size={12} className="opacity-0 group-hover:opacity-60 transition text-slate-400 shrink-0" />
    </button>
  );
}

export function DropLine({ show }) {
  if (!show) return null;
  return <div className="h-0.5 rounded-full bg-brand-500 mx-1" />;
}

// ── Toggle row ────────────────────────────────────────────────────────────────
export function ToggleRow({ label, description, checked, onChange, indent = false }) {
  return (
    <label className={`flex items-start gap-3 cursor-pointer rounded-xl border px-3 py-2.5 transition hover:bg-slate-50 dark:hover:bg-gray-800/50 ${
      checked ? "border-brand-200 dark:border-brand-700 bg-brand-50/50 dark:bg-brand-900/10" : "border-slate-200 dark:border-gray-700"
    } ${indent ? "ml-6" : ""}`}>
      <input type="checkbox" className="sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <div className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? "bg-brand-600" : "bg-slate-200 dark:bg-gray-600"}`}>
        <div className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-4" : "translate-x-0.5"}`} />
      </div>
      <div>
        <div className="text-sm font-medium text-slate-700 dark:text-gray-200">{label}</div>
        {description && <div className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">{description}</div>}
      </div>
    </label>
  );
}
