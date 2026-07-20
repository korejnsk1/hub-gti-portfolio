import { Link, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useSocketConnected, useUnreadCount } from "../context/SocketContext";
import { api } from "../lib/api";
import {
  LayoutDashboard, BarChart2, LogOut, Users, Crown, Sun, Moon, Building2,
  ChevronDown, ChevronsLeft, ChevronsRight, UserCircle, Ticket, KeyRound,
  ClipboardList, Settings, Tag, Shield, Package, SlidersHorizontal, Monitor,
  Settings2, Search, X, Calendar, Menu, Store,
} from "lucide-react";
import { STATUS_LABEL } from "../lib/statuses";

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

const isActive       = (loc, path)         => loc.pathname === path;
const isActiveSearch = (loc, path, search) => loc.pathname === path && loc.search.includes(search);

// ── Item de nav reutilizável (desktop expandido/colapsado + drawer mobile) ────
function NavItem({ to, active, expanded, icon: Icon, label, badge, badgeColor = "red", onNavigate }) {
  return (
    <Link
      to={to}
      onClick={onNavigate}
      title={!expanded ? label : undefined}
      className={`relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${expanded ? "" : "justify-center"} ${
        active
          ? "bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-400"
          : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-gray-400 dark:hover:text-gray-100 dark:hover:bg-gray-800"
      }`}
    >
      <Icon size={18} className="shrink-0" />
      {expanded && <span className="flex-1 truncate">{label}</span>}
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

// ── Conteúdo de navegação compartilhado (desktop aside + drawer mobile) ───────
function SidebarNavContent({
  expanded, onNavigate, onToggleCollapse,
  isStaff, isFullStaff, isAdmin,
  unreadCount, osOpenCount, pendingChecklists, resetCount,
}) {
  const loc = useLocation();
  const [configOpen, setConfigOpen] = useState(false);

  const configActive =
    isActive(loc, "/painel/setores") || isActive(loc, "/painel/categorias") ||
    isActive(loc, "/painel/auditoria") || isActive(loc, "/painel/sistema") ||
    isActiveSearch(loc, "/painel/usuarios", "tab=resets") || isActive(loc, "/painel/admin/tipos-os") ||
    isActive(loc, "/painel/admin/catalogo-ativos");

  useEffect(() => { if (configActive) setConfigOpen(true); }, [configActive]);

  const subLinkCls = (active) =>
    `flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition ${
      active
        ? "bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-400 font-medium"
        : "text-slate-600 dark:text-gray-400 hover:bg-slate-100 dark:hover:bg-gray-800 hover:text-slate-900 dark:hover:text-gray-100"
    }`;

  return (
    <nav className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-3 space-y-0.5">
      {!isStaff && (
        <NavItem to="/meus-chamados" active={isActive(loc, "/meus-chamados")} expanded={expanded}
          icon={Ticket} label="Meus chamados" badge={unreadCount} onNavigate={onNavigate} />
      )}

      {isStaff && (
        <NavItem to="/painel" active={isActive(loc, "/painel")} expanded={expanded}
          icon={LayoutDashboard} label="Painel" badge={unreadCount} onNavigate={onNavigate} />
      )}

      {isFullStaff && (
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
          active={loc.pathname.startsWith("/painel/inventario") || loc.pathname.startsWith("/painel/checklists")}
          expanded={expanded} icon={Package} label="Estoque"
          badge={pendingChecklists} badgeColor="amber" onNavigate={onNavigate}
        />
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
                ? "bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-400"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-gray-400 dark:hover:text-gray-100 dark:hover:bg-gray-800"
            }`}
          >
            <Settings size={18} className="shrink-0" />
            {expanded && <span className="flex-1 text-left truncate">Config</span>}
            {expanded && <ChevronDown size={14} className={`shrink-0 transition-transform duration-200 ${configOpen ? "rotate-180" : ""}`} />}
            {!expanded && resetCount > 0 && (
              <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-red-500 animate-pulse" />
            )}
          </button>

          {expanded && configOpen && (
            <div className="mt-0.5 ml-4 pl-3 border-l border-slate-200 dark:border-gray-700 space-y-0.5">
              <Link to="/painel/sistema" onClick={onNavigate} className={subLinkCls(isActive(loc, "/painel/sistema"))}>
                <SlidersHorizontal size={14} /> Sistema
              </Link>
              <Link to="/painel/setores" onClick={onNavigate} className={subLinkCls(isActive(loc, "/painel/setores"))}>
                <Building2 size={14} /> Setores
              </Link>
              <Link to="/painel/categorias" onClick={onNavigate} className={subLinkCls(isActive(loc, "/painel/categorias"))}>
                <Tag size={14} /> Categorias
              </Link>
              <Link to="/painel/admin/tipos-os" onClick={onNavigate} className={subLinkCls(isActive(loc, "/painel/admin/tipos-os"))}>
                <Settings2 size={14} /> Tipos de OS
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
              <Link to="/painel/auditoria" onClick={onNavigate} className={subLinkCls(isActive(loc, "/painel/auditoria"))}>
                <Shield size={14} /> Auditoria
              </Link>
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
    <div className="border-t border-slate-200 dark:border-gray-700 p-2 space-y-1">
      {isStaff && (
        <div className={`flex items-center gap-2 px-3 py-1.5 ${expanded ? "" : "justify-center"}`} title={socketConnected ? "Atualizações em tempo real ativas" : "Sem conexão em tempo real"}>
          <span className={`h-2 w-2 rounded-full shrink-0 ${socketConnected ? "bg-emerald-500 shadow-[0_0_4px_rgba(16,185,129,0.6)]" : "bg-red-400"}`} />
          {expanded && <span className="text-[11px] text-slate-400 dark:text-gray-500">{socketConnected ? "Online" : "Offline"}</span>}
        </div>
      )}

      {isFullStaff && (
        <button onClick={onOpenSearch} title="Buscar chamado (Ctrl+K)"
          className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-gray-800 transition ${expanded ? "" : "justify-center"}`}>
          <Search size={16} className="shrink-0" />
          {expanded && <span className="flex-1 text-left">Buscar</span>}
          {expanded && <kbd className="text-[10px] text-slate-400 dark:text-gray-500 border border-slate-200 dark:border-gray-700 rounded px-1.5 py-0.5 font-mono">Ctrl K</kbd>}
        </button>
      )}

      <button onClick={toggle} title={dark ? "Modo claro" : "Modo escuro"}
        className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-gray-800 transition ${expanded ? "" : "justify-center"}`}>
        {dark ? <Sun size={16} className="shrink-0" /> : <Moon size={16} className="shrink-0" />}
        {expanded && <span>{dark ? "Modo claro" : "Modo escuro"}</span>}
      </button>

      <Link to="/perfil" onClick={onNavigate}
        className={`flex items-center gap-2.5 rounded-lg px-3 py-2 hover:bg-slate-100 dark:hover:bg-gray-800 transition ${expanded ? "" : "justify-center"}`}>
        {isAdmin && expanded && <Crown size={11} className="text-amber-500 shrink-0" />}
        {expanded ? (
          <div className="leading-tight min-w-0">
            <div className="text-sm font-medium text-slate-800 dark:text-gray-100 truncate">{user?.name?.split(" ")[0]}</div>
            <div className="text-[11px] text-slate-500 dark:text-gray-400 truncate">{ROLE_LABEL[user?.role] || user?.role}</div>
          </div>
        ) : (
          <UserCircle size={18} className="text-slate-500 dark:text-gray-400 shrink-0" />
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
          className="w-full flex items-center justify-center rounded-lg px-3 py-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-gray-500 dark:hover:bg-gray-800 dark:hover:text-gray-200 transition">
          {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
        </button>
      )}
    </div>
  );
}

// ── Componente principal ────────────────────────────────────────────────────
export default function AppSidebar({ collapsed, onToggleCollapse }) {
  const { user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [resetCount, setResetCount] = useState(0);
  const [osOpenCount, setOsOpenCount] = useState(0);
  const [pendingChecklists, setPendingChecklists] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);

  const isStaff     = STAFF_ROLES.includes(user?.role);
  const isFullStaff = FULL_STAFF_ROLES.includes(user?.role);
  const isAdmin     = user?.role === "ADMIN";
  const unreadCount = useUnreadCount();

  // ── polling (idêntico ao AppHeader original, ficam só aqui — nunca em SidebarNavContent) ──
  useEffect(() => {
    if (!isAdmin) return;
    const fetchCounts = () => api.get("/password-reset-requests").then((r) => setResetCount(r.data.length)).catch(() => {});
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

  useEffect(() => {
    if (!isFullStaff || !user?.nucleoResponsavel) return;
    const fetchPending = () => api.get(`/inventory/checklists?status=PENDENTE&nucleo=${user.nucleoResponsavel}`)
      .then((r) => setPendingChecklists(r.data.length)).catch(() => {});
    fetchPending();
    const t = setInterval(fetchPending, 30000);
    return () => clearInterval(t);
  }, [isFullStaff, user?.nucleoResponsavel]);

  // ── Ctrl+K + busca debounced (idêntico ao original) ──
  useEffect(() => {
    if (!isFullStaff) return;
    function handleKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") { e.preventDefault(); setSearchOpen((o) => !o); }
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [isFullStaff]);

  useEffect(() => {
    if (!isFullStaff || searchQuery.trim().length < 2) { setSearchResults([]); return; }
    setSearchLoading(true);
    const t = setTimeout(async () => {
      try {
        const r = await api.get(`/tickets?search=${encodeURIComponent(searchQuery.trim())}&limit=8`);
        setSearchResults(r.data.tickets || []);
      } catch { setSearchResults([]); }
      finally { setSearchLoading(false); }
    }, 300);
    return () => clearTimeout(t);
  }, [searchQuery, isFullStaff]);

  const navProps = { isStaff, isFullStaff, isAdmin, unreadCount, osOpenCount, pendingChecklists, resetCount };
  const footerProps = { isStaff, isFullStaff, onOpenSearch: () => setSearchOpen(true) };

  return (
    <>
      {/* ── Desktop: aside fixo ── */}
      <aside className={`hidden md:flex flex-col fixed left-0 top-0 h-screen z-30 bg-white/90 dark:bg-gray-900/95 backdrop-blur-md border-r border-slate-200 dark:border-gray-700 transition-[width] duration-200 ${collapsed ? "w-16" : "w-64"}`}>
        <Link to={isStaff ? "/painel" : "/"} className={`flex items-center gap-2 h-14 border-b border-slate-200 dark:border-gray-700 shrink-0 ${collapsed ? "justify-center px-0" : "px-4"}`}>
          <LogoMark />
          {!collapsed && <span className="text-sm font-semibold text-slate-800 dark:text-gray-100">HUB <span className="text-slate-400 dark:text-gray-500 font-normal">GTI</span></span>}
        </Link>

        <SidebarNavContent expanded={!collapsed} onToggleCollapse={onToggleCollapse} {...navProps} />

        <SidebarFooter expanded={!collapsed} showCollapseToggle collapsed={collapsed} onToggleCollapse={onToggleCollapse} {...footerProps} />
      </aside>

      {/* ── Mobile: barra superior sticky ── */}
      <div className="md:hidden sticky top-0 z-30 h-14 flex items-center gap-3 px-4 bg-white/90 dark:bg-gray-900/95 backdrop-blur-md border-b border-slate-200 dark:border-gray-700">
        <button onClick={() => setMobileOpen(true)} aria-label="Abrir menu" className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-gray-800">
          <Menu size={20} />
        </button>
        <Link to={isStaff ? "/painel" : "/"} className="flex items-center gap-2">
          <LogoMark />
          <span className="text-sm font-semibold text-slate-800 dark:text-gray-100">HUB <span className="text-slate-400 dark:text-gray-500 font-normal">GTI</span></span>
        </Link>
      </div>

      {/* ── Mobile: backdrop + drawer (sempre montados, animam via classes) ── */}
      <div
        className={`fixed inset-0 z-40 md:hidden bg-black/40 transition-opacity duration-200 ${mobileOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"}`}
        onClick={() => setMobileOpen(false)}
      />
      <aside className={`fixed left-0 top-0 h-full w-72 z-40 md:hidden bg-white dark:bg-gray-900 shadow-2xl border-r border-slate-200 dark:border-gray-700 flex flex-col transition-transform duration-200 ease-out ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex items-center justify-between gap-2 h-14 px-4 border-b border-slate-200 dark:border-gray-700 shrink-0">
          <div className="flex items-center gap-2"><LogoMark /><span className="text-sm font-semibold text-slate-800 dark:text-gray-100">HUB <span className="text-slate-400 dark:text-gray-500 font-normal">GTI</span></span></div>
          <button onClick={() => setMobileOpen(false)} aria-label="Fechar menu" className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-gray-800">
            <X size={18} />
          </button>
        </div>

        <SidebarNavContent expanded onNavigate={() => setMobileOpen(false)} {...navProps} />

        <SidebarFooter expanded onNavigate={() => setMobileOpen(false)} {...footerProps} />
      </aside>

      {/* ── Modal de busca global (mantido essencialmente como no AppHeader original) ── */}
      {isFullStaff && searchOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-24 px-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setSearchOpen(false); }}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setSearchOpen(false)} />
          <div className="relative w-full max-w-lg bg-white dark:bg-gray-900 rounded-2xl border border-slate-200 dark:border-gray-700 shadow-2xl overflow-hidden">
            <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-100 dark:border-gray-800">
              <Search size={18} className="text-slate-400 dark:text-gray-500 shrink-0" />
              <input autoFocus value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Escape") { setSearchOpen(false); setSearchQuery(""); } }}
                placeholder="Número, solicitante, setor..."
                className="flex-1 bg-transparent text-sm text-slate-700 dark:text-gray-200 placeholder-slate-400 dark:placeholder-gray-500 outline-none" />
              {searchQuery ? (
                <button onClick={() => setSearchQuery("")} className="text-slate-400 hover:text-slate-600 dark:hover:text-gray-300"><X size={15} /></button>
              ) : (
                <kbd className="hidden sm:inline text-[10px] text-slate-400 dark:text-gray-500 border border-slate-200 dark:border-gray-700 rounded px-1.5 py-0.5 font-mono">Esc</kbd>
              )}
            </div>
            {searchQuery.trim().length >= 2 ? (
              <div className="max-h-80 overflow-y-auto">
                {searchLoading ? (
                  <div className="px-4 py-4 text-sm text-slate-400 dark:text-gray-500 text-center">Buscando...</div>
                ) : searchResults.length === 0 ? (
                  <div className="px-4 py-4 text-sm text-slate-400 dark:text-gray-500 text-center">Nenhum chamado encontrado</div>
                ) : (
                  <ul className="py-1">
                    {searchResults.map((t) => (
                      <li key={t.id}>
                        <Link to={`/painel/chamado/${t.id}`} onClick={() => { setSearchOpen(false); setSearchQuery(""); }}
                          className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-gray-800 transition">
                          <span className="font-mono text-[11px] text-slate-400 dark:text-gray-500 shrink-0 w-28">#{t.ticketNumber}</span>
                          <span className="flex-1 text-sm text-slate-700 dark:text-gray-200 truncate">
                            {t.requesterName || "—"}
                            {t.department && <span className="text-slate-400 dark:text-gray-500"> · {t.department}</span>}
                          </span>
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                            t.status === "COMPLETED" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400" :
                            t.status === "CANCELADO" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" :
                            "bg-brand-100 text-brand-700 dark:bg-brand-900/30 dark:text-brand-400"
                          }`}>{STATUS_LABEL[t.status] || t.status}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <div className="px-4 py-4 text-xs text-slate-400 dark:text-gray-500 text-center">Digite pelo menos 2 caracteres para buscar</div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
