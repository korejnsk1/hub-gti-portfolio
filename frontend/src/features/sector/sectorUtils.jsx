import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useSocket, useOnReconnect } from "../../context/SocketContext";
import { Spinner } from "../../components/ui";

// Utilitários dos módulos de setor (ASCOM e os próximos). Nada aqui conhece um setor específico:
// fluxo, formulário e catálogo vêm de GET /sectors/:code/config.

export const SECTOR_STAFF_ROLE = "SECTOR_STAFF";

// Equipe do módulo (age), gestor (configura: ADMIN da GTI ou chefe do departamento do módulo) e
// ADMIN da GTI (supervisiona). As listas vêm de /auth/me.
const upper = (code) => String(code).toUpperCase();
export const isSectorStaff = (user, code) =>
  !!user?.sectorMemberships?.some((s) => s.code === upper(code))
  || (user?.role === SECTOR_STAFF_ROLE && user.sector === upper(code));
export const canManageSector = (user, code) => user?.role === "ADMIN" || !!user?.sectorManaged?.includes(upper(code));
export const canViewSector = (user, code) => isSectorStaff(user, code) || canManageSector(user, code);

export const sectorPath = (code, sub = "") => `/setor/${String(code).toLowerCase()}${sub}`;

// Página principal de cada pessoa (depois de entrar, no logo e em "/"): quem é de um módulo — lotado
// nele ou da equipe — cai sempre no painel do módulo; a equipe da GTI (ADMIN e técnico) e o chefe de
// setor no painel da GTI; os demais, nos próprios chamados. O ADMIN e o técnico da GTI que também
// atendem um módulo continuam no painel da GTI (o módulo fica no menu).
const GTI_PANEL_ROLES = ["TECHNICIAN", "ADMIN", "CHEFE_SETOR"];
export function moduleHome(user) {
  if (!user) return null;
  if (user.role === SECTOR_STAFF_ROLE && user.sector) return user.sector;
  if (["ADMIN", "TECHNICIAN"].includes(user.role)) return null;
  return user.sectorMemberships?.[0]?.code ?? null;
}
export function homePath(user) {
  const mod = moduleHome(user);
  if (mod) return sectorPath(mod);
  return GTI_PANEL_ROLES.includes(user?.role) ? "/painel" : "/meus-chamados";
}
// Destino depois de entrar: o endereço pedido em ?next= quando a pessoa pode abri-lo, senão a página principal
export function landingPath(user, next) {
  if (next?.startsWith("/setor/")) return next;
  // Link de vínculo do Discord (Meu perfil) vale para qualquer papel
  if (next?.startsWith("/perfil?")) return next;
  if (next?.startsWith("/painel") && GTI_PANEL_ROLES.includes(user?.role)) return next;
  return homePath(user);
}

// Evento de janela: a configuração de algum módulo mudou (menu e telas recarregam a lista)
export const SECTORS_CHANGED = "hd:sectors-changed";
export const notifySectorsChanged = () => window.dispatchEvent(new Event(SECTORS_CHANGED));
// Pedidos aos setores nascem na tela "Abrir chamado", na aba do setor
export const newRequestPath = (code) => `/novo-chamado?setor=${String(code).toLowerCase()}`;

// "2026-10-19" → "19/10/2026" (sem passar por Date: new Date("YYYY-MM-DD") é UTC e recuaria um dia)
export function fmtDate(raw) {
  if (!raw) return "—";
  const [y, m, d] = String(raw).slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

// Data de um timestamp (criado/concluído em), no fuso do navegador
export const fmtDay = (iso) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "—");

