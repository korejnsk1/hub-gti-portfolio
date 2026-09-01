import { useEffect, useState, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { Spinner, Linkify } from "../components/ui";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Plus, Bell, Trash2, X, Check, Globe, Megaphone } from "lucide-react";

const FULL_STAFF_ROLES = ["TECHNICIAN", "ADMIN"];

const WEEKDAY_LABELS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const BAR_HEIGHT = 18;
const BAR_ROW_STEP = 22;
const BARS_TOP_OFFSET = 26;

const REMINDER_COLORS = ["#f59e0b", "#3b82f6", "#10b981", "#ec4899", "#7c3aed", "#ef4444"];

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

// ── Opção estilo checkbox (compacta, com ícone) ──────────────────────────────
function ToggleOption({ icon: Icon, label, checked, onChange, disabled }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      aria-pressed={checked}
      className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition ${
        disabled
          ? "opacity-50 cursor-not-allowed border-slate-200 dark:border-gray-700"
          : checked
            ? "border-brand-300 bg-brand-50 dark:border-brand-700/60 dark:bg-brand-900/20"
            : "border-slate-200 dark:border-gray-700 hover:border-slate-300 dark:hover:border-gray-600"
      }`}
    >
      <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded transition ${
        checked ? "bg-brand-600 text-white" : "border border-slate-300 dark:border-gray-600"
      }`}>
        {checked && <Check size={12} strokeWidth={3} />}
      </span>
      <Icon size={14} className={`shrink-0 ${checked ? "text-brand-600 dark:text-brand-400" : "text-slate-400 dark:text-gray-500"}`} />
      <span className="text-sm font-medium text-slate-700 dark:text-gray-200 truncate">{label}</span>
    </button>
  );
}

