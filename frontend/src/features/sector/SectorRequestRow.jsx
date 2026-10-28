import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { usePeek } from "../peek/PeekContext";
import { DeadlineChip, StatusPill, fmtDay, fmtMoment, sectorPath } from "./sectorUtils";
import { requestSummary, requesterLine } from "./formUtils";
import { ApprovalBadge, PriorityBadge, SlaChip, TagList } from "./badges";
import { TypeTile } from "./SectorRequestCard";

// Linha da lista (histórico e pendências) — mesmo desenho da linha de chamado: barra de cor do
// status, número e situação, material e quem pediu, e à direita a data e o responsável.

export default function SectorRequestRow({ code, request: r, final, statusOf }) {
  const peek = usePeek();
  const selected = peek.current?.kind === "sector" && peek.current.id === r.id;
  return (
    <Link
      to={sectorPath(code, `/solicitacao/${r.id}`)}
      onClick={(e) => peek.handleClick(e, "sector", r.id)}
      className={`group flex items-center gap-3 px-4 py-3.5 transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-gray-800/60 ${selected ? "bg-brand-50/60 dark:bg-brand-900/10" : ""}`}
    >
      <div className="w-1 self-stretch shrink-0 rounded-full" style={{ backgroundColor: statusOf(r.status).color }} />
      <TypeTile photo={r.typePhoto} name={r.typeName} className="h-10 w-14" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-slate-400 dark:text-gray-500">{r.number}</span>
          <StatusPill status={r.status} statusOf={statusOf} />
          <ApprovalBadge status={r.approvalStatus} />
          <PriorityBadge priority={r.priority} quiet />
          <SlaChip dueAt={r.dueAt} final={final} quiet />
          <DeadlineChip date={r.deliveryDate} final={final} />
          <TagList tags={r.tags} max={3} />
        </div>
        <div className="mt-0.5 truncate text-sm font-medium text-slate-800 dark:text-gray-100">
          {r.typeName}
          <span className="font-normal text-slate-400 dark:text-gray-500"> · {requesterLine(r)}</span>
        </div>
        <div className="mt-0.5 truncate text-xs text-slate-400 dark:text-gray-500">{requestSummary(r) || r.categoryName || "—"}</div>
      </div>
      <div className="shrink-0 text-right">
        <div className="text-xs text-slate-500 dark:text-gray-400" title="Aberta em">{fmtDay(r.createdAt)}</div>
        {r.movedAt && <div className="text-[11px] text-slate-400 dark:text-gray-500" title="Última movimentação">mov. {fmtMoment(r.movedAt)}</div>}
        <div className="mt-0.5 max-w-[120px] truncate text-right text-xs text-slate-400 dark:text-gray-500">{r.assignedTo?.name || "—"}</div>
      </div>
      <ChevronRight size={16} className="shrink-0 text-slate-300 transition group-hover:text-brand-500 dark:text-gray-600 dark:group-hover:text-brand-400" />
    </Link>
  );
}
