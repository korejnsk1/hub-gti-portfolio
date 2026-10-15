import { Link } from "react-router-dom";
import { Clock, Eye } from "lucide-react";
import { StatusBadge } from "../../../components/ui";
import Avatar from "../../../components/kit/Avatar";
import { categoryIcon, categoryTone } from "../../../lib/categoryTheme";
import { usePeek } from "../../peek/PeekContext";
import SelectCheck from "../../selection/SelectCheck";
import { useSelection } from "../../selection/SelectionContext";
import AgeChip from "./AgeChip";
import OsLine from "./OsLine";
import PriorityIcon from "./PriorityIcon";
import { fmtDateShort } from "../utils";

// Cartão mínimo do quadro (estilo Jira): assunto, solicitante, número, prioridade e quem
// atende. Selos extras (status, OS, aprovação, mensagens novas) só aparecem quando existem.
// O clique navega para o chamado; mudar de status continua só pela tela do chamado
// (as regras de transição estão espalhadas em vários endpoints, ver ticketStateMachine.js).

export default function TicketCard({ ticket: t, unreadMsgCount = 0, onClearUnread, showStatus = false }) {
  const title = t.subcategory?.name ?? t.category?.name ?? "Chamado";
  const CategoryIcon = categoryIcon(t.category);
  const peek = usePeek();
  const sel = useSelection();
  const picked = sel.has(t.id);
  const selected = peek.current?.kind === "ticket" && peek.current.id === t.id;
  return (
    <Link
      to={`/painel/chamado/${t.id}`}
      onClick={(e) => { if (sel.handleClick(e, t.id)) return; onClearUnread?.(e); peek.handleClick(e, "ticket", t.id); }}
      title={`Aberto em ${fmtDateShort(t.openedAt)}`}
      className={`relative block space-y-2 rounded-lg border bg-white p-2.5 transition ${picked ? "!border-brand-500 !bg-brand-50 dark:!bg-brand-900/20" : ""} hover:border-brand-300 hover:shadow-card dark:bg-gray-800 dark:hover:border-brand-700 ${selected ? "border-brand-400 ring-1 ring-brand-300 dark:border-brand-600 dark:ring-brand-700" : "border-slate-200 dark:border-gray-700/50"}`}
    >
      <SelectCheck id={t.id} label={`Selecionar chamado ${t.ticketNumber}`} />
      <div className="flex items-start gap-2">
        <span
          title={t.category?.name}
          className={`mt-px inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${categoryTone(t.category)}`}
        >
          <CategoryIcon size={14} />
        </span>
        <div className="min-w-0">
          <p className="line-clamp-2 text-sm leading-snug text-slate-800 dark:text-gray-100">{title}</p>
          <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-gray-500">
            {t.requesterName}{t.department ? ` · ${t.department}` : ""}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <AgeChip ticket={t} />
        {showStatus && (t.status === "VIEWED" ? (
          <span title="Visualizado" aria-label="Visualizado" className="inline-flex text-slate-500 dark:text-gray-400">
            <Eye size={14} />
          </span>
        ) : (
          <StatusBadge status={t.status} />
        ))}
      </div>
      <OsLine activeWorkOrder={t.activeWorkOrder} />

      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <PriorityIcon priority={t.priority} />
          <span className="font-mono text-[11px] text-slate-400 dark:text-gray-500">{t.ticketNumber}</span>
          {t.approvalStatus === "PENDING" && (
            <span title="Aguardando aprovação do chefe" className="text-amber-500"><Clock size={11} /></span>
          )}
          {unreadMsgCount > 0 && (
            <span className="inline-flex h-4 min-w-4 animate-pulse items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white">
              {unreadMsgCount > 9 ? "9+" : unreadMsgCount}
            </span>
          )}
        </div>
        <Avatar name={t.technician?.name} userId={t.technician?.id} />
      </div>
    </Link>
  );
}
