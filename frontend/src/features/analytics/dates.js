// ── Month helpers ─────────────────────────────────────────────────────────────
export const MONTH_NAMES = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];

// Data local de Manaus (UTC-4, sem horário de verão) em formato YYYY-MM-DD
export function localDateStr(ms = Date.now()) {
  return new Date(ms).toLocaleDateString("sv-SE", { timeZone: "America/Manaus" });
}

export function fmtMonth(ym) {
  if (!ym) return "";
  const [y, m] = ym.split("-");
  return `${MONTH_NAMES[Number(m) - 1]}/${y.slice(2)}`;
}

export function fmtMonthLong(ym) {
  if (!ym) return "";
  const [y, m] = ym.split("-");
  return `${MONTH_NAMES[Number(m) - 1]} de ${y}`;
}

export function ascii(s) { return String(s ?? ""); }

export function fmtDateTime(v) {
  if (!v) return "—";
  return new Date(v).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
}

// Período imediatamente anterior, com a mesma duração em dias (para comparação)
export function prevPeriod(range) {
  const fromMs = new Date(range.from + "T00:00:00").getTime();
  const toMs   = new Date(range.to   + "T00:00:00").getTime();
  const spanMs = toMs - fromMs + 86400000;
  return {
    from: localDateStr(fromMs - spanMs),
    to:   localDateStr(fromMs - 86400000),
  };
}

export function pctDelta(current, previous) {
  if (!previous) return current > 0 ? null : 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}
