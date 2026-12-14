import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle, Building2, ChevronsDownUp, ChevronsUpDown, Eye, LayoutGrid, Layers, Maximize2, Minimize2, Network, Palette, RefreshCw, Search,
  Settings, ShieldOff, Tv, Wifi, X,
} from "lucide-react";
import Segmented from "../../components/kit/Segmented";
import UserInfoModal from "../../components/UserInfoModal";
import { Spinner } from "../../components/ui";
import { useAuth } from "../../context/AuthContext";
import { useSidebar } from "../../context/SidebarContext";
import { useToast } from "../../context/ToastContext";
import { api } from "../../lib/api";
import { NOTIFY_DEFAULT, signalsOf } from "./hostSignals";
import { useHostsData } from "./useHostsData";
import HostDetails, { Block, Row } from "./HostDetails";
import {
  DEFAULT_PREFS, NODE_HALF, NO_FILTERS, autoLayout, bounds, centerOn, fitView, filtersOn, gather, groupCircle, groupHub, groupsFromServer, netKey,
  hostPasses, hostnamesOf, nextMatch, loadMapState, bubbleIndex, mapLayout, placeInGroup, relocateSwitchMoves, saveMapState, toggleId, withDefaults,
} from "./hostMap";
import { SwitchDetails, SwitchList } from "./SwitchPanel";
import { COLOR_MODES, toggleCollapsed } from "./hostView";
import { MaintenanceBadge, STATUS, SecurityBadge } from "./hostUi";
import NetworkMap, { Overlay } from "./NetworkMap";
import FloatingCard from "./FloatingCard";
import { GroupForm, GroupList } from "./GroupsPanel";
import { NetworkForm, NetworkList } from "./NetworksPanel";
import HostsTabs, { useAdAllowed, useHostsTab, useHostsTabList } from "./HostsTabs";
import AdManagement from "./ad/AdManagement";
import BackupsPage from "./backups/BackupsPage";
import MonitoringSoon from "./MonitoringSoon";

// Computadores que pedem atenção: um botão por máquina, que abre o detalhe dela
function AttentionList({ title, badge, hosts, onPick }) {
  if (!hosts.length) return null;
  return (
    <Block title={`${title} (${hosts.length})`}>
      <ul className="flex flex-wrap gap-1.5">
        {hosts.map((h) => (
          <li key={h.id}>
            <button type="button" onClick={() => onPick(h.id)}
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-50 py-1 pl-1 pr-2.5 text-xs text-slate-700 ring-1 ring-inset ring-slate-200 transition hover:bg-slate-100 dark:bg-gray-800/60 dark:text-gray-200 dark:ring-gray-700 dark:hover:bg-gray-800">
              {badge} {h.hostname}
            </button>
          </li>
        ))}
      </ul>
    </Block>
  );
}

function CenterDetails({ center, hosts, signals, onPick, onClose, children }) {
  const count = (st) => hosts.filter((h) => (st === "stale" ? h.stale : h.status === st && !h.stale)).length;
  const inMaintenance = hosts.filter((h) => signals[h.id]?.maintenance);
  const withAlerts = hosts.filter((h) => signals[h.id]?.open.length);
  const fresh = hosts.filter((h) => signals[h.id]?.blink);
  const flagged = hosts.filter((h) => signals[h.id]?.flagged?.length && !signals[h.id]?.blink);
  return (
    <div className="space-y-5">
      <header className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white"><Building2 size={22} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-slate-900 dark:text-gray-100">{center.name}</h2>
          <p className="text-xs text-slate-500 dark:text-gray-400">{center.description}</p>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/10 dark:hover:text-gray-200">
            <X size={16} />
          </button>
        )}
      </header>
      <Block title="Rede">
        <Row icon={Network} label="Faixa" mono>{center.network}</Row>
        <Row icon={Wifi} label="Gateway" mono>{center.gateway}</Row>
      </Block>
      <Block title="Hosts conectados">
        <div className="grid grid-cols-4 gap-2 text-center">
          {["online", "warning", "offline", "stale"].map((st) => (
            <div key={st} className="rounded-xl bg-slate-50 py-2 dark:bg-gray-800/60">
              <div className={`text-xl font-semibold tabular-nums ${STATUS[st].text}`}>{count(st)}</div>
              <div className="text-[11px] text-slate-500 dark:text-gray-400">{STATUS[st].label}</div>
            </div>
          ))}
        </div>
      </Block>
      <AttentionList title="Problema novo" badge={<span className="host-blink-dot inline-block h-3 w-3 rounded-full bg-red-600" />} hosts={fresh} onPick={onPick} />
      <AttentionList title="Com problema no Zabbix" badge={<span className="inline-block h-3 w-3 rotate-45 rounded-[2px] bg-orange-400" />} hosts={flagged} onPick={onPick} />
      <AttentionList title="Em manutenção" badge={<MaintenanceBadge size={14} />} hosts={inMaintenance} onPick={onPick} />
      <AttentionList title="Avisos de segurança" badge={<SecurityBadge size={16} />} hosts={withAlerts} onPick={onPick} />
      {children}
    </div>
  );
}

