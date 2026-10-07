import { CalendarDays, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../../lib/api";
import { Spinner } from "../../../components/ui";
import { fmtEventRange } from "../utils";
import { OsStatusBadge } from "./Badges";

// ── Card "Meus eventos" (TECHNICIAN e ADMIN — ambos podem ser atribuídos a OS) ──
export default function MyEventsCard() {
  const [events, setEvents]   = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const pad = (n) => String(n).padStart(2, "0");
    const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const from = new Date(); from.setHours(0, 0, 0, 0);
    const to = new Date(from); to.setDate(to.getDate() + 60);

    api.get("/work-orders/calendar", { params: { from: fmt(from), to: fmt(to), mine: 1 } })
      .then((res) => setEvents([...res.data].sort((a, b) => new Date(a.eventDate) - new Date(b.eventDate))))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="card p-6 flex justify-center"><Spinner className="h-6 w-6" /></div>;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CalendarDays size={15} className="text-brand-500" />
          <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">
            Meus eventos{events.length > 0 ? ` (${events.length})` : ""}
          </h2>
        </div>
        <Link to="/painel/calendario" className="text-xs text-brand-600 dark:text-brand-400 hover:underline font-medium">
          Ver calendário
        </Link>
      </div>

      {events.length === 0 ? (
        <div className="card p-6 text-center text-sm text-slate-400 dark:text-gray-500">
          Nenhum evento atribuído nos próximos dias
        </div>
      ) : (
        <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
          {events.map((ev) => (
            <Link
              key={ev.id}
              to={`/painel/os/${ev.id}`}
              className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-gray-800/60 transition"
            >
              <div className="w-1 self-stretch rounded-full shrink-0" style={{ backgroundColor: ev.tipo?.color || "#6366f1" }} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-800 dark:text-gray-100 truncate">{ev.title}</p>
                <p className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">{fmtEventRange(ev.eventDate, ev.eventEndDate)}</p>
              </div>
              <OsStatusBadge status={ev.status} />
              <ChevronRight size={15} className="text-slate-300 dark:text-gray-600 shrink-0" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
