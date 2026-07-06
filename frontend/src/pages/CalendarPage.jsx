import { useEffect, useState, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { Spinner } from "../components/ui";
import AppHeader from "../components/AppHeader";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";

const WEEKDAY_LABELS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const BAR_HEIGHT = 18;
const BAR_ROW_STEP = 22;
const BARS_TOP_OFFSET = 26;

function pad(n) { return String(n).padStart(2, "0"); }
function ymd(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

// Constrói uma data local à meia-noite a partir do prefixo YYYY-MM-DD, evitando
// o parsing como UTC que `new Date("YYYY-MM-DD")` faz nativamente (causaria
// deslocamento de um dia dependendo do fuso horário do navegador)
function parseDay(raw) {
  const [y, m, d] = raw.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

function localDateStr(ms = Date.now()) {
  return new Date(ms).toLocaleDateString("sv-SE", { timeZone: "America/Manaus" });
}

// Distribui os eventos que cruzam essa semana em barras (colunas 0-6 + linha
// de empilhamento), no estilo de visão mensal de calendário
function layoutWeekBars(week, events) {
  const weekStart = week[0];
  const weekEnd = week[6];

  const items = events
    .filter((ev) => ev.endDate >= weekStart && ev.startDate <= weekEnd)
    .map((ev) => {
      const s = ev.startDate < weekStart ? weekStart : ev.startDate;
      const e = ev.endDate > weekEnd ? weekEnd : ev.endDate;
      return {
        ev,
        startCol: Math.round((s - weekStart) / 86400000),
        endCol: Math.round((e - weekStart) / 86400000),
        clippedStart: ev.startDate < weekStart,
        clippedEnd: ev.endDate > weekEnd,
      };
    })
    .sort((a, b) => a.startCol - b.startCol || (b.endCol - b.startCol) - (a.endCol - a.startCol));

  const rowEnds = [];
  for (const item of items) {
    let row = rowEnds.findIndex((end) => end < item.startCol);
    if (row === -1) { row = rowEnds.length; rowEnds.push(item.endCol); }
    else rowEnds[row] = item.endCol;
    item.row = row;
  }
  return items;
}

// ── Página ────────────────────────────────────────────────────────────────
export default function CalendarPage() {
  const navigate = useNavigate();

  const [month, setMonth]   = useState(() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d; });
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  const { weeks, from, to } = useMemo(() => {
    const start = new Date(month);
    start.setDate(1 - start.getDay());
    const end = new Date(month.getFullYear(), month.getMonth() + 1, 0);
    end.setDate(end.getDate() + (6 - end.getDay()));

    const days = [];
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      days.push(new Date(d));
    }
    const weeks = [];
    for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));

    return { weeks, from: ymd(start), to: ymd(end) };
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

  const parsedEvents = useMemo(
    () => events.map((ev) => ({ ...ev, startDate: parseDay(ev.eventDate), endDate: parseDay(ev.eventEndDate || ev.eventDate) })),
    [events]
  );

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
            <div className="divide-y divide-slate-100 dark:divide-gray-700/60">
              {weeks.map((week, wi) => {
                const bars = layoutWeekBars(week, parsedEvents);
                const maxRow = bars.length ? Math.max(...bars.map((b) => b.row)) : -1;
                const minHeight = Math.max(90, BARS_TOP_OFFSET + (maxRow + 1) * BAR_ROW_STEP + 8);

                return (
                  <div key={wi} className="relative grid grid-cols-7" style={{ minHeight }}>
                    {week.map((day) => {
                      const inMonth = day.getMonth() === month.getMonth();
                      const isToday = ymd(day) === today;
                      return (
                        <div
                          key={ymd(day)}
                          className={`border-slate-100 dark:border-gray-700/60 p-1.5 [&:not(:nth-child(7n))]:border-r ${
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
                        </div>
                      );
                    })}

                    <div className="absolute left-0 right-0" style={{ top: BARS_TOP_OFFSET }}>
                      {bars.map(({ ev, startCol, endCol, row, clippedStart, clippedEnd }) => (
                        <button
                          key={`${ev.id}-${wi}`}
                          onClick={() => navigate(`/painel/os/${ev.id}`)}
                          title={ev.title}
                          className={`absolute truncate text-left text-[11px] font-medium px-1.5 transition hover:opacity-80 ${
                            clippedStart ? "" : "rounded-l"
                          } ${clippedEnd ? "" : "rounded-r"}`}
                          style={{
                            left: `calc(${(startCol / 7) * 100}% + ${clippedStart ? 0 : 2}px)`,
                            width: `calc(${((endCol - startCol + 1) / 7) * 100}% - ${(clippedStart ? 0 : 2) + (clippedEnd ? 0 : 2)}px)`,
                            top: row * BAR_ROW_STEP,
                            height: BAR_HEIGHT,
                            backgroundColor: (ev.tipo?.color || "#6366f1") + "22",
                            color: ev.tipo?.color || "#6366f1",
                          }}
                        >
                          {ev.title}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
