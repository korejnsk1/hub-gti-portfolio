import { Link } from "react-router-dom";
import { ClipboardList, Clock, Info, Package, User, X } from "lucide-react";
import SectionCard, { KV } from "../../components/kit/SectionCard";

// Lateral do ativo: dados de cadastro, de onde ele veio (chamado, estoque, usuário) e desde quando
// está na alocação atual.

const date = (d) => new Date(d).toLocaleDateString("pt-BR");

export function InfoCard({ asset }) {
  return (
    <SectionCard compact icon={Info} title="Informações">
      <KV label="Cadastrado">{date(asset.createdAt)}</KV>
      <KV label="Atualizado">{date(asset.updatedAt)}</KV>
      {asset.createdBy && <div className="mt-1 border-t border-slate-100 pt-2 dark:border-gray-700/60"><KV label="Cadastrado por">{asset.createdBy.name.split(" ")[0]}</KV></div>}
      <KV label="Movimentações">{String(asset.allocationCount)}</KV>
    </SectionCard>
  );
}

export function OriginCard({ asset, editing, onUnlink, onLink }) {
  if (!(asset.ticket || asset.inventoryItem || asset.assignedUser || !editing)) return null;
  const row = "flex items-center justify-between text-xs";
  const label = "flex items-center gap-1 text-slate-400 dark:text-gray-500";
  return (
    <SectionCard compact icon={Package} title="Origem">
      {asset.ticket && (
        <div className={row}>
          <span className={label}><ClipboardList size={12} /> Chamado</span>
          <Link to={`/painel/chamado/${asset.ticket.id}`} className="font-mono text-brand-600 hover:underline dark:text-brand-400">{asset.ticket.ticketNumber}</Link>
        </div>
      )}
      {asset.inventoryItem ? (
        <div className={row}>
          <span className={label}><Package size={12} /> Item de estoque</span>
          <span className="flex items-center gap-1.5">
            <Link to={`/painel/inventario/${asset.inventoryItem.id}`} className="max-w-[120px] truncate text-right text-brand-600 hover:underline dark:text-brand-400">{asset.inventoryItem.name}</Link>
            {!editing && <button type="button" onClick={onUnlink} title="Desvincular do estoque" aria-label="Desvincular do estoque" className="text-slate-300 transition hover:text-red-500 dark:text-gray-600"><X size={12} /></button>}
          </span>
        </div>
      ) : !editing && (
        <button type="button" onClick={onLink} className={`${row} w-full text-brand-600 hover:underline dark:text-brand-400`}>
          <span className={label}><Package size={12} /> Item de estoque</span>
          <span className="font-medium">Vincular ao Estoque</span>
        </button>
      )}
      {asset.assignedUser && (
        <div className={row}>
          <span className={label}><User size={12} /> Usuário vinculado</span>
          <span className="text-slate-700 dark:text-gray-300">{asset.assignedUser.name}</span>
        </div>
      )}
    </SectionCard>
  );
}

export function AllocationCard({ alloc }) {
  if (!alloc) return null;
  return (
    <SectionCard compact icon={Clock} title="Alocação desde">
      <p className="text-sm font-medium text-slate-700 dark:text-gray-300">{date(alloc.startedAt)}</p>
      {alloc.createdBy && <p className="text-xs text-slate-400 dark:text-gray-500">por {alloc.createdBy.name.split(" ")[0]}</p>}
    </SectionCard>
  );
}
