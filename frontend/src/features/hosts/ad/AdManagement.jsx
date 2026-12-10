import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, LogOut, RefreshCw, Search, ShieldCheck, Users, UsersRound, X } from "lucide-react";
import { Link } from "react-router-dom";
import Tabs from "../../../components/kit/Tabs";
import { Spinner } from "../../../components/ui";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { api } from "../../../lib/api";
import AdLogin from "./AdLogin";
import AdUserDetail, { Avatar, HubBadge, StateBadges } from "./AdUserDetail";
import { applyAdAction, buildDirectory } from "./adMock";
import { USER_FILTERS, adUserPasses, countByFilter, fromAdUsers, loginLabel } from "./adModel";
import { adGet, adLogout, adPost, checkAdIdle, touchAd, useAdSession } from "./adSession";
import { useAdConfig } from "./adConfig";

// Diretório de exemplo guardado só na memória da página: as ações feitas na demonstração continuam
// valendo ao trocar de aba e somem ao recarregar. Mudou a configuração (base DN, OUs), monta de novo.
let memoryDir = null;
let memoryKey = "";

const ACTION_MSG = {
  reset: (u) => `Senha de ${u.name} redefinida`,
  unlock: (u) => `${u.name} desbloqueada`,
  disable: (u) => `Conta de ${u.name} desabilitada`,
  enable: (u) => `Conta de ${u.name} habilitada`,
  mustChange: (u) => `${u.name} vai trocar a senha no próximo logon`,
  neverExpires: (u, on) => (on ? `Senha de ${u.name} não expira mais` : `Senha de ${u.name} volta a expirar`),
  expires: (u, v) => (v ? `Conta de ${u.name} expira em ${new Date(v).toLocaleDateString("pt-BR")}` : `Conta de ${u.name} não expira`),
  move: (u, ou) => `${u.name} movida para ${ou}`,
  edit: (u) => `Dados de ${u.name} salvos`,
  addGroup: (u) => `${u.name} adicionada ao grupo`,
  removeGroup: (u) => `${u.name} tirada do grupo`,
};

const fmtShort = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Manaus", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "nunca");
const fmtTime = (ms) => new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Manaus", hour: "2-digit", minute: "2-digit" });

function SessionBar({ session, cfg, onRefresh, refreshing }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => { setNow(Date.now()); checkAdIdle(cfg.idleMin); }, 15000);
    return () => clearInterval(t);
  }, [cfg.idleMin]);
  const left = Math.max(0, Math.ceil((session.lastActivity + cfg.idleMin * 60000 - now) / 60000));
  return (
    <div className="card flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
      <span className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400"><ShieldCheck size={16} /> Conectado ao AD</span>
      <span className="min-w-0 text-slate-700 dark:text-gray-200">
        <span className="font-medium">{session.account.name}</span>{" "}
        <span className="font-mono text-xs text-slate-500 dark:text-gray-400">{cfg.netbios}\{loginLabel(session.account.sam)}</span>
      </span>
      <span className="font-mono text-xs text-slate-400 dark:text-gray-500">{cfg.server}</span>
      <span className="text-xs text-slate-500 dark:text-gray-400">desde {fmtTime(session.since)} · cai em {left} min sem uso</span>
      {session.mode === "mock"
        ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">Demonstração</span>
        : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-slate-600 dark:bg-gray-800 dark:text-gray-300">AD real</span>}
      <span className="ml-auto flex gap-2">
        {onRefresh && (
          <button type="button" onClick={onRefresh} disabled={refreshing} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50">
            {refreshing ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw size={13} />} Atualizar lista
          </button>
        )}
        <button type="button" onClick={() => adLogout()} className="btn-secondary px-3 py-1.5 text-xs"><LogOut size={13} /> Sair do AD</button>
      </span>
    </div>
  );
}

