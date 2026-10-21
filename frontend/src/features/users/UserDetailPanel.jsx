import { useEffect, useState } from "react";
import { Crown, KeyRound, Pencil, ShieldCheck, Trash2, UserCheck, UserX, X } from "lucide-react";
import Avatar from "../../components/kit/Avatar";
import { useUserPhoto } from "../../context/UserPhotosContext";
import { CopyButton } from "../../components/UserInfoModal";
import { api } from "../../lib/api";
import { PREFIXO_LABEL } from "./constants";
import { RoleTag } from "./UserCard";
import UserEditForm from "./UserEditForm";

// Painel ao lado da grade: dados do cadastro (cada um com botão de copiar), métricas, edição e
// as ações de função/situação da conta.

function Row({ label, value, mono, copy }) {
  const empty = value === "—" || value == null || value === "";
  return (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-slate-400 dark:text-gray-500">{label}</p>
        <p className={`truncate text-sm text-slate-800 dark:text-gray-200 ${mono ? "font-mono" : ""}`} title={empty ? undefined : String(value)}>{empty ? "—" : value}</p>
      </div>
      {copy && !empty && <CopyButton value={value} copyLabel={label} />}
    </div>
  );
}

const ACTION = "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition";
const ACTION_NEUTRAL = `${ACTION} bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600`;
const ACTION_PRIMARY = `${ACTION} bg-brand-600 text-white hover:bg-brand-700`;
const ACTION_DANGER = `${ACTION} bg-red-50 text-red-700 ring-1 ring-red-200 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-400 dark:ring-red-800 dark:hover:bg-red-900/40`;

function Shell({ inline, children }) {
  return inline
    ? <section aria-label="Detalhes do usuário" className="motion-fade border-t border-slate-100 bg-slate-50/70 px-4 py-4 dark:border-gray-700/60 dark:bg-gray-800/30 sm:px-5">{children}</section>
    : <aside aria-label="Detalhes do usuário" className="card motion-slide-r w-full shrink-0 overflow-hidden lg:sticky lg:top-4 lg:w-96">{children}</aside>;
}

