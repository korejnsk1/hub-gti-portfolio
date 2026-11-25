import { Link } from "react-router-dom";
import { Clock, Eye } from "lucide-react";
import { STATUS_LABEL, StatusBadge } from "../../../components/ui";
import Avatar from "../../../components/kit/Avatar";
import { categoryIcon, categoryTone } from "../../../lib/categoryTheme";
import { usePeek } from "../../peek/PeekContext";
import SelectCheck from "../../selection/SelectCheck";
import { useSelection } from "../../selection/SelectionContext";
import SlaChip from "../../sla/SlaChip";
import { useSlaView } from "../../sla/useSla";
import AgeChip from "./AgeChip";
import OsLine from "./OsLine";
import PriorityIcon from "./PriorityIcon";
import { fmtDateShort } from "../utils";

// Cartão mínimo do quadro (estilo Jira): assunto, solicitante, número, prioridade e quem
// atende. Selos extras (status, OS, aprovação, mensagens novas) só aparecem quando existem.
// O clique navega para o chamado. Arrastar entre colunas muda o status (regras em ../boardMoves.js);
// o que pede mais que um motivo (ex.: baixa de itens do estoque) continua na tela do chamado.

// Em atendimento (IN_SERVICE): bolinha verde pulsando; qualquer outro status: aro cinza vazio
function ServiceDot({ status }) {
  const on = status === "IN_SERVICE";
  const label = on ? "Em atendimento" : `Fora de atendimento (${STATUS_LABEL[status] ?? status})`;
  return (
    <span title={label} aria-label={label} role="img" className="relative inline-flex h-2.5 w-2.5 shrink-0">
      {on ? (
        <>
          <span className="absolute inset-0 rounded-full bg-emerald-400 opacity-75 motion-safe:animate-ping" />
          <span className="relative h-2.5 w-2.5 rounded-full bg-emerald-500" />
        </>
      ) : (
        <span className="h-2.5 w-2.5 rounded-full border-2 border-slate-400 dark:border-gray-500" />
      )}
    </span>
  );
}

export default function TicketCard({ ticket: t, unreadMsgCount = 0, onClearUnread, showStatus = false }) {
  const title = t.subcategory?.name ?? t.category?.name ?? "Chamado";
  const CategoryIcon = categoryIcon(t.category);
  const peek = usePeek();
  const sel = useSelection();
  const late = useSlaView(t)?.main.status === "late";
  const picked = sel.has(t.id);
  const selected = peek.current?.kind === "ticket" && peek.current.id === t.id;
  return (
    <Link
      to={`/painel/chamado/${t.id}`}
      onClick={(e) => { if (sel.handleClick(e, t.id)) return; onClearUnread?.(e); peek.handleClick(e, "ticket", t.id); }}
      title={`Aberto em ${fmtDateShort(t.openedAt)}`}
      className={`relative block space-y-2 rounded-lg border bg-white p-2.5 transition ${picked ? "!border-brand-500 !bg-brand-50 dark:!bg-brand-900/20" : ""} hover:border-brand-300 hover:shadow-card dark:bg-gray-800 dark:hover:border-brand-700 ${late ? "border-l-[3px] !border-l-red-500" : ""} ${selected ? "border-brand-400 ring-1 ring-brand-300 dark:border-brand-600 dark:ring-brand-700" : "border-slate-200 dark:border-gray-700/50"}`}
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
        <SlaChip ticket={t} quiet />
        <AgeChip ticket={t} />
        {/* Na coluna "Pausado" o selo diz o motivo: pausa comum, manutenção ou a flag escolhida */}
        {(showStatus || t.status === "PAUSADO" || t.status === "MANUTENCAO") && (t.status === "VIEWED" ? (
          <span title="Visualizado" aria-label="Visualizado" className="inline-flex text-slate-500 dark:text-gray-400">
            <Eye size={14} />
          </span>
        ) : (
          <StatusBadge status={t.status} flag={t.pauseFlag} />
        ))}
      </div>
      <OsLine activeWorkOrder={t.activeWorkOrder} osSteps={t.osSteps} />

      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <ServiceDot status={t.status} />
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
