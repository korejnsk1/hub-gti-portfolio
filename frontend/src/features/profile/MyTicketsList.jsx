import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Clock, Plus, Search, Star, Ticket, X } from "lucide-react";
import { api } from "../../lib/api";
import { StatusBadge } from "../../components/ui";
import EmptyState from "../../components/kit/EmptyState";
import Segmented from "../../components/kit/Segmented";

// Os chamados abertos pelo usuário: filtro por situação, busca e avaliação do atendimento
// concluído (de 1 a 5 estrelas, com comentário opcional).

const ACTIVE = ["OPEN", "VIEWED", "EN_ROUTE", "IN_SERVICE"];
const LABELS = ["", "Ruim", "Regular", "Bom", "Ótimo", "Excelente"];

function StarRating({ ticketId, onDone }) {
  const [hover, setHover] = useState(0);
  const [selected, setSelected] = useState(0);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  async function submit() {
    if (!selected) return;
    setSaving(true); setErr("");
    try {
      await api.post(`/tickets/${ticketId}/feedback`, { rating: selected, comment: comment || undefined });
      onDone();
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao enviar avaliação");
      setSaving(false);
    }
  }

  return (
    <div className="space-y-2 bg-slate-50 px-4 py-3 dark:bg-gray-800/40">
      <div className="flex items-center gap-1" role="radiogroup" aria-label="Nota do atendimento">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={selected === n} aria-label={`${n} — ${LABELS[n]}`} title={LABELS[n]} onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(0)} onClick={() => setSelected(n)}>
            <Star size={20} className={`transition ${(hover || selected) >= n ? "fill-amber-400 text-amber-400" : "text-slate-300 dark:text-gray-600"}`} />
          </button>
        ))}
        {selected > 0 && <span className="ml-2 text-xs text-slate-400 dark:text-gray-500">{LABELS[selected]}</span>}
      </div>
      {selected > 0 && (
        <div className="flex gap-2">
          <input className="field-input flex-1 py-1.5 text-xs" placeholder="Comentário opcional..." aria-label="Comentário" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={300} />
          <button type="button" onClick={submit} disabled={saving} className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60">{saving ? "..." : "Enviar"}</button>
        </div>
      )}
      {err && <p role="alert" className="text-xs text-red-500 dark:text-red-400">{err}</p>}
    </div>
  );
}

export default function MyTicketsList({ tickets, onRated }) {
  const [group, setGroup] = useState("");
  const [query, setQuery] = useState("");
  const [rating, setRating] = useState(null);

  const counts = useMemo(() => ({
    "": tickets.length,
    active: tickets.filter((t) => ACTIVE.includes(t.status)).length,
    COMPLETED: tickets.filter((t) => t.status === "COMPLETED").length,
  }), [tickets]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tickets
      .filter((t) => group === "" || (group === "active" ? ACTIVE.includes(t.status) : t.status === group))
      .filter((t) => !q || t.ticketNumber?.toLowerCase().includes(q) || t.category?.toLowerCase().includes(q));
  }, [tickets, group, query]);

  const options = [
    { key: "", label: `Todos ${counts[""]}` },
    { key: "active", label: `Em aberto ${counts.active}` },
    { key: "COMPLETED", label: `Concluídos ${counts.COMPLETED}` },
  ];

  if (tickets.length === 0) {
    return (
      <EmptyState
        icon={Ticket}
        title="Nenhum chamado aberto ainda"
        description="Seus chamados aparecerão aqui quando você abrir um."
        action={<Link to="/novo-chamado" className="btn-primary"><Plus size={15} /> Abrir chamado</Link>}
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented options={options} value={group} onChange={setGroup} />
        <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
          <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Número ou categoria" aria-label="Buscar chamado" className="field-input rounded-full py-1.5 pl-8 pr-8 text-sm" />
          {query && <button type="button" onClick={() => setQuery("")} aria-label="Limpar busca" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500"><X size={14} /></button>}
        </div>
        <Link to="/novo-chamado" className="btn-primary ml-auto px-3 py-1.5 text-sm"><Plus size={14} /> Abrir chamado</Link>
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={Search} title="Nenhum chamado encontrado" action={<button type="button" onClick={() => { setQuery(""); setGroup(""); }} className="text-sm text-brand-600 hover:underline dark:text-brand-400">Limpar filtros</button>} />
      ) : (
        <ul className="card motion-fade divide-y divide-slate-100 overflow-hidden dark:divide-gray-700/60">
          {visible.map((t) => {
            const needsFeedback = t.status === "COMPLETED" && !t.hasFeedback;
            return (
              <li key={t.id}>
                <div className="flex items-center gap-1 pr-4 transition hover:bg-slate-50 dark:hover:bg-gray-800/60">
                  <Link to={`/acompanhar/${t.ticketNumber}/${t.trackToken}`} className="flex min-w-0 flex-1 items-center gap-3 py-3.5 pl-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-600 dark:text-gray-300">{t.ticketNumber}</span>
                        <StatusBadge status={t.status} flag={t.pauseFlag} />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">{t.category}{t.unit ? ` · ${t.unit}` : ""}</p>
                    </div>
                    <span className="flex shrink-0 items-center gap-1 text-xs text-slate-400 dark:text-gray-500"><Clock size={10} /> {new Date(t.openedAt).toLocaleDateString("pt-BR")}</span>
                    <ChevronRight size={14} className="shrink-0 text-slate-300 dark:text-gray-600" />
                  </Link>
                  {needsFeedback && (
                    <button type="button" aria-expanded={rating === t.id} onClick={() => setRating(rating === t.id ? null : t.id)} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-700 ring-1 ring-amber-200 transition hover:bg-amber-100 dark:bg-amber-900/30 dark:text-amber-400 dark:ring-amber-700">
                      <Star size={10} className="fill-amber-400 text-amber-400" /> Avaliar
                    </button>
                  )}
                </div>
                {needsFeedback && rating === t.id && <StarRating ticketId={t.id} onDone={() => { setRating(null); onRated(t.id); }} />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
