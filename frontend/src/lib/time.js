// Formatação de durações para os indicadores de idade (chamados e OS).

const MIN = 60000;
const HOUR = 3600000;
const DAY = 86400000;

export const DAY_MS = DAY;

// "menos de 1 min", "45 min", "5 h", "1 dia", "12 dias"
export function formatSpan(ms) {
  const m = Math.floor(Math.max(0, ms) / MIN);
  if (m < 1) return "menos de 1 min";
  if (m < 60) return `${m} min`;
  const h = Math.floor(ms / HOUR);
  if (h < 24) return `${h} h`;
  const d = Math.floor(ms / DAY);
  return d === 1 ? "1 dia" : `${d} dias`;
}
