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
  Settings2, Search, X, Calendar, Menu, Store, Lock, Megaphone, Palette, LifeBuoy, GitBranch, Flag, Timer, Network,
} from "lucide-react";
import QuickSearch from "./QuickSearch";
import { SECTORS_CHANGED, homePath, sectorPath } from "../features/sector/sectorUtils";
import { sectorIcon } from "../features/sector/sectorIcons";
import { useHostsModule } from "../features/hosts/hostsModule";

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

const isActive       = (loc, path)         => loc.pathname === path;
const isActiveSearch = (loc, path, search) => loc.pathname === path && loc.search.includes(search);

function SectorGlyph({ name, size }) {
  const Icon = sectorIcon(name);
  return <Icon size={size} />;
}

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
      {badge > 0 && expanded && (
        <span className={`flex h-5 min-w-[1.25rem] items-center justify-center rounded-full text-white text-[10px] font-bold px-1 ${badgeColor === "amber" ? "bg-amber-500" : "bg-red-500 animate-pulse"}`}>
          {badge > 99 ? "99+" : badge}
        </span>
      )}
      {badge > 0 && !expanded && (
        <span className={`absolute top-1.5 right-1.5 h-2 w-2 rounded-full ${badgeColor === "amber" ? "bg-amber-500" : "bg-red-500 animate-pulse"}`} />
      )}
    </Link>
  );
}

// Some do menu com o módulo desligado em Sistema › Zabbix / AD
function HostsNavItem({ active, expanded, onNavigate }) {
  const { enabled } = useHostsModule();
  if (!enabled) return null;
  return <NavItem to="/painel/hosts" active={active} expanded={expanded} icon={Network} label="Hosts" onNavigate={onNavigate} />;
}

