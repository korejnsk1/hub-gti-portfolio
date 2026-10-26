import { useCallback, useEffect, useState } from "react";
import { OS_FILTERS_KEY } from "./constants";
import { loadSavedFilters } from "./storage";

// Estado dos filtros da página de OS, persistido entre sessões.
// tipo, núcleo e data de criação são buscados no servidor; técnico, busca e "vencidas"
// filtram no cliente.

export default function useWorkOrderFilters() {
  const [saved] = useState(loadSavedFilters);
  const [statusFilter, setStatusFilter] = useState(saved.statusFilter ?? "");
  const [tipoFilter, setTipoFilter] = useState(saved.tipoFilter ?? "");
  const [unitFilter, setUnitFilter] = useState(saved.unitFilter ?? "");
  const [techFilter, setTechFilter] = useState(saved.techFilter ?? "");
  const [flagFilter, setFlagFilter] = useState(saved.flagFilter ?? "");
  const [dateFilter, setDateFilter] = useState(saved.dateFilter ?? "");
  const [searchQuery, setSearchQuery] = useState(saved.searchQuery ?? "");
  const [onlyOverdue, setOnlyOverdue] = useState(saved.onlyOverdue ?? false);
  const [sortField, setSortField] = useState(saved.sortField ?? "createdAt");
  const [sortDir, setSortDir] = useState(saved.sortDir ?? "desc");

  useEffect(() => {
    localStorage.setItem(OS_FILTERS_KEY, JSON.stringify({
      statusFilter, tipoFilter, unitFilter, techFilter, flagFilter, dateFilter, searchQuery, onlyOverdue, sortField, sortDir,
    }));
  }, [statusFilter, tipoFilter, unitFilter, techFilter, flagFilter, dateFilter, searchQuery, onlyOverdue, sortField, sortDir]);

  const clearAll = useCallback(() => {
    setStatusFilter(""); setTipoFilter(""); setUnitFilter(""); setTechFilter(""); setFlagFilter(""); setDateFilter("");
    setSearchQuery(""); setOnlyOverdue(false);
  }, []);

  const hasFilters = !!(tipoFilter || unitFilter || dateFilter || techFilter || flagFilter || onlyOverdue || searchQuery.trim());

  return {
    filters: { statusFilter, tipoFilter, unitFilter, techFilter, flagFilter, dateFilter, searchQuery, onlyOverdue, sortField, sortDir },
    setStatusFilter, setTipoFilter, setUnitFilter, setTechFilter, setFlagFilter, setDateFilter, setSearchQuery,
    setOnlyOverdue, setSortField, setSortDir,
    clearAll, hasFilters,
  };
}
