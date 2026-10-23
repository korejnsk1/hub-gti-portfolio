import { useState } from "react";
import { Link } from "react-router-dom";
import { Blocks, Check, Pencil, Power, RefreshCw, ShieldAlert, ShieldCheck, Ticket, Trash2, Users, X } from "lucide-react";
import { api } from "../../lib/api";
import { STATUS_LABEL, Spinner, StatusBadge } from "../../components/ui";
import Avatar from "../../components/kit/Avatar";
import { usePeek } from "../peek/PeekContext";
import { RoleTag } from "../users/UserCard";
import { sectorPath } from "../sector/sectorUtils";

// Painel ao lado da grade: nome (editável), chefia, pessoas, chamados do setor (sob demanda) e as
// ações de ativar/desativar e excluir. Excluir só sem chamados: com eles, o caminho é desativar.

const ACTION = "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition disabled:opacity-40";
const ACTION_NEUTRAL = `${ACTION} bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600`;
const ACTION_PRIMARY = `${ACTION} bg-brand-600 text-white hover:bg-brand-700`;
const ACTION_DANGER = `${ACTION} bg-red-50 text-red-700 ring-1 ring-red-200 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-400 dark:ring-red-800 dark:hover:bg-red-900/40`;

function Section({ icon: Icon, title, count, children, action }) {
  return (
    <section className="space-y-2 border-t border-slate-100 pt-4 dark:border-gray-700" aria-label={title}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-gray-500">
          <Icon size={12} /> {title}{count != null && <span className="font-normal normal-case tracking-normal">({count})</span>}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Person({ u, extra }) {
  return (
    <li className="flex items-center gap-2.5">
      <Avatar name={u.name} userId={u.id} src={u.photoUrl} size="lg" />
      <Link to={`/painel/usuarios?user=${u.id}`} className={`min-w-0 flex-1 truncate text-sm hover:text-brand-600 dark:hover:text-brand-400 ${u.active ? "text-slate-700 dark:text-gray-200" : "text-slate-400 line-through dark:text-gray-500"}`} title="Abrir em Usuários">{u.name}</Link>
      <RoleTag role={u.role} sector={u.sector} />
      {extra}
    </li>
  );
}

// Chamados do setor, buscados só quando a pessoa pede (podem ser muitos)
function Tickets({ dept }) {
  const peek = usePeek();
  const [tickets, setTickets] = useState(null);
  const [loading, setLoading] = useState(false);
  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/tickets", { params: { department: dept.name, limit: 200 } });
      setTickets(data.tickets ?? []);
    } catch { setTickets([]); } finally { setLoading(false); }
  };
  if (!tickets) {
    return (
      <button type="button" onClick={load} disabled={loading || dept.tickets === 0} className={ACTION_NEUTRAL}>
        {loading ? <Spinner className="h-3.5 w-3.5" /> : <Ticket size={12} />} {dept.tickets === 0 ? "Nenhum chamado" : `Ver os ${dept.tickets} chamados`}
      </button>
    );
  }
  const byStatus = tickets.reduce((acc, t) => ({ ...acc, [t.status]: (acc[t.status] ?? 0) + 1 }), {});
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {Object.entries(byStatus).map(([s, n]) => (
          <span key={s} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-gray-800 dark:text-gray-300">{n} {STATUS_LABEL[s] ?? s}</span>
        ))}
        <button type="button" onClick={load} aria-label="Atualizar chamados" className="ml-auto text-slate-400 hover:text-brand-600"><RefreshCw size={12} className={loading ? "animate-spin" : ""} /></button>
      </div>
      <ul className="max-h-64 space-y-0.5 overflow-y-auto">
        {tickets.map((t) => (
          <li key={t.id}>
            <Link to={`/painel/chamado/${t.id}`} onClick={(e) => peek.handleClick(e, "ticket", t.id)} className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-xs transition hover:bg-slate-50 dark:hover:bg-gray-800/60">
              <span className="shrink-0 font-mono text-slate-400 dark:text-gray-500">{t.ticketNumber}</span>
              <span className="min-w-0 flex-1 truncate text-slate-600 dark:text-gray-300">{t.requesterName}</span>
              <StatusBadge status={t.status} flag={t.pauseFlag} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Shell({ inline, children }) {
  return inline
    ? <section aria-label="Detalhes do setor" className="motion-fade border-t border-slate-100 bg-slate-50/70 px-4 py-4 dark:border-gray-700/60 dark:bg-gray-800/30 sm:px-5">{children}</section>
    : <aside aria-label="Detalhes do setor" className="card motion-slide-r w-full shrink-0 overflow-hidden lg:sticky lg:top-4 lg:w-96">{children}</aside>;
}

// `inline`: aberto na própria linha da lista (pessoas à esquerda, chamados e ações à direita)
export default function DepartmentPanel({ dept: d, onRename, onToggle, onDelete, onClose, inline = false }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(d.name);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (name.trim().length < 2 || name.trim() === d.name) { setEditing(false); setName(d.name); return; }
    setSaving(true);
    if (await onRename(d, name.trim())) setEditing(false);
    setSaving(false);
  }

  return (
    <Shell inline={inline}>
      {!inline && <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3 dark:border-gray-700">
        <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-200">Detalhes do setor</h2>
        <button type="button" onClick={onClose} aria-label="Fechar detalhes" className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 dark:hover:bg-gray-700"><X size={15} /></button>
      </div>}

      <div className={inline ? "grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]" : "max-h-[calc(100vh-9rem)] space-y-4 overflow-y-auto p-5"}>
        <div className={inline ? "min-w-0 space-y-4" : "contents"}>
        {editing ? (
          <form onSubmit={(e) => { e.preventDefault(); save(); }} className="flex items-center gap-2">
            <input
              autoFocus aria-label="Nome do setor" className="field-input flex-1 py-1.5 text-sm" value={name} maxLength={100}
              onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { setEditing(false); setName(d.name); } }}
            />
            <button type="submit" disabled={saving || name.trim().length < 2} aria-label="Salvar nome" className="flex h-8 w-8 items-center justify-center rounded-lg text-emerald-600 hover:bg-emerald-50 disabled:opacity-40 dark:hover:bg-emerald-900/30">{saving ? <Spinner className="h-4 w-4" /> : <Check size={16} />}</button>
            <button type="button" onClick={() => { setEditing(false); setName(d.name); }} aria-label="Cancelar" className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-gray-800"><X size={16} /></button>
          </form>
        ) : (
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="break-words text-base font-semibold text-slate-900 dark:text-gray-100">{d.name}</p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">{d.active ? "Ativo: aparece no cadastro e na abertura de chamados" : "Inativo: fora das listas de escolha"}</p>
            </div>
            <button type="button" onClick={() => setEditing(true)} aria-label="Renomear setor" title="Renomear" className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-gray-800"><Pencil size={14} /></button>
          </div>
        )}

        <div className="grid grid-cols-3 gap-2">
          {[["Pessoas", d.people.length], ["Chamados", d.tickets], ["Chefes", d.chiefs.length]].map(([label, n]) => (
            <div key={label} className="rounded-xl bg-slate-50 px-3 py-2 dark:bg-gray-800/60">
              <p className="text-lg font-semibold tabular-nums text-slate-800 dark:text-gray-100">{n}</p>
              <p className="text-[11px] text-slate-500 dark:text-gray-400">{label}</p>
            </div>
          ))}
        </div>

        <Section icon={ShieldCheck} title="Chefia" count={d.chiefs.length || null}>
          {d.chiefs.length > 0 ? (
            <ul className="space-y-1.5">{d.chiefs.map((u) => <Person key={u.id} u={u} />)}</ul>
          ) : d.declared.length > 0 ? (
            <>
              <ul className="space-y-1.5">{d.declared.map((u) => <Person key={u.id} u={u} extra={<span className="text-[10.5px] font-medium text-amber-600 dark:text-amber-400">Chefe*</span>} />)}</ul>
              <p className="text-[11px] text-amber-600 dark:text-amber-400">* Declarou-se chefe no cadastro. Valide em Usuários (Tornar Chefe de Setor) para aprovar os chamados do setor.</p>
            </>
          ) : (
            <p className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-gray-500"><ShieldAlert size={13} /> Ninguém chefia este setor: chamados que pedem aprovação seguem sem a etapa do chefe.</p>
          )}
        </Section>

        {d.modules.length > 0 && (
          <Section icon={Blocks} title="Módulos que gerencia">
            <ul className="flex flex-wrap gap-1.5">
              {d.modules.map((m) => (
                <li key={m.code}><Link to={sectorPath(m.code, "/configuracoes")} className="inline-flex rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-medium text-violet-700 hover:underline dark:bg-violet-900/30 dark:text-violet-300">{m.name}</Link></li>
              ))}
            </ul>
          </Section>
        )}

        <Section icon={Users} title="Pessoas" count={d.people.length}>
          {d.people.length === 0
            ? <p className="text-xs text-slate-400 dark:text-gray-500">Ninguém está lotado neste setor.</p>
            : <ul className="max-h-72 space-y-1.5 overflow-y-auto">{d.people.map((u) => <Person key={u.id} u={u} />)}</ul>}
        </Section>

        </div>
        <div className={inline ? "min-w-0 space-y-4 lg:border-l lg:border-slate-200 lg:pl-5 dark:lg:border-gray-700" : "contents"}>
        <Section icon={Ticket} title="Chamados">
          <Tickets dept={d} />
        </Section>

        <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-gray-700">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-gray-500">Ações</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onToggle(d)} className={d.active ? ACTION_NEUTRAL : ACTION_PRIMARY}><Power size={12} /> {d.active ? "Desativar" : "Reativar"}</button>
            <button type="button" onClick={() => onDelete(d)} disabled={d.tickets > 0} title={d.tickets > 0 ? "Tem chamados: desative em vez de excluir" : "Excluir setor"} className={ACTION_DANGER}><Trash2 size={12} /> Excluir</button>
          </div>
          {d.tickets > 0 && <p className="text-[11px] text-slate-400 dark:text-gray-500">Com chamados vinculados, o setor não pode ser excluído; desative-o para tirá-lo das listas.</p>}
        </div>
        </div>
      </div>
    </Shell>
  );
}
