import { useEffect, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { copyText } from "../lib/clipboard";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useMessagePopups } from "../context/MessagePopupContext";
import { useSocket } from "../context/SocketContext";
import { useDock } from "../features/dock/DockContext";
import { usePeek } from "../features/peek/PeekContext";
import { Spinner } from "../components/ui";
import UserInfoModal from "../components/UserInfoModal";
import CreateOsModal from "../features/workorders/CreateOsModal";
import { useServerTick } from "../lib/serverTime";
import ActivityTab from "../features/ticketDetail/ActivityTab";
import CommentsTab from "../features/ticketDetail/CommentsTab";
import ConversationTab from "../features/ticketDetail/ConversationTab";
import DataCard from "../features/ticketDetail/DataCard";
import LinkedOsCard from "../features/ticketDetail/LinkedOsCard";
import NextStepCard from "../features/ticketDetail/NextStepCard";
import SidePanel from "../features/ticketDetail/SidePanel";
import TicketHeader from "../features/ticketDetail/TicketHeader";
import useCannedReplies from "../features/ticketDetail/useCannedReplies";
import { CHAT_TAB_KEY, PRE_SERVICE_STATUSES, primaryTransition } from "../features/ticketDetail/constants";
import { readImage } from "../features/ticketDetail/utils";
import { AlertTriangle, ArrowLeft, Ban, Check as CheckIcon, Clock, Copy, MonitorSmartphone, RotateCcw, ShieldCheck, ThumbsDown, ThumbsUp, Trash2, Users2, X } from "lucide-react";

// Detalhe do chamado (equipe). A tela só guarda o estado e as chamadas à API; cada bloco visual
// está em features/ticketDetail: cabeçalho fixo com o próximo passo, dados, próximo passo (form),
// OS vinculadas e, à direita, as abas Conversa / Comentários / Atividade.

const TABS = ["chat", "comments", "activity"];

function readTab() {
  try { const v = localStorage.getItem(CHAT_TAB_KEY); return TABS.includes(v) ? v : "chat"; } catch { return "chat"; }
}

