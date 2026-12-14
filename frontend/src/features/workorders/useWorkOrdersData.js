import { useCallback } from "react";
import { api } from "../../lib/api";
import { useOnReconnect } from "../../context/SocketContext";
import useBoardRefresh from "../boards/useBoardRefresh";
import useBoardRequest, { BOARD_PAGE_SIZE, HISTORY_PAGE_SIZE } from "../boards/useBoardRequest";
import { ACTIVE_OS_STATUSES, CLOSED_WINDOW_DAYS } from "./constants";
import { loadCachedOrders, saveCachedOrders } from "./storage";

// O quadro percorre todas as páginas de OS ativas. Das fechadas só traz a primeira
// página dos últimos CLOSED_WINDOW_DAYS dias; as demais ficam no histórico.
//
// A lista do quadro NÃO é filtrada no servidor: tipo, núcleo, data, técnico etc. são
// aplicados no cliente (ver filterOrders). Assim filtrar é instantâneo — sem nova busca,
// sem esqueleto de carregamento — e a barra de ferramentas (técnicos, tipos…) continua
// estável, porque é calculada sobre a lista completa. Só o histórico, que é paginado,
// filtra no servidor.
//
// Mantém o cache da última visita, escuta o socket e traz as listas de referência
// (núcleos, tipos, técnicos) usadas nos filtros e no formulário de criação.

const CLOSED_STATUSES = "CONCLUIDA,CANCELADA";
const DAY = 86400000;

function historyFilters({ tipoFilter, unitFilter, dateFilter }) {
  const params = {};
  if (tipoFilter) params.tipoId = tipoFilter;
  if (unitFilter) params.unitId = unitFilter;
  if (dateFilter) {
    params.from = new Date(`${dateFilter}T00:00:00`).toISOString();
    params.to = new Date(`${dateFilter}T23:59:59`).toISOString();
  }
  return params;
}

async function openOrders(signal) {
  const orders = [];
  const statuses = ACTIVE_OS_STATUSES.join(",");
  while (true) {
    const params = { statuses, limit: BOARD_PAGE_SIZE, offset: orders.length };
    const { data } = await api.get("/work-orders", { params, signal });
    orders.push(...data);
    if (data.length < BOARD_PAGE_SIZE) return orders;
  }
}

async function fetchBoard(signal, id, previous) {
  const since = new Date(Date.now() - CLOSED_WINDOW_DAYS * DAY);
  since.setHours(0, 0, 0, 0);

  if (id) {
    const { data: [order] } = await api.get("/work-orders", { params: { id }, signal });
    // Uma etapa alterada também pode mudar os cartões das OS irmãs.
    if (!order?.chain && !previous.find((o) => o.id === id)?.chain) {
      const others = previous.filter((o) => o.id !== id);
      if (!order) return others;
      const active = ACTIVE_OS_STATUSES.includes(order.status);
      const recent = new Date(order.concludedAt || order.cancelledAt) >= since;
      return active || recent ? [order, ...others] : others;
    }
  }

  const params = { statuses: CLOSED_STATUSES, closedFrom: since.toISOString(), limit: BOARD_PAGE_SIZE };
  const [open, closed] = await Promise.all([
    openOrders(signal),
    api.get("/work-orders", { params, signal }),
  ]);
  return [...open, ...closed.data];
}

async function fetchOptions(signal) {
  const [units, types, technicians] = await Promise.all([
    api.get("/units", { signal }),
    api.get("/work-order-types", { signal }),
    api.get("/technicians", { signal }),
  ]);
  return { units: units.data, types: types.data, technicians: technicians.data };
}

function initialOrders() {
  const cached = loadCachedOrders();
  return cached.length ? cached : null;
}

export default function useWorkOrdersData({ historyActive, histRange, tipoFilter, unitFilter, dateFilter }) {
  const board = useBoardRequest(fetchBoard, { initialData: initialOrders, onSuccess: saveCachedOrders });
  const options = useBoardRequest(fetchOptions);
  const orders = board.data;

  useBoardRefresh((id) => {
    // Uma atualização parcial não pode substituir uma carga incompleta ou com falha.
    if (id && orders && !board.loading && !board.error) return board.load(id, orders);
    return board.load();
  });
  useOnReconnect(() => board.load());

  const fetchHistory = useCallback(async (signal, previous) => {
    const params = { ...historyFilters({ tipoFilter, unitFilter, dateFilter }), statuses: CLOSED_STATUSES, limit: HISTORY_PAGE_SIZE };
    if (histRange && histRange !== "0") {
      const from = new Date(Date.now() - Number(histRange) * DAY);
      from.setHours(0, 0, 0, 0);
      params.closedFrom = from.toISOString();
    }
    if (previous) params.offset = previous.orders.length;
    const { data } = await api.get("/work-orders", { params, signal });
    return { orders: previous ? [...previous.orders, ...data] : data, hasMore: data.length === HISTORY_PAGE_SIZE };
  }, [tipoFilter, unitFilter, dateFilter, histRange]);
  const hist = useBoardRequest(fetchHistory, { enabled: historyActive });

  return {
    orders: orders ?? [], loading: board.loading && !orders, refreshing: board.loading && !!orders,
    error: board.error, reload: historyActive ? hist.reload : () => board.load(),
    units: options.data?.units ?? [], types: options.data?.types ?? [], technicians: options.data?.technicians ?? [],
    options,
    history: hist.data?.orders ?? [], histLoading: hist.loading, histError: hist.error,
    histHasMore: hist.data?.hasMore, loadMoreHistory: () => hist.load(hist.data),
  };
}
