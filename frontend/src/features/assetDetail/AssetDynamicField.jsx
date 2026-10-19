import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { X, Image as ImageIcon } from "lucide-react";

// ── Campo dinâmico do formulário de especificações (conforme fields da subcategoria) ──
export default function DynamicField({ field, value, onChange }) {
  const cls = "field-input text-sm";
  const val = value ?? "";
  const [imgErr, setImgErr] = useState("");
  // Sugestões de autopreenchimento: valores já digitados nesse mesmo campo (por chave,
  // ex: "marca") em QUALQUER subcategoria — evita redigitar "DELL" toda vez.
  const [suggestions, setSuggestions] = useState([]);
  useEffect(() => {
    if (field.type !== "text") return;
    api.get("/assets/attribute-suggestions", { params: { key: field.key } })
      .then((res) => setSuggestions(res.data))
      .catch(() => {});
  }, [field.key, field.type]);

  function handleImageFile(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setImgErr("Imagem muito grande. Máximo 2 MB."); return; }
    setImgErr("");
    const reader = new FileReader();
    reader.onload = (ev) => onChange(ev.target.result);
    reader.readAsDataURL(file);
  }

  if (field.type === "image") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        {val ? (
          <div className="relative inline-block">
            <img src={val} alt={field.label} className="max-h-40 rounded-lg border border-slate-200 dark:border-gray-700 object-contain" />
            <button type="button" onClick={() => onChange("")}
              className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition">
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

  if (field.type === "textarea") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <textarea rows={2} value={val} onChange={(e) => onChange(e.target.value)} required={field.required} className={`${cls} resize-none`} />
      </div>
    );
  }

  if (field.type === "checkbox") {
    return (
      <div className="flex items-center gap-2">
        <input type="checkbox" checked={!!val} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 rounded" />
        <label className="text-sm text-slate-700 dark:text-gray-300">{field.label}{field.required && " *"}</label>
      </div>
    );
  }

  if (field.type === "select") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <select value={val} onChange={(e) => onChange(e.target.value)} required={field.required} className={cls}>
          <option value="">Selecione...</option>
          {(field.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      </div>
    );
  }

  if (field.type === "multiselect") {
    const arr = Array.isArray(val) ? val : [];
    function toggle(o) {
      onChange(arr.includes(o) ? arr.filter((x) => x !== o) : [...arr, o]);
    }
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <div className="flex flex-wrap gap-1.5">
          {(field.options || []).map((o) => (
            <button key={o} type="button" onClick={() => toggle(o)}
              className={`text-xs rounded-full px-2.5 py-1 font-medium transition border ${
                arr.includes(o)
                  ? "bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 border-brand-300 dark:border-brand-700"
                  : "bg-white dark:bg-gray-900 text-slate-500 dark:text-gray-400 border-slate-200 dark:border-gray-700"
              }`}>
              {o}
            </button>
          ))}
        </div>
      </div>
    );
  }

  const inputType = field.type === "number" ? "number" : field.type === "date" ? "date" : field.type === "datetime" ? "datetime-local" : "text";
  const listId = field.type === "text" ? `dyn-suggest-${field.key}` : undefined;
  return (
    <div>
      <label className="field-label">{field.label}{field.required && " *"}</label>
      <input
        type={inputType} value={val} onChange={(e) => onChange(e.target.value)}
        required={field.required} className={cls}
        list={suggestions.length > 0 ? listId : undefined}
      />
      {listId && suggestions.length > 0 && (
        <datalist id={listId}>
          {suggestions.map((s) => <option key={s} value={s} />)}
        </datalist>
      )}
    </div>
  );
}