export function fmtDateTime(raw) {
  if (!raw) return "—";
  return new Date(raw).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

// "27/10 14:32" — data e hora curtas, para cartões e linhas
export function fmtMoment(raw) {
  if (!raw) return "—";
  return new Date(raw).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", "");
}

// Ordem de chegada: a mais antiga primeiro (mudar de coluna não muda o lugar na fila)
export const byArrival = (a, b) => new Date(a.createdAt) - new Date(b.createdAt) || a.id - b.id;

export const todayStr = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Manaus" });

export function daysUntil(raw) {
  if (!raw) return null;
  const a = new Date(`${todayStr()}T00:00:00`);
  const b = new Date(`${String(raw).slice(0, 10)}T00:00:00`);
  return Math.round((b - a) / 86400000);
}

export function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

// ── Configuração do módulo (fluxo, formulário, catálogo) ─────────────────────────
export function useSectorConfig(code, { all = false, enabled = true } = {}) {
  const [config, setConfig] = useState(null);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      const { data } = await api.get(`/sectors/${code}/config`, { params: all ? { all: 1 } : {} });
      setConfig(data);
      setError("");
    } catch (err) {
      setError(err.response?.status === 404 ? "Módulo não encontrado." : "Não foi possível carregar o módulo.");
    }
  }, [code, all]);

  useEffect(() => { setConfig(null); if (enabled) reload(); }, [reload, enabled]);

  const statusOf = useCallback(
    (key) => config?.statuses.find((s) => s.key === key)
      ?? { key, label: String(key).toLowerCase().replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase()), color: "#94a3b8" },
    [config],
  );
  return { config, error, reload, statusOf };
}

// Refaz a consulta quando o servidor avisa que uma solicitação do módulo mudou (sinal sem conteúdo)
export function useSectorLive(code, onChange) {
  const socket = useSocket();
  const cb = useRef(onChange);
  cb.current = onChange;
  useOnReconnect(() => cb.current?.());
  useEffect(() => {
    const s = socket?.current;
    if (!s) return undefined;
    let timer;
    const handler = (ev) => {
      if (ev?.sectorCode && ev.sectorCode !== String(code).toUpperCase()) return;
      clearTimeout(timer);
      timer = setTimeout(() => cb.current?.(), 300);
    };
    s.on("sector:request-updated", handler);
    return () => { clearTimeout(timer); s.off("sector:request-updated", handler); };
  }, [socket, code]);
}

// ── Guarda de rota: página interna do setor ──────────────────────────────────────
// Só equipe, gestor e ADMIN (supervisão) entram; os demais voltam para as próprias solicitações.
export function SectorStaffRoute({ children }) {
  const { code } = useParams();
  const { user } = useAuth();
  if (!canViewSector(user, code)) return <Navigate to={sectorPath(code, "/minhas")} replace />;
  return children;
}

// Configuração do módulo: só o gestor (chefe do departamento dono) e o ADMIN
export function SectorManagerRoute({ children }) {
  const { code } = useParams();
  const { user } = useAuth();
  if (!canManageSector(user, code)) return <Navigate to={sectorPath(code)} replace />;
  return children;
}

// Tela desligada na configuração do módulo (ver Configurações > Telas e painel)
export function FeatureOff({ config, feature, children }) {
  if (config?.settings?.features?.[feature] !== false) return children;
  return (
    <div className="p-4 md:p-6">
      <div className="card px-6 py-12 text-center text-sm text-slate-500 dark:text-gray-400">
        Esta tela está desligada neste módulo. O gestor pode religá-la em Configurações › Telas e painel.
      </div>
    </div>
  );
}

// ── Pílula de status: mesmo desenho do StatusBadge da GTI, com a cor vinda do fluxo do setor ──
export function StatusPill({ status, statusOf, className = "" }) {
  const s = statusOf(status);
  return (
    <span
      className={`inline-flex max-w-full items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${className}`}
      style={{ backgroundColor: `${s.color}1f`, color: s.color, boxShadow: `inset 0 0 0 1px ${s.color}40` }}
    >
      <span className="truncate">{s.label}</span>
    </span>
  );
}

