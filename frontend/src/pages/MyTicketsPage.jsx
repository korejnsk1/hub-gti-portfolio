import { useEffect, useState, useCallback } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useReadWhileViewing } from "../context/NotificationsContext";
import { useSocket } from "../context/SocketContext";
import { StatusBadge, Spinner, ActiveOsTag } from "../components/ui";
import DeliveryTermModal from "../components/DeliveryTermModal";
import ManualWelcome from "../features/manual/ManualWelcome";
import { Ticket, Search, X, ChevronRight, RefreshCw, AlertCircle, UserCheck, ThumbsUp, ThumbsDown, ClipboardList, PackageCheck } from "lucide-react";
import { STATUS_LABEL, formatRelative, formatTicketOpenRelative } from "../lib/statuses";

const TABS = [
  { key: "",          label: "Todos"     },
  { key: "active",    label: "Em aberto" },
  { key: "COMPLETED", label: "Concluídos"},
];

function isActive(status) {
  return ["OPEN", "VIEWED", "EN_ROUTE", "IN_SERVICE", "PAUSADO", "MANUTENCAO"].includes(status);
}

export default function MyTicketsPage() {
  const { user } = useAuth();
  const socket = useSocket();
  const nav = useNavigate();
  const [searchParams] = useSearchParams();
  // Vindo de um aviso de "nova mensagem" (?q=NUMERO) — pré-preenche a busca e, assim
  // que a lista carregar, pula direto pro chamado em vez de deixar procurar na lista.
  const qParam = searchParams.get("q") || "";
  // Chegar pelo aviso do sino (?q=NUMERO) também o marca como lido
  useReadWhileViewing(qParam ? `/meus-chamados?q=${encodeURIComponent(qParam)}` : null);
  const [tickets,     setTickets]     = useState([]);
  const [loading,     setLoading]     = useState(true);
  const [error,       setError]       = useState("");
  const [tab,         setTab]         = useState("");
  const [search,      setSearch]      = useState(qParam);
  const [refreshing,  setRefreshing]  = useState(false);

  const [authorizations, setAuthorizations] = useState([]);
  const [authLoading,    setAuthLoading]    = useState(true);
  const [rejectId,   setRejectId]   = useState(null);
  const [rejectNote, setRejectNote] = useState("");
  const [acting,     setActing]     = useState(false);
  const [authErr,    setAuthErr]    = useState("");

  const [deliveryConfirmations, setDeliveryConfirmations] = useState([]);
  const [deliveryLoading,       setDeliveryLoading]       = useState(true);
  const [activeDeliveryOs,      setActiveDeliveryOs]      = useState(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setError("");
    try {
      const r = await api.get("/users/me/tickets");
      setTickets(r.data);
    } catch {
      setError("Não foi possível carregar seus chamados.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadAuthorizations = useCallback(async () => {
    try {
      const r = await api.get("/users/me/authorizations");
      setAuthorizations(r.data);
    } catch {}
    finally { setAuthLoading(false); }
  }, []);

  const loadDeliveryConfirmations = useCallback(async () => {
    try {
      const r = await api.get("/users/me/delivery-confirmations");
      setDeliveryConfirmations(r.data);
    } catch {}
    finally { setDeliveryLoading(false); }
  }, []);

  useEffect(() => { load(); loadAuthorizations(); loadDeliveryConfirmations(); }, [load, loadAuthorizations, loadDeliveryConfirmations]);

  useEffect(() => {
    if (!qParam || tickets.length === 0) return;
    const match = tickets.find((t) => t.ticketNumber === qParam);
    if (match) nav(`/acompanhar/${match.ticketNumber}/${match.trackToken}`, { replace: true });
  }, [qParam, tickets, nav]);

  useEffect(() => {
    const s = socket?.current;
    if (!s) return;
    s.on("workorder:authorization-needed", loadAuthorizations);
    s.on("workorder:updated", loadAuthorizations);
    s.on("workorder:delivery-term-needed", loadDeliveryConfirmations);
    s.on("workorder:updated", loadDeliveryConfirmations);
    // Mantém a tag de OS ativa em dia quando a OS vinculada ao chamado muda de status
    const silentReload = () => load(true);
    s.on("workorder:updated", silentReload);
    s.on("ticket:updated", silentReload);
    return () => {
      s.off("workorder:authorization-needed", loadAuthorizations);
      s.off("workorder:updated", loadAuthorizations);
      s.off("workorder:delivery-term-needed", loadDeliveryConfirmations);
      s.off("workorder:updated", loadDeliveryConfirmations);
      s.off("workorder:updated", silentReload);
      s.off("ticket:updated", silentReload);
    };
  }, [socket, loadAuthorizations, loadDeliveryConfirmations, load]);

  async function decideAuth(osId, status, note) {
    setActing(true);
    setAuthErr("");
    try {
      await api.post(`/work-orders/${osId}/authorize`, { status, note: note || undefined });
      setRejectId(null);
      setRejectNote("");
      loadAuthorizations();
    } catch (e) {
      setAuthErr(e.response?.data?.error || "Erro ao processar autorização");
    } finally {
      setActing(false);
    }
  }

  const activeCount    = tickets.filter((t) => isActive(t.status)).length;
  const completedCount = tickets.filter((t) => t.status === "COMPLETED").length;

  let visible = tickets;
  if (tab === "active")    visible = visible.filter((t) => isActive(t.status));
  if (tab === "COMPLETED") visible = visible.filter((t) => t.status === "COMPLETED");
  if (search) {
    const q = search.toLowerCase();
    visible = visible.filter(
      (t) =>
        t.ticketNumber?.toLowerCase().includes(q) ||
        t.category?.toLowerCase().includes(q) ||
        t.department?.toLowerCase().includes(q),
    );
  }

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="px-4 py-8 space-y-6">
        <ManualWelcome />

        {/* Modal de recusa de autorização de OS */}
        {rejectId !== null && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
            onClick={(e) => { if (e.target === e.currentTarget) setRejectId(null); }}
          >
            <div className="card w-full max-w-sm p-6 space-y-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400">
                  <ThumbsDown size={18} />
                </span>
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-gray-100">Recusar autorização</h3>
                  <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">Informe o motivo (opcional)</p>
                </div>
              </div>
              <textarea
                rows={3}
                className="field-input resize-none w-full"
                placeholder="Motivo da recusa..."
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                autoFocus
              />
              {authErr && <p className="text-sm text-red-600 dark:text-red-400">{authErr}</p>}
              <div className="flex gap-2 justify-end">
                <button onClick={() => { setRejectId(null); setAuthErr(""); }} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
                <button
                  onClick={() => decideAuth(rejectId, "REJECTED", rejectNote)}
                  disabled={acting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-50"
                >
                  {acting ? <Spinner className="h-4 w-4" /> : <ThumbsDown size={14} />}
                  Recusar
                </button>
              </div>
            </div>
          </div>
        )}

        {/* OS aguardando sua autorização */}
        {!authLoading && authorizations.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <UserCheck size={15} className="text-brand-500" />
              <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">
                OS aguardando sua autorização ({authorizations.length})
              </h2>
            </div>
            {authorizations.map((os) => {
              const local = os.formData?.local || os.formData?.nomeEvento || null;
              return (
                <div key={os.id} className="card overflow-hidden">
                  <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-start gap-4">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                        style={{ backgroundColor: (os.tipo?.color || "#6366f1") + "22", color: os.tipo?.color || "#6366f1" }}
                      >
                        <ClipboardList size={18} />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs text-slate-400 dark:text-gray-500">{os.osNumber}</span>
                          <span className="rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 px-2 py-0.5 text-xs font-medium">
                            {os.tipo?.authorizationLabel || "Aguardando autorização"}
                          </span>
                        </div>
                        <p className="font-semibold text-slate-900 dark:text-gray-100 text-sm mt-0.5">{os.tipo?.name}</p>
                        <p className="text-xs text-slate-500 dark:text-gray-400">
                          Aberta por {os.createdBy?.name}{os.unit ? ` · ${os.unit.name}` : ""}{local ? ` · ${local}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button
                        onClick={() => decideAuth(os.id, "APPROVED")}
                        disabled={acting}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-sm font-semibold transition disabled:opacity-50"
                      >
                        {acting ? <Spinner className="h-4 w-4" /> : <ThumbsUp size={14} />}
                        Autorizar
                      </button>
                      <button
                        onClick={() => { setRejectId(os.id); setRejectNote(""); setAuthErr(""); }}
                        disabled={acting}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-gray-700 text-slate-600 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-800 px-3.5 py-2 text-sm font-semibold transition disabled:opacity-50"
                      >
                        <ThumbsDown size={14} />
                        Recusar
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* OS aguardando seu aceite do termo de recebimento */}
        {!deliveryLoading && deliveryConfirmations.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <PackageCheck size={15} className="text-brand-500" />
              <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">
                OS aguardando seu aceite de recebimento ({deliveryConfirmations.length})
              </h2>
            </div>
            {deliveryConfirmations.map((os) => {
              const local = os.formData?.local || os.formData?.nomeEvento || null;
              return (
                <div key={os.id} className="card overflow-hidden">
                  <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-start gap-4">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                        style={{ backgroundColor: (os.tipo?.color || "#6366f1") + "22", color: os.tipo?.color || "#6366f1" }}
                      >
                        <ClipboardList size={18} />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs text-slate-400 dark:text-gray-500">{os.osNumber}</span>
                          <span className="rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 px-2 py-0.5 text-xs font-medium">
                            Aguardando aceite
                          </span>
                        </div>
                        <p className="font-semibold text-slate-900 dark:text-gray-100 text-sm mt-0.5">{os.tipo?.name}</p>
                        <p className="text-xs text-slate-500 dark:text-gray-400">
                          Aberta por {os.createdBy?.name}{os.unit ? ` · ${os.unit.name}` : ""}{local ? ` · ${local}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button
                        onClick={() => setActiveDeliveryOs(os)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-3.5 py-2 text-sm font-semibold transition"
                      >
                        <PackageCheck size={14} />
                        Ver termo e confirmar
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {activeDeliveryOs && (
          <DeliveryTermModal
            os={activeDeliveryOs}
            onClose={() => setActiveDeliveryOs(null)}
            onConfirmed={() => { setActiveDeliveryOs(null); loadDeliveryConfirmations(); }}
          />
        )}


        {/* Título */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-800 dark:text-gray-100">Meus chamados</h1>
            <p className="text-sm text-slate-500 dark:text-gray-400 mt-0.5">
              Olá, {user?.name?.split(" ")[0]}. Acompanhe o status dos seus chamados abertos.
            </p>
          </div>
          <button
            onClick={() => load(true)}
            disabled={refreshing}
            className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-brand-600 dark:text-gray-400 dark:hover:text-brand-400 transition disabled:opacity-50"
          >
            <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />
            Atualizar
          </button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: "Total",      value: tickets.length,  color: "text-slate-700 dark:text-gray-200" },
            { label: "Em aberto",  value: activeCount,     color: "text-brand-600 dark:text-brand-400" },
            { label: "Concluídos", value: completedCount,  color: "text-emerald-600 dark:text-emerald-400" },
          ].map((s) => (
            <div key={s.label} className="bg-white dark:bg-gray-900 rounded-xl border border-slate-200 dark:border-gray-700 p-4 text-center">
              <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
              <div className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Filtros */}
        <div className="flex flex-col sm:flex-row gap-3">
          {/* Tabs */}
          <div className="flex bg-white dark:bg-gray-900 rounded-lg border border-slate-200 dark:border-gray-700 p-1 gap-1">
            {TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`px-3 py-1.5 text-sm rounded-md font-medium transition whitespace-nowrap ${
                  tab === t.key
                    ? "bg-brand-600 text-white shadow-sm"
                    : "text-slate-600 dark:text-gray-400 hover:bg-slate-100 dark:hover:bg-gray-800"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Search */}
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por número, categoria..."
              className="w-full pl-9 pr-9 py-2 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm text-slate-700 dark:text-gray-200 placeholder-slate-400 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-brand-500 dark:focus:ring-brand-600"
            />
            {search && (
              <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-gray-300">
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Lista */}
        {loading ? (
          <div className="flex justify-center py-16"><Spinner /></div>
        ) : error ? (
          <div className="flex flex-col items-center gap-3 py-16 text-slate-500 dark:text-gray-400">
            <AlertCircle size={32} className="text-red-400" />
            <p className="text-sm">{error}</p>
            <button onClick={() => load()} className="text-sm text-brand-600 hover:underline dark:text-brand-400">Tentar novamente</button>
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-16 text-slate-500 dark:text-gray-400">
            <Ticket size={36} className="opacity-30" />
            <p className="text-sm">{search ? "Nenhum chamado encontrado para esta busca." : "Nenhum chamado nesta categoria."}</p>
            <Link to="/novo-chamado" className="text-sm text-brand-600 hover:underline dark:text-brand-400">
              Abrir novo chamado
            </Link>
          </div>
        ) : (
          <div className="space-y-2">
            {visible.map((t) => (
              <Link
                key={t.id}
                to={`/acompanhar/${t.ticketNumber}/${t.trackToken}`}
                className="flex items-center gap-4 bg-white dark:bg-gray-900 rounded-xl border border-slate-200 dark:border-gray-700 px-4 py-3.5 hover:border-brand-300 dark:hover:border-brand-700 hover:shadow-sm transition group"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-semibold text-slate-500 dark:text-gray-400">
                      #{t.ticketNumber}
                    </span>
                    <StatusBadge status={t.status} />
                    <ActiveOsTag activeWorkOrder={t.activeWorkOrder} />
                  </div>
                  <div className="mt-1 text-sm font-medium text-slate-700 dark:text-gray-200 truncate">
                    {t.category || "—"}
                    {t.department && (
                      <span className="ml-2 text-xs font-normal text-slate-400 dark:text-gray-500">
                        · {t.department}
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs text-slate-400 dark:text-gray-500">{formatTicketOpenRelative(t)}</div>
                  {t.completedAt && (
                    <div className="text-xs text-emerald-500 dark:text-emerald-400 mt-0.5">
                      Concluído {formatRelative(t.completedAt)}
                    </div>
                  )}
                </div>
                <ChevronRight size={16} className="text-slate-300 dark:text-gray-600 group-hover:text-brand-500 transition shrink-0" />
              </Link>
            ))}
          </div>
        )}

        {/* Botão abrir chamado */}
        <div className="pt-2 text-center">
          <Link
            to="/novo-chamado"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold shadow-sm transition"
          >
            <Ticket size={15} />
            Abrir novo chamado
          </Link>
        </div>
      </main>
    </div>
  );
}
