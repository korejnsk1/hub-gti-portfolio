import { Link } from "react-router-dom";
import { Bell, CalendarClock, CalendarDays, PartyPopper, Plus } from "lucide-react";
import EmptyState from "../../components/kit/EmptyState";
import { parseDay } from "../calendar/dates";
import { StatusPill, sectorPath } from "./sectorUtils";
import { requestSummary, requesterLine } from "./formUtils";

// Painel do dia selecionado (mesmo desenho do painel do calendário da GTI): entregas de arte,
// eventos e lembretes do dia, com atalho para criar um lembrete naquela data.

function EventRow({ ev, code, statusOf, onOpenReminder }) {
  const body = (
    <>
      <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: ev.color }} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-slate-800 dark:text-gray-100">
          {ev.kind === "delivery" ? "Prazo" : ev.kind === "event" ? "Evento" : ev.reminder.title}
          {ev.request ? ` — ${ev.request.typeName}` : ""}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 dark:text-gray-400">
          {ev.request ? (
            <>
              <span className="font-mono">{ev.request.number}</span>
              <span className="truncate">{[requesterLine(ev.request), requestSummary(ev.request)].filter(Boolean).join(" · ")}</span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1"><Bell size={10} /> Lembrete</span>
          )}
        </span>
        {ev.request && <span className="mt-1.5 flex items-center gap-1.5">{ev.kind === "delivery" ? <CalendarClock size={11} className="text-slate-400" /> : <PartyPopper size={11} className="text-slate-400" />}<StatusPill status={ev.request.status} statusOf={statusOf} /></span>}
      </span>
    </>
  );
  const cls = "flex w-full items-start gap-3 rounded-xl border border-slate-100 p-3 text-left transition hover:border-slate-200 hover:bg-slate-50 dark:border-gray-800 dark:hover:border-gray-700 dark:hover:bg-gray-800/60";
  return (
    <li>
      {ev.request
        ? <Link to={sectorPath(code, `/solicitacao/${ev.request.id}`)} className={cls}>{body}</Link>
        : <button type="button" onClick={() => onOpenReminder(ev.reminder)} className={cls}>{body}</button>}
    </li>
  );
}

export default function SectorDayPanel({ code, day, events, canCreate, onNewReminder, onOpenReminder, statusOf }) {
  const title = parseDay(day).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return (
    <aside aria-label="Dia selecionado" className="card motion-fade flex flex-col gap-3 p-4 xl:sticky xl:top-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 first-letter:uppercase dark:text-gray-100">{title}</h2>
          <p className="text-xs text-slate-400 dark:text-gray-500">{events.length === 0 ? "Sem eventos" : `${events.length} ${events.length === 1 ? "evento" : "eventos"}`}</p>
        </div>
        {canCreate && (
          <button type="button" onClick={onNewReminder} title="Novo lembrete neste dia" className="btn-secondary shrink-0 gap-1 px-2.5 py-1.5 text-xs"><Plus size={13} /> Lembrete</button>
        )}
      </div>

      {events.length === 0 ? (
        <EmptyState icon={CalendarDays} title="Nada marcado para este dia" description={canCreate ? "Use “Lembrete” para criar um aviso nesta data." : undefined} />
      ) : (
        <ul className="space-y-2">{events.map((ev) => <EventRow key={ev.key} ev={ev} code={code} statusOf={statusOf} onOpenReminder={onOpenReminder} />)}</ul>
      )}
    </aside>
  );
}
