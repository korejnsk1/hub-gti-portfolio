import { Link, useLocation, useNavigate } from "react-router-dom";
import { Fragment, useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useSocketConnected } from "../context/SocketContext";
import NotificationBell from "../features/notifications/NotificationBell";
import NotificationPanel from "../features/notifications/NotificationPanel";
import { api } from "../lib/api";
import {
  LayoutDashboard, BarChart2, LogOut, Users, Crown, Sun, Moon, Building2,
  ChevronDown, ChevronsLeft, ChevronsRight, UserCircle, Ticket, KeyRound,
  ClipboardList, Settings, Tag, Shield, Package, SlidersHorizontal, Monitor,
  Settings2, Search, X, Calendar, Menu, Store, Lock, Palette, LifeBuoy, GitBranch, Flag, Timer, Network, LayoutGrid, Snowflake,
} from "lucide-react";
import QuickSearch from "./QuickSearch";
import { SECTORS_CHANGED, homePath, sectorPath } from "../features/sector/sectorUtils";
import { sectorIcon } from "../features/sector/sectorIcons";
import { useHostsModule } from "../features/hosts/hostsModule";
import { useSeason } from "../features/seasonal/useSeason";
import { SeasonLights, SeasonSnow } from "../features/seasonal/SeasonalDecor";

// (movido de AppHeader.jsx, inalterado)
function LogoMark() {
  const [hasLogo, setHasLogo] = useState(true);
  if (hasLogo) {
    return <img src="/logo.png" alt="HUB GTI" className="h-8 w-auto shrink-0" onError={() => setHasLogo(false)} />;
  }
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white text-xs font-bold shadow-sm">
      GTI
    </span>
  );
}

function BrandName({ festive }) {
  return (
    <span className="flex flex-col leading-tight">
      <span className="text-sm font-semibold text-slate-800 dark:text-gray-100">HUB <span className="text-slate-400 dark:text-gray-500 font-normal">GTI</span></span>
      {festive && <span className="season-greeting text-[10.5px] font-medium">Boas festas</span>}
    </span>
  );
}

const ROLE_LABEL = { ADMIN: "Administrador", TECHNICIAN: "Técnico", CHEFE_SETOR: "Chefe de Setor", USER: "Usuário" };
const STAFF_ROLES      = ["TECHNICIAN", "ADMIN", "CHEFE_SETOR"];
const FULL_STAFF_ROLES = ["TECHNICIAN", "ADMIN"];

// Páginas internas de um módulo de setor (equipe, gestor e supervisão). `feature` some quando a tela
// está desligada no módulo; `manage` só aparece para o gestor.
const SECTOR_PAGES = [
  { sub: "",               label: "Painel",         icon: LayoutDashboard },
  { sub: "/calendario",    label: "Calendário",     icon: Calendar, feature: "calendar" },
  { sub: "/relatorios",    label: "Relatórios",     icon: BarChart2, feature: "reports" },
  { sub: "/materiais",     label: null,             icon: Palette },
  { sub: "/fluxo",         label: "Fluxo e status", icon: GitBranch },
  { sub: "/configuracoes", label: "Configurações",  icon: Settings2, manage: true },
];
const sectorPages = (s) => SECTOR_PAGES
  .filter((p) => (!p.feature || s?.features?.[p.feature] !== false) && (!p.manage || s?.canManage))
  .map((p) => ({ ...p, label: p.label ?? s?.catalogLabel ?? "Catálogo" }));
const sectorPageActive = (loc, base, sub) =>
  sub ? loc.pathname === `${base}${sub}` : loc.pathname === base || loc.pathname.startsWith(`${base}/solicitacao`);

// Só regras e catálogos ficam no dropdown; filas com pendência (redefinições, bloqueios) e telas de
// consulta (auditoria, setores, módulos) ficam visíveis nos grupos do menu
const CONFIG_LINKS = [
  { to: "/painel/sistema",                label: "Sistema",            icon: SlidersHorizontal },
  { to: "/painel/categorias",             label: "Categorias",         icon: Tag },
  { to: "/painel/admin/tipos-os",         label: "Tipos de OS",        icon: Settings2 },
  { to: "/painel/sla",                    label: "SLA",                icon: Timer },
  { to: "/painel/flags",                  label: "Flags",              icon: Flag },
  { to: "/painel/admin/catalogo-ativos",  label: "Catálogo de ativos", icon: Store },
];

