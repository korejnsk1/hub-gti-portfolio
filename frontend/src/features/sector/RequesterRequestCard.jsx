import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { TypeTile } from "./SectorRequestCard";
import { DeadlineChip, StatusPill, fmtDay, progressOf, sectorPath } from "./sectorUtils";
import { requestSummary } from "./formUtils";
import { ApprovalBadge } from "./badges";

// Cartão de um pedido de quem o abriu — mesmo desenho do cartão de chamado: número, situação,
// material, uma barra de etapas que mostra o andamento de relance e o prazo.

function Progress({ stages, at, done, closed, label }) {
  return (
    <div className="mt-3" role="img" aria-label={closed ? label : `Etapa ${at + 1} de ${stages.length}: ${stages[at]}`}>
      <div className="flex gap-1">
        {stages.map((s, i) => (
          <span
            key={s}
            className={`h-1.5 flex-1 rounded-full transition-colors ${
              closed ? "bg-red-200 dark:bg-red-900/40" : i <= at ? (done ? "bg-emerald-500" : "bg-brand-600") : "bg-slate-200 dark:bg-gray-700"
            }`}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] text-slate-400 dark:text-gray-500">
        <span>{stages[0]}</span>
        <span>{closed ? label : at > 0 ? stages[at] : ""}</span>
      </div>
    </div>
  );
}

export default function RequesterRequestCard({ code, request: r, config, statusOf }) {
  const status = statusOf(r.status);
  const progress = progressOf(config, r.status);
  return (
    <Link to={sectorPath(code, `/solicitacao/${r.id}`)} className="card group flex flex-col p-4" data-request={r.number}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs font-semibold text-slate-500 dark:text-gray-400">#{r.number}</span>
        <StatusPill status={r.status} statusOf={statusOf} />
      </div>

      <div className="mt-2 flex items-center gap-2.5">
        <TypeTile photo={r.typePhoto} name={r.typeName} className="h-10 w-14" />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-800 dark:text-gray-100" title={r.typeName}>{r.typeName}</p>
          <p className="truncate text-xs text-slate-400 dark:text-gray-500">{requestSummary(r) || r.categoryName || "—"}</p>
        </div>
      </div>

      {progress.steps.length > 0 && <Progress stages={progress.steps} at={progress.at} done={progress.done} closed={progress.closed} label={status.label} />}

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-100 pt-3 dark:border-gray-700/60">
        <ApprovalBadge status={r.approvalStatus} />
        <DeadlineChip date={r.deliveryDate} final={!!status.final} />
        <span className="ml-auto text-xs text-slate-400 dark:text-gray-500">
          {r.completedAt ? `Concluído ${fmtDay(r.completedAt)}` : `Aberto ${fmtDay(r.createdAt)}`}
        </span>
        <ChevronRight size={14} className="shrink-0 text-slate-300 transition group-hover:text-brand-500 dark:text-gray-600" />
      </div>
    </Link>
  );
}
