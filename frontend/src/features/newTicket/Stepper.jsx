import { CheckCircle2 } from "lucide-react";

// Indicador de etapas da abertura de chamado (GTI e módulos de setor usam o mesmo)
export default function Stepper({ step, steps }) {
  return (
    <ol className="mb-6 flex items-center gap-2" aria-label="Etapas">
      {steps.map((label, i) => {
        const n = i + 1;
        const done = n < step;
        const active = n === step;
        return (
          <li key={label} className="flex flex-1 items-center gap-2 last:flex-none" aria-current={active ? "step" : undefined}>
            <span className="flex shrink-0 items-center gap-2">
              <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold transition ${done || active ? "bg-brand-600 text-white" : "bg-slate-200 text-slate-500 dark:bg-gray-700 dark:text-gray-400"} ${active ? "ring-4 ring-brand-600/20" : ""}`}>
                {done ? <CheckCircle2 size={14} /> : n}
              </span>
              <span className={`hidden text-xs sm:inline ${active ? "font-semibold text-slate-800 dark:text-gray-100" : "text-slate-400 dark:text-gray-500"}`}>{label}</span>
            </span>
            {i < steps.length - 1 && <span className={`h-px flex-1 ${done ? "bg-brand-600" : "bg-slate-200 dark:bg-gray-700"}`} />}
          </li>
        );
      })}
    </ol>
  );
}
