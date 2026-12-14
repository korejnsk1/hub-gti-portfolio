import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { useSocket, useOnReconnect } from "../../context/SocketContext";
import { generateDeliveryTermPdf } from "../../lib/guestReceiptPdf";
import { openWebhookPage } from "./FireWebhookModal";
import { useOsRules } from "../workorders/osRules";

// Dados e ações da página da OS: carregar, editar, transições, equipe, chamados vinculados, imagens,
// flags, autorizador, destinatário do termo, webhooks e exclusão. A página só desenha o que sai daqui.

const TERMINAL = ["CONCLUIDA", "CANCELADA"];

export default function useOsDetail(id) {
  const nav = useNavigate();
  const { user } = useAuth();
  const addToast = useToast();
  const socket = useSocket();
  const osRules = useOsRules();

  const [os, setOs] = useState(null);
  const [loadErr, setLoadErr] = useState(false);
  const [units, setUnits] = useState([]);
  const [types, setTypes] = useState([]);
  const [techs, setTechs] = useState([]);
  const [webhooks, setWebhooks] = useState([]);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    setLoadErr(false);
    try {
      const [osRes, unitsRes, techsRes, typesRes] = await Promise.all([
        api.get(`/work-orders/${id}`),
        api.get("/units"),
        api.get("/technicians"),
        api.get("/work-order-types"),
      ]);
      setOs(osRes.data);
      setUnits(unitsRes.data);
      setTechs(techsRes.data);
      setTypes(typesRes.data);
    } catch {
      setLoadErr(true);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // Fora do load(): se a lista de webhooks falhar, a OS precisa abrir mesmo assim
  useEffect(() => {
    api.get("/os-webhooks/buttons").then((r) => setWebhooks(r.data)).catch(() => {});
  }, []);

  const canEdit = !!os && !TERMINAL.includes(os.status);
  const isAdmin = user?.role === "ADMIN";

  // ── Edição dos dados ──
  const [editing, setEditing] = useState(false);
  const [editFormData, setEditFormData] = useState({});
  const [editUnitId, setEditUnitId] = useState("");
  const [editProblema, setEditProblema] = useState("");
  const [editSolucao, setEditSolucao] = useState("");
  const [saving, setSaving] = useState(false);

  function startEdit() {
    setEditFormData(os.formData ?? {});
    setEditUnitId(os.unit ? String(os.unit.id) : "");
    setEditProblema(os.problema ?? "");
    setEditSolucao(os.solucao ?? "");
    setEditing(true);
    setErr("");
  }
  const cancelEdit = () => { setEditing(false); setErr(""); };
  const setField = (key, val) => setEditFormData((prev) => ({ ...prev, [key]: val }));

  async function saveEdit() {
    setSaving(true);
    setErr("");
    try {
      const res = await api.patch(`/work-orders/${id}`, {
        formData: editFormData,
        unitId: editUnitId ? Number(editUnitId) : null,
        problema: editProblema || null,
        solucao: editSolucao || null,
      });
      setOs(res.data);
      setEditing(false);
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  }

  const edit = {
    editing, formData: editFormData, unitId: editUnitId, problema: editProblema, solucao: editSolucao, saving,
    setUnitId: setEditUnitId, setProblema: setEditProblema, setSolucao: setEditSolucao,
    start: startEdit, cancel: cancelEdit, setField, save: saveEdit,
  };

  // ── Ações simples: chamam a API e substituem a OS pela resposta ──
  const act = useCallback(async (fn, fallback) => {
    try { const res = await fn(); setOs(res.data); return res.data; } catch (e) { setErr(e.response?.data?.error || fallback); return null; }
  }, []);

  async function doTransition({ toStatus, note, relatorio, problema, solucao, deliveryPhoto }) {
    setErr("");
    return act(() => api.post(`/work-orders/${id}/transition`, { toStatus, note, relatorio, problema, solucao, deliveryPhoto }), "Erro na transição");
  }
  const addTecnico = (userId) => act(() => api.post(`/work-orders/${id}/tecnicos`, { userId }), "Erro ao adicionar técnico");
  const removeTecnico = (userId) => act(() => api.delete(`/work-orders/${id}/tecnicos/${userId}`), "Erro ao remover técnico");
  const linkTicket = (ticketId) => act(() => api.post(`/work-orders/${id}/tickets`, { ticketId }), "Erro ao vincular chamado");
  const unlinkTicket = (ticketId) => act(() => api.delete(`/work-orders/${id}/tickets/${ticketId}`), "Erro ao desvincular chamado");
  const resolveFlag = (flagId) => act(() => api.patch(`/work-orders/${id}/flags/${flagId}/resolve`), "Erro ao resolver flag");
  const addFlag = (typeId) => act(() => api.post(`/work-orders/${id}/flags`, { typeId }), "Erro ao adicionar flag");
  const setAuthorizer = (authorizerId) => act(() => api.post(`/work-orders/${id}/authorizer`, { authorizerId }), "Erro ao definir autorizador");
  const setRecipient = (recipientId) => act(() => api.post(`/work-orders/${id}/recipient`, { recipientId }), "Erro ao definir destinatário");

  // ── Tempo de trabalho (OS de manutenção) ──
  // A OS de manutenção em que eu estou trabalhando agora (pode ser outra): trava o "Assumir" desta com o link para ela
  const [myWork, setMyWork] = useState(null);
  const [workIssue, setWorkIssue] = useState(null);
  const loadMyWork = useCallback(() => {
    api.get("/work-orders/my-work").then((r) => setMyWork(r.data.active)).catch(() => {});
  }, []);
  useEffect(() => { loadMyWork(); }, [loadMyWork]);

  async function startWork() {
    setErr("");
    setWorkIssue(null);
    try {
      const res = await api.post(`/work-orders/${id}/work/start`);
      setOs(res.data);
      loadMyWork();
      return true;
    } catch (e) {
      const data = e.response?.data ?? {};
      // Conflito (outra pessoa nesta OS ou eu em outra): aparece no próprio bloco, com o link quando houver
      if (e.response?.status === 409) { setWorkIssue(data); reloadSilently(); loadMyWork(); } else setErr(data.error || "Erro ao assumir o trabalho");
      return false;
    }
  }
  // Devolve a mensagem de erro (ou null): o diálogo de pausa a mostra sem fechar, já que cobre o aviso da página
  async function stopWork({ pauseReason, note }) {
    setErr("");
    setWorkIssue(null);
    try {
      const res = await api.post(`/work-orders/${id}/work/stop`, { pauseReason, note: note || undefined });
      setOs(res.data);
      return null;
    } catch (e) {
      if (e.response?.status === 409) reloadSilently();
      return e.response?.data?.error || "Erro ao pausar o trabalho";
    } finally {
      loadMyWork();
    }
  }

  // Sem spinner nem tela de erro: só troca os dados quando chegam (aviso do socket, conflito ao assumir)
  const reloadSilently = useCallback(() => {
    api.get(`/work-orders/${id}`).then((r) => setOs(r.data)).catch(() => {});
  }, [id]);

  // Outra pessoa assumindo, parando ou mexendo nesta OS aparece aqui sem recarregar a página
  useEffect(() => {
    const s = socket?.current;
    if (!s) return undefined;
    let timer;
    const onUpdated = ({ id: osId } = {}) => {
      loadMyWork();
      if (Number(osId) !== Number(id)) return;
      clearTimeout(timer);
      timer = setTimeout(reloadSilently, 300);
    };
    s.on("workorder:updated", onUpdated);
    return () => { clearTimeout(timer); s.off("workorder:updated", onUpdated); };
  }, [socket, id, reloadSilently, loadMyWork]);

  useOnReconnect(() => { reloadSilently(); loadMyWork(); });

  async function doReopen(note) {
    const res = await api.post(`/work-orders/${id}/reopen`, { note: note || undefined });
    setOs(res.data);
  }

  async function deleteOs() {
    try {
      await api.delete(`/work-orders/${id}`);
      nav("/painel/os");
      return true;
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao excluir OS");
      return false;
    }
  }

  // ── Imagens ──
  const [uploading, setUploading] = useState(false);
  async function uploadImages(files) {
    if (!files.length) return;
    setUploading(true);
    setErr("");
    try {
      const form = new FormData();
      files.forEach((f) => form.append("images", f));
      const res = await api.post(`/work-orders/${id}/images`, form, { headers: { "Content-Type": "multipart/form-data" } });
      setOs((prev) => ({ ...prev, images: [...(prev.images ?? []), ...res.data] }));
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao enviar imagens");
    } finally {
      setUploading(false);
    }
  }
  async function deleteImage(imgId) {
    try {
      await api.delete(`/work-orders/${id}/images/${imgId}`);
      setOs((prev) => ({ ...prev, images: prev.images.filter((i) => i.id !== imgId) }));
      return true;
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao excluir imagem");
      return false;
    }
  }

  // ── Webhooks e termo de entrega (PDF) ──
  async function fireWebhook(w) {
    const res = await api.post(`/work-orders/${id}/webhooks/${w.id}`);
    if (res.data.redirectUrl) { openWebhookPage(res.data.redirectUrl); return; }
    addToast({ type: "success", message: `"${w.label}": dados da OS enviados (HTTP ${res.data.status}).` });
  }

  const [generatingTerm, setGeneratingTerm] = useState(false);
  async function generateDeliveryTerm() {
    setGeneratingTerm(true);
    try {
      const ticket = os.tickets?.[0];
      let related = [];
      if (ticket) related = (await api.get("/work-orders", { params: { ticketId: ticket.id } })).data;
      await generateDeliveryTermPdf(os, related, os.tecnicos);
    } catch (e) {
      console.error("Erro ao gerar termo de entrega:", e);
    } finally {
      setGeneratingTerm(false);
    }
  }

  // O que impede avançar a OS agora (o servidor também confere): serve para desabilitar o botão e
  // explicar o motivo em vez de deixar o técnico descobrir pelo erro.
  const isEvento = os?.tipo?.name === "Evento";
  const pendingReturnItems = isEvento ? (os?.requestedItems ?? []).filter((r) => !r.removedAt && !r.returnedAt) : [];
  function blockerFor(next) {
    if (!os) return null;
    const authLabel = os.tipo?.authorizationLabel || "Autorização";
    if (next === "EM_ANDAMENTO" && os.preVisita && os.preVisita.status !== "CONCLUIDA") return "Conclua a OS pré-requisito primeiro";
    if (next === "EM_ANDAMENTO" && ["PENDING", "REJECTED"].includes(os.authorizationStatus)) {
      return os.authorizationStatus === "REJECTED" ? `${authLabel} recusada. Resolva a pendência antes de iniciar.` : `Aguardando: ${authLabel}`;
    }
    if (next === "CONCLUIDA" && osRules.requireTeam && !os.tecnicos?.length) return "Adicione pelo menos um técnico à equipe antes de concluir";
    if (next === "CONCLUIDA" && os.deliveryTermStatus === "PENDING") return "Aguardando aceite do termo de recebimento pelo destinatário";
    if (next === "CONCLUIDA" && isEvento && pendingReturnItems.length > 0) return "Registre a devolução dos itens do estoque antes de concluir";
    return null;
  }

  return {
    user, os, setOs, loadErr, load, units, types, techs, webhooks, err, setErr, osRules,
    canEdit, isAdmin, isEvento, pendingReturnItems, blockerFor, edit,
    doTransition, addTecnico, removeTecnico, linkTicket, unlinkTicket, resolveFlag, addFlag,
    setAuthorizer, setRecipient, doReopen, deleteOs,
    myWork, workIssue, clearWorkIssue: () => setWorkIssue(null), startWork, stopWork,
    uploading, uploadImages, deleteImage, fireWebhook, generatingTerm, generateDeliveryTerm,
  };
}
