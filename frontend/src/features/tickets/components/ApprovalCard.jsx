import { Clock, ShieldCheck, ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { Linkify } from "../../../components/ui";

// ── Card de aprovação ──────────────────────────────────────────────────────
export default function ApprovalCard({ ticket, onApprove, onReject, acting }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-start gap-4">
        {/* Ícone + info principal */}
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400">
            <ShieldCheck size={18} />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs text-slate-400 dark:text-gray-500">{ticket.ticketNumber}</span>
              <span className="rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 px-2 py-0.5 text-xs font-medium">Aguardando aprovação</span>
            </div>
            <p className="font-semibold text-slate-900 dark:text-gray-100 text-sm mt-0.5">{ticket.requesterName}</p>
            <p className="text-xs text-slate-500 dark:text-gray-400">{ticket.department} · {ticket.category?.name} → {ticket.subcategory?.name}</p>
            <p className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">
              <Clock size={10} className="inline mr-1" />
              {new Date(ticket.openedAt).toLocaleString("pt-BR")}
            </p>
          </div>
        </div>

        {/* Ações */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={onApprove}
            disabled={acting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 text-xs font-semibold transition disabled:opacity-50"
          >
            <ThumbsUp size={13} /> Aprovar
          </button>
          <button
            onClick={onReject}
            disabled={acting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-900/40 text-red-700 dark:text-red-400 ring-1 ring-red-200 dark:ring-red-800 px-3 py-2 text-xs font-semibold transition disabled:opacity-50"
          >
            <ThumbsDown size={13} /> Reprovar
          </button>
        </div>
      </div>

      {/* Detalhes expandíveis */}
      {ticket.freeTextDescription && (
        <>
          <button
            onClick={() => setExpanded((v) => !v)}
            className="w-full px-5 py-2 text-xs text-brand-600 dark:text-brand-400 hover:underline text-left border-t border-slate-100 dark:border-gray-700"
          >
            {expanded ? "Ocultar detalhes ▲" : "Ver detalhes da solicitação ▼"}
          </button>
          {expanded && (
            <div className="px-5 pb-4">
              <div className="rounded-xl bg-slate-50 dark:bg-gray-800 border border-slate-200 dark:border-gray-700 px-4 py-3">
                <p className="text-xs font-medium text-slate-500 dark:text-gray-400 mb-1">Dados informados pelo solicitante</p>
                <p className="text-sm text-slate-700 dark:text-gray-200 whitespace-pre-wrap"><Linkify text={ticket.freeTextDescription} /></p>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
