// Um chamado nunca está "atrasado" enquanto cancelado, pausado ou em manutenção —
// nesses estados o prazo não está correndo contra o técnico.
export function isSlaBreached(t, now = new Date()) {
  if (!t.slaDeadline) return false;
  if (["CANCELADO", "PAUSADO", "MANUTENCAO"].includes(t.status)) return false;
  if (t.status === "COMPLETED") return t.completedAt ? new Date(t.completedAt) > new Date(t.slaDeadline) : false;
  return new Date(t.slaDeadline) < now;
}
