import { useEffect, useState, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { Spinner, InfoItem } from "../components/ui";
import AppHeader from "../components/AppHeader";
import { OS_STATUS_LABEL, OS_STATUS_STYLE } from "../lib/osConstants";
import {
  Calendar as CalendarIcon, ChevronLeft, ChevronRight, X, Users, MapPin,
} from "lucide-react";

const WEEKDAY_LABELS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function pad(n) { return String(n).padStart(2, "0"); }
function ymd(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

function localDateStr(ms = Date.now()) {
  return new Date(ms).toLocaleDateString("sv-SE", { timeZone: "America/Manaus" });
}

function OsStatusBadge({ status }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${OS_STATUS_STYLE[status] || "bg-slate-100 text-slate-600"}`}>
      {OS_STATUS_LABEL[status] || status}
    </span>
  );
}

// ── Modal resumido (Chefe de Setor) ────────────────────────────────────────
function EventSummaryModal({ event, onClose }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card w-full max-w-md p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{ backgroundColor: (event.tipo?.color || "#6366f1") + "22", color: event.tipo?.color || "#6366f1" }}>
              <CalendarIcon size={20} />
            </span>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-gray-100">{event.osNumber}</h3>
              <p className="text-xs text-slate-500 dark:text-gray-400">{event.tipo?.name}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-red-500 transition"><X size={18} /></button>
        </div>

        <div className="flex items-center gap-2">
          <OsStatusBadge status={event.status} />
        </div>

        <dl className="grid grid-cols-2 gap-2">
          <InfoItem label="Núcleo" value={event.unit?.name} />
          <InfoItem
            label="Técnicos"
            value={event.tecnicos?.length ? event.tecnicos.map((t) => t.name).join(", ") : null}
          />
        </dl>

        {(event.formData?.local || event.formData?.nomeEvento) && (
          <div className="flex items-center gap-1.5 text-sm text-slate-600 dark:text-gray-300">
            <MapPin size={13} className="text-slate-400 shrink-0" />
            {event.formData.local || event.formData.nomeEvento}
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button onClick={onClose} className="btn-secondary text-sm py-2 px-4">Fechar</button>
        </div>
      </div>
    </div>
  );
}

// ── Página ────────────────────────────────────────────────────────────────
export default function CalendarPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [month, setMonth]   = useState(() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d; });
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalEvent, setModalEvent] = useState(null);

  const { gridDays, from, to } = useMemo(() => {
    const start = new Date(month);
    start.setDate(1 - start.getDay());
    const end = new Date(month.getFullYear(), month.getMonth() + 1, 0);
    end.setDate(end.getDate() + (6 - end.getDay()));

    const days = [];
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      days.push(new Date(d));
    }
    return { gridDays: days, from: ymd(start), to: ymd(end) };
  }, [month]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/work-orders/calendar", { params: { from, to } });
      setEvents(res.data);
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => { load(); }, [load]);

  const eventsByDay = useMemo(() => {
    const map = {};
    for (const ev of events) {
      const key = ev.eventDate.slice(0, 10);
      (map[key] ??= []).push(ev);
    }
    return map;
  }, [events]);

  function handleEventClick(ev) {
    if (user?.role === "CHEFE_SETOR") { setModalEvent(ev); return; }
    navigate(`/painel/os/${ev.id}`);
  }

  const today = localDateStr();
  const monthLabel = month.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950">
      <AppHeader />

      <main className="max-w-6xl mx-auto p-4 md:p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarIcon size={20} className="text-brand-600" />
            <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Calendário</h1>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-gray-800 text-slate-500 dark:text-gray-400 transition"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="text-sm font-medium text-slate-700 dark:text-gray-200 capitalize w-36 text-center">
              {monthLabel}
            </span>
            <button
              onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-gray-800 text-slate-500 dark:text-gray-400 transition"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        {loading && (
          <div className="flex items-center justify-center py-16">
            <Spinner className="h-8 w-8" />
          </div>
        )}

        {!loading && events.length === 0 && (
          <div className="card px-4 py-3 text-center text-sm text-slate-400 dark:text-gray-500">
            Nenhum evento neste mês
          </div>
        )}

        {!loading && (
          <div className="card overflow-hidden">
            <div className="grid grid-cols-7 border-b border-slate-100 dark:border-gray-700/60">
              {WEEKDAY_LABELS.map((w) => (
                <div key={w} className="px-2 py-2 text-center text-xs font-medium text-slate-400 dark:text-gray-500">
                  {w}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {gridDays.map((day) => {
                const key = ymd(day);
                const dayEvents = eventsByDay[key] ?? [];
                const inMonth = day.getMonth() === month.getMonth();
                const isToday = key === today;
                return (
                  <div
                    key={key}
                    className={`min-h-[100px] border-b border-r border-slate-100 dark:border-gray-700/60 p-1.5 space-y-1 [&:nth-child(7n)]:border-r-0 ${
                      inMonth ? "" : "bg-slate-50/60 dark:bg-gray-900/40"
                    }`}
                  >
                    <div className={`text-xs font-medium ${
                      isToday
                        ? "inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-white"
                        : inMonth ? "text-slate-600 dark:text-gray-300" : "text-slate-300 dark:text-gray-700"
                    }`}>
                      {day.getDate()}
                    </div>
                    {dayEvents.map((ev) => (
                      <button
                        key={ev.id}
                        onClick={() => handleEventClick(ev)}
                        title={ev.osNumber}
                        className="block w-full truncate rounded px-1.5 py-0.5 text-left text-[11px] font-medium transition hover:opacity-80"
                        style={{ backgroundColor: (ev.tipo?.color || "#6366f1") + "22", color: ev.tipo?.color || "#6366f1" }}
                      >
                        {ev.osNumber}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {modalEvent && <EventSummaryModal event={modalEvent} onClose={() => setModalEvent(null)} />}
    </div>
  );
}
