import { ChevronRight } from "lucide-react";

// Grupo de uma lista agrupada (ex.: pessoas por setor): cabeçalho com nome e contagem, que recolhe e
// abre o grupo, e as linhas num cartão. Sem `title` (lista sem agrupamento) mostra só as linhas.

export default function GroupSection({ title, count, hint, collapsed = false, onToggle, children }) {
  return (
    <section aria-label={title ?? "Lista"} className="space-y-1.5">
      {title != null && (
        <button
          type="button" onClick={onToggle} aria-expanded={!collapsed}
          className="group flex w-full items-center gap-2 px-1 text-left text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400"
        >
          <ChevronRight size={14} className={`shrink-0 text-slate-400 transition-transform duration-200 ${collapsed ? "" : "rotate-90"}`} />
          <span className="truncate group-hover:text-slate-700 dark:group-hover:text-gray-200">{title}</span>
          <span className="font-normal normal-case tracking-normal text-slate-400 dark:text-gray-500">{count}</span>
          {hint && <span className="ml-1 truncate font-normal normal-case tracking-normal text-slate-400 dark:text-gray-500">{hint}</span>}
        </button>
      )}
      {!collapsed && <ul className="card motion-fade divide-y divide-slate-100 overflow-hidden dark:divide-gray-700/60">{children}</ul>}
    </section>
  );
}