// Colunas do quadro da equipe, derivadas do fluxo: uma por status em andamento, na ordem do fluxo, e uma
// para cada status de entrega (só com as entregues há pouco). Encerrados sem entrega só ficam no histórico.
export function boardColumns(config) {
  const cols = [];
  for (const s of config.statuses) if (!s.final) cols.push({ key: s.key, label: s.label, color: s.color, statuses: [s.key] });
  for (const s of config.statuses) if (s.final && s.done) cols.push({ key: s.key, label: s.label, color: s.color, statuses: [s.key], recentDays: 7 });
  return cols.map((c) => ({ ...c, dotColor: c.color, primaryStatus: c.statuses[0] }));
}

// Andamento mostrado a quem pediu: os status em andamento, na ordem do fluxo, e a entrega no fim.
// Retorna { steps: [rótulos], at: posição atual, done, closed } (closed = encerrado sem entrega).
export function progressOf(config, statusKey) {
  const active = config.statuses.filter((s) => !s.final);
  const doneStatus = config.statuses.find((s) => s.final && s.done);
  const steps = [...active.map((s) => s.label), ...(doneStatus ? [doneStatus.label] : [])];
  const cur = config.statuses.find((s) => s.key === statusKey);
  if (!cur) return { steps, at: 0, done: false, closed: false };
  if (cur.final && !cur.done) return { steps, at: 0, done: false, closed: true };
  const at = cur.final ? steps.length - 1 : Math.max(0, active.findIndex((s) => s.key === statusKey));
  return { steps, at, done: !!cur.done, closed: false };
}

// Agrupa as solicitações por coluna; colunas com `recentDays` só levam as encerradas há pouco
export function groupByColumn(items, columns) {
  const byStatus = {};
  columns.forEach((c) => c.statuses.forEach((s) => { byStatus[s] = c; }));
  const out = Object.fromEntries(columns.map((c) => [c.key, []]));
  const now = Date.now();
  for (const r of items) {
    const col = byStatus[r.status];
    if (!col) continue;
    if (col.recentDays && (!r.completedAt || now - new Date(r.completedAt).getTime() > col.recentDays * 86400000)) continue;
    out[col.key].push(r);
  }
  return out;
}

// Etiqueta do prazo da solicitação (neutra; vermelha se atrasado, âmbar se perto)
export function DeadlineChip({ date, final, prefix = "Prazo" }) {
  if (!date) return null;
  const diff = daysUntil(date);
  const tone = final || diff > 2
    ? "bg-slate-100 text-slate-600 dark:bg-gray-700/50 dark:text-gray-300"
    : diff < 0
      ? "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300"
      : "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300";
  const label = !final && diff < 0 ? `${prefix} ${fmtDate(date).slice(0, 5)} · ${-diff}d atrasado` : !final && diff <= 2 ? `${prefix} ${diff === 0 ? "hoje" : `em ${diff}d`}` : `${prefix} ${fmtDate(date).slice(0, 5)}`;
  return <span title={`${prefix}: ${fmtDate(date)}`} className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-medium leading-4 ${tone}`}>{label}</span>;
}

// Prazo da solicitação: vermelho se atrasado, âmbar se perto
export function DeadlineTag({ date, final }) {
  if (!date) return <span className="text-slate-400">—</span>;
  const diff = daysUntil(date);
  let cls = "text-slate-600 dark:text-gray-300";
  let hint = null;
  if (!final && diff < 0) { cls = "text-red-600 dark:text-red-400 font-semibold"; hint = `${-diff}d atrasado`; }
  else if (!final && diff <= 2) { cls = "text-amber-600 dark:text-amber-400 font-semibold"; hint = diff === 0 ? "hoje" : `em ${diff}d`; }
  return <span className={cls}>{fmtDate(date)}{hint && <span className="ml-1 text-[11px] font-normal">({hint})</span>}</span>;
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold text-slate-800 dark:text-gray-100">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectorLoading({ error }) {
  if (error) return <div className="p-8 text-center text-sm text-red-600 dark:text-red-400">{error}</div>;
  return <div className="flex min-h-[50vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>;
}

export const PAGE = "mx-auto w-full max-w-6xl space-y-5 px-4 py-6 sm:px-6";
