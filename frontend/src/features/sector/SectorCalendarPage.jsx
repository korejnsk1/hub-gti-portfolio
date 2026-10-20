import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Bell, Calendar as CalendarIcon, CalendarClock, ChevronLeft, ChevronRight, PartyPopper } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { Spinner } from "../../components/ui";
import Chip from "../../components/kit/Chip";
import Segmented from "../../components/kit/Segmented";
import PeriodGrid from "../calendar/PeriodGrid";
import { CreateReminderModal, ViewReminderModal } from "../calendar/ReminderModals";
import { todayStr } from "../calendar/dates";
import SectorDayPanel from "./SectorDayPanel";
import useSectorCalendar from "./useSectorCalendar";
import { FeatureOff, SectorLoading, isSectorStaff, sectorPath, useSectorConfig } from "./sectorUtils";
import { semanticField } from "./formUtils";

// Calendário do setor — mesmo desenho do calendário da GTI (grade com barras, painel do dia, atalhos
// ← → e T), mas com a agenda do módulo: prazo de entrega da arte, data do evento e lembretes da equipe.
// Não mistura com OS, eventos ou lembretes da GTI.

const VIEWS = [{ key: "month", label: "Mês" }, { key: "week", label: "Semana" }];
const iconBtn = "rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-200/60 dark:text-gray-400 dark:hover:bg-gray-800";

export default function SectorCalendarPage() {
  const { code } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const staff = isSectorStaff(user, code);
  const { config, error, statusOf } = useSectorConfig(code);
  const cal = useSectorCalendar(code, statusOf);
  const [modalDate, setModalDate] = useState(null);
  const [viewReminder, setViewReminder] = useState(null);

  // Atalhos de teclado (ignorados com janela aberta ou digitando)
  useEffect(() => {
    const onKey = (e) => {
      const el = e.target;
      const typing = el?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el?.tagName);
      if (typing || e.metaKey || e.ctrlKey || e.altKey || modalDate || viewReminder) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); cal.step(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); cal.step(1); }
      else if (e.key === "t" || e.key === "T") cal.goToday();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cal.step, cal.goToday, modalDate, viewReminder]);

  if (!config) return <SectorLoading error={error} />;
  if (config.settings.features?.calendar === false) return <FeatureOff config={config} feature="calendar" />;

  const today = todayStr();
  // Só aparecem as datas que o formulário do módulo tem (campos especiais Prazo e Data do evento)
  const deadlineLabel = semanticField(config, "deliveryDate")?.label;
  const eventLabel = semanticField(config, "eventDate")?.label;
  const dayEvents = cal.eventsOn(cal.selected);
  const openEvent = (ev) => (ev.request ? nav(sectorPath(code, `/solicitacao/${ev.request.id}`)) : setViewReminder(ev.reminder));
  const toggle = (key) => cal.setFilters({ ...cal.filters, [key]: !cal.filters[key] });
  const dot = (color) => <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />;

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-4 p-4 md:p-6">
        <div className="flex items-center gap-2">
          <CalendarIcon size={20} className="text-brand-600" />
          <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Calendário · {config.name}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => cal.step(-1)} title="Anterior (←)" aria-label="Período anterior" className={iconBtn}><ChevronLeft size={17} /></button>
            <button type="button" onClick={() => cal.step(1)} title="Próximo (→)" aria-label="Próximo período" className={iconBtn}><ChevronRight size={17} /></button>
            <button type="button" onClick={cal.goToday} title="Voltar para hoje (T)" className="ml-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700">Hoje</button>
          </div>
          <h2 className="min-w-[10rem] text-sm font-semibold text-slate-800 first-letter:uppercase dark:text-gray-100" aria-live="polite">{cal.label}</h2>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            {deadlineLabel && <Chip active={cal.filters.delivery} onClick={() => toggle("delivery")} icon={CalendarClock}>{deadlineLabel}</Chip>}
            {eventLabel && <Chip active={cal.filters.event} onClick={() => toggle("event")} icon={PartyPopper}>{eventLabel}</Chip>}
            <Chip active={cal.filters.reminder} onClick={() => toggle("reminder")} icon={Bell}>Lembretes</Chip>
            <Segmented options={VIEWS} value={cal.view} onChange={cal.setView} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-gray-500">
          {deadlineLabel && <span className="inline-flex items-center gap-1.5">{dot("#0ea5e9")} {deadlineLabel}</span>}
          {eventLabel && <span className="inline-flex items-center gap-1.5">{dot("#8b5cf6")} {eventLabel}</span>}
          <span className="inline-flex items-center gap-1.5"><Bell size={10} /> Lembrete</span>
        </div>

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
                  weeks={cal.weeks} view={cal.view} cursor={cal.cursor} today={today} selected={cal.selected}
                  events={cal.visible} onSelectDay={cal.setSelected}
                  onAddAt={staff ? setModalDate : undefined} onOpenEvent={openEvent}
                />
              </div>
            </div>
            <SectorDayPanel
              key={cal.selected} code={code} day={cal.selected} events={dayEvents} statusOf={statusOf}
              canCreate={staff} onNewReminder={() => setModalDate(cal.selected)} onOpenReminder={setViewReminder}
            />
          </div>
        )}
      </main>

      {modalDate && (
        <CreateReminderModal
          sectorCode={code} initialDate={modalDate} onClose={() => setModalDate(null)}
          onCreated={(r) => { cal.addReminder(r); cal.setSelected(String(r.date).slice(0, 10)); setModalDate(null); }}
        />
      )}
      {viewReminder && (
        <ViewReminderModal
          sectorCode={code} reminder={viewReminder} canDelete={staff}
          onClose={() => setViewReminder(null)} onDeleted={(id) => { cal.removeReminder(id); setViewReminder(null); }}
        />
      )}
    </div>
  );
}