// result = { count, total } quando há busca ou filtro ligado
function SearchBox({ value, onChange, onEnter, onClear, result, className = "" }) {
  return (
    <label className={`relative ${className}`}>
      <span className="sr-only">Buscar host</span>
      <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") onEnter();
          if (e.key === "Escape" && value) { e.stopPropagation(); onChange(""); }
        }}
        placeholder="Hostname, IP, pessoa ou setor"
        title="Enter vai para o próximo resultado"
        className={`field-input w-full py-1.5 pl-8 text-sm ${result ? "pr-24" : ""}`}
      />
      {result && (
        <span className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
          <span aria-live="polite" className={`rounded-md px-1.5 py-0.5 text-[11px] tabular-nums ${result.count ? "bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-gray-300" : "bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-300"}`}>
            {result.count ? `${result.count} de ${result.total}` : "nenhum"}
          </span>
          <button type="button" onClick={onClear} aria-label="Limpar busca e filtros" title="Limpar busca e filtros"
            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/10 dark:hover:text-gray-200">
            <X size={13} />
          </button>
        </span>
      )}
    </label>
  );
}

function Chip({ on, onClick, children, count, tone = "brand" }) {
  const active = {
    brand: "bg-brand-600 text-white ring-brand-600",
    red: "bg-red-600 text-white ring-red-600",
    amber: "bg-amber-500 text-white ring-amber-500",
  }[tone];
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset transition ${on ? active : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50 dark:bg-gray-900 dark:text-gray-300 dark:ring-gray-700 dark:hover:bg-gray-800"}`}>
      {children}
      {count != null && <span className={`tabular-nums ${on ? "text-white/80" : "text-slate-400 dark:text-gray-500"}`}>{count}</span>}
    </button>
  );
}

const STATUS_FILTERS = [{ key: "all", label: "Todos" }, { key: "online", label: "Online" }, { key: "offline", label: "Offline" }, { key: "stale", label: "Sem contato 24h+" }];

function FilterBar({ filters, onChange, counts, groups, className = "" }) {
  const set = (k, v) => onChange({ ...filters, [k]: v });
  return (
    <div role="group" aria-label="Filtros" className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      <Segmented options={STATUS_FILTERS.map((s) => ({ ...s, label: s.key === "all" ? s.label : `${s.label} ${counts[s.key]}` }))} value={filters.status} onChange={(v) => set("status", v)} />
      <Chip on={filters.maintenance} onClick={() => set("maintenance", !filters.maintenance)} count={counts.maintenance} tone="red">
        <MaintenanceBadge size={13} /> Em manutenção
      </Chip>
      <Chip on={filters.security} onClick={() => set("security", !filters.security)} count={counts.security} tone="amber">
        <SecurityBadge size={14} /> Aviso de segurança
      </Chip>
      <Chip on={filters.alert} onClick={() => set("alert", !filters.alert)} count={counts.alert} tone="amber">
        <AlertTriangle size={12} /> Com alerta
      </Chip>
      <select aria-label="Filtrar por grupo" value={filters.group} onChange={(e) => set("group", e.target.value)}
        className={`field-input w-auto py-1 pl-2.5 pr-7 text-xs ${filters.group ? "!border-brand-500 !text-brand-700 dark:!text-brand-300" : ""}`}>
        <option value="">Todos os grupos</option>
        <option value="none">Sem grupo</option>
        {groups.map((g) => <option key={g.id} value={String(g.id)}>{g.name} ({g.hostIds.length})</option>)}
      </select>
    </div>
  );
}

function RelayoutButton({ onConfirm }) {
  const [asking, setAsking] = useState(false);
  if (asking) {
    return (
      <span className="flex items-center gap-1.5 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800 ring-1 ring-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:ring-amber-800">
        Desfaz a arrumação manual.
        <button type="button" onClick={() => { setAsking(false); onConfirm(); }} className="rounded-md bg-amber-600 px-2 py-0.5 font-medium text-white hover:bg-amber-700">Reorganizar</button>
        <button type="button" onClick={() => setAsking(false)} className="rounded-md px-1.5 py-0.5 hover:bg-amber-100 dark:hover:bg-white/10">Cancelar</button>
      </span>
    );
  }
  return (
    <button type="button" onClick={() => setAsking(true)} className="btn-secondary px-3 py-1.5 text-xs" title="Recoloca todos os computadores, com os grupos juntos">
      <LayoutGrid size={13} /> Reorganizar
    </button>
  );
}

function FullscreenButton({ on, onToggle }) {
  return (
    <button type="button" onClick={onToggle} aria-pressed={on} className="btn-secondary px-3 py-1.5 text-xs"
      title={on ? "Volta à tela normal (Esc)" : "Mapa na janela inteira, sem a barra lateral"}>
      {on ? <Minimize2 size={13} /> : <Maximize2 size={13} />} {on ? "Sair da tela cheia" : "Tela cheia"}
    </button>
  );
}

