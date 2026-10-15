import { useState } from "react";
import { ChevronRight } from "lucide-react";

// Cartão de um nível do catálogo (departamento, categoria ou subcategoria): foto ou ícone, nome e
// quantos itens há dentro. Clicar entra no nível.

export default function LevelCard({ icon: Icon, item, countLabel, onClick }) {
  const [failedUrl, setFailedUrl] = useState(null);
  return (
    <button type="button" onClick={onClick} className="card group flex items-center gap-3 p-4 text-left transition hover:border-brand-300 hover:shadow-sm dark:hover:border-brand-700">
      {item.photo && failedUrl !== item.photo ? (
        <img src={item.photo} alt="" onError={() => setFailedUrl(item.photo)} className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 object-cover dark:border-gray-700" />
      ) : (
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400 dark:bg-gray-800 dark:text-gray-500">
          <Icon size={20} />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-slate-800 transition group-hover:text-brand-600 dark:text-gray-100 dark:group-hover:text-brand-400">{item.name}</div>
        <div className="mt-0.5 text-xs text-slate-400 dark:text-gray-500">{countLabel}</div>
      </div>
      <ChevronRight size={16} className="shrink-0 text-slate-300 transition group-hover:text-brand-500 dark:text-gray-600" />
    </button>
  );
}