// ── Modal: criar lembrete ────────────────────────────────────────────────────
function CreateReminderModal({ initialDate, onClose, onCreated }) {
  const [title, setTitle] = useState("");
  const [note, setNote]   = useState("");
  const [date, setDate]   = useState(initialDate);
  const [color, setColor] = useState(REMINDER_COLORS[0]);
  const [isPublic, setIsPublic] = useState(false);
  const [isAnnouncement, setIsAnnouncement] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr]     = useState("");

  function handlePublicChange(next) {
    setIsPublic(next);
    if (!next) setIsAnnouncement(false);
  }

  async function submit(e) {
    e.preventDefault();
    setErr("");
    if (!title.trim()) { setErr("Informe um título"); return; }
    if (!date) { setErr("Informe uma data"); return; }
    setSaving(true);
    try {
      const res = await api.post("/reminders", {
        title: title.trim(), note: note.trim() || null, date, color, isPublic, isAnnouncement,
      });
      onCreated(res.data);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao criar lembrete");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card w-full max-w-md p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Bell size={18} className="text-brand-600" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-gray-100">Novo lembrete</h2>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1">
            <label className="field-label">Título *</label>
            <input
              type="text"
              className="field-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Manutenção preventiva do servidor"
              maxLength={120}
              autoFocus
            />
          </div>

          <div className="space-y-1">
            <label className="field-label">Data *</label>
            <input
              type="date"
              className="field-input"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <label className="field-label">Observação</label>
            <textarea
              className="field-input resize-none"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Detalhes adicionais (opcional)"
              maxLength={1000}
            />
          </div>

          <div className="space-y-1">
            <label className="field-label">Cor</label>
            <div className="flex items-center gap-2">
              {REMINDER_COLORS.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setColor(c)}
                  className={`h-6 w-6 rounded-full transition ${color === c ? "ring-2 ring-offset-2 ring-slate-400 dark:ring-offset-gray-900" : ""}`}
                  style={{ backgroundColor: c }}
                  aria-label={c}
                />
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <ToggleOption icon={Globe} label="Visível para todos" checked={isPublic} onChange={handlePublicChange} />
            <ToggleOption
              icon={Megaphone}
              label="Anunciar no dia"
              checked={isAnnouncement}
              onChange={setIsAnnouncement}
              disabled={!isPublic}
            />
            <p className="text-xs text-slate-400 dark:text-gray-500 pl-0.5">
              {!isPublic ? "Anunciar exige que o lembrete seja público" : "Aparece só no dia do evento"}
            </p>
          </div>

          {err && <p className="text-sm text-red-600 dark:text-red-400">{err}</p>}

          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="btn-primary flex-1 gap-2 disabled:opacity-50">
              {saving ? <Spinner className="h-4 w-4" /> : <Plus size={15} />}
              Criar lembrete
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Modal: visualizar / excluir lembrete ─────────────────────────────────────
function ViewReminderModal({ reminder, canDelete, onClose, onDeleted }) {
  const [deleting, setDeleting] = useState(false);
  const [err, setErr] = useState("");

  async function handleDelete() {
    setErr("");
    setDeleting(true);
    try {
      await api.delete(`/reminders/${reminder.id}`);
      onDeleted(reminder.id);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao excluir lembrete");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card w-full max-w-md p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: reminder.color || "#f59e0b" }} />
            <h2 className="text-base font-semibold text-slate-900 dark:text-gray-100 truncate">{reminder.title}</h2>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-gray-300 shrink-0">
            <X size={18} />
          </button>
        </div>

        <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-gray-400">
          <span>{parseDay(reminder.date).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}</span>
          <span className={`text-xs font-medium px-1.5 py-0.5 rounded ${
            reminder.isPublic
              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
              : "bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400"
          }`}>
            {reminder.isPublic ? "Público" : "Restrito"}
          </span>
          {reminder.isAnnouncement && (
            <span className="inline-flex items-center gap-1 text-xs font-medium px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
              <Megaphone size={11} /> Anúncio
            </span>
          )}
        </div>

        {reminder.note && (
          <p className="text-sm text-slate-700 dark:text-gray-300 whitespace-pre-wrap"><Linkify text={reminder.note} /></p>
        )}

        {reminder.createdBy?.name && (
          <p className="text-xs text-slate-400 dark:text-gray-500">Criado por {reminder.createdBy.name}</p>
        )}

        {err && <p className="text-sm text-red-600 dark:text-red-400">{err}</p>}

        {canDelete && (
          <div className="flex justify-end pt-1">
            <button
              onClick={handleDelete}
              disabled={deleting}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition disabled:opacity-50"
            >
              {deleting ? <Spinner className="h-3.5 w-3.5" /> : <Trash2 size={14} />}
              Excluir lembrete
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Página ────────────────────────────────────────────────────────────────
export default function CalendarPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isFullStaff = FULL_STAFF_ROLES.includes(user?.role);

  const [month, setMonth]   = useState(() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d; });
  const [events, setEvents] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalDate, setModalDate] = useState(null);
  const [viewReminder, setViewReminder] = useState(null);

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

  const parsedEvents = useMemo(() => {
    const os = events.map((ev) => ({
      kind: "os",
      key: `os-${ev.id}`,
      osId: ev.id,
      title: ev.title,
      color: ev.tipo?.color || "#6366f1",
      startDate: parseDay(ev.eventDate),
      endDate: parseDay(ev.eventEndDate || ev.eventDate),
    }));
    const rem = reminders.map((r) => ({
      kind: "reminder",
      key: `rem-${r.id}`,
      reminder: r,
      title: r.title,
      color: r.color || "#f59e0b",
      startDate: parseDay(r.date),
      endDate: parseDay(r.date),
    }));
    return [...os, ...rem];
  }, [events, reminders]);

  const today = localDateStr();
  const monthLabel = month.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const hasAny = events.length > 0 || reminders.length > 0;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950">
      <main className="max-w-6xl mx-auto p-4 md:p-6 space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2">
            <CalendarIcon size={20} className="text-brand-600" />
            <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Calendário</h1>
          </div>
          <div className="flex items-center gap-3">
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
            {isFullStaff && (
              <button onClick={() => setModalDate(today)} className="btn-primary gap-1.5 text-sm py-1.5">
                <Plus size={15} />
                Novo lembrete
              </button>
            )}
          </div>
        </div>

        {loading && (
          <div className="flex items-center justify-center py-16">
            <Spinner className="h-8 w-8" />
          </div>
        )}

        {!loading && !hasAny && (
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
                          className={`group border-slate-100 dark:border-gray-700/60 p-1.5 [&:not(:nth-child(7n))]:border-r ${
                            inMonth ? "" : "bg-slate-50/60 dark:bg-gray-900/40"
                          } ${
                            isToday ? "bg-white dark:bg-gray-900 ring-2 ring-inset ring-brand-500" : ""
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <div className={`text-xs font-medium ${
                              isToday
                                ? "inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-white"
                                : inMonth ? "text-slate-600 dark:text-gray-300" : "text-slate-300 dark:text-gray-700"
                            }`}>
                              {day.getDate()}
                            </div>
                            {isFullStaff && (
                              <button
                                onClick={() => setModalDate(ymd(day))}
                                title="Novo lembrete neste dia"
                                className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition rounded p-0.5 text-slate-400 hover:text-brand-600 hover:bg-slate-100 dark:hover:bg-gray-800"
                              >
                                <Plus size={12} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    <div className="absolute left-0 right-0" style={{ top: BARS_TOP_OFFSET }}>
                      {bars.map(({ ev, startCol, endCol, row, clippedStart, clippedEnd }) => (
                        <button
                          key={`${ev.key}-${wi}`}
                          onClick={() => ev.kind === "os" ? navigate(`/painel/os/${ev.osId}`) : setViewReminder(ev.reminder)}
                          title={ev.title}
                          className={`absolute flex items-center gap-1 truncate text-left text-[11px] font-medium px-1.5 transition hover:opacity-80 ${
                            clippedStart ? "" : "rounded-l"
                          } ${clippedEnd ? "" : "rounded-r"}`}
                          style={{
                            left: `calc(${(startCol / 7) * 100}% + ${clippedStart ? 0 : 2}px)`,
                            width: `calc(${((endCol - startCol + 1) / 7) * 100}% - ${(clippedStart ? 0 : 2) + (clippedEnd ? 0 : 2)}px)`,
                            top: row * BAR_ROW_STEP,
                            height: BAR_HEIGHT,
                            backgroundColor: ev.color + "22",
                            color: ev.color,
                          }}
                        >
                          {ev.kind === "reminder" && <Bell size={9} className="shrink-0" />}
                          <span className="truncate">{ev.title}</span>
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

      {modalDate && (
        <CreateReminderModal
          initialDate={modalDate}
          onClose={() => setModalDate(null)}
          onCreated={(r) => { setReminders((prev) => [...prev, r]); setModalDate(null); }}
        />
      )}

      {viewReminder && (
        <ViewReminderModal
          reminder={viewReminder}
          canDelete={user?.role === "ADMIN" || viewReminder.createdById === user?.id}
          onClose={() => setViewReminder(null)}
          onDeleted={(id) => { setReminders((prev) => prev.filter((r) => r.id !== id)); setViewReminder(null); }}
        />
      )}
    </div>
  );
}
