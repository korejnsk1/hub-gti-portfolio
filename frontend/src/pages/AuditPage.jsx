import { Fragment, useEffect, useState, useCallback } from "react";
import { api } from "../lib/api";
import { Spinner } from "../components/ui";
import UserInfoModal from "../components/UserInfoModal";
import {
  Shield, ChevronDown, ChevronsUpDown, RefreshCw, Search, X, KeyRound, ShieldCheck, Lock, LockOpen, Users,
} from "lucide-react";

const ACTION_LABELS = {
  // Segurança
  PASSWORD_RESET_REQUEST: "Redefinição solicitada",
  PASSWORD_RESET:         "Senha redefinida",
  WHATSAPP_RESET_NOTIFY:  "Acesso enviado por WhatsApp",
  LOGIN_BLOCKED:          "Bloqueio por excesso de tentativas",
  LOGIN_UNBLOCKED:        "Desbloqueio manual",
  // Usuários
  UPDATE_USER:            "Usuário atualizado",
  DELETE_USER:            "Usuário excluído",
  // Perfil (alterações feitas pelo próprio usuário)
  PROFILE_UPDATE:               "Perfil: dados alterados",
  PROFILE_PHOTO_UPDATE:         "Perfil: foto definida",
  PROFILE_PHOTO_REMOVE:         "Perfil: foto removida",
  PROFILE_PASSWORD_CHANGE:      "Perfil: senha alterada",
  PROFILE_NOTIFICATIONS_UPDATE: "Perfil: avisos alterados",
  PROFILE_SOUND_UPDATE:         "Perfil: áudio enviado",
  PROFILE_SOUND_REMOVE:         "Perfil: áudio removido",
  // Chamados
  CREATE_TICKET:          "Chamado criado",
  DELETE_TICKET:          "Chamado excluído",
  TRANSITION:             "Transição de status",
  ASSIGN:                 "Atribuição de técnico",
  REOPEN:                 "Chamado reaberto",
  WHATSAPP_POKE:          "Solicitante cutucado (WhatsApp)",
  // Inventário
  INVENTORY_CREATE:       "Item criado",
  INVENTORY_UPDATE:       "Item atualizado",
  INVENTORY_DELETE:       "Item excluído",
  INVENTORY_UNIT_CREATE:  "Unidade criada",
  INVENTORY_UNIT_DELETE:  "Unidade excluída",
  // Checklist
  CHECKLIST_CREATE:       "Checklist criado",
  CHECKLIST_APPROVE:      "Checklist aprovado",
  CHECKLIST_RETURN:       "Checklist devolvido",
  // Webhooks de OS
  OS_WEBHOOK_CREATE:      "Webhook criado",
  OS_WEBHOOK_UPDATE:      "Webhook atualizado",
  OS_WEBHOOK_DELETE:      "Webhook excluído",
  OS_WEBHOOK_TRIGGER:     "Webhook disparado",
};

const BLOCK_ORIGIN = { login: "Login", cadastro: "Cadastro de conta", "esqueci-senha": "Esqueci minha senha" };
const FAIL_REASON  = { senha_incorreta: "senha incorreta", cpf_sem_conta: "CPF sem conta", conta_inativa: "conta inativa" };

function label(action) {
  return ACTION_LABELS[action] || action;
}

function actionColor(action) {
  if (action === "LOGIN_BLOCKED") return "bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 ring-red-200 dark:ring-red-700";
  if (action === "LOGIN_UNBLOCKED") return "bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 ring-emerald-200 dark:ring-emerald-700";
  if (action === "PASSWORD_RESET") return "bg-orange-50 dark:bg-orange-900/20 text-orange-700 dark:text-orange-400 ring-orange-200 dark:ring-orange-700";
  if (action === "PASSWORD_RESET_REQUEST") return "bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 ring-amber-200 dark:ring-amber-700";
  if (action.includes("DELETE")) return "bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 ring-red-200 dark:ring-red-700";
  if (action.includes("CREATE") || action === "CHECKLIST_APPROVE") return "bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 ring-green-200 dark:ring-green-700";
  if (action.includes("UPDATE") || action === "ASSIGN" || action === "TRANSITION") return "bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 ring-blue-200 dark:ring-blue-700";
  if (action === "CHECKLIST_RETURN") return "bg-yellow-50 dark:bg-yellow-900/20 text-yellow-700 dark:text-yellow-400 ring-yellow-200 dark:ring-yellow-700";
  return "bg-slate-50 dark:bg-gray-800 text-slate-600 dark:text-gray-300 ring-slate-200 dark:ring-gray-600";
}

