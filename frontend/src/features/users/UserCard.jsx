import Avatar from "../../components/kit/Avatar";
import { ROLE_LABEL } from "./constants";

// Selo da função: neutro para todos, âmbar só para Admin (a única função que pede destaque).
export function RoleTag({ role }) {
  const tone = role === "ADMIN"
    ? "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
    : "bg-slate-100 text-slate-600 dark:bg-gray-700/50 dark:text-gray-300";
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-medium leading-4 ${tone}`}>
      {ROLE_LABEL[role] ?? role}
    </span>
  );
}

// Cartão de uma pessoa: foto, nome, função e setor. Clicar abre o painel de detalhes ao lado.
export default function UserCard({ user, selected, onOpen }) {
  const chefeDeclarado = user.isChefe && user.role === "USER";
  return (
    <button
      type="button"
      data-user-id={user.id}
      aria-pressed={selected}
      onClick={() => onOpen(user.id)}
      className={`card flex flex-col items-center gap-2 px-4 py-5 text-center transition hover:shadow-md ${
        selected ? "ring-2 ring-brand-500" : ""
      } ${user.active ? "" : "opacity-60"}`}
    >
      <Avatar name={user.name} userId={user.id} src={user.photoUrl} size="3xl" />
      <span className="w-full truncate text-sm font-semibold text-slate-900 dark:text-gray-100" title={user.name}>{user.name}</span>
      <span className="flex flex-wrap items-center justify-center gap-1">
        <RoleTag role={user.role} />
        {chefeDeclarado && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-medium leading-4 text-slate-600 dark:bg-gray-700/50 dark:text-gray-300" title="Declarou-se chefe no cadastro">Chefe*</span>
        )}
        {!user.active && (
          <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10.5px] font-medium leading-4 text-red-600 dark:bg-red-900/20 dark:text-red-400">Inativo</span>
        )}
      </span>
      <span className="w-full truncate text-xs text-slate-400 dark:text-gray-500" title={user.department?.name}>
        {user.department?.name ?? "Sem setor"}
      </span>
    </button>
  );
}
