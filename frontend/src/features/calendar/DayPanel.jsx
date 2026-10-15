import { Bell, CalendarDays, Clock, MapPin, Plus } from "lucide-react";
import Avatar from "../../components/kit/Avatar";
import EmptyState from "../../components/kit/EmptyState";
import { OS_STATUS_LABEL } from "../../lib/osConstants";
import { parseDay, timeOf } from "./dates";

// Painel do dia selecionado: o que acontece nele (OS e lembretes), com atalho para criar um
// lembrete naquela data. Clicar numa OS abre o resumo rápido; num lembrete, os detalhes dele.

function EventRow({ ev, day, onOpen }) {
  const multi = ev.startDate.getTime() !== ev.endDate.getTime();
  const time = timeOf(ev.rawStart);
  const place = ev.kind === "os" ? ev.os.formData?.local : null;
  return (
    <li>
      <button type="button" onClick={() => onOpen(ev)} className="flex w-full items-start gap-3 rounded-xl border border-slate-100 p-3 text-left transition hover:border-slate-200 hover:bg-slate-50 dark:border-gray-800 dark:hover:border-gray-700 dark:hover:bg-gray-800/60">
        <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: ev.color }} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-slate-800 dark:text-gray-100">{ev.title}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 dark:text-gray-400">
            {ev.kind === "os" ? (
              <>
                <span className="font-mono">{ev.os.osNumber}</span>
                <span>{ev.os.tipo?.name}</span>
                <span>{OS_STATUS_LABEL[ev.os.status] ?? ev.os.status}</span>
              </>
            ) : (
              <span className="inline-flex items-center gap-1"><Bell size={10} /> Lembrete · {ev.reminder.isPublic ? "público" : "restrito"}</span>
            )}
            {time && <span className="inline-flex items-center gap-1"><Clock size={10} /> {time}</span>}
            {multi && <span>até {ev.endDate.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</span>}
            {place && <span className="inline-flex min-w-0 items-center gap-1"><MapPin size={10} className="shrink-0" /><span className="truncate">{String(place).split("\n")[0]}</span></span>}
          </span>
          {ev.kind === "os" && ev.os.tecnicos?.length > 0 && (
            <span className="mt-1.5 flex items-center gap-1.5">
              {ev.os.tecnicos.slice(0, 4).map((t) => <Avatar key={t.id} name={t.name} userId={t.id} size="sm" />)}
              {ev.os.tecnicos.length > 4 && <span className="text-[10px] text-slate-400">+{ev.os.tecnicos.length - 4}</span>}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

export default function DayPanel({ day, events, canCreate, onNewReminder, onOpenEvent }) {
  const date = parseDay(day);
  const title = date.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return (
    <aside aria-label="Dia selecionado" className="card motion-fade flex flex-col gap-3 p-4 xl:sticky xl:top-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold capitalize text-slate-900 dark:text-gray-100">{title}</h2>
          <p className="text-xs text-slate-400 dark:text-gray-500">{events.length === 0 ? "Sem eventos" : `${events.length} ${events.length === 1 ? "evento" : "eventos"}`}</p>
        </div>
        {canCreate && (
          <button type="button" onClick={onNewReminder} title="Novo lembrete neste dia" className="btn-secondary shrink-0 gap-1 px-2.5 py-1.5 text-xs"><Plus size={13} /> Lembrete</button>
        )}
      </div>

      {events.length === 0 ? (
        <EmptyState icon={CalendarDays} title="Nada marcado para este dia" description={canCreate ? "Use “Lembrete” para criar um aviso nesta data." : undefined} />
      ) : (
        <ul className="space-y-2">{events.map((ev) => <EventRow key={ev.key} ev={ev} day={day} onOpen={onOpenEvent} />)}</ul>
      )}
    </aside>
  );
}
