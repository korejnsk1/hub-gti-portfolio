import { createElement, useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { useSocket } from "../../context/SocketContext";
import { useToast } from "../../context/ToastContext";
import { useAuth } from "../../context/AuthContext";
import { ACTIVE_STATUSES } from "./constants";
import NewTicketToast from "./components/NewTicketToast";

// Carrega os chamados do painel (ativos + concluídos do dia + reabertos), o histórico
// paginado e mantém tudo atualizado pelo socket. Não conhece filtros de tela além dos
// que o servidor também aplica (categoria e, no histórico, setor/núcleo/técnico/período).

export default function useTicketsData({ categoryFilter, historyActive, history: hq }) {
  const socket = useSocket();
  const addToast = useToast();
  const { user } = useAuth();
  const isTechnician = user?.role === "TECHNICIAN";

  const [tickets, setTickets] = useState([]);
  const [reopenedTickets, setReopenedTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(new Date());

  const [history, setHistory] = useState([]);
  const [histCursor, setHistCursor] = useState(null);
  const [histHasMore, setHistHasMore] = useState(false);
  const [histLoading, setHistLoading] = useState(false);

  const [unreadMsgs, setUnreadMsgs] = useState({});
  const loadDebounceRef = useRef(null);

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

      // A busca é sempre completa (sem escopo de núcleo) para Quadro e Lista partirem do
      // mesmo conjunto de chamados — o núcleo só filtra a exibição do Quadro.
      // Reabertos têm busca à parte: a listagem de ativos ordena por openedAt (data original)
      // e corta em 500, então um chamado antigo reaberto ficaria fora da janela.
      const [activeRes, completedRes, reopenedRes] = await Promise.all([
        api.get("/tickets", { params: { ...activeParams, limit: 500 } }),
        api.get("/tickets", { params: completedParams }),
        api.get("/tickets", { params: { reopened: "true", limit: 100 } }),
      ]);

      const reopenedActive = reopenedRes.data.tickets.filter((t) => ACTIVE_STATUSES.includes(t.status));
      const reopenedIds = new Set(reopenedActive.map((t) => t.id));

      // reopenedAt nunca é limpo, então um chamado reaberto fica para sempre na busca
      // "reopened=true". Ele é tirado da busca geral só para não duplicar linhas no mesmo
      // array; volta via reopenedActive e aparece também na coluna do status atual.
      const activeTickets = activeRes.data.tickets.filter(
        (t) => (ACTIVE_STATUSES.includes(t.status) || t.status === "CANCELADO") && !reopenedIds.has(t.id),
      );

      setTickets([...activeTickets, ...completedRes.data.tickets, ...reopenedActive]);
      setReopenedTickets(reopenedActive);
      setLastUpdated(new Date());
    } finally {
      setLoading(false);
    }
  }, [categoryFilter]);

  const { dateFrom, dateTo, histRange, unitFilter, deptFilter, techFilter, categoryFilter: histCategory } = hq;

  const loadHistory = useCallback(async (append = false, cursor = null) => {
    setHistLoading(true);
    try {
      const params = { status: "COMPLETED", limit: 50 };
      if (dateFrom || dateTo) {
        // O intervalo do filtro avançado tem prioridade sobre o período rápido (7/30/90/tudo)
        if (dateFrom) params.from = new Date(`${dateFrom}T00:00:00`).toISOString();
        if (dateTo) params.to = new Date(`${dateTo}T23:59:59`).toISOString();
      } else if (histRange !== "0") {
        const from = new Date(Date.now() - Number(histRange) * 86400000);
        from.setHours(0, 0, 0, 0);
        params.from = from.toISOString();
      }
      if (unitFilter) params.unitId = unitFilter;
      if (histCategory) params.categoryId = histCategory;
      if (deptFilter) params.department = deptFilter;
      if (techFilter) params.technicianId = techFilter;
      if (cursor) params.cursor = cursor;
      const res = await api.get("/tickets", { params });
      const { tickets: rows, nextCursor } = res.data;
      setHistory((prev) => (append ? [...prev, ...rows] : rows));
      setHistCursor(nextCursor);
      setHistHasMore(!!nextCursor);
    } finally {
      setHistLoading(false);
    }
  }, [histRange, dateFrom, dateTo, unitFilter, histCategory, deptFilter, techFilter]);

  // Recarrega o histórico ao entrar na aba ou mudar período/filtros
  useEffect(() => {
    if (historyActive) { setHistory([]); setHistCursor(null); loadHistory(false, null); }
  }, [historyActive, loadHistory]);

  useEffect(() => { load(); }, [load]);

  // Recarrega ao voltar para a aba do navegador
  useEffect(() => {
    const handler = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, [load]);

  const clearUnread = useCallback((ticketId) => {
    setUnreadMsgs((prev) => { const n = { ...prev }; delete n[ticketId]; return n; });
  }, []);

  useEffect(() => {
    const s = socket?.current;
    if (!s) return undefined;

    // Mesmas regras de escopo do SocketContext (som/notificação do SO): técnico só é avisado
    // do próprio núcleo e só de chamados que ele atende. Sem isso o toast e o badge de não
    // lidos disparavam para qualquer chamado de qualquer núcleo.
    const onCreated = ({ id, ticketNumber, fromUserId, nucleoResponsavel, requesterName, department }) => {
      if (fromUserId != null && Number(fromUserId) === user?.id) { load(); return; }
      if (isTechnician && user?.nucleoResponsavel && nucleoResponsavel && nucleoResponsavel !== user.nucleoResponsavel) { load(); return; }
      addToast({
        type: "info",
        duration: 10000,
        message: createElement(NewTicketToast, {
          id, ticketNumber, nucleo: nucleoResponsavel, requesterName, department,
        }),
      });
      load();
    };
    const onUpdated = () => {
      clearTimeout(loadDebounceRef.current);
      loadDebounceRef.current = setTimeout(() => load(), 300);
    };
    const onDeleted = ({ id }) => setTickets((prev) => prev.filter((t) => t.id !== id));
    const onMessage = ({ ticketId, fromUserId, nucleoResponsavel, assignedTechId }) => {
      // Mensagem da equipe para o solicitante não conta como "não lida" — só a resposta do
      // próprio solicitante gera badge (mesma regra do SocketContext)
      if (fromUserId != null) return;
      if (assignedTechId != null && Number(assignedTechId) !== user?.id) return;
      // Chamado meu conta em qualquer núcleo (assumir não muda o chamado de núcleo); os sem técnico, só os do meu
      const mine = assignedTechId != null && Number(assignedTechId) === user?.id;
      if (!mine && isTechnician && user?.nucleoResponsavel && nucleoResponsavel && nucleoResponsavel !== user.nucleoResponsavel) return;
      setUnreadMsgs((prev) => ({ ...prev, [ticketId]: (prev[ticketId] || 0) + 1 }));
    };

    s.on("ticket:created", onCreated);
    s.on("ticket:updated", onUpdated);
    // OS criada ou mudando de status muda a tag e a barra de etapas do chamado, mesmo quando isso não
    // dispara ticket:updated (só Manutenção/Entrega disparam)
    s.on("workorder:created", onUpdated);
    s.on("workorder:updated", onUpdated);
    s.on("ticket:deleted", onDeleted);
    s.on("ticket:message", onMessage);
    return () => {
      s.off("ticket:created", onCreated);
      s.off("ticket:updated", onUpdated);
      s.off("workorder:created", onUpdated);
      s.off("workorder:updated", onUpdated);
      s.off("ticket:deleted", onDeleted);
      s.off("ticket:message", onMessage);
    };
  }, [socket, load, addToast, user?.id, user?.nucleoResponsavel, isTechnician]);

  return {
    tickets, reopenedTickets, loading, lastUpdated, reload: load,
    history, histLoading, histHasMore, loadMoreHistory: () => loadHistory(true, histCursor),
    unreadMsgs, clearUnread,
  };
}
