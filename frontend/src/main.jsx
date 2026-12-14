import React, { lazy, Suspense, useEffect, useState } from "react";
import { fetchServerOffset } from "./lib/serverTime";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import { SeasonProvider } from "./features/seasonal/useSeason";
import { SocketProvider } from "./context/SocketContext";
import { UserPhotosProvider } from "./context/UserPhotosContext";
import { NotificationsProvider } from "./context/NotificationsContext";
import { ToastProvider, useToast } from "./context/ToastContext";
import { SidebarProvider, useSidebar } from "./context/SidebarContext";
import Footer from "./components/Footer";
import AppLayout from "./components/AppLayout";
import ChunkErrorBoundary from "./components/ChunkErrorBoundary";
import { isChromeRoute } from "./lib/chromeRoutes";
import HostsRoute from "./features/hosts/HostsRoute";
import { SectorManagerRoute, SectorStaffRoute, canViewSector, newRequestPath, sectorPath } from "./features/sector/sectorUtils";
import "./index.css";

// ── Lazy imports — cada página vira chunk separado ────────────────────────────
// Rotas públicas / leves
const HomePage           = lazy(() => import("./pages/HomePage"));
const TrackPage          = lazy(() => import("./pages/TrackPage"));
const RegisterPage       = lazy(() => import("./pages/RegisterPage"));
const ForgotPasswordPage = lazy(() => import("./pages/ForgotPasswordPage"));
const TeamPage           = lazy(() => import("./pages/TeamPage"));
const ManualPage         = lazy(() => import("./pages/ManualPage"));

// Usuário logado
const NewTicketPage      = lazy(() => import("./pages/NewTicketPage"));
const ProfilePage        = lazy(() => import("./pages/ProfilePage"));
const MyTicketsPage      = lazy(() => import("./pages/MyTicketsPage"));
const ChangePasswordPage = lazy(() => import("./pages/ChangePasswordPage"));

// Staff geral
const DashboardPage      = lazy(() => import("./pages/DashboardPage"));

// Staff completo (TECHNICIAN / ADMIN)
const TicketDetailPage        = lazy(() => import("./pages/TicketDetailPage"));
const WorkOrdersPage          = lazy(() => import("./pages/WorkOrdersPage"));
const WorkOrderDetailPage     = lazy(() => import("./pages/WorkOrderDetailPage"));
const AssetsPage              = lazy(() => import("./pages/AssetsPage"));
const AssetDetailPage         = lazy(() => import("./pages/AssetDetailPage"));
const InventoryPage           = lazy(() => import("./pages/InventoryPage"));
const InventoryItemDetailPage = lazy(() => import("./pages/InventoryItemDetailPage"));

// Chunk mais pesado — recharts + jspdf, carregado só ao acessar /relatorios
const AnalyticsPage = lazy(() => import("./pages/AnalyticsPage"));

// Admin only
const UsersPage         = lazy(() => import("./pages/UsersPage"));
const DepartmentsPage   = lazy(() => import("./pages/DepartmentsPage"));
const CategoriesPage    = lazy(() => import("./pages/CategoriesPage"));
const AuditPage         = lazy(() => import("./pages/AuditPage"));
const SystemConfigPage  = lazy(() => import("./pages/SystemConfigPage"));
const AdminOsTypesPage  = lazy(() => import("./pages/AdminOsTypesPage"));
const TicketFlagsPage   = lazy(() => import("./features/ticketFlags/TicketFlagsPage"));
const SlaSettingsPage   = lazy(() => import("./features/sla/SlaSettingsPage"));
const AdminAssetCatalogPage = lazy(() => import("./pages/AdminAssetCatalogPage"));
const CalendarPage      = lazy(() => import("./pages/CalendarPage"));
const HostsPage         = lazy(() => import("./features/hosts/HostsPage"));

