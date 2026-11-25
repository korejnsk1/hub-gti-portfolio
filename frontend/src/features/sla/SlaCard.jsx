import { useState } from "react";
import { ChevronDown, MessageSquareWarning, Moon, PauseCircle, Timer } from "lucide-react";
import { useToast } from "../../context/ToastContext";
import { serverNow } from "../../lib/serverTime";
import SectionCard from "../../components/kit/SectionCard";
import { SLA_REASONS, isOpenAt, nextOpenAt } from "./slaCore";
import SlaJustifyDialog from "./SlaJustifyDialog";
import SlaMeters from "./SlaMeters";
import { EVENT_LABEL, EVENT_TONE, fullDate, isBreached } from "./slaText";
import { useSla, viewFor } from "./useSla";

// SLA na tela do chamado: quanto do prazo já foi, por que o relógio está parado, a justificativa do atraso e a
// linha do tempo (só a equipe recebe estes dados da API).

const DOT = { good: "bg-emerald-600", warn: "bg-amber-500", bad: "bg-red-600" };

function Events({ events }) {
  const [open, setOpen] = useState(false);
  if (!events?.length) return null;
  return (
    <div className="border-t border-slate-100 pt-3 dark:border-gray-800">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex items-center gap-1 text-xs font-medium text-slate-500 transition hover:text-slate-800 dark:text-gray-400 dark:hover:text-gray-100">
        <ChevronDown size={13} className={`transition-transform ${open ? "" : "-rotate-90"}`} /> Linha do tempo do SLA ({events.length})
      </button>
      {open && (
        <ol className="mt-3 space-y-2.5">
          {events.map((e) => (
            <li key={e.id} className="flex gap-2.5 text-xs">
              <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${DOT[EVENT_TONE[e.type]] ?? "bg-slate-300 dark:bg-gray-600"}`} />
              <div className="min-w-0">
                <p className="text-slate-700 dark:text-gray-200">
                  <span className="font-medium">{EVENT_LABEL[e.type] ?? e.type}</span>
                  {e.note && <span className="text-slate-500 dark:text-gray-400"> — {e.note}</span>}
                </p>
                <p className="text-slate-400 dark:text-gray-500">
                  {fullDate(e.createdAt)}{e.actor ? ` · ${e.actor.name}` : ""}
                  {e.deadline && ["START", "RESUME", "REOPEN", "RECALC"].includes(e.type) ? ` · prazo ${fullDate(e.deadline)}` : ""}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Notice({ icon: Icon, children }) {
  return <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-gray-400"><Icon size={13} className="mt-px shrink-0" /> <span>{children}</span></p>;
}

export default function SlaCard({ ticket, canJustify, onChanged }) {
  const sla = useSla();
  const toast = useToast();
  const [justifying, setJustifying] = useState(false);
  const now = serverNow();
  const view = viewFor(sla, ticket, now);

  if (!sla.enabled) return null;
  if (!view) {
    if (ticket.approvalStatus !== "PENDING") return null;
    return <SectionCard icon={Timer} title="SLA"><Notice icon={PauseCircle}>O prazo começa a contar quando o chamado for aprovado.</Notice></SectionCard>;
  }

  const breached = isBreached(view);
  const reason = SLA_REASONS.find((r) => r.key === ticket.sla.reason);
  const running = !view.main.doneAt && !view.main.paused;
  return (
    <SectionCard
      icon={Timer} title="SLA"
      action={breached && canJustify && (
        <button type="button" onClick={() => setJustifying(true)} className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">
          <MessageSquareWarning size={13} /> {reason ? "Editar justificativa" : "Justificar atraso"}
        </button>
      )}
    >
      <SlaMeters view={view} />
      {view.main.paused && <Notice icon={PauseCircle}>Relógio parado enquanto o chamado está pausado; o prazo é empurrado ao retomar.</Notice>}
      {running && !isOpenAt(sla.cal, now) && <Notice icon={Moon}>Fora do expediente: o prazo volta a contar {fullDate(nextOpenAt(sla.cal, now))}.</Notice>}
      {breached && reason && (
        <div className="border-l-2 border-slate-200 pl-3 dark:border-gray-700">
          <p className="text-[11px] font-medium text-slate-400 dark:text-gray-500">Motivo do atraso</p>
          <p className="text-sm text-slate-800 dark:text-gray-100">{reason.label}</p>
          {ticket.sla.reasonNote && <p className="whitespace-pre-wrap break-words text-xs text-slate-500 dark:text-gray-400">{ticket.sla.reasonNote}</p>}
        </div>
      )}
      <Events events={ticket.slaEvents} />
      {justifying && (
        <SlaJustifyDialog
          ticket={ticket}
          onClose={() => setJustifying(false)}
          onSaved={() => { setJustifying(false); toast({ message: "Justificativa salva", type: "success" }); onChanged(); }}
        />
      )}
    </SectionCard>
  );
}
