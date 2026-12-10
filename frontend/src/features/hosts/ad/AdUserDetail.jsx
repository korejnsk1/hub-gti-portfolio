import { useState } from "react";
import {
  Ban, CalendarClock, Check, Copy, Eye, EyeOff, FolderInput, KeyRound, LockOpen, Mail, Pencil, Phone, Plus,
  RefreshCw, ShieldCheck, TimerReset, UserCheck, Users, X,
} from "lucide-react";
import { BulkDialog } from "../../selection/BulkUi";
import { copyText } from "../../../lib/clipboard";
import {
  accountState, fileTime, generatePassword, loginLabel, passwordOk, passwordProblems, stateBadges, uacFlags, uacOf,
} from "./adModel";

const fmt = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Manaus", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
const fmtDay = (iso) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Manaus" }) : "—");
const initials = (name) => String(name).split(/[\s.\-]+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();

export const TONE = {
  slate: "bg-slate-100 text-slate-700 ring-slate-200 dark:bg-gray-800 dark:text-gray-300 dark:ring-gray-700",
  red: "bg-red-50 text-red-700 ring-red-200 dark:bg-red-900/20 dark:text-red-300 dark:ring-red-900",
  amber: "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:ring-amber-800",
  blue: "bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-900/20 dark:text-blue-300 dark:ring-blue-900",
  violet: "bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-900/20 dark:text-violet-300 dark:ring-violet-900",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-300 dark:ring-emerald-900",
};

export function StateBadges({ user, size = "sm" }) {
  const badges = stateBadges(user);
  if (!badges.length) return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${TONE.green}`}>Ativa</span>;
  return badges.map((b) => (
    <span key={b.key} className={`inline-flex items-center rounded-full px-2 py-0.5 ${size === "xs" ? "text-[10.5px]" : "text-[11px]"} font-medium ring-1 ring-inset ${TONE[b.tone]}`}>{b.label}</span>
  ));
}

// Só para contas de pessoas: conta de serviço ou interna nunca tem cadastro no HUB
export function HubBadge({ user, size = "sm" }) {
  if (user.kind !== "person") return null;
  const on = !!user.hubUserId;
  return (
    <span title={on ? "Tem cadastro ativo no HUB com este CPF" : "Nenhum cadastro ativo no HUB com este CPF"}
      className={`inline-flex items-center rounded-full px-2 py-0.5 ${size === "xs" ? "text-[10.5px]" : "text-[11px]"} font-semibold uppercase tracking-wide ring-1 ring-inset ${on ? TONE.green : TONE.red}`}>
      {on ? "Cadastrado" : "Sem cadastro"}
    </span>
  );
}

export function Avatar({ user, size = 40 }) {
  const off = !user.enabled;
  return (
    <span aria-hidden="true" style={{ width: size, height: size, fontSize: Math.round(size * 0.34) }}
      className={`flex shrink-0 items-center justify-center rounded-full font-semibold ${off ? "bg-slate-100 text-slate-400 dark:bg-gray-800 dark:text-gray-500" : user.kind === "person" ? "bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300" : "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300"}`}>
      {initials(user.name)}
    </span>
  );
}

function Row({ label, children, mono }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2 text-sm">
      <dt className="text-slate-500 dark:text-gray-400">{label}</dt>
      <dd className={`min-w-0 break-words text-slate-800 dark:text-gray-100 ${mono ? "font-mono text-[12.5px]" : ""}`}>{children ?? "—"}</dd>
    </div>
  );
}

function Section({ title, children, action }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-gray-500">{title}</h3>
        {action}
      </div>
      <dl className="space-y-1.5">{children}</dl>
    </section>
  );
}

function ActionButton({ icon: Icon, children, onClick, tone = "default", disabled, title }) {
  const cls = tone === "danger"
    ? "text-red-700 ring-red-200 hover:bg-red-50 dark:text-red-300 dark:ring-red-900 dark:hover:bg-red-900/20"
    : tone === "primary"
      ? "bg-brand-600 text-white ring-brand-600 hover:bg-brand-700"
      : "text-slate-700 ring-slate-200 hover:bg-slate-50 dark:text-gray-200 dark:ring-gray-700 dark:hover:bg-white/5";
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ring-1 ring-inset transition disabled:cursor-not-allowed disabled:opacity-40 ${cls}`}>
      <Icon size={13} /> {children}
    </button>
  );
}

