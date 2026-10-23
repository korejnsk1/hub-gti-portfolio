import { PRIORITY_WEIGHT } from "./constants";

// Filtros do quadro/lista aplicados no cliente. Funções puras, sem estado.
// `filters` = { categoryFilter, deptFilter, unitFilter, techFilter, priorityFilter, flagFilter, dateFrom, dateTo }

// No histórico, categoria/setor/núcleo/técnico já foram filtrados no servidor
// (ver loadHistory) — repetir aqui só descartaria linhas sem necessidade.
export function applyFilters(list, filters, { serverFiltered = false } = {}) {
  const { categoryFilter, deptFilter, unitFilter, techFilter, priorityFilter, flagFilter, dateFrom, dateTo } = filters;
  let result = list;
  if (!serverFiltered) {
    if (categoryFilter) result = result.filter((t) => String(t.category?.id) === categoryFilter);
    if (deptFilter) result = result.filter((t) => t.department === deptFilter);
    if (unitFilter) result = result.filter((t) => String(t.unit?.id) === unitFilter);
    if (techFilter) result = result.filter((t) => String(t.technician?.id) === techFilter);
  }
  if (dateFrom) {
    const from = new Date(`${dateFrom}T00:00:00`);
    result = result.filter((t) => new Date(t.openedAt) >= from);
  }
  if (dateTo) {
    const to = new Date(`${dateTo}T23:59:59`);
    result = result.filter((t) => new Date(t.openedAt) <= to);
  }
  if (priorityFilter) result = result.filter((t) => t.priority === priorityFilter);
  if (flagFilter) result = result.filter((t) => matchesFlag(t, flagFilter));
  return result;
}

// Flag de pausa: "any" (qualquer pausa), "pause" (Pausado sem flag), "maintenance" ou "flag:<id>"
export function matchesFlag(ticket, flagFilter) {
  if (flagFilter === "any") return ticket.status === "PAUSADO" || ticket.status === "MANUTENCAO";
  if (flagFilter === "maintenance") return ticket.status === "MANUTENCAO";
  if (flagFilter === "pause") return ticket.status === "PAUSADO" && !ticket.pauseFlag;
  if (flagFilter.startsWith("flag:")) return ticket.status === "PAUSADO" && String(ticket.pauseFlag?.id) === flagFilter.slice(5);
  return true;
}

export function matchesNucleo(ticket, nucleo) {
  return nucleo === "__null__" ? ticket.nucleoResponsavel == null : ticket.nucleoResponsavel === nucleo;
}

export function searchTickets(list, query) {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  return list.filter((t) =>
    t.ticketNumber?.toLowerCase().includes(q) ||
    t.requesterName?.toLowerCase().includes(q) ||
    t.department?.toLowerCase().includes(q) ||
    t.category?.name?.toLowerCase().includes(q) ||
    t.subcategory?.name?.toLowerCase().includes(q)
  );
}

// Prioridade primeiro; dentro dela, o mais recente primeiro
export function sortByPriority(list) {
  return [...list].sort((a, b) => {
    const pw = (PRIORITY_WEIGHT[b.priority] ?? 2) - (PRIORITY_WEIGHT[a.priority] ?? 2);
    return pw !== 0 ? pw : new Date(b.openedAt) - new Date(a.openedAt);
  });
}
