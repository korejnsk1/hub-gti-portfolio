import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import { addDays, addMonths, chunkWeeks, parseDay, periodDays, periodLabel, todayStr, ymd } from "./dates";

// Estado e dados do calendário: modo (mês/semana), período, dia selecionado, eventos (OS com data
// de evento + lembretes) e filtros. Os filtros agem só na tela, sobre o que já foi carregado.

const FILTERS_KEY = "hd_calendar_filters";
const VIEW_KEY = "hd_calendar_view";

function readFilters() {
  try {
    const f = JSON.parse(localStorage.getItem(FILTERS_KEY)) || {};
    return { showReminders: f.showReminders !== false, hiddenTypes: Array.isArray(f.hiddenTypes) ? f.hiddenTypes : [], techId: f.techId ?? "" };
  } catch { return { showReminders: true, hiddenTypes: [], techId: "" }; }
}

export default function useCalendar({ isFullStaff }) {
  const [view, setViewState] = useState(() => {
    try { return localStorage.getItem(VIEW_KEY) === "week" ? "week" : "month"; } catch { return "month"; }
  });
  const [cursor, setCursor] = useState(() => parseDay(todayStr()));
  const [selected, setSelected] = useState(todayStr());
  const [events, setEvents] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState(readFilters);

  useEffect(() => { try { localStorage.setItem(FILTERS_KEY, JSON.stringify(filters)); } catch { /* sem storage */ } }, [filters]);
  const setView = useCallback((v) => { setViewState(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* sem storage */ } }, []);

  const days = useMemo(() => periodDays(view, cursor), [view, cursor]);
  const weeks = useMemo(() => chunkWeeks(days), [days]);
  const from = ymd(days[0]);
  const to = ymd(days[days.length - 1]);
  const label = periodLabel(view, cursor, days);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [osRes, remRes] = await Promise.all([
        isFullStaff ? api.get("/work-orders/calendar", { params: { from, to } }) : Promise.resolve({ data: [] }),
        api.get("/reminders", { params: { from, to } }),
      ]);
      setEvents(osRes.data);
      setReminders(remRes.data);
    } finally {
      setLoading(false);
    }
  }, [from, to, isFullStaff]);
  useEffect(() => { load(); }, [load]);

  // Todos os eventos do período, num formato só (barra do calendário e painel do dia)
  const all = useMemo(() => {
    const os = events.map((ev) => ({
      kind: "os", key: `os-${ev.id}`, id: ev.id, title: ev.title, color: ev.tipo?.color || "#6366f1",
      startDate: parseDay(ev.eventDate), endDate: parseDay(ev.eventEndDate || ev.eventDate),
      rawStart: ev.eventDate, os: ev,
    }));
    const rem = reminders.map((r) => ({
      kind: "reminder", key: `rem-${r.id}`, id: r.id, title: r.title, color: r.color || "#f59e0b",
      startDate: parseDay(r.date), endDate: parseDay(r.date), rawStart: r.date, reminder: r,
    }));
    return [...os, ...rem];
  }, [events, reminders]);

  const visible = useMemo(() => all.filter((ev) => {
    if (ev.kind === "reminder") return filters.showReminders;
    if (filters.hiddenTypes.includes(ev.os.tipo?.id)) return false;
    if (filters.techId && !ev.os.tecnicos?.some((t) => String(t.id) === String(filters.techId))) return false;
    return true;
  }), [all, filters]);

  // Legenda: os tipos de OS que aparecem neste período, com a cor de cada um
  const legend = useMemo(() => {
    const map = new Map();
    for (const ev of all) if (ev.kind === "os" && ev.os.tipo) map.set(ev.os.tipo.id, { id: ev.os.tipo.id, name: ev.os.tipo.name, color: ev.color });
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }, [all]);

  // O dia selecionado sempre fica dentro do período mostrado
  useEffect(() => {
    if (selected >= from && selected <= to) return;
    const today = todayStr();
    setSelected(today >= from && today <= to ? today : ymd(view === "month" ? new Date(cursor.getFullYear(), cursor.getMonth(), 1) : days[0]));
  }, [from, to, selected, view, cursor, days]);

  const step = useCallback((dir) => {
    setCursor((c) => (view === "week" ? addDays(c, 7 * dir) : addMonths(c, dir)));
  }, [view]);
  const goToday = useCallback(() => { setCursor(parseDay(todayStr())); setSelected(todayStr()); }, []);

  const eventsOn = useCallback((dayStr) => {
    const day = parseDay(dayStr);
    return visible.filter((ev) => ev.startDate <= day && ev.endDate >= day);
  }, [visible]);

  return {
    view, setView, cursor, days, weeks, from, to, label, selected, setSelected, loading, reload: load,
    filters, setFilters, legend, visible, eventsOn, step, goToday,
    addReminder: (r) => setReminders((prev) => [...prev, r]),
    removeReminder: (id) => setReminders((prev) => prev.filter((r) => r.id !== id)),
    hasAny: all.length > 0,
  };
}