const isActive       = (loc, path)         => loc.pathname === path;
const isActiveSearch = (loc, path, search) => loc.pathname === path && loc.search.includes(search);

// ── Item de nav reutilizável (desktop expandido/colapsado + drawer mobile) ────
// Módulo ainda em rascunho: só quem o monta vê o atalho, com este selo
function DraftTag({ active }) {
  return <span className={`shrink-0 rounded-full px-1.5 py-px text-[9.5px] font-semibold uppercase tracking-wide ${active ? "bg-white/20 text-white" : "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"}`}>Rascunho</span>;
}

function NavItem({ to, active, expanded, icon: Icon, label, badge, badgeColor = "red", tag, onNavigate }) {
  return (
    <Link
      to={to}
      onClick={onNavigate}
      title={!expanded ? label : undefined}
      className={`relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${expanded ? "" : "justify-center"} ${
        active
          ? "bg-brand-600 text-white"
          : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-gray-400 dark:hover:text-gray-100 dark:hover:bg-white/10"
      }`}
    >
      <Icon size={18} className="shrink-0" />
      {expanded && <span className="flex-1 truncate">{label}</span>}
      {tag && expanded && <DraftTag active={active} />}
      {expanded && <CountPill n={badge} color={badgeColor} />}
      {badge > 0 && !expanded && (
        <span className={`absolute top-1.5 right-1.5 h-2 w-2 rounded-full ${badgeColor === "amber" ? "bg-amber-500" : "bg-red-500 animate-pulse"}`} />
      )}
    </Link>
  );
}

function CountPill({ n, color = "red" }) {
  if (!(n > 0)) return null;
  return (
    <span className={`flex h-5 min-w-[1.25rem] items-center justify-center rounded-full text-white text-[10px] font-bold px-1 ${color === "amber" ? "bg-amber-500" : "bg-red-500 animate-pulse"}`}>
      {n > 99 ? "99+" : n}
    </span>
  );
}

// Some do menu com o módulo desligado em Sistema › Zabbix / AD
function HostsNavItem({ active, expanded, onNavigate }) {
  const { enabled } = useHostsModule();
  if (!enabled) return null;
  return <NavItem to="/painel/monitoramento" active={active} expanded={expanded} icon={Network} label="Monitoramento" onNavigate={onNavigate} />;
}