// details pode ser texto livre (usuários) ou JSON (inventário)
function parseDetails(raw) {
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw);
    return obj && typeof obj === "object" ? obj : raw;
  } catch {
    return raw;
  }
}

function fmtDetails(raw) {
  const parsed = parseDetails(raw);
  if (!parsed) return "—";
  if (typeof parsed === "string") return parsed;
  return Object.entries(parsed)
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([k, v]) => `${k}: ${v}`)
    .join(" · ");
}

function fmt(dt, withSeconds = false) {
  if (!dt) return "—";
  return new Date(dt).toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", ...(withSeconds ? { second: "2-digit" } : {}),
  });
}

// Resumo de uma linha para a tabela; o detalhe completo fica no painel expandido
function summary(log) {
  const m = log.metadata ?? {};
  if (log.action === "PASSWORD_RESET") {
    return m.origem === "solicitacao"
      ? `Pedido do IP ${m.solicitacao?.ip || "não registrado"} · executado do IP ${m.executor?.ip || log.ip || "—"}`
      : `Direto pela tela de Usuários · IP ${m.executor?.ip || log.ip || "—"}`;
  }
  if (log.action === "PASSWORD_RESET_REQUEST") return `Formulário "Esqueci minha senha" · IP ${log.ip || "—"}`;
  if (log.action === "LOGIN_UNBLOCKED") {
    return `IP ${m.ipLiberado} liberado · ${BLOCK_ORIGIN[m.origem] ?? m.origem} · iria até ${fmt(m.bloqueadoAte).slice(-5)}`;
  }
  if (log.action === "LOGIN_BLOCKED") {
    // No "Esqueci minha senha" o limite conta pedidos, não senhas erradas: o alvo é a conta do pedido
    if (m.origem === "esqueci-senha") {
      const alvo = m.tentativaBloqueada;
      return `${BLOCK_ORIGIN[m.origem]} · ${alvo ? (alvo.nome ?? `CPF ${alvo.cpf}`) : "—"}`;
    }
    const n = m.contas?.length ?? 0;
    return `${BLOCK_ORIGIN[m.origem] ?? m.origem} · ${n} conta${n === 1 ? "" : "s"} tentada${n === 1 ? "" : "s"}`;
  }
  return fmtDetails(log.details);
}

function PersonLink({ id, name, onOpen }) {
  if (!id) return <span>{name || "—"}</span>;
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onOpen(id); }}
      className="font-medium text-brand-600 dark:text-brand-400 hover:underline underline-offset-2 text-left"
    >
      {name || `Usuário #${id}`}
    </button>
  );
}

function Field({ label: fieldLabel, children, mono = false }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-gray-500">{fieldLabel}</dt>
      <dd className={`mt-0.5 text-sm text-slate-700 dark:text-gray-200 break-words ${mono ? "font-mono" : ""}`}>{children}</dd>
    </div>
  );
}

function Box({ title, icon: Icon, children }) {
  return (
    <section className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-3 space-y-3">
      <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-gray-300">
        <Icon size={13} /> {title}
      </h4>
      {children}
    </section>
  );
}

// O formulário "Esqueci minha senha" é público: o nome e o CPF informados não provam quem fez o
// pedido, então a tela nunca mostra um "solicitante" — só para qual conta ele foi feito.
const PUBLIC_FORM_NOTE =
  "Pelo formulário \"Esqueci minha senha\", sem login. Qualquer pessoa que saiba o nome e o CPF pode fazer o pedido, então não dá para saber quem o fez.";

