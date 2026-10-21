import { Blocks, ChevronDown, ShieldAlert, Ticket, Users } from "lucide-react";
import Avatar from "../../components/kit/Avatar";

// Linha de um setor na lista agrupada: nome, chefe, pessoas, chamados e módulo que gerencia. Clicar
// abre os detalhes e as ações na própria linha.

export default function DepartmentRow({ dept: d, expanded, onToggle, children }) {
  const chief = d.chiefs[0];
  return (
    <li className={expanded ? "bg-white dark:bg-gray-900" : ""}>
      <button
        type="button" data-dept-id={d.id} aria-expanded={expanded} onClick={() => onToggle(d.id)}
        className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-gray-800/50 ${d.active ? "" : "opacity-60"}`}
      >
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-sm font-medium ${expanded ? "text-brand-700 dark:text-brand-300" : "text-slate-800 dark:text-gray-100"}`} title={d.name}>{d.name}</span>
          {chief ? (
            <span className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-slate-500 dark:text-gray-400" title={d.chiefs.map((c) => c.name).join(", ")}>
              <Avatar name={chief.name} userId={chief.id} src={chief.photoUrl} size="sm" />
              <span className="truncate">{chief.name}{d.chiefs.length > 1 ? ` +${d.chiefs.length - 1}` : ""}</span>
            </span>
          ) : d.declared.length ? (
            <span className="mt-0.5 block truncate text-xs text-amber-600 dark:text-amber-400" title="Declarou-se chefe no cadastro; falta validar em Usuários">Chefe declarado: {d.declared[0].name}*</span>
          ) : (
            <span className="mt-0.5 flex items-center gap-1 text-xs text-slate-400 dark:text-gray-500"><ShieldAlert size={12} /> Sem chefe</span>
          )}
        </span>
        {d.modules.length > 0 && (
          <span className="hidden max-w-[10rem] shrink-0 items-center gap-1 truncate rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700 dark:bg-violet-900/30 dark:text-violet-300 sm:flex" title={`Gerencia o módulo ${d.modules.map((m) => m.name).join(", ")}`}>
            <Blocks size={11} className="shrink-0" /> <span className="truncate">{d.modules.map((m) => m.name).join(", ")}</span>
          </span>
        )}
        <span className="flex w-12 shrink-0 items-center justify-end gap-1 text-xs tabular-nums text-slate-500 dark:text-gray-400" title="Pessoas no setor"><Users size={12} /> {d.people.length}</span>
        <span className="flex w-12 shrink-0 items-center justify-end gap-1 text-xs tabular-nums text-slate-500 dark:text-gray-400" title="Chamados do setor"><Ticket size={12} /> {d.tickets}</span>
        {!d.active && <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-medium text-slate-500 dark:bg-gray-800 dark:text-gray-400">Inativo</span>}
        <ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
      </button>
      {expanded && children}
    </li>
  );
}
