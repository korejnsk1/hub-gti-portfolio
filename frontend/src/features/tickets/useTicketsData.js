import { createElement, useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { useSocket, useOnReconnect } from "../../context/SocketContext";
import { useToast } from "../../context/ToastContext";
import { useAuth } from "../../context/AuthContext";
import useBoardRefresh from "../boards/useBoardRefresh";
import useBoardRequest, { BOARD_PAGE_SIZE, HISTORY_PAGE_SIZE } from "../boards/useBoardRequest";
import NewTicketToast from "./components/NewTicketToast";

const EMPTY_OPTIONS = { departments: [], categories: [], units: [], technicians: [] };

async function fetchOptions(signal) {
  const [departments, categories, units, technicians] = await Promise.all([
    api.get("/departments", { signal }), api.get("/categories", { signal }),
    api.get("/units", { signal }), api.get("/technicians", { signal }),
  ]);
  return { departments: departments.data, categories: categories.data, units: units.data, technicians: technicians.data };
}

async function activeTickets(signal, filters) {
  const rows = [];
  let cursor;
  do {
    const params = { ...filters, active: "true", limit: BOARD_PAGE_SIZE, cursor };
    const { data } = await api.get("/tickets", { params, signal });
    rows.push(...data.tickets);
    cursor = data.nextCursor;
  } while (cursor);
  return rows;
}

// Carrega os chamados do painel (ativos + concluídos do dia + reabertos), o histórico
// paginado e mantém tudo atualizado pelo socket. Não conhece filtros de tela além dos
// que o servidor também aplica (categoria e, no histórico, setor/núcleo/técnico/período).

export default function useTicketsData({ categoryFilter, historyActive, history: hq }) {
  const socket = useSocket();
  const addToast = useToast();
  const { user } = useAuth();
  const isTechnician = user?.role === "TECHNICIAN";

  const [unreadMsgs, setUnreadMsgs] = useState({});
  const fetchBoard = useCallback(async (signal) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const category = categoryFilter ? { categoryId: categoryFilter } : {};
    const recent = { ...category, limit: BOARD_PAGE_SIZE };
    const [active, completed, cancelled, reopened] = await Promise.all([
      activeTickets(signal, category),
      api.get("/tickets", { signal, params: { ...recent, status: "COMPLETED", completedFrom: today.toISOString() } }),
      api.get("/tickets", { signal, params: { ...recent, status: "CANCELADO" } }),
      // Pendências independe do filtro de categoria do quadro.
      categoryFilter ? activeTickets(signal, { reopened: "true" }) : null,
    ]);
    return {
      tickets: [...active, ...completed.data.tickets, ...cancelled.data.tickets],
      reopenedTickets: reopened ?? active.filter((t) => t.reopenedAt),
      lastUpdated: new Date(),
    };
  }, [categoryFilter]);
  const board = useBoardRequest(fetchBoard);
  const options = useBoardRequest(fetchOptions, { initialData: EMPTY_OPTIONS });
  const { setData: setBoard } = board;
  useBoardRefresh(() => board.load(), { tickets: true });
  useOnReconnect(() => board.load());

  const { dateFrom, dateTo, histRange, unitFilter, deptFilter, techFilter, categoryFilter: histCategory } = hq;

  const fetchHistory = useCallback(async (signal, previous) => {
    const params = { status: "COMPLETED", limit: HISTORY_PAGE_SIZE };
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
    if (previous) params.cursor = previous.nextCursor;
    const { data } = await api.get("/tickets", { params, signal });
    return previous ? { ...data, tickets: [...previous.tickets, ...data.tickets] } : data;
  }, [histRange, dateFrom, dateTo, unitFilter, histCategory, deptFilter, techFilter]);
  const hist = useBoardRequest(fetchHistory, { enabled: historyActive });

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
      if (fromUserId != null && Number(fromUserId) === user?.id) return;
      if (isTechnician && user?.nucleoResponsavel && nucleoResponsavel && nucleoResponsavel !== user.nucleoResponsavel) return;
      addToast({
        type: "info",
        duration: 10000,
        message: createElement(NewTicketToast, {
          id, ticketNumber, nucleo: nucleoResponsavel, requesterName, department,
        }),
      });
    };
    const onDeleted = ({ id }) => setBoard((prev) => prev && ({
      ...prev,
      tickets: prev.tickets.filter((t) => t.id !== id),
      reopenedTickets: prev.reopenedTickets.filter((t) => t.id !== id),
    }));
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
    s.on("ticket:deleted", onDeleted);
    s.on("ticket:message", onMessage);
    return () => {
      s.off("ticket:created", onCreated);
      s.off("ticket:deleted", onDeleted);
      s.off("ticket:message", onMessage);
    };
  }, [socket, setBoard, addToast, user?.id, user?.nucleoResponsavel, isTechnician]);

  return {
    tickets: board.data?.tickets ?? [], reopenedTickets: board.data?.reopenedTickets ?? [],
    loading: board.loading && !board.data, refreshing: board.loading && !!board.data,
    error: board.error, lastUpdated: board.data?.lastUpdated,
    reload: historyActive ? hist.reload : board.reload, options,
    history: hist.data?.tickets ?? [], histLoading: hist.loading, histError: hist.error,
    histHasMore: !!hist.data?.nextCursor, loadMoreHistory: () => hist.load(hist.data),
    unreadMsgs, clearUnread,
  };
}
