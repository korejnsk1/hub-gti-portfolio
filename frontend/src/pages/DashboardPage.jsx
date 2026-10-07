import { useAuth } from "../context/AuthContext";
import ChefeDashboard from "../features/tickets/components/ChefeDashboard";
import TicketsPage from "../features/tickets/TicketsPage";

// Página inicial do painel. O chefe de setor tem uma visão simplificada própria; técnicos e
// administradores usam a página de chamados (quadro, lista, histórico e pendências).
// Toda a implementação mora em src/features/tickets.
export default function DashboardPage() {
  const { user } = useAuth();
  return user?.role === "CHEFE_SETOR" ? <ChefeDashboard /> : <TicketsPage />;
}
