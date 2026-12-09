import { Link } from "react-router-dom";

export default function NewTicketToast({ id, ticketNumber, nucleo, requesterName, department }) {
  const requester = [requesterName, department].filter(Boolean).join(" · ");
  return (
    <span className="flex flex-col gap-0.5 min-w-0">
      <span className="flex items-center gap-2">
        <span className="font-medium">Novo chamado</span>
        <span className="rounded-md bg-brand-50 dark:bg-brand-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-brand-700 dark:text-brand-300">
          {nucleo || "Sem núcleo"}
        </span>
      </span>
      {id ? (
        <Link to={`/painel/chamado/${id}`} className="w-fit font-mono text-brand-600 dark:text-brand-400 hover:underline">
          {ticketNumber}
        </Link>
      ) : (
        <span className="font-mono">{ticketNumber}</span>
      )}
      {requester && <span className="truncate text-xs text-slate-500 dark:text-gray-400">{requester}</span>}
    </span>
  );
}
