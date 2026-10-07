import { CheckCircle2, ChevronRight, ClipboardList, PackageCheck, RefreshCw, ShieldCheck, ThumbsDown, ThumbsUp, Ticket, UserCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../../lib/api";
import { useSocket } from "../../../context/SocketContext";
import { useAuth } from "../../../context/AuthContext";
import { Spinner, StatusBadge } from "../../../components/ui";
import DeliveryTermModal from "../../../components/DeliveryTermModal";
import ApprovalCard from "./ApprovalCard";
import AlertBalloon from "./AlertBalloon";

// ── View simplificada para Chefe de Setor ────────────────────────────────────
export default function ChefeDashboard() {
  const { user } = useAuth();
  const socketRef = useSocket();
  const [tickets,    setTickets]    = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [rejectId,   setRejectId]   = useState(null);
  const [rejectNote, setRejectNote] = useState("");
  const [acting,     setActing]     = useState(false);
  const [err,        setErr]        = useState("");

  // GTI chief state (when CHEFE_SETOR is also GTI chief)
  const isGtiChief = !!(user?.isGtiChief);
  const [gtiTickets,    setGtiTickets]    = useState([]);
  const [gtiRejectId,   setGtiRejectId]   = useState(null);
  const [gtiRejectNote, setGtiRejectNote] = useState("");
  const [gtiActing,     setGtiActing]     = useState(false);
  const [gtiErr,        setGtiErr]        = useState("");

  // OS aguardando autorização
  const [authorizations, setAuthorizations] = useState([]);
  const [authLoading,    setAuthLoading]    = useState(true);
  const [osRejectId,   setOsRejectId]   = useState(null);
  const [osRejectNote, setOsRejectNote] = useState("");
  const [osActing,     setOsActing]     = useState(false);
  const [osAuthErr,    setOsAuthErr]    = useState("");

  // OS aguardando aceite do termo de recebimento
  const [deliveryConfirmations, setDeliveryConfirmations] = useState([]);
  const [deliveryLoading,       setDeliveryLoading]       = useState(true);
  const [activeDeliveryOs,      setActiveDeliveryOs]      = useState(null);

  // Chamados abertos do setor — somente acompanhamento, sem chat (chefe não é atribuído
  // a chamados nem tem acesso à tela de detalhe/mensagens, que é fullStaffOnly)
  const [openTickets,        setOpenTickets]        = useState([]);
  const [openTicketsLoading, setOpenTicketsLoading]  = useState(true);

  async function loadOpenTickets() {
    try {
      const { data } = await api.get("/tickets", { params: { openDept: "true", limit: 100 } });
      setOpenTickets(data.tickets ?? []);
    } catch {}
    finally { setOpenTicketsLoading(false); }
  }

  async function loadDeliveryConfirmations() {
    try {
      const { data } = await api.get("/users/me/delivery-confirmations");
      setDeliveryConfirmations(data);
    } catch {}
    finally { setDeliveryLoading(false); }
  }

  async function loadAuthorizations() {
    try {
      const { data } = await api.get("/users/me/authorizations");
      setAuthorizations(data);
    } catch {}
    finally { setAuthLoading(false); }
  }

  async function decideAuth(osId, status, note) {
    setOsActing(true);
    setOsAuthErr("");
    try {
      await api.post(`/work-orders/${osId}/authorize`, { status, note: note || undefined });
      setOsRejectId(null);
      setOsRejectNote("");
      loadAuthorizations();
    } catch (e) {
      setOsAuthErr(e.response?.data?.error || "Erro ao processar autorização");
    } finally {
      setOsActing(false);
    }
  }

  async function load() {
    setLoading(true);
    try {
      const { data } = await api.get("/tickets");
      setTickets(data.tickets ?? data);
    } catch {}
    finally { setLoading(false); }
  }

  async function loadGti() {
    if (!isGtiChief) return;
    try {
      const { data } = await api.get("/tickets", { params: { pendingGti: "true", limit: 100 } });
      setGtiTickets(data.tickets ?? []);
    } catch {}
  }

  async function decideGtiChef(ticketId, status, note) {
    setGtiActing(true); setGtiErr("");
    try {
      await api.post(`/tickets/${ticketId}/approve`, { status, note: note || undefined });
      setGtiRejectId(null); setGtiRejectNote("");
      loadGti();
    } catch (e) {
      setGtiErr(e.response?.data?.error || "Erro ao processar aprovação");
    } finally { setGtiActing(false); }
  }

  useEffect(() => {
    load();
    loadGti();
    loadAuthorizations();
    loadDeliveryConfirmations();
    loadOpenTickets();
    const timer = setInterval(() => { load(); loadGti(); loadAuthorizations(); loadDeliveryConfirmations(); loadOpenTickets(); }, 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const s = socketRef?.current;
    if (!s) return;
    s.on("ticket:approval-needed", load);
    s.on("ticket:gti-approval-needed", loadGti);
    s.on("workorder:authorization-needed", loadAuthorizations);
    s.on("workorder:updated", loadAuthorizations);
    s.on("workorder:delivery-term-needed", loadDeliveryConfirmations);
    s.on("workorder:updated", loadDeliveryConfirmations);
    s.on("ticket:created", loadOpenTickets);
    s.on("ticket:updated", loadOpenTickets);
    return () => {
      s.off("ticket:approval-needed", load);
      s.off("ticket:gti-approval-needed", loadGti);
      s.off("workorder:authorization-needed", loadAuthorizations);
      s.off("workorder:updated", loadAuthorizations);
      s.off("workorder:delivery-term-needed", loadDeliveryConfirmations);
      s.off("workorder:updated", loadDeliveryConfirmations);
      s.off("ticket:created", loadOpenTickets);
      s.off("ticket:updated", loadOpenTickets);
    };
  }, [socketRef?.current]);

  async function decide(ticketId, status, note) {
    setActing(true);
    setErr("");
    try {
      await api.post(`/tickets/${ticketId}/approve`, { status, note: note || undefined });
      setRejectId(null);
      setRejectNote("");
      load();
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao processar aprovação");
    } finally {
      setActing(false);
    }
  }

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <AlertBalloon />

      {/* Modal de rejeição */}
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
                <h3 className="font-semibold text-slate-900 dark:text-gray-100">Reprovar solicitação</h3>
                <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">Informe o motivo (opcional)</p>
              </div>
            </div>
            <textarea
              rows={3}
              className="field-input resize-none w-full"
              placeholder="Motivo da reprovação..."
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              autoFocus
            />
            {err && <p className="text-sm text-red-600 dark:text-red-400">{err}</p>}
            <div className="flex gap-2 justify-end">
              <button onClick={() => { setRejectId(null); setErr(""); }} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
              <button
                onClick={() => decide(rejectId, "REJECTED", rejectNote)}
                disabled={acting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-50"
              >
                {acting ? <Spinner className="h-4 w-4" /> : <ThumbsDown size={14} />}
                Reprovar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de recusa de autorização de OS */}
      {osRejectId !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
          onClick={(e) => { if (e.target === e.currentTarget) setOsRejectId(null); }}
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
              value={osRejectNote}
              onChange={(e) => setOsRejectNote(e.target.value)}
              autoFocus
            />
            {osAuthErr && <p className="text-sm text-red-600 dark:text-red-400">{osAuthErr}</p>}
            <div className="flex gap-2 justify-end">
              <button onClick={() => { setOsRejectId(null); setOsAuthErr(""); }} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
              <button
                onClick={() => decideAuth(osRejectId, "REJECTED", osRejectNote)}
                disabled={osActing}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-50"
              >
                {osActing ? <Spinner className="h-4 w-4" /> : <ThumbsDown size={14} />}
                Recusar
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="max-w-3xl mx-auto p-4 md:p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-gray-100">
              Olá, {user?.name?.split(" ")[0]}
            </h1>
            <p className="text-sm text-slate-500 dark:text-gray-400 mt-0.5">
              Painel de aprovações — Chefe de Setor
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={load} className="flex items-center gap-1.5 text-sm text-slate-500 dark:text-gray-400 hover:text-slate-700 dark:hover:text-gray-200 transition">
              <RefreshCw size={14} /> Atualizar
            </button>
            <Link to="/novo-chamado" className="btn-primary text-sm py-1.5 px-3">
              + Abrir chamado
            </Link>
          </div>
        </div>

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
                        disabled={osActing}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-sm font-semibold transition disabled:opacity-50"
                      >
                        {osActing ? <Spinner className="h-4 w-4" /> : <ThumbsUp size={14} />}
                        Autorizar
                      </button>
                      <button
                        onClick={() => { setOsRejectId(os.id); setOsRejectNote(""); setOsAuthErr(""); }}
                        disabled={osActing}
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

        {/* Painel GTI (quando chefe de setor também é chefe da GTI) */}
        {isGtiChief && gtiTickets.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck size={15} className="text-brand-500" />
              <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">
                Aprovações de Eventos — GTI ({gtiTickets.length})
              </h2>
            </div>
            {gtiRejectId !== null && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
                onClick={(e) => { if (e.target === e.currentTarget) setGtiRejectId(null); }}>
                <div className="card w-full max-w-sm p-6 space-y-4">
                  <h3 className="font-semibold text-slate-900 dark:text-gray-100">Reprovar Evento</h3>
                  <textarea rows={3} className="field-input resize-none w-full"
                    placeholder="Motivo (opcional)" value={gtiRejectNote}
                    onChange={(e) => setGtiRejectNote(e.target.value)} autoFocus />
                  {gtiErr && <p className="text-sm text-red-600 dark:text-red-400">{gtiErr}</p>}
                  <div className="flex gap-2 justify-end">
                    <button onClick={() => setGtiRejectId(null)} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
                    <button onClick={() => decideGtiChef(gtiRejectId, "REJECTED", gtiRejectNote)} disabled={gtiActing}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-50">
                      {gtiActing ? <Spinner className="h-4 w-4" /> : <ThumbsDown size={14} />} Reprovar
                    </button>
                  </div>
                </div>
              </div>
            )}
            {gtiTickets.map((t) => (
              <ApprovalCard key={t.id} ticket={t}
                onApprove={() => decideGtiChef(t.id, "APPROVED")}
                onReject={() => { setGtiRejectId(t.id); setGtiRejectNote(""); setGtiErr(""); }}
                acting={gtiActing} />
            ))}
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
        ) : tickets.length === 0 ? (
          <div className="card p-10 text-center space-y-3">
            <div className="flex items-center justify-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-900/20">
                <CheckCircle2 className="h-8 w-8 text-emerald-500" />
              </span>
            </div>
            <p className="font-medium text-slate-700 dark:text-gray-300">
              Nenhum chamado aguardando sua aprovação
            </p>
            <p className="text-sm text-slate-400 dark:text-gray-500">
              Quando um chamado do seu setor precisar de autorização, ele aparecerá aqui.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-slate-500 dark:text-gray-400">
              {tickets.length} solicitaç{tickets.length === 1 ? "ão" : "ões"} aguardando sua aprovação
            </p>
            {tickets.map((t) => (
              <ApprovalCard
                key={t.id}
                ticket={t}
                onApprove={() => decide(t.id, "APPROVED")}
                onReject={() => { setRejectId(t.id); setRejectNote(""); setErr(""); }}
                acting={acting}
              />
            ))}
          </div>
        )}

        {/* Chamados abertos do setor — acompanhamento, sem ação (aprovação é a seção acima) */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Ticket size={15} className="text-brand-500" />
            <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">
              Chamados abertos do setor {!openTicketsLoading && `(${openTickets.length})`}
            </h2>
          </div>
          {openTicketsLoading ? (
            <div className="flex justify-center py-8"><Spinner className="h-6 w-6" /></div>
          ) : openTickets.length === 0 ? (
            <div className="card p-6 text-center text-sm text-slate-400 dark:text-gray-500">
              Nenhum chamado aberto no seu setor no momento.
            </div>
          ) : (
            <div className="card divide-y divide-slate-100 dark:divide-gray-800 overflow-hidden">
              {openTickets.map((t) => {
                // trackToken só vem preenchido quando o próprio chefe abriu o chamado (ver
                // ticketController.js) — só nesse caso ele pode entrar pra ver os dados e o
                // andamento; os demais chamados do setor ficam só na visualização da lista.
                const ownTicket = !!t.trackToken;
                const Row = ownTicket ? Link : "div";
                return (
                  <Row
                    key={t.id}
                    {...(ownTicket ? { to: `/acompanhar/${t.ticketNumber}/${t.trackToken}` } : {})}
                    className={`px-4 py-3 flex items-center gap-3 ${ownTicket ? "hover:bg-slate-50 dark:hover:bg-gray-800 transition" : ""}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs text-slate-400 dark:text-gray-500">{t.ticketNumber}</span>
                        <StatusBadge status={t.status} />
                        {ownTicket && (
                          <span className="rounded-full bg-brand-100 dark:bg-brand-900/30 text-brand-700 dark:text-brand-400 px-2 py-0.5 text-[11px] font-medium">
                            Aberto por você
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-medium text-slate-800 dark:text-gray-100 truncate mt-0.5">
                        {t.category?.name}{t.subcategory ? ` · ${t.subcategory.name}` : ""}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-gray-400 truncate">
                        {t.requesterName}{t.technician ? ` · técnico: ${t.technician.name}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-gray-500 shrink-0">
                      {t.openedAt ? new Date(t.openedAt).toLocaleDateString("pt-BR") : ""}
                      {ownTicket && <ChevronRight size={14} />}
                    </div>
                  </Row>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
