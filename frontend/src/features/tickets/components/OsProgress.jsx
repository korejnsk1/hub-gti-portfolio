import { OS_STATUS_LABEL, shortOsNumber } from "../../../lib/osConstants";

// Barra de etapas das OS do chamado (Recolhimento → Manutenção → Entrega), um segmento por etapa:
// verde = concluída, laranja = aguardando (aberta ou em andamento), vermelha = cancelada, cinza = sem
// OS daquele tipo. `steps` vem pronto do servidor (ticket.osSteps). Com `onSelect` (visualização
// rápida) cada segmento vira um botão.

export function stepTone(step) {
  if (!step?.id) return { bar: "bg-slate-200 dark:bg-gray-700", text: "text-slate-500 dark:text-gray-400", label: "Sem OS" };
  if (step.status === "CONCLUIDA") return { bar: "bg-emerald-500", text: "text-emerald-700 dark:text-emerald-300", label: "Concluída" };
  if (step.status === "CANCELADA") return { bar: "bg-red-500", text: "text-red-700 dark:text-red-300", label: "Cancelada" };
  return { bar: "bg-orange-400", text: "text-orange-700 dark:text-orange-300", label: OS_STATUS_LABEL[step.status] ?? "Aguardando" };
}

export const stepSummary = (step) => (step.id
  ? `${step.label}: ${stepTone(step).label} · OS ${shortOsNumber(step.osNumber)}`
  : `${step.label}: sem OS`);

export default function OsProgress({ steps, selectedKey = null, onSelect = null, className = "" }) {
  if (!steps?.length) return null;
  return (
    <div className={`flex w-full gap-0.5 ${className}`} role={onSelect ? "group" : "img"} aria-label={`Etapas da OS: ${steps.map(stepSummary).join("; ")}`}>
      {steps.map((s) => {
        const tone = stepTone(s);
        if (!onSelect) return <span key={s.key} title={stepSummary(s)} className={`h-1 flex-1 rounded-full ${tone.bar}`} />;
        const active = selectedKey === s.key;
        return (
          <button
            key={s.key} type="button" onClick={() => onSelect(active ? null : s.key)} aria-pressed={active} title={stepSummary(s)}
            className={`h-[7px] flex-1 rounded-full transition hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${tone.bar} ${active ? "ring-2 ring-slate-700 ring-offset-1 ring-offset-white dark:ring-gray-200 dark:ring-offset-gray-900" : ""}`}
          >
            <span className="sr-only">{stepSummary(s)}</span>
          </button>
        );
      })}
    </div>
  );
}