// Tela cheia: esconde a barra lateral do app e pede tela cheia ao navegador (sai com Esc ou pelo botão)
function useFullscreen() {
  const sidebar = useSidebar();
  const setHidden = sidebar?.setHidden;
  const [on, setOn] = useState(false);

  useEffect(() => {
    setHidden?.(on);
    if (on && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  }, [on, setHidden]);

  // Esc do navegador (ou F11) sai da tela cheia dele: o mapa volta junto
  useEffect(() => {
    const onChange = () => { if (!document.fullscreenElement) setOn(false); };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  useEffect(() => () => {
    setHidden?.(false);
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  }, [setHidden]);

  return [on, () => setOn((v) => !v)];
}

function NewGroupButton({ count, onClick }) {
  return (
    <button type="button" onClick={onClick} className={`${count ? "btn-primary" : "btn-secondary"} px-3 py-1.5 text-xs`}
      title={count ? "Cria um grupo com os computadores selecionados" : "Dica: Shift + clique nos computadores para selecionar vários"}>
      <Layers size={13} /> {count ? `Criar grupo (${count})` : "Novo grupo"}
    </button>
  );
}

function SelectionBar({ count, onCreate, onClear }) {
  return (
    <Overlay className="bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-xl bg-white/95 px-3 py-2 text-sm shadow-lg ring-1 ring-slate-200 motion-pop dark:bg-gray-900/95 dark:ring-gray-700">
      <span className="font-medium text-slate-700 dark:text-gray-200">{count} selecionado{count === 1 ? "" : "s"}</span>
      <button type="button" onClick={onCreate} className="btn-primary px-3 py-1 text-xs"><Layers size={13} /> Criar grupo</button>
      <button type="button" onClick={onClear} className="rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-white/10">Limpar</button>
    </Overlay>
  );
}

// Placar do modo TV: o que interessa de longe, sem controles
function TvBoard({ counts, total, sync }) {
  const item = (value, label, cls) => (
    <span className="flex flex-col items-center px-3">
      <span className={`text-3xl font-bold tabular-nums leading-none ${cls}`}>{value}</span>
      <span className="mt-1 text-xs font-medium text-slate-500 dark:text-gray-400">{label}</span>
    </span>
  );
  return (
    <div className="pointer-events-none absolute left-3 top-3 z-20 flex items-center divide-x divide-slate-200 rounded-2xl bg-white/90 py-3 shadow-lg ring-1 ring-slate-200 dark:divide-gray-700 dark:bg-gray-900/90 dark:ring-gray-700">
      {item(total, "Computadores", "text-slate-800 dark:text-gray-100")}
      {item(counts.online, "Online", "text-emerald-600 dark:text-emerald-400")}
      {item(counts.offline, "Offline", "text-slate-500 dark:text-gray-400")}
      {item(counts.stale, "Sem contato 24h+", "text-slate-600 dark:text-gray-500")}
      {item(counts.maintenance, "Em manutenção", "text-red-600 dark:text-red-400")}
      {item(counts.security, "Segurança", "text-amber-600 dark:text-amber-400")}
      <span className="px-3 text-xs text-slate-500 dark:text-gray-400">{sync}</span>
    </div>
  );
}

// Fica salvo só neste navegador, por usuário: onde cada computador foi colocado, o zoom e o jeito de
// ver o mapa. Os grupos ficam no banco, iguais para todos os administradores.
function useHostMapState(userId, { hosts, groups, networks }) {
  const saved = useMemo(() => loadMapState(userId), [userId]);
  const [positions, setPositions] = useState(() => withDefaults(relocateSwitchMoves(saved?.positions, saved?.bubbles ?? null, groups, hosts), hosts, groups, networks));
  const [view, setView] = useState(() => saved?.view ?? null);
  const [prefs, setPrefs] = useState(() => saved?.prefs ?? DEFAULT_PREFS);
  const bubblesRef = useRef(bubbleIndex(groups, hosts));

  // Computador que entrou no Zabbix depois de "Atualizar" ganha lugar sem mexer no que já foi arrumado;
  // o que mudou de switch vai para a bolha nova
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  useEffect(() => {
    const before = bubblesRef.current;
    bubblesRef.current = bubbleIndex(groups, hosts);
    setPositions((prev) => {
      const next = relocateSwitchMoves(prev, before, groups, hosts);
      return hosts.every((h) => next[h.id]) && networks.every((n) => next[netKey(n.id)]) && next === prev
        ? prev : withDefaults(next, hosts, groups, networks);
    });
  }, [hosts, networks, groups]);

  useEffect(() => {
    const t = setTimeout(() => saveMapState(userId, { positions, view, prefs, bubbles: bubblesRef.current }), 250);
    return () => clearTimeout(t);
  }, [userId, positions, view, prefs]);

  return { positions, setPositions, view, setView, prefs, setPrefs };
}

// Grupos do banco: cada ação grava no servidor e a resposta (lista completa) vira o estado novo
function useHostGroups(serverGroups, hosts) {
  const addToast = useToast();
  const [raw, setRaw] = useState(serverGroups ?? []);
  // Atualização automática (ou "Atualizar") traz os grupos de novo: outro ADMIN pode ter mudado
  useEffect(() => { setRaw(serverGroups ?? []); }, [serverGroups]);
  const groups = useMemo(() => groupsFromServer(raw, hosts), [raw, hosts]);
  const call = useCallback(async (request, success) => {
    try {
      const r = await request();
      setRaw(r.data.groups);
      if (success) addToast?.({ message: typeof success === "function" ? success(r.data) : success, type: "success" });
      return r.data;
    } catch (ex) {
      addToast?.({ message: ex.response?.data?.error || "Erro ao salvar os grupos", type: "error" });
      return null;
    }
  }, [addToast]);
  return { groups, call };
}

const fmtTime = (iso) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Manaus", hour: "2-digit", minute: "2-digit" });

function LoadState({ state }) {
  if (state.status === "loading") {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center gap-3 text-sm text-slate-500 dark:text-gray-400">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand-600 border-t-transparent" />
        Buscando os computadores no Zabbix…
      </div>
    );
  }
  const notReady = state.code === "ZABBIX_NOT_READY";
  return (
    <main className="mx-auto max-w-lg p-4 pt-16 md:p-6 md:pt-24">
      <div className="card space-y-4 p-6 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400"><Network size={24} /></span>
        <div className="space-y-1">
          <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">{notReady ? "Zabbix ainda não configurado" : "Não foi possível falar com o Zabbix"}</h1>
          <p className="text-sm text-slate-500 dark:text-gray-400">{state.error}</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {!notReady && <button type="button" onClick={state.refresh} className="btn-secondary px-4 py-2 text-sm"><RefreshCw size={15} /> Tentar de novo</button>}
          <Link to="/painel/sistema?tab=zabbix" className="btn-primary inline-flex px-4 py-2 text-sm"><Settings size={15} /> Configuração do Zabbix</Link>
        </div>
      </div>
    </main>
  );
}

function SyncInfo({ state }) {
  const { data, refreshing, error } = state;
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-gray-400">
      <span title={`Atualiza sozinho a cada ${data.intervalMin} min`}>Zabbix · {fmtTime(data.syncedAt)}</span>
      <button type="button" onClick={state.refresh} disabled={refreshing} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-brand-600 hover:bg-brand-50 disabled:opacity-50 dark:text-brand-400 dark:hover:bg-brand-900/20">
        <RefreshCw size={12} className={refreshing ? "animate-spin" : ""} /> {refreshing ? "Atualizando…" : "Atualizar"}
      </button>
      {error && <span role="status" className="text-red-600 dark:text-red-400">{error}</span>}
    </span>
  );
}

export default function HostsPage() {
  const [tab] = useHostsTab();
  if (tab === "ad") return <AdPage />;
  if (tab === "backups") return <BackupsPage />;
  if (tab === "servidor") return <MonitoringSoon tab={tab} />;
  return <HostsMapPage />;
}

// O AD não depende do Zabbix: a aba abre mesmo com o Zabbix fora ou sem configuração
function AdPage() {
  const [openUserId, setOpenUserId] = useState(null);
  const { loaded, allowed } = useAdAllowed();
  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="mx-auto max-w-[1500px] space-y-4 p-4 md:p-6">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Monitoramento</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">Contas e grupos do Active Directory.</p>
        </div>
        <HostsTabs />
        {!loaded ? (
          <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
        ) : allowed ? (
          <AdManagement onOpenHubUser={setOpenUserId} />
        ) : (
          <div className="card flex flex-col items-center gap-2 px-6 py-12 text-center">
            <ShieldOff size={28} className="text-slate-300 dark:text-gray-600" />
            <p className="font-medium text-slate-800 dark:text-gray-100">Você não tem acesso ao Gerenciamento AD</p>
            <p className="max-w-md text-sm text-slate-500 dark:text-gray-400">
              Só as pessoas escolhidas pelos administradores entram aqui. A lista fica em{" "}
              <Link to="/painel/sistema?tab=zabbix" className="font-medium text-brand-600 hover:underline dark:text-brand-400">Sistema › Zabbix / AD</Link>.
            </p>
          </div>
        )}
      </main>
      {openUserId && <UserInfoModal userId={openUserId} onClose={() => setOpenUserId(null)} />}
    </div>
  );
}

