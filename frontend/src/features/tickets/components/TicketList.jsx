import { useMemo } from "react";
import { AlertCircle } from "lucide-react";
import { ACTIVE_STATUSES } from "../constants";
import TicketRow from "./TicketRow";

// Visão em lista (e histórico): chamados agrupados por núcleo, com os "sem núcleo" primeiro.

const NO_UNIT = "__sem_unidade__";

export default function TicketList({ tickets, unreadMsgs, onClearUnread }) {
  const groups = useMemo(() => {
    const byUnit = tickets.reduce((acc, t) => {
      const key = t.unit?.name || NO_UNIT;
      (acc[key] = acc[key] || []).push(t);
      return acc;
    }, {});
    return Object.entries(byUnit).sort(([a]) => (a === NO_UNIT ? -1 : 1));
  }, [tickets]);

  return groups.map(([unit, list]) => {
    const noUnit = unit === NO_UNIT;
    const active = list.filter((t) => ACTIVE_STATUSES.includes(t.status)).length;
    const done = list.filter((t) => t.status === "COMPLETED").length;
    return (
      <section key={unit}>
        <div className="mb-2 flex items-center gap-2 px-1">
          <h2 className={`flex items-center gap-1.5 text-sm font-semibold ${noUnit ? "text-red-600 dark:text-red-400" : "text-slate-700 dark:text-gray-300"}`}>
            {noUnit && <AlertCircle size={14} className="text-red-500" />}
            {noUnit ? "Sem unidade atribuída" : unit}
          </h2>
          <div className="ml-1 flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-gray-500">
            {active > 0 && <span>{active} ativo{active !== 1 ? "s" : ""}</span>}
            {active > 0 && done > 0 && <span>·</span>}
            {done > 0 && <span>{done} concluído{done !== 1 ? "s" : ""}</span>}
          </div>
        </div>
        <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
          {list.map((t) => (
            <TicketRow key={t.id} ticket={t} unreadMsgCount={unreadMsgs[t.id] || 0} onClearUnread={() => onClearUnread(t.id)} />
          ))}
        </div>
      </section>
    );
  });
}