function PasswordResetDetails({ log, onOpenUser }) {
  const m = log.metadata ?? {};
  const request  = m.solicitacao;
  const executor = m.executor ?? { id: log.actorId, nome: log.actorName, ip: log.ip };
  return (
    <div className="space-y-3">
      <dl>
        <Field label="Conta redefinida">
          <PersonLink id={m.conta?.id ?? Number(log.targetId)} name={m.conta?.nome} onOpen={onOpenUser} />
        </Field>
      </dl>
      <div className="grid gap-3 md:grid-cols-2">
        <Box title="Solicitação" icon={KeyRound}>
          {request ? (
            <>
              <dl className="grid gap-3 sm:grid-cols-2">
                <Field label="Solicitada para">
                  <PersonLink id={m.conta?.id ?? Number(log.targetId)} name={m.conta?.nome} onOpen={onOpenUser} />
                </Field>
                <Field label="Em">{fmt(request.em, true)}</Field>
                <Field label="IP de origem do pedido" mono>{request.ip || "não registrado"}</Field>
                <Field label="Telefone informado" mono>{request.telefoneInformado || "—"}</Field>
              </dl>
              <p className="text-xs text-slate-400 dark:text-gray-500">
                {PUBLIC_FORM_NOTE}{m.solicitacaoId ? ` Solicitação #${m.solicitacaoId}.` : ""}
              </p>
            </>
          ) : (
            <p className="text-sm text-slate-500 dark:text-gray-400">
              Sem solicitação: a senha foi redefinida diretamente pela tela de Usuários.
            </p>
          )}
        </Box>
        <Box title="Execução" icon={ShieldCheck}>
          <dl className="grid gap-3 sm:grid-cols-2">
            <Field label="Executado por"><PersonLink id={executor.id} name={executor.nome} onOpen={onOpenUser} /></Field>
            <Field label="Em">{fmt(log.createdAt, true)}</Field>
            <Field label="IP de quem executou" mono>{executor.ip || log.ip || "—"}</Field>
          </dl>
        </Box>
      </div>
    </div>
  );
}

function ResetRequestDetails({ log, onOpenUser }) {
  const m = log.metadata ?? {};
  return (
    <div className="space-y-2">
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Solicitada para">
          <PersonLink id={m.conta?.id ?? Number(log.targetId)} name={m.conta?.nome} onOpen={onOpenUser} />
        </Field>
        <Field label="Em">{fmt(log.createdAt, true)}</Field>
        <Field label="IP de origem do pedido" mono>{log.ip || "não registrado"}</Field>
        <Field label="Telefone informado" mono>{m.telefoneInformado || "—"}</Field>
      </dl>
      <p className="text-xs text-slate-400 dark:text-gray-500">{PUBLIC_FORM_NOTE}</p>
    </div>
  );
}

