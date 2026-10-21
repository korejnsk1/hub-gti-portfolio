import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { useSocket } from "../../context/SocketContext";
import { CLOSED_WINDOW_DAYS } from "./constants";
import { loadCachedOrders, saveCachedOrders } from "./storage";

// Carrega as OS do quadro/lista: TODAS as em aberto (ABERTA e EM_ANDAMENTO) mais as
// concluídas/canceladas dos últimos CLOSED_WINDOW_DAYS dias. Duas buscas separadas porque
// o servidor devolve no máximo 500 por chamada e ordena por criação — numa busca única, OS
// antigas ainda em aberto ficariam de fora. O restante (fechadas há mais tempo) vem pelo
// histórico, paginado.
//
// A lista do quadro NÃO é filtrada no servidor: tipo, núcleo, data, técnico etc. são
// aplicados no cliente (ver filterOrders). Assim filtrar é instantâneo — sem nova busca,
// sem esqueleto de carregamento — e a barra de ferramentas (técnicos, tipos…) continua
// estável, porque é calculada sobre a lista completa. Só o histórico, que é paginado,
// filtra no servidor.
//
// Mantém o cache da última visita, escuta o socket e traz as listas de referência
// (núcleos, tipos, técnicos) usadas nos filtros e no formulário de criação.

const HISTORY_PAGE = 50;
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

export default function useWorkOrdersData({ historyActive, histRange, tipoFilter, unitFilter, dateFilter }) {
  const socket = useSocket();

  const [orders, setOrders] = useState(loadCachedOrders);
  const [units, setUnits] = useState([]);
  const [types, setTypes] = useState([]);
  const [technicians, setTechnicians] = useState([]);
  const [loading, setLoading] = useState(() => loadCachedOrders().length === 0);
  const [refreshing, setRefreshing] = useState(false);
  const hasLoadedOnceRef = useRef(!loading);

  const load = useCallback(async () => {
    // Com dados já em tela (cache ou carga anterior) só mostra o indicador discreto de
    // "atualizando"; o esqueleto fica para a primeira visita sem cache.
    if (hasLoadedOnceRef.current) setRefreshing(true);
    else setLoading(true);
    try {
      const since = new Date(Date.now() - CLOSED_WINDOW_DAYS * DAY);
      since.setHours(0, 0, 0, 0);
      const [open, closed] = await Promise.all([
        api.get("/work-orders", { params: { statuses: "ABERTA,EM_ANDAMENTO", limit: 500 } }),
        api.get("/work-orders", { params: { statuses: "CONCLUIDA,CANCELADA", closedFrom: since.toISOString(), limit: 500 } }),
      ]);
      const merged = [...open.data, ...closed.data];
      setOrders(merged);
      hasLoadedOnceRef.current = true;
      saveCachedOrders(merged);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // ── Histórico: OS fechadas, da mais recente para a mais antiga, 50 por vez ──
  const [history, setHistory] = useState([]);
  const [histLoading, setHistLoading] = useState(false);
  const [histHasMore, setHistHasMore] = useState(false);
  // tamanho atual do histórico, lido só na hora de paginar (fora das dependências do useCallback)
  const histLengthRef = useRef(0);
  useEffect(() => { histLengthRef.current = history.length; }, [history]);

  const loadHistory = useCallback(async (append = false) => {
    setHistLoading(true);
    try {
      const params = { ...historyFilters({ tipoFilter, unitFilter, dateFilter }), statuses: "CONCLUIDA,CANCELADA", limit: HISTORY_PAGE };
      if (histRange && histRange !== "0") {
        const from = new Date(Date.now() - Number(histRange) * DAY);
        from.setHours(0, 0, 0, 0);
        params.closedFrom = from.toISOString();
      }
      if (append) params.offset = histLengthRef.current;
      const res = await api.get("/work-orders", { params });
      setHistory((prev) => (append ? [...prev, ...res.data] : res.data));
      setHistHasMore(res.data.length === HISTORY_PAGE);
    } finally {
      setHistLoading(false);
    }
  }, [tipoFilter, unitFilter, dateFilter, histRange]);

  useEffect(() => {
    if (historyActive) loadHistory(false);
  }, [historyActive, loadHistory]);

  useEffect(() => {
    Promise.all([api.get("/units"), api.get("/work-order-types"), api.get("/technicians")]).then(([u, t, tech]) => {
      setUnits(u.data);
      setTypes(t.data);
      setTechnicians(tech.data);
    });
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const s = socket?.current;
    if (!s) return undefined;
    const refresh = () => load();
    s.on("workorder:created", refresh);
    s.on("workorder:updated", refresh);
    s.on("workorder:deleted", refresh);
    return () => {
      s.off("workorder:created", refresh);
      s.off("workorder:updated", refresh);
      s.off("workorder:deleted", refresh);
    };
  }, [socket, load]);

  return {
    orders, units, types, technicians, loading, refreshing,
    reload: () => { if (historyActive) loadHistory(false); return load(); },
    history, histLoading, histHasMore, loadMoreHistory: () => loadHistory(true),
  };
}