// `inline`: aberto na própria linha da lista (dados à esquerda, ações à direita), sem o cabeçalho de painel
export default function UserDetailPanel({ user, me, units, departments, onUpdate, onGrantAdmin, onRevokeAdmin, onResetPassword, onDelete, onClose, inline = false }) {
  const [editing, setEditing] = useState(false);
  const [sectors, setSectors] = useState([]);
  useEffect(() => { api.get("/sectors").then((r) => setSectors(r.data)).catch(() => {}); }, []);
  const isAdmin = user.role === "ADMIN";
  const isTech = user.role === "TECHNICIAN";
  const isChef = user.role === "CHEFE_SETOR";
  const isBase = user.role === "USER";
  const isMe = me?.id === user.id;
  const photo = useUserPhoto(user.id) || user.photoUrl;
  const opened = user._count?.openedTickets ?? 0;
  const assigned = user._count?.assignedTickets ?? 0;

  return (
    <Shell inline={inline}>
      {!inline && <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3 dark:border-gray-700">
        <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-200">Detalhes do usuário</h2>
        <button type="button" onClick={onClose} aria-label="Fechar detalhes" className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 dark:hover:bg-gray-700">
          <X size={15} />
        </button>
      </div>}

      <div className={inline ? "grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]" : "max-h-[calc(100vh-9rem)] space-y-5 overflow-y-auto p-5"}>
        {!inline && <div className="flex items-center gap-3">
          <Avatar name={user.name} userId={user.id} src={user.photoUrl} size="2xl" zoomable />
          <div className="min-w-0">
            <p className="break-words font-semibold text-slate-900 dark:text-gray-100">{user.name}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <RoleTag role={user.role} sector={user.sector} />
              {user.isChefe && user.role !== "CHEFE_SETOR" && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-medium text-slate-600 dark:bg-gray-700/50 dark:text-gray-300">Chefe*</span>}
              {!user.active && <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10.5px] font-medium text-red-600 dark:bg-red-900/20 dark:text-red-400">Inativo</span>}
            </div>
          </div>
        </div>}

        {editing ? (
          <UserEditForm
            user={user}
            units={units}
            departments={departments}
            onSave={async (patch) => { if (await onUpdate(user.id, patch)) setEditing(false); }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <div className={inline ? "grid content-start gap-x-6 gap-y-2.5 sm:grid-cols-2 xl:grid-cols-3" : "space-y-2.5"}>
            {/* Na linha a foto é pequena: aqui ela aparece grande e abre ampliada */}
            {inline && photo && <div className="row-span-2"><Avatar name={user.name} userId={user.id} src={user.photoUrl} size="2xl" zoomable /></div>}
            <Row label="CPF" value={user.cpf} mono copy />
            <Row label="Matrícula" value={user.matricula} copy />
            <Row label="Vínculo" value={PREFIXO_LABEL[user.prefixo]} />
            <Row label="Setor" value={user.department?.name} copy />
            {isChef && <Row label="Setores sob chefia" value={(user.chiefDepartments ?? []).map((d) => d.name).join(", ") || "Nenhum"} />}
            <Row label="Núcleo" value={user.unit?.name} />
            {isTech && <Row label="Equipe (módulo)" value={(user.sector ?? "GTI") === "GTI" ? "GTI" : user.sector} />}
            <Row label="E-mail" value={user.email} copy />
            <Row label="Telefone" value={user.telefone} copy />
            <Row label="Cadastrado em" value={new Date(user.createdAt).toLocaleDateString("pt-BR")} />

            {(opened > 0 || assigned > 0) && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                {(isTech || isAdmin) && (
                  <div className="rounded-xl bg-slate-50 px-3 py-2 dark:bg-gray-800/60">
                    <p className="text-lg font-semibold tabular-nums text-slate-800 dark:text-gray-100">{assigned}</p>
                    <p className="text-[11px] text-slate-500 dark:text-gray-400">Chamados atendidos</p>
                  </div>
                )}
                {(!(isTech || isAdmin) || opened > 0) && (
                  <div className="rounded-xl bg-slate-50 px-3 py-2 dark:bg-gray-800/60">
                    <p className="text-lg font-semibold tabular-nums text-slate-800 dark:text-gray-100">{opened}</p>
                    <p className="text-[11px] text-slate-500 dark:text-gray-400">Chamados abertos</p>
                  </div>
                )}
              </div>
            )}

            <button type="button" onClick={() => setEditing(true)} className="flex items-center gap-1.5 pt-1 text-xs text-brand-600 hover:underline dark:text-brand-400">
              <Pencil size={12} /> Editar dados
            </button>
          </div>
        )}

        <div className={inline ? "space-y-2 border-t border-slate-200 pt-4 dark:border-gray-700 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0" : "space-y-2 border-t border-slate-100 pt-4 dark:border-gray-700"}>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-gray-500">Ações</p>
          <div className="flex flex-wrap gap-2">
            {isBase && <button type="button" onClick={() => onUpdate(user.id, { role: "TECHNICIAN" })} className={ACTION_PRIMARY}><UserCheck size={12} /> Tornar Técnico</button>}
            {isBase && sectors.map((s) => (
              <button key={s.code} type="button" onClick={() => onUpdate(user.id, { role: "TECHNICIAN", sector: s.code })} className={ACTION_NEUTRAL}>
                <UserCheck size={12} /> Tornar equipe {s.name}
              </button>
            ))}
            {isTech && !isMe && sectors.length > 0 && (
              <select
                aria-label="Equipe do técnico" value={user.sector ?? "GTI"} onChange={(e) => onUpdate(user.id, { sector: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
              >
                <option value="GTI">Equipe: GTI</option>
                {sectors.map((s) => <option key={s.code} value={s.code}>Equipe: {s.name}</option>)}
              </select>
            )}
            {isBase && <button type="button" onClick={() => onUpdate(user.id, { role: "CHEFE_SETOR" })} className={ACTION_NEUTRAL}><ShieldCheck size={12} /> Tornar Chefe de Setor</button>}
            {isTech && !isMe && <button type="button" onClick={() => onUpdate(user.id, { role: "USER" })} className={ACTION_NEUTRAL}><X size={12} /> Remover função de Técnico</button>}
            {isChef && !isMe && <button type="button" onClick={() => onUpdate(user.id, { role: "USER" })} className={ACTION_NEUTRAL}><X size={12} /> Remover Chefe de Setor</button>}
            {me?.role === "ADMIN" && !isMe && !isAdmin && user.active && <button type="button" onClick={onGrantAdmin} className={ACTION_NEUTRAL}><Crown size={12} /> Tornar Admin</button>}
            {me?.role === "ADMIN" && !isMe && isAdmin && <button type="button" onClick={onRevokeAdmin} className={ACTION_NEUTRAL}><Crown size={12} /> Revogar Admin</button>}
            {user.active && !isAdmin && !isMe && <button type="button" onClick={() => onUpdate(user.id, { active: false })} className={ACTION_NEUTRAL}><UserX size={12} /> Desativar</button>}
            {!user.active && !isAdmin && <button type="button" onClick={() => onUpdate(user.id, { active: true })} className={ACTION_PRIMARY}><UserCheck size={12} /> Reativar</button>}
            {!isMe && <button type="button" onClick={onResetPassword} className={ACTION_NEUTRAL}><KeyRound size={12} /> Redefinir senha</button>}
            {!isAdmin && !isMe && <button type="button" onClick={onDelete} className={ACTION_DANGER}><Trash2 size={12} /> Excluir</button>}
          </div>
        </div>
      </div>
    </Shell>
  );
}