// ── Conteúdo de navegação compartilhado (desktop aside + drawer mobile) ───────
function SidebarNavContent({
  expanded, onNavigate, onToggleCollapse,
  isStaff, isFullStaff, isAdmin, sectors, user,
  osOpenCount, resetCount, blockCount,
}) {
  const loc = useLocation();
  const [configOpen, setConfigOpen] = useState(false);

  const configActive = CONFIG_LINKS.some((l) => isActive(loc, l.to));

  useEffect(() => { if (configActive) setConfigOpen(true); }, [configActive]);

  const subLinkCls = (active) =>
    `flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition ${
      active
        ? "bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-400 font-medium"
        : "text-slate-600 dark:text-gray-400 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-gray-100"
    }`;

  // Quem atende, gerencia ou supervisiona o módulo vê as páginas internas dele abaixo do atalho,
  // enquanto estiver dentro do módulo
  const canViewSectorPages = (s) => s.isMember || s.canManage || isAdmin;
  const sectorSubLinks = (s) => {
    const base = sectorPath(s.code);
    if (!expanded || !canViewSectorPages(s) || !loc.pathname.startsWith(base)) return null;
    return (
      <div className="mt-0.5 ml-4 pl-3 border-l border-slate-200 dark:border-white/10 space-y-0.5">
        {sectorPages(s).map(({ sub, label, icon: Icon }) => (
          <Link key={sub} to={`${base}${sub}`} onClick={onNavigate} className={subLinkCls(sectorPageActive(loc, base, sub))}>
            <Icon size={14} /> {label}
          </Link>
        ))}
      </div>
    );
  };

  const groupLabel = (text, top) => expanded && (
    <div className={`flex items-center gap-1.5 px-3 pb-1 ${top ? "pt-0.5" : "pt-0"} text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-gray-500`}>{text}</div>
  );
  const divider = <div className="my-2 border-t border-slate-200 dark:border-white/10" />;
  const collapsedRule = <div className="mx-1 my-2 border-t border-slate-200 dark:border-white/10" />;
  // Recolhido, o rótulo do grupo vira um traço para os grupos continuarem separados
  const section = (text, first) => expanded
    ? <div className={`px-3 pb-1 ${first ? "pt-1" : "pt-4"} text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-gray-500`}>{text}</div>
    : !first && collapsedRule;

  // Quem é de um módulo (lotado nele ou da equipe) vê as telas dele no topo, como itens próprios, e
  // à parte os pedidos que fez à GTI e aos outros módulos — nesses, só as próprias solicitações
  const teamModules = user?.role === "SECTOR_STAFF"
    ? [sectors.find((s) => s.code === user.sector) ?? { code: user.sector, name: user.sectorInfo?.name ?? user.sector }, ...sectors.filter((s) => s.code !== user.sector && canViewSectorPages(s))]
    : !isStaff ? sectors.filter(canViewSectorPages) : [];
  const requestModules = sectors.filter((s) => !teamModules.some((t) => t.code === s.code));
  const moduleSection = (m, first) => {
    const base = sectorPath(m.code);
    return (
      <div key={m.code} aria-label={m.name} role="group" className="space-y-0.5">
        {!first && divider}
        {groupLabel(<>{m.name}{m.published === false && <DraftTag />}</>, first)}
        {sectorPages(m).map(({ sub, label, icon }) => (
          <NavItem key={sub} to={`${base}${sub}`} active={sectorPageActive(loc, base, sub)} expanded={expanded} icon={icon} label={label} onNavigate={onNavigate} />
        ))}
      </div>
    );
  };
  const requestLinks = (gtiLabel, gtiIcon) => (
    <>
      <NavItem to="/meus-chamados" active={isActive(loc, "/meus-chamados")} expanded={expanded} icon={gtiIcon} label={gtiLabel} onNavigate={onNavigate} />
      {requestModules.map((s) => (
        <NavItem key={s.code} to={sectorPath(s.code)} active={loc.pathname.startsWith(sectorPath(s.code))} expanded={expanded}
          icon={sectorIcon(s.icon)} label={s.name} tag={s.published === false} onNavigate={onNavigate} />
      ))}
    </>
  );

  // Lotado num módulo (ex: ASCOM): nada da GTI além dos próprios chamados de suporte
  if (user?.role === "SECTOR_STAFF") {
    return (
      <nav className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-3 space-y-0.5">
        {teamModules.map((m, i) => moduleSection(m, i === 0))}
        {divider}
        {groupLabel("Minhas solicitações")}
        {requestLinks("Suporte GTI", LifeBuoy)}
      </nav>
    );
  }

  return (
    <nav className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-3 space-y-0.5">
      {/* Usuário da equipe de um módulo: as telas do módulo no topo e, à parte, as próprias solicitações */}
      {teamModules.length > 0 && (
        <>
          {teamModules.map((m, i) => moduleSection(m, i === 0))}
          {divider}
          {groupLabel("Minhas solicitações")}
          {requestLinks("GTI", Ticket)}
          <div className="my-1.5 border-t border-slate-200 dark:border-white/10" />
        </>
      )}

      {/* Usuário comum: "Solicitações", um item por setor, um abaixo do outro, com a GTI sempre primeiro */}
      {!isStaff && teamModules.length === 0 && sectors.length > 0 && (
        <>
          {groupLabel("Solicitações", true)}
          {requestLinks("GTI", Ticket)}
          <div className="my-1.5 border-t border-slate-200 dark:border-white/10" />
        </>
      )}

      {!isStaff && sectors.length === 0 && (
        <NavItem to="/meus-chamados" active={isActive(loc, "/meus-chamados")} expanded={expanded}
          icon={Ticket} label="Meus chamados" onNavigate={onNavigate} />
      )}

      {isStaff && section("Atendimento", true)}

      {isStaff && (
        <NavItem to="/painel" active={isActive(loc, "/painel")} expanded={expanded}
          icon={LayoutDashboard} label="Painel" onNavigate={onNavigate} />
      )}

      {isFullStaff && (
        <NavItem to="/painel/os" active={loc.pathname.startsWith("/painel/os")} expanded={expanded}
          icon={ClipboardList} label="OS" badge={osOpenCount} badgeColor="amber" onNavigate={onNavigate} />
      )}

      {/* A agenda é da GTI: quem é de um módulo usa o calendário do próprio módulo, lá em cima */}
      {teamModules.length === 0 && (
        <NavItem to="/painel/calendario" active={isActive(loc, "/painel/calendario")} expanded={expanded}
          icon={Calendar} label="Calendário" onNavigate={onNavigate} />
      )}

      {isFullStaff && (
        <>
          {section("Ativos")}
          <NavItem to="/painel/ativos" active={loc.pathname.startsWith("/painel/ativos")} expanded={expanded}
            icon={Monitor} label="Parqueamento" onNavigate={onNavigate} />
          <NavItem to="/painel/inventario" active={loc.pathname.startsWith("/painel/inventario")} expanded={expanded}
            icon={Package} label="Estoque" onNavigate={onNavigate} />
          {isAdmin && <HostsNavItem active={isActive(loc, "/painel/monitoramento")} expanded={expanded} onNavigate={onNavigate} />}
        </>
      )}

      {isFullStaff && (
        <>
          {section("Gestão")}
          <NavItem to="/painel/relatorios" active={isActive(loc, "/painel/relatorios")} expanded={expanded}
            icon={BarChart2} label="Relatórios" onNavigate={onNavigate} />
          {isAdmin && (
            <>
              {/* Recolhido, as pendências de acesso viram o ponto do item Usuários */}
              <NavItem to="/painel/usuarios"
                active={isActive(loc, "/painel/usuarios") && (!expanded || (!loc.search.includes("tab=resets") && !loc.search.includes("tab=bloqueios")))}
                expanded={expanded} icon={Users} label="Usuários" badge={expanded ? 0 : resetCount + blockCount} onNavigate={onNavigate} />
              {expanded && (
                <div className="mt-0.5 ml-4 pl-3 border-l border-slate-200 dark:border-white/10 space-y-0.5">
                  <Link to="/painel/usuarios?tab=resets" onClick={onNavigate} className={subLinkCls(isActiveSearch(loc, "/painel/usuarios", "tab=resets"))}>
                    <KeyRound size={14} />
                    <span className="flex-1">Redefinições</span>
                    <CountPill n={resetCount} />
                  </Link>
                  <Link to="/painel/usuarios?tab=bloqueios" onClick={onNavigate} className={subLinkCls(isActiveSearch(loc, "/painel/usuarios", "tab=bloqueios"))}>
                    <Lock size={14} />
                    <span className="flex-1">Bloqueios</span>
                    <CountPill n={blockCount} />
                  </Link>
                </div>
              )}
              <NavItem to="/painel/setores" active={isActive(loc, "/painel/setores")} expanded={expanded}
                icon={Building2} label="Setores" onNavigate={onNavigate} />
              <NavItem to="/painel/auditoria" active={isActive(loc, "/painel/auditoria")} expanded={expanded}
                icon={Shield} label="Auditoria" onNavigate={onNavigate} />
            </>
          )}
        </>
      )}

      {/* Técnico e chefe atendem os módulos; o ADMIN supervisiona (somente leitura) e os gerencia */}
      {isStaff && (isAdmin || sectors.length > 0) && (
        <>
          {section("Módulos")}
          {sectors.map((s) => (
            <Fragment key={s.code}>
              <NavItem to={sectorPath(s.code)} active={loc.pathname.startsWith(sectorPath(s.code))} expanded={expanded}
                icon={sectorIcon(s.icon)} label={s.name} tag={s.published === false} onNavigate={onNavigate} />
              {sectorSubLinks(s)}
            </Fragment>
          ))}
          {isAdmin && (
            <NavItem to="/painel/modulos" active={loc.pathname.startsWith("/painel/modulos")} expanded={expanded}
              icon={LayoutGrid} label="Gerenciar módulos" onNavigate={onNavigate} />
          )}
        </>
      )}

      {isAdmin && (
        <div className={expanded ? "pt-3" : ""}>
          {!expanded && collapsedRule}
          <button
            onClick={() => {
              if (!expanded) onToggleCollapse?.();
              setConfigOpen((o) => !o);
            }}
            title={!expanded ? "Configurações" : undefined}
            aria-expanded={expanded ? configOpen : undefined}
            className={`w-full relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${expanded ? "" : "justify-center"} ${
              configActive && !(expanded && configOpen)
                ? "bg-brand-600 text-white"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-gray-400 dark:hover:text-gray-100 dark:hover:bg-white/10"
            }`}
          >
            <Settings size={18} className="shrink-0" />
            {expanded && <span className="flex-1 text-left truncate">Configurações</span>}
            {expanded && <ChevronDown size={14} className={`shrink-0 transition-transform duration-200 ${configOpen ? "rotate-180" : ""}`} />}
          </button>

          {expanded && configOpen && (
            <div className="mt-0.5 ml-4 pl-3 border-l border-slate-200 dark:border-white/10 space-y-0.5">
              {CONFIG_LINKS.map(({ to, label, icon: Icon }) => (
                <Link key={to} to={to} onClick={onNavigate} className={subLinkCls(isActive(loc, to))}>
                  <Icon size={14} /> {label}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </nav>
  );
}

// ── Busca de chamados (Ctrl+K), logo abaixo do topo ─────────────────────────────
function SidebarSearch({ expanded, onOpenSearch }) {
  return (
    <div className="px-2 pt-2">
      <button onClick={onOpenSearch} title="Buscar chamado (Ctrl+K)" aria-label="Buscar chamado"
        className={`w-full flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:border-white/10 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-gray-100 transition ${expanded ? "" : "justify-center"}`}>
        <Search size={16} className="shrink-0" />
        {expanded && <span className="flex-1 text-left">Buscar chamado</span>}
        {expanded && <kbd className="text-[10px] text-slate-400 dark:text-gray-500 border border-slate-200 dark:border-white/10 rounded px-1.5 py-0.5 font-mono">Ctrl K</kbd>}
      </button>
    </div>
  );
}

// ── Rodapé compartilhado (usuário com a conexão, sair, tema, recolher) ─────────
function SidebarFooter({ expanded, onNavigate, isStaff, season, showCollapseToggle, collapsed, onToggleCollapse }) {
  const { user, logout } = useAuth();
  const { dark, toggle } = useTheme();
  const navigate = useNavigate();
  const socketConnected = useSocketConnected();
  const isAdmin = user?.role === "ADMIN";
  const connection = socketConnected ? "Atualizações em tempo real ativas" : "Sem conexão em tempo real";
  const iconBtn = "flex items-center justify-center rounded-lg p-2 transition";
  const row = expanded ? "flex items-center gap-1" : "flex flex-col items-stretch gap-1";

  return (
    <div className="border-t border-slate-200 dark:border-white/10 p-2 space-y-1">
      <div className={row}>
        <Link to="/perfil" onClick={onNavigate} title={isStaff ? `Meu perfil · ${connection}` : "Meu perfil e configurações"}
          className={`group flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-white/10 transition ${expanded ? "" : "justify-center"}`}>
          <span className="relative shrink-0">
            <UserCircle size={18} className="text-slate-500 dark:text-gray-400" />
            {isStaff && (
              <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-navy dark:ring-gray-900 ${socketConnected ? "bg-emerald-500" : "bg-red-400"}`}>
                <span className="sr-only">{connection}</span>
              </span>
            )}
          </span>
          {expanded && (
            <div className="leading-tight min-w-0 flex-1">
              <div className="flex items-center gap-1 text-sm font-medium text-slate-800 dark:text-gray-100">
                <span className="truncate">{user?.name?.split(" ")[0]}</span>
                {isAdmin && <Crown size={11} className="text-amber-500 shrink-0" />}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-gray-400 truncate">
                {user?.role === "SECTOR_STAFF" ? (user.sectorInfo?.name ?? user.sector) : (ROLE_LABEL[user?.role] || user?.role)}
              </div>
            </div>
          )}
        </Link>
        <button
          onClick={async () => { await logout(); navigate("/login"); }}
          title="Sair" aria-label="Sair"
          className={`${iconBtn} text-slate-400 hover:bg-red-50 hover:text-red-600 dark:text-gray-500 dark:hover:bg-red-900/20 dark:hover:text-red-400`}>
          <LogOut size={16} />
        </button>
      </div>

      <div className={row}>
        <button onClick={toggle} title={dark ? "Modo claro" : "Modo escuro"} aria-label={dark ? "Modo claro" : "Modo escuro"}
          className={`flex flex-1 items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-gray-100 transition ${expanded ? "" : "justify-center"}`}>
          {dark ? <Sun size={16} className="shrink-0" /> : <Moon size={16} className="shrink-0" />}
          {expanded && <span>{dark ? "Modo claro" : "Modo escuro"}</span>}
        </button>
        {/* Só aparece na época do tema; cada pessoa pode desligar os enfeites */}
        {season.season && (
          <button onClick={season.toggle} aria-pressed={season.on}
            title={`${season.season.label}: ${season.on ? "ligado (clique para desligar)" : "desligado (clique para ligar)"}`}
            aria-label={season.season.label}
            className={`${iconBtn} ${season.on ? "season-greeting hover:bg-white/10" : "text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-gray-500 dark:hover:bg-white/10 dark:hover:text-gray-200"}`}>
            <Snowflake size={16} />
          </button>
        )}
        {showCollapseToggle && (
          <button onClick={onToggleCollapse} title={collapsed ? "Expandir menu" : "Recolher menu"} aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            className={`${iconBtn} text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-gray-500 dark:hover:bg-white/10 dark:hover:text-gray-200`}>
            {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
          </button>
        )}
      </div>
    </div>
  );
}

// ── Componente principal ────────────────────────────────────────────────────
export default function AppSidebar({ collapsed, onToggleCollapse }) {
  const { user } = useAuth();
  const loc = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [resetCount, setResetCount] = useState(0);
  const [blockCount, setBlockCount] = useState(0);
  const [osOpenCount, setOsOpenCount] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [sectors, setSectors] = useState([]);

  const isStaff     = STAFF_ROLES.includes(user?.role);
  const isFullStaff = FULL_STAFF_ROLES.includes(user?.role);
  const isAdmin     = user?.role === "ADMIN";
  const season = useSeason();
  const xmas = season.on && season.season.id === "natal";

  // Clicar no logo várias vezes rápido (ex: duplo clique) dispara navegações repetidas
  // pro mesmo destino em sequência — sem efeito visível na maioria das vezes, mas às
  // vezes um clique "extra" chega no meio da resolução de um redirect antigo (ex: da
  // rota pública "/" pra "/painel" logo após o login) e acaba levando pra rota errada.
  // Vira no-op se já estamos no destino, eliminando essa janela de corrida.
  const logoTarget = user ? homePath(user) : "/";
  function handleLogoClick(e) {
    if (loc.pathname === logoTarget) e.preventDefault();
  }

  // Módulos de setor ativos (ASCOM...) — viram atalhos no menu de quem pode abri-los (para quem é
  // lotado num módulo, trazem as telas ligadas e o nome do catálogo). A tela de configuração avisa
  // pelo evento SECTORS_CHANGED quando algo muda.
  useEffect(() => {
    if (!user || user.mustChangePassword) { setSectors([]); return; }
    const load = () => api.get("/sectors").then((r) => setSectors(r.data)).catch(() => {});
    load();
    window.addEventListener(SECTORS_CHANGED, load);
    return () => window.removeEventListener(SECTORS_CHANGED, load);
  }, [user?.id, user?.role, user?.mustChangePassword]);

  // ── polling (idêntico ao AppHeader original, ficam só aqui — nunca em SidebarNavContent) ──
  useEffect(() => {
    if (!isAdmin) return;
    const fetchCounts = () => {
      api.get("/password-reset-requests").then((r) => setResetCount(r.data.length)).catch(() => {});
      api.get("/admin/login-blocks").then((r) => setBlockCount(r.data.length)).catch(() => {});
    };
    fetchCounts();
    const t = setInterval(fetchCounts, 30000);
    return () => clearInterval(t);
  }, [isAdmin]);

  useEffect(() => {
    if (!isFullStaff) return;
    const fetchOsCount = () => api.get("/work-orders/count?status=ABERTA,EM_ANDAMENTO").then((r) => setOsOpenCount(r.data.count)).catch(() => {});
    fetchOsCount();
    const t = setInterval(fetchOsCount, 30000);
    return () => clearInterval(t);
  }, [isFullStaff]);

  // ── Ctrl+K + busca debounced (idêntico ao original) ──
  useEffect(() => {
    if (!isFullStaff) return;
    function handleKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") { e.preventDefault(); setSearchOpen((o) => !o); }
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [isFullStaff]);

  const navProps = { isStaff, isFullStaff, isAdmin, sectors, user, osOpenCount, resetCount, blockCount };
  const footerProps = { isStaff, season };
  const openSearch = () => setSearchOpen(true);

  return (
    <>
      {/* ── Desktop: aside fixo ── */}
      <aside className={`hidden md:flex flex-col fixed left-0 top-0 h-screen z-30 dark bg-navy dark:bg-gray-900 border-r border-navy-line dark:border-gray-800 transition-[width] duration-200 ${collapsed ? "w-16" : "w-64"} app-sidebar`}>
        {xmas && <SeasonSnow />}
        <div className={`flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 dark:border-white/10 ${collapsed ? "justify-center px-0" : "px-4"}`}>
          <Link to={logoTarget} onClick={handleLogoClick} className="flex min-w-0 items-center gap-2">
            <LogoMark />
            {!collapsed && <BrandName festive={xmas} />}
          </Link>
          {!collapsed && <NotificationBell className="ml-auto" />}
        </div>
        {collapsed && <div className="flex justify-center border-b border-slate-200 py-1.5 dark:border-white/10"><NotificationBell /></div>}
        {xmas && <SeasonLights compact={collapsed} />}

        {isFullStaff && <SidebarSearch expanded={!collapsed} onOpenSearch={openSearch} />}

        <SidebarNavContent expanded={!collapsed} onToggleCollapse={onToggleCollapse} {...navProps} />

        <SidebarFooter expanded={!collapsed} showCollapseToggle collapsed={collapsed} onToggleCollapse={onToggleCollapse} {...footerProps} />
      </aside>

      {/* ── Mobile: barra superior sticky ── */}
      <div className={`md:hidden sticky top-0 z-30 h-14 flex items-center gap-3 px-4 dark bg-navy dark:bg-gray-900 border-b border-navy-line dark:border-gray-800 app-sidebar`}>
        <button onClick={() => setMobileOpen(true)} aria-label="Abrir menu" className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-white/10">
          <Menu size={20} />
        </button>
        <Link to={logoTarget} onClick={handleLogoClick} className="flex items-center gap-2">
          <LogoMark />
          <BrandName festive={xmas} />
        </Link>
        <NotificationBell className="ml-auto" />
      </div>

      {/* ── Mobile: backdrop + drawer (sempre montados, animam via classes) ── */}
      <div
        className={`fixed inset-0 z-40 md:hidden bg-black/40 transition-opacity duration-200 ${mobileOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"}`}
        onClick={() => setMobileOpen(false)}
      />
      <aside className={`fixed left-0 top-0 h-full w-72 z-40 md:hidden dark bg-navy dark:bg-gray-900 shadow-2xl border-r border-navy-line dark:border-gray-800 flex flex-col transition-transform duration-200 ease-out ${mobileOpen ? "translate-x-0" : "-translate-x-full"} app-sidebar`}>
        {xmas && <SeasonSnow />}
        <div className="flex items-center justify-between gap-2 h-14 px-4 border-b border-slate-200 dark:border-white/10 shrink-0">
          <div className="flex items-center gap-2"><LogoMark /><BrandName festive={xmas} /></div>
          <button onClick={() => setMobileOpen(false)} aria-label="Fechar menu" className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-white/10">
            <X size={18} />
          </button>
        </div>

        {xmas && <SeasonLights />}

        {isFullStaff && <SidebarSearch expanded onOpenSearch={() => { setMobileOpen(false); openSearch(); }} />}

        <SidebarNavContent expanded onNavigate={() => setMobileOpen(false)} {...navProps} />

        <SidebarFooter expanded onNavigate={() => setMobileOpen(false)} {...footerProps} />
      </aside>

      <NotificationPanel />

      {/* ── Busca global (Ctrl+K) ── */}
      {isFullStaff && searchOpen && <QuickSearch onClose={() => setSearchOpen(false)} />}
    </>
  );
}
