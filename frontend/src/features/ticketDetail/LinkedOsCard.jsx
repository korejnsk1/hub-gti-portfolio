import { Link } from "react-router-dom";
import { ClipboardList, ExternalLink, Plus } from "lucide-react";
import { OS_STATUS_LABEL } from "../../lib/osConstants";
import { OS_COLUMNS } from "../workorders/constants";

// Ordens de serviço ligadas ao chamado, com os atalhos para criar ou vincular outra.

const DOT = Object.fromEntries(OS_COLUMNS.map((c) => [c.key, c.dot]));
const CLOSED = ["CONCLUIDA", "CANCELADA"];

export default function LinkedOsCard({ linkedOs, allOs, showLink, canEdit, osTypes, onToggleLink, onLink, onCreate, onCreateRecolhimento }) {
  const available = allOs.filter((os) => !linkedOs.some((l) => l.id === os.id) && !CLOSED.includes(os.status));
  const recolhimento = osTypes.find((t) => t.name === "Recolhimento de Equipamento");
  const hasOpenRecolhimento = linkedOs.some((os) => os.tipo?.name === "Recolhimento de Equipamento" && !CLOSED.includes(os.status));

  return (
    <div className="card space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-gray-100">
          <ClipboardList size={14} className="text-slate-400" /> Ordens de serviço
          {linkedOs.length > 0 && <span className="text-xs font-normal text-slate-400 dark:text-gray-500">({linkedOs.length})</span>}
        </h3>
        {canEdit && (
          <div className="flex items-center gap-3 text-xs">
            <button type="button" onClick={onCreate} className="flex items-center gap-1 font-medium text-brand-600 hover:underline dark:text-brand-400"><Plus size={12} /> Criar e vincular</button>
            <button type="button" onClick={onToggleLink} className="font-medium text-slate-500 hover:underline dark:text-gray-400">Vincular existente</button>
          </div>
        )}
      </div>

      {/* Recolhimento nasce de um chamado que identificou defeito no equipamento: inicia a
          cadeia Recolhimento → Manutenção → Entrega. */}
      {canEdit && recolhimento && !hasOpenRecolhimento && (
        <button type="button" onClick={() => onCreateRecolhimento(recolhimento.id)} className="btn-secondary w-full justify-center py-2 text-sm">
          <ClipboardList size={14} /> Criar OS de recolhimento
        </button>
      )}

      {showLink && (
        <div className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 dark:divide-gray-700/60 dark:border-gray-700">
          {available.length === 0 ? (
            <div className="px-3 py-3 text-sm text-slate-400 dark:text-gray-500">
              Nenhuma OS disponível. <Link to="/painel/os" className="text-brand-600 hover:underline dark:text-brand-400">Criar nova OS</Link>
            </div>
          ) : available.map((os) => (
            <button key={os.id} type="button" onClick={() => onLink(os.id)} className="w-full px-3 py-2 text-left text-sm transition hover:bg-slate-50 dark:hover:bg-gray-800">
              <span className="mr-2 font-mono text-xs text-slate-400">{os.osNumber}</span>
              <span className="text-slate-700 dark:text-gray-300">{os.tipo?.name}</span>
            </button>
          ))}
        </div>
      )}

      {linkedOs.length === 0 ? (
        <p className="text-sm text-slate-400 dark:text-gray-500">Nenhuma OS vinculada.</p>
      ) : (
        <ul className="space-y-1.5">
          {linkedOs.map((os) => (
            <li key={os.id}>
              <Link to={`/painel/os/${os.id}`} className="flex items-center gap-2.5 rounded-lg bg-slate-50 px-3 py-2 transition hover:bg-slate-100 dark:bg-gray-800/60 dark:hover:bg-gray-800">
                <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[os.status] ?? "bg-slate-400"}`} title={OS_STATUS_LABEL[os.status]} />
                <span className="font-mono text-xs text-slate-400">{os.osNumber}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-slate-700 dark:text-gray-200">{os.tipo?.name}</span>
                <span className="shrink-0 text-xs text-slate-400 dark:text-gray-500">{OS_STATUS_LABEL[os.status] ?? os.status}</span>
                <ExternalLink size={12} className="shrink-0 text-slate-300" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
