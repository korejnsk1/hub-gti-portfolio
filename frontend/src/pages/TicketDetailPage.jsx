import { useEffect, useRef, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { copyText } from "../lib/clipboard";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useMessagePopups } from "../context/MessagePopupContext";
import { StatusBadge, InfoItem, Alert, Spinner, ActiveOsTag, Linkify } from "../components/ui";
import { formatElapsed, formatTicketOpenElapsed, formatSentTime, STATUS_LABEL, STATUS_ORDER, statusIndex } from "../lib/statuses";
import { useServerTick, serverNow } from "../lib/serverTime";
import { isImageMessage } from "../lib/messages";
import { ArrowLeft, Clock, CheckCircle2, Circle, ChevronRight, Trash2, AlertTriangle, MonitorSmartphone, Copy, Check as CheckIcon, ClipboardList, Plus, ExternalLink, Shield, ShieldCheck, ShieldX, ThumbsUp, ThumbsDown, UserCheck, X, MessageSquare, ArrowRight, FileText, RotateCcw, Users2, Send, Timer, ImageIcon, Ban, Edit2, Star, Pin, PinOff, User, Mail, Phone, Building2, CalendarDays, CreditCard, PackageCheck } from "lucide-react";

const CHAT_STICKY_KEY = "hd_chat_sticky";

const TRANSITION_LABEL = {
  VIEWED:     "Marcar como Visualizado",
  EN_ROUTE:   "Técnico a caminho",
  IN_SERVICE: "Iniciar atendimento",
  COMPLETED:  "Concluir chamado",
};

const TRANSITION_LABEL_REMOTE = {
  VIEWED:     "Marcar como Visualizado",
  IN_SERVICE: "Iniciar atendimento remoto",
  COMPLETED:  "Concluir chamado",
};

const TRANSITION_COLOR = {
  VIEWED:     "btn-secondary",
  EN_ROUTE:   "bg-amber-500 hover:bg-amber-600 text-white rounded-xl px-4 py-2.5 text-sm font-semibold inline-flex items-center gap-2 transition",
  IN_SERVICE: "bg-violet-600 hover:bg-violet-700 text-white rounded-xl px-4 py-2.5 text-sm font-semibold inline-flex items-center gap-2 transition",
  COMPLETED:  "bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl px-4 py-2.5 text-sm font-semibold inline-flex items-center gap-2 transition",
};

const PRIORITY_LABEL = { LOW: "Baixa", MEDIUM: "Média", HIGH: "Alta", URGENT: "Urgente" };
const PRIORITY_COLOR  = {
  LOW:    "bg-slate-100 dark:bg-gray-700 text-slate-500 dark:text-gray-400",
  MEDIUM: "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400",
  HIGH:   "bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400",
  URGENT: "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 font-semibold",
};

const ROLE_LABEL = { ADMIN: "Admin", TECHNICIAN: "Técnico", CHEFE_SETOR: "Chefe de Setor", USER: "Usuário" };

