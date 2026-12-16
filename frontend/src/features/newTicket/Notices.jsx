import { STATUS_LABEL } from "../../lib/statuses";
import { Lightbulb, AlertTriangle, Ban } from "lucide-react";

// ── Caixa de dicas N1 ────────────────────────────────────────────────────────
// Aviso (não bloqueante) de que o usuário já tem chamado em andamento na mesma categoria
export function SimilarTicketsNotice({ tickets, forOther }) {
  const n = tickets.length;
  return (
    <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 px-4 py-3">
      <div className="flex items-center gap-1.5 text-sm font-medium text-amber-800 dark:text-amber-300">
        <AlertTriangle size={14} className="shrink-0" />
        {n === 1 ? "Já existe um chamado em andamento" : `Já existem ${n} chamados em andamento`} {forOther ? "para esta pessoa " : "seu"} nesta categoria
      </div>
      <ul className="mt-1.5 space-y-0.5">
        {tickets.map((t) => (
          <li key={t.ticketNumber} className="text-xs text-amber-900 dark:text-amber-200">
            <a href={`/acompanhar/${t.ticketNumber}/${t.trackToken}`} target="_blank" rel="noopener noreferrer" className="font-mono font-semibold underline">
              {t.ticketNumber}
            </a>
            {" — "}{t.subcategory ?? t.category} · {STATUS_LABEL[t.status] ?? t.status} · aberto em {new Date(t.openedAt).toLocaleDateString("pt-BR")}
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-400">
        Se for o mesmo problema, acompanhe o chamado existente em vez de abrir outro. Se for um assunto diferente, é só continuar.
      </p>
    </div>
  );
}

export function N1TipsBox({ tips, title }) {
  return (
    <div className="rounded-xl border border-amber-200 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-900/15 px-4 py-3.5 space-y-2">
      <div className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-300">
        <Lightbulb size={15} />
        Antes de continuar — {title}
      </div>
      <ul className="space-y-1.5">
        {tips.map((tip, i) => (
          <li key={i} className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
            <span className="mt-0.5 shrink-0 w-4 h-4 rounded-full bg-amber-200 dark:bg-amber-800/60 text-amber-700 dark:text-amber-300 font-bold flex items-center justify-center text-[10px]">
              {i + 1}
            </span>
            {tip}
          </li>
        ))}
      </ul>
    </div>
  );
}

// Texto barrado por uma regra de bloqueio (da subcategoria ou universal da categoria)
export function BlockedTextNotice({ message }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
      <Ban size={16} className="mt-0.5 shrink-0" />
      <p className="whitespace-pre-line">{message}</p>
    </div>
  );
}