function LoginBlockedDetails({ log, onOpenUser, allLogs = [] }) {
  const m = log.metadata ?? {};
  const contas = m.contas ?? [];
  const blocked = m.tentativaBloqueada;
  // Só aparece se o desbloqueio estiver entre os registros carregados na tela
  const unblock = allLogs.find((l) => l.action === "LOGIN_UNBLOCKED" && l.metadata?.bloqueioAuditId === log.id);
  return (
    <div className="space-y-3">
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="IP bloqueado" mono>{log.ip || "—"}</Field>
        <Field label="Onde">{BLOCK_ORIGIN[m.origem] ?? m.origem ?? "—"}</Field>
        <Field label="Limite">{m.limite} tentativas em {m.janelaMinutos} min</Field>
        <Field label="Bloqueado até">{fmt(m.bloqueadoAte, true)}</Field>
      </dl>
      {unblock && (
        <p className="flex flex-wrap items-center gap-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300">
          <LockOpen size={13} />
          Desbloqueado manualmente por{" "}
          <PersonLink id={unblock.actorId} name={unblock.actorName} onOpen={onOpenUser} />
          em {fmt(unblock.createdAt, true)}{unblock.ip ? <span className="font-mono">(IP {unblock.ip})</span> : null}.
        </p>
      )}
      {blocked && (
        <dl>
          <Field label="Tentativa que disparou o bloqueio">
            <span className="font-mono">CPF {blocked.cpf}</span>
            {blocked.id ? <> · <PersonLink id={blocked.id} name={blocked.nome} onOpen={onOpenUser} /></> : " · sem conta"}
          </Field>
        </dl>
      )}
      <Box title={`Contas com falha de login a partir deste IP (últimos ${m.janelaFalhasMinutos ?? 15} min)`} icon={Users}>
        {contas.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-gray-400">
            {m.origem === "esqueci-senha"
              ? `Nenhuma senha errada deste IP no período. Este limite conta pedidos de redefinição (${m.limite} a cada ${m.janelaMinutos} min), não tentativas de login.`
              : "Nenhuma senha errada registrada neste período — o limite conta todas as requisições, inclusive as bem-sucedidas."}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-gray-800">
            {contas.map((c) => (
              <li key={c.cpf} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5 text-sm first:pt-0 last:pb-0">
                {c.id ? <PersonLink id={c.id} name={c.nome} onOpen={onOpenUser} /> : <span className="text-slate-500 dark:text-gray-400">Sem conta</span>}
                <span className="font-mono text-xs text-slate-500 dark:text-gray-400">CPF {c.cpf}</span>
                <span className="text-xs text-slate-400 dark:text-gray-500">
                  · {c.tentativas} falha{c.tentativas === 1 ? "" : "s"} · {FAIL_REASON[c.motivo] ?? c.motivo}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Box>
      {m.userAgent && (
        <dl><Field label="Navegador (user agent)" mono><span className="text-xs">{m.userAgent}</span></Field></dl>
      )}
    </div>
  );
}

function GenericDetails({ log, onOpenUser }) {
  const parsed = parseDetails(log.details);
  return (
    <div className="space-y-3">
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Autor"><PersonLink id={log.actorId} name={log.actorName} onOpen={onOpenUser} /></Field>
        <Field label="Em">{fmt(log.createdAt, true)}</Field>
        <Field label="Alvo">
          {log.targetType === "User" && log.targetId
            ? <PersonLink id={Number(log.targetId)} name={`Usuário #${log.targetId}`} onOpen={onOpenUser} />
            : `${log.targetType}${log.targetId ? ` #${log.targetId}` : ""}`}
        </Field>
        {log.ip && <Field label="IP" mono>{log.ip}</Field>}
      </dl>
      {parsed && (typeof parsed === "string" ? (
        <dl><Field label="Detalhes">{parsed}</Field></dl>
      ) : (
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Object.entries(parsed).filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => (
            <Field key={k} label={k}>{typeof v === "object" ? JSON.stringify(v) : String(v)}</Field>
          ))}
        </dl>
      ))}
    </div>
  );
}

function UnblockDetails({ log, onOpenUser }) {
  const m = log.metadata ?? {};
  const contas = m.contas ?? [];
  return (
    <div className="space-y-3">
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="IP liberado" mono>{m.ipLiberado || "—"}</Field>
        <Field label="Onde">{BLOCK_ORIGIN[m.origem] ?? m.origem ?? "—"}</Field>
        <Field label="Bloqueado em">{fmt(m.bloqueadoEm, true)}</Field>
        <Field label="Liberaria sozinho em">{fmt(m.bloqueadoAte, true)}</Field>
        <Field label="Desbloqueado por"><PersonLink id={log.actorId} name={log.actorName} onOpen={onOpenUser} /></Field>
        <Field label="Em">{fmt(log.createdAt, true)}</Field>
        <Field label="IP de quem desbloqueou" mono>{log.ip || "—"}</Field>
      </dl>
      {contas.length > 0 && (
        <Box title="Contas que este IP tinha tentado" icon={Users}>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {contas.map((c) => (
              <li key={c.cpf} className="flex items-center gap-1.5">
                {c.id ? <PersonLink id={c.id} name={c.nome} onOpen={onOpenUser} /> : <span className="text-slate-500 dark:text-gray-400">Sem conta</span>}
                <span className="font-mono text-xs text-slate-500 dark:text-gray-400">CPF {c.cpf}</span>
              </li>
            ))}
          </ul>
        </Box>
      )}
    </div>
  );
}

function LogDetails(props) {
  switch (props.log.action) {
    case "PASSWORD_RESET":         return <PasswordResetDetails {...props} />;
    case "PASSWORD_RESET_REQUEST": return <ResetRequestDetails {...props} />;
    case "LOGIN_BLOCKED":          return <LoginBlockedDetails {...props} />;
    case "LOGIN_UNBLOCKED":        return <UnblockDetails {...props} />;
    default:                       return <GenericDetails {...props} />;
  }
}

function TargetCell({ log, onOpenUser }) {
  const m = log.metadata ?? {};
  if (log.targetType === "User" && log.targetId) {
    const name = m.conta?.nome ?? (m.contas?.length === 1 ? m.contas[0].nome : null);
    return <PersonLink id={Number(log.targetId)} name={name ?? `Usuário #${log.targetId}`} onOpen={onOpenUser} />;
  }
  if (log.targetType === "IP") return <span className="font-mono">{log.targetId}</span>;
  return <span>{log.targetType}{log.targetId ? ` #${log.targetId}` : ""}</span>;
}

export default function AuditPage() {
  const [logs,       setLogs]       = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [search,     setSearch]     = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [expanded,   setExpanded]   = useState(() => new Set());
  const [userModalId, setUserModalId] = useState(null);

  const load = useCallback(async (cursor = null, replace = true) => {
    if (replace) setLoading(true); else setLoadingMore(true);
    try {
      const params = { limit: 50 };
      if (cursor)       params.cursor = cursor;
      if (actionFilter) params.action = actionFilter;
      const res = await api.get("/audit-logs", { params });
      setLogs((prev) => replace ? res.data.logs : [...prev, ...res.data.logs]);
      setNextCursor(res.data.nextCursor);
    } finally {
      if (replace) setLoading(false); else setLoadingMore(false);
    }
  }, [actionFilter]);

  useEffect(() => { load(); }, [load]);

  const q = search.toLowerCase();
  const filtered = search
    ? logs.filter((l) =>
        l.actorName?.toLowerCase().includes(q) ||
        l.details?.toLowerCase().includes(q) ||
        l.targetType?.toLowerCase().includes(q) ||
        l.ip?.includes(q) ||
        (l.metadata && JSON.stringify(l.metadata).toLowerCase().includes(q))
      )
    : logs;

  function toggle(id) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  const allExpanded = filtered.length > 0 && filtered.every((l) => expanded.has(l.id));
  function toggleAll() {
    setExpanded(allExpanded ? new Set() : new Set(filtered.map((l) => l.id)));
  }

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="p-4 md:p-6 space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100 flex items-center gap-2">
              <Shield size={18} className="text-brand-600 dark:text-brand-400" />
              Auditoria
            </h1>
            <p className="text-sm text-slate-500 dark:text-gray-400 mt-0.5">Registro de ações administrativas e eventos de segurança</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={toggleAll}
              disabled={loading || filtered.length === 0}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-gray-700 px-3 py-1.5 text-sm text-slate-600 dark:text-gray-300 hover:bg-slate-100 dark:hover:bg-gray-800 transition disabled:opacity-50"
            >
              <ChevronsUpDown size={13} />
              {allExpanded ? "Recolher todos" : "Expandir todos"}
            </button>
            <button
              onClick={() => load()}
              disabled={loading}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-gray-700 px-3 py-1.5 text-sm text-slate-600 dark:text-gray-300 hover:bg-slate-100 dark:hover:bg-gray-800 transition disabled:opacity-50"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              Atualizar
            </button>
          </div>
        </div>

        {/* Filtros */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por pessoa, IP, CPF, detalhe..."
              className="field-input pl-8 py-2 text-sm w-full"
            />
            {search && (
              <button onClick={() => setSearch("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 transition">
                <X size={13} />
              </button>
            )}
          </div>

          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="field-input py-2 text-sm w-auto"
          >
            <option value="">Todas as ações</option>
            {Object.entries(ACTION_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Spinner className="h-7 w-7" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="card p-12 text-center">
            <Shield size={32} className="mx-auto text-slate-300 dark:text-gray-600 mb-3" />
            <div className="font-medium text-slate-600 dark:text-gray-400">Nenhum registro encontrado</div>
          </div>
        ) : (
          <>
            <div className="card overflow-hidden">
              {/* relative: sem ancestral posicionado, o sr-only do cabeçalho escapava da rolagem e alargava a página */}
              <div className="relative overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-gray-700/60 text-left">
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 dark:text-gray-400 uppercase tracking-wide hidden sm:table-cell">Data</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 dark:text-gray-400 uppercase tracking-wide">Autor</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 dark:text-gray-400 uppercase tracking-wide">Ação</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 dark:text-gray-400 uppercase tracking-wide hidden md:table-cell">Alvo</th>
                    <th className="w-full px-4 py-3 text-xs font-semibold text-slate-500 dark:text-gray-400 uppercase tracking-wide hidden lg:table-cell">Resumo</th>
                    <th className="w-10 px-2 py-3"><span className="sr-only">Detalhes</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-gray-800/60">
                  {filtered.map((log) => {
                    const open = expanded.has(log.id);
                    return (
                      <Fragment key={log.id}>
                        <tr
                          onClick={() => toggle(log.id)}
                          className={`cursor-pointer transition ${open ? "bg-slate-50/80 dark:bg-gray-800/40" : "hover:bg-slate-50/60 dark:hover:bg-gray-800/30"}`}
                        >
                          <td className="px-4 py-3 text-xs text-slate-500 dark:text-gray-400 whitespace-nowrap hidden sm:table-cell">
                            {fmt(log.createdAt)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="sm:hidden text-[11px] text-slate-400 dark:text-gray-500">{fmt(log.createdAt)}</div>
                            {log.actorId
                              ? <PersonLink id={log.actorId} name={log.actorName} onOpen={setUserModalId} />
                              : <span className="text-slate-500 dark:text-gray-400">{log.actorName || "—"}</span>}
                            {log.ip && <div className="font-mono text-[11px] text-slate-400 dark:text-gray-500">{log.ip}</div>}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 lg:whitespace-nowrap ${actionColor(log.action)}`}>
                              {log.action === "LOGIN_BLOCKED" && <Lock size={11} />}
                              {log.action === "LOGIN_UNBLOCKED" && <LockOpen size={11} />}
                              {label(log.action)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500 dark:text-gray-400 hidden md:table-cell lg:whitespace-nowrap">
                            <TargetCell log={log} onOpenUser={setUserModalId} />
                          </td>
                          {/* w-full + max-w-0: o resumo ocupa a largura que sobra e corta com reticências no limite */}
                          <td className="w-full max-w-0 px-4 py-3 text-xs text-slate-500 dark:text-gray-400 truncate hidden lg:table-cell" title={summary(log)}>
                            {summary(log)}
                          </td>
                          <td className="px-2 py-3 text-right">
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); toggle(log.id); }}
                              aria-expanded={open}
                              aria-label={open ? "Recolher detalhes" : "Expandir detalhes"}
                              title={open ? "Recolher detalhes" : "Expandir detalhes"}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 dark:text-gray-500 hover:bg-slate-100 dark:hover:bg-gray-800 hover:text-slate-700 dark:hover:text-gray-200 transition"
                            >
                              <ChevronDown size={16} className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
                            </button>
                          </td>
                        </tr>
                        {open && (
                          <tr className="bg-slate-50/80 dark:bg-gray-800/40">
                            <td colSpan={6} className="px-4 pb-4 pt-1">
                              <LogDetails log={log} onOpenUser={setUserModalId} allLogs={logs} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </div>

            {nextCursor && (
              <div className="flex justify-center">
                <button
                  onClick={() => load(nextCursor, false)}
                  disabled={loadingMore}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-gray-700 px-4 py-2 text-sm text-slate-600 dark:text-gray-300 hover:bg-slate-100 dark:hover:bg-gray-800 transition disabled:opacity-50"
                >
                  {loadingMore ? <Spinner className="h-4 w-4" /> : <ChevronDown size={14} />}
                  Carregar mais
                </button>
              </div>
            )}
          </>
        )}
      </main>

      {userModalId && <UserInfoModal userId={userModalId} onClose={() => setUserModalId(null)} />}
    </div>
  );
}
