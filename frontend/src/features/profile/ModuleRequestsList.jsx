import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Clock, Plus, Search, X } from "lucide-react";
import EmptyState from "../../components/kit/EmptyState";
import Segmented from "../../components/kit/Segmented";
import { sectorIcon } from "../sector/sectorIcons";
import { StatusPill, fmtDay, newRequestPath, sectorPath } from "../sector/sectorUtils";

// O que o usuário pediu a um módulo (ASCOM, GERH...): mesmo desenho da lista de chamados da GTI, com o
// status do fluxo do módulo. Cada linha abre a solicitação para acompanhar e conversar com a equipe.

const statusOf = (r) => () => ({ label: r.status.label, color: r.status.color || "#64748b" });

export default function ModuleRequestsList({ sector, requests }) {
  const [group, setGroup] = useState("");
  const [query, setQuery] = useState("");
  const Icon = sectorIcon(sector.icon);

  const counts = useMemo(() => ({
    "": requests.length,
    active: requests.filter((r) => !r.status.final).length,
    done: requests.filter((r) => r.status.done).length,
  }), [requests]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return requests
      .filter((r) => group === "" || (group === "active" ? !r.status.final : r.status.done))
      .filter((r) => !q || r.number.toLowerCase().includes(q) || r.typeName?.toLowerCase().includes(q) || r.categoryName?.toLowerCase().includes(q));
  }, [requests, group, query]);

  const options = [
    { key: "", label: `Todas ${counts[""]}` },
    { key: "active", label: `Em aberto ${counts.active}` },
    { key: "done", label: `Concluídas ${counts.done}` },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented options={options} value={group} onChange={setGroup} />
        <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
          <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Número ou item" aria-label="Buscar solicitação" className="field-input rounded-full py-1.5 pl-8 pr-8 text-sm" />
          {query && <button type="button" onClick={() => setQuery("")} aria-label="Limpar busca" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500"><X size={14} /></button>}
        </div>
        <Link to={newRequestPath(sector.code)} className="btn-primary ml-auto px-3 py-1.5 text-sm"><Plus size={14} /> Nova solicitação</Link>
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={Search} title="Nenhuma solicitação encontrada" action={<button type="button" onClick={() => { setQuery(""); setGroup(""); }} className="text-sm text-brand-600 hover:underline dark:text-brand-400">Limpar filtros</button>} />
      ) : (
        <ul className="card motion-fade divide-y divide-slate-100 overflow-hidden dark:divide-gray-700/60">
          {visible.map((r) => (
            <li key={r.id}>
              <Link to={sectorPath(sector.code, `/solicitacao/${r.id}`)} data-request={r.number} className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-slate-50 dark:hover:bg-gray-800/60">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: `${sector.color}1f`, color: sector.color }}><Icon size={15} /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-600 dark:text-gray-300">#{r.number}</span>
                    <StatusPill status={r.status.key} statusOf={statusOf(r)} />
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-gray-400">{r.typeName}{r.categoryName ? ` · ${r.categoryName}` : ""}</p>
                </div>
                <span className="flex shrink-0 items-center gap-1 text-xs text-slate-400 dark:text-gray-500"><Clock size={10} /> {r.completedAt ? `Concluída ${fmtDay(r.completedAt)}` : fmtDay(r.createdAt)}</span>
                <ChevronRight size={14} className="shrink-0 text-slate-300 dark:text-gray-600" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
