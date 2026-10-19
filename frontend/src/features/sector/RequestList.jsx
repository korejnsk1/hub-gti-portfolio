import { Link } from "react-router-dom";
import { CalendarClock, ImageOff, PartyPopper } from "lucide-react";
import Avatar from "../../components/kit/Avatar";
import { DeadlineTag, StatusPill, fmtDate, sectorPath } from "./sectorUtils";

// Lista de solicitações (painel da equipe e "meus pedidos"): uma linha por pedido, que vira
// cartão empilhado no celular. `showRequester` esconde/mostra quem pediu (só faz sentido para a equipe).
export default function RequestList({ code, items, config, statusOf, showRequester = false }) {
  const finals = new Set(config.statuses.filter((s) => s.final).map((s) => s.key));

  return (
    <div className="card divide-y divide-slate-100 overflow-hidden dark:divide-gray-800">
      {items.map((r) => (
        <Link
          key={r.id} to={sectorPath(code, `/solicitacao/${r.id}`)}
          className="flex flex-col gap-2 px-4 py-3 transition hover:bg-slate-50 dark:hover:bg-white/5 md:flex-row md:items-center md:gap-4"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {r.typePhoto
              ? <img src={r.typePhoto} alt="" loading="lazy" className="h-12 w-16 shrink-0 rounded-lg object-cover" />
              : <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-300 dark:bg-gray-800"><ImageOff size={18} /></div>}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2">
                <span className="truncate text-sm font-semibold text-slate-800 dark:text-gray-100">{r.typeName}</span>
                <span className="font-mono text-[11px] text-slate-400">{r.number}</span>
              </div>
              <div className="truncate text-xs text-slate-500 dark:text-gray-400">
                {showRequester ? `${r.requesterName}${r.secretaria ? ` · ${r.secretaria}` : ""}${r.setor ? ` · ${r.setor}` : ""}` : [r.secretaria, r.setor].filter(Boolean).join(" · ") || "—"}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs md:justify-end">
            <span className="flex items-center gap-1 text-slate-500 dark:text-gray-400" title="Entrega da arte">
              <CalendarClock size={13} /> <DeadlineTag date={r.deliveryDate} final={finals.has(r.status)} />
            </span>
            <span className="flex items-center gap-1 text-slate-500 dark:text-gray-400" title="Data do evento">
              <PartyPopper size={13} /> {fmtDate(r.eventDate)}
            </span>
            {showRequester && <Avatar name={r.assignedTo?.name} src={r.assignedTo?.photoUrl} size="lg" title={r.assignedTo ? `Responsável: ${r.assignedTo.name}` : "Sem responsável"} />}
            <span className="md:w-44 md:text-right"><StatusPill status={r.status} statusOf={statusOf} /></span>
          </div>
        </Link>
      ))}
    </div>
  );
}
