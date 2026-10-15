import { CheckSquare } from "lucide-react";
import { useSelection } from "./SelectionContext";

// Liga/desliga o modo de seleção em lote (some quando a tela não oferece o lote).
export default function SelectModeButton() {
  const sel = useSelection();
  if (!sel.enabled) return null;
  return (
    <button
      type="button"
      onClick={sel.toggleMode}
      aria-pressed={sel.active}
      title={sel.active ? "Sair da seleção (Esc)" : "Selecionar vários para agir em lote"}
      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
        sel.active
          ? "bg-brand-600 text-white hover:bg-brand-700"
          : "text-slate-500 hover:bg-slate-100 hover:text-brand-600 dark:text-gray-400 dark:hover:bg-gray-800"
      }`}
    >
      <CheckSquare size={15} /> Selecionar
    </button>
  );
}
