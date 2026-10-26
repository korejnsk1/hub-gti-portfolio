import { STATUS_ORDER } from "./constants";
import { osCardMeta } from "./utils";

// Filtros e ordenação da lista de OS no cliente. Funções puras, sem estado.
// Tudo roda no cliente sobre a lista já carregada (ver useWorkOrdersData): filtrar é
// instantâneo e não dispara nova busca.

// Dia (AAAA-MM-DD) em que a OS foi criada, no fuso do navegador
const dayOf = (iso) => new Date(iso).toLocaleDateString("sv-SE");

// flagFilter: "any" (alguma flag), "none" (sem flag) ou o id de uma flag do catálogo
export function matchesOsFlag(o, flagFilter) {
  const flags = o.flags ?? [];
  if (flagFilter === "any") return flags.length > 0;
  if (flagFilter === "none") return flags.length === 0;
  return flags.some((f) => String(f.typeId) === String(flagFilter));
}

export function filterOrders(orders, { techFilter, searchQuery, onlyOverdue, tipoFilter, unitFilter, dateFilter, flagFilter }) {
  const q = searchQuery.trim().toLowerCase();
  return orders.filter((o) => {
    if (tipoFilter && String(o.tipo?.id) !== String(tipoFilter)) return false;
    if (unitFilter && String(o.unit?.id) !== String(unitFilter)) return false;
    if (dateFilter && dayOf(o.createdAt) !== dateFilter) return false;
    if (techFilter && !o.tecnicos.some((t) => t.id === Number(techFilter))) return false;
    if (flagFilter && !matchesOsFlag(o, flagFilter)) return false;
    if (onlyOverdue && !osCardMeta(o).overdue) return false;
    if (q) {
      const local = (o.formData?.local || o.formData?.nomeEvento || "").toLowerCase();
      if (!o.osNumber.toLowerCase().includes(q) && !local.includes(q)) return false;
    }
    return true;
  });
}

const prazoOf = (o) => {
  const p = o.formData?.prazo;
  return p ? new Date(p).getTime() : null;
};

export function sortOrders(orders, field, direction) {
  const dir = direction === "asc" ? 1 : -1;
  return [...orders].sort((a, b) => {
    switch (field) {
      case "tipo": return dir * (a.tipo?.name ?? "").localeCompare(b.tipo?.name ?? "");
      case "status": return dir * ((STATUS_ORDER[a.status] ?? 99) - (STATUS_ORDER[b.status] ?? 99));
      case "osNumber": return dir * a.osNumber.localeCompare(b.osNumber);
      case "prazo": {
        // OS sem prazo vão sempre para o fim, qualquer que seja a direção
        const pa = prazoOf(a), pb = prazoOf(b);
        if (pa == null && pb == null) return 0;
        if (pa == null) return 1;
        if (pb == null) return -1;
        return dir * (pa - pb);
      }
      default: return dir * (new Date(a.createdAt) - new Date(b.createdAt));
    }
  });
}