function HostsMapPage() {
  const state = useHostsData();
  if (state.status !== "ok") {
    return (
      <div className="min-h-screen bg-canvas dark:bg-gray-950">
        <div className="mx-auto max-w-[1500px] px-4 pt-4 md:px-6 md:pt-6"><HostsTabs /></div>
        <LoadState state={state} />
      </div>
    );
  }
  return (
    <HostsView hosts={state.data.hosts} alerts={state.data.alerts} center={state.data.center} serverGroups={state.data.groups}
      problems={state.data.problems ?? NO_PROBLEMS} notify={state.data.notify ?? NOTIFY_DEFAULT} serverSeen={state.data.seen ?? NO_SEEN}
      networks={state.data.networks ?? NO_NETWORKS} switches={state.data.switches ?? NO_SWITCHES} switchError={state.data.switchError ?? null} onReload={state.reload} sync={<SyncInfo state={state} />} syncedAt={state.data.syncedAt} />
  );
}

const NO_NETWORKS = [];
const NO_SWITCHES = [];
const NO_PROBLEMS = {};
const NO_SEEN = [];

// O que quem olha já viu: vem do servidor e cresce na hora ao abrir um computador (sem esperar o GET)
function useSeenProblems(serverSeen) {
  const [local, setLocal] = useState(() => new Set());
  const seen = useMemo(() => new Set([...serverSeen, ...local]), [serverSeen, local]);
  const markSeen = useCallback((eventIds) => {
    const fresh = eventIds.filter((id) => !seen.has(id));
    if (!fresh.length) return;
    setLocal((prev) => new Set([...prev, ...fresh]));
    api.post("/hosts/problems/seen", { eventIds: fresh }).catch(() => {
      setLocal((prev) => { const next = new Set(prev); fresh.forEach((id) => next.delete(id)); return next; });
    });
  }, [seen]);
  return { seen, markSeen };
}

