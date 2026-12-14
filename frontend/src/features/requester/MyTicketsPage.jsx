import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { AlertCircle, Plus, RefreshCw, Search, Ticket, X } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useReadWhileViewing } from "../../context/NotificationsContext";
import { useSocket, useSocketConnected, useOnReconnect } from "../../context/SocketContext";
import { Spinner } from "../../components/ui";
import EmptyState from "../../components/kit/EmptyState";
import Segmented from "../../components/kit/Segmented";
import ManualWelcome from "../manual/ManualWelcome";
import PendingTasks from "./PendingTasks";
import RequesterTicketCard from "./RequesterTicketCard";
import useRequesterTasks from "./useRequesterTasks";

// Meus chamados: os chamados abertos pelo usuário, em cartões com o andamento de relance, e no
// alto o que depende dele (autorizar uma OS, aceitar um termo de recebimento).

const ACTIVE = ["OPEN", "VIEWED", "EN_ROUTE", "IN_SERVICE", "PAUSADO", "MANUTENCAO"];

export default function MyTicketsPage() {
  const { user } = useAuth();
  const socket = useSocket();
  const connected = useSocketConnected();
  const nav = useNavigate();
  const [params] = useSearchParams();
  // Vindo de um aviso de nova mensagem (?q=NUMERO): pré-preenche a busca e, quando a lista carregar,
  // pula direto para o acompanhamento do chamado. Chegar pelo sino também marca o aviso como lido.
  const qParam = params.get("q") || "";
  useReadWhileViewing(qParam ? `/meus-chamados?q=${encodeURIComponent(qParam)}` : null);

  const tasks = useRequesterTasks();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [group, setGroup] = useState("");
  const [search, setSearch] = useState(qParam);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      setTickets((await api.get("/users/me/tickets")).data);
    } catch {
      setError("Não foi possível carregar seus chamados.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useOnReconnect(() => load(true));

  useEffect(() => {
    if (!qParam || tickets.length === 0) return;
    const match = tickets.find((t) => t.ticketNumber === qParam);
    if (match) nav(`/acompanhar/${match.ticketNumber}/${match.trackToken}`, { replace: true });
  }, [qParam, tickets, nav]);

  // A tag de OS ativa e o status acompanham o que acontece nas OS e no chamado
  useEffect(() => {
    const s = socket?.current;
    if (!s) return undefined;
    const silent = () => load(true);
    s.on("workorder:updated", silent);
    s.on("ticket:updated", silent);
    return () => { s.off("workorder:updated", silent); s.off("ticket:updated", silent); };
  }, [socket, connected, load]);

  const counts = useMemo(() => ({
    "": tickets.length,
    active: tickets.filter((t) => ACTIVE.includes(t.status)).length,
    COMPLETED: tickets.filter((t) => t.status === "COMPLETED").length,
  }), [tickets]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets
      .filter((t) => group === "" || (group === "active" ? ACTIVE.includes(t.status) : t.status === group))
      .filter((t) => !q || [t.ticketNumber, t.category, t.department].some((v) => String(v ?? "").toLowerCase().includes(q)));
  }, [tickets, group, search]);

  const options = [
    { key: "", label: `Todos ${counts[""]}` },
    { key: "active", label: `Em aberto ${counts.active}` },
    { key: "COMPLETED", label: `Concluídos ${counts.COMPLETED}` },
  ];

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-5 p-4 md:p-6">
        <ManualWelcome />

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Meus chamados</h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">Olá, {user?.name?.split(" ")[0]}. Acompanhe o andamento dos seus chamados.</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => load(true)} disabled={refreshing} title="Atualizar" aria-label="Atualizar" className="rounded-xl p-2 text-slate-500 transition hover:bg-white hover:text-brand-600 disabled:opacity-50 dark:text-gray-400 dark:hover:bg-gray-800">
              <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
            </button>
            <Link to="/novo-chamado" className="btn-primary px-4 py-2 text-sm"><Plus size={15} /> Abrir chamado</Link>
          </div>
        </div>

        <PendingTasks tasks={tasks} />

        {!loading && !error && tickets.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Segmented options={options} value={group} onChange={setGroup} />
            <div className="relative min-w-[200px] flex-1 sm:max-w-sm">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Número, categoria ou setor" aria-label="Buscar chamado" className="field-input rounded-full py-1.5 pl-8 pr-8 text-sm" />
              {search && <button type="button" onClick={() => setSearch("")} aria-label="Limpar busca" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500"><X size={14} /></button>}
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
        ) : error ? (
          <EmptyState icon={AlertCircle} tone="warning" title={error} action={<button type="button" onClick={() => load()} className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">Tentar novamente</button>} />
        ) : tickets.length === 0 ? (
          <EmptyState icon={Ticket} title="Você ainda não abriu nenhum chamado" description="Quando precisar de suporte da GTI, abra um chamado e acompanhe tudo por aqui." action={<Link to="/novo-chamado" className="btn-primary"><Plus size={15} /> Abrir chamado</Link>} />
        ) : visible.length === 0 ? (
          <EmptyState icon={Search} title={search ? "Nenhum chamado encontrado para esta busca" : "Nenhum chamado nesta categoria"} action={<button type="button" onClick={() => { setSearch(""); setGroup(""); }} className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">Limpar filtros</button>} />
        ) : (
          <div className="motion-stagger grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {visible.map((t) => <RequesterTicketCard key={t.id} ticket={t} />)}
          </div>
        )}
      </main>
    </div>
  );
}
