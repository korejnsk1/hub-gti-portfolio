import { Check } from "lucide-react";
import { useSelection } from "./SelectionContext";

// Caixa de seleção do cartão, sobre o ícone dele. Só existe com o modo de seleção ligado (botão
// "Selecionar" da barra de filtros). O cartão precisa ter a classe `relative`.

export default function SelectCheck({ id, label }) {
  const sel = useSelection();
  if (!sel.enabled || !sel.active) return null;
  const on = sel.has(id);
  const toggle = (e) => { e.preventDefault(); e.stopPropagation(); sel.toggle(id); };
  return (
    <span
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      tabIndex={0}
      onClick={toggle}
      onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") toggle(e); }}
      className={`absolute left-2.5 top-2.5 z-10 flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border transition ${
        on
          ? "border-brand-600 bg-brand-600 text-white"
          : "border-slate-300 bg-white text-transparent hover:text-slate-400 dark:border-gray-600 dark:bg-gray-800"
      }`}
    >
      <Check size={14} strokeWidth={3} />
    </span>
  );
}
