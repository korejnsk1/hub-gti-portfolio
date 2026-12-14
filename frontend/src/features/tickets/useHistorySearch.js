import { useCallback } from "react";
import { api } from "../../lib/api";
import useServerSearch from "../../lib/useServerSearch";

// Busca do histórico de chamados no servidor. Os filtros repetem os de loadHistory (useTicketsData).
export default function useHistorySearch({ active, term, history: hq }) {
  const { dateFrom, dateTo, histRange, unitFilter, deptFilter, techFilter, categoryFilter } = hq;

  const fetchPage = useCallback(async (q, cursor, signal) => {
    const params = { q, status: "COMPLETED", limit: 50 };
    if (dateFrom || dateTo) {
      if (dateFrom) params.from = new Date(`${dateFrom}T00:00:00`).toISOString();
      if (dateTo) params.to = new Date(`${dateTo}T23:59:59`).toISOString();
    } else if (histRange !== "0") {
      const from = new Date(Date.now() - Number(histRange) * 86400000);
      from.setHours(0, 0, 0, 0);
      params.from = from.toISOString();
    }
    if (unitFilter) params.unitId = unitFilter;
    if (categoryFilter) params.categoryId = categoryFilter;
    if (deptFilter) params.department = deptFilter;
    if (techFilter) params.technicianId = techFilter;
    if (cursor) params.cursor = cursor;
    const { data } = await api.get("/tickets", { params, signal });
    return { rows: data.tickets, next: data.nextCursor, total: data.total };
  }, [dateFrom, dateTo, histRange, unitFilter, deptFilter, techFilter, categoryFilter]);

  return useServerSearch({ enabled: active, term, fetchPage });
}