// Retorna 1-2 iniciais de um nome completo
function getInitials(name) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  return parts.length === 1
    ? parts[0][0].toUpperCase()
    : (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const STATUS_DESC = {
  OPEN:       "Chamado registrado, aguardando análise",
  VIEWED:     "Técnico visualizou e atribuiu responsável",
  EN_ROUTE:   "Técnico a caminho do departamento",
  IN_SERVICE: "Atendimento em andamento",
  COMPLETED:  "Problema resolvido",
  PAUSADO:    "Chamado pausado temporariamente",
  MANUTENCAO: "Aguardando manutenção",
};

export default function TicketDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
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
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState("");
  const [commentSending, setCommentSending] = useState(false);
  const [messages, setMessages] = useState([]);
  const [highlightMsgId, setHighlightMsgId] = useState(null);
  const [newMessage, setNewMessage] = useState("");
  const [msgSending, setMsgSending] = useState(false);
  const [msgErr, setMsgErr] = useState("");
  const [lightbox, setLightbox] = useState(null);
  const msgEndRef     = useRef(null);
  const msgImgRef     = useRef(null);
  const scrollFlagRef = useRef(true);
  const [chatSticky, setChatSticky] = useState(() => localStorage.getItem(CHAT_STICKY_KEY) !== "0");

  function toggleChatSticky() {
    setChatSticky((v) => {
      const next = !v;
      localStorage.setItem(CHAT_STICKY_KEY, next ? "1" : "0");
      return next;
    });
  }
  const [deleting, setDeleting] = useState(false);
  const [showReopenModal,  setShowReopenModal]  = useState(false);
  const [reopenReason,     setReopenReason]     = useState("");
  const [reopenErr,        setReopenErr]        = useState("");
  const [showCancelModal,  setShowCancelModal]  = useState(false);
  const [cancelReason,     setCancelReason]     = useState("");
  const [cancelShowUser,   setCancelShowUser]   = useState(false);
  const [cancelErr,        setCancelErr]        = useState("");
  const [showUnsavedModal, setShowUnsavedModal] = useState(false);
  const [showPauseModal,       setShowPauseModal]       = useState(false);
  const [pauseReason,          setPauseReason]          = useState("");
  const [pauseErr,             setPauseErr]             = useState("");
  const [showMaintenanceModal, setShowMaintenanceModal] = useState(false);
  const [maintenanceReason,    setMaintenanceReason]    = useState("");
  const [maintenanceErr,       setMaintenanceErr]       = useState("");

  const [userCard, setUserCard] = useState(null); // { loading, data, error } | null
  const [confirmDeleteNote, setConfirmDeleteNote] = useState(null);
  const [deletingNote, setDeletingNote] = useState(false);
  const [confirmDeleteMessage, setConfirmDeleteMessage] = useState(null);
  const [deletingMessage, setDeletingMessage] = useState(false);

  async function openUserCard(userId) {
    if (!userId) return;
    setUserCard({ loading: true, data: null, error: "" });
    try {
      const { data } = await api.get(`/users/${userId}`);
      setUserCard({ loading: false, data, error: "" });
    } catch (e) {
      setUserCard({ loading: false, data: null, error: e.response?.data?.error || "Erro ao carregar dados do usuário" });
    }
  }

  const [categories,        setCategories]        = useState([]);
  const [editCat,           setEditCat]           = useState(false);
  const [editCategoryId,    setEditCategoryId]    = useState("");
  const [editSubcategoryId, setEditSubcategoryId] = useState("");
  const [catSaving,         setCatSaving]         = useState(false);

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

  useEffect(() => {
    load();
    api.get("/units").then((r) => setUnits(r.data));
    api.get("/technicians").then((r) => setTechs(r.data));
    api.get("/categories").then((r) => setCategories(r.data));
    api.get(`/work-orders?ticketId=${id}`).then((r) => setLinkedOs(r.data));
    api.get("/work-order-types").then((r) => setOsTypes(r.data)).catch(() => {});
    api.get(`/tickets/${id}/comments`).then((r) => setComments(r.data)).catch(() => {});
    api.get(`/tickets/${id}/messages`).then((r) => setMessages(r.data)).catch(() => {});
    // Polling de mensagens a cada 15s para detectar respostas do usuário
    const tm = setInterval(async () => {
      try {
        const { data } = await api.get(`/tickets/${id}/messages`);
        setMessages((prev) => {
          const newOnes = data.slice(prev.length);
          const newIncoming = newOnes.find((m) => m.fromUser);
          if (newIncoming) {
            scrollFlagRef.current = true;
            setHighlightMsgId(newIncoming.id);
            setTimeout(() => setHighlightMsgId((h) => (h === newIncoming.id ? null : h)), 3000);
          }
          return data;
        });
      } catch (_) {}
    }, 15000);
    return () => clearInterval(tm);
  }, [id]);

  // Rola para o fim apenas quando há mensagens novas (não em cada poll)
  useEffect(() => {
    if (!scrollFlagRef.current) return;
    scrollFlagRef.current = false;
    msgEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function load() {
    const { data } = await api.get(`/tickets/${id}`);
    setTicket(data);
    setForm((f) => ({ ...f, unitId: data.unit?.id || "", assignedTechId: data.technician?.id || "", nucleoResponsavel: data.nucleoResponsavel || "" }));
  }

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

  async function handleOsCreated(os) {
    // auto-link to current ticket
    await api.post(`/work-orders/${os.id}/tickets`, { ticketId: Number(id) });
    const res = await api.get(`/work-orders?ticketId=${id}`);
    setLinkedOs(res.data);
    setShowCreateOs(false);
  }

  async function doTransition(toStatus) {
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
      });
      setForm((f) => ({ ...f, internalNote: "", internalNoteImage: null, cause: "", solution: "", completionNote: "" }));
      setUnitSelections({});
      addToast({ message: "Status atualizado com sucesso", type: "success" });
      load();
    } catch (e) {
      setErr(e.response?.data?.error || "Erro na transição");
    } finally {
      setLoading(false);
    }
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
    try {
      const { data } = await api.patch(`/tickets/${id}/assign`, {
        assignedTechId:   transferForm.assignedTechId   ? Number(transferForm.assignedTechId) : undefined,
        unitId:           transferForm.unitId           ? Number(transferForm.unitId)         : undefined,
        nucleoResponsavel: transferForm.nucleoResponsavel || undefined,
      });
      addToast({ message: "Chamado transferido com sucesso", type: "success" });
      setShowTransfer(false);
      load();
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao transferir chamado");
    } finally {
      setLoading(false);
    }
  }

  async function saveCategory() {
    setCatSaving(true);
    setErr("");
    try {
      const { data } = await api.patch(`/tickets/${id}/recategorize`, {
        categoryId:    Number(editCategoryId),
        subcategoryId: editSubcategoryId ? Number(editSubcategoryId) : null,
      });
      setTicket((t) => ({ ...t, category: data.category, subcategory: data.subcategory }));
      setEditCat(false);
      addToast({ message: "Categoria atualizada", type: "success" });
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao atualizar categoria");
    } finally {
      setCatSaving(false);
    }
  }

  async function doSendMessage() {
    if (!newMessage.trim()) return;
    setMsgSending(true);
    setMsgErr("");
    try {
      const { data } = await api.post(`/tickets/${id}/messages`, { content: newMessage });
      scrollFlagRef.current = true;
      setMessages((prev) => [...prev, data]);
      setNewMessage("");
    } catch (e) {
      setMsgErr(e.response?.data?.error || "Erro ao enviar mensagem");
    } finally {
      setMsgSending(false);
    }
  }

  function handleMsgPaste(e) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        e.preventDefault();
        const file = item.getAsFile();
        if (!file) return;
        if (file.size > 3 * 1024 * 1024) { setMsgErr("Imagem muito grande. Máximo 3 MB."); return; }
        const reader = new FileReader();
        reader.onload = async (ev) => {
          setMsgSending(true); setMsgErr("");
          try {
            const { data } = await api.post(`/tickets/${id}/messages`, { content: ev.target.result });
            scrollFlagRef.current = true;
            setMessages((prev) => [...prev, data]);
          } catch (err) {
            setMsgErr(err.response?.data?.error || "Erro ao enviar imagem");
          } finally { setMsgSending(false); }
        };
        reader.readAsDataURL(file);
        return;
      }
    }
  }

  function handleInternalNoteImage(e) {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setInternalNoteImageErr("Imagem muito grande. Máximo 3 MB.");
      e.target.value = "";
      return;
    }
    setInternalNoteImageErr("");
    const reader = new FileReader();
    reader.onload = (ev) => {
      setForm((f) => ({ ...f, internalNoteImage: ev.target.result }));
      e.target.value = "";
    };
    reader.readAsDataURL(file);
  }

  function handleMsgImage(e) {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setMsgErr("Imagem muito grande. Máximo 3 MB.");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = async (ev) => {
      setMsgSending(true);
      setMsgErr("");
      try {
        const { data } = await api.post(`/tickets/${id}/messages`, { content: ev.target.result });
        scrollFlagRef.current = true;
        setMessages((prev) => [...prev, data]);
      } catch (err) {
        setMsgErr(err.response?.data?.error || "Erro ao enviar imagem");
      } finally {
        setMsgSending(false);
        e.target.value = "";
      }
    };
    reader.readAsDataURL(file);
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
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
      setConfirmDeleteMessage(null);
    } catch (e) {
      addToast({ message: e.response?.data?.error || "Erro ao excluir mensagem", type: "error" });
    } finally {
      setDeletingMessage(false);
    }
  }

  async function doAddComment() {
    if (!newComment.trim()) return;
    setCommentSending(true);
    try {
      const { data } = await api.post(`/tickets/${id}/comments`, { text: newComment });
      setComments((prev) => [...prev, data]);
      setNewComment("");
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao adicionar comentário");
    } finally {
      setCommentSending(false);
    }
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

  if (!ticket) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-gray-950">
      <Spinner className="h-8 w-8" />
    </div>
  );

  const canTransition   = ["TECHNICIAN", "ADMIN"].includes(user?.role);
  const canPauseOrResume = ["TECHNICIAN", "ADMIN", "CHEFE_SETOR"].includes(user?.role);
  const isAdmin       = user?.role === "ADMIN";
  const filteredTechs = techs;

  // Técnico só pode conversar com o solicitante depois de colocar o chamado em atendimento
  const PRE_SERVICE_STATUSES = ["OPEN", "VIEWED", "EN_ROUTE"];
  const messagingLocked = user?.role === "TECHNICIAN" && PRE_SERVICE_STATUSES.includes(ticket.status);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950">
      {showTransfer && (
        <TransferModal
          units={units}
          techs={techs}
          form={transferForm}
          setForm={setTransferForm}
          onClose={() => setShowTransfer(false)}
          onConfirm={doTransfer}
          loading={loading}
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
                onClick={() => nav(-1)}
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
      {userCard && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={(e) => { if (e.target === e.currentTarget) setUserCard(null); }}
        >
          <div className="card w-full max-w-sm p-6 space-y-4">
            {userCard.loading ? (
              <div className="flex justify-center py-6"><Spinner className="h-6 w-6" /></div>
            ) : userCard.error ? (
              <>
                <p className="text-sm text-red-600 dark:text-red-400">{userCard.error}</p>
                <div className="flex justify-end">
                  <button onClick={() => setUserCard(null)} className="btn-secondary text-sm py-2 px-4">Fechar</button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400">
                      <User size={20} />
                    </span>
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-gray-100 truncate">{userCard.data.name}</div>
                      <div className="text-xs text-slate-500 dark:text-gray-400">
                        {ROLE_LABEL[userCard.data.role] || userCard.data.role}
                        {!userCard.data.active && <span className="text-red-500 dark:text-red-400"> · Inativo</span>}
                      </div>
                    </div>
                  </div>
                  <button onClick={() => setUserCard(null)} className="text-slate-400 hover:text-slate-600 dark:hover:text-gray-300 transition shrink-0">
                    <X size={16} />
                  </button>
                </div>
                <div className="space-y-2 text-sm">
                  {userCard.data.department && (
                    <div className="flex items-center gap-2 text-slate-600 dark:text-gray-300">
                      <Building2 size={14} className="text-slate-400 dark:text-gray-500 shrink-0" />
                      {userCard.data.department.name}
                      {userCard.data.unit && <span className="text-slate-400 dark:text-gray-500"> · {userCard.data.unit.name}</span>}
                    </div>
                  )}
                  {userCard.data.email && (
                    <div className="flex items-center gap-2 text-slate-600 dark:text-gray-300">
                      <Mail size={14} className="text-slate-400 dark:text-gray-500 shrink-0" />
                      {userCard.data.email}
                    </div>
                  )}
                  {userCard.data.telefone && (
                    <div className="flex items-center gap-2 text-slate-600 dark:text-gray-300">
                      <Phone size={14} className="text-slate-400 dark:text-gray-500 shrink-0" />
                      {userCard.data.telefone}
                    </div>
                  )}
                  {userCard.data.cpf && (
                    <div className="flex items-center gap-2 text-slate-600 dark:text-gray-300">
                      <CreditCard size={14} className="text-slate-400 dark:text-gray-500 shrink-0" />
                      CPF {userCard.data.cpf}
                    </div>
                  )}
                  {userCard.data.matricula && (
                    <div className="flex items-center gap-2 text-slate-600 dark:text-gray-300">
                      <UserCheck size={14} className="text-slate-400 dark:text-gray-500 shrink-0" />
                      Matrícula {userCard.data.matricula}
                    </div>
                  )}
                  {userCard.data.createdAt && (
                    <div className="flex items-center gap-2 text-slate-600 dark:text-gray-300">
                      <CalendarDays size={14} className="text-slate-400 dark:text-gray-500 shrink-0" />
                      Cadastrado em {new Date(userCard.data.createdAt).toLocaleDateString("pt-BR")}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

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
        <CreateOsModal
          onClose={() => setShowCreateOs(false)}
          onCreate={handleOsCreated}
        />
      )}

      {/* Sub-header */}
      <div className="bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-gray-700">
        <div className="max-w-6xl mx-auto px-4 h-12 flex items-center gap-3 text-sm">
          <button
            onClick={() => {
              if (isDirty) { setShowUnsavedModal(true); return; }
              nav(-1);
            }}
            className="flex items-center gap-1.5 text-slate-500 dark:text-gray-400 hover:text-slate-700 dark:hover:text-gray-200 transition"
          >
            <ArrowLeft size={14} />
            Painel
          </button>
          <ChevronRight size={14} className="text-slate-300 dark:text-gray-600" />
          <span className="font-mono text-slate-600 dark:text-gray-300">{ticket.ticketNumber}</span>
          <div className="ml-auto flex items-center gap-2">
            <StatusBadge status={ticket.status} />
            <ActiveOsTag activeWorkOrder={ticket.activeWorkOrder} />
            {canPauseOrResume && ["OPEN", "VIEWED", "EN_ROUTE", "IN_SERVICE"].includes(ticket.status) && (
              <button
                onClick={() => { setPauseReason(""); setPauseErr(""); setShowPauseModal(true); }}
                className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-gray-500 hover:text-zinc-600 dark:hover:text-zinc-300 transition px-2 py-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800/60"
                title="Pausar chamado"
              >
                <Clock size={13} />
                <span className="hidden sm:inline">Pausar</span>
              </button>
            )}
            {canPauseOrResume && ["OPEN", "VIEWED", "EN_ROUTE", "IN_SERVICE"].includes(ticket.status) && (
              <button
                onClick={() => { setMaintenanceReason(""); setMaintenanceErr(""); setShowMaintenanceModal(true); }}
                className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-gray-500 hover:text-orange-600 dark:hover:text-orange-400 transition px-2 py-1 rounded-lg hover:bg-orange-50 dark:hover:bg-orange-900/20"
                title="Colocar em manutenção"
              >
                <Clock size={13} />
                <span className="hidden sm:inline">Manutenção</span>
              </button>
            )}
            {canTransition && ticket.status !== "CANCELADO" && ticket.status !== "COMPLETED" && (
              <button
                onClick={() => { setCancelReason(""); setCancelShowUser(false); setCancelErr(""); setShowCancelModal(true); }}
                className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-gray-500 hover:text-orange-600 dark:hover:text-orange-400 transition px-2 py-1 rounded-lg hover:bg-orange-50 dark:hover:bg-orange-900/20"
                title="Cancelar chamado"
              >
                <Ban size={13} />
                <span className="hidden sm:inline">Cancelar</span>
              </button>
            )}
            {isAdmin && (
              <button
                onClick={() => { setShowDeleteModal(true); setDeleteErr(""); }}
                className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-gray-500 hover:text-red-600 dark:hover:text-red-400 transition px-2 py-1 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20"
                title="Excluir chamado"
              >
                <Trash2 size={13} />
                <span className="hidden sm:inline">Excluir</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <main className="max-w-6xl mx-auto p-4 md:p-6 grid lg:grid-cols-2 gap-5">

        {/* ── Coluna A: informações do chamado ── */}
        <div className="space-y-4">

          {/* Status + tempo */}
          <div className="card px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="text-lg font-semibold text-slate-900 dark:text-gray-100">{STATUS_LABEL[ticket.status]}</div>
                {ticket.priority && (
                  <span className={`text-xs rounded-full px-2 py-0.5 ${PRIORITY_COLOR[ticket.priority] || ""}`}>
                    {PRIORITY_LABEL[ticket.priority] || ticket.priority}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-gray-400 mt-0.5">
                <Clock size={11} />
                Aberto há {formatTicketOpenElapsed(ticket, serverNow())}
                {ticket.openedAt && (
                  <span className="text-slate-400 dark:text-gray-500 ml-1">
                    · {new Date(ticket.openedAt).toLocaleString("pt-BR")}
                  </span>
                )}
              </div>
              {ticket.status === "COMPLETED" && ticket.completedAt && (
                <div className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 mt-0.5">
                  <CheckCircle2 size={11} />
                  Concluído há {formatElapsed(ticket.completedAt, null, serverNow())}
                </div>
              )}
            </div>
            {ticket.slaDeadline && !["COMPLETED", "PAUSADO", "MANUTENCAO"].includes(ticket.status) && (() => {
              const now = new Date();
              const deadline = new Date(ticket.slaDeadline);
              const breached = deadline < now;
              const diff = Math.abs(deadline - now);
              const hours = Math.floor(diff / 3600000);
              const mins  = Math.floor((diff % 3600000) / 60000);
              return (
                <div className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl font-medium ${
                  breached
                    ? "bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 ring-1 ring-red-200 dark:ring-red-800"
                    : "bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 ring-1 ring-amber-200 dark:ring-amber-700"
                }`}>
                  <Timer size={12} />
                  {breached
                    ? `SLA excedido há ${hours}h${mins > 0 ? ` ${mins}min` : ""}`
                    : `SLA: ${hours}h${mins > 0 ? ` ${mins}min` : ""} restantes`}
                </div>
              );
            })()}
          </div>

          {/* Dados */}
          <div className="card p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-gray-100 mb-4">Dados do chamado</h3>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
              {ticket.beneficiaryName ? (
                <>
                  <InfoItem label="Para (solicitante)" value={ticket.beneficiaryName} />
                  <InfoItem label="Matrícula"          value={ticket.beneficiaryMatricula || "—"} />
                  <InfoItem label="E-mail"             value={ticket.beneficiaryEmail     || "—"} />
                  <InfoItem label="Setor"              value={ticket.beneficiaryDept || ticket.department} />
                  <InfoItem label="Aberto por"         value={ticket.requesterName} onClick={ticket.requesterId ? () => openUserCard(ticket.requesterId) : undefined} />
                </>
              ) : (
                <>
                  <InfoItem label="Solicitante"  value={ticket.requesterName} onClick={ticket.requesterId ? () => openUserCard(ticket.requesterId) : undefined} />
                  <InfoItem label="Matrícula"    value={ticket.requesterMatricula || "—"} />
                  <InfoItem label="E-mail"       value={ticket.requesterEmail     || "—"} />
                  <InfoItem label="Departamento" value={ticket.department} />
                </>
              )}
              {editCat ? (
                <div className="sm:col-span-2 rounded-xl bg-slate-50 dark:bg-gray-800/60 px-3 py-3 space-y-2.5">
                  <div className="text-xs font-medium text-slate-500 dark:text-gray-400">Alterar categoria</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] text-slate-400 dark:text-gray-500 mb-1 block">Categoria *</label>
                      <select
                        value={editCategoryId}
                        onChange={(e) => { setEditCategoryId(e.target.value); setEditSubcategoryId(""); }}
                        className="field-input text-sm"
                        autoFocus
                      >
                        <option value="">Selecione...</option>
                        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>
                    {(() => {
                      const cat = categories.find((c) => c.id === Number(editCategoryId));
                      const needsSub = cat && !cat.allowsFreeText && cat.code !== "REMOTE";
                      return (
                        <div>
                          <label className="text-[11px] text-slate-400 dark:text-gray-500 mb-1 block">
                            Subcategoria {needsSub ? "*" : <span className="text-slate-300 dark:text-gray-600">(não aplicável)</span>}
                          </label>
                          <select
                            value={editSubcategoryId}
                            onChange={(e) => setEditSubcategoryId(e.target.value)}
                            disabled={!needsSub}
                            className="field-input text-sm disabled:opacity-40"
                          >
                            <option value="">{needsSub ? "Selecione..." : "—"}</option>
                            {needsSub && cat.subcategories?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                        </div>
                      );
                    })()}
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={saveCategory}
                      disabled={catSaving || !editCategoryId}
                      className="inline-flex items-center gap-1 rounded-lg bg-brand-600 hover:bg-brand-700 text-white px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60"
                    >
                      {catSaving ? <Spinner className="h-3 w-3" /> : <CheckIcon size={12} />} Salvar
                    </button>
                    <button onClick={() => setEditCat(false)} className="btn-secondary text-xs px-3 py-1.5">Cancelar</button>
                  </div>
                </div>
              ) : (
                <>
                  <InfoItem label="Categoria" value={ticket.category?.name} />
                  <div className="flex items-stretch gap-1 min-w-0">
                    <div className="flex-1 min-w-0">
                      <InfoItem label="Subcategoria" value={ticket.subcategory?.name} />
                    </div>
                    {canTransition && !["COMPLETED","CANCELADO"].includes(ticket.status) && (
                      <button
                        onClick={() => {
                          setEditCategoryId(String(ticket.category?.id ?? ""));
                          setEditSubcategoryId(String(ticket.subcategory?.id ?? ""));
                          setEditCat(true);
                        }}
                        title="Alterar categoria"
                        className="shrink-0 self-center p-1.5 rounded-lg text-slate-400 hover:text-brand-600 dark:hover:text-brand-400 hover:bg-slate-100 dark:hover:bg-gray-700 transition"
                      >
                        <Edit2 size={13} />
                      </button>
                    )}
                  </div>
                </>
              )}
              <InfoItem label="Unidade" value={ticket.unit?.name} />
              <InfoItem label="Técnico" value={ticket.technician?.name} />
              {ticket.nucleoResponsavel && (
                <InfoItem label="Núcleo" value={
                  ticket.nucleoResponsavel === "NMT" ? "NMT – Manutenção Técnica" :
                  ticket.nucleoResponsavel === "NIR" ? "NIR – Infraestrutura e Redes" :
                  ticket.nucleoResponsavel === "NSS" ? "NSS – Núcleo de Suporte e Sistemas" :
                  ticket.nucleoResponsavel
                } />
              )}
            </dl>

            {ticket.freeTextDescription && (
              <div className="mt-4 rounded-xl bg-slate-50 dark:bg-gray-800 border border-slate-200 dark:border-gray-700 px-4 py-3">
                <div className="text-xs font-medium text-slate-500 dark:text-gray-400 mb-1">Descrição</div>
                <p className="text-sm text-slate-700 dark:text-gray-200 whitespace-pre-wrap"><Linkify text={ticket.freeTextDescription} /></p>
              </div>
            )}

            {inventoryRequests.length > 0 && (
              <div className="mt-3 rounded-xl bg-slate-50 dark:bg-gray-800 border border-slate-200 dark:border-gray-700 px-4 py-3">
                <div className="text-xs font-medium text-slate-500 dark:text-gray-400 mb-1.5">Itens solicitados do estoque</div>
                <ul className="space-y-1">
                  {inventoryRequests.map((r, i) => (
                    <li key={i} className="text-sm text-slate-700 dark:text-gray-200 flex items-center gap-1.5">
                      <ClipboardList size={13} className="text-slate-400 shrink-0" />
                      {r.itemName} <span className="text-slate-400 dark:text-gray-500">× {r.quantity}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {ticket.cause && (
              <div className="mt-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 px-4 py-3">
                <div className="text-xs font-medium text-amber-700 dark:text-amber-400 mb-1">Causa do problema</div>
                <p className="text-sm text-amber-900 dark:text-amber-200">{ticket.cause}</p>
              </div>
            )}
            {ticket.solution && (
              <div className="mt-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-700 px-4 py-3">
                <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mb-1">Solução aplicada</div>
                <p className="text-sm text-emerald-900 dark:text-emerald-200">{ticket.solution}</p>
              </div>
            )}

            {ticket.feedback && (
              <div className="mt-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 px-4 py-3">
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-400">Avaliação do solicitante</span>
                  <div className="flex gap-0.5">
                    {[1,2,3,4,5].map((n) => (
                      <Star
                        key={n}
                        size={13}
                        className={n <= ticket.feedback.rating
                          ? "fill-amber-400 text-amber-400"
                          : "text-amber-200 dark:text-amber-700"}
                      />
                    ))}
                  </div>
                  <span className="text-xs text-amber-600 dark:text-amber-500 font-semibold">
                    {ticket.feedback.rating}/5
                  </span>
                </div>
                {ticket.feedback.comment ? (
                  <p className="text-sm text-amber-900 dark:text-amber-200 italic">"{ticket.feedback.comment}"</p>
                ) : (
                  <p className="text-xs text-amber-600 dark:text-amber-500">Sem comentário</p>
                )}
              </div>
            )}
          </div>

          {/* Acompanhamento — timeline */}
          {(() => {
            const isCancelled   = ticket.status === "CANCELADO";
            const isPaused      = ticket.status === "PAUSADO" || ticket.status === "MANUTENCAO";
            // Pausado/em manutenção não têm posição própria na timeline linear — mostra o
            // progresso real até o status em que o chamado estava antes de pausar.
            const displayStatus = isPaused ? (ticket.previousStatus || ticket.status) : ticket.status;
            const currentIdx    = statusIndex(displayStatus);
            const needsApproval = ticket.approvalStatus && ticket.approvalStatus !== "NOT_REQUIRED";
            const isRejected    = ticket.approvalStatus === "REJECTED";
            const visibleStatuses = STATUS_ORDER.filter(
              (s) => (s !== "EN_ROUTE" || (ticket.presential && !ticket.isRemote)) &&
                     (s !== "CANCELADO" || ticket.status === "CANCELADO")
            );
            const timestamps = {
              OPEN:       ticket.openedAt,
              VIEWED:     ticket.viewedAt,
              EN_ROUTE:   ticket.enRouteAt,
              IN_SERVICE: ticket.inServiceAt,
              COMPLETED:  ticket.completedAt,
            };
            const approvalDone   = ticket.approvalStatus === "APPROVED" || ticket.approvalStatus === "REJECTED";
            const hasGtiApproval = ticket.approvals?.some((a) => a.isGtiApproval) ?? false;
            const approvalColors =
              ticket.approvalStatus === "APPROVED" ? "border-emerald-500 bg-emerald-500 text-white"
              : ticket.approvalStatus === "REJECTED" ? "border-red-500 bg-red-500 text-white"
              : "border-amber-400 bg-amber-50 dark:bg-amber-900/20 text-amber-500 dark:text-amber-400";
            const approvalLabel =
              ticket.approvalStatus === "APPROVED"
                ? (hasGtiApproval ? "Autorizado pelo Chefe de Setor e GTI" : "Autorizado pelo Chefe de Setor")
              : ticket.approvalStatus === "REJECTED"
                ? "Reprovado"
              : (hasGtiApproval ? "Aguardando aprovação do Chefe de Setor e GTI" : "Aguardando aprovação do Chefe de Setor");
            const approvalDesc =
              ticket.approvalStatus === "APPROVED"
                ? (hasGtiApproval ? "Solicitação autorizada — OS criada automaticamente" : "Solicitação autorizada — encaminhada para a GTI")
              : ticket.approvalStatus === "REJECTED"
                ? (ticket.approvalNote ? `Motivo: ${ticket.approvalNote}` : "Solicitação não autorizada")
              : (hasGtiApproval ? "Aguardando decisão do Chefe de Setor e da GTI" : "Aguardando decisão do Chefe de Setor");

            return (
              <div className="card p-5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-gray-100 mb-5">Acompanhamento</h3>
                <ol className="space-y-0">
                  {visibleStatuses.map((s, i) => {
                    const done   = !isRejected && (
                      isCancelled
                        ? (s === "CANCELADO" || s === "OPEN" || !!timestamps[s])
                        : statusIndex(s) <= currentIdx
                    );
                    const isLast = i === visibleStatuses.length - 1;
                    const approvalInsert = needsApproval && s === "VIEWED";

                    return (
                      <li key={s}>
                        {/* Approval step inserted before VIEWED */}
                        {approvalInsert && (
                          <div className="flex gap-3">
                            <div className="flex flex-col items-center">
                              <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition ${
                                approvalDone ? approvalColors : "border-amber-300 bg-amber-50 dark:bg-amber-900/20 text-amber-400"
                              }`}>
                                {ticket.approvalStatus === "APPROVED" ? <ShieldCheck size={13} />
                                 : ticket.approvalStatus === "REJECTED" ? <ShieldX size={13} />
                                 : <Shield size={13} />}
                              </div>
                              <div className={`w-0.5 flex-1 min-h-[28px] my-1 ${ticket.approvalStatus === "APPROVED" ? "bg-brand-600" : "bg-slate-200 dark:bg-gray-700"}`} />
                            </div>
                            <div className="pb-4 min-w-0">
                              <div className={`text-sm font-medium leading-7 ${approvalDone ? "text-slate-900 dark:text-gray-100" : "text-amber-600 dark:text-amber-400"}`}>
                                {approvalLabel}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-gray-500 -mt-1">
                                {approvalDesc}
                                {ticket.approvalStatus === "APPROVED" && ticket.approvalDecidedAt && (
                                  <span className="ml-2 text-slate-400 dark:text-gray-600">
                                    · {new Date(ticket.approvalDecidedAt).toLocaleString("pt-BR")}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Main step — hide intermediate statuses when rejected (only show OPEN) */}
                        {(!isRejected || s === "OPEN") && (
                          <div className="flex gap-3">
                            <div className="flex flex-col items-center">
                              <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition ${
                                done
                                  ? "border-brand-600 bg-brand-600 text-white"
                                  : "border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-slate-300 dark:text-gray-600"
                              }`}>
                                {done ? <CheckCircle2 size={14} /> : <Circle size={14} />}
                              </div>
                              {(!isLast || isRejected || (s === "VIEWED" && ticket.technician)) && (
                                <div className={`w-0.5 flex-1 min-h-[28px] my-1 ${done ? "bg-brand-600" : "bg-slate-200 dark:bg-gray-700"}`} />
                              )}
                            </div>
                            <div className="pb-4 min-w-0">
                              <div className={`text-sm font-medium leading-7 ${done ? "text-slate-900 dark:text-gray-100" : "text-slate-400 dark:text-gray-600"}`}>
                                {STATUS_LABEL[s]}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-gray-500 -mt-1">
                                {STATUS_DESC[s]}
                                {done && timestamps[s] && (
                                  <span className="ml-2 text-slate-400 dark:text-gray-600">
                                    · {new Date(timestamps[s]).toLocaleString("pt-BR")}
                                  </span>
                                )}
                              </div>
                              {/* Completion note inline */}
                              {s === "COMPLETED" && done && ticket.completionNote && (
                                <div className="mt-2 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 px-3 py-2">
                                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-0.5">Instruções do técnico</p>
                                  <p className="text-xs text-emerald-900 dark:text-emerald-200 whitespace-pre-wrap leading-relaxed"><Linkify text={ticket.completionNote} /></p>
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Technician assigned — shown inline after VIEWED */}
                        {s === "VIEWED" && ticket.technician && !isRejected && (
                          <div className="flex gap-3">
                            <div className="flex flex-col items-center">
                              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-brand-400 bg-brand-50 dark:bg-brand-900/20 text-brand-500 dark:text-brand-400">
                                <UserCheck size={13} />
                              </div>
                              {!isLast && (
                                <div className={`w-0.5 flex-1 min-h-[28px] my-1 ${done ? "bg-brand-600" : "bg-slate-200 dark:bg-gray-700"}`} />
                              )}
                            </div>
                            <div className="pb-4 min-w-0">
                              <div className="text-sm font-medium leading-7 text-slate-900 dark:text-gray-100">
                                Técnico responsável atribuído
                              </div>
                              <div className="text-xs text-slate-500 dark:text-gray-500 -mt-1">
                                {ticket.technician?.name}
                                {ticket.unit && <span className="text-slate-400 dark:text-gray-600"> · {ticket.unit?.name}</span>}
                              </div>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            );
          })()}

          {/* Histórico */}
          <div className="card p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-gray-100 mb-4">Histórico</h3>
            <ol className="space-y-3">
              {ticket.history.map((h, i) => {
                const hasNote = !!h.internalNote;
                const isFirst = !h.fromStatus;
                const HistIcon = hasNote ? MessageSquare : isFirst ? FileText : ArrowRight;
                const iconCls  = hasNote
                  ? "bg-amber-50 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400"
                  : isFirst
                  ? "bg-brand-50 dark:bg-brand-900/40 text-brand-600 dark:text-brand-400"
                  : "bg-slate-100 dark:bg-gray-800 text-slate-500 dark:text-gray-400";
                return (
                  <li key={h.id} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${iconCls}`}>
                        <HistIcon size={12} />
                      </div>
                      {i < ticket.history.length - 1 && (
                        <div className="w-px flex-1 bg-slate-300 dark:bg-gray-600 my-1 min-h-[16px]" />
                      )}
                    </div>
                    <div className="pb-1">
                      <div className="text-sm font-medium text-slate-800 dark:text-gray-100">
                        {h.fromStatus ? (
                          <><span className="text-slate-400 dark:text-gray-500">{STATUS_LABEL[h.fromStatus]}</span>{" → "}</>
                        ) : null}
                        {STATUS_LABEL[h.toStatus]}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">
                        {new Date(h.createdAt).toLocaleString("pt-BR")}
                        {h.actor && <span className="ml-1">· {h.actor.name}</span>}
                      </div>
                      {(h.internalNote || h.internalNoteImage) && (
                        <div className="mt-1.5 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 px-3 py-1.5 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-1.5">
                          <MessageSquare size={11} className="shrink-0 mt-0.5" />
                          <div className="flex-1 min-w-0 space-y-1.5">
                            {h.internalNote && <p>{h.internalNote}</p>}
                            {h.internalNoteImage && (
                              <img
                                src={`/api/tickets/${id}/history/${h.id}/image`}
                                alt="Anexo da nota interna"
                                className="h-16 w-16 rounded object-cover cursor-zoom-in border border-amber-200 dark:border-amber-700"
                                onClick={() => setLightbox(`/api/tickets/${id}/history/${h.id}/image`)}
                              />
                            )}
                          </div>
                          {canTransition && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteNote(h)}
                              className="shrink-0 text-amber-500 dark:text-amber-500 hover:text-red-600 dark:hover:text-red-400 transition"
                              title="Excluir nota"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        {/* ── Coluna B: ação e comunicação ── */}
        <aside className="space-y-4">
          {/* Painel de aprovação */}
          {ticket.approvalStatus && ticket.approvalStatus !== "NOT_REQUIRED" && (
            <ApprovalPanel approvalStatus={ticket.approvalStatus} approvals={ticket.approvals || []} />
          )}

          {/* Painel AnyDesk — visível para técnico/monitor quando é remoto */}
          {ticket.isRemote && ticket.anyDeskCode && (
            <AnyDeskPanel code={ticket.anyDeskCode} status={ticket.status} />
          )}

          {/* Ordens de Serviço vinculadas */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-gray-100 flex items-center gap-2">
                <ClipboardList size={14} className="text-brand-600" />
                Ordens de Serviço
              </h3>
              {canTransition && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowCreateOs(true)}
                    className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1"
                  >
                    <Plus size={12} /> Criar e vincular
                  </button>
                  <span className="text-slate-200 dark:text-gray-700">|</span>
                  <button
                    onClick={toggleOsLink}
                    className="text-xs text-brand-600 dark:text-brand-400 hover:underline flex items-center gap-1"
                  >
                    <ClipboardList size={12} /> Vincular existente
                  </button>
                </div>
              )}
            </div>

            {/* Recolhimento nasce de um chamado que identificou defeito no equipamento —
                inicia a cadeia Recolhimento → Manutenção → Entrega. */}
            {canTransition && !linkedOs.some((os) => os.tipo?.name === "Recolhimento de Equipamento" && !["CONCLUIDA", "CANCELADA"].includes(os.status)) && (() => {
              const recolhimentoType = osTypes.find((t) => t.name === "Recolhimento de Equipamento");
              if (!recolhimentoType) return null;
              return (
                <button
                  onClick={() => nav(`/painel/os?newOs=1&tipoId=${recolhimentoType.id}&ticketId=${id}`)}
                  className="mb-3 w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/40 px-4 py-2 text-sm font-semibold transition"
                >
                  <ClipboardList size={14} /> Criar OS de Recolhimento
                </button>
              );
            })()}

            {showOsLink && (
              <div className="mb-3 rounded-xl border border-slate-200 dark:border-gray-700 divide-y divide-slate-100 dark:divide-gray-700/60 max-h-48 overflow-y-auto">
                {allOs.filter((os) => !linkedOs.some((l) => l.id === os.id) && os.status !== "CONCLUIDA" && os.status !== "CANCELADA").length === 0 ? (
                  <div className="px-3 py-3 text-sm text-slate-400 dark:text-gray-500">
                    Nenhuma OS disponível.{" "}
                    <Link to="/painel/os" className="text-brand-600 dark:text-brand-400 hover:underline">Criar nova OS</Link>
                  </div>
                ) : (
                  allOs
                    .filter((os) => !linkedOs.some((l) => l.id === os.id) && os.status !== "CONCLUIDA" && os.status !== "CANCELADA")
                    .map((os) => (
                      <button
                        key={os.id}
                        onClick={() => linkToOs(os.id)}
                        className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 transition text-sm"
                      >
                        <span className="font-mono text-xs text-slate-400 mr-2">{os.osNumber}</span>
                        <span className="text-slate-700 dark:text-gray-300">{os.tipo?.name}</span>
                      </button>
                    ))
                )}
              </div>
            )}

            {linkedOs.length === 0 ? (
              <p className="text-sm text-slate-400 dark:text-gray-500">Nenhuma OS vinculada.</p>
            ) : (
              <div className="space-y-1.5">
                {linkedOs.map((os) => (
                  <Link
                    key={os.id}
                    to={`/painel/os/${os.id}`}
                    className="flex items-center gap-2 rounded-lg px-3 py-2 bg-slate-50 dark:bg-gray-800/60 hover:bg-slate-100 dark:hover:bg-gray-800 transition"
                  >
                    <span className="font-mono text-xs text-slate-400">{os.osNumber}</span>
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                      os.status === "ABERTA" ? "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300" :
                      os.status === "EM_ANDAMENTO" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300" :
                      "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                    }`}>{os.status === "ABERTA" ? "Aberta" : os.status === "EM_ANDAMENTO" ? "Em Andamento" : "Concluída"}</span>
                    {os.tipo && (
                      <span
                        className="text-xs rounded px-1.5 py-0.5 font-medium shrink-0"
                        style={{ backgroundColor: os.tipo.color + "22", color: os.tipo.color }}
                      >
                        {os.tipo.name}
                      </span>
                    )}
                    <ExternalLink size={12} className="ml-auto text-slate-400 shrink-0" />
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="card p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-gray-100">Ações</h3>

            {!canTransition && (
              <p className="text-xs text-slate-500 dark:text-gray-400 bg-slate-50 dark:bg-gray-800 rounded-lg p-3">
                Apenas técnicos e administradores podem alterar o status do chamado.
              </p>
            )}

            {canTransition && (ticket.status === "CANCELADO" || ticket.status === "COMPLETED") && (
              <div className="space-y-2">
                {ticket.status === "CANCELADO" ? (
                  <div className="flex items-center gap-2 text-sm text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-900/20 rounded-xl p-3">
                    <Ban size={16} className="text-red-500 shrink-0" />
                    Chamado cancelado
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20 rounded-xl p-3">
                    <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />
                    Chamado concluído
                  </div>
                )}
                <button
                  onClick={doReopen}
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-4 py-2 text-sm font-medium text-slate-700 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-700 disabled:opacity-50 transition"
                >
                  <RotateCcw size={14} /> Reabrir chamado
                </button>
              </div>
            )}

            {canPauseOrResume && (ticket.status === "PAUSADO" || ticket.status === "MANUTENCAO") && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 rounded-xl p-3">
                  <Clock size={16} className="text-amber-500 shrink-0" />
                  {ticket.status === "PAUSADO" ? "Chamado pausado" : "Chamado em manutenção"}
                </div>
                {ticket.pauseNote && (
                  <p className="text-xs text-slate-500 dark:text-gray-400 px-1">{ticket.pauseNote}</p>
                )}
                <button
                  onClick={doResume}
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-4 py-2 text-sm font-medium text-slate-700 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-700 disabled:opacity-50 transition"
                >
                  <RotateCcw size={14} /> Retomar chamado
                </button>
              </div>
            )}

            {canTransition && ticket.status !== "OPEN" && ticket.status !== "COMPLETED" && (
              <button
                onClick={() => {
                  setTransferForm({ unitId: ticket.unit?.id || "", assignedTechId: ticket.technician?.id || "", nucleoResponsavel: ticket.nucleoResponsavel || "" });
                  setShowTransfer(true);
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-4 py-2 text-sm font-medium text-slate-700 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-700 transition"
              >
                <Users2 size={14} /> Transferir responsável
              </button>
            )}

            {canTransition && ticket.allowedNext.length > 0 && (
              <>
                {ticket.allowedNext.includes("VIEWED") && (
                  <>
                    <div>
                      <label className="field-label">Técnico responsável</label>
                      <select
                        className="field-input"
                        value={form.assignedTechId}
                        onChange={(e) => {
                          const techId = e.target.value;
                          const selectedTech = techs.find((t) => String(t.id) === techId);
                          setForm({
                            ...form,
                            assignedTechId: techId,
                            unitId: selectedTech?.unitId ? String(selectedTech.unitId) : form.unitId,
                          });
                        }}
                      >
                        <option value="">Selecione o técnico...</option>
                        {filteredTechs.map((t) => (
                          <option key={t.id} value={t.id}>{t.name}{t.unit ? ` (${t.unit.name})` : ""}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="field-label">Unidade responsável</label>
                      <select
                        className="field-input"
                        value={form.unitId}
                        onChange={(e) => setForm({ ...form, unitId: e.target.value })}
                      >
                        <option value="">— Sem unidade</option>
                        {units.map((u) => (
                          <option key={u.id} value={u.id}>{u.name}</option>
                        ))}
                      </select>
                    </div>
                  </>
                )}

                {ticket.allowedNext.includes("COMPLETED") && ticket.requiresCauseSolution !== false && (
                  <>
                    <div>
                      <label className="field-label">Causa do problema *</label>
                      <textarea
                        rows={2}
                        className="field-input resize-none"
                        placeholder="Descreva a causa..."
                        value={form.cause}
                        onChange={(e) => setForm({ ...form, cause: e.target.value })}
                      />
                      <div className="flex items-center justify-between mt-0.5">
                        {form.cause && !form.cause.trim()
                          ? <p className="text-xs text-red-500 dark:text-red-400">Não pode conter apenas espaços em branco</p>
                          : <span />}
                        <span className="text-[11px] text-slate-400 dark:text-gray-500">{form.cause.length} car.</span>
                      </div>
                    </div>
                    <div>
                      <label className="field-label">Solução aplicada *</label>
                      <textarea
                        rows={2}
                        className="field-input resize-none"
                        placeholder="Descreva a solução..."
                        value={form.solution}
                        onChange={(e) => setForm({ ...form, solution: e.target.value })}
                      />
                      <div className="flex items-center justify-between mt-0.5">
                        {form.solution && !form.solution.trim()
                          ? <p className="text-xs text-red-500 dark:text-red-400">Não pode conter apenas espaços em branco</p>
                          : <span />}
                        <span className="text-[11px] text-slate-400 dark:text-gray-500">{form.solution.length} car.</span>
                      </div>
                    </div>
                  </>
                )}

                {ticket.allowedNext.includes("COMPLETED") && inventoryRequests.length > 0 && (
                  <div className="space-y-3">
                    {inventoryRequests.map((r) => {
                      const options = unitOptions[r.itemId] || [];
                      if (options.length === 0) return null;
                      const count  = Math.max(1, Math.floor(Number(r.quantity) || 1));
                      const chosen = unitSelections[r.itemId] || [];
                      return (
                        <div key={r.itemId} className="space-y-1.5">
                          <label className="field-label">
                            {count > 1 ? `Unidades entregues — ${r.itemName} (${count})` : `Unidade entregue — ${r.itemName}`}
                          </label>
                          {Array.from({ length: count }, (_, n) => (
                            <select
                              key={n}
                              className="field-input"
                              value={chosen[n] || ""}
                              onChange={(e) => {
                                const next = [...chosen];
                                next[n] = e.target.value;
                                setUnitSelections({ ...unitSelections, [r.itemId]: next });
                              }}
                            >
                              <option value="">{count > 1 ? `Unidade ${n + 1}: não especificar tombo` : "Não especificar tombo"}</option>
                              {options
                                .filter((u) => !chosen.some((c, j) => j !== n && String(c) === String(u.id)))
                                .map((u) => (
                                  <option key={u.id} value={u.id}>{u.tombo || `Unidade #${u.id}`}</option>
                                ))}
                            </select>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                )}

                {ticket.allowedNext.includes("COMPLETED") && (
                  <div>
                    <label className="field-label flex flex-wrap items-center gap-x-2 gap-y-1">
                      Mensagem de conclusão
                      <span className="whitespace-nowrap rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 text-[10px] font-medium px-2 py-0.5">
                        VISÍVEL AO SOLICITANTE
                      </span>
                    </label>
                    <textarea
                      rows={2}
                      className="field-input resize-none"
                      placeholder="Ex: Problema resolvido. Reinicie o computador caso necessário..."
                      value={form.completionNote}
                      onChange={(e) => setForm({ ...form, completionNote: e.target.value })}
                    />
                  </div>
                )}

                <div>
                  <label className="field-label flex flex-wrap items-center gap-x-2 gap-y-1">
                    Nota interna (opcional)
                    <span className="whitespace-nowrap rounded-full bg-slate-100 dark:bg-gray-700 text-slate-500 dark:text-gray-400 text-[10px] font-medium px-2 py-0.5 tracking-wide">
                      NÃO VISÍVEL AO SOLICITANTE
                    </span>
                  </label>
                  <textarea
                    rows={2}
                    className="field-input resize-none"
                    placeholder="Registre observações internas da equipe técnica..."
                    value={form.internalNote}
                    onChange={(e) => setForm({ ...form, internalNote: e.target.value })}
                  />
                  {form.internalNoteImage ? (
                    <div className="relative inline-block mt-2">
                      <img src={form.internalNoteImage} alt="Anexo da nota interna" className="h-20 w-20 rounded-lg object-cover border border-slate-200 dark:border-gray-700" />
                      <button
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, internalNoteImage: null }))}
                        className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition"
                      >
                        <X size={11} />
                      </button>
                    </div>
                  ) : (
                    <label className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-gray-400 hover:text-brand-600 dark:hover:text-brand-400 cursor-pointer transition">
                      <ImageIcon size={13} />
                      Anexar imagem
                      <input type="file" accept="image/*" className="hidden" onChange={handleInternalNoteImage} />
                    </label>
                  )}
                  {internalNoteImageErr && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{internalNoteImageErr}</p>}
                </div>

                {isDirty && (
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 px-3 py-2 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                    <AlertTriangle size={13} className="shrink-0" />
                    Informações não salvas — use um dos botões abaixo para registrar
                  </div>
                )}

                <Alert message={err} />

                <div className="space-y-2 pt-1">
                  {ticket.allowedNext
                    .filter((next) => {
                      // Oculta "Técnico a caminho" se chamado não é presencial ou é remoto
                      if (next === "EN_ROUTE" && (ticket.isRemote || ticket.presential === false)) return false;
                      return true;
                    })
                    .map((next) => {
                      const labels = ticket.isRemote ? TRANSITION_LABEL_REMOTE : TRANSITION_LABEL;
                      const needsCauseSol    = next === "COMPLETED" && ticket.requiresCauseSolution !== false;
                      const missingCauseSol  = needsCauseSol && (!form.cause.trim() || !form.solution.trim());
                      const needsAssignment  = next === "VIEWED";
                      const missingAssignment = needsAssignment && !form.assignedTechId;
                      return (
                        <div key={next}>
                          <button
                            disabled={loading || missingCauseSol || missingAssignment}
                            onClick={() => doTransition(next)}
                            className={`w-full justify-center ${TRANSITION_COLOR[next] || "btn-primary"} disabled:opacity-50 disabled:cursor-not-allowed`}
                          >
                            {loading ? <Spinner className="h-4 w-4" /> : <CheckCircle2 size={15} />}
                            {labels[next] || `→ ${STATUS_LABEL[next]}`}
                          </button>
                          {missingCauseSol && (
                            <p className="text-[11px] text-slate-500 dark:text-gray-400 text-center mt-1">
                              Preencha causa e solução para concluir
                            </p>
                          )}
                          {missingAssignment && (
                            <p className="text-[11px] text-slate-500 dark:text-gray-400 text-center mt-1">
                              Selecione o técnico para visualizar
                            </p>
                          )}
                        </div>
                      );
                    })}
                </div>
              </>
            )}
          </div>

          {/* Mensagens ao solicitante */}
          <div className={`${chatSticky ? "lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] lg:overflow-y-auto" : ""} z-10 card p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-gray-100 flex items-center gap-2">
                <Send size={14} className="text-brand-600" />
                Mensagens ao solicitante
                {messages.length > 0 && (
                  <span className="rounded-full bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-400 text-[10px] font-semibold px-2 py-0.5">
                    {messages.length}
                  </span>
                )}
              </h3>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={toggleChatSticky}
                  title={chatSticky ? "Desafixar mensagens ao rolar a página" : "Fixar mensagens ao rolar a página"}
                  className={`hidden lg:flex h-6 w-6 items-center justify-center rounded-lg transition ${
                    chatSticky
                      ? "text-brand-600 dark:text-brand-400 bg-brand-50 dark:bg-brand-900/30"
                      : "text-slate-400 dark:text-gray-500 hover:bg-slate-100 dark:hover:bg-gray-700"
                  }`}
                >
                  {chatSticky ? <Pin size={12} /> : <PinOff size={12} />}
                </button>
                <span className="text-[10px] rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 font-medium">
                  VISÍVEL AO SOLICITANTE
                </span>
              </div>
            </div>

            {messages.length === 0 ? (
              <p className="text-sm text-slate-400 dark:text-gray-500">Nenhuma mensagem enviada ainda.</p>
            ) : (
              <div className="max-h-[50vh] overflow-y-auto space-y-2.5 pr-1">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex gap-2.5 rounded-lg transition-colors duration-500 ${m.fromUser ? "" : "flex-row-reverse"} ${
                      highlightMsgId === m.id ? "bg-amber-100 dark:bg-amber-900/30 -m-1 p-1" : ""
                    }`}
                  >
                    {/* Avatar com iniciais reais */}
                    <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                      m.fromUser
                        ? "bg-slate-100 dark:bg-gray-700 text-slate-600 dark:text-gray-300"
                        : "bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-400"
                    }`}>
                      {m.fromUser
                        ? getInitials(ticket.requesterName)
                        : getInitials(m.author?.name || "Técnico")}
                    </div>
                    <div className={`flex flex-col ${m.fromUser ? "items-start" : "items-end"} max-w-[85%]`}>
                      <div className={`rounded-xl text-sm overflow-hidden ${
                        isImageMessage(m.content) ? "p-1" :
                        m.fromUser
                          ? "bg-slate-100 dark:bg-gray-800 text-slate-800 dark:text-gray-200 px-3 py-2"
                          : "bg-brand-50 dark:bg-brand-900/20 text-brand-900 dark:text-brand-100 px-3 py-2"
                      }`}>
                        {isImageMessage(m.content)
                          ? <img src={m.content} alt="imagem" className="max-w-[260px] max-h-64 rounded-lg object-contain cursor-zoom-in" onClick={() => setLightbox(m.content)} />
                          : <Linkify text={m.content} />}
                      </div>
                      {/* Horário de envio, com data completa no hover */}
                      <div className="flex items-center gap-1">
                        <div
                          className="text-[10px] text-slate-400 dark:text-gray-500 px-1 cursor-default"
                          title={new Date(m.createdAt).toLocaleString("pt-BR")}
                        >
                          {m.fromUser
                            ? (ticket.requesterName?.split(" ")[0] || "Solicitante")
                            : (m.author?.name?.split(" ")[0] || "Técnico")}
                          {" · "}
                          {formatSentTime(m.createdAt)}
                        </div>
                        {!m.fromUser && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMessage(m)}
                            className="text-slate-300 dark:text-gray-600 hover:text-red-600 dark:hover:text-red-400 transition"
                            title="Excluir mensagem"
                          >
                            <Trash2 size={10} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                <div ref={msgEndRef} />
              </div>
            )}

            {messagingLocked ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-gray-700 px-4 py-3 text-center">
                <p className="text-xs text-slate-500 dark:text-gray-400">
                  Coloque o chamado em atendimento para poder enviar mensagens ao solicitante.
                </p>
              </div>
            ) : (
              <>
                <input ref={msgImgRef} type="file" accept="image/*" className="sr-only" onChange={handleMsgImage} />
                <div className="flex gap-2 pt-1">
                  <textarea
                    rows={3}
                    className="field-input flex-1 text-sm resize-none"
                    placeholder="Escreva uma mensagem que o solicitante verá ao acompanhar o chamado..."
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); doSendMessage(); } }}
                    onPaste={handleMsgPaste}
                  />
                  <div className="flex flex-col gap-1.5 self-end">
                    <button
                      type="button"
                      onClick={() => msgImgRef.current?.click()}
                      disabled={msgSending}
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-gray-700 text-slate-500 dark:text-gray-400 hover:bg-slate-50 dark:hover:bg-gray-700 disabled:opacity-50 transition"
                      title="Enviar imagem (máx. 3 MB)"
                    >
                      <ImageIcon size={15} />
                    </button>
                    <button
                      onClick={doSendMessage}
                      disabled={!newMessage.trim() || msgSending}
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 hover:bg-brand-700 text-white disabled:opacity-50 transition"
                      title="Enviar (Enter)"
                    >
                      {msgSending ? <Spinner className="h-4 w-4" /> : <Send size={15} />}
                    </button>
                  </div>
                </div>
                {msgErr && <p className="text-xs text-red-500 dark:text-red-400">{msgErr}</p>}
                <p className="text-[10px] text-slate-400 dark:text-gray-500">Enter para enviar · Shift+Enter para nova linha</p>
              </>
            )}
          </div>

          {/* Comentários */}
          <div className="card p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-gray-100 flex items-center gap-2">
              <MessageSquare size={14} className="text-brand-600" />
              Comentários ({comments.length})
            </h3>

            {comments.length === 0 ? (
              <p className="text-sm text-slate-400 dark:text-gray-500">Nenhum comentário ainda.</p>
            ) : (
              <div className="space-y-3">
                {comments.map((c) => {
                  const isStaff = ["ADMIN", "TECHNICIAN"].includes(c.author?.role);
                  return (
                    <div key={c.id} className={`flex gap-3 ${isStaff ? "flex-row-reverse" : ""}`}>
                      <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                        isStaff ? "bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-400" : "bg-slate-100 dark:bg-gray-700 text-slate-600 dark:text-gray-300"
                      }`}>
                        {c.author?.name?.charAt(0).toUpperCase()}
                      </div>
                      <div className={`flex-1 ${isStaff ? "items-end" : "items-start"} flex flex-col`}>
                        <div className={`rounded-xl px-3 py-2 text-sm max-w-[85%] ${
                          isStaff
                            ? "bg-brand-50 dark:bg-brand-900/20 text-brand-900 dark:text-brand-100"
                            : "bg-slate-100 dark:bg-gray-800 text-slate-800 dark:text-gray-200"
                        }`}>
                          <Linkify text={c.text} />
                        </div>
                        <div className="text-[10px] text-slate-400 dark:text-gray-500 mt-0.5 px-1">
                          {c.author?.name} · {new Date(c.createdAt).toLocaleString("pt-BR")}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {ticket.status !== "COMPLETED" && (
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  className="field-input flex-1 text-sm"
                  placeholder="Escreva um comentário..."
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); doAddComment(); } }}
                />
                <button
                  onClick={doAddComment}
                  disabled={!newComment.trim() || commentSending}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-600 hover:bg-brand-700 text-white disabled:opacity-50 transition"
                >
                  {commentSending ? <Spinner className="h-4 w-4" /> : <Send size={15} />}
                </button>
              </div>
            )}
          </div>
        </aside>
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
function TransferModal({ units, techs, form, setForm, onClose, onConfirm, loading }) {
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
              onChange={(e) => setForm({ ...form, assignedTechId: e.target.value })}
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

// ── Campo de imagem para formulários dinâmicos de tipo de OS ──────────────────
function OsImageField({ label, required, value, onChange }) {
  const [imgErr, setImgErr] = useState("");

  function handleImageFile(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setImgErr("Imagem muito grande. Máximo 2 MB.");
      return;
    }
    setImgErr("");
    const reader = new FileReader();
    reader.onload = (ev) => onChange(ev.target.result);
    reader.readAsDataURL(file);
  }

  return (
    <div>
      <label className="field-label">{label}{required && " *"}</label>
      {value ? (
        <div className="relative inline-block">
          <img src={value} alt={label} className="max-h-40 rounded-lg border border-slate-200 dark:border-gray-700 object-contain" />
          <button
            type="button"
            onClick={() => onChange("")}
            className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition"
            title="Remover imagem"
          >
            <X size={12} />
          </button>
        </div>
      ) : (
        <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 dark:border-gray-700 py-4 cursor-pointer hover:border-brand-400 dark:hover:border-brand-600 transition text-slate-400 dark:text-gray-500">
          <ImageIcon size={18} />
          <span className="text-xs">Selecionar imagem</span>
          <input type="file" accept="image/*" className="sr-only" onChange={handleImageFile} />
        </label>
      )}
      {imgErr && <p className="text-xs text-red-500 dark:text-red-400 mt-1">{imgErr}</p>}
    </div>
  );
}

// ── Modal criar OS e vincular ao chamado ──────────────────────────────────────
function CreateOsModal({ onClose, onCreate }) {
  const [types, setTypes]     = useState([]);
  const [tipoId, setTipoId]   = useState("");
  const [formData, setFormData] = useState({});
  const [saving, setSaving]   = useState(false);
  const [err, setErr]         = useState("");
  const [authSearch, setAuthSearch]     = useState("");
  const [authResults, setAuthResults]   = useState([]);
  const [authLoading, setAuthLoading]   = useState(false);
  const [selectedAuthorizer, setSelectedAuthorizer] = useState(null);
  const [recipientSearch, setRecipientSearch]     = useState("");
  const [recipientResults, setRecipientResults]   = useState([]);
  const [recipientLoading, setRecipientLoading]   = useState(false);
  const [selectedRecipient, setSelectedRecipient] = useState(null);

  useEffect(() => {
    api.get("/work-order-types").then((r) => {
      setTypes(r.data);
      if (r.data.length > 0) setTipoId(String(r.data[0].id));
    });
  }, []);

  const selectedType = types.find((t) => t.id === Number(tipoId));
  const fields = selectedType?.fields ?? [];

  useEffect(() => {
    if (!authSearch.trim()) { setAuthResults([]); setAuthLoading(false); return; }
    setAuthLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/users/search", { params: { q: authSearch, limit: 10 } });
        setAuthResults(res.data);
      } catch {} finally { setAuthLoading(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [authSearch]);

  useEffect(() => {
    if (!recipientSearch.trim()) { setRecipientResults([]); setRecipientLoading(false); return; }
    setRecipientLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/users/search", { params: { q: recipientSearch, limit: 10 } });
        setRecipientResults(res.data);
      } catch {} finally { setRecipientLoading(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [recipientSearch]);

  function setField(key, val) {
    setFormData((prev) => ({ ...prev, [key]: val }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErr("");
    if (selectedType?.requiresRecipientAuth && !selectedAuthorizer) {
      setErr("Selecione o responsável que deve autorizar esta OS");
      return;
    }
    if (selectedType?.requiresDeliveryTerm && !selectedRecipient) {
      setErr("Selecione o destinatário que deve aceitar o termo de recebimento");
      return;
    }
    setSaving(true);
    try {
      const res = await api.post("/work-orders", {
        tipoId:   Number(tipoId),
        formData,
        authorizerId: selectedType?.requiresRecipientAuth ? selectedAuthorizer?.id ?? null : null,
        recipientId: selectedType?.requiresDeliveryTerm ? selectedRecipient?.id ?? null : null,
      });
      await onCreate(res.data);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao criar OS");
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card w-full max-w-md p-4 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600 dark:text-brand-400">
              <ClipboardList size={18} />
            </span>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-gray-100">Criar e vincular OS</h3>
              <p className="text-xs text-slate-500 dark:text-gray-400">A OS será criada e vinculada automaticamente</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Fechar modal" className="text-slate-400 hover:text-slate-600 dark:hover:text-gray-200 transition">
            <X size={18} />
          </button>
        </div>

        {types.length === 0 ? (
          <div className="flex justify-center py-6"><Spinner className="h-5 w-5" /></div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="field-label">Tipo *</label>
              <select
                value={tipoId}
                onChange={(e) => { setTipoId(e.target.value); setFormData({}); setSelectedAuthorizer(null); setAuthSearch(""); setAuthResults([]); setSelectedRecipient(null); setRecipientSearch(""); setRecipientResults([]); }}
                className="field-input"
                required
              >
                {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>

            {selectedType?.requiresRecipientAuth && (
              <div>
                <label className="field-label flex items-center gap-1.5"><UserCheck size={12} /> Autorizador *</label>
                {selectedAuthorizer ? (
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2">
                    <span className="text-sm font-medium text-slate-800 dark:text-gray-100">{selectedAuthorizer.name}</span>
                    <button type="button" onClick={() => setSelectedAuthorizer(null)} className="text-slate-400 hover:text-red-500 transition">
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <input
                      type="text"
                      value={authSearch}
                      onChange={(e) => setAuthSearch(e.target.value)}
                      placeholder="Buscar usuário por nome..."
                      className="field-input pr-8 text-sm"
                    />
                    {authLoading && (
                      <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                        <Spinner className="h-4 w-4" />
                      </div>
                    )}
                    {authResults.length > 0 && (
                      <div className="absolute z-20 left-0 right-0 top-full mt-1 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg max-h-48 overflow-y-auto">
                        {authResults.map((u) => (
                          <button
                            type="button"
                            key={u.id}
                            onClick={() => { setSelectedAuthorizer(u); setAuthSearch(""); setAuthResults([]); }}
                            className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 transition flex items-center gap-2"
                          >
                            <span className="text-sm text-slate-700 dark:text-gray-300">{u.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {!authLoading && authSearch.trim() && authResults.length === 0 && (
                      <p className="mt-1.5 text-xs text-slate-400 dark:text-gray-500">Nenhum usuário encontrado.</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {selectedType?.requiresDeliveryTerm && (
              <div>
                <label className="field-label flex items-center gap-1.5"><PackageCheck size={12} /> Destinatário *</label>
                {selectedRecipient ? (
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2">
                    <span className="text-sm font-medium text-slate-800 dark:text-gray-100">{selectedRecipient.name}</span>
                    <button type="button" onClick={() => setSelectedRecipient(null)} className="text-slate-400 hover:text-red-500 transition">
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <input
                      type="text"
                      value={recipientSearch}
                      onChange={(e) => setRecipientSearch(e.target.value)}
                      placeholder="Buscar usuário por nome..."
                      className="field-input pr-8 text-sm"
                    />
                    {recipientLoading && (
                      <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                        <Spinner className="h-4 w-4" />
                      </div>
                    )}
                    {recipientResults.length > 0 && (
                      <div className="absolute z-20 left-0 right-0 top-full mt-1 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg max-h-48 overflow-y-auto">
                        {recipientResults.map((u) => (
                          <button
                            type="button"
                            key={u.id}
                            onClick={() => { setSelectedRecipient(u); setRecipientSearch(""); setRecipientResults([]); }}
                            className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 transition flex items-center gap-2"
                          >
                            <span className="text-sm text-slate-700 dark:text-gray-300">{u.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {!recipientLoading && recipientSearch.trim() && recipientResults.length === 0 && (
                      <p className="mt-1.5 text-xs text-slate-400 dark:text-gray-500">Nenhum usuário encontrado.</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {fields.map((field) => {
              const val = formData[field.key] ?? "";
              const cls = "field-input text-sm";
              if (field.type === "textarea") {
                return (
                  <div key={field.key}>
                    <label className="field-label">{field.label}{field.required && " *"}</label>
                    <textarea rows={3} value={val} onChange={(e) => setField(field.key, e.target.value)}
                      required={field.required} className={`${cls} resize-none`} />
                  </div>
                );
              }
              if (field.type === "select") {
                return (
                  <div key={field.key}>
                    <label className="field-label">{field.label}{field.required && " *"}</label>
                    <select value={val} onChange={(e) => setField(field.key, e.target.value)} required={field.required} className={cls}>
                      <option value="">Selecione...</option>
                      {(field.options || []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  </div>
                );
              }
              if (field.type === "image") {
                return (
                  <OsImageField
                    key={field.key}
                    label={field.label}
                    required={field.required}
                    value={val}
                    onChange={(v) => setField(field.key, v)}
                  />
                );
              }
              if (field.type === "multiselect") {
                const arr = Array.isArray(formData[field.key]) ? formData[field.key] : [];
                if (!field.options || field.options.length === 0) {
                  return (
                    <div key={field.key}>
                      <label className="field-label">{field.label}{field.required && " *"}</label>
                      <p className="text-xs text-slate-400 dark:text-gray-500 italic">Nenhuma opção configurada para este campo.</p>
                    </div>
                  );
                }
                return (
                  <div key={field.key}>
                    <label className="field-label">{field.label}{field.required && " *"}</label>
                    <div className="flex flex-col gap-1.5">
                      {(field.options || []).map((opt) => {
                        const checked = arr.includes(opt);
                        return (
                          <label key={opt} className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm cursor-pointer transition ${
                            checked
                              ? "border-brand-400 dark:border-brand-600 bg-brand-50 dark:bg-brand-900/20 text-brand-700 dark:text-brand-300"
                              : "border-slate-200 dark:border-gray-700 text-slate-600 dark:text-gray-300"
                          }`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => setField(field.key, checked ? arr.filter((o) => o !== opt) : [...arr, opt])}
                              className="h-3.5 w-3.5 rounded"
                            />
                            {opt}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              }
              const inputType = field.type === "date" ? "date" : field.type === "datetime" ? "datetime-local" : field.type === "number" ? "number" : "text";
              if (field.type === "checkbox") {
                return (
                  <div key={field.key} className="flex items-center gap-2">
                    <input type="checkbox" checked={!!val} onChange={(e) => setField(field.key, e.target.checked)} className="h-4 w-4 rounded" />
                    <label className="text-sm text-slate-700 dark:text-gray-300">{field.label}</label>
                  </div>
                );
              }
              return (
                <div key={field.key}>
                  <label className="field-label">{field.label}{field.required && " *"}</label>
                  <input type={inputType} value={val} onChange={(e) => setField(field.key, e.target.value)} required={field.required} className={cls} />
                </div>
              );
            })}

            {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}

            <div className="flex gap-2 justify-end pt-1">
              <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || !tipoId || (selectedType?.requiresRecipientAuth && !selectedAuthorizer) || (selectedType?.requiresDeliveryTerm && !selectedRecipient)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
              >
                {saving ? <Spinner className="h-4 w-4" /> : <Plus size={14} />}
                Criar e vincular
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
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
    <div className={`card px-5 py-4 border-2 ${colors[approvalStatus] || ""}`}>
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
    <div className={`card p-5 border-2 ${isActive ? "border-cyan-400 dark:border-cyan-600" : "border-slate-200 dark:border-gray-700"}`}>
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
