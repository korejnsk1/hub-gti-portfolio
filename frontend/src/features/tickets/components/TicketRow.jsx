import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { ActiveOsTag, StatusBadge } from "../../../components/ui";
import { formatTicketOpenElapsed } from "../../../lib/statuses";
import { serverNow } from "../../../lib/serverTime";
import { statusColor } from "../utils";
import { usePeek } from "../../peek/PeekContext";
import SlaChip from "../../sla/SlaChip";
import { ApprovalBadge, PriorityBadge } from "./Badges";

export default function TicketRow({ ticket: t, unreadMsgCount = 0, onClearUnread }) {
  const peek = usePeek();
  const selected = peek.current?.kind === "ticket" && peek.current.id === t.id;
  return (
    <Link
      to={`/painel/chamado/${t.id}`}
      onClick={(e) => { onClearUnread?.(e); peek.handleClick(e, "ticket", t.id); }}
      className={`group flex items-center gap-3 px-4 py-3.5 hover:bg-slate-50 dark:hover:bg-gray-800/60 transition-colors duration-150 ${selected ? "bg-brand-50/60 dark:bg-brand-900/10" : ""}`}
    >
      <div className="flex gap-0.5 self-stretch shrink-0">
        <div className={`w-1 rounded-full ${statusColor(t.status)}`} />
        {(t.priority === "URGENT" || t.priority === "HIGH") && (
          <div className={`w-1 rounded-full ${t.priority === "URGENT" ? "bg-red-500" : "bg-orange-400"}`} />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-mono text-slate-400 dark:text-gray-500">{t.ticketNumber}</span>
          <StatusBadge status={t.status} flag={t.pauseFlag} />
          <ActiveOsTag activeWorkOrder={t.activeWorkOrder} />
          <PriorityBadge priority={t.priority} />
          <ApprovalBadge approvalStatus={t.approvalStatus} />
          <SlaChip ticket={t} />
          {unreadMsgCount > 0 && (
            <span className="inline-flex items-center justify-center h-4 min-w-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-none animate-pulse">
              {unreadMsgCount > 9 ? "9+" : unreadMsgCount}
            </span>
          )}
        </div>
        <div className="text-sm font-medium text-slate-800 dark:text-gray-100 mt-0.5 truncate">
          {t.requesterName}
          <span className="text-slate-400 dark:text-gray-500 font-normal"> · {t.department}</span>
        </div>
        <div className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">
          {t.category?.name}
          {t.subcategory ? ` · ${t.subcategory.name}` : ""}
        </div>
      </div>
      <div className="text-right shrink-0">
        <div className="text-xs text-slate-500 dark:text-gray-400">{formatTicketOpenElapsed(t, serverNow())}</div>
        <div className="text-xs text-slate-400 dark:text-gray-500 mt-0.5 max-w-[120px] truncate text-right">
          {t.technician?.name || "—"}
        </div>
      </div>
      <ChevronRight
        size={16}
        className="text-slate-300 dark:text-gray-600 group-hover:text-brand-500 dark:group-hover:text-brand-400 shrink-0 transition"
      />
    </Link>
  );
}
