import { ArrowRight, CheckCircle2, Circle, FileText, MessageSquare, Shield, ShieldCheck, ShieldX, Trash2, UserCheck } from "lucide-react";
import { Linkify } from "../../components/ui";
import { STATUS_LABEL, STATUS_ORDER, statusIndex } from "../../lib/statuses";
import { STATUS_DESC } from "./constants";
import { fmtDateTime } from "./utils";

// Aba "Atividade": o andamento do chamado (etapas, aprovação e técnico) e o histórico de
// mudanças com as notas internas.

function Step({ icon, tone, last, children }) {
  return (
    <li className="flex gap-3">
      <div className="flex flex-col items-center">
        <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${tone}`}>{icon}</div>
        {!last && <div className="my-1 min-h-[24px] w-0.5 flex-1 bg-slate-200 dark:bg-gray-700" />}
      </div>
      <div className="min-w-0 pb-4">{children}</div>
    </li>
  );
}

const TONE_DONE = "border-brand-600 bg-brand-600 text-white";
const TONE_TODO = "border-slate-200 bg-white text-slate-300 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-600";

function Timeline({ ticket }) {
  const isCancelled = ticket.status === "CANCELADO";
  const isPaused = ticket.status === "PAUSADO" || ticket.status === "MANUTENCAO";
  // Pausado/em manutenção não têm posição própria na linha: mostra o avanço até onde estava
  const currentIdx = statusIndex(isPaused ? (ticket.previousStatus || ticket.status) : ticket.status);
  const needsApproval = ticket.approvalStatus && ticket.approvalStatus !== "NOT_REQUIRED";
  const isRejected = ticket.approvalStatus === "REJECTED";
  const steps = STATUS_ORDER.filter(
    (s) => (s !== "EN_ROUTE" || (ticket.presential && !ticket.isRemote)) && (s !== "CANCELADO" || isCancelled),
  );
  const at = { OPEN: ticket.openedAt, VIEWED: ticket.viewedAt, EN_ROUTE: ticket.enRouteAt, IN_SERVICE: ticket.inServiceAt, COMPLETED: ticket.completedAt };
  const hasGti = ticket.approvals?.some((a) => a.isGtiApproval) ?? false;
  const who = hasGti ? "Chefe de Setor e GTI" : "Chefe de Setor";
  const approval = {
    APPROVED: { label: `Autorizado pelo ${who}`, desc: hasGti ? "Solicitação autorizada — OS criada automaticamente" : "Solicitação autorizada — encaminhada para a GTI", tone: TONE_DONE, icon: <ShieldCheck size={13} /> },
    REJECTED: { label: "Reprovado", desc: ticket.approvalNote ? `Motivo: ${ticket.approvalNote}` : "Solicitação não autorizada", tone: "border-red-500 bg-red-500 text-white", icon: <ShieldX size={13} /> },
  }[ticket.approvalStatus] ?? {
    label: `Aguardando aprovação do ${who}`, desc: `Aguardando decisão do ${who}`,
    tone: "border-slate-300 bg-slate-50 text-slate-400 dark:border-gray-600 dark:bg-gray-800", icon: <Shield size={13} />,
  };

  const rows = [];
  steps.forEach((s, i) => {
    const last = i === steps.length - 1;
    const done = !isRejected && (isCancelled ? (s === "CANCELADO" || s === "OPEN" || !!at[s]) : statusIndex(s) <= currentIdx);
    if (needsApproval && s === "VIEWED") {
      rows.push(
        <Step key="approval" icon={approval.icon} tone={approval.tone}>
          <p className="text-sm font-medium leading-7 text-slate-900 dark:text-gray-100">{approval.label}</p>
          <p className="-mt-1 text-xs text-slate-500 dark:text-gray-500">
            {approval.desc}
            {ticket.approvalStatus === "APPROVED" && ticket.approvalDecidedAt && <span className="ml-2 text-slate-400 dark:text-gray-600">· {fmtDateTime(ticket.approvalDecidedAt)}</span>}
          </p>
        </Step>,
      );
    }
    if (!isRejected || s === "OPEN") {
      rows.push(
        <Step key={s} icon={done ? <CheckCircle2 size={14} /> : <Circle size={14} />} tone={done ? TONE_DONE : TONE_TODO} last={last && !(s === "VIEWED" && ticket.technician)}>
          <p className={`text-sm font-medium leading-7 ${done ? "text-slate-900 dark:text-gray-100" : "text-slate-400 dark:text-gray-600"}`}>{STATUS_LABEL[s]}</p>
          <p className="-mt-1 text-xs text-slate-500 dark:text-gray-500">
            {STATUS_DESC[s]}
            {done && at[s] && <span className="ml-2 text-slate-400 dark:text-gray-600">· {fmtDateTime(at[s])}</span>}
          </p>
          {s === "COMPLETED" && done && ticket.completionNote && (
            <div className="mt-2 border-l-2 border-brand-500 pl-3">
              <p className="mb-0.5 text-xs font-semibold text-slate-600 dark:text-gray-300">Instruções do técnico</p>
              <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700 dark:text-gray-200"><Linkify text={ticket.completionNote} /></p>
            </div>
          )}
        </Step>,
      );
    }
    if (s === "VIEWED" && ticket.technician && !isRejected) {
      rows.push(
        <Step key="tech" icon={<UserCheck size={13} />} tone="border-brand-400 bg-brand-50 text-brand-500 dark:bg-brand-900/20 dark:text-brand-400" last={last}>
          <p className="text-sm font-medium leading-7 text-slate-900 dark:text-gray-100">Técnico responsável atribuído</p>
          <p className="-mt-1 text-xs text-slate-500 dark:text-gray-500">
            {ticket.technician.name}
            {ticket.unit && <span className="text-slate-400 dark:text-gray-600"> · {ticket.unit.name}</span>}
          </p>
        </Step>,
      );
    }
  });
  return <ol>{rows}</ol>;
}

function History({ ticket, ticketId, canDeleteNotes, onDeleteNote, onLightbox }) {
  const items = ticket.history;
  return (
    <ol className="space-y-3">
      {items.map((h, i) => {
        const hasNote = !!h.internalNote;
        const Icon = hasNote ? MessageSquare : !h.fromStatus ? FileText : ArrowRight;
        return (
          <li key={h.id} className="flex gap-3">
            <div className="flex flex-col items-center">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400"><Icon size={12} /></div>
              {i < items.length - 1 && <div className="my-1 min-h-[16px] w-px flex-1 bg-slate-300 dark:bg-gray-600" />}
            </div>
            <div className="min-w-0 flex-1 pb-1">
              <p className="text-sm font-medium text-slate-800 dark:text-gray-100">
                {h.fromStatus && <><span className="text-slate-400 dark:text-gray-500">{STATUS_LABEL[h.fromStatus]}</span>{" → "}</>}
                {STATUS_LABEL[h.toStatus]}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">
                {fmtDateTime(h.createdAt)}{h.actor && <span> · {h.actor.name}</span>}
              </p>
              {(h.internalNote || h.internalNoteImage) && (
                <div className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:bg-gray-800/70 dark:text-gray-200">
                  <MessageSquare size={11} className="mt-0.5 shrink-0 text-slate-400" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    {h.internalNote && <p className="whitespace-pre-wrap break-words">{h.internalNote}</p>}
                    {h.internalNoteImage && (
                      <img
                        src={`/api/tickets/${ticketId}/history/${h.id}/image`}
                        alt="Anexo da nota interna"
                        className="h-16 w-16 cursor-zoom-in rounded object-cover"
                        onClick={() => onLightbox(`/api/tickets/${ticketId}/history/${h.id}/image`)}
                      />
                    )}
                  </div>
                  {canDeleteNotes && (
                    <button type="button" onClick={() => onDeleteNote(h)} title="Excluir nota" aria-label="Excluir nota" className="shrink-0 text-slate-400 transition hover:text-red-600 dark:hover:text-red-400">
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export default function ActivityTab({ ticket, ticketId, canDeleteNotes, onDeleteNote, onLightbox }) {
  return (
    <div className="h-full space-y-6 overflow-y-auto px-4 py-4">
      <section>
        <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-gray-500">Andamento</h3>
        <Timeline ticket={ticket} />
      </section>
      <section>
        <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-gray-500">Histórico</h3>
        <History ticket={ticket} ticketId={ticketId} canDeleteNotes={canDeleteNotes} onDeleteNote={onDeleteNote} onLightbox={onLightbox} />
      </section>
    </div>
  );
}
