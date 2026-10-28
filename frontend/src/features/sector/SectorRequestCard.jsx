import { Link } from "react-router-dom";
import { History, ImageOff } from "lucide-react";
import Avatar from "../../components/kit/Avatar";
import { usePeek } from "../peek/PeekContext";
import { DeadlineChip, StatusPill, fmtDateTime, fmtDay, fmtMoment, sectorPath } from "./sectorUtils";
import { requestSummary, requesterLine } from "./formUtils";
import { ApprovalBadge, PriorityBadge, SlaChip, TagList } from "./badges";

// Cartão do quadro (mesmo desenho do cartão de chamado): material, quem pediu e o setor dele, prazo, número,
// data e hora da última movimentação (mudança de status) e responsável.
// Clique abre o resumo rápido (peek); Ctrl/⌘+clique abre a página completa. Com `onSelect` (prévia do
// fluxo, cartões fictícios) vira um botão que só avisa a tela: nada de link nem peek.

export function TypeTile({ photo, name, className = "h-6 w-6" }) {
  return photo ? (
    <img src={photo} alt="" title={name} loading="lazy" className={`${className} shrink-0 rounded-md object-cover`} />
  ) : (
    <span title={name} className={`${className} inline-flex shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-400 dark:bg-gray-700 dark:text-gray-500`}>
      <ImageOff size={12} />
    </span>
  );
}

export default function SectorRequestCard({ code, request: r, final, showStatus = false, statusOf, onSelect, selected: selectedProp }) {
  const peek = usePeek();
  const selected = onSelect ? !!selectedProp : peek.current?.kind === "sector" && peek.current.id === r.id;
  const className = `relative block w-full space-y-2 rounded-lg border bg-white p-2.5 text-left transition hover:border-brand-300 hover:shadow-card dark:bg-gray-800 dark:hover:border-brand-700 ${selected ? "border-brand-400 ring-1 ring-brand-300 dark:border-brand-600 dark:ring-brand-700" : "border-slate-200 dark:border-gray-700/50"}`;
  const body = (
    <>
      <div className="flex items-start gap-2">
        <TypeTile photo={r.typePhoto} name={r.typeName} className="mt-px h-8 w-10" />
        <div className="min-w-0">
          <p className="line-clamp-2 text-sm leading-snug text-slate-800 dark:text-gray-100">{r.typeName}</p>
          <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-gray-500">
            {[requesterLine(r), requestSummary(r)].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <ApprovalBadge status={r.approvalStatus} />
        <PriorityBadge priority={r.priority} quiet />
        <SlaChip dueAt={r.dueAt} final={final} quiet />
        <DeadlineChip date={r.deliveryDate} final={final} />
        <TagList tags={r.tags} />
        {showStatus && <StatusPill status={r.status} statusOf={statusOf} />}
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] text-slate-400 dark:text-gray-500">{r.number}</span>
        {r.movedAt && (
          <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-gray-400" title={`Última movimentação: ${fmtDateTime(r.movedAt)}`} aria-label={`Última movimentação ${fmtMoment(r.movedAt)}`}>
            <History size={11} className="shrink-0" /> {fmtMoment(r.movedAt)}
          </span>
        )}
        <Avatar name={r.assignedTo?.name} userId={r.assignedTo?.id > 0 ? r.assignedTo.id : undefined} src={r.assignedTo?.photoUrl} />
      </div>
    </>
  );

  if (onSelect) {
    return (
      <button type="button" onClick={() => onSelect(r)} aria-pressed={selected} aria-label={`${r.typeName} · ${r.number}`} className={className}>
        {body}
      </button>
    );
  }
  return (
    <Link to={sectorPath(code, `/solicitacao/${r.id}`)} onClick={(e) => peek.handleClick(e, "sector", r.id)} title={`Aberto em ${fmtDay(r.createdAt)}`} className={className}>
      {body}
    </Link>
  );
}
