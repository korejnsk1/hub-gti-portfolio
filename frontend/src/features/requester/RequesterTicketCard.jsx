import { Link } from "react-router-dom";
import { ChevronRight, Star } from "lucide-react";
import { ActiveOsTag, StatusBadge } from "../../components/ui";
import { deadlineLabel } from "../sla/slaText";
import { formatRelative, formatTicketOpenRelative } from "../../lib/statuses";

// Cartão de um chamado de quem o abriu: número, situação, categoria e uma barra de 4 etapas que
// mostra o andamento de relance (aberto → visto → em atendimento → concluído).

const STAGES = ["Aberto", "Visto", "Atendendo", "Concluído"];
const STAGE_OF = { OPEN: 0, VIEWED: 1, EN_ROUTE: 2, IN_SERVICE: 2, PAUSADO: 2, MANUTENCAO: 2, COMPLETED: 3 };

function Progress({ status }) {
  const cancelled = status === "CANCELADO";
  const at = STAGE_OF[status] ?? 0;
  const done = status === "COMPLETED";
  return (
    <div className="mt-3" role="img" aria-label={cancelled ? "Chamado cancelado" : `Etapa ${at + 1} de ${STAGES.length}: ${STAGES[at]}`}>
      <div className="flex gap-1">
        {STAGES.map((s, i) => (
          <span
            key={s}
            className={`h-1.5 flex-1 rounded-full transition-colors ${
              cancelled ? "bg-red-200 dark:bg-red-900/40"
                : i <= at ? (done ? "bg-emerald-500" : "bg-brand-600")
                : "bg-slate-200 dark:bg-gray-700"
            }`}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] text-slate-400 dark:text-gray-500">
        <span>{STAGES[0]}</span>
        <span>{cancelled ? "Cancelado" : at > 0 ? STAGES[at] : ""}</span>
      </div>
    </div>
  );
}

export default function RequesterTicketCard({ ticket: t }) {
  const needsFeedback = t.status === "COMPLETED" && !t.hasFeedback;
  return (
    <Link to={`/acompanhar/${t.ticketNumber}/${t.trackToken}`} className="card group flex flex-col p-4" data-ticket={t.ticketNumber}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs font-semibold text-slate-500 dark:text-gray-400">#{t.ticketNumber}</span>
        <StatusBadge status={t.status} flag={t.pauseFlag} />
      </div>

      <p className="mt-2 truncate text-sm font-semibold text-slate-800 dark:text-gray-100" title={t.category}>{t.category || "—"}</p>
      <p className="truncate text-xs text-slate-400 dark:text-gray-500">{t.department || "Sem setor"}{t.unit ? ` · ${t.unit}` : ""}</p>

      <Progress status={t.status} />

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-100 pt-3 dark:border-gray-700/60">
        <ActiveOsTag activeWorkOrder={t.activeWorkOrder} />
        {needsFeedback && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-amber-200 dark:bg-amber-900/30 dark:text-amber-400 dark:ring-amber-700">
            <Star size={10} className="fill-amber-400 text-amber-400" /> Avaliar
          </span>
        )}
        {t.expectedBy && new Date(t.expectedBy) > new Date() && (
          <span className="text-[11px] text-slate-500 dark:text-gray-400">Previsão: até {deadlineLabel(t.expectedBy, Date.now())}</span>
        )}
        <span className="ml-auto text-xs text-slate-400 dark:text-gray-500">
          {t.completedAt ? `Concluído ${formatRelative(t.completedAt)}` : formatTicketOpenRelative(t)}
        </span>
        <ChevronRight size={14} className="shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-500 dark:text-gray-600" />
      </div>
    </Link>
  );
}
