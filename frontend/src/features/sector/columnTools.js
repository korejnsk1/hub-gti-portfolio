import { requestSummary } from "./formUtils";

// Ordenar e buscar dentro de cada coluna do quadro do módulo (painel e prévia do fluxo)
export const SECTOR_COLUMN_TOOLS = {
  sortLabel: "abertura",
  date: (r) => r.createdAt,
  text: (r) => [
    r.number, r.typeName, r.categoryName, r.requesterName, r.requesterDept, r.assignedTo?.name, requestSummary(r),
    ...(r.tags ?? []).map((t) => t.label),
  ],
};
