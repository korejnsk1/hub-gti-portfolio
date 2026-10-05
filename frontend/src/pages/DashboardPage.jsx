import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useSocket } from "../context/SocketContext";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import { StatusBadge, KpiCard, Spinner, TicketSkeletonRow, ActiveOsTag, Linkify } from "../components/ui";
import DeliveryTermModal from "../components/DeliveryTermModal";
import { formatTicketOpenElapsed } from "../lib/statuses";
import { isSlaBreached } from "../lib/sla";
import { OS_STATUS_LABEL, OS_STATUS_STYLE } from "../lib/osConstants";
import { useServerTick, serverNow } from "../lib/serverTime";
import {
  Ticket, AlertCircle, Activity, CheckCircle2,
  ChevronRight, ChevronUp, ChevronDown, Clock, RefreshCw, Filter, History,
  ShieldCheck, ThumbsUp, ThumbsDown, X, Search, Download, Megaphone, CalendarDays,
  ClipboardList, UserCheck, PackageCheck, RotateCcw, LayoutGrid, List,
} from "lucide-react";

function exportCsv(tickets) {
  const header = ["Número","Solicitante","Setor","Núcleo","Categoria","Subcategoria","Status","Técnico","Aberto em","Concluído em"];
  const rows = tickets.map((t) => [
    t.ticketNumber,
    t.requesterName,
    t.department,
    t.unit?.name ?? "",
    t.category?.name ?? "",
    t.subcategory?.name ?? "",
    t.status,
    t.technician?.name ?? "",
    t.openedAt ? new Date(t.openedAt).toLocaleString("pt-BR") : "",
    t.completedAt ? new Date(t.completedAt).toLocaleString("pt-BR") : "",
  ]);
  const csv = [header, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `chamados_${new Date().toISOString().slice(0,10)}.csv`; a.click();
  URL.revokeObjectURL(url);
}

const ACTIVE_STATUSES = ["OPEN", "VIEWED", "EN_ROUTE", "IN_SERVICE", "PAUSADO", "MANUTENCAO"];

// ── Persistência dos filtros avançados entre sessões ──────────────────────────
const FILTERS_KEY = "hd_dashboard_filters";
function loadSavedFilters() {
  try {
    const raw = localStorage.getItem(FILTERS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

const FILTER_TABS = [
  { key: "active",    label: "Ativos" },
  { key: "completed", label: "Concluídos" },
  { key: "cancelled", label: "Cancelados" },
  { key: "all",       label: "Todos" },
];

// ── Quadro kanban por núcleo → status ─────────────────────────────────────────
const VIEW_MODE_KEY  = "hd_dashboard_view_mode";
const NUCLEO_TAB_KEY = "hd_dashboard_nucleo_tab";

const NUCLEO_TABS = [
  { key: "NMT",     label: "NMT" },
  { key: "NIR",     label: "NIR" },
  { key: "NSS",     label: "NSS" },
  { key: "__null__", label: "GTI" },
];

// Duas colunas mesclam múltiplos status crus (Em Atendimento/Pausado) — por isso o
// StatusBadge continua aparecendo no card, diferente do quadro de OS (1:1 com o status)
const TICKET_BOARD_COLUMNS = [
  { key: "OPEN",           label: "Aberto",         statuses: ["OPEN"] },
  { key: "EM_ATENDIMENTO", label: "Em Atendimento", statuses: ["VIEWED", "EN_ROUTE", "IN_SERVICE"] },
  { key: "PAUSADO",        label: "Pausado",        statuses: ["PAUSADO", "MANUTENCAO"] },
  { key: "COMPLETED",      label: "Concluído",      statuses: ["COMPLETED"] },
  { key: "CANCELADO",      label: "Cancelado",      statuses: ["CANCELADO"] },
];
const STATUS_TO_COLUMN = TICKET_BOARD_COLUMNS.reduce((acc, col) => {
  col.statuses.forEach((s) => { acc[s] = col.key; });
  return acc;
}, {});
const COLUMN_STYLE = {
  OPEN:           "bg-slate-100 text-slate-700 dark:bg-gray-800 dark:text-gray-300",
  EM_ATENDIMENTO: "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300",
  PAUSADO:        "bg-zinc-100 text-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-300",
  COMPLETED:      "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  CANCELADO:      "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
};

function fmtDateShort(d) {
  if (!d) return null;
  return new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

const HIST_RANGES = [
  { key: "7",  label: "7 dias"  },
  { key: "30", label: "30 dias" },
  { key: "90", label: "90 dias" },
  { key: "0",  label: "Tudo"   },
];

// ── Chips de categoria ────────────────────────────────────────────────────────
const CAT_CHIP = {
  HARDWARE:  { on: "bg-orange-500 text-white border-orange-500",  off: "border-orange-200 dark:border-orange-800/60 text-orange-600 dark:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-900/20" },
  NETWORK:   { on: "bg-blue-500   text-white border-blue-500",    off: "border-blue-200   dark:border-blue-800/60   text-blue-600   dark:text-blue-400   hover:bg-blue-50   dark:hover:bg-blue-900/20"   },
  NETSERVER: { on: "bg-indigo-500 text-white border-indigo-500",  off: "border-indigo-200 dark:border-indigo-800/60 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/20" },
  SIGED:     { on: "bg-teal-500   text-white border-teal-500",    off: "border-teal-200   dark:border-teal-800/60   text-teal-600   dark:text-teal-400   hover:bg-teal-50   dark:hover:bg-teal-900/20"   },
  REMOTE:    { on: "bg-cyan-500   text-white border-cyan-500",    off: "border-cyan-200   dark:border-cyan-800/60   text-cyan-600   dark:text-cyan-400   hover:bg-cyan-50   dark:hover:bg-cyan-900/20"   },
  PRINTER:   { on: "bg-green-500  text-white border-green-500",   off: "border-green-200  dark:border-green-800/60  text-green-600  dark:text-green-400  hover:bg-green-50  dark:hover:bg-green-900/20"  },
  _default:  { on: "bg-slate-600  text-white border-slate-600",   off: "border-slate-200  dark:border-gray-700      text-slate-600  dark:text-gray-400   hover:bg-slate-50  dark:hover:bg-gray-800"      },
};

// ── Balão flutuante de comunicado ─────────────────────────────────────────────
const DISMISS_KEY = "dashAlertDismissed";

function AlertBalloon() {
  const [msg,     setMsg]     = useState("");
  const [visible, setVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    api.get("/config").then((r) => {
      const m = (r.data.homeAlertMessage || "").trim();
      if (!m) return;
      if (localStorage.getItem(DISMISS_KEY) === m) return;
      setMsg(m);
      setVisible(true);
    }).catch(() => {});
  }, []);

  function close(persist = false) {
    if (persist) localStorage.setItem(DISMISS_KEY, msg);
    setLeaving(true);
    setTimeout(() => setVisible(false), 260);
  }

  if (!visible || !msg) return null;

  return (
    <div
      className={`fixed left-6 md:left-72 top-1/2 -translate-y-1/2 z-40 w-72 transition-all duration-260 ${
        leaving ? "opacity-0 -translate-x-2" : "opacity-100 translate-x-0"
      }`}
    >
      {/* Balão */}
      <div className="relative rounded-2xl bg-white dark:bg-gray-900 border-l-4 border-l-amber-400 dark:border-l-amber-500 border border-amber-200 dark:border-amber-700/60 shadow-xl shadow-black/10 dark:shadow-black/40">

        {/* Cabeçalho */}
        <div className="flex items-center gap-2 px-4 pt-3.5 pb-2 border-b border-amber-100 dark:border-amber-700/30">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400">
            <Megaphone size={13} />
          </span>
          <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wide">Comunicado</span>
          <button
            onClick={() => close(false)}
            className="ml-auto flex h-5 w-5 items-center justify-center rounded-md text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-gray-300 hover:bg-slate-100 dark:hover:bg-gray-700 transition"
            title="Fechar"
          >
            <X size={11} />
          </button>
        </div>

        {/* Mensagem */}
        <div className="px-4 py-3">
          <p className="text-sm text-slate-700 dark:text-gray-200 leading-relaxed">{msg}</p>
        </div>

        {/* Rodapé */}
        <div className="px-4 pb-3.5">
          <button
            onClick={() => close(true)}
            className="text-[11px] text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-gray-300 underline underline-offset-2 transition"
          >
            Não mostrar mais
          </button>
        </div>
      </div>
    </div>
  );
}

// ── View simplificada para Chefe de Setor ────────────────────────────────────
function ChefeDashboard() {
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
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950">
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

// ── Card de aprovação ──────────────────────────────────────────────────────
function ApprovalCard({ ticket, onApprove, onReject, acting }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-start gap-4">
        {/* Ícone + info principal */}
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400">
            <ShieldCheck size={18} />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs text-slate-400 dark:text-gray-500">{ticket.ticketNumber}</span>
              <span className="rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 px-2 py-0.5 text-xs font-medium">Aguardando aprovação</span>
            </div>
            <p className="font-semibold text-slate-900 dark:text-gray-100 text-sm mt-0.5">{ticket.requesterName}</p>
            <p className="text-xs text-slate-500 dark:text-gray-400">{ticket.department} · {ticket.category?.name} → {ticket.subcategory?.name}</p>
            <p className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">
              <Clock size={10} className="inline mr-1" />
              {new Date(ticket.openedAt).toLocaleString("pt-BR")}
            </p>
          </div>
        </div>

        {/* Ações */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={onApprove}
            disabled={acting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 text-xs font-semibold transition disabled:opacity-50"
          >
            <ThumbsUp size={13} /> Aprovar
          </button>
          <button
            onClick={onReject}
            disabled={acting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-900/40 text-red-700 dark:text-red-400 ring-1 ring-red-200 dark:ring-red-800 px-3 py-2 text-xs font-semibold transition disabled:opacity-50"
          >
            <ThumbsDown size={13} /> Reprovar
          </button>
        </div>
      </div>

      {/* Detalhes expandíveis */}
      {ticket.freeTextDescription && (
        <>
          <button
            onClick={() => setExpanded((v) => !v)}
            className="w-full px-5 py-2 text-xs text-brand-600 dark:text-brand-400 hover:underline text-left border-t border-slate-100 dark:border-gray-700"
          >
            {expanded ? "Ocultar detalhes ▲" : "Ver detalhes da solicitação ▼"}
          </button>
          {expanded && (
            <div className="px-5 pb-4">
              <div className="rounded-xl bg-slate-50 dark:bg-gray-800 border border-slate-200 dark:border-gray-700 px-4 py-3">
                <p className="text-xs font-medium text-slate-500 dark:text-gray-400 mb-1">Dados informados pelo solicitante</p>
                <p className="text-sm text-slate-700 dark:text-gray-200 whitespace-pre-wrap"><Linkify text={ticket.freeTextDescription} /></p>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function OsStatusBadge({ status }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${OS_STATUS_STYLE[status] || "bg-slate-100 text-slate-600"}`}>
      {OS_STATUS_LABEL[status] || status}
    </span>
  );
}

function fmtEventRange(start, end) {
  const fmt = (raw) => new Date(`${raw.slice(0, 10)}T00:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  const s = fmt(start);
  if (!end || end.slice(0, 10) === start.slice(0, 10)) return s;
  return `${s} – ${fmt(end)}`;
}

// ── Card "Meus eventos" (TECHNICIAN e ADMIN — ambos podem ser atribuídos a OS) ──
function MyEventsCard() {
  const [events, setEvents]   = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const pad = (n) => String(n).padStart(2, "0");
    const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const from = new Date(); from.setHours(0, 0, 0, 0);
    const to = new Date(from); to.setDate(to.getDate() + 60);

    api.get("/work-orders/calendar", { params: { from: fmt(from), to: fmt(to), mine: 1 } })
      .then((res) => setEvents([...res.data].sort((a, b) => new Date(a.eventDate) - new Date(b.eventDate))))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="card p-6 flex justify-center"><Spinner className="h-6 w-6" /></div>;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CalendarDays size={15} className="text-brand-500" />
          <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">
            Meus eventos{events.length > 0 ? ` (${events.length})` : ""}
          </h2>
        </div>
        <Link to="/painel/calendario" className="text-xs text-brand-600 dark:text-brand-400 hover:underline font-medium">
          Ver calendário
        </Link>
      </div>

      {events.length === 0 ? (
        <div className="card p-6 text-center text-sm text-slate-400 dark:text-gray-500">
          Nenhum evento atribuído nos próximos dias
        </div>
      ) : (
        <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
          {events.map((ev) => (
            <Link
              key={ev.id}
              to={`/painel/os/${ev.id}`}
              className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-gray-800/60 transition"
            >
              <div className="w-1 self-stretch rounded-full shrink-0" style={{ backgroundColor: ev.tipo?.color || "#6366f1" }} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-800 dark:text-gray-100 truncate">{ev.title}</p>
                <p className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">{fmtEventRange(ev.eventDate, ev.eventEndDate)}</p>
              </div>
              <OsStatusBadge status={ev.status} />
              <ChevronRight size={15} className="text-slate-300 dark:text-gray-600 shrink-0" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default function DashboardPage() {
  const socket  = useSocket();
  const addToast = useToast();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  // CHEFE_SETOR vê view simplificada
  if (user?.role === "CHEFE_SETOR") return <ChefeDashboard />;

  const isAdmin = user?.role === "ADMIN";
  const isTechnician = user?.role === "TECHNICIAN";
  useServerTick(60000);

  // ── Quadro kanban por núcleo → status ──
  const [viewMode, setViewMode] = useState(() => localStorage.getItem(VIEW_MODE_KEY) || "board");
  useEffect(() => { localStorage.setItem(VIEW_MODE_KEY, viewMode); }, [viewMode]);

  const [nucleoTab, setNucleoTab] = useState(() => localStorage.getItem(NUCLEO_TAB_KEY) || "NMT");
  useEffect(() => { localStorage.setItem(NUCLEO_TAB_KEY, nucleoTab); }, [nucleoTab]);

  // Técnico: sempre escopado ao seu próprio núcleo (nunca cai pro quadro geral se null).
  // Admin: escopado pela aba selecionada.
  const effectiveNucleo = isTechnician ? (user?.nucleoResponsavel || null) : (isAdmin ? nucleoTab : null);

  // ── Aprovações pendentes apenas para ADMIN que também é chefe de setor ──
  const adminDeptId = isAdmin ? (user?.department?.id ?? null) : null;
  const [pendingApprovals, setPendingApprovals]   = useState([]);
  const [approvalRejectId, setApprovalRejectId]   = useState(null);
  const [approvalRejectNote, setApprovalRejectNote] = useState("");
  const [approvalActing, setApprovalActing]       = useState(false);
  const [approvalErr, setApprovalErr]             = useState("");

  const loadPendingApprovals = useCallback(async () => {
    if (!adminDeptId) return;
    try {
      const { data } = await api.get("/tickets", { params: { pendingForDept: adminDeptId, limit: 100 } });
      setPendingApprovals(data.tickets ?? []);
    } catch {}
  }, [adminDeptId]);

  useEffect(() => { loadPendingApprovals(); }, [loadPendingApprovals]);

  // ── Aprovações de Eventos pendentes para Chefe da GTI ──
  const isGtiChief = !!(user?.isGtiChief);
  const [gtiApprovals, setGtiApprovals]         = useState([]);
  const [gtiRejectId, setGtiRejectId]           = useState(null);
  const [gtiRejectNote, setGtiRejectNote]       = useState("");
  const [gtiActing, setGtiActing]               = useState(false);
  const [gtiErr, setGtiErr]                     = useState("");

  const loadGtiApprovals = useCallback(async () => {
    if (!isGtiChief) return;
    try {
      const { data } = await api.get("/tickets", { params: { pendingGti: "true", limit: 100 } });
      setGtiApprovals(data.tickets ?? []);
    } catch {}
  }, [isGtiChief]);

  useEffect(() => { loadGtiApprovals(); }, [loadGtiApprovals]);

  async function decideGti(ticketId, status, note) {
    setGtiActing(true);
    setGtiErr("");
    try {
      await api.post(`/tickets/${ticketId}/approve`, { status, note: note || undefined });
      setGtiRejectId(null);
      setGtiRejectNote("");
      loadGtiApprovals();
    } catch (e) {
      setGtiErr(e.response?.data?.error || "Erro ao processar aprovação");
    } finally {
      setGtiActing(false);
    }
  }

  async function decideApproval(ticketId, status, note) {
    setApprovalActing(true);
    setApprovalErr("");
    try {
      await api.post(`/tickets/${ticketId}/approve`, { status, note: note || undefined });
      setApprovalRejectId(null);
      setApprovalRejectNote("");
      loadPendingApprovals();
    } catch (e) {
      setApprovalErr(e.response?.data?.error || "Erro ao processar aprovação");
    } finally {
      setApprovalActing(false);
    }
  }

  const [tickets, setTickets]         = useState([]);
  const [reopenedTickets, setReopenedTickets] = useState([]);
  const [history, setHistory]         = useState([]);
  const [histCursor, setHistCursor]   = useState(null);
  const [histHasMore, setHistHasMore] = useState(false);
  const [loading, setLoading]         = useState(true);
  const [histLoading, setHistLoading] = useState(false);
  const VALID_TABS = ["active", "completed", "cancelled", "all", "history"];
  const [filter, setFilter]           = useState(() => {
    const tab = searchParams.get("tab");
    return VALID_TABS.includes(tab) ? tab : "active";
  });
  const [histRange, setHistRange]     = useState("30");
  const [lastUpdated, setLastUpdated] = useState(new Date());
  const [searchQuery, setSearchQuery] = useState("");
  const [showFilters, setShowFilters] = useState(true);

  // Filtros avançados
  const [departments, setDepartments]     = useState([]);
  const [categories, setCategories]       = useState([]);
  const [units, setUnits]                 = useState([]);
  const [technicians, setTechnicians]     = useState([]);
  const savedFilters = loadSavedFilters();
  const [deptFilter, setDeptFilter]         = useState(savedFilters.deptFilter || "");
  const [categoryFilter, setCategoryFilter] = useState(savedFilters.categoryFilter || "");
  const [priorityFilter, setPriorityFilter] = useState(savedFilters.priorityFilter || "");
  const [unitFilter, setUnitFilter]         = useState(savedFilters.unitFilter || "");
  const [techFilter, setTechFilter]         = useState(savedFilters.techFilter || "");
  const [slaFilter, setSlaFilter]           = useState(savedFilters.slaFilter || "");
  const [dateFrom, setDateFrom]             = useState(savedFilters.dateFrom || "");
  const [dateTo, setDateTo]                 = useState(savedFilters.dateTo || "");

  // Persiste os filtros avançados (exceto busca e aba, que já persistem por outros meios)
  useEffect(() => {
    localStorage.setItem(FILTERS_KEY, JSON.stringify({
      deptFilter, categoryFilter, priorityFilter, unitFilter, techFilter, slaFilter, dateFrom, dateTo,
    }));
  }, [deptFilter, categoryFilter, priorityFilter, unitFilter, techFilter, slaFilter, dateFrom, dateTo]);

  const load = useCallback(async () => {
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const activeParams = {};
      // Concluídos do dia pela data de CONCLUSÃO — independe de quando o chamado foi aberto
      const completedParams = { status: "COMPLETED", completedFrom: today.toISOString(), limit: 500 };
      if (categoryFilter) {
        activeParams.categoryId = categoryFilter;
        completedParams.categoryId = categoryFilter;
      }
      // Busca sempre completa (sem escopo de núcleo) pra Quadro e Lista partirem do
      // mesmo conjunto de chamados — o núcleo filtra só na exibição do Quadro (useMemo
      // "visible" abaixo). Antes essa busca era escopada por núcleo só no modo Quadro,
      // o que fazia um chamado de outro núcleo nunca ser buscado nesse modo — e por isso
      // "sumir" do Quadro mas continuar aparecendo na Lista.

      // Ativos: sem filtro de data (mostra todos em aberto independente de quando foram criados)
      // Concluídos: todos os concluídos hoje (mesmo os abertos em outro dia ou mês)
      // Reabertos: busca à parte (ver comentário em reopened=true no backend) — a listagem
      // de ativos ordena por openedAt (data original) e corta em 500, então um chamado antigo
      // reaberto pode ficar fora da janela mesmo estando ativo de novo
      const [activeRes, completedRes, reopenedRes] = await Promise.all([
        api.get("/tickets", { params: { ...activeParams, limit: 500 } }),
        api.get("/tickets", { params: completedParams }),
        api.get("/tickets", { params: { reopened: "true", limit: 100 } }),
      ]);

      const reopenedActive = reopenedRes.data.tickets.filter((t) => ACTIVE_STATUSES.includes(t.status));
      const reopenedIds    = new Set(reopenedActive.map((t) => t.id));

      // Exclui os reabertos da busca geral aqui só pra não duplicar linhas dentro do
      // MESMO array (reopenedAt nunca é limpo — ver comentário no reopenTicket — então um
      // chamado reaberto fica pra sempre na busca "reopened=true", mesmo depois de mudar de
      // status várias vezes). Eles voltam logo abaixo via reopenedActive, agora computados
      // à parte, pra também aparecerem na coluna/seção do status atual (pausado, em
      // atendimento etc.) — não só na seção "Chamados reabertos", que continua existindo
      // como destaque, sem ser o único lugar onde o chamado aparece.
      const activeTickets    = activeRes.data.tickets.filter((t) => (ACTIVE_STATUSES.includes(t.status) || t.status === "CANCELADO") && !reopenedIds.has(t.id));
      const completedTickets = completedRes.data.tickets;

      setTickets([...activeTickets, ...completedTickets, ...reopenedActive]);
      setReopenedTickets(reopenedActive);
      setLastUpdated(new Date());
    } finally {
      setLoading(false);
    }
  }, [categoryFilter]);

  const loadHistory = useCallback(async (append = false, cursor = null) => {
    setHistLoading(true);
    try {
      const params = { status: "COMPLETED", limit: 50 };
      if (dateFrom || dateTo) {
        // Intervalo escolhido no filtro avançado tem prioridade sobre o range rápido (7/30/90/tudo)
        if (dateFrom) params.from = new Date(dateFrom + "T00:00:00").toISOString();
        if (dateTo)   params.to   = new Date(dateTo   + "T23:59:59").toISOString();
      } else if (histRange !== "0") {
        const from = new Date(Date.now() - Number(histRange) * 86400000);
        from.setHours(0, 0, 0, 0);
        params.from = from.toISOString();
      }
      if (unitFilter)     params.unitId       = unitFilter;
      if (categoryFilter) params.categoryId   = categoryFilter;
      if (deptFilter)     params.department   = deptFilter;
      if (techFilter)     params.technicianId = techFilter;
      if (cursor) params.cursor = cursor;
      const res = await api.get("/tickets", { params });
      const { tickets: rows, nextCursor } = res.data;
      setHistory((prev) => append ? [...prev, ...rows] : rows);
      setHistCursor(nextCursor);
      setHistHasMore(!!nextCursor);
    } finally {
      setHistLoading(false);
    }
  }, [histRange, dateFrom, dateTo, unitFilter, categoryFilter, deptFilter, techFilter]);

  // Persiste a aba selecionada na URL (permite voltar com o botão do browser e usar nav(-1))
  function changeFilter(newFilter) {
    setFilter(newFilter);
    const params = {};
    if (newFilter !== "active") params.tab = newFilter;
    setSearchParams(params, { replace: true });
  }

  // Sincroniza a aba a partir de mudanças na URL (botão voltar/avançar do browser)
  useEffect(() => {
    const urlTab = searchParams.get("tab");
    const resolved = VALID_TABS.includes(urlTab) ? urlTab : "active";
    if (resolved !== filter) setFilter(resolved);
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  // Carrega filtros disponíveis
  useEffect(() => {
    api.get("/departments").then((r) => setDepartments(r.data));
    api.get("/categories").then((r) => setCategories(r.data));
    api.get("/units").then((r) => setUnits(r.data));
    api.get("/technicians").then((r) => setTechnicians(r.data));
  }, []);

  // Carrega histórico ao trocar para essa aba ou mudar o período/filtros
  useEffect(() => {
    if (filter === "history") { setHistory([]); setHistCursor(null); loadHistory(false, null); }
  }, [filter, loadHistory, histRange, dateFrom, dateTo, unitFilter, categoryFilter, deptFilter, techFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  // Carrega tickets e escuta socket (sem polling)
  useEffect(() => {
    load();
  }, [load]);

  // Recarrega ao voltar para esta aba do browser (visibilidade)
  useEffect(() => {
    const handler = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, [load]);

  const loadDebounceRef = useRef(null);
  const [unreadMsgs, setUnreadMsgs] = useState({});

  function clearTicketUnread(ticketId) {
    setUnreadMsgs((prev) => { const n = { ...prev }; delete n[ticketId]; return n; });
  }

  useEffect(() => {
    const s = socket?.current;
    if (!s) return;

    // Mesmas regras de escopo do SocketContext (som/notificação do SO): técnico só é
    // avisado do próprio núcleo, e só de chamados que ele mesmo atende. Sem isso, o toast
    // e o badge de não lidos aqui do Dashboard disparavam pra QUALQUER chamado, de
    // qualquer núcleo e atribuído a qualquer pessoa — daí "aparecer" chamado alheio.
    const onCreated = ({ ticketNumber, fromUserId, nucleoResponsavel }) => {
      if (fromUserId != null && Number(fromUserId) === user?.id) { load(); return; }
      if (isTechnician && user?.nucleoResponsavel && nucleoResponsavel && nucleoResponsavel !== user.nucleoResponsavel) { load(); return; }
      addToast({ message: `Novo chamado: ${ticketNumber}`, type: "info" });
      load();
    };

    const onUpdated = () => {
      clearTimeout(loadDebounceRef.current);
      loadDebounceRef.current = setTimeout(() => load(), 300);
    };
    const onDeleted  = ({ id }) => setTickets((prev) => prev.filter((t) => t.id !== id));
    const onMessage  = ({ ticketId, fromUserId, nucleoResponsavel, assignedTechId }) => {
      // Mensagem de staff pro solicitante não conta como "não lida" pra equipe — só a
      // resposta do PRÓPRIO solicitante deve gerar badge (mesma regra do SocketContext)
      if (fromUserId != null) return;
      if (isTechnician && user?.nucleoResponsavel && nucleoResponsavel && nucleoResponsavel !== user.nucleoResponsavel) return;
      if (assignedTechId != null && Number(assignedTechId) !== user?.id) return;
      setUnreadMsgs((prev) => ({ ...prev, [ticketId]: (prev[ticketId] || 0) + 1 }));
    };

    s.on("ticket:created", onCreated);
    s.on("ticket:updated", onUpdated);
    // OS mudando de status (ex: Recolhimento iniciando) também muda a tag exibida no
    // chamado, mesmo quando isso não dispara ticket:updated (só Manutenção/Entrega disparam)
    s.on("workorder:updated", onUpdated);
    s.on("ticket:deleted", onDeleted);
    s.on("ticket:message",  onMessage);
    return () => {
      s.off("ticket:created", onCreated);
      s.off("ticket:updated", onUpdated);
      s.off("workorder:updated", onUpdated);
      s.off("ticket:deleted", onDeleted);
      s.off("ticket:message",  onMessage);
    };
  }, [socket, load, addToast, user?.id, user?.nucleoResponsavel, isTechnician]);

  // KPI counts — respeitam todos os filtros ativos
  const kpiBase = useMemo(() => {
    let base = tickets;
    if (categoryFilter) base = base.filter((t) => String(t.category?.id) === categoryFilter);
    if (deptFilter)      base = base.filter((t) => t.department === deptFilter);
    if (unitFilter)      base = base.filter((t) => String(t.unit?.id) === unitFilter);
    if (techFilter)      base = base.filter((t) => String(t.technician?.id) === techFilter);
    if (dateFrom) {
      const from = new Date(dateFrom + "T00:00:00");
      base = base.filter((t) => new Date(t.openedAt) >= from);
    }
    if (dateTo) {
      const to = new Date(dateTo + "T23:59:59");
      base = base.filter((t) => new Date(t.openedAt) <= to);
    }
    if (priorityFilter)  base = base.filter((t) => t.priority === priorityFilter);
    if (slaFilter)       base = base.filter((t) => slaFilter === "atrasado" ? isSlaBreached(t) : (t.slaDeadline && !isSlaBreached(t)));
    return base;
  }, [tickets, categoryFilter, deptFilter, unitFilter, techFilter, dateFrom, dateTo, priorityFilter, slaFilter]);
  const active    = useMemo(() => kpiBase.filter((t) => ACTIVE_STATUSES.includes(t.status)), [kpiBase]);
  const completed = useMemo(() => kpiBase.filter((t) => t.status === "COMPLETED"), [kpiBase]);
  const cancelled = useMemo(() => kpiBase.filter((t) => t.status === "CANCELADO"), [kpiBase]);
  const noUnit    = useMemo(() => kpiBase.filter((t) => ACTIVE_STATUSES.includes(t.status) && !t.unit), [kpiBase]);
  const todayTotal = useMemo(() => {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    return kpiBase.filter((t) => new Date(t.openedAt) >= start);
  }, [kpiBase]);

  // Filtro de exibição + ordenação por prioridade
  const PRIORITY_WEIGHT = { URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
  const boardBlocked = viewMode === "board" && filter !== "history" && isTechnician && !effectiveNucleo;

  const visible = useMemo(() => {
    let result = (viewMode === "board" && filter !== "history") ? tickets
               : filter === "active"    ? active
               : filter === "completed" ? completed
               : filter === "cancelled" ? cancelled
               : filter === "history"   ? history
               : tickets;
    // Núcleo escopa só a exibição do Quadro (client-side) — Lista sempre mostra tudo
    // que o escopo de role já permite, sem essa restrição adicional
    if (viewMode === "board" && filter !== "history" && effectiveNucleo) {
      result = result.filter((t) =>
        effectiveNucleo === "__null__" ? t.nucleoResponsavel == null : t.nucleoResponsavel === effectiveNucleo
      );
    }
    if (categoryFilter && filter !== "history") result = result.filter((t) => String(t.category?.id) === categoryFilter);
    if (deptFilter && filter !== "history") result = result.filter((t) => t.department === deptFilter);
    if (unitFilter && filter !== "history") result = result.filter((t) => String(t.unit?.id) === unitFilter);
    if (techFilter && filter !== "history") result = result.filter((t) => String(t.technician?.id) === techFilter);
    if (dateFrom) {
      const from = new Date(dateFrom + "T00:00:00");
      result = result.filter((t) => new Date(t.openedAt) >= from);
    }
    if (dateTo) {
      const to = new Date(dateTo + "T23:59:59");
      result = result.filter((t) => new Date(t.openedAt) <= to);
    }
    if (priorityFilter) result = result.filter((t) => t.priority === priorityFilter);
    if (slaFilter) result = result.filter((t) => slaFilter === "atrasado" ? isSlaBreached(t) : (t.slaDeadline && !isSlaBreached(t)));
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter((t) =>
        t.ticketNumber?.toLowerCase().includes(q) ||
        t.requesterName?.toLowerCase().includes(q) ||
        t.department?.toLowerCase().includes(q) ||
        t.category?.name?.toLowerCase().includes(q)
      );
    }
    if (filter !== "history") {
      result = [...result].sort((a, b) => {
        const pw = (PRIORITY_WEIGHT[b.priority] ?? 2) - (PRIORITY_WEIGHT[a.priority] ?? 2);
        if (pw !== 0) return pw;
        return new Date(b.openedAt) - new Date(a.openedAt);
      });
    }
    return result;
  }, [viewMode, filter, active, completed, history, tickets, effectiveNucleo, categoryFilter, deptFilter, unitFilter, techFilter, dateFrom, dateTo, priorityFilter, slaFilter, searchQuery]);

  // Agrupar por unidade (modo lista)
  const byUnit = useMemo(() => visible.reduce((acc, t) => {
    const key = t.unit?.name || "__sem_unidade__";
    (acc[key] = acc[key] || []).push(t);
    return acc;
  }, {}), [visible]);

  const sortedUnits = useMemo(() =>
    Object.entries(byUnit).sort(([a]) => a === "__sem_unidade__" ? -1 : 1),
  [byUnit]);

  // Bucketizar por coluna de status (modo quadro)
  const columns = useMemo(() => TICKET_BOARD_COLUMNS.reduce((acc, col) => {
    acc[col.key] = visible.filter((t) => STATUS_TO_COLUMN[t.status] === col.key);
    return acc;
  }, {}), [visible]);

  const now = new Date();
  const dateLabel = now.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  const hasFilters = deptFilter || categoryFilter || priorityFilter || dateFrom || dateTo || unitFilter || techFilter || slaFilter;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950">
      <AlertBalloon />

      <main className={`mx-auto p-4 md:p-6 space-y-5 ${viewMode === "board" && filter !== "history" ? "max-w-[1800px]" : "max-w-6xl"}`}>

        {/* Cabeçalho */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100 capitalize">{dateLabel}</h1>
            <p className="text-xs text-slate-400 dark:text-gray-500 mt-0.5 flex items-center gap-1.5">
              <Clock size={11} />
              Atualizado às {lastUpdated.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
              <span className="text-slate-300 dark:text-gray-600">·</span>
              {visible.length} chamado{visible.length !== 1 ? "s" : ""}
            </p>
          </div>
          <button
            onClick={load}
            className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-gray-400 hover:text-brand-600 dark:hover:text-brand-400 transition"
          >
            <RefreshCw size={13} />
            Atualizar
          </button>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard title="Total hoje"    value={todayTotal.length} icon={Ticket}       sub={`${active.length} ativo${active.length !== 1 ? "s" : ""}`} />
          <KpiCard title="Em andamento" value={active.length}     icon={Activity} />
          <KpiCard title="Concluídos"   value={completed.length}  icon={CheckCircle2} sub={todayTotal.length ? `${Math.round((completed.length / todayTotal.length) * 100)}% de hoje` : "—"} />
          <KpiCard title="Sem unidade"  value={noUnit.length}     icon={AlertCircle}  highlight={noUnit.length > 0} />
        </div>

        {/* ── Chamados reabertos — separados da lista geral pois openedAt (data original)
             pode cair fora da janela de recência da listagem principal ── */}
        {reopenedTickets.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <RotateCcw size={15} className="text-amber-500" />
              <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">
                Chamados reabertos ({reopenedTickets.length})
              </h2>
            </div>
            <div className="card divide-y divide-slate-100 dark:divide-gray-700/60 border-amber-200 dark:border-amber-800/60">
              {reopenedTickets.map((t) => (
                <TicketRow key={t.id} ticket={t} unreadMsgCount={unreadMsgs[t.id] || 0} onClearUnread={() => clearTicketUnread(t.id)} />
              ))}
            </div>
          </div>
        )}

        {/* ── Meus eventos (técnicos e admins, que também podem ser atribuídos a OS) ── */}
        {(isTechnician || isAdmin) && <MyEventsCard />}

        {/* ── Aprovações de Eventos (Chefe da GTI) ── */}
        {isGtiChief && gtiApprovals.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck size={15} className="text-brand-500" />
              <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">
                Aprovações de Eventos — GTI ({gtiApprovals.length})
              </h2>
            </div>

            {gtiRejectId !== null && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
                onClick={(e) => { if (e.target === e.currentTarget) setGtiRejectId(null); }}>
                <div className="card w-full max-w-sm p-6 space-y-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400">
                      <ThumbsDown size={18} />
                    </span>
                    <div>
                      <h3 className="font-semibold text-slate-900 dark:text-gray-100">Reprovar Solicitação de Evento</h3>
                      <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">Informe o motivo (opcional)</p>
                    </div>
                  </div>
                  <textarea rows={3} className="field-input resize-none w-full"
                    placeholder="Motivo da reprovação..." value={gtiRejectNote}
                    onChange={(e) => setGtiRejectNote(e.target.value)} autoFocus />
                  {gtiErr && <p className="text-sm text-red-600 dark:text-red-400">{gtiErr}</p>}
                  <div className="flex gap-2 justify-end">
                    <button onClick={() => { setGtiRejectId(null); setGtiErr(""); }} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
                    <button onClick={() => decideGti(gtiRejectId, "REJECTED", gtiRejectNote)}
                      disabled={gtiActing}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-50">
                      {gtiActing ? <Spinner className="h-4 w-4" /> : <ThumbsDown size={14} />} Reprovar
                    </button>
                  </div>
                </div>
              </div>
            )}

            {gtiApprovals.map((t) => (
              <ApprovalCard key={t.id} ticket={t}
                onApprove={() => decideGti(t.id, "APPROVED")}
                onReject={() => { setGtiRejectId(t.id); setGtiRejectNote(""); setGtiErr(""); }}
                acting={gtiActing} />
            ))}
          </div>
        )}

        {/* ── Aprovações pendentes (admin que é chefe de setor) ── */}
        {adminDeptId && pendingApprovals.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck size={15} className="text-amber-500" />
              <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">
                Aprovações pendentes do seu setor ({pendingApprovals.length})
              </h2>
            </div>

            {/* Modal rejeição */}
            {approvalRejectId !== null && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
                onClick={(e) => { if (e.target === e.currentTarget) setApprovalRejectId(null); }}>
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
                  <textarea rows={3} className="field-input resize-none w-full"
                    placeholder="Motivo da reprovação..." value={approvalRejectNote}
                    onChange={(e) => setApprovalRejectNote(e.target.value)} autoFocus />
                  {approvalErr && <p className="text-sm text-red-600 dark:text-red-400">{approvalErr}</p>}
                  <div className="flex gap-2 justify-end">
                    <button onClick={() => { setApprovalRejectId(null); setApprovalErr(""); }} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
                    <button onClick={() => decideApproval(approvalRejectId, "REJECTED", approvalRejectNote)}
                      disabled={approvalActing}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-50">
                      {approvalActing ? <Spinner className="h-4 w-4" /> : <ThumbsDown size={14} />} Reprovar
                    </button>
                  </div>
                </div>
              </div>
            )}

            {pendingApprovals.map((t) => (
              <ApprovalCard key={t.id} ticket={t}
                onApprove={() => decideApproval(t.id, "APPROVED")}
                onReject={() => { setApprovalRejectId(t.id); setApprovalRejectNote(""); setApprovalErr(""); }}
                acting={approvalActing} />
            ))}
          </div>
        )}

        {/* Filtros */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-gray-700 pb-1">
            {/* No modo quadro as colunas já são o agrupamento por status — abas ficam redundantes */}
            {viewMode === "list" && FILTER_TABS.map((tab) => (
              <button
                key={tab.key}
                onClick={() => changeFilter(tab.key)}
                className={`relative pb-2 text-sm font-medium transition ${
                  filter === tab.key
                    ? "text-brand-600 dark:text-brand-400"
                    : "text-slate-500 dark:text-gray-400 hover:text-slate-700 dark:hover:text-gray-200"
                }`}
              >
                {tab.label}
                {filter === tab.key && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-brand-600 dark:bg-brand-400" />
                )}
              </button>
            ))}
            {(isAdmin || isTechnician) && (
              <button
                onClick={() => changeFilter(filter === "history" ? "active" : "history")}
                className={`relative pb-2 text-sm font-medium transition flex items-center gap-1 ${viewMode === "board" ? "ml-auto" : ""} ${
                  filter === "history"
                    ? "text-brand-600 dark:text-brand-400"
                    : "text-slate-500 dark:text-gray-400 hover:text-slate-700 dark:hover:text-gray-200"
                }`}
              >
                <History size={13} />
                Histórico
                {filter === "history" && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-brand-600 dark:bg-brand-400" />
                )}
              </button>
            )}
          </div>

          {/* Seletor de período — só na aba Histórico */}
          {filter === "history" && (
            <div className="flex items-center gap-2 pt-1">
              <span className="text-xs text-slate-400 dark:text-gray-500">Período:</span>
              {HIST_RANGES.map((r) => (
                <button
                  key={r.key}
                  onClick={() => setHistRange(r.key)}
                  className={`text-xs px-2.5 py-1 rounded-lg font-medium transition ${
                    histRange === r.key
                      ? "bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-400"
                      : "text-slate-500 dark:text-gray-400 hover:bg-slate-100 dark:hover:bg-gray-800"
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}

          {/* Busca textual + atalho "Meus chamados" */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por número, solicitante, setor ou categoria..."
                className="field-input pl-8 py-2 text-xs w-full"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 transition"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            {(isTechnician || isAdmin) && user?.id && (
              <button
                type="button"
                onClick={() => setTechFilter((prev) => prev === String(user.id) ? "" : String(user.id))}
                title="Mostrar só os chamados atribuídos a mim"
                className={`shrink-0 flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                  techFilter === String(user.id)
                    ? "bg-brand-600 text-white"
                    : "border border-slate-200 dark:border-gray-700 text-slate-600 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-800"
                }`}
              >
                <Filter size={13} /> Meus chamados
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              title={showFilters ? "Ocultar filtros" : "Mostrar filtros"}
              className="shrink-0 flex items-center gap-1 rounded-xl border border-slate-200 dark:border-gray-700 text-slate-500 dark:text-gray-400 hover:bg-slate-50 dark:hover:bg-gray-800 px-2.5 py-2 text-xs font-medium transition"
            >
              {showFilters ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          </div>

          {/* Filtros avançados — painel estruturado */}
          {showFilters && (
          <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 divide-y divide-slate-100 dark:divide-gray-700/50 overflow-hidden">

            {/* Linha: Categoria */}
            {categories.length > 0 && (
              <div className="px-3 py-2">
                <span className="block text-[10px] font-semibold text-slate-400 dark:text-gray-500 uppercase tracking-wide mb-1">Categoria</span>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setCategoryFilter("")}
                    className={`text-xs px-2.5 py-1 rounded-full border font-medium transition ${
                      !categoryFilter
                        ? "bg-slate-600 dark:bg-gray-300 text-white dark:text-gray-900 border-slate-600 dark:border-gray-300"
                        : "border-slate-200 dark:border-gray-700 text-slate-500 dark:text-gray-400 hover:bg-slate-50 dark:hover:bg-gray-800"
                    }`}
                  >
                    Todas
                  </button>
                  {categories.map((c) => {
                    const isCatActive = categoryFilter === String(c.id);
                    const chip = CAT_CHIP[c.code] || CAT_CHIP._default;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCategoryFilter(isCatActive ? "" : String(c.id))}
                        className={`text-xs px-2.5 py-1 rounded-full border font-medium transition ${isCatActive ? chip.on : chip.off}`}
                      >
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Prioridade + SLA lado a lado — economiza uma linha inteira */}
            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-gray-700/50">
              <div className="px-3 py-2">
                <span className="block text-[10px] font-semibold text-slate-400 dark:text-gray-500 uppercase tracking-wide mb-1">Prioridade</span>
                <div className="flex flex-wrap gap-1">
                  {[
                    { value: "",       label: "Todas",   on: "bg-slate-600 dark:bg-gray-300 text-white dark:text-gray-900 border-slate-600",   off: "border-slate-200 dark:border-gray-700 text-slate-500 dark:text-gray-400 hover:bg-slate-50 dark:hover:bg-gray-800" },
                    { value: "URGENT", label: "Urgente", on: "bg-red-500    text-white border-red-500",    off: "border-red-200    dark:border-red-800/60    text-red-600    dark:text-red-400    hover:bg-red-50    dark:hover:bg-red-900/20"    },
                    { value: "HIGH",   label: "Alta",    on: "bg-orange-500 text-white border-orange-500", off: "border-orange-200 dark:border-orange-800/60 text-orange-600 dark:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-900/20" },
                    { value: "MEDIUM", label: "Média",   on: "bg-blue-500   text-white border-blue-500",   off: "border-blue-200   dark:border-blue-800/60   text-blue-600   dark:text-blue-400   hover:bg-blue-50   dark:hover:bg-blue-900/20"   },
                    { value: "LOW",    label: "Baixa",   on: "bg-slate-400  text-white border-slate-400",  off: "border-slate-200  dark:border-gray-700      text-slate-500  dark:text-gray-400   hover:bg-slate-50  dark:hover:bg-gray-800"      },
                  ].map(({ value, label, on, off }) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setPriorityFilter(value)}
                      className={`text-xs px-2.5 py-1 rounded-full border font-medium transition ${priorityFilter === value ? on : off}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="px-3 py-2">
                <span className="block text-[10px] font-semibold text-slate-400 dark:text-gray-500 uppercase tracking-wide mb-1">SLA</span>
                <div className="flex flex-wrap gap-1">
                  {[
                    { value: "",         label: "Todos",     on: "bg-slate-600 dark:bg-gray-300 text-white dark:text-gray-900 border-slate-600", off: "border-slate-200 dark:border-gray-700 text-slate-500 dark:text-gray-400 hover:bg-slate-50 dark:hover:bg-gray-800" },
                    { value: "atrasado", label: "Atrasados", on: "bg-red-500   text-white border-red-500",   off: "border-red-200   dark:border-red-800/60   text-red-600   dark:text-red-400   hover:bg-red-50   dark:hover:bg-red-900/20"   },
                    { value: "no_prazo", label: "No prazo",  on: "bg-emerald-500 text-white border-emerald-500", off: "border-emerald-200 dark:border-emerald-800/60 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/20" },
                  ].map(({ value, label, on, off }) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setSlaFilter(value)}
                      className={`text-xs px-2.5 py-1 rounded-full border font-medium transition ${slaFilter === value ? on : off}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Setor / Núcleo / Técnico — grade alinhada em vez de linha única quebrando */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 px-3 py-2">
              <div>
                <span className="block text-[10px] font-semibold text-slate-400 dark:text-gray-500 uppercase tracking-wide mb-1">Setor</span>
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="field-input py-1.5 text-xs w-full"
                >
                  <option value="">Todos</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.name}>{d.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <span className="block text-[10px] font-semibold text-slate-400 dark:text-gray-500 uppercase tracking-wide mb-1">Núcleo</span>
                <select
                  value={unitFilter}
                  onChange={(e) => setUnitFilter(e.target.value)}
                  className="field-input py-1.5 text-xs w-full"
                >
                  <option value="">Todos</option>
                  {units.map((u) => (
                    <option key={u.id} value={String(u.id)}>{u.name}</option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <span className="block text-[10px] font-semibold text-slate-400 dark:text-gray-500 uppercase tracking-wide mb-1">Técnico</span>
                <select
                  value={techFilter}
                  onChange={(e) => setTechFilter(e.target.value)}
                  className="field-input py-1.5 text-xs w-full"
                >
                  <option value="">Todos</option>
                  {technicians.map((t) => (
                    <option key={t.id} value={String(t.id)}>{t.name}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Data + ações */}
            <div className="flex items-center gap-2 px-3 py-2 flex-wrap">
              <span className="text-[10px] font-semibold text-slate-400 dark:text-gray-500 uppercase tracking-wide shrink-0">Aberto</span>
              <span className="text-[10px] text-slate-400 dark:text-gray-500 shrink-0">De</span>
              <input
                type="date"
                value={dateFrom}
                max={dateTo || undefined}
                onChange={(e) => setDateFrom(e.target.value)}
                className="field-input py-1.5 text-xs w-auto"
                title="Data de abertura — a partir de"
              />
              <span className="text-[10px] text-slate-400 dark:text-gray-500 shrink-0">Até</span>
              <input
                type="date"
                value={dateTo}
                min={dateFrom || undefined}
                onChange={(e) => setDateTo(e.target.value)}
                className="field-input py-1.5 text-xs w-auto"
                title="Data de abertura — até"
              />
              {(hasFilters || searchQuery) && (
                <button
                  onClick={() => { setDeptFilter(""); setCategoryFilter(""); setPriorityFilter(""); setDateFrom(""); setDateTo(""); setUnitFilter(""); setTechFilter(""); setSlaFilter(""); setSearchQuery(""); }}
                  className="flex items-center gap-1 text-xs text-slate-400 dark:text-gray-500 hover:text-red-500 dark:hover:text-red-400 transition"
                >
                  <X size={11} /> Limpar filtros
                </button>
              )}
              <button
                onClick={() => exportCsv(visible)}
                disabled={visible.length === 0}
                className="ml-auto flex items-center gap-1.5 text-xs text-slate-500 dark:text-gray-400 hover:text-brand-600 dark:hover:text-brand-400 transition disabled:opacity-40"
                title="Exportar lista atual como CSV"
              >
                <Download size={13} /> CSV
              </button>
            </div>
          </div>
          )}
        </div>

        {/* Loading — skeleton rows */}
        {(loading || (filter === "history" && histLoading)) && (
          <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
            {[...Array(6)].map((_, i) => <TicketSkeletonRow key={i} />)}
          </div>
        )}

        {/* Técnico sem núcleo definido — não cai pro quadro geral, mostra explicação */}
        {!(loading || (filter === "history" && histLoading)) && boardBlocked && (
          <div className="card p-10 text-center space-y-3">
            <div className="flex items-center justify-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-50 dark:bg-amber-900/20">
                <AlertCircle className="h-8 w-8 text-amber-500" />
              </span>
            </div>
            <p className="font-medium text-slate-700 dark:text-gray-300">Seu usuário não tem núcleo definido</p>
            <p className="text-sm text-slate-400 dark:text-gray-500">
              Peça a um administrador para configurar seu núcleo em Usuários, ou alterne para a visualização em lista.
            </p>
          </div>
        )}

        {/* Empty state */}
        {!(loading || (filter === "history" && histLoading)) && !boardBlocked && visible.length === 0 && (() => {
          const hasActiveFilters = deptFilter || categoryFilter || unitFilter || techFilter || priorityFilter || slaFilter || dateFrom || dateTo || searchQuery;
          const EmptyIcon = hasActiveFilters ? Search
            : filter === "completed" ? CheckCircle2
            : filter === "history"   ? History
            : Ticket;
          return (
            <div className="card p-14 text-center">
              <div className="flex justify-center mb-4">
                <EmptyIcon size={44} className="text-slate-300 dark:text-gray-700" />
              </div>
              <div className="font-semibold text-slate-700 dark:text-gray-300">
                {hasActiveFilters
                  ? "Nenhum chamado encontrado com os filtros ativos"
                  : filter === "completed" ? "Nenhum chamado concluído ainda"
                  : filter === "active"    ? "Nenhum chamado ativo no momento"
                  : filter === "history"   ? "Nenhum chamado no histórico"
                  : "Nenhum chamado hoje"}
              </div>
              <div className="text-sm text-slate-400 dark:text-gray-500 mt-2">
                {hasActiveFilters ? (
                  <div className="space-y-1">
                    {deptFilter && <p>Setor: <strong className="text-slate-600 dark:text-gray-300">{deptFilter}</strong></p>}
                    {unitFilter && <p>Núcleo: <strong className="text-slate-600 dark:text-gray-300">{units.find((u) => String(u.id) === unitFilter)?.name}</strong></p>}
                    {techFilter && <p>Técnico: <strong className="text-slate-600 dark:text-gray-300">{technicians.find((t) => String(t.id) === techFilter)?.name}</strong></p>}
                    {categoryFilter && <p>Categoria: <strong className="text-slate-600 dark:text-gray-300">{categories.find((c) => String(c.id) === categoryFilter)?.name}</strong></p>}
                    {slaFilter && <p>SLA: <strong className="text-slate-600 dark:text-gray-300">{slaFilter === "atrasado" ? "Atrasados" : "No prazo"}</strong></p>}
                    {searchQuery && <p>Busca: <strong className="text-slate-600 dark:text-gray-300">"{searchQuery}"</strong></p>}
                    <button
                      onClick={() => { setDeptFilter(""); setCategoryFilter(""); setPriorityFilter(""); setDateFrom(""); setDateTo(""); setUnitFilter(""); setTechFilter(""); setSlaFilter(""); setSearchQuery(""); }}
                      className="mt-2 text-brand-600 dark:text-brand-400 hover:underline font-medium"
                    >
                      Limpar filtros
                    </button>
                  </div>
                ) : (
                  filter === "active" ? "Todos os chamados estão concluídos" : "Os chamados aparecerão aqui quando chegarem"
                )}
              </div>
            </div>
          );
        })()}

        {/* Carregar mais — apenas no histórico */}
        {filter === "history" && !histLoading && histHasMore && (
          <div className="flex flex-col items-center gap-1 pt-2">
            <p className="text-xs text-slate-400 dark:text-gray-500">{history.length} carregados · mais disponíveis</p>
            <button
              onClick={() => loadHistory(true, histCursor)}
              className="flex items-center gap-1.5 text-sm text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 font-medium transition"
            >
              <RefreshCw size={13} /> Carregar mais 50
            </button>
          </div>
        )}

        {/* Alternância de visão + abas de núcleo (admin, só no quadro) lado a lado */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 dark:bg-gray-800 p-0.5">
            {[["board", LayoutGrid, "Quadro"], ["list", List, "Lista"]].map(([v, Icon, label]) => (
              <button
                key={v}
                onClick={() => setViewMode(v)}
                title={label}
                className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${
                  viewMode === v
                    ? "bg-white dark:bg-gray-700 shadow-sm text-brand-600 dark:text-brand-400"
                    : "text-slate-400 hover:text-slate-600 dark:hover:text-gray-300"
                }`}
              >
                <Icon size={13} /> {label}
              </button>
            ))}
          </div>
          {!boardBlocked && viewMode === "board" && filter !== "history" && isAdmin && (
            <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 dark:bg-gray-800 p-0.5">
              {NUCLEO_TABS.map((n) => (
                <button
                  key={n.key}
                  onClick={() => setNucleoTab(n.key)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    nucleoTab === n.key
                      ? "bg-white dark:bg-gray-700 shadow-sm text-brand-600 dark:text-brand-400"
                      : "text-slate-400 hover:text-slate-600 dark:hover:text-gray-300"
                  }`}
                >
                  {n.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Quadro — núcleo → status */}
        {!(loading || (filter === "history" && histLoading)) && !boardBlocked && viewMode === "board" && filter !== "history" && visible.length > 0 && (
          <div className="flex gap-4 overflow-x-auto pb-2">
            {TICKET_BOARD_COLUMNS.map((col) => (
              <div key={col.key} className="flex flex-col flex-1 min-w-[200px] md:min-w-0">
                <div className={`flex items-center justify-between rounded-t-xl px-3 py-2 ${COLUMN_STYLE[col.key]}`}>
                  <span className="text-sm font-semibold">{col.label}</span>
                  <span className="text-xs font-medium rounded-full bg-white/60 dark:bg-black/20 px-2 py-0.5">
                    {columns[col.key].length}
                  </span>
                </div>
                <div className="flex-1 space-y-2 overflow-y-auto rounded-b-xl border border-t-0 border-slate-200 dark:border-gray-700 bg-slate-50/50 dark:bg-gray-900/40 p-2 min-h-[80px] max-h-[65vh]">
                  {columns[col.key].length === 0 ? (
                    <p className="text-xs text-slate-400 dark:text-gray-500 text-center py-6">Nenhum chamado</p>
                  ) : (
                    columns[col.key].map((t) => (
                      <TicketKanbanCard key={t.id} ticket={t} unreadMsgCount={unreadMsgs[t.id] || 0} onClearUnread={() => clearTicketUnread(t.id)} />
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Tickets por unidade */}
        {!(loading || (filter === "history" && histLoading)) && (viewMode === "list" || filter === "history") && sortedUnits.map(([unit, list]) => {
          const noUnitSection   = unit === "__sem_unidade__";
          const activeInSection = list.filter((t) => ACTIVE_STATUSES.includes(t.status)).length;
          const doneInSection   = list.filter((t) => t.status === "COMPLETED").length;

          return (
            <section key={unit}>
              <div className="flex items-center gap-2 mb-2 px-1">
                <h2 className={`text-sm font-semibold flex items-center gap-1.5 ${
                  noUnitSection ? "text-red-600 dark:text-red-400" : "text-slate-700 dark:text-gray-300"
                }`}>
                  {noUnitSection && <AlertCircle size={14} className="text-red-500" />}
                  {noUnitSection ? "Sem unidade atribuída" : unit}
                </h2>
                <div className="flex items-center gap-1.5 ml-1">
                  {activeInSection > 0 && (
                    <span className="rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 px-2 py-0.5 text-[11px] font-medium">
                      {activeInSection} ativo{activeInSection !== 1 ? "s" : ""}
                    </span>
                  )}
                  {doneInSection > 0 && (
                    <span className="rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[11px] font-medium">
                      {doneInSection} concluído{doneInSection !== 1 ? "s" : ""}
                    </span>
                  )}
                </div>
              </div>

              <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
                {list.map((t) => (
                  <TicketRow key={t.id} ticket={t} unreadMsgCount={unreadMsgs[t.id] || 0} onClearUnread={() => clearTicketUnread(t.id)} />
                ))}
              </div>
            </section>
          );
        })}
      </main>
    </div>
  );
}

const PRIORITY_MAP = {
  LOW:    { label: "Baixa",   cls: "bg-slate-100 dark:bg-gray-700 text-slate-500 dark:text-gray-400" },
  MEDIUM: { label: "Média",   cls: "bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400" },
  HIGH:   { label: "Alta",    cls: "bg-orange-50 dark:bg-orange-900/20 text-orange-600 dark:text-orange-400" },
  URGENT: { label: "Urgente", cls: "bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 font-semibold" },
};

function PriorityBadge({ priority }) {
  if (!priority || priority === "MEDIUM") return null;
  const p = PRIORITY_MAP[priority];
  if (!p) return null;
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${p.cls}`}>
      {p.label}
    </span>
  );
}

function ApprovalBadge({ approvalStatus, compact = false }) {
  if (approvalStatus === "PENDING") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 px-2 py-0.5 text-[10px] font-medium">
        <Clock size={10} /> {compact ? "Pendente" : "Aguardando aprovação do chefe"}
      </span>
    );
  }
  if (approvalStatus === "APPROVED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 text-[10px] font-medium">
        <ShieldCheck size={10} /> Aprovado
      </span>
    );
  }
  return null;
}

// Card compacto do quadro — sem chevron/drag: o clique navega igual à linha da
// lista, mudar de status continua exclusivamente pela tela do chamado (as regras
// de transição estão espalhadas em 4 endpoints diferentes, ver ticketStateMachine.js)
function TicketKanbanCard({ ticket: t, unreadMsgCount = 0, onClearUnread }) {
  const overdue = isSlaBreached(t, serverNow());
  return (
    <Link
      to={`/painel/chamado/${t.id}`}
      onClick={onClearUnread}
      className={`flex gap-2 rounded-xl border p-2.5 transition ${
        overdue
          ? "bg-red-50/60 dark:bg-red-900/10 border-red-200 dark:border-red-900/40 hover:bg-red-50 dark:hover:bg-red-900/20"
          : "bg-white dark:bg-gray-900 border-slate-200 dark:border-gray-700 hover:border-brand-300 dark:hover:border-brand-700"
      }`}
    >
      <div className={`w-1 self-stretch rounded-full shrink-0 ${statusColor(t.status)}`} />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-mono text-slate-400 dark:text-gray-500">{t.ticketNumber}</span>
          <StatusBadge status={t.status} />
          <PriorityBadge priority={t.priority} />
          {unreadMsgCount > 0 && (
            <span className="inline-flex items-center justify-center h-4 min-w-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-none animate-pulse">
              {unreadMsgCount > 9 ? "9+" : unreadMsgCount}
            </span>
          )}
        </div>
        <div className="text-sm font-medium text-slate-800 dark:text-gray-100 truncate">
          {t.requesterName}
          {t.department && <span className="text-slate-400 dark:text-gray-500 font-normal"> · {t.department}</span>}
        </div>
        <div className="text-[11px] text-slate-400 dark:text-gray-500 truncate">
          {t.category?.name}{t.subcategory ? ` · ${t.subcategory.name}` : ""}
        </div>
        {(t.activeWorkOrder || t.approvalStatus === "PENDING" || t.approvalStatus === "APPROVED") && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <ActiveOsTag activeWorkOrder={t.activeWorkOrder} />
            <ApprovalBadge approvalStatus={t.approvalStatus} compact />
          </div>
        )}
        <div className={`text-[11px] flex items-center justify-between gap-1 ${overdue ? "text-red-500 dark:text-red-400 font-medium" : "text-slate-400 dark:text-gray-500"}`}>
          <span className="flex items-center gap-1">
            <Clock size={10} /> {fmtDateShort(t.openedAt)} {overdue && <span className="uppercase tracking-wide">atrasado</span>}
          </span>
          <span className="truncate max-w-[100px] text-right">{t.technician?.name || "—"}</span>
        </div>
      </div>
    </Link>
  );
}

function TicketRow({ ticket: t, unreadMsgCount = 0, onClearUnread }) {
  return (
    <Link
      to={`/painel/chamado/${t.id}`}
      onClick={onClearUnread}
      className="group flex items-center gap-3 px-4 py-3.5 hover:bg-slate-50 dark:hover:bg-gray-800/60 transition-colors duration-150"
    >
      <div className="flex gap-0.5 self-stretch shrink-0">
        <div className={`w-1 rounded-full ${statusColor(t.status)}`} />
        {(t.priority === "URGENT" || t.priority === "HIGH") && (
          <div className={`w-1 rounded-full ${t.priority === "URGENT" ? "bg-red-500" : "bg-orange-400"}`} />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-mono text-slate-400 dark:text-gray-500">{t.ticketNumber}</span>
          <StatusBadge status={t.status} />
          <ActiveOsTag activeWorkOrder={t.activeWorkOrder} />
          <PriorityBadge priority={t.priority} />
          <ApprovalBadge approvalStatus={t.approvalStatus} />
          {unreadMsgCount > 0 && (
            <span className="inline-flex items-center justify-center h-4 min-w-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-none animate-pulse">
              {unreadMsgCount > 9 ? "9+" : unreadMsgCount}
            </span>
          )}
        </div>
        <div className="text-sm font-medium text-slate-800 dark:text-gray-100 mt-0.5 truncate">
          {t.requesterName}
          <span className="text-slate-400 dark:text-gray-500 font-normal"> · {t.department}</span>
        </div>
        <div className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">
          {t.category?.name}
          {t.subcategory ? ` · ${t.subcategory.name}` : ""}
        </div>
      </div>
      <div className="text-right shrink-0">
        <div className="text-xs text-slate-500 dark:text-gray-400">{formatTicketOpenElapsed(t, serverNow())}</div>
        <div className="text-xs text-slate-400 dark:text-gray-500 mt-0.5 max-w-[120px] truncate text-right">
          {t.technician?.name || "—"}
        </div>
      </div>
      <ChevronRight
        size={16}
        className="text-slate-300 dark:text-gray-600 group-hover:text-brand-500 dark:group-hover:text-brand-400 shrink-0 transition"
      />
    </Link>
  );
}

function statusColor(s) {
  return {
    OPEN:       "bg-slate-300 dark:bg-gray-600",
    VIEWED:     "bg-blue-400 dark:bg-blue-500",
    EN_ROUTE:   "bg-amber-400 dark:bg-amber-500",
    IN_SERVICE: "bg-violet-500",
    COMPLETED:  "bg-emerald-500",
  }[s] || "bg-slate-300";
}