function MiniAction({ icon: Icon, children, onClick, disabled, title }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title}
      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-200 dark:hover:bg-white/5">
      <Icon size={14} className="shrink-0 text-slate-400" /> {children}
    </button>
  );
}

// ── Diálogos ──────────────────────────────────────────────────────────────────────────────────────

// onConfirm pode ser assíncrono (AD de verdade): o diálogo espera e, se o AD recusar, mostra o motivo sem fechar
function ResetPasswordDialog({ user, who, live, onClose, onConfirm }) {
  const locked = !!user.lockedAt;
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [mustChange, setMustChange] = useState(user.kind === "person");
  const [unlock, setUnlock] = useState(true);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const rules = passwordProblems(pw, { sam: user.sam, name: user.name });
  const ok = passwordOk(pw, { sam: user.sam, name: user.name }) && pw === pw2;

  const generate = () => {
    const g = generatePassword();
    setPw(g);
    setPw2(g);
    setShow(true);
    setCopied(false);
  };
  // A senha nova sai da memória da tela ao fechar ou confirmar
  const close = () => { setPw(""); setPw2(""); onClose(); };
  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      await onConfirm({ password: pw, mustChange, unlock: locked && unlock });
      setPw("");
      setPw2("");
    } catch (ex) {
      setError(ex?.message || "Não foi possível redefinir a senha");
      setBusy(false);
    }
  };

  return (
    <BulkDialog title="Redefinir senha" subtitle={`${user.name} · ${who}`} onClose={close}
      confirmLabel="Redefinir senha" confirmDisabled={!ok} busy={busy} onConfirm={confirm}>
      <div className="space-y-3">
        {live && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:ring-amber-800">
            Grava no AD de verdade, com a sua conta. A senha atual da pessoa deixa de valer na hora.
          </p>
        )}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label className="field-label !mb-0" htmlFor="ad-newpw">Senha nova</label>
            <button type="button" onClick={generate} className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"><RefreshCw size={11} /> Gerar senha forte</button>
          </div>
          <div className="relative">
            <input id="ad-newpw" type={show ? "text" : "password"} value={pw} onChange={(e) => { setPw(e.target.value); setCopied(false); }}
              autoComplete="new-password" data-lpignore="true" data-1p-ignore="true" className="field-input pr-16 font-mono" />
            <span className="absolute right-1.5 top-1/2 flex -translate-y-1/2">
              {pw && (
                <button type="button" onClick={async () => setCopied(await copyText(pw))} aria-label="Copiar senha" className="rounded-md p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-gray-200">
                  {copied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                </button>
              )}
              <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Esconder senha" : "Mostrar senha"} className="rounded-md p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-gray-200">
                {show ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </span>
          </div>
        </div>
        <div className="space-y-1">
          <label className="field-label" htmlFor="ad-newpw2">Repita a senha</label>
          <input id="ad-newpw2" type={show ? "text" : "password"} value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" data-lpignore="true" data-1p-ignore="true" className="field-input font-mono" />
          {pw2 && pw !== pw2 && <p className="text-xs text-red-600 dark:text-red-400">As senhas não batem</p>}
        </div>
        <ul className="space-y-1 text-xs">
          {rules.map((r) => (
            <li key={r.key} className={`flex items-center gap-1.5 ${r.ok ? "text-emerald-700 dark:text-emerald-400" : "text-slate-500 dark:text-gray-400"}`}>
              {r.ok ? <Check size={12} /> : <X size={12} />} {r.label}
            </li>
          ))}
        </ul>
        <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-gray-200">
          <input type="checkbox" checked={mustChange} onChange={(e) => setMustChange(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600" />
          <span>Exigir troca da senha no próximo logon</span>
        </label>
        {locked && (
          <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-gray-200">
            <input type="checkbox" checked={unlock} onChange={(e) => setUnlock(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600" />
            <span>Desbloquear a conta também</span>
          </label>
        )}
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      </div>
    </BulkDialog>
  );
}

// Confirmação que pode esperar o AD: fica aberta e mostra o motivo se ele recusar
function useAsyncConfirm(onConfirm) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (payload) => {
    setBusy(true);
    setError("");
    try {
      await onConfirm(payload);
    } catch (ex) {
      setError(ex?.message || "O AD recusou a alteração");
      setBusy(false);
    }
  };
  return { busy, error, run };
}

export const DISABLE_CONFIRM_WORD = "DESATIVAR";

function DisableDialog({ user, who, live, onClose, onConfirm }) {
  const [reason, setReason] = useState("");
  const [move, setMove] = useState(user.kind === "person" && !live);
  const [typed, setTyped] = useState("");
  const { busy, error, run } = useAsyncConfirm(onConfirm);
  const typedOk = !live || typed.trim().toUpperCase() === DISABLE_CONFIRM_WORD;
  return (
    <BulkDialog danger title={live ? "Desativar conta" : "Desabilitar conta"} subtitle={`${user.name} · ${who}`} onClose={onClose} busy={busy}
      confirmLabel={live ? "Desativar no AD" : "Desabilitar"} confirmDisabled={reason.trim().length < 5 || !typedOk}
      onConfirm={() => run({ reason: reason.trim(), move, confirm: typed.trim() })}>
      <div className="space-y-3">
        <p className="text-sm text-slate-600 dark:text-gray-300">A pessoa não consegue mais entrar nos computadores, no e-mail nem nos sistemas que usam o AD. Grupos e dados continuam na conta.</p>
        {live && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800 ring-1 ring-inset ring-red-200 dark:bg-red-900/20 dark:text-red-300 dark:ring-red-900">
            Grava no AD de verdade, com a sua conta, e vale na hora (sessões já abertas no Windows caem no próximo bloqueio ou logon).
          </p>
        )}
        {user.kind !== "person" && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:ring-amber-800">
            Conta de serviço: o que depende dela para de funcionar.
          </p>
        )}
        <div className="space-y-1">
          <label className="field-label" htmlFor="ad-reason">Motivo *</label>
          <textarea id="ad-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Ex.: desligamento, afastamento, conta sem uso" className="field-input resize-none" />
        </div>
        {live ? (
          <div className="space-y-1">
            <label className="field-label" htmlFor="ad-confirm">Digite <span className="font-mono font-semibold">{DISABLE_CONFIRM_WORD}</span> para confirmar</label>
            <input id="ad-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false}
              className="field-input font-mono uppercase" placeholder={DISABLE_CONFIRM_WORD} />
          </div>
        ) : (
          <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-gray-200">
            <input type="checkbox" checked={move} onChange={(e) => setMove(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600" />
            <span>Mover para a OU <span className="font-mono text-xs">Usuarios › Desabilitados</span></span>
          </label>
        )}
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      </div>
    </BulkDialog>
  );
}

function SimpleConfirm({ title, user, who, text, confirmLabel, danger, onClose, onConfirm }) {
  const { busy, error, run } = useAsyncConfirm(onConfirm);
  return (
    <BulkDialog danger={danger} title={title} subtitle={`${user.name} · ${who}`} onClose={onClose} confirmLabel={confirmLabel} busy={busy} onConfirm={() => run()}>
      <p className="text-sm text-slate-600 dark:text-gray-300">{text}</p>
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </BulkDialog>
  );
}

function ExpiresDialog({ user, onClose, onConfirm }) {
  const [never, setNever] = useState(!user.accountExpires);
  const [date, setDate] = useState(user.accountExpires ? user.accountExpires.slice(0, 10) : "");
  return (
    <BulkDialog title="Expiração da conta" subtitle={user.name} onClose={onClose} confirmLabel="Salvar"
      confirmDisabled={!never && !date} onConfirm={() => onConfirm(never ? null : new Date(`${date}T23:59:00-04:00`).toISOString())}>
      <div className="space-y-3 text-sm text-slate-700 dark:text-gray-200">
        <label className="flex items-center gap-2"><input type="radio" checked={never} onChange={() => setNever(true)} /> Nunca expira</label>
        <label className="flex items-center gap-2"><input type="radio" checked={!never} onChange={() => setNever(false)} /> Expira no fim do dia</label>
        {!never && <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="field-input" aria-label="Data de expiração" />}
        <p className="text-xs text-slate-500 dark:text-gray-400">Útil para estagiários e terceirizados: a conta para de funcionar sozinha na data.</p>
      </div>
    </BulkDialog>
  );
}

function MoveDialog({ user, ous, onClose, onConfirm }) {
  const options = ous.filter((o) => o.startsWith("Usuarios") && o !== user.ou);
  const [ou, setOu] = useState(options[0] ?? "");
  return (
    <BulkDialog title="Mover para outra OU" subtitle={`${user.name} · hoje em ${user.ou}`} onClose={onClose} confirmLabel="Mover" confirmDisabled={!ou} onConfirm={() => onConfirm(ou)}>
      <div className="space-y-1">
        <label className="field-label" htmlFor="ad-ou">Unidade organizacional</label>
        <select id="ad-ou" value={ou} onChange={(e) => setOu(e.target.value)} className="field-input">
          {options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      </div>
    </BulkDialog>
  );
}

function AddGroupDialog({ user, groups, onClose, onConfirm }) {
  const [q, setQ] = useState("");
  const [pick, setPick] = useState(null);
  const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const options = groups.filter((g) => !user.memberOf.includes(g.id) && fold(`${g.name} ${g.description}`).includes(fold(q.trim())));
  return (
    <BulkDialog title="Adicionar a um grupo" subtitle={user.name} onClose={onClose} confirmLabel="Adicionar" confirmDisabled={!pick} onConfirm={() => onConfirm(pick)}>
      <div className="space-y-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar grupo" aria-label="Buscar grupo" className="field-input py-1.5 text-sm" autoFocus />
        <ul className="max-h-64 space-y-0.5 overflow-y-auto rounded-xl border border-slate-200 p-1 dark:border-gray-700" role="listbox" aria-label="Grupos">
          {options.length === 0 && <li className="px-2 py-3 text-center text-xs text-slate-400">Nenhum grupo</li>}
          {options.map((g) => (
            <li key={g.id}>
              <button type="button" role="option" aria-selected={pick === g.id} onClick={() => setPick(g.id)}
                className={`w-full rounded-lg px-2.5 py-1.5 text-left text-sm transition ${pick === g.id ? "bg-brand-50 text-brand-800 dark:bg-brand-900/30 dark:text-brand-200" : "hover:bg-slate-50 dark:hover:bg-white/5"}`}>
                <span className="block font-medium">{g.name}</span>
                <span className="block truncate text-xs text-slate-500 dark:text-gray-400">{g.description}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </BulkDialog>
  );
}

function EditDialog({ user, onClose, onConfirm }) {
  const [form, setForm] = useState({ title: user.title ?? "", department: user.department ?? "", office: user.office ?? "", phone: user.phone ?? "", description: user.description ?? "" });
  const field = (key, label, extra = {}) => (
    <div className="space-y-1">
      <label className="field-label" htmlFor={`ad-edit-${key}`}>{label}</label>
      <input id={`ad-edit-${key}`} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="field-input" maxLength={120} {...extra} />
    </div>
  );
  return (
    <BulkDialog title="Editar dados" subtitle={user.name} onClose={onClose} confirmLabel="Salvar" onConfirm={() => onConfirm(form)}>
      <div className="space-y-3">
        {field("title", "Cargo (title)")}
        {field("department", "Setor (department)")}
        {field("office", "Escritório (physicalDeliveryOfficeName)")}
        {field("phone", "Telefone (telephoneNumber)", { inputMode: "tel" })}
        {field("description", "Descrição")}
      </div>
    </BulkDialog>
  );
}

// ── Ficha ─────────────────────────────────────────────────────────────────────────────────────────

// readOnly (modo "ldaps"): das ações só fica "Redefinir senha", que grava no AD de verdade; sem "Mais ações",
// e os grupos não levam para a aba Grupos
export default function AdUserDetail({ user, directory, me, cfg, hubUser, onAct, onOpenGroup, onOpenHubUser, onClose, readOnly = false }) {
  const [dialog, setDialog] = useState(null);
  const [tab, setTab] = useState("conta");
  const s = accountState(user);
  const self = user.sam === me;
  const groups = user.memberOf.map((id) => directory.groups.find((g) => g.id === id)).filter(Boolean);
  const manager = user.managerId ? directory.users.find((u) => u.id === user.managerId) : null;
  const run = (action, payload) => { setDialog(null); onAct(user.id, action, payload); };
  const runAsync = async (action, payload) => { await onAct(user.id, action, payload); setDialog(null); };
  const who = `${cfg.netbios}\\${loginLabel(user.sam)}`;
  const uac = uacOf(user);

  return (
    <div className="space-y-4">
      <header className="flex items-start gap-3">
        <Avatar user={user} size={44} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold text-slate-900 dark:text-gray-100">{user.name}</h2>
          <p className="truncate font-mono text-xs text-slate-500 dark:text-gray-400">{who}</p>
          <div className="mt-1 flex flex-wrap gap-1"><HubBadge user={user} /><StateBadges user={user} /></div>
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/10 dark:hover:text-gray-200"><X size={16} /></button>
      </header>

      {readOnly && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Ações">
          <ActionButton icon={KeyRound} tone="primary" onClick={() => setDialog("reset")} disabled={self}
            title={self ? "Para trocar a sua própria senha, use Ctrl+Alt+Del no Windows" : undefined}>Redefinir senha</ActionButton>
          {s.enabled
            ? <ActionButton icon={Ban} tone="danger" onClick={() => setDialog("disable")} disabled={self || user.kind === "builtin"}
                title={self ? "Você não pode desativar a sua própria conta" : user.kind === "builtin" ? "Conta interna do Windows: não é desativada por aqui" : undefined}>Desativar conta</ActionButton>
            : <ActionButton icon={UserCheck} onClick={() => setDialog("enable")} disabled={self}>Reativar conta</ActionButton>}
        </div>
      )}
      {!readOnly && <div className="flex flex-wrap gap-1.5" role="group" aria-label="Ações principais">
        <ActionButton icon={KeyRound} tone="primary" onClick={() => setDialog("reset")}>Redefinir senha</ActionButton>
        {s.locked && <ActionButton icon={LockOpen} onClick={() => setDialog("unlock")}>Desbloquear</ActionButton>}
        {s.enabled
          ? <ActionButton icon={Ban} tone="danger" onClick={() => setDialog("disable")} disabled={self} title={self ? "Você não pode desabilitar a própria conta" : undefined}>Desabilitar</ActionButton>
          : <ActionButton icon={UserCheck} onClick={() => setDialog("enable")}>Habilitar</ActionButton>}
      </div>}

      <div className="flex gap-1 border-b border-slate-200 text-sm dark:border-gray-700" role="tablist">
        {[["conta", "Conta"], ["grupos", `Grupos (${groups.length})`], ["acoes", "Mais ações"], ["atributos", "Atributos"]].filter(([k]) => !readOnly || k !== "acoes").map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`-mb-px border-b-2 px-2.5 pb-2 pt-1 font-medium transition ${tab === k ? "border-brand-600 text-brand-700 dark:border-brand-400 dark:text-brand-300" : "border-transparent text-slate-500 hover:text-slate-700 dark:text-gray-400 dark:hover:text-gray-200"}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === "conta" && (
        <div className="space-y-5">
          <Section title="Identificação">
            <Row label="Login">{who}</Row>
            <Row label="UPN" mono>{user.upn}</Row>
            <Row label="OU">{user.ou}</Row>
            <Row label="Criada em">{fmtDay(user.created)}</Row>
            <Row label="Alterada em">{fmt(user.changed)}</Row>
            <Row label="Expira em">{user.accountExpires ? fmtDay(user.accountExpires) : "Nunca"}</Row>
            {user.description && <Row label="Descrição">{user.description}</Row>}
          </Section>
          <Section title="Senha">
            <Row label="Última troca">{fmt(user.pwdLastSet)}</Row>
            <Row label="Expira">{user.pwdNeverExpires ? "Nunca (conta configurada assim)" : s.mustChange ? "Precisa trocar no próximo logon" : fmt(s.pwdExpiresAt)}</Row>
            <Row label="Senhas erradas">{user.badPwdCount}{user.lastBadPwd ? ` · última em ${fmt(user.lastBadPwd)}` : ""}</Row>
            {s.locked && <Row label="Bloqueada desde">{fmt(user.lockedAt)}</Row>}
          </Section>
          <Section title="Último acesso">
            <Row label="Logon">{user.lastLogon ? fmt(user.lastLogon) : "Nunca entrou"}</Row>
            {!readOnly && <Row label="Computador" mono>{user.lastLogonComputer}</Row>}
          </Section>
          <Section title="Contato e cargo" action={readOnly ? null : <button type="button" onClick={() => setDialog("edit")} className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"><Pencil size={11} /> Editar</button>}>
            <Row label="E-mail">{user.mail ? <span className="inline-flex items-center gap-1"><Mail size={12} className="text-slate-400" /> {user.mail}</span> : null}</Row>
            <Row label="Telefone">{user.phone ? <span className="inline-flex items-center gap-1"><Phone size={12} className="text-slate-400" /> {user.phone}</span> : null}</Row>
            <Row label="Cargo">{user.title}</Row>
            <Row label="Setor">{user.department}</Row>
            <Row label="Escritório">{user.office}</Row>
            <Row label="Gestor">{manager?.name}</Row>
          </Section>
          {hubUser && (
            <button type="button" onClick={() => onOpenHubUser(hubUser.id)} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">
              <Users size={14} /> Ver cadastro no HUB GTI
            </button>
          )}
        </div>
      )}

      {tab === "grupos" && (
        <div className="space-y-3">
          {!readOnly && (
            <div className="flex justify-end">
              <ActionButton icon={Plus} onClick={() => setDialog("addGroup")}>Adicionar a grupo</ActionButton>
            </div>
          )}
          {groups.length === 0 && <p className="py-4 text-center text-sm text-slate-500 dark:text-gray-400">Não está em nenhum grupo.</p>}
          <ul className="space-y-1">
            {groups.map((g) => (readOnly ? (
              <li key={g.id} className="rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-gray-800/60">
                <span className="block truncate text-sm font-medium text-slate-800 dark:text-gray-100">{g.name}</span>
                <span className="block truncate text-xs text-slate-500 dark:text-gray-400">{g.ou || g.dn}</span>
              </li>
            ) : (
              <li key={g.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-gray-800/60">
                <button type="button" onClick={() => onOpenGroup(g.id)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-sm font-medium text-slate-800 hover:underline dark:text-gray-100">{g.name}</span>
                  <span className="block truncate text-xs text-slate-500 dark:text-gray-400">{g.type} · {g.scope}</span>
                </button>
                <button type="button" onClick={() => setDialog({ removeGroup: g })} aria-label={`Tirar de ${g.name}`} title="Tirar do grupo"
                  className="rounded-md p-1.5 text-slate-400 hover:bg-white hover:text-red-600 dark:hover:bg-gray-900 dark:hover:text-red-400"><X size={14} /></button>
              </li>
            )))}
          </ul>
        </div>
      )}

      {tab === "acoes" && (
        <div className="space-y-0.5">
          <MiniAction icon={TimerReset} onClick={() => setDialog("mustChange")} disabled={s.mustChange}>Exigir troca de senha no próximo logon</MiniAction>
          <MiniAction icon={ShieldCheck} onClick={() => setDialog("neverExpires")}>{user.pwdNeverExpires ? "Fazer a senha voltar a expirar" : "Senha nunca expira"}</MiniAction>
          <MiniAction icon={CalendarClock} onClick={() => setDialog("expires")}>Definir expiração da conta</MiniAction>
          <MiniAction icon={FolderInput} onClick={() => setDialog("move")} disabled={user.kind !== "person"}>Mover para outra OU</MiniAction>
          <MiniAction icon={Plus} onClick={() => setDialog("addGroup")}>Adicionar a grupo</MiniAction>
          <MiniAction icon={Pencil} onClick={() => setDialog("edit")}>Editar dados (cargo, setor, telefone)</MiniAction>
          {s.locked && <MiniAction icon={LockOpen} onClick={() => setDialog("unlock")}>Desbloquear conta</MiniAction>}
          {s.enabled
            ? <MiniAction icon={Ban} onClick={() => setDialog("disable")} disabled={self} title={self ? "Você não pode desabilitar a própria conta" : undefined}>Desabilitar conta</MiniAction>
            : <MiniAction icon={UserCheck} onClick={() => setDialog("enable")}>Habilitar conta</MiniAction>}
        </div>
      )}

      {tab === "atributos" && (
        <dl className="space-y-1.5 text-xs">
          {[
            ["distinguishedName", user.dn],
            ["sAMAccountName", user.sam],
            ["userPrincipalName", user.upn],
            ["displayName", user.name],
            ["mail", user.mail],
            ["userAccountControl", `${uac} (${uacFlags(uac).join(", ")})`],
            ["pwdLastSet", user.raw?.pwdLastSet ?? fileTime(user.pwdLastSet)],
            ["lastLogonTimestamp", user.raw?.lastLogonTimestamp ?? fileTime(user.lastLogon)],
            ["lockoutTime", user.raw?.lockoutTime ?? fileTime(user.lockedAt)],
            ["badPwdCount", String(user.badPwdCount)],
            ["accountExpires", user.raw?.accountExpires ?? (user.accountExpires ? fileTime(user.accountExpires) : "9223372036854775807")],
            ["memberOf", groups.map((g) => g.dn).join("\n") || "—"],
          ].map(([k, v]) => (
            <div key={k} className="grid grid-cols-[9.5rem_minmax(0,1fr)] gap-2">
              <dt className="font-mono text-slate-500 dark:text-gray-400">{k}</dt>
              <dd className="whitespace-pre-line break-all font-mono text-slate-800 dark:text-gray-100">{v ?? "—"}</dd>
            </div>
          ))}
        </dl>
      )}

      {dialog === "reset" && (
        <ResetPasswordDialog user={user} who={who} live={readOnly} onClose={() => setDialog(null)}
          onConfirm={async (p) => { await onAct(user.id, "reset", p); setDialog(null); }} />
      )}
      {dialog === "disable" && <DisableDialog user={user} who={who} live={readOnly} onClose={() => setDialog(null)} onConfirm={(p) => runAsync("disable", p)} />}
      {dialog === "enable" && (
        <SimpleConfirm who={who} title={readOnly ? "Reativar conta" : "Habilitar conta"} user={user} confirmLabel={readOnly ? "Reativar no AD" : "Habilitar"}
          text={`A conta volta a entrar nos computadores e sistemas.${readOnly ? " Grava no AD de verdade, com a sua conta." : ""} Confira os grupos e, se for o caso, redefina a senha.`}
          onClose={() => setDialog(null)} onConfirm={() => runAsync("enable")} />
      )}}
      {dialog === "unlock" && <SimpleConfirm who={who} title="Desbloquear conta" user={user} confirmLabel="Desbloquear" text={`Bloqueada desde ${fmt(user.lockedAt)} por ${user.badPwdCount} senhas erradas. A senha continua a mesma.`} onClose={() => setDialog(null)} onConfirm={() => run("unlock")} />}
      {dialog === "mustChange" && <SimpleConfirm who={who} title="Exigir troca de senha" user={user} confirmLabel="Exigir troca" text="No próximo logon o Windows pede uma senha nova antes de entrar." onClose={() => setDialog(null)} onConfirm={() => run("mustChange")} />}
      {dialog === "neverExpires" && <SimpleConfirm who={who} title={user.pwdNeverExpires ? "Senha volta a expirar" : "Senha nunca expira"} user={user} confirmLabel="Confirmar" text={user.pwdNeverExpires ? "A senha passa a seguir a política do domínio (troca a cada 90 dias)." : "Recomendado só para contas de serviço: a senha deixa de expirar."} onClose={() => setDialog(null)} onConfirm={() => run("neverExpires", !user.pwdNeverExpires)} />}
      {dialog === "expires" && <ExpiresDialog user={user} onClose={() => setDialog(null)} onConfirm={(v) => run("expires", v)} />}
      {dialog === "move" && <MoveDialog user={user} ous={directory.ous} onClose={() => setDialog(null)} onConfirm={(ou) => run("move", ou)} />}
      {dialog === "addGroup" && <AddGroupDialog user={user} groups={directory.groups} onClose={() => setDialog(null)} onConfirm={(gid) => run("addGroup", gid)} />}
      {dialog === "edit" && <EditDialog user={user} onClose={() => setDialog(null)} onConfirm={(p) => run("edit", p)} />}
      {dialog?.removeGroup && <SimpleConfirm who={who} danger title="Tirar do grupo" user={user} confirmLabel="Tirar do grupo" text={`Sai de ${dialog.removeGroup.name} e perde os acessos que vêm dele.`} onClose={() => setDialog(null)} onConfirm={() => run("removeGroup", dialog.removeGroup.id)} />}
    </div>
  );
}