// ── Conteúdo de navegação compartilhado (desktop aside + drawer mobile) ───────
function SidebarNavContent({
  expanded, onNavigate, onToggleCollapse,
  isStaff, isFullStaff, isAdmin, sectors, user,
  osOpenCount, resetCount, blockCount,
}) {
  const loc = useLocation();
  const [configOpen, setConfigOpen] = useState(false);
  const [supervisionOpen, setSupervisionOpen] = useState(false);
  const supervisionActive = loc.pathname.startsWith("/setor");
  useEffect(() => { if (supervisionActive) setSupervisionOpen(true); }, [supervisionActive]);

  const configActive =
    isActive(loc, "/painel/setores") || isActive(loc, "/painel/categorias") || isActive(loc, "/painel/modulos") ||
    isActive(loc, "/painel/auditoria") || isActive(loc, "/painel/sistema") ||
    isActiveSearch(loc, "/painel/usuarios", "tab=resets") || isActiveSearch(loc, "/painel/usuarios", "tab=bloqueios") ||
    isActive(loc, "/painel/admin/tipos-os") || isActive(loc, "/painel/admin/catalogo-ativos") || isActive(loc, "/painel/flags") || isActive(loc, "/painel/sla");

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

      {isStaff && (
        <NavItem to="/painel" active={isActive(loc, "/painel")} expanded={expanded}
          icon={LayoutDashboard} label="Painel" onNavigate={onNavigate} />
      )}

      {/* A agenda é da GTI: quem é de um módulo usa o calendário do próprio módulo, lá em cima */}
      {teamModules.length === 0 && (
        <NavItem to="/painel/calendario" active={isActive(loc, "/painel/calendario")} expanded={expanded}
          icon={Calendar} label="Calendário" badge={0} onNavigate={onNavigate} />
      )}

      {isFullStaff && (
        <NavItem to="/painel/relatorios" active={isActive(loc, "/painel/relatorios")} expanded={expanded}
          icon={BarChart2} label="Relatórios" badge={0} onNavigate={onNavigate} />
      )}

      {isFullStaff && (
        <NavItem to="/painel/os" active={loc.pathname.startsWith("/painel/os")} expanded={expanded}
          icon={ClipboardList} label="OS" badge={osOpenCount} badgeColor="amber" onNavigate={onNavigate} />
      )}

      {isFullStaff && (
        <NavItem to="/painel/ativos" active={loc.pathname.startsWith("/painel/ativos")} expanded={expanded}
          icon={Monitor} label="Parqueamento" badge={0} onNavigate={onNavigate} />
      )}

      {isFullStaff && (
        <NavItem
          to="/painel/inventario"
          active={loc.pathname.startsWith("/painel/inventario")}
          expanded={expanded} icon={Package} label="Estoque"
          onNavigate={onNavigate}
        />
      )}

      {isStaff && !isAdmin && sectors.length > 0 && (
        <>
          {expanded && <div className="px-3 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-gray-500">Setores</div>}
          {!expanded && <div className="my-1 border-t border-slate-200 dark:border-white/10" />}
          {sectors.map((s) => (
            <Fragment key={s.code}>
              <NavItem to={sectorPath(s.code)} active={loc.pathname.startsWith(sectorPath(s.code))} expanded={expanded}
                icon={sectorIcon(s.icon)} label={s.name} tag={s.published === false} onNavigate={onNavigate} />
              {sectorSubLinks(s)}
            </Fragment>
          ))}
        </>
      )}

      {isAdmin && (
        <HostsNavItem active={isActive(loc, "/painel/hosts")} expanded={expanded} onNavigate={onNavigate} />
      )}

      {isAdmin && (
        <NavItem to="/painel/usuarios" active={isActive(loc, "/painel/usuarios") && !loc.search.includes("tab=resets")}
          expanded={expanded} icon={Users} label="Usuários" badge={0} onNavigate={onNavigate} />
      )}

      {isAdmin && (
        <div>
          <button
            onClick={() => {
              if (!expanded) onToggleCollapse?.();
              setConfigOpen((o) => !o);
            }}
            title={!expanded ? "Config" : undefined}
            className={`w-full relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${expanded ? "" : "justify-center"} ${
              configActive
                ? "bg-brand-600 text-white"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-gray-400 dark:hover:text-gray-100 dark:hover:bg-white/10"
            }`}
          >
            <Settings size={18} className="shrink-0" />
            {expanded && <span className="flex-1 text-left truncate">Config</span>}
            {expanded && <ChevronDown size={14} className={`shrink-0 transition-transform duration-200 ${configOpen ? "rotate-180" : ""}`} />}
            {!expanded && (resetCount > 0 || blockCount > 0) && (
              <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-red-500 animate-pulse" />
            )}
          </button>

          {expanded && configOpen && (
            <div className="mt-0.5 ml-4 pl-3 border-l border-slate-200 dark:border-white/10 space-y-0.5">
              <Link to="/painel/sistema" onClick={onNavigate} className={subLinkCls(isActive(loc, "/painel/sistema"))}>
                <SlidersHorizontal size={14} /> Sistema
              </Link>
              <Link to="/painel/setores" onClick={onNavigate} className={subLinkCls(isActive(loc, "/painel/setores"))}>
                <Building2 size={14} /> Setores
              </Link>
              <Link to="/painel/modulos" onClick={onNavigate} className={subLinkCls(isActive(loc, "/painel/modulos"))}>
                <Megaphone size={14} /> Módulos
              </Link>
              <Link to="/painel/categorias" onClick={onNavigate} className={subLinkCls(isActive(loc, "/painel/categorias"))}>
                <Tag size={14} /> Categorias
              </Link>
              <Link to="/painel/admin/tipos-os" onClick={onNavigate} className={subLinkCls(isActive(loc, "/painel/admin/tipos-os"))}>
                <Settings2 size={14} /> Tipos de OS
              </Link>
              <Link to="/painel/sla" onClick={onNavigate} className={subLinkCls(isActive(loc, "/painel/sla"))}>
                <Timer size={14} /> SLA
              </Link>
              <Link to="/painel/flags" onClick={onNavigate} className={subLinkCls(isActive(loc, "/painel/flags"))}>
                <Flag size={14} /> Flags
              </Link>
              <Link to="/painel/admin/catalogo-ativos" onClick={onNavigate} className={subLinkCls(isActive(loc, "/painel/admin/catalogo-ativos"))}>
                <Store size={14} /> Catálogo de Ativos
              </Link>
              <Link to="/painel/usuarios?tab=resets" onClick={onNavigate} className={subLinkCls(isActiveSearch(loc, "/painel/usuarios", "tab=resets"))}>
                <KeyRound size={14} />
                <span className="flex-1">Redefinições</span>
                {resetCount > 0 && (
                  <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold px-1">
                    {resetCount > 9 ? "9+" : resetCount}
                  </span>
                )}
              </Link>
              <Link to="/painel/usuarios?tab=bloqueios" onClick={onNavigate} className={subLinkCls(isActiveSearch(loc, "/painel/usuarios", "tab=bloqueios"))}>
                <Lock size={14} />
                <span className="flex-1">Bloqueios</span>
                {blockCount > 0 && (
                  <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold px-1">
                    {blockCount > 9 ? "9+" : blockCount}
                  </span>
                )}
              </Link>
              <Link to="/painel/auditoria" onClick={onNavigate} className={subLinkCls(isActive(loc, "/painel/auditoria"))}>
                <Shield size={14} /> Auditoria
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Admin: supervisão dos módulos de setor (somente leitura), no fim do menu */}
      {isAdmin && sectors.length > 0 && (
        <div>
          <button
            onClick={() => {
              if (!expanded) onToggleCollapse?.();
              setSupervisionOpen((o) => !o);
            }}
            title={!expanded ? "Supervisão" : undefined}
            className={`w-full relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${expanded ? "" : "justify-center"} ${
              supervisionActive
                ? "bg-brand-600 text-white"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-gray-400 dark:hover:text-gray-100 dark:hover:bg-white/10"
            }`}
          >
            <Megaphone size={18} className="shrink-0" />
            {expanded && <span className="flex-1 text-left truncate">Supervisão</span>}
            {expanded && <ChevronDown size={14} className={`shrink-0 transition-transform duration-200 ${supervisionOpen ? "rotate-180" : ""}`} />}
          </button>

          {expanded && supervisionOpen && (
            <div className="mt-0.5 ml-4 pl-3 border-l border-slate-200 dark:border-white/10 space-y-0.5">
              {sectors.map((s) => (
                <Fragment key={s.code}>
                  <Link to={sectorPath(s.code)} onClick={onNavigate} className={subLinkCls(loc.pathname.startsWith(sectorPath(s.code)))}>
                    <SectorGlyph name={s.icon} size={14} /> <span className="flex-1 truncate">{s.name}</span>{s.published === false && <DraftTag />}
                  </Link>
                  {sectorSubLinks(s)}
                </Fragment>
              ))}
            </div>
          )}
        </div>
      )}
    </nav>
  );
}

// ── Rodapé compartilhado (tema, conexão, usuário, sair) ────────────────────────
function SidebarFooter({ expanded, onNavigate, isStaff, isFullStaff, onOpenSearch, showCollapseToggle, collapsed, onToggleCollapse }) {
  const { user, logout } = useAuth();
  const { dark, toggle } = useTheme();
  const navigate = useNavigate();
  const socketConnected = useSocketConnected();
  const isAdmin = user?.role === "ADMIN";

  return (
    <div className="border-t border-slate-200 dark:border-white/10 p-2 space-y-1">
      {isStaff && (
        <div className={`flex items-center gap-2 px-3 py-1.5 ${expanded ? "" : "justify-center"}`} title={socketConnected ? "Atualizações em tempo real ativas" : "Sem conexão em tempo real"}>
          <span className={`h-2 w-2 rounded-full shrink-0 ${socketConnected ? "bg-emerald-500 shadow-[0_0_4px_rgba(16,185,129,0.6)]" : "bg-red-400"}`} />
          {expanded && <span className="text-[11px] text-slate-400 dark:text-gray-500">{socketConnected ? "Online" : "Offline"}</span>}
        </div>
      )}

      {isFullStaff && (
        <button onClick={onOpenSearch} title="Buscar chamado (Ctrl+K)"
          className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-white/10 transition ${expanded ? "" : "justify-center"}`}>
          <Search size={16} className="shrink-0" />
          {expanded && <span className="flex-1 text-left">Buscar</span>}
          {expanded && <kbd className="text-[10px] text-slate-400 dark:text-gray-500 border border-slate-200 dark:border-white/10 rounded px-1.5 py-0.5 font-mono">Ctrl K</kbd>}
        </button>
      )}

      <button onClick={toggle} title={dark ? "Modo claro" : "Modo escuro"}
        className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-white/10 transition ${expanded ? "" : "justify-center"}`}>
        {dark ? <Sun size={16} className="shrink-0" /> : <Moon size={16} className="shrink-0" />}
        {expanded && <span>{dark ? "Modo claro" : "Modo escuro"}</span>}
      </button>

      <Link to="/perfil" onClick={onNavigate} title="Meu perfil e configurações"
        className={`group flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-white/10 transition ${expanded ? "" : "justify-center"}`}>
        <UserCircle size={16} className="text-slate-500 dark:text-gray-400 shrink-0" />
        {expanded && (
          <>
            <div className="leading-tight min-w-0 flex-1">
              <div className="flex items-center gap-1 text-sm font-medium text-slate-800 dark:text-gray-100">
                <span className="truncate">{user?.name?.split(" ")[0]}</span>
                {isAdmin && <Crown size={11} className="text-amber-500 shrink-0" />}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-gray-400 truncate">
                {user?.role === "SECTOR_STAFF" ? (user.sectorInfo?.name ?? user.sector) : (ROLE_LABEL[user?.role] || user?.role)}
              </div>
            </div>
            <Settings
              size={15}
              className="shrink-0 text-slate-400 dark:text-gray-500 group-hover:text-slate-700 dark:group-hover:text-gray-200 group-hover:rotate-45 transition duration-300"
            />
          </>
        )}
      </Link>

      <button
        onClick={async () => { await logout(); navigate("/login"); }}
        className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition ${expanded ? "" : "justify-center"}`}>
        <LogOut size={16} className="shrink-0" />
        {expanded && <span>Sair</span>}
      </button>

      {showCollapseToggle && (
        <button onClick={onToggleCollapse} title={collapsed ? "Expandir" : "Recolher"}
          className="w-full flex items-center justify-center rounded-lg px-3 py-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-gray-500 dark:hover:bg-white/10 dark:hover:text-gray-200 transition">
          {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
        </button>
      )}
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
  const footerProps = { isStaff, isFullStaff, onOpenSearch: () => setSearchOpen(true) };

  return (
    <>
      {/* ── Desktop: aside fixo ── */}
      <aside className={`hidden md:flex flex-col fixed left-0 top-0 h-screen z-30 dark bg-navy dark:bg-gray-900 border-r border-navy-line dark:border-gray-800 transition-[width] duration-200 ${collapsed ? "w-16" : "w-64"}`}>
        <div className={`flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 dark:border-white/10 ${collapsed ? "justify-center px-0" : "px-4"}`}>
          <Link to={logoTarget} onClick={handleLogoClick} className="flex min-w-0 items-center gap-2">
            <LogoMark />
            {!collapsed && <span className="text-sm font-semibold text-slate-800 dark:text-gray-100">HUB <span className="text-slate-400 dark:text-gray-500 font-normal">GTI</span></span>}
          </Link>
          {!collapsed && <NotificationBell className="ml-auto" />}
        </div>
        {collapsed && <div className="flex justify-center border-b border-slate-200 py-1.5 dark:border-white/10"><NotificationBell /></div>}

        <SidebarNavContent expanded={!collapsed} onToggleCollapse={onToggleCollapse} {...navProps} />

        <SidebarFooter expanded={!collapsed} showCollapseToggle collapsed={collapsed} onToggleCollapse={onToggleCollapse} {...footerProps} />
      </aside>

      {/* ── Mobile: barra superior sticky ── */}
      <div className="md:hidden sticky top-0 z-30 h-14 flex items-center gap-3 px-4 dark bg-navy dark:bg-gray-900 border-b border-navy-line dark:border-gray-800">
        <button onClick={() => setMobileOpen(true)} aria-label="Abrir menu" className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-white/10">
          <Menu size={20} />
        </button>
        <Link to={logoTarget} onClick={handleLogoClick} className="flex items-center gap-2">
          <LogoMark />
          <span className="text-sm font-semibold text-slate-800 dark:text-gray-100">HUB <span className="text-slate-400 dark:text-gray-500 font-normal">GTI</span></span>
        </Link>
        <NotificationBell className="ml-auto" />
      </div>

      {/* ── Mobile: backdrop + drawer (sempre montados, animam via classes) ── */}
      <div
        className={`fixed inset-0 z-40 md:hidden bg-black/40 transition-opacity duration-200 ${mobileOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"}`}
        onClick={() => setMobileOpen(false)}
      />
      <aside className={`fixed left-0 top-0 h-full w-72 z-40 md:hidden dark bg-navy dark:bg-gray-900 shadow-2xl border-r border-navy-line dark:border-gray-800 flex flex-col transition-transform duration-200 ease-out ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex items-center justify-between gap-2 h-14 px-4 border-b border-slate-200 dark:border-white/10 shrink-0">
          <div className="flex items-center gap-2"><LogoMark /><span className="text-sm font-semibold text-slate-800 dark:text-gray-100">HUB <span className="text-slate-400 dark:text-gray-500 font-normal">GTI</span></span></div>
          <button onClick={() => setMobileOpen(false)} aria-label="Fechar menu" className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-white/10">
            <X size={18} />
          </button>
        </div>

        <SidebarNavContent expanded onNavigate={() => setMobileOpen(false)} {...navProps} />

        <SidebarFooter expanded onNavigate={() => setMobileOpen(false)} {...footerProps} />
      </aside>

      <NotificationPanel />

      {/* ── Busca global (Ctrl+K) ── */}
      {isFullStaff && searchOpen && <QuickSearch onClose={() => setSearchOpen(false)} />}
    </>
  );
}
