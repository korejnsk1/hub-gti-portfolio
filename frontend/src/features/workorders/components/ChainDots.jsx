import { Fragment } from "react";
import { useNavigate } from "react-router-dom";
import { OS_COLUMNS } from "../constants";
import { OS_STATUS_LABEL } from "../../../lib/osConstants";

// Progresso da cadeia Recolhimento → Manutenção → Entrega do equipamento: um ponto por
// etapa na cor do status da OS (vazado quando a etapa ainda não existe). A etapa atual tem
// um anel; os pontos das outras etapas levam à OS correspondente.

const DOT = Object.fromEntries(OS_COLUMNS.map((c) => [c.key, c.dot]));

export default function ChainDots({ chain }) {
  const nav = useNavigate();
  return (
    <span className="inline-flex items-center gap-1" role="group" aria-label="Etapas: recolhimento, manutenção e entrega">
      {chain.map((step, i) => {
        const clickable = step.id && !step.current;
        const title = step.id
          ? `${step.tipo}: ${OS_STATUS_LABEL[step.status] ?? step.status} (${step.osNumber})${step.current ? " — esta OS" : ""}`
          : `${step.tipo}: ainda não criada`;
        return (
          <Fragment key={step.tipo}>
            {i > 0 && <span className="h-px w-2.5 bg-slate-300 dark:bg-gray-600" />}
            <span
              title={title}
              role={clickable ? "link" : undefined}
              onClick={clickable ? (e) => { e.preventDefault(); e.stopPropagation(); nav(`/painel/os/${step.id}`); } : undefined}
              className={`h-2.5 w-2.5 rounded-full ${
                step.id ? DOT[step.status] ?? "bg-slate-400" : "border border-slate-300 dark:border-gray-600"
              } ${step.current ? "ring-2 ring-brand-500 ring-offset-1 ring-offset-white dark:ring-offset-gray-800" : ""} ${
                clickable ? "cursor-pointer transition hover:scale-125" : ""
              }`}
            />
          </Fragment>
        );
      })}
    </span>
  );
}
