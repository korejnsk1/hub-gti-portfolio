import { useState } from "react";
import { Image as ImageIcon, X as XIcon } from "lucide-react";

// ── Campo de imagem para formulários dinâmicos de tipo de OS ──────────────────
export default function OsImageField({ label, required, value, onChange }) {
  const [imgErr, setImgErr] = useState("");

  function handleImageFile(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setImgErr("Imagem muito grande. Máximo 2 MB.");
      return;
    }
    setImgErr("");
    const reader = new FileReader();
    reader.onload = (ev) => onChange(ev.target.result);
    reader.readAsDataURL(file);
  }

  return (
    <div>
      <label className="field-label">{label}{required && " *"}</label>
      {value ? (
        <div className="relative inline-block">
          <img src={value} alt={label} className="max-h-40 rounded-lg border border-slate-200 dark:border-gray-700 object-contain" />
          <button
            type="button"
            onClick={() => onChange("")}
            className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition"
            title="Remover imagem"
          >
            <XIcon size={12} />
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
