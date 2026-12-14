import { useCallback } from "react";
import { api } from "../../lib/api";
import useServerSearch from "../../lib/useServerSearch";

const PAGE = 50;

// Busca do histórico de OS no servidor. Os filtros repetem os de loadHistory (useWorkOrdersData).
export default function useHistorySearch({ active, term, histRange, tipoFilter, unitFilter, dateFilter }) {
  const fetchPage = useCallback(async (q, cursor, signal) => {
    const params = { q, statuses: "CONCLUIDA,CANCELADA", limit: PAGE, offset: cursor ?? 0 };
    if (tipoFilter) params.tipoId = tipoFilter;
    if (unitFilter) params.unitId = unitFilter;
    if (dateFilter) {
      params.from = new Date(`${dateFilter}T00:00:00`).toISOString();
      params.to = new Date(`${dateFilter}T23:59:59`).toISOString();
    }
    if (histRange && histRange !== "0") {
      const from = new Date(Date.now() - Number(histRange) * 86400000);
      from.setHours(0, 0, 0, 0);
      params.closedFrom = from.toISOString();
    }
    const { data, headers } = await api.get("/work-orders", { params, signal });
    const total = Number(headers["x-total-count"]);
    const loaded = params.offset + data.length;
    return { rows: data, next: data.length === PAGE && loaded < total ? loaded : null, total };
  }, [tipoFilter, unitFilter, dateFilter, histRange]);

  return useServerSearch({ enabled: active, term, fetchPage });
}
