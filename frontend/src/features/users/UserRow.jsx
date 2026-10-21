import { ChevronDown } from "lucide-react";
import Avatar from "../../components/kit/Avatar";
import { RoleTag } from "./UserCard";

// Linha de uma pessoa na lista agrupada: foto, nome, contato, função e (quando a lista não está
// agrupada por setor) o setor. Clicar abre os detalhes na própria linha.

export default function UserRow({ user, expanded, showDept, onToggle, children }) {
  const contact = user.email || user.matricula || user.telefone;
  return (
    <li className={expanded ? "bg-white dark:bg-gray-900" : ""}>
      <button
        type="button"
        data-user-id={user.id}
        aria-expanded={expanded}
        onClick={() => onToggle(user.id)}
        className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-gray-800/50 ${user.active ? "" : "opacity-60"}`}
      >
        <Avatar name={user.name} userId={user.id} src={user.photoUrl} size="xl" />
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-sm font-medium ${expanded ? "text-brand-700 dark:text-brand-300" : "text-slate-800 dark:text-gray-100"}`}>{user.name}</span>
          {contact && <span className="block truncate text-xs text-slate-400 dark:text-gray-500">{contact}</span>}
        </span>
        {showDept && <span className="hidden w-48 shrink-0 truncate text-xs text-slate-500 dark:text-gray-400 md:block" title={user.department?.name}>{user.department?.name ?? "Sem setor"}</span>}
        <span className="flex shrink-0 items-center gap-1">
          <RoleTag role={user.role} sector={user.sector} />
          {user.isChefe && user.role === "USER" && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-medium leading-4 text-slate-600 dark:bg-gray-700/50 dark:text-gray-300" title="Declarou-se chefe no cadastro">Chefe*</span>}
          {!user.active && <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10.5px] font-medium leading-4 text-red-600 dark:bg-red-900/20 dark:text-red-400">Inativo</span>}
        </span>
        <ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
      </button>
      {expanded && children}
    </li>
  );
}