export default function TicketDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const dock = useDock();
  const peek = usePeek();
  const socket = useSocket();
  const addToast = useToast();
  const { dismissByTicket } = useMessagePopups();
  useServerTick(60000); // re-render every minute for live elapsed time

  // Abrir o chamado conta como "ler a mensagem" — dispensa o popup de nova mensagem
  // dele, se houver algum pendente.
  useEffect(() => { dismissByTicket(Number(id)); }, [id, dismissByTicket]);
  const [ticket, setTicket] = useState(null);
  const [units, setUnits] = useState([]);
  const [techs, setTechs] = useState([]);
  const [form, setForm] = useState({ unitId: "", assignedTechId: "", nucleoResponsavel: "", internalNote: "", internalNoteImage: null, cause: "", solution: "", completionNote: "" });
  const [internalNoteImageErr, setInternalNoteImageErr] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteErr, setDeleteErr] = useState("");
  const [linkedOs, setLinkedOs] = useState([]);
  const [allOs, setAllOs] = useState([]);
  const [osTypes, setOsTypes] = useState([]);
  const [showOsLink, setShowOsLink] = useState(false);
  const [showCreateOs, setShowCreateOs] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferForm, setTransferForm] = useState({ unitId: "", assignedTechId: "" });
  const [transferErr, setTransferErr] = useState("");
  const [comments, setComments] = useState([]);
  const [messages, setMessages] = useState([]);
  const [whatsappEnabled, setWhatsappEnabled] = useState(false);
  const [highlightMsgId, setHighlightMsgId] = useState(null);
  const [scrollSignal, setScrollSignal] = useState(0);
  const [unseen, setUnseen] = useState(0);
  const [tab, setTab] = useState(readTab);
  const [lightbox, setLightbox] = useState(null);
  const messagesRef = useRef([]);
  const tabRef = useRef(tab);
  const ticketRef = useRef(null);
  const [deleting, setDeleting] = useState(false);
  const [showReopenModal,  setShowReopenModal]  = useState(false);
  const [reopenReason,     setReopenReason]     = useState("");
  const [reopenErr,        setReopenErr]        = useState("");
  const [showCancelModal,  setShowCancelModal]  = useState(false);
  const [cancelReason,     setCancelReason]     = useState("");
  const [cancelShowUser,   setCancelShowUser]   = useState(false);
  const [cancelErr,        setCancelErr]        = useState("");
  const [showUnsavedModal, setShowUnsavedModal] = useState(false);
  const [pendingTarget,    setPendingTarget]    = useState(null); // para onde ir ao confirmar a saída (null = voltar)
  const [showPauseModal,       setShowPauseModal]       = useState(false);
  const [pauseReason,          setPauseReason]          = useState("");
  const [pauseErr,             setPauseErr]             = useState("");
  const [showMaintenanceModal, setShowMaintenanceModal] = useState(false);
  const [maintenanceReason,    setMaintenanceReason]    = useState("");
  const [maintenanceErr,       setMaintenanceErr]       = useState("");

  const [userCardId, setUserCardId] = useState(null);
  const [confirmDeleteNote, setConfirmDeleteNote] = useState(null);
  const [deletingNote, setDeletingNote] = useState(false);
  const [confirmDeleteMessage, setConfirmDeleteMessage] = useState(null);
  const [deletingMessage, setDeletingMessage] = useState(false);

  function openUserCard(userId) {
    if (userId) setUserCardId(userId);
  }

  const [categories, setCategories] = useState([]);
  const [catSaving, setCatSaving] = useState(false);

  const isStaff = ["TECHNICIAN", "ADMIN"].includes(user?.role);
  const canned = useCannedReplies(isStaff);

  ticketRef.current = ticket;

  // O campo de item guarda uma lista (vários itens por chamado); chamados antigos gravaram
  // um objeto só, então os dois formatos são achatados aqui.
  const inventoryRequests = Object.values(ticket?.extraData || {})
    .flatMap((v) => (Array.isArray(v) ? v : [v]))
    .filter((v) => v && typeof v === "object" && v.__type === "inventory_item" && v.itemId);

  const [unitOptions, setUnitOptions] = useState({}); // { [itemId]: InventoryUnit[] disponíveis }
  const [unitSelections, setUnitSelections] = useState({}); // { [itemId]: unitId[] } — um tombo por unidade pedida

  useEffect(() => {
    if (!ticket || ticket.status === "COMPLETED" || inventoryRequests.length === 0) return;
    inventoryRequests.forEach((r) => {
      api.get(`/inventory/${r.itemId}/units`).then((res) => {
        const available = res.data.filter((u) => u.status === "DISPONIVEL");
        setUnitOptions((prev) => ({ ...prev, [r.itemId]: available }));
      }).catch(() => {});
    });
  }, [ticket?.id, ticket?.status]);

  const isDirty = !!(form.internalNote.trim() || form.internalNoteImage || form.cause.trim() || form.solution.trim());

  useEffect(() => {
    if (!isDirty) return;
    const handler = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  // Mensagens: o polling de 15s e o evento em tempo real usam a mesma busca. Mensagem nova do
  // solicitante destaca a bolha e, com outra aba aberta, soma no contador da aba Conversa.
  async function fetchMessages() {
    const { data } = await api.get(`/tickets/${id}/messages`);
    const prev = messagesRef.current;
    const incoming = data.slice(prev.length).filter((m) => m.fromUser);
    messagesRef.current = data;
    setMessages(data);
    if (data.length > prev.length) setScrollSignal((n) => n + 1);
    if (prev.length > 0 && incoming.length > 0) {
      const last = incoming[incoming.length - 1];
      setHighlightMsgId(last.id);
      setTimeout(() => setHighlightMsgId((h) => (h === last.id ? null : h)), 3000);
      if (tabRef.current !== "chat") setUnseen((n) => n + incoming.length);
    }
  }
  const fetchMessagesRef = useRef(fetchMessages);
  fetchMessagesRef.current = fetchMessages;

  useEffect(() => {
    setTicket(null);
    setMessages([]);
    messagesRef.current = [];
    setComments([]);
    setLinkedOs([]);
    setShowOsLink(false);
    setUnseen(0);
    load();
    api.get("/units").then((r) => setUnits(r.data));
    api.get("/technicians").then((r) => setTechs(r.data));
    api.get("/categories").then((r) => setCategories(r.data));
    api.get(`/work-orders?ticketId=${id}`).then((r) => setLinkedOs(r.data));
    api.get("/work-order-types").then((r) => setOsTypes(r.data)).catch(() => {});
    api.get(`/tickets/${id}/comments`).then((r) => setComments(r.data)).catch(() => {});
    api.get(`/tickets/${id}/messages`).then((r) => { messagesRef.current = r.data; setMessages(r.data); setScrollSignal((n) => n + 1); }).catch(() => {});
    const tm = setInterval(() => fetchMessagesRef.current().catch(() => {}), 15000);
    return () => clearInterval(tm);
  }, [id]);

  useEffect(() => {
    api.get("/config").then((r) => setWhatsappEnabled(!!r.data.whatsappEnabled)).catch(() => {});
  }, []);

  // Tempo real: o chamado mudou (status, técnico…) ou chegou mensagem nova
  const loadRef = useRef(null);
  useEffect(() => {
    const s = socket?.current;
    if (!s) return undefined;
    const onUpdated = (p) => {
      const n = ticketRef.current?.ticketNumber;
      if (n && p?.ticketNumber === n) loadRef.current?.().catch(() => {});
    };
    const onMessage = (p) => { if (Number(p?.ticketId) === Number(id)) fetchMessagesRef.current().catch(() => {}); };
    s.on("ticket:updated", onUpdated);
    s.on("ticket:message", onMessage);
    return () => { s.off("ticket:updated", onUpdated); s.off("ticket:message", onMessage); };
  }, [socket, id]);

  function changeTab(next) {
    tabRef.current = next;
    setTab(next);
    if (next === "chat") setUnseen(0);
    try { localStorage.setItem(CHAT_TAB_KEY, next); } catch { /* sem storage: só não lembra a aba */ }
  }

  async function load() {
    let data;
    try {
      ({ data } = await api.get(`/tickets/${id}`));
    } catch (e) {
      const status = e.response?.status;
      if (status === 403 || status === 404) {
        // Ex.: o técnico transferiu o chamado para outro núcleo e ele saiu do escopo dele
        addToast({ message: status === 403 ? "Este chamado saiu do seu escopo de atendimento" : "Chamado não encontrado", type: "info" });
        nav("/painel", { replace: true });
      }
      return;
    }
    setTicket(data);
    // Chamado sem técnico: o próprio usuário já vem selecionado (é o caso comum de "assumir")
    const self = !data.technician && isStaff;
    setForm((f) => ({
      ...f,
      unitId: data.unit?.id || (self ? user?.unit?.id || "" : ""),
      assignedTechId: data.technician?.id || (self ? user?.id : ""),
      nucleoResponsavel: data.nucleoResponsavel || (self ? user?.nucleoResponsavel || "" : ""),
    }));
  }
  loadRef.current = load;

  async function linkToOs(osId) {
    try {
      await api.post(`/work-orders/${osId}/tickets`, { ticketId: Number(id) });
      const res = await api.get(`/work-orders?ticketId=${id}`);
      setLinkedOs(res.data);
      setShowOsLink(false);
    } catch (e) { setErr(e.response?.data?.error || "Erro ao vincular OS"); }
  }

  function toggleOsLink() {
    setShowOsLink((v) => {
      if (!v && allOs.length === 0) {
        api.get("/work-orders").then((r) => setAllOs(r.data)).catch(() => {});
      }
      return !v;
    });
  }

  async function handleOsCreated() {
    // a OS já é criada vinculada (ticketId no POST /work-orders)
    const res = await api.get(`/work-orders?ticketId=${id}`);
    setLinkedOs(res.data);
    setShowCreateOs(false);
  }

  // `overrides` troca campos do pedido sem passar pelo formulário (ex.: Assumir pelo cabeçalho)
  async function doTransition(toStatus, overrides = {}) {
    setErr("");
    setLoading(true);
    try {
      await api.post(`/tickets/${id}/transition`, {
        toStatus,
        unitId: form.unitId || undefined,
        assignedTechId: form.assignedTechId || undefined,
        nucleoResponsavel: form.nucleoResponsavel || undefined,
        internalNote: form.internalNote || undefined,
        internalNoteImage: form.internalNoteImage || undefined,
        cause: form.cause || undefined,
        solution: form.solution || undefined,
        completionNote: form.completionNote || undefined,
        unitSelections: toStatus === "COMPLETED" && Object.keys(unitSelections).length > 0 ? unitSelections : undefined,
        ...overrides,
      });
      setForm((f) => ({ ...f, internalNote: "", internalNoteImage: null, cause: "", solution: "", completionNote: "" }));
      setUnitSelections({});
      addToast({ message: "Status atualizado com sucesso", type: "success" });
      // Assumir (Aberto → Visualizado) já fixa o chamado na barra inferior
      if (toStatus === "VIEWED" && !ticket?.technician) {
        api.get(`/tickets/${id}`).then(({ data }) => { if (data.technician?.id === user?.id) dock.pin(data, { open: false }); }).catch(() => {});
      }
      load();
    } catch (e) {
      setErr(e.response?.data?.error || "Erro na transição");
    } finally {
      setLoading(false);
    }
  }

  // Assumir direto pelo cabeçalho: técnico = quem clicou, núcleo e unidade passam para os dele
  function doAssume() {
    const mine = {};
    if (user.nucleoResponsavel) mine.nucleoResponsavel = user.nucleoResponsavel;
    if (user.unit?.id) mine.unitId = user.unit.id;
    return doTransition("VIEWED", { assignedTechId: user.id, ...mine });
  }

  // Tomar um chamado que está com outro técnico
  async function doTakeover() {
    setLoading(true);
    setErr("");
    try {
      await api.patch(`/tickets/${id}/assign`, {
        assignedTechId: user.id,
        nucleoResponsavel: user.nucleoResponsavel || undefined,
        unitId: user.unit?.id || undefined,
      });
      addToast({ message: "Chamado assumido", type: "success" });
      dock.pin(ticket, { open: false });
      load();
    } catch (e) {
      addToast({ message: e.response?.data?.error || "Erro ao assumir o chamado", type: "error" });
    } finally {
      setLoading(false);
    }
  }

  function goToCompletion() {
    const el = document.getElementById("next-step");
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.querySelector("textarea")?.focus({ preventScroll: true });
  }

  function doReopen() {
    setReopenReason("");
    setReopenErr("");
    setShowReopenModal(true);
  }

  async function confirmReopen() {
    setLoading(true);
    setReopenErr("");
    try {
      await api.post(`/tickets/${id}/reopen`, { reason: reopenReason.trim() || undefined });
      setShowReopenModal(false);
      addToast({ message: "Chamado reaberto com sucesso", type: "success" });
      load();
    } catch (e) {
      setReopenErr(e.response?.data?.error || "Erro ao reabrir chamado");
    } finally {
      setLoading(false);
    }
  }

  async function confirmCancel() {
    setLoading(true);
    setCancelErr("");
    try {
      await api.post(`/tickets/${id}/cancel`, { reason: cancelReason.trim() || undefined, showToUser: cancelShowUser });
      setShowCancelModal(false);
      addToast({ message: "Chamado cancelado", type: "success" });
      load();
    } catch (e) {
      setCancelErr(e.response?.data?.error || "Erro ao cancelar chamado");
    } finally {
      setLoading(false);
    }
  }

  async function confirmPause() {
    setLoading(true);
    setPauseErr("");
    try {
      await api.post(`/tickets/${id}/pause`, { reason: pauseReason.trim() || undefined });
      setShowPauseModal(false);
      addToast({ message: "Chamado pausado", type: "success" });
      load();
    } catch (e) {
      setPauseErr(e.response?.data?.error || "Erro ao pausar chamado");
    } finally {
      setLoading(false);
    }
  }

  async function confirmMaintenance() {
    setLoading(true);
    setMaintenanceErr("");
    try {
      await api.post(`/tickets/${id}/maintenance`, { reason: maintenanceReason.trim() || undefined });
      setShowMaintenanceModal(false);
      addToast({ message: "Chamado colocado em manutenção", type: "success" });
      load();
    } catch (e) {
      setMaintenanceErr(e.response?.data?.error || "Erro ao colocar chamado em manutenção");
    } finally {
      setLoading(false);
    }
  }

  async function doResume() {
    setLoading(true);
    setErr("");
    try {
      await api.post(`/tickets/${id}/resume`);
      addToast({ message: "Chamado retomado", type: "success" });
      load();
    } catch (e) {
      addToast({ message: e.response?.data?.error || "Erro ao retomar chamado", type: "error" });
    } finally {
      setLoading(false);
    }
  }

  async function doTransfer() {
    setLoading(true);
    setTransferErr("");
    try {
      await api.patch(`/tickets/${id}/assign`, {
        assignedTechId:   transferForm.assignedTechId   ? Number(transferForm.assignedTechId) : undefined,
        unitId:           transferForm.unitId           ? Number(transferForm.unitId)         : undefined,
        nucleoResponsavel: transferForm.nucleoResponsavel || undefined,
      });
      addToast({ message: "Chamado transferido com sucesso", type: "success" });
      setShowTransfer(false);
      load();
    } catch (e) {
      setTransferErr(e.response?.data?.error || "Erro ao transferir chamado");
    } finally {
      setLoading(false);
    }
  }

  function openTransfer() {
    setTransferForm({ unitId: ticket.unit?.id || "", assignedTechId: ticket.technician?.id || "", nucleoResponsavel: ticket.nucleoResponsavel || "" });
    setTransferErr("");
    setShowTransfer(true);
  }

  async function saveCategory(categoryId, subcategoryId) {
    setCatSaving(true);
    setErr("");
    try {
      const { data } = await api.patch(`/tickets/${id}/recategorize`, {
        categoryId:    Number(categoryId),
        subcategoryId: subcategoryId ? Number(subcategoryId) : null,
      });
      setTicket((t) => ({ ...t, category: data.category, subcategory: data.subcategory }));
      addToast({ message: "Categoria atualizada", type: "success" });
      return true;
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao atualizar categoria");
      return false;
    } finally {
      setCatSaving(false);
    }
  }

  // Quem chama trata o erro (a aba de conversa mostra a mensagem do servidor)
  async function sendMessage(content) {
    const { data } = await api.post(`/tickets/${id}/messages`, { content });
    messagesRef.current = [...messagesRef.current, data];
    setMessages(messagesRef.current);
    setScrollSignal((n) => n + 1);
  }

  async function pokeRequester() {
    try {
      const { data } = await api.post(`/tickets/${id}/poke`);
      addToast({ type: "success", message: `${data.recipient} foi cutucado pelo WhatsApp.` });
    } catch (e) {
      addToast({ type: "error", message: e.response?.data?.error || "Não foi possível cutucar o solicitante" });
    }
  }

  async function handleInternalNoteImage(file) {
    if (!file) return;
    try {
      const dataUrl = await readImage(file);
      setInternalNoteImageErr("");
      setForm((f) => ({ ...f, internalNoteImage: dataUrl }));
    } catch (e) {
      setInternalNoteImageErr(e.message);
    }
  }

  async function handleDeleteHistoryNote(historyEntry) {
    setDeletingNote(true);
    try {
      await api.delete(`/tickets/${id}/history/${historyEntry.id}/note`);
      setTicket((prev) => ({
        ...prev,
        history: prev.history.map((h) => h.id === historyEntry.id ? { ...h, internalNote: null, internalNoteImage: null } : h),
      }));
      setConfirmDeleteNote(null);
    } catch (e) {
      addToast({ message: e.response?.data?.error || "Erro ao excluir nota", type: "error" });
    } finally {
      setDeletingNote(false);
    }
  }

  async function handleDeleteMessage(msgId) {
    setDeletingMessage(true);
    try {
      await api.delete(`/tickets/${id}/messages/${msgId}`);
      messagesRef.current = messagesRef.current.filter((m) => m.id !== msgId);
      setMessages(messagesRef.current);
      setConfirmDeleteMessage(null);
    } catch (e) {
      addToast({ message: e.response?.data?.error || "Erro ao excluir mensagem", type: "error" });
    } finally {
      setDeletingMessage(false);
    }
  }

  async function addComment(text) {
    const { data } = await api.post(`/tickets/${id}/comments`, { text });
    setComments((prev) => [...prev, data]);
  }

  async function doDelete() {
    setDeleting(true);
    try {
      await api.delete(`/tickets/${id}`);
      nav(-1);
    } catch (e) {
      setDeleteErr(e.response?.data?.error || "Erro ao excluir chamado");
    } finally {
      setDeleting(false);
    }
  }

  // Sair da tela (voltar ou ir ao chamado vizinho) pede confirmação se há algo preenchido
  function performLeave(target) {
    setShowUnsavedModal(false);
    if (target == null) nav(peek.backPath());
    else nav(target, { replace: true });
  }
  function leave(target = null) {
    if (isDirty) { setPendingTarget(target); setShowUnsavedModal(true); return; }
    performLeave(target);
  }

  if (!ticket) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-gray-950">
      <Spinner className="h-8 w-8" />
    </div>
  );

  const canTransition   = ["TECHNICIAN", "ADMIN"].includes(user?.role);
  const canPauseOrResume = ["TECHNICIAN", "ADMIN", "CHEFE_SETOR"].includes(user?.role);
  const isAdmin       = user?.role === "ADMIN";
  const primary       = primaryTransition(ticket);

  // Técnico só pode conversar com o solicitante depois de colocar o chamado em atendimento
  const messagingLocked = user?.role === "TECHNICIAN" && PRE_SERVICE_STATUSES.includes(ticket.status);

  // Vizinhos na lista de onde o usuário veio (quadro ou histórico), para percorrer sem voltar
  const ticketId = Number(id);
  const neighbors = {
    hasList: peek.hasList("ticket", ticketId),
    prev: peek.neighbor("ticket", ticketId, -1),
    next: peek.neighbor("ticket", ticketId, 1),
    go: (nid) => leave(`/painel/chamado/${nid}`),
  };

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      {showTransfer && (
        <TransferModal
          units={units}
          techs={techs}
          form={transferForm}
          setForm={setTransferForm}
          onClose={() => setShowTransfer(false)}
          onConfirm={doTransfer}
          loading={loading}
          error={transferErr}
        />
      )}

      {/* Modal de confirmação de exclusão */}
      {showDeleteModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={(e) => { if (e.target === e.currentTarget) { setShowDeleteModal(false); setDeleteErr(""); } }}
        >
          <div className="card w-full max-w-sm p-4 sm:p-6 space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400">
                <AlertTriangle size={20} />
              </span>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-gray-100">Excluir chamado</h3>
                <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">Esta ação não pode ser desfeita</p>
              </div>
            </div>
            <p className="text-sm text-slate-700 dark:text-gray-300">
              Tem certeza que deseja excluir o chamado{" "}
              <span className="font-mono font-semibold">{ticket.ticketNumber}</span>?
              Todo o histórico será perdido permanentemente.
            </p>
            {deleteErr && (
              <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl px-3 py-2">
                {deleteErr}
              </p>
            )}
            <div className="flex gap-2 justify-end pt-1">
              <button
                onClick={() => { setShowDeleteModal(false); setDeleteErr(""); }}
                className="btn-secondary text-sm py-2 px-4"
              >
                Cancelar
              </button>
              <button
                onClick={doDelete}
                disabled={deleting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
              >
                {deleting ? <Spinner className="h-4 w-4" /> : <Trash2 size={14} />}
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal reabrir chamado */}
      {showReopenModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={(e) => { if (e.target === e.currentTarget) setShowReopenModal(false); }}
        >
          <div className="card w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400">
                <RotateCcw size={18} />
              </span>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-gray-100">Reabrir chamado</h3>
                <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">Informe o motivo (opcional)</p>
              </div>
            </div>
            <textarea
              autoFocus
              rows={3}
              className="field-input resize-none w-full"
              placeholder="Ex: Problema voltou a ocorrer..."
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) confirmReopen(); }}
            />
            {reopenErr && (
              <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl px-3 py-2">
                {reopenErr}
              </p>
            )}
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowReopenModal(false)}
                className="btn-secondary text-sm py-2 px-4"
              >
                Cancelar
              </button>
              <button
                onClick={confirmReopen}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-50"
              >
                {loading ? <Spinner className="h-4 w-4" /> : <RotateCcw size={14} />}
                Reabrir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal alterações não salvas */}
      {showUnsavedModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={(e) => { if (e.target === e.currentTarget) setShowUnsavedModal(false); }}
        >
          <div className="card w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400">
                <AlertTriangle size={20} />
              </span>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-gray-100">Alterações não salvas</h3>
                <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">Os campos preenchidos serão perdidos</p>
              </div>
            </div>
            <p className="text-sm text-slate-600 dark:text-gray-300">
              Você preencheu nota interna, causa ou solução mas ainda não salvou. Deseja sair mesmo assim?
            </p>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowUnsavedModal(false)}
                className="btn-secondary text-sm py-2 px-4"
              >
                Continuar editando
              </button>
              <button
                onClick={() => performLeave(pendingTarget)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-700 hover:bg-slate-800 dark:bg-gray-600 dark:hover:bg-gray-500 text-white px-4 py-2 text-sm font-semibold transition"
              >
                <ArrowLeft size={14} /> Sair sem salvar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal cancelar chamado */}
      {showCancelModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={(e) => { if (e.target === e.currentTarget) setShowCancelModal(false); }}
        >
          <div className="card w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-100 dark:bg-orange-900/40 text-orange-600 dark:text-orange-400">
                <Ban size={20} />
              </span>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-gray-100">Cancelar chamado</h3>
                <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">Informe o motivo (opcional)</p>
              </div>
            </div>
            <textarea
              autoFocus
              rows={3}
              className="field-input resize-none w-full"
              placeholder="Ex: Chamado duplicado, problema resolvido por outro meio..."
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-gray-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={cancelShowUser}
                onChange={(e) => setCancelShowUser(e.target.checked)}
                className="accent-brand-600 rounded"
              />
              Mostrar motivo para o solicitante
            </label>
            {cancelErr && (
              <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl px-3 py-2">
                {cancelErr}
              </p>
            )}
            <div className="flex gap-2 justify-end">
              <button onClick={() => setShowCancelModal(false)} className="btn-secondary text-sm py-2 px-4">
                Voltar
              </button>
              <button
                onClick={confirmCancel}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-50"
              >
                {loading ? <Spinner className="h-4 w-4" /> : <Ban size={14} />}
                Cancelar chamado
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal pausar chamado */}
      {showPauseModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={(e) => { if (e.target === e.currentTarget) setShowPauseModal(false); }}
        >
          <div className="card w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-100 dark:bg-zinc-800/60 text-zinc-600 dark:text-zinc-300">
                <Clock size={20} />
              </span>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-gray-100">Pausar chamado</h3>
                <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">Informe o motivo (opcional) — visível para o solicitante</p>
              </div>
            </div>
            <textarea
              autoFocus
              rows={3}
              className="field-input resize-none w-full"
              placeholder="Ex: Aguardando retorno do solicitante..."
              value={pauseReason}
              onChange={(e) => setPauseReason(e.target.value)}
            />
            {pauseErr && (
              <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl px-3 py-2">
                {pauseErr}
              </p>
            )}
            <div className="flex gap-2 justify-end">
              <button onClick={() => setShowPauseModal(false)} className="btn-secondary text-sm py-2 px-4">
                Voltar
              </button>
              <button
                onClick={confirmPause}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-600 hover:bg-zinc-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-50"
              >
                {loading ? <Spinner className="h-4 w-4" /> : <Clock size={14} />}
                Pausar chamado
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal colocar em manutenção */}
      {showMaintenanceModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={(e) => { if (e.target === e.currentTarget) setShowMaintenanceModal(false); }}
        >
          <div className="card w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-100 dark:bg-orange-900/40 text-orange-600 dark:text-orange-400">
                <Clock size={20} />
              </span>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-gray-100">Colocar em manutenção</h3>
                <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">Informe o motivo (opcional) — visível para o solicitante</p>
              </div>
            </div>
            <textarea
              autoFocus
              rows={3}
              className="field-input resize-none w-full"
              placeholder="Ex: Equipamento enviado para manutenção externa..."
              value={maintenanceReason}
              onChange={(e) => setMaintenanceReason(e.target.value)}
            />
            {maintenanceErr && (
              <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl px-3 py-2">
                {maintenanceErr}
              </p>
            )}
            <div className="flex gap-2 justify-end">
              <button onClick={() => setShowMaintenanceModal(false)} className="btn-secondary text-sm py-2 px-4">
                Voltar
              </button>
              <button
                onClick={confirmMaintenance}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-50"
              >
                {loading ? <Spinner className="h-4 w-4" /> : <Clock size={14} />}
                Colocar em manutenção
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Card do usuário — dados de quem abriu o chamado */}
      {userCardId && <UserInfoModal userId={userCardId} onClose={() => setUserCardId(null)} />}

      {/* Modal excluir nota interna */}
      {confirmDeleteNote && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={(e) => { if (e.target === e.currentTarget) setConfirmDeleteNote(null); }}
        >
          <div className="card w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 dark:bg-red-900/40 text-red-600">
                <Trash2 size={20} />
              </span>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-gray-100">Excluir nota</h3>
                <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">Esta ação não pode ser desfeita.</p>
              </div>
            </div>
            <p className="text-sm text-slate-700 dark:text-gray-300">
              Confirmar exclusão desta nota interna{confirmDeleteNote.internalNoteImage ? " e da imagem anexada" : ""}? O registro da mudança de status permanece no histórico.
            </p>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setConfirmDeleteNote(null)} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
              <button
                onClick={() => handleDeleteHistoryNote(confirmDeleteNote)} disabled={deletingNote}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
              >
                {deletingNote ? <Spinner className="h-4 w-4" /> : <Trash2 size={14} />}
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal excluir mensagem do chat */}
      {confirmDeleteMessage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={(e) => { if (e.target === e.currentTarget) setConfirmDeleteMessage(null); }}
        >
          <div className="card w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 dark:bg-red-900/40 text-red-600">
                <Trash2 size={20} />
              </span>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-gray-100">Excluir mensagem</h3>
              <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">Esta ação não pode ser desfeita.</p>
              </div>
            </div>
            <p className="text-sm text-slate-700 dark:text-gray-300">
              Confirmar exclusão desta mensagem enviada ao solicitante?
            </p>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setConfirmDeleteMessage(null)} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
              <button
                onClick={() => handleDeleteMessage(confirmDeleteMessage.id)} disabled={deletingMessage}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
              >
                {deletingMessage ? <Spinner className="h-4 w-4" /> : <Trash2 size={14} />}
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal criar e vincular OS */}
      {showCreateOs && (
        <LinkedCreateOsModal
          ticketId={id}
          onClose={() => setShowCreateOs(false)}
          onCreate={handleOsCreated}
        />
      )}

      <TicketHeader
        ticket={ticket}
        user={user}
        canTransition={canTransition}
        canPauseOrResume={canPauseOrResume}
        isAdmin={isAdmin}
        primary={primary}
        loading={loading}
        dock={dock}
        neighbors={neighbors}
        onBack={() => leave(null)}
        onAssume={doAssume}
        onTakeover={doTakeover}
        onAdvance={(next) => doTransition(next)}
        onGoToCompletion={goToCompletion}
        onResume={doResume}
        onReopen={doReopen}
        onPause={() => { setPauseReason(""); setPauseErr(""); setShowPauseModal(true); }}
        onMaintenance={() => { setMaintenanceReason(""); setMaintenanceErr(""); setShowMaintenanceModal(true); }}
        onCancel={() => { setCancelReason(""); setCancelShowUser(false); setCancelErr(""); setShowCancelModal(true); }}
        onDelete={() => { setShowDeleteModal(true); setDeleteErr(""); }}
        onTransfer={openTransfer}
      />

      <main className="mx-auto grid max-w-[81.25rem] items-start gap-5 p-4 md:p-6 xl:grid-cols-[minmax(0,1fr)_30rem] 2xl:grid-cols-[minmax(0,1fr)_34rem]">
        {/* ── Esquerda: o chamado e o que fazer com ele ── */}
        <div className="space-y-4">
          {ticket.approvalStatus && ticket.approvalStatus !== "NOT_REQUIRED" && (
            <ApprovalPanel approvalStatus={ticket.approvalStatus} approvals={ticket.approvals || []} />
          )}

          {/* AnyDesk — visível para técnico/monitor quando é remoto */}
          {ticket.isRemote && ticket.anyDeskCode && (
            <AnyDeskPanel code={ticket.anyDeskCode} status={ticket.status} />
          )}

          <DataCard
            ticket={ticket}
            inventoryRequests={inventoryRequests}
            categories={categories}
            canEditCategory={canTransition && !["COMPLETED", "CANCELADO"].includes(ticket.status)}
            catSaving={catSaving}
            onSaveCategory={saveCategory}
            onOpenUser={openUserCard}
          />

          <NextStepCard
            ticket={ticket}
            canTransition={canTransition}
            canPauseOrResume={canPauseOrResume}
            form={form}
            setForm={setForm}
            techs={techs}
            units={units}
            inventoryRequests={inventoryRequests}
            unitOptions={unitOptions}
            unitSelections={unitSelections}
            setUnitSelections={setUnitSelections}
            noteImageErr={internalNoteImageErr}
            onNoteImage={handleInternalNoteImage}
            err={err}
            loading={loading}
            isDirty={isDirty}
            primary={primary}
            onTransition={(next) => doTransition(next)}
            onReopen={doReopen}
            onResume={doResume}
          />

          <LinkedOsCard
            linkedOs={linkedOs}
            allOs={allOs}
            showLink={showOsLink}
            canEdit={canTransition}
            osTypes={osTypes}
            onToggleLink={toggleOsLink}
            onLink={linkToOs}
            onCreate={() => setShowCreateOs(true)}
            onCreateRecolhimento={(tipoId) => nav(`/painel/os?newOs=1&tipoId=${tipoId}&ticketId=${id}`)}
          />
        </div>

        {/* ── Direita: conversa, comentários e atividade ── */}
        <SidePanel tab={tab} onTab={changeTab} unseen={unseen} commentsCount={comments.length}>
          {tab === "chat" && (
            <ConversationTab
              ticket={ticket}
              messages={messages}
              highlightId={highlightMsgId}
              locked={messagingLocked}
              scrollSignal={scrollSignal}
              canned={canned}
              userId={user?.id}
              isAdmin={isAdmin}
              onSend={sendMessage}
              onDelete={setConfirmDeleteMessage}
              onLightbox={setLightbox}
              onPoke={whatsappEnabled && !["COMPLETED", "CANCELADO"].includes(ticket.status) ? pokeRequester : undefined}
            />
          )}
          {tab === "comments" && <CommentsTab comments={comments} canWrite={ticket.status !== "COMPLETED"} onAdd={addComment} />}
          {tab === "activity" && (
            <ActivityTab ticket={ticket} ticketId={id} canDeleteNotes={canTransition} onDeleteNote={setConfirmDeleteNote} onLightbox={setLightbox} />
          )}
        </SidePanel>
      </main>

      {/* Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <button
            className="absolute top-4 right-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition"
            onClick={() => setLightbox(null)}
          >
            <X size={18} />
          </button>
          <img
            src={lightbox}
            alt="imagem ampliada"
            className="max-w-full max-h-full object-contain rounded-lg shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}

// ── Modal transferir responsável ─────────────────────────────────────────────
function TransferModal({ units, techs, form, setForm, onClose, onConfirm, loading, error }) {
  const filtered = form.unitId
    ? techs.filter((t) => t.unitId === Number(form.unitId) || t.role === "ADMIN")
    : techs;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card w-full max-w-sm p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600 dark:text-brand-400">
              <Users2 size={18} />
            </span>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Transferir responsável</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-gray-200 transition">
            <X size={18} />
          </button>
        </div>
        <div className="space-y-3">
          <div>
            <label className="field-label">Unidade</label>
            <select
              className="field-input"
              value={form.unitId}
              onChange={(e) => setForm({ ...form, unitId: e.target.value, assignedTechId: "" })}
            >
              <option value="">Selecione a unidade...</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
          <div>
            <label className="field-label">Técnico responsável</label>
            <select
              className="field-input"
              value={form.assignedTechId}
              onChange={(e) => {
                // Unidade e núcleo acompanham o técnico escolhido (o chamado vai para onde ele atende)
                const tech = techs.find((t) => String(t.id) === e.target.value);
                setForm({
                  ...form,
                  assignedTechId: e.target.value,
                  unitId: tech?.unitId ? String(tech.unitId) : form.unitId,
                  nucleoResponsavel: tech?.nucleoResponsavel || form.nucleoResponsavel,
                });
              }}
            >
              <option value="">Selecione o técnico...</option>
              {filtered.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div>
            <label className="field-label">Núcleo responsável</label>
            <select
              className="field-input"
              value={form.nucleoResponsavel ?? ""}
              onChange={(e) => setForm({ ...form, nucleoResponsavel: e.target.value })}
            >
              <option value="">— Não definido</option>
              <option value="NMT">NMT – Manutenção Técnica</option>
              <option value="NIR">NIR – Infraestrutura e Redes</option>
                      <option value="NSS">NSS – Núcleo de Suporte e Sistemas</option>
            </select>
          </div>
        </div>
        {error && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>
        )}
        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
          <button
            onClick={onConfirm}
            disabled={loading || (!form.unitId && !form.assignedTechId)}
            className="btn-primary text-sm py-2 px-4 disabled:opacity-50"
          >
            Confirmar transferência
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Criar e vincular OS ──────────────────────────────────────────────────────
// Reaproveita o formulário completo da tela de OS (ativos, itens do estoque, unidade…);
// preTicketId faz a OS já nascer vinculada a este chamado.
function LinkedCreateOsModal({ ticketId, onClose, onCreate }) {
  const [types, setTypes] = useState(null);
  const [units, setUnits] = useState([]);

  useEffect(() => {
    Promise.all([api.get("/work-order-types"), api.get("/units")])
      .then(([t, u]) => { setTypes(t.data); setUnits(u.data); })
      .catch(() => setTypes([]));
  }, []);

  if (!types || types.length === 0) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onClick={onClose}>
        {types ? <div className="card p-6 text-sm text-slate-600 dark:text-gray-300">Nenhum tipo de OS disponível.</div> : <Spinner className="h-6 w-6" />}
      </div>
    );
  }
  return <CreateOsModal types={types} units={units} preTicketId={ticketId} onClose={onClose} onCreate={onCreate} />;
}

// ── Painel de aprovação ───────────────────────────────────────────────────────
function ApprovalPanel({ approvalStatus, approvals }) {
  const hasGtiApproval = approvals.some((a) => a.isGtiApproval);

  const colors = {
    PENDING:  "border-amber-200  dark:border-amber-700  bg-amber-50  dark:bg-amber-900/15  text-amber-800  dark:text-amber-300",
    APPROVED: "border-emerald-200 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-900/15 text-emerald-800 dark:text-emerald-300",
    REJECTED: "border-red-200    dark:border-red-700    bg-red-50    dark:bg-red-900/15    text-red-800    dark:text-red-300",
  };
  const icons = {
    PENDING:  <ShieldCheck size={16} />,
    APPROVED: <ThumbsUp   size={16} />,
    REJECTED: <ThumbsDown size={16} />,
  };
  const labels = {
    PENDING:  hasGtiApproval ? "Aguardando aprovação do Chefe de Setor e GTI" : "Aguardando aprovação do Chefe de Setor",
    APPROVED: hasGtiApproval ? "Aprovado pelo Chefe de Setor e GTI" : "Aprovado pelo Chefe de Setor",
    REJECTED: hasGtiApproval ? "Reprovado" : "Reprovado pelo Chefe de Setor",
  };

  return (
    <div className={`card px-5 py-4 border-l-4 ${colors[approvalStatus] || ""}`}>
      <div className="flex items-center gap-2 font-semibold text-sm mb-2">
        {icons[approvalStatus]}
        {labels[approvalStatus] || approvalStatus}
      </div>

      {/* Motivo da reprovação em destaque */}
      {approvalStatus === "REJECTED" && approvals.filter((a) => a.status === "REJECTED" && a.note).length > 0 && (
        <div className="space-y-1.5 mt-1 mb-2">
          {approvals.filter((a) => a.status === "REJECTED" && a.note).map((a) => (
            <div key={`note-${a.id}`} className="rounded-lg bg-red-100 dark:bg-red-900/40 border border-red-200 dark:border-red-800 px-3 py-2.5">
              <p className="text-xs font-semibold text-red-700 dark:text-red-300 mb-1">Motivo da reprovação</p>
              <p className="text-sm text-red-800 dark:text-red-200">"{a.note}"</p>
              {(a.chefUserName || a.decidedAt) && (
                <p className="text-xs text-red-600/70 dark:text-red-400/70 mt-1.5">
                  {a.chefUserName}{a.decidedAt ? ` · ${new Date(a.decidedAt).toLocaleString("pt-BR")}` : ""}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {approvals.length > 0 && (
        <div className="space-y-1.5">
          {approvals.map((a) => (
            <div key={a.id} className="flex items-center gap-2 text-xs flex-wrap">
              <span className={`rounded-full px-2 py-0.5 font-medium ${
                a.status === "APPROVED" ? "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400"
                : a.status === "REJECTED" ? "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400"
                : "bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400"
              }`}>
                {a.status === "APPROVED" ? "Aprovado" : a.status === "REJECTED" ? "Reprovado" : "Pendente"}
              </span>
              <span className="text-slate-600 dark:text-gray-400">
                {a.isGtiApproval ? "Chefe da GTI" : a.chefDeptName}
                {a.chefUserName && <span className="text-slate-400 dark:text-gray-500"> — {a.chefUserName}</span>}
              </span>
              {a.decidedAt && (
                <span className="text-slate-400 dark:text-gray-500 text-[11px] ml-auto">
                  {new Date(a.decidedAt).toLocaleDateString("pt-BR")}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Painel AnyDesk para o técnico ──────────────────────────────────────────
function AnyDeskPanel({ code, status }) {
  const [copied, setCopied] = useState(false);

  async function copyCode() {
    if (!(await copyText(code.replace(/\s/g, "")))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const isActive = ["OPEN", "VIEWED", "EN_ROUTE", "IN_SERVICE"].includes(status);

  return (
    <div className={`card p-5 border-l-4 ${isActive ? "border-cyan-400 dark:border-cyan-600" : "border-slate-200 dark:border-gray-700"}`}>
      <div className="flex items-center gap-3 mb-4">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
          isActive ? "bg-cyan-100 dark:bg-cyan-900/40 text-cyan-600 dark:text-cyan-400"
                   : "bg-slate-100 dark:bg-gray-800 text-slate-400 dark:text-gray-500"
        }`}>
          <MonitorSmartphone size={20} />
        </span>
        <div>
          <div className="font-semibold text-slate-900 dark:text-gray-100 text-sm">Atendimento Remoto — AnyDesk</div>
          <div className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">
            {isActive ? "Use o código abaixo para se conectar ao computador do solicitante" : "Chamado concluído"}
          </div>
        </div>
      </div>

      {/* Código em destaque */}
      <div className="rounded-xl bg-slate-50 dark:bg-gray-800 border border-slate-200 dark:border-gray-700 px-4 py-3 mb-3">
        <div className="text-xs text-slate-500 dark:text-gray-400 mb-1">Código AnyDesk do solicitante</div>
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono font-bold text-2xl text-slate-800 dark:text-gray-100 tracking-widest">
            {code}
          </span>
          <button
            onClick={copyCode}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition shrink-0 ${
              copied
                ? "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400"
                : "bg-slate-200 dark:bg-gray-700 text-slate-600 dark:text-gray-300 hover:bg-slate-300 dark:hover:bg-gray-600"
            }`}
          >
            {copied ? <><CheckIcon size={13} /> Copiado!</> : <><Copy size={13} /> Copiar</>}
          </button>
        </div>
      </div>

      {/* Link direto */}
      {isActive && (
        <a
          href={`anydesk:${code.replace(/\s/g, "")}`}
          className="inline-flex items-center gap-2 w-full justify-center rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white px-4 py-2.5 text-sm font-semibold transition"
        >
          <MonitorSmartphone size={16} />
          Abrir AnyDesk e conectar
        </a>
      )}
    </div>
  );
}
