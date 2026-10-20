import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import { addDays, addMonths, chunkWeeks, parseDay, periodDays, periodLabel, todayStr, ymd } from "../calendar/dates";
import { useSectorLive } from "./sectorUtils";

// Estado e dados do calendário do setor: modo (mês/semana), período, dia selecionado e os eventos —
// prazos de entrega da arte, datas de evento (das solicitações) e lembretes do setor. Mesmo molde
// do calendário da GTI (useCalendar), só que lendo a agenda do módulo.

export const KIND_COLOR = { delivery: "#0ea5e9", event: "#8b5cf6" };
const VIEW_KEY = "hd_sector_calendar_view";
const FILTERS_KEY = "hd_sector_calendar_filters";

function readFilters() {
  try {
    const f = JSON.parse(localStorage.getItem(FILTERS_KEY)) || {};
    return { delivery: f.delivery !== false, event: f.event !== false, reminder: f.reminder !== false };
  } catch { return { delivery: true, event: true, reminder: true }; }
}

export default function useSectorCalendar(code, statusOf) {
  const [view, setViewState] = useState(() => {
    try { return localStorage.getItem(VIEW_KEY) === "week" ? "week" : "month"; } catch { return "month"; }
  });
  const [cursor, setCursor] = useState(() => parseDay(todayStr()));
  const [selected, setSelected] = useState(todayStr());
  const [requests, setRequests] = useState([]);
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

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const { data } = await api.get(`/sectors/${code}/calendar`, { params: { from, to } });
      setRequests(data.requests);
      setReminders(data.reminders);
    } finally {
      setLoading(false);
    }
  }, [code, from, to]);
  useEffect(() => { load().catch(() => setLoading(false)); }, [load]);
  useSectorLive(code, () => load(true).catch(() => {}));

  // Todos os eventos do período, num formato só (barra do calendário e painel do dia)
  const all = useMemo(() => {
    const list = [];
    for (const r of requests) {
      const st = statusOf(r.status);
      if (st.final && !st.done) continue;
      const done = !!st.final;
      if (r.deliveryDate) list.push({ kind: "delivery", key: `d-${r.id}`, id: r.id, title: `Prazo: ${r.typeName}`, color: KIND_COLOR.delivery, startDate: parseDay(r.deliveryDate), endDate: parseDay(r.deliveryDate), rawStart: r.deliveryDate, request: r, done });
      if (r.eventDate) list.push({ kind: "event", key: `e-${r.id}`, id: r.id, title: `Evento: ${r.typeName}`, color: KIND_COLOR.event, startDate: parseDay(r.eventDate), endDate: parseDay(r.eventDate), rawStart: r.eventDate, request: r, done });
    }
    for (const rem of reminders) {
      list.push({ kind: "reminder", key: `rem-${rem.id}`, id: rem.id, title: rem.title, color: rem.color || "#f59e0b", startDate: parseDay(rem.date), endDate: parseDay(rem.date), rawStart: rem.date, reminder: rem });
    }
    return list;
  }, [requests, reminders, statusOf]);

  const visible = useMemo(() => all.filter((ev) => filters[ev.kind]), [all, filters]);

  // O dia selecionado sempre fica dentro do período mostrado
  useEffect(() => {
    if (selected >= from && selected <= to) return;
    const today = todayStr();
    setSelected(today >= from && today <= to ? today : ymd(view === "month" ? new Date(cursor.getFullYear(), cursor.getMonth(), 1) : days[0]));
  }, [from, to, selected, view, cursor, days]);

  const step = useCallback((dir) => setCursor((c) => (view === "week" ? addDays(c, 7 * dir) : addMonths(c, dir))), [view]);
  const goToday = useCallback(() => { setCursor(parseDay(todayStr())); setSelected(todayStr()); }, []);
  const eventsOn = useCallback((dayStr) => {
    const day = parseDay(dayStr);
    return visible.filter((ev) => ev.startDate <= day && ev.endDate >= day);
  }, [visible]);

  return {
    view, setView, cursor, weeks, label, selected, setSelected, loading, reload: load,
    filters, setFilters, visible, eventsOn, step, goToday, hasAny: all.length > 0,
    addReminder: (r) => setReminders((prev) => [...prev, r]),
    removeReminder: (id) => setReminders((prev) => prev.filter((r) => r.id !== id)),
  };
}
