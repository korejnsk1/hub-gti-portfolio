

// `slaText(t)`: coluna de SLA (só com o SLA ligado)
export function exportCsv(tickets, slaText = null) {
  const header = ["Número","Solicitante","Setor","Núcleo","Categoria","Subcategoria","Status","Técnico","Aberto em","Concluído em", ...(slaText ? ["SLA", "Prazo"] : [])];
  const rows = tickets.map((t) => [
    t.ticketNumber,
    t.requesterName,
    t.department,
    t.unit?.name ?? "",
    t.category?.name ?? "",
    t.subcategory?.name ?? "",
    t.status,
    t.technician?.name ?? "",
    t.openedAt ? new Date(t.openedAt).toLocaleString("pt-BR") : "",
    t.completedAt ? new Date(t.completedAt).toLocaleString("pt-BR") : "",
    ...(slaText ? [slaText(t), t.sla?.deadline ? new Date(t.sla.deadline).toLocaleString("pt-BR") : ""] : []),
  ]);
  const csv = [header, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `chamados_${new Date().toISOString().slice(0,10)}.csv`; a.click();
  URL.revokeObjectURL(url);
}

export function fmtDateShort(d) {
  if (!d) return null;
  return new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function fmtEventRange(start, end) {
  const fmt = (raw) => new Date(`${raw.slice(0, 10)}T00:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  const s = fmt(start);
  if (!end || end.slice(0, 10) === start.slice(0, 10)) return s;
  return `${s} – ${fmt(end)}`;
}

export function statusColor(s) {
  return {
    OPEN:       "bg-slate-300 dark:bg-gray-600",
    VIEWED:     "bg-blue-400 dark:bg-blue-500",
    EN_ROUTE:   "bg-amber-400 dark:bg-amber-500",
    IN_SERVICE: "bg-violet-500",
    COMPLETED:  "bg-emerald-500",
  }[s] || "bg-slate-300";
}
