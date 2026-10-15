import { useEffect, useState } from "react";
import { Calendar as CalendarIcon } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { Spinner } from "../../components/ui";
import { usePeek } from "../peek/PeekContext";
import CalendarToolbar from "./CalendarToolbar";
import DayPanel from "./DayPanel";
import PeriodGrid from "./PeriodGrid";
import { CreateReminderModal, ViewReminderModal } from "./ReminderModals";
import { todayStr } from "./dates";
import useCalendar from "./useCalendar";

// Calendário: agenda compartilhada da equipe (OS com data de evento) e lembretes. Mês ou semana,
// filtros por tipo/técnico, painel do dia ao lado e resumo rápido da OS sem sair da página.
// Atalhos: ← → mudam o período e T volta para hoje.

const FULL_STAFF_ROLES = ["TECHNICIAN", "ADMIN"];

export default function CalendarPage() {
  const { user } = useAuth();
  const peek = usePeek();
  const isFullStaff = FULL_STAFF_ROLES.includes(user?.role);
  const cal = useCalendar({ isFullStaff });
  const [technicians, setTechnicians] = useState([]);
  const [modalDate, setModalDate] = useState(null);
  const [viewReminder, setViewReminder] = useState(null);

  useEffect(() => {
    if (!isFullStaff) return;
    api.get("/technicians").then((r) => setTechnicians(r.data)).catch(() => {});
  }, [isFullStaff]);

  // Atalhos de teclado (ignorados com janela aberta, painel de OS aberto ou digitando)
  useEffect(() => {
    const onKey = (e) => {
      const el = e.target;
      const typing = el?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el?.tagName);
      if (typing || e.metaKey || e.ctrlKey || e.altKey || modalDate || viewReminder || peek.current) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); cal.step(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); cal.step(1); }
      else if (e.key === "t" || e.key === "T") cal.goToday();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cal.step, cal.goToday, modalDate, viewReminder, peek.current]);

  const today = todayStr();
  const dayEvents = cal.eventsOn(cal.selected);
  const openEvent = (ev) => (ev.kind === "os" ? peek.open("os", ev.id) : setViewReminder(ev.reminder));

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-4 p-4 md:p-6">
        <div className="flex items-center gap-2">
          <CalendarIcon size={20} className="text-brand-600" />
          <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Calendário</h1>
        </div>

        <CalendarToolbar cal={cal} isFullStaff={isFullStaff} technicians={technicians} />

        {cal.loading ? (
          <div className="flex items-center justify-center py-16"><Spinner className="h-8 w-8" /></div>
        ) : (
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="min-w-0 space-y-3">
              {cal.visible.length === 0 && (
                <p className="rounded-xl bg-white px-4 py-2.5 text-center text-sm text-slate-400 shadow-card dark:bg-gray-900 dark:text-gray-500">
                  {cal.hasAny ? "Nenhum evento com os filtros atuais" : cal.view === "week" ? "Nenhum evento nesta semana" : "Nenhum evento neste mês"}
                </p>
              )}
              <div key={`${cal.view}-${cal.label}`} className="motion-fade">
              <PeriodGrid
                weeks={cal.weeks}
                view={cal.view}
                cursor={cal.cursor}
                today={today}
                selected={cal.selected}
                events={cal.visible}
                onSelectDay={cal.setSelected}
                onAddAt={isFullStaff ? setModalDate : undefined}
                onOpenEvent={openEvent}
              />
              </div>
            </div>
            <DayPanel key={cal.selected} day={cal.selected} events={dayEvents} canCreate={isFullStaff} onNewReminder={() => setModalDate(cal.selected)} onOpenEvent={openEvent} />
          </div>
        )}
      </main>

      {modalDate && (
        <CreateReminderModal
          initialDate={modalDate}
          onClose={() => setModalDate(null)}
          onCreated={(r) => { cal.addReminder(r); cal.setSelected(String(r.date).slice(0, 10)); setModalDate(null); }}
        />
      )}

      {viewReminder && (
        <ViewReminderModal
          reminder={viewReminder}
          canDelete={user?.role === "ADMIN" || viewReminder.createdById === user?.id}
          onClose={() => setViewReminder(null)}
          onDeleted={(id) => { cal.removeReminder(id); setViewReminder(null); }}
        />
      )}
    </div>
  );
}
