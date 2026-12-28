import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDownCircle, ArrowUpCircle, ClipboardList, History, Settings2, User, Wrench } from "lucide-react";
import { api } from "../../../lib/api";
import { Spinner } from "../../../components/ui";

// Histórico de entradas, saídas e ajustes do item, com o chamado ou a OS que originou cada um.

const MOVEMENT = {
  ENTRADA: { label: "Entrada", cls: "text-emerald-600 dark:text-emerald-400", Icon: ArrowDownCircle },
  SAIDA: { label: "Saída", cls: "text-red-500 dark:text-red-400", Icon: ArrowUpCircle },
  AJUSTE: { label: "Ajuste", cls: "text-slate-500 dark:text-gray-400", Icon: Settings2 },
};

const fmtDateTime = (d) => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default function MovementsCard({ itemId }) {
  const [movements, setMovements] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setMovements(null);
    api.get(`/inventory/${itemId}/movements`)
      .then((r) => { if (!cancelled) setMovements(r.data); })
      .catch(() => { if (!cancelled) setMovements([]); });
    return () => { cancelled = true; };
  }, [itemId]);

  return (
    <section aria-label="Movimentações" className="card overflow-hidden">
      <header className="flex items-center gap-2 border-b border-slate-100 px-5 py-4 dark:border-gray-700/60">
        <History size={16} className="text-slate-400" />
        <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-200">Movimentações</h2>
      </header>

      {movements === null ? (
        <div className="flex items-center justify-center py-10"><Spinner /></div>
      ) : movements.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
          <History size={20} className="text-slate-200 dark:text-gray-700" />
          <p className="text-sm text-slate-400 dark:text-gray-500">Nenhuma movimentação registrada ainda.</p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-50 dark:divide-gray-700/40">
          {movements.map((m) => {
            const { label, cls, Icon } = MOVEMENT[m.type] || MOVEMENT.AJUSTE;
            return (
              <li key={m.id} className="flex items-start gap-3 px-5 py-3">
                <Icon size={16} className={`mt-0.5 shrink-0 ${cls}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className={`font-medium ${cls}`}>{label}</span>
                    <span className="tabular-nums text-slate-700 dark:text-gray-300">{m.quantity}</span>
                    {m.ticket && <Link to={`/painel/chamado/${m.ticket.id}`} className="flex items-center gap-1 text-xs text-brand-600 hover:underline dark:text-brand-400"><ClipboardList size={12} /> {m.ticket.ticketNumber}</Link>}
                    {m.workOrder && <Link to={`/painel/os/${m.workOrder.id}`} className="flex items-center gap-1 text-xs text-brand-600 hover:underline dark:text-brand-400"><Wrench size={12} /> {m.workOrder.osNumber}</Link>}
                  </div>
                  {m.note && <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">{m.note}</p>}
                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-400 dark:text-gray-500">
                    <User size={12} /> {m.createdBy?.name}
                    {m.deliveredTo && <span>· entregue a {m.deliveredTo.name}</span>}
                    <span className="ml-1">· {fmtDateTime(m.createdAt)}</span>
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
