import { ChevronsUp, ChevronUp, ChevronDown, Minus } from "lucide-react";

// Ícone de prioridade (estilo Jira): só a seta, sem selo colorido. Tooltip com o nome.
const META = {
  URGENT: { Icon: ChevronsUp, cls: "text-red-500", label: "Urgente" },
  HIGH: { Icon: ChevronUp, cls: "text-orange-500", label: "Alta" },
  MEDIUM: { Icon: Minus, cls: "text-slate-400 dark:text-gray-500", label: "Média" },
  LOW: { Icon: ChevronDown, cls: "text-sky-500", label: "Baixa" },
};

export default function PriorityIcon({ priority, size = 14 }) {
  const m = META[priority] ?? META.MEDIUM;
  return (
    <span title={`Prioridade ${m.label.toLowerCase()}`} aria-label={`Prioridade ${m.label.toLowerCase()}`} className={`inline-flex shrink-0 ${m.cls}`}>
      <m.Icon size={size} strokeWidth={2.5} />
    </span>
  );
}