// Módulos de setor (ASCOM e os próximos) — telas genéricas, guiadas pela configuração do módulo
const SectorPanelPage     = lazy(() => import("./features/sector/SectorPanelPage"));
const SectorMyRequests    = lazy(() => import("./features/sector/MyRequestsPage"));
const SectorRequestDetail = lazy(() => import("./features/sector/RequestDetailPage"));
const SectorCalendarPage  = lazy(() => import("./features/sector/SectorCalendarPage"));
const SectorReportsPage   = lazy(() => import("./features/sector/SectorReportsPage"));
const SectorCatalogPage   = lazy(() => import("./features/sector/CatalogPage"));
const SectorFlowPage      = lazy(() => import("./features/sector/FlowEditorPage"));
const SectorSettingsPage  = lazy(() => import("./features/sector/SectorSettingsPage"));
const ModulesAdminPage    = lazy(() => import("./features/sector/ModulesAdminPage"));
const ModuleWizardPage    = lazy(() => import("./features/sector/ModuleWizardPage"));
const ModulePreviewPage   = lazy(() => import("./features/sector/ModulePreviewPage"));

// /painel/hosts virou /painel/monitoramento: links salvos continuam abrindo a mesma aba (?aba=ad etc.)
function LegacyHostsRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/painel/monitoramento${search}`} replace />;
}

// /setor/:code — equipe do setor e ADMIN (supervisão) caem no painel; os demais, nos próprios pedidos
function SectorIndex() {
  const { code } = useParams();
  const { user } = useAuth();
  return canViewSector(user, code) ? <SectorPanelPage /> : <Navigate to={sectorPath(code, "/minhas")} replace />;
}

// Endereço antigo do formulário do setor: o pedido agora nasce na tela "Abrir chamado"
function SectorNewRedirect() {
  const { code } = useParams();
  return <Navigate to={newRequestPath(code)} replace />;
}

// A agenda da GTI não é do setor: a equipe de um módulo vai para o calendário do próprio setor
function GtiOnly({ children }) {
  const { user } = useAuth();
  if (user?.sector && user.sector !== "GTI" && user.role === "SECTOR_STAFF") return <Navigate to={sectorPath(user.sector, "/calendario")} replace />;
  return children;
}

// ── Hierarquia de roles ───────────────────────────────────────────────────────
const STAFF_ROLES      = ["TECHNICIAN", "ADMIN", "CHEFE_SETOR"];
const FULL_STAFF_ROLES = ["TECHNICIAN", "ADMIN"];

// ── Spinner compartilhado ─────────────────────────────────────────────────────
function PageSpinner() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-gray-950">
      <div className="animate-spin h-8 w-8 rounded-full border-4 border-brand-600 border-t-transparent" />
    </div>
  );
}

// ── Guard de rota ─────────────────────────────────────────────────────────────
function Protected({ children, adminOnly = false, staffOnly = false, fullStaffOnly = false }) {
  const { user, loading, refreshUser } = useAuth();
  const loc = useLocation();
  const [refreshing, setRefreshing] = useState(false);
  const [refreshed,  setRefreshed]  = useState(false);

  // Tenta refresh do /auth/me antes de redirecionar por role insuficiente
  // (garante que mudanças de role feitas pelo admin sejam reconhecidas sem re-login)
  const roleOk = !user ? false
    : adminOnly     ? user.role === "ADMIN"
    : fullStaffOnly ? FULL_STAFF_ROLES.includes(user.role)
    : staffOnly     ? STAFF_ROLES.includes(user.role)
    : true;

  useEffect(() => {
    if (user && !loading && !roleOk && !refreshed && !refreshing) {
      setRefreshing(true);
      refreshUser().finally(() => {
        setRefreshing(false);
        setRefreshed(true);
      });
    }
  }, [user, loading, roleOk, refreshed, refreshing]);

  if (loading || refreshing) return <PageSpinner />;

  if (!user) return <Navigate to={`/${loc.pathname !== "/" ? `?next=${encodeURIComponent(loc.pathname + loc.search)}` : ""}`} replace />;

  if (user.mustChangePassword && loc.pathname !== "/trocar-senha") {
    return <Navigate to="/trocar-senha" replace />;
  }

  if (adminOnly    && user.role !== "ADMIN")                    return <Navigate to="/painel" replace />;
  if (fullStaffOnly && !FULL_STAFF_ROLES.includes(user.role))   return <Navigate to="/painel" replace />;
  if (staffOnly    && !STAFF_ROLES.includes(user.role))         return <Navigate to="/" replace />;

  return children;
}

// Fica aqui porque o ToastProvider vem depois do AuthProvider
function SessionExpiredNotice() {
  const { expiredCount } = useAuth();
  const addToast = useToast();
  // Efeito: o aviso é disparado uma vez a cada expiração
  useEffect(() => {
    if (expiredCount) addToast({ message: "Sua sessão expirou", type: "info", duration: 6000 });
  }, [expiredCount, addToast]);
  return null;
}

// ── Rodapé fixo na base da tela, com padding lateral nas rotas com sidebar ──
// (o conteúdo ganha pb-9, a altura do rodapé, para nada ficar escondido atrás dele).
// O padding precisa acompanhar o mesmo estado de colapso da sidebar (AppLayout/AppSidebar),
// senão o rodapé fica com uma faixa em branco (ou desalinhado) quando ela é recolhida.
function FooterBar() {
  const loc = useLocation();
  const { collapsed } = useSidebar();
  if (loc.pathname === "/equipe") return null; // já é a página que o link abriria
  const padding = isChromeRoute(loc.pathname) ? (collapsed ? "md:pl-16" : "md:pl-64") : "";
  return (
    // O contêiner cobre a largura toda (o padding só empurra o rodapé para o lado da sidebar), então
    // ele não pode capturar cliques: senão tapava o botão de recolher, no pé da sidebar
    <div className={`pointer-events-none fixed inset-x-0 bottom-0 z-30 transition-[padding] duration-200 ${padding}`}>
      <div className="pointer-events-auto">
        <Footer />
      </div>
    </div>
  );
}

// ── Inicialização ─────────────────────────────────────────────────────────────
fetchServerOffset();
// NÃO limpar a flag de "já tentei recarregar" aqui: um chunk genuinamente ausente no
// servidor (deploy quebrado, não só referência antiga do navegador) falha de novo mesmo
// numa carga fresca do index.html, e limpar a flag a cada execução do script vira loop
// infinito de reload (já visto em teste — ver ChunkErrorBoundary.jsx). O sessionStorage já
// se limpa sozinho quando a aba fecha, o que é o suficiente pra permitir uma nova tentativa
// numa sessão futura.

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ThemeProvider>
    <SeasonProvider>
      <BrowserRouter>
        <AuthProvider>
          <SocketProvider>
            <NotificationsProvider>
            <ToastProvider>
            <SessionExpiredNotice />
            <UserPhotosProvider>
            <SidebarProvider>
              <div className="flex flex-col min-h-screen">
                <div className="flex-1 pb-9">
                  <ChunkErrorBoundary>
                  <Suspense fallback={<PageSpinner />}>
                    <Routes>
                      {/* Público */}
                      <Route path="/"              element={<HomePage />} />
                      <Route path="/novo-chamado"  element={<Protected><NewTicketPage /></Protected>} />
                      <Route path="/acompanhar/:ticketNumber/:token" element={<TrackPage />} />
                      <Route path="/login"         element={<Navigate to="/" replace />} />
                      <Route path="/cadastro"      element={<RegisterPage />} />
                      <Route path="/esqueci-senha" element={<ForgotPasswordPage />} />
                      <Route path="/trocar-senha"    element={<Protected><ChangePasswordPage /></Protected>} />

                      {/* Rotas com sidebar (chrome) — layout compartilhado via AppLayout */}
                      <Route element={<AppLayout />}>
                        {/* Qualquer usuário logado */}
                        <Route path="/perfil"          element={<Protected><ProfilePage /></Protected>} />
                        <Route path="/meus-chamados"   element={<Protected><MyTicketsPage /></Protected>} />

                        {/* Staff (TECHNICIAN, ADMIN, CHEFE_SETOR) */}
                        <Route path="/painel" element={<Protected staffOnly><DashboardPage /></Protected>} />

                        {/* Calendário — qualquer usuário logado (reminders não-públicos e OS ficam restritos dentro da própria página) */}
                        <Route path="/painel/calendario"  element={<Protected><GtiOnly><CalendarPage /></GtiOnly></Protected>} />

                        {/* Módulos de setor */}
                        <Route path="/setor/:code"                  element={<Protected><SectorIndex /></Protected>} />
                        <Route path="/setor/:code/novo"             element={<Protected><SectorNewRedirect /></Protected>} />
                        <Route path="/setor/:code/minhas"           element={<Protected><SectorMyRequests /></Protected>} />
                        <Route path="/setor/:code/solicitacao/:id"  element={<Protected><SectorRequestDetail /></Protected>} />
                        <Route path="/setor/:code/calendario"       element={<Protected><SectorStaffRoute><SectorCalendarPage /></SectorStaffRoute></Protected>} />
                        <Route path="/setor/:code/relatorios"       element={<Protected><SectorStaffRoute><SectorReportsPage /></SectorStaffRoute></Protected>} />
                        <Route path="/setor/:code/materiais"        element={<Protected><SectorStaffRoute><SectorCatalogPage /></SectorStaffRoute></Protected>} />
                        <Route path="/setor/:code/fluxo"            element={<Protected><SectorStaffRoute><SectorFlowPage /></SectorStaffRoute></Protected>} />
                        <Route path="/setor/:code/previa"           element={<Protected><SectorStaffRoute><ModulePreviewPage /></SectorStaffRoute></Protected>} />
                        <Route path="/setor/:code/configuracoes"    element={<Protected><SectorManagerRoute><SectorSettingsPage /></SectorManagerRoute></Protected>} />

                        {/* Staff completo — CHEFE_SETOR é redirecionado para /painel */}
                        <Route path="/painel/chamado/:id" element={<Protected fullStaffOnly><TicketDetailPage /></Protected>} />
                        <Route path="/painel/relatorios"  element={<Protected fullStaffOnly><AnalyticsPage /></Protected>} />
                        <Route path="/painel/os"          element={<Protected fullStaffOnly><WorkOrdersPage /></Protected>} />
                        <Route path="/painel/os/:id"      element={<Protected fullStaffOnly><WorkOrderDetailPage /></Protected>} />
                        <Route path="/painel/ativos"      element={<Protected fullStaffOnly><AssetsPage /></Protected>} />
                        <Route path="/painel/ativos/:id"  element={<Protected fullStaffOnly><AssetDetailPage /></Protected>} />

                        {/* Inventário */}
                        <Route path="/painel/inventario"     element={<Protected fullStaffOnly><InventoryPage /></Protected>} />
                        <Route path="/painel/inventario/:id" element={<Protected fullStaffOnly><InventoryItemDetailPage /></Protected>} />

                        {/* Admin only */}
                        <Route path="/painel/usuarios"         element={<Protected adminOnly><UsersPage /></Protected>} />
                        <Route path="/painel/monitoramento"    element={<Protected adminOnly><HostsRoute><HostsPage /></HostsRoute></Protected>} />
                        <Route path="/painel/hosts"            element={<LegacyHostsRedirect />} />
                        <Route path="/painel/setores"          element={<Protected adminOnly><DepartmentsPage /></Protected>} />
                        <Route path="/painel/modulos"          element={<Protected adminOnly><ModulesAdminPage /></Protected>} />
                        <Route path="/painel/modulos/novo"     element={<Protected adminOnly><ModuleWizardPage /></Protected>} />
                        <Route path="/painel/categorias"       element={<Protected adminOnly><CategoriesPage /></Protected>} />
                        <Route path="/painel/auditoria"        element={<Protected adminOnly><AuditPage /></Protected>} />
                        <Route path="/painel/sistema"          element={<Protected adminOnly><SystemConfigPage /></Protected>} />
                        <Route path="/painel/admin/tipos-os"   element={<Protected adminOnly><AdminOsTypesPage /></Protected>} />
                        <Route path="/painel/sla"              element={<Protected adminOnly><SlaSettingsPage /></Protected>} />
                        <Route path="/painel/flags"            element={<Protected adminOnly><TicketFlagsPage /></Protected>} />
                        <Route path="/painel/admin/catalogo-ativos" element={<Protected adminOnly><AdminAssetCatalogPage /></Protected>} />
                      </Route>

                      <Route path="/manual"  element={<ManualPage />} />
                      <Route path="/equipe" element={<TeamPage />} />
                      <Route path="*"       element={<Navigate to="/" replace />} />
                    </Routes>
                  </Suspense>
                  </ChunkErrorBoundary>
                </div>
                <FooterBar />
              </div>
            </SidebarProvider>
            </UserPhotosProvider>
            </ToastProvider>
            </NotificationsProvider>
          </SocketProvider>
        </AuthProvider>
      </BrowserRouter>
    </SeasonProvider>
    </ThemeProvider>
  </React.StrictMode>
);