function UserRow({ user, active, onPick }) {
  return (
    <li>
      <button type="button" onClick={() => onPick(user.id)} aria-current={active || undefined}
        className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-white/5 ${active ? "bg-brand-50/70 dark:bg-brand-900/20" : ""}`}>
        <Avatar user={user} size={34} />
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-sm font-semibold ${user.enabled ? "text-slate-800 dark:text-gray-100" : "text-slate-400 line-through decoration-slate-300 dark:text-gray-500"}`}>{user.name}</span>
          <span className="block truncate text-xs text-slate-500 dark:text-gray-400">
            <span className="font-mono">{loginLabel(user.sam)}</span>{user.title ? ` · ${user.title}` : ""}{user.department ? ` · ${user.department}` : ""}
          </span>
        </span>
        <span className="hidden flex-wrap justify-end gap-1 sm:flex"><HubBadge user={user} size="xs" /><StateBadges user={user} size="xs" /></span>
        <span className="hidden w-24 shrink-0 text-right text-[11px] text-slate-400 md:block" title="Último logon">{fmtShort(user.lastLogon)}</span>
      </button>
    </li>
  );
}

function UsersTab({ dir, cfg, selectedId, onSelect, me, hubById, onAct, onOpenGroup, onOpenHubUser, readOnly }) {
  const [text, setText] = useState("");
  const [filter, setFilter] = useState("all");
  const [ou, setOu] = useState("");
  const detailRef = useRef(null);
  const counts = useMemo(() => countByFilter(dir.users), [dir.users]);
  const list = useMemo(() => dir.users.filter((u) => adUserPasses(u, { text, filter, ou })), [dir.users, text, filter, ou]);
  const selected = dir.users.find((u) => u.id === selectedId) ?? null;

  const pick = (id) => {
    onSelect(id);
    if (window.matchMedia?.("(max-width: 1023px)").matches) requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
      <section aria-label="Usuários do AD" className="card overflow-hidden">
        <div className="space-y-3 border-b border-slate-100 p-4 dark:border-gray-800">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[14rem] flex-1">
              <span className="sr-only">Buscar usuário</span>
              <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setText(""); }}
                placeholder="Nome, CPF, e-mail, setor ou cargo" className="field-input py-1.5 pl-8 pr-8 text-sm" />
              {text && <button type="button" onClick={() => setText("")} aria-label="Limpar busca" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600"><X size={14} /></button>}
            </label>
            <select value={ou} onChange={(e) => setOu(e.target.value)} aria-label="Unidade organizacional" className="field-input w-auto max-w-[16rem] py-1.5 text-sm">
              <option value="">Todas as OUs</option>
              {dir.ous.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Situação da conta">
            {USER_FILTERS.map((f) => (
              <button key={f.key} type="button" role="radio" aria-checked={filter === f.key} onClick={() => setFilter(f.key)}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset transition ${filter === f.key ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50 dark:bg-gray-800 dark:text-gray-300 dark:ring-gray-700 dark:hover:bg-gray-700"}`}>
                {f.label} <span className={`tabular-nums ${filter === f.key ? "text-white/80" : "text-slate-400"}`}>{counts[f.key]}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500 dark:text-gray-400">{list.length} de {dir.users.length} contas</p>
        </div>
        {list.length === 0
          ? <p className="p-8 text-center text-sm text-slate-500 dark:text-gray-400">Nenhuma conta encontrada.</p>
          : <ul className="max-h-[calc(100vh-22rem)] min-h-[20rem] divide-y divide-slate-100 overflow-y-auto dark:divide-gray-800">{list.map((u) => <UserRow key={u.id} user={u} active={u.id === selectedId} onPick={pick} />)}</ul>}
      </section>

      <aside ref={detailRef} aria-label="Ficha do usuário" className="card h-fit scroll-mt-4 p-5 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
        {selected ? (
          <AdUserDetail key={selected.id} user={selected} directory={dir} cfg={cfg} me={me} hubUser={selected.hubUserId ? hubById.get(selected.hubUserId) : null}
            onAct={onAct} onOpenGroup={onOpenGroup} onOpenHubUser={onOpenHubUser} onClose={() => onSelect(null)} readOnly={readOnly} />
        ) : (
          <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-slate-500 dark:text-gray-400">
            <Users size={24} className="text-slate-300 dark:text-gray-600" />
            {readOnly ? "Escolha uma conta para ver o cadastro." : "Escolha uma conta para ver o cadastro e as ações."}
          </div>
        )}
      </aside>
    </div>
  );
}

function GroupsTab({ dir, selectedId, onSelect, onOpenUser }) {
  const [text, setText] = useState("");
  const fold = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const list = dir.groups.filter((g) => fold(`${g.name} ${g.description}`).includes(fold(text.trim())));
  const group = dir.groups.find((g) => g.id === selectedId) ?? null;
  const members = group ? group.members.map((id) => dir.users.find((u) => u.id === id)).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name)) : [];
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
      <section aria-label="Grupos do AD" className="card overflow-hidden">
        <div className="border-b border-slate-100 p-4 dark:border-gray-800">
          <label className="relative block">
            <span className="sr-only">Buscar grupo</span>
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Buscar grupo" className="field-input py-1.5 pl-8 text-sm" />
          </label>
        </div>
        <ul className="max-h-[calc(100vh-18rem)] min-h-[20rem] divide-y divide-slate-100 overflow-y-auto dark:divide-gray-800">
          {list.map((g) => (
            <li key={g.id}>
              <button type="button" onClick={() => onSelect(g.id)} aria-current={g.id === selectedId || undefined}
                className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-white/5 ${g.id === selectedId ? "bg-brand-50/70 dark:bg-brand-900/20" : ""}`}>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400"><UsersRound size={16} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-800 dark:text-gray-100">{g.name}</span>
                  <span className="block truncate text-xs text-slate-500 dark:text-gray-400">{g.description}</span>
                </span>
                <span className="hidden text-[11px] text-slate-400 sm:block">{g.type} · {g.scope}</span>
                <span className="w-10 text-right text-xs tabular-nums text-slate-500">{g.members.length}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <aside aria-label="Membros do grupo" className="card h-fit p-5 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
        {group ? (
          <div className="space-y-4">
            <header>
              <h2 className="text-base font-semibold text-slate-900 dark:text-gray-100">{group.name}</h2>
              <p className="text-xs text-slate-500 dark:text-gray-400">{group.description}</p>
              <p className="mt-1 break-all font-mono text-[11px] text-slate-400 dark:text-gray-500">{group.dn}</p>
            </header>
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-gray-500">Membros ({members.length})</h3>
            <ul className="space-y-0.5">
              {members.map((u) => (
                <li key={u.id}>
                  <button type="button" onClick={() => onOpenUser(u.id)} className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-white/5">
                    <Avatar user={u} size={28} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-slate-800 dark:text-gray-100">{u.name}</span>
                      <span className="block truncate text-[11px] text-slate-500 dark:text-gray-400">{u.department ?? u.description}</span>
                    </span>
                    {!u.enabled && <span className="text-[10.5px] text-slate-400">desabilitada</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-slate-500 dark:text-gray-400">
            <UsersRound size={24} className="text-slate-300 dark:text-gray-600" />
            Escolha um grupo para ver os membros.
          </div>
        )}
      </aside>
    </div>
  );
}

function AdConsole({ session, cfg, dir, setDir, hubById, onOpenHubUser, live }) {
  const addToast = useToast();
  const [tab, setTab] = useState("users");
  const [userId, setUserId] = useState(null);
  const [groupId, setGroupId] = useState(null);
  const readOnly = !!live;

  const act = async (id, action, payload) => {
    const user = dir.users.find((u) => u.id === id);
    if (readOnly) {
      const calls = {
        reset: () => adPost("/ad/users/reset-password", { dn: id, password: payload.password, mustChange: !!payload.mustChange, unlock: !!payload.unlock }),
        disable: () => adPost("/ad/users/account-state", { dn: id, enabled: false, reason: payload.reason, confirm: payload.confirm }),
        enable: () => adPost("/ad/users/account-state", { dn: id, enabled: true }),
      };
      if (!calls[action]) return;
      try {
        await calls[action]();
      } catch (ex) {
        throw new Error(ex.response?.data?.error || "O AD não aceitou a alteração");
      }
      const name = user?.name ?? "conta";
      const msg = {
        reset: `Senha de ${name} redefinida no AD${payload?.mustChange ? " · troca exigida no próximo logon" : ""}`,
        disable: `Conta de ${name} desativada no AD`,
        enable: `Conta de ${name} reativada no AD`,
      }[action];
      addToast?.({ message: msg, type: "success" });
      live.refresh();
      return;
    }
    const next = applyAdAction(dir, id, action, payload, Date.now(), cfg);
    memoryDir = next;
    setDir(next);
    touchAd();
    addToast?.({ message: `${ACTION_MSG[action]?.(user, payload) ?? "Feito"} (demonstração: o AD não foi alterado)`, type: "success" });
  };

  return (
    <div className="space-y-4" onPointerDown={touchAd} onKeyDown={touchAd}>
      <SessionBar session={session} cfg={cfg} onRefresh={live?.refresh} refreshing={live?.loading} />
      {live?.error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{live.error}</p>}
      {live?.ouMissing && <OuMissingNotice missing={live.ouMissing} searchedIn={live.searchedIn} ous={live.ous} />}
      {live?.truncated && (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:ring-amber-800">
          <AlertTriangle size={14} /> A OU de usuários tem mais contas do que o HUB mostra: a lista foi cortada em {dir.users.length}.
        </p>
      )}
      {!readOnly && (
        <Tabs
          value={tab}
          onChange={setTab}
          items={[{ key: "users", label: "Usuários", icon: Users }, { key: "groups", label: "Grupos", icon: UsersRound }]}
        />
      )}
      {tab === "users" || readOnly
        ? <UsersTab dir={dir} cfg={cfg} selectedId={userId} onSelect={setUserId} me={session.account.sam} hubById={hubById} onAct={act}
            onOpenGroup={(id) => { setGroupId(id); setTab("groups"); }} onOpenHubUser={onOpenHubUser} readOnly={readOnly} />
        : <GroupsTab dir={dir} selectedId={groupId} onSelect={setGroupId} onOpenUser={(id) => { setUserId(id); setTab("users"); }} />}
    </div>
  );
}

// Modo "ldaps": a lista vem do AD (GET /ad/users) depois do login e fica só na memória desta tela
function OuMissingNotice({ missing, searchedIn, ous }) {
  const [copied, setCopied] = useState(null);
  const copy = (dn) => navigator.clipboard?.writeText(dn).then(() => setCopied(dn), () => {});
  return (
    <div role="status" className="space-y-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:ring-amber-800">
      <p className="flex items-start gap-2">
        <AlertTriangle size={14} className="mt-0.5 shrink-0" />
        <span>
          A OU de usuários configurada não existe no AD (<code className="font-mono">{missing}</code>): a lista mostra as contas de todo o domínio (<code className="font-mono">{searchedIn}</code>).
          {" "}Corrija em <Link to="/painel/sistema?tab=zabbix" className="font-medium underline">Sistema › Zabbix / AD</Link>.
        </span>
      </p>
      {ous?.length > 0 && (
        <div>
          <p className="mb-1 font-medium">Onde estão as contas de pessoas:</p>
          <ul className="space-y-0.5">
            {ous.map((o) => (
              <li key={o.dn} className="flex items-center gap-2">
                <code className="min-w-0 truncate font-mono text-[11px]" title={o.dn}>{o.dn}</code>
                <span className="shrink-0 tabular-nums opacity-80">{o.count}</span>
                <button type="button" onClick={() => copy(o.dn)} className="shrink-0 underline">{copied === o.dn ? "Copiado" : "Copiar"}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function useLiveDirectory(active, hubUsers) {
  const [state, setState] = useState({ loading: false, error: null, users: null, truncated: false });
  const load = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    return adGet("/ad/users")
      .then((data) => setState({ loading: false, error: null, users: data.users, truncated: !!data.truncated, ouMissing: data.ouMissing ?? null, searchedIn: data.searchedIn ?? null, ous: data.ous ?? [] }))
      .catch((ex) => setState((s) => ({ ...s, loading: false, error: ex.response?.data?.error || "Não foi possível listar os usuários do AD" })));
  }, []);

  useEffect(() => {
    if (active) load();
    else setState({ loading: false, error: null, users: null, truncated: false });
  }, [active, load]);

  const dir = useMemo(() => (state.users ? fromAdUsers(state.users, hubUsers) : null), [state.users, hubUsers]);
  return { ...state, dir, refresh: () => { touchAd(); load(); } };
}

export default function AdManagement({ onOpenHubUser }) {
  const auth = useAuth();
  const session = useAdSession();
  const { loaded, config: cfg } = useAdConfig();
  const [hub, setHub] = useState({ status: "loading", users: [] });
  const [dir, setDir] = useState(memoryDir);
  const myCpf = auth?.user?.cpf;
  const isLive = cfg.mode === "ldaps";
  const key = `${cfg.baseDn}|${cfg.usersOu}|${cfg.groupsOu}|${cfg.upnSuffix}|${myCpf ?? ""}`;
  const live = useLiveDirectory(isLive && session.status === "in" && session.mode === "ldaps", hub.users);

  useEffect(() => {
    let alive = true;
    api.get("/users", { params: { active: true } })
      .then((r) => { if (alive) setHub({ status: "ok", users: r.data }); })
      .catch(() => { if (alive) setHub({ status: "error", users: [] }); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (isLive || !loaded || hub.status === "loading" || (dir && memoryKey === key)) return;
    memoryDir = buildDirectory(hub.users, Date.now(), myCpf, cfg);
    memoryKey = key;
    setDir(memoryDir);
  }, [isLive, loaded, dir, hub, key, myCpf, cfg]);

  // Trocou o modo em Sistema com a sessão aberta: a sessão era do outro modo
  useEffect(() => {
    if (loaded && session.status === "in" && session.mode !== cfg.mode) adLogout("O modo do Gerenciamento AD mudou: entre de novo");
  }, [loaded, session.status, session.mode, cfg.mode]);

  const hubById = useMemo(() => new Map(hub.users.map((u) => [u.id, u])), [hub.users]);
  const spinner = <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>;

  if (!loaded || (!isLive && !dir)) return spinner;
  if (session.status !== "in" || session.mode !== cfg.mode) {
    return <AdLogin cfg={cfg} myCpf={myCpf} findAccount={isLive ? null : (sam) => dir.users.find((u) => u.sam.toLowerCase() === String(sam).toLowerCase())} />;
  }
  if (!isLive) return <AdConsole session={session} cfg={cfg} dir={dir} setDir={setDir} hubById={hubById} onOpenHubUser={onOpenHubUser} />;

  if (!live.dir) {
    if (!live.error) return spinner;
    return (
      <div className="space-y-4">
        <SessionBar session={session} cfg={cfg} onRefresh={live.refresh} refreshing={live.loading} />
        <div className="card flex flex-col items-center gap-3 p-8 text-center">
          <AlertTriangle size={24} className="text-amber-500" />
          <p className="text-sm text-slate-700 dark:text-gray-200">{live.error}</p>
          <button type="button" onClick={live.refresh} disabled={live.loading} className="btn-secondary px-3 py-1.5 text-xs"><RefreshCw size={13} /> Tentar de novo</button>
        </div>
      </div>
    );
  }
  return <AdConsole session={session} cfg={cfg} dir={live.dir} hubById={hubById} onOpenHubUser={onOpenHubUser} live={live} />;
}
