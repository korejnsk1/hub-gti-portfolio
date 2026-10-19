import { MonitorSmartphone } from "lucide-react";
import { getCategoryColorClass, getCategoryIcon } from "./categories";

// Primeira etapa: o tipo do problema. As categorias comuns em lista; o atendimento remoto (AnyDesk)
// fica separado por um "ou", com cor própria, porque é outro caminho (o técnico entra no computador).

const optionsLabel = (n) => (n === 1 ? "1 opção disponível" : `${n} opções disponíveis`);

function Radio({ selected, tone }) {
  return (
    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition ${selected ? (tone === "cyan" ? "border-cyan-500 bg-cyan-500" : "border-brand-500 bg-brand-500") : "border-slate-300 dark:border-gray-600"}`}>
      {selected && <span className="h-2 w-2 rounded-full bg-white" />}
    </span>
  );
}

export default function CategoryPicker({ categories, selectedId, onSelect }) {
  const common = categories.filter((c) => c.code !== "REMOTE");
  const remote = categories.filter((c) => c.code === "REMOTE");
  return (
    <div role="radiogroup" aria-label="Tipo do problema" className="motion-stagger space-y-2">
      {common.map((c) => {
        const Icon = getCategoryIcon(c);
        const selected = selectedId === c.id;
        return (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={selected}
            data-category={c.id}
            onClick={() => onSelect(c.id)}
            className={`flex w-full items-center gap-4 rounded-xl border-2 p-3.5 text-left transition duration-150 ${
              selected
                ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/20 dark:border-brand-400 dark:bg-brand-900/25"
                : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-gray-700 dark:bg-gray-800/40 dark:hover:border-gray-600 dark:hover:bg-gray-800"
            }`}
          >
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${getCategoryColorClass(c)}`}><Icon size={21} /></span>
            <span className="min-w-0 flex-1">
              <span className={`block text-sm font-semibold ${selected ? "text-brand-700 dark:text-brand-300" : "text-slate-800 dark:text-gray-100"}`}>{c.name}</span>
              <span className="mt-0.5 block text-xs text-slate-400 dark:text-gray-500">{c.allowsFreeText ? "Descreva livremente" : optionsLabel(c.subcategories?.length || 0)}</span>
            </span>
            <Radio selected={selected} />
          </button>
        );
      })}

      {remote.length > 0 && (
        <div className="flex items-center gap-3 py-1" aria-hidden="true">
          <span className="h-px flex-1 bg-slate-200 dark:bg-gray-700" />
          <span className="shrink-0 text-xs text-slate-400 dark:text-gray-500">ou</span>
          <span className="h-px flex-1 bg-slate-200 dark:bg-gray-700" />
        </div>
      )}

      {remote.map((c) => {
        const selected = selectedId === c.id;
        return (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={selected}
            data-category={c.id}
            onClick={() => onSelect(c.id)}
            className={`flex w-full items-center gap-4 rounded-xl border-2 p-3.5 text-left transition duration-150 ${
              selected
                ? "border-cyan-500 bg-cyan-50 ring-2 ring-cyan-500/20 dark:bg-cyan-900/20"
                : "border-cyan-200 bg-cyan-50/50 hover:border-cyan-300 hover:bg-cyan-50 dark:border-cyan-900/60 dark:bg-cyan-950/20 dark:hover:border-cyan-700 dark:hover:bg-cyan-900/30"
            }`}
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cyan-200 bg-cyan-50 text-cyan-600 dark:border-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-400"><MonitorSmartphone size={21} /></span>
            <span className="min-w-0 flex-1">
              <span className={`block text-sm font-semibold ${selected ? "text-cyan-700 dark:text-cyan-300" : "text-slate-800 dark:text-gray-100"}`}>{c.name}</span>
              <span className="mt-0.5 block text-xs text-slate-400 dark:text-gray-500">O técnico se conecta ao seu computador via AnyDesk</span>
            </span>
            <Radio selected={selected} tone="cyan" />
          </button>
        );
      })}
    </div>
  );
}
