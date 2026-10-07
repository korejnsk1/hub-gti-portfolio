import { useCallback, useEffect, useState } from "react";
import { FILTERS_KEY } from "./constants";

// Estado dos filtros do quadro/lista. Os filtros avançados persistem entre sessões
// (localStorage); a busca por texto não — começa vazia a cada visita.

function loadSavedFilters() {
  try {
    const raw = localStorage.getItem(FILTERS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

export default function useTicketFilters() {
  const [saved] = useState(loadSavedFilters);
  const [deptFilter, setDeptFilter] = useState(saved.deptFilter || "");
  const [categoryFilter, setCategoryFilter] = useState(saved.categoryFilter || "");
  const [priorityFilter, setPriorityFilter] = useState(saved.priorityFilter || "");
  const [unitFilter, setUnitFilter] = useState(saved.unitFilter || "");
  const [techFilter, setTechFilter] = useState(saved.techFilter || "");
  const [dateFrom, setDateFrom] = useState(saved.dateFrom || "");
  const [dateTo, setDateTo] = useState(saved.dateTo || "");
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    localStorage.setItem(FILTERS_KEY, JSON.stringify({
      deptFilter, categoryFilter, priorityFilter, unitFilter, techFilter, dateFrom, dateTo,
    }));
  }, [deptFilter, categoryFilter, priorityFilter, unitFilter, techFilter, dateFrom, dateTo]);

  const clearAll = useCallback(() => {
    setDeptFilter(""); setCategoryFilter(""); setPriorityFilter(""); setUnitFilter("");
    setTechFilter(""); setDateFrom(""); setDateTo(""); setSearchQuery("");
  }, []);

  const hasFilters = !!(deptFilter || categoryFilter || priorityFilter || unitFilter || techFilter || dateFrom || dateTo);

  return {
    filters: { deptFilter, categoryFilter, priorityFilter, unitFilter, techFilter, dateFrom, dateTo },
    setDeptFilter, setCategoryFilter, setPriorityFilter, setUnitFilter, setTechFilter, setDateFrom, setDateTo,
    searchQuery, setSearchQuery,
    clearAll,
    hasFilters,
  };
}
