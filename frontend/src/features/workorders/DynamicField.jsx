import { Image as ImageIcon, X } from "lucide-react";
import { useState } from "react";
import { MAX_FIELD_IMG_BYTES } from "./utils";

// ── Campo dinâmico ────────────────────────────────────────────────────────────
export default function DynamicField({ field, value, onChange }) {
  const cls = "field-input text-sm";
  const val = value ?? "";
  const [imgErr, setImgErr] = useState("");

  function handleImageFile(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_FIELD_IMG_BYTES) {
      setImgErr("Imagem muito grande. Máximo 2 MB.");
      return;
    }
    setImgErr("");
    const reader = new FileReader();
    reader.onload = (ev) => onChange(ev.target.result);
    reader.readAsDataURL(file);
  }

  if (field.type === "image") {
    const maxImages = field.maxImages || 1;
    if (maxImages <= 1) {
      return (
        <div>
          <label className="field-label">{field.label}{field.required && " *"}</label>
          {val ? (
            <div className="relative inline-block">
              <img src={val} alt={field.label} className="max-h-40 rounded-lg border border-slate-200 dark:border-gray-700 object-contain" />
              <button
                type="button"
                onClick={() => onChange("")}
                className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition"
                title="Remover imagem"
              >
                <X size={12} />
              </button>
            </div>
          ) : (
            <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 dark:border-gray-700 py-4 cursor-pointer hover:border-brand-400 dark:hover:border-brand-600 transition text-slate-400 dark:text-gray-500">
              <ImageIcon size={18} />
              <span className="text-xs">Selecionar imagem</span>
              <input type="file" accept="image/*" className="sr-only" onChange={handleImageFile} />
            </label>
          )}
          {imgErr && <p className="text-xs text-red-500 dark:text-red-400 mt-1">{imgErr}</p>}
        </div>
      );
    }

    const arr = Array.isArray(value) ? value : (value ? [value] : []);
    function handleMultiFile(e) {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      if (file.size > MAX_FIELD_IMG_BYTES) { setImgErr("Imagem muito grande. Máximo 2 MB."); return; }
      if (arr.length >= maxImages) return;
      setImgErr("");
      const reader = new FileReader();
      reader.onload = (ev) => onChange([...arr, ev.target.result]);
      reader.readAsDataURL(file);
    }
    return (
      <div>
        <label className="field-label">
          {field.label}{field.required && " *"}
          <span className="ml-1.5 text-xs font-normal text-slate-400 dark:text-gray-500">({arr.length}/{maxImages})</span>
        </label>
        <div className="flex flex-wrap gap-2">
          {arr.map((src, i) => (
            <div key={i} className="relative">
              <img src={src} alt={`${field.label} ${i + 1}`} className="h-20 w-20 rounded-lg border border-slate-200 dark:border-gray-700 object-cover" />
              <button
                type="button"
                onClick={() => onChange(arr.filter((_, idx) => idx !== i))}
                className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition"
                title="Remover imagem"
              >
                <X size={11} />
              </button>
            </div>
          ))}
          {arr.length < maxImages && (
            <label className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-200 dark:border-gray-700 cursor-pointer hover:border-brand-400 dark:hover:border-brand-600 transition text-slate-400 dark:text-gray-500">
              <ImageIcon size={16} />
              <span className="text-[10px]">Adicionar</span>
              <input type="file" accept="image/*" className="sr-only" onChange={handleMultiFile} />
            </label>
          )}
        </div>
        {imgErr && <p className="text-xs text-red-500 dark:text-red-400 mt-1">{imgErr}</p>}
      </div>
    );
  }

  if (field.type === "textarea") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <textarea rows={3} value={val} onChange={(e) => onChange(e.target.value)}
          required={field.required} className={`${cls} resize-none`} />
      </div>
    );
  }
  if (field.type === "select") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <select value={val} onChange={(e) => onChange(e.target.value)} required={field.required} className={cls}>
          <option value="">Selecione...</option>
          {(field.options || []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
        </select>
      </div>
    );
  }
  if (field.type === "multiselect") {
    const arr = Array.isArray(value) ? value : [];
    if (!field.options || field.options.length === 0) {
      return (
        <div>
          <label className="field-label">{field.label}{field.required && " *"}</label>
          <p className="text-xs text-slate-400 dark:text-gray-500 italic">Nenhuma opção configurada para este campo.</p>
        </div>
      );
    }
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <div className="flex flex-col gap-1.5">
          {(field.options || []).map((opt) => {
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
                  onChange={() => onChange(checked ? arr.filter((o) => o !== opt) : [...arr, opt])}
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
  if (field.type === "date") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <input type="date" value={val} onChange={(e) => onChange(e.target.value)} required={field.required} className={cls} />
      </div>
    );
  }
  if (field.type === "datetime") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <input type="datetime-local" value={val} onChange={(e) => onChange(e.target.value)} required={field.required} className={cls} />
      </div>
    );
  }
  if (field.type === "number") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <input type="number" value={val} onChange={(e) => onChange(e.target.value)} required={field.required} className={cls} />
      </div>
    );
  }
  if (field.type === "checkbox") {
    return (
      <div className="flex items-center gap-2 pt-1">
        <input type="checkbox" id={`field-${field.key}`} checked={!!val} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 rounded" />
        <label htmlFor={`field-${field.key}`} className="text-sm text-slate-700 dark:text-gray-300">{field.label}</label>
      </div>
    );
  }
  return (
    <div>
      <label className="field-label">{field.label}{field.required && " *"}</label>
      <input type="text" value={val} onChange={(e) => onChange(e.target.value)} required={field.required} className={cls} />
    </div>
  );
}

// ── Cadastro rápido de ativo, embutido na abertura de OS (ex: Manutenção com
// equipamento ainda não catalogado no parqueamento) — escolhe a subcategoria primeiro,