function HostsView({ hosts, alerts, problems, notify, serverSeen, center, serverGroups, networks, switches, switchError, onReload, sync, syncedAt }) {
  const auth = useAuth();
  const userId = auth?.user?.id ?? null;
  const [, setTab] = useHostsTab();
  const tabList = useHostsTabList();
  const { groups, call } = useHostGroups(serverGroups, hosts);
  // ORGAO → switch → grupos de setor → computadores (o switch entra no mapa como uma "rede")
  const layout = useMemo(() => mapLayout(groups, switches, hosts, networks), [groups, switches, hosts, networks]);
  const layoutGroups = layout.groups;
  const { positions, setPositions, view, setView, prefs, setPrefs } = useHostMapState(userId, layout);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const sizeRef = useRef(size);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(NO_FILTERS);
  const [selected, setSelected] = useState(null);
  const [marked, setMarked] = useState([]);
  const [openUserId, setOpenUserId] = useState(null);
  const [people, setPeople] = useState({ status: "loading", users: [] });
  const { seen, markSeen } = useSeenProblems(serverSeen);
  const signals = useMemo(
    () => Object.fromEntries(hosts.map((h) => [h.id, signalsOf(h, alerts, { problems, notify, seen })])),
    [hosts, alerts, problems, notify, seen],
  );
  const tv = prefs.tv;

  // Pessoas reais do HUB GTI para o histórico de acessos (a tela é só do ADMIN, que pode listar)
  useEffect(() => {
    let alive = true;
    api.get("/users", { params: { active: true } })
      .then((r) => { if (alive) setPeople({ status: "ok", users: r.data }); })
      .catch(() => { if (alive) setPeople({ status: "error", users: [] }); });
    return () => { alive = false; };
  }, []);

  const shownView = view ?? { x: 0, y: 0, k: 1 };
  const [full, toggleFull] = useFullscreen();

  // O mapa ocupa a tela inteira, mas o layout do app soma a folga do rodapé e a página sobrava 36 px:
  // a roda do mouse nas barras e nos popups rolava tudo para cima. Trava a página enquanto o mapa está aberto.
  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.overflow;
    window.scrollTo(0, 0);
    html.style.overflow = "hidden";
    return () => { html.style.overflow = before; };
  }, []);

  const groupByHost = useMemo(() => new Map(groups.flatMap((g) => g.hostIds.map((id) => [id, g]))), [groups]);
  const bubbleByHost = useMemo(() => new Map(layoutGroups.flatMap((g) => g.hostIds.map((id) => [id, g]))), [layoutGroups]);
  const listed = useMemo(
    () => hosts.filter((h) => hostPasses(h, search, filters, { signals: signals[h.id], group: groupByHost.get(h.id) })),
    [hosts, search, filters, signals, groupByHost],
  );
  const searching = search.trim() !== "" || filtersOn(filters);
  const matchIds = useMemo(() => (searching ? new Set(listed.map((h) => h.id)) : null), [searching, listed]);
  const counts = useMemo(() => ({
    online: hosts.filter((h) => h.status !== "offline").length,
    offline: hosts.filter((h) => h.status === "offline" && !h.stale).length,
    stale: hosts.filter((h) => h.stale).length,
    maintenance: hosts.filter((h) => signals[h.id]?.maintenance).length,
    security: hosts.filter((h) => signals[h.id]?.open.length).length,
    alert: hosts.filter((h) => h.alert || h.status === "warning").length,
  }), [hosts, signals]);
  const clearSearch = () => { setSearch(""); setFilters(NO_FILTERS); };
  const selectedHost = selected?.type === "host" ? hosts.find((h) => h.id === selected.id) : null;
  const selectedGroup = selected?.type === "group" ? groups.find((g) => g.id === selected.id) : null;
  const creatingGroup = selected?.type === "new-group";
  const collapsed = prefs.collapsed;

  const fitAll = useCallback((pos = positions, gs = layoutGroups) => {
    if (!size.width) return;
    const circles = gs.map((g) => groupCircle(g.hostIds.map((id) => pos[id]).filter(Boolean))).filter(Boolean);
    setView(fitView(bounds(pos, circles), size.width, size.height));
  }, [positions, layoutGroups, size, setView]);

  // Primeira visita (nada salvo): enquadra tudo assim que o mapa tem tamanho
  useEffect(() => {
    if (!view && size.width) fitAll();
  }, [view, size.width, fitAll]);

  // Quando o mapa muda de tamanho (tela cheia, janela), o meio dele continua mostrando o mesmo ponto
  const onResize = useCallback((s) => {
    const prev = sizeRef.current;
    sizeRef.current = s;
    if (prev.width && (prev.width !== s.width || prev.height !== s.height)) {
      setView((v) => v && { ...v, x: v.x + (s.width - prev.width) / 2, y: v.y + (s.height - prev.height) / 2 });
    }
    setSize(s);
  }, [setView]);
  const onView = useCallback((v) => setView(v), [setView]);

  // Esc fecha o que estiver aberto; com nada aberto, limpa a seleção
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const userModalRef = useRef(openUserId);
  userModalRef.current = openUserId;
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape" || e.target.closest?.("input, select, textarea")) return;
      if (userModalRef.current) setOpenUserId(null);
      else if (selectedRef.current) setSelected(null);
      else setMarked([]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const setPref = (key, value) => setPrefs((p) => ({ ...p, [key]: typeof value === "function" ? value(p[key]) : value }));
  // Abrir um computador que está num grupo recolhido expande o grupo
  const reveal = (id) => {
    const g = bubbleByHost.get(id);
    if (g && collapsed.includes(g.id)) setPref("collapsed", (c) => c.filter((x) => x !== g.id));
  };

  const onHostClick = (id, shift) => {
    if (shift) {
      setMarked((m) => toggleId(m, id));
      return;
    }
    setMarked([]);
    setSelected({ type: "host", id });
  };

  const focusPoint = (p) => { if (p && view && size.width) setView(centerOn(p, view, size.width, size.height)); };

  const goToNextMatch = () => {
    if (!searching) return;
    const id = nextMatch(listed.map((h) => h.id), selectedHost?.id ?? null);
    if (id == null) return;
    reveal(id);
    setSelected({ type: "host", id });
    focusPoint(positions[id]);
  };

  const openNewGroup = () => setSelected({ type: "new-group", seed: marked });

  // Computador achado num switch fica desenhado no switch: entrar num grupo de setor não o tira de lá
  const onSwitch = (hid) => hosts.find((h) => h.id === hid)?.switchPort != null;

  const saveGroup = async (data) => {
    const before = (selectedGroup?.hostIds ?? []).filter((hid) => !onSwitch(hid));
    const added = data.hostIds.filter((hid) => !before.includes(hid) && !onSwitch(hid));
    const body = { name: data.name, color: data.color, hostnames: hostnamesOf(data.hostIds, hosts) };
    const res = selectedGroup
      ? await call(() => api.patch(`/hosts/groups/${selectedGroup.id}`, body))
      : await call(() => api.post("/hosts/groups", body));
    if (!res) return;
    const id = selectedGroup?.id ?? res.groups.find((g) => g.name.toLowerCase() === data.name.toLowerCase())?.id;

    if (added.length) {
      setPositions((prev) => {
        const staying = before.filter((hid) => data.hostIds.includes(hid));
        if (!staying.length) return { ...prev, ...gather(data.hostIds.filter((hid) => !onSwitch(hid)), prev) };
        const next = { ...prev };
        const pts = staying.map((hid) => prev[hid]);
        for (const hid of added) {
          next[hid] = placeInGroup(pts);
          pts.push(next[hid]);
        }
        return next;
      });
    }
    if (!selectedGroup) setMarked([]);
    setSelected(id != null ? { type: "group", id } : null);
  };

  const deleteGroup = async () => {
    if (await call(() => api.delete(`/hosts/groups/${selectedGroup.id}`), `Grupo ${selectedGroup.name} excluído`)) setSelected(null);
  };

  const moveHostToGroup = async (hostId, groupValue) => {
    const groupId = groupValue == null || groupValue === "" ? null : Number(groupValue);
    const host = hosts.find((h) => h.id === hostId);
    if (!host || !(await call(() => api.put(`/hosts/members/${encodeURIComponent(host.hostname)}`, { groupId })))) return;
    const target = groups.find((g) => g.id === groupId);
    const others = target?.hostIds.filter((hid) => hid !== hostId && !onSwitch(hid)) ?? [];
    if (others.length && !onSwitch(hostId)) setPositions((prev) => ({ ...prev, [hostId]: placeInGroup(others.map((hid) => prev[hid])) }));
  };

  // Agrupa pelo nome (na sede, a sigla depois do ORG-) e corrige quem está em grupo de outra sigla
  const byName = async () => {
    const res = await call(() => api.post("/hosts/groups/auto"),
      (d) => (d.assigned
        ? `${d.assigned} computadores agrupados${d.created ? `, ${d.created} grupos novos` : ""}${d.removed ? `, ${d.removed} grupos vazios apagados` : ""}`
        : "Todos os computadores já estão no grupo certo"));
    if (!res?.assigned) return;
    const next = mapLayout(groupsFromServer(res.groups, hosts), switches, hosts, networks);
    const pos = autoLayout(next.hosts, next.groups, next.networks);
    setPositions(pos);
    fitAll(pos, next.groups);
  };

  const relayout = () => {
    const pos = autoLayout(layout.hosts, layoutGroups, layout.networks);
    setPositions(pos);
    fitAll(pos, layoutGroups);
  };

  const allCollapsed = layoutGroups.length > 0 && layoutGroups.every((g) => collapsed.includes(g.id));

  const groupList = (
    <>
      <SwitchList switches={switches} hosts={hosts} error={switchError} onSelect={(id) => setSelected({ type: "switch", id })} />
      <NetworkList networks={networks} hosts={hosts} onSelect={(id) => setSelected({ type: "network", id })} onCreate={() => setSelected({ type: "new-network" })} />
      <GroupList
        groups={groups}
        onSelect={(id) => setSelected({ type: "group", id })}
        onCreate={openNewGroup}
        onByName={byName}
      />
    </>
  );

  const selectedNetwork = selected?.type === "network" ? networks.find((n) => n.id === selected.id) : null;
  const networkForm = (selectedNetwork || selected?.type === "new-network") && (
    <NetworkForm
      key={selectedNetwork?.id ?? "new"}
      network={selectedNetwork}
      networks={networks}
      onDone={() => { setSelected(null); onReload(); }}
      onCancel={() => setSelected(null)}
    />
  );

  const groupForm = (selectedGroup || creatingGroup) && (
    <GroupForm
      key={selectedGroup?.id ?? `new-${(selected.seed ?? []).join(",")}`}
      group={selectedGroup}
      groups={groups}
      hosts={hosts}
      initialHostIds={selected.seed ?? []}
      onSave={saveGroup}
      onCancel={() => setSelected(null)}
      onDelete={deleteGroup}
      onFocus={selectedGroup ? () => {
        const hub = groupHub(selectedGroup, positions);
        if (hub) focusPoint(hub);
      } : null}
    />
  );

  const hostDetails = selectedHost && (
    <HostDetails
      key={selectedHost.id}
      host={selectedHost}
      signals={signals[selectedHost.id]}
      groups={groups}
      people={people}
      onGroup={(gid) => moveHostToGroup(selectedHost.id, gid)}
      onOpenUser={setOpenUserId}
      onSeen={markSeen}
      onClose={() => setSelected(null)}
    />
  );

  const pickHost = (id) => {
    setMarked([]);
    reveal(id);
    setSelected({ type: "host", id });
    focusPoint(positions[id]);
  };
  const userModal = openUserId && <UserInfoModal userId={openUserId} onClose={() => setOpenUserId(null)} />;
  const hostHidden = selectedHost && bubbleByHost.get(selectedHost.id) && collapsed.includes(bubbleByHost.get(selectedHost.id).id);
  const selectedSwitch = selected?.type === "switch" ? switches.find((s) => s.id === selected.id) : null;

  return (
    <div className={full ? "fixed inset-0 z-40 bg-canvas dark:bg-gray-950" : "h-[calc(100vh-5.75rem)] bg-canvas dark:bg-gray-950 md:h-[calc(100vh-2.25rem)]"}>
      <NetworkMap
        hub={center}
        networks={layout.networks}
        onSelectNetwork={(id) => {
          const sw = layout.networks.find((n) => n.id === id && n.kind === "switch");
          setSelected(sw ? { type: "switch", id: sw.switchId } : { type: "network", id });
        }}
        hosts={layout.hosts}
        signals={signals}
        groups={layoutGroups}
        colorGroups={groups}
        positions={positions}
        view={shownView}
        size={size}
        matchIds={matchIds}
        selected={selected}
        marked={marked}
        className="h-full"
        colorBy={prefs.colorBy}
        collapsed={collapsed}
        minimap={prefs.minimap}
        tv={tv}
        showLegend={!marked.length}
        onPositions={setPositions}
        onView={onView}
        onResize={onResize}
        onSelectHost={onHostClick}
        onSelectGroup={(id) => {
          const g = layoutGroups.find((x) => x.id === id);
          setSelected({ type: "group", id: g?.baseId ?? id });
        }}
        onSelectCenter={() => setSelected({ type: "center" })}
        onClear={() => { setSelected(null); setMarked([]); }}
        onFit={() => fitAll()}
        onToggleCollapse={(id) => setPref("collapsed", (c) => toggleCollapsed(c, id))}
        onToggleMinimap={() => setPref("minimap", (v) => !v)}
      >
        {marked.length > 0 && !tv && <SelectionBar count={marked.length} onCreate={openNewGroup} onClear={() => setMarked([])} />}

        {tv ? (
          <>
            <TvBoard counts={counts} total={hosts.length} sync={`Atualizado às ${fmtTime(syncedAt)}`} />
            <Overlay className="right-3 top-3 z-20 flex gap-1.5 opacity-40 transition hover:opacity-100 focus-within:opacity-100">
              <FullscreenButton on={full} onToggle={toggleFull} />
              <button type="button" onClick={() => setPref("tv", false)} className="btn-secondary px-3 py-1.5 text-xs" title="Volta a mostrar a barra de ferramentas">
                <Eye size={13} /> Mostrar barras
              </button>
            </Overlay>
          </>
        ) : (
          /* A faixa do topo não pega cliques: só os controles dentro dela, para o mapa seguir arrastável */
          <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-wrap items-start justify-between gap-2">
            <Overlay className="!static pointer-events-auto flex max-w-full flex-wrap items-center gap-2 rounded-xl bg-white/95 p-2 shadow-lg ring-1 ring-slate-200 dark:bg-gray-900/95 dark:ring-gray-700">
              {tabList.length > 1 && <Segmented options={tabList.map((t) => ({ key: t.key, label: t.label }))} value="mapa" onChange={setTab} />}
              <SearchBox value={search} onChange={setSearch} onEnter={goToNextMatch} onClear={clearSearch} className="w-64"
                result={searching ? { count: listed.length, total: hosts.length } : null} />
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-gray-300" title="Pinta cada computador por um critério; a legenda fica no canto de baixo">
                <Palette size={13} className="text-slate-400" />
                <span className="sr-only sm:not-sr-only">Cor</span>
                <select value={prefs.colorBy} onChange={(e) => setPref("colorBy", e.target.value)} aria-label="Colorir o mapa por"
                  className="field-input w-auto py-1 pl-2 pr-7 text-xs">
                  {COLOR_MODES.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                </select>
              </label>
              <button type="button" onClick={() => setSelected((s) => (s?.type === "center" ? null : { type: "center" }))}
                className={`btn-secondary px-3 py-1.5 text-xs ${selected?.type === "center" ? "!bg-brand-50 !text-brand-700 dark:!bg-brand-900/30 dark:!text-brand-300" : ""}`}>
                <Building2 size={13} /> Rede e grupos
              </button>
              <NewGroupButton count={marked.length} onClick={openNewGroup} />
              {layoutGroups.length > 0 && (
                <button type="button" onClick={() => setPref("collapsed", allCollapsed ? [] : layoutGroups.map((g) => g.id))} className="btn-secondary px-3 py-1.5 text-xs"
                  title={allCollapsed ? "Mostrar os computadores de todos os grupos" : "Mostrar só as bolhas dos grupos, com os totais"}>
                  {allCollapsed ? <ChevronsUpDown size={13} /> : <ChevronsDownUp size={13} />} {allCollapsed ? "Expandir grupos" : "Recolher grupos"}
                </button>
              )}
              <RelayoutButton onConfirm={relayout} />
              <FullscreenButton on={full} onToggle={toggleFull} />
              <button type="button" onClick={() => { setPref("tv", true); setSelected(null); setMarked([]); }} className="btn-secondary px-3 py-1.5 text-xs"
                title="Esconde as barras e mostra o placar: bom para deixar numa TV. Atualiza sozinho.">
                <Tv size={13} /> Modo TV
              </button>
              <FilterBar filters={filters} onChange={setFilters} counts={counts} groups={groups} className="w-full border-t border-slate-100 pt-2 dark:border-gray-800" />
            </Overlay>
            <Overlay className="!static pointer-events-auto rounded-xl bg-white/95 px-2 py-1.5 shadow-lg ring-1 ring-slate-200 dark:bg-gray-900/95 dark:ring-gray-700">
              {sync}
            </Overlay>
          </div>
        )}

        {selectedHost && positions[selectedHost.id] && !hostHidden && (
          <FloatingCard
            label={`Detalhes de ${selectedHost.hostname}`}
            resetKey={selectedHost.id}
            container={size}
            offset={(NODE_HALF.w + 12) * shownView.k}
            anchor={{ x: positions[selectedHost.id].x * shownView.k + shownView.x, y: positions[selectedHost.id].y * shownView.k + shownView.y }}
          >
            {hostDetails}
          </FloatingCard>
        )}
        {groupForm && <FloatingCard label="Grupo" container={size}>{groupForm}</FloatingCard>}
        {networkForm && <FloatingCard label="Rede" container={size}>{networkForm}</FloatingCard>}
        {selectedSwitch && (
          <FloatingCard label={`Switch ${selectedSwitch.name}`} resetKey={selectedSwitch.id} container={size}>
            <SwitchDetails sw={selectedSwitch} hosts={hosts} onPick={pickHost} onClose={() => setSelected(null)} />
          </FloatingCard>
        )}
        {selected?.type === "center" && (
          <FloatingCard label={center.name} container={size}>
            <CenterDetails center={center} hosts={hosts} signals={signals} onPick={pickHost} onClose={() => setSelected(null)}>{groupList}</CenterDetails>
          </FloatingCard>
        )}
      </NetworkMap>
      {userModal}
    </div>
  );
}
