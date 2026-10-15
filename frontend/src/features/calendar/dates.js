export const WEEKDAY_LABELS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const pad = (n) => String(n).padStart(2, "0");
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Constrói uma data local à meia-noite a partir do prefixo YYYY-MM-DD, evitando o parsing como UTC
// que `new Date("YYYY-MM-DD")` faz nativamente (deslocaria um dia conforme o fuso do navegador)
export function parseDay(raw) {
  const [y, m, d] = String(raw).slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

// "Hoje" no fuso de Manaus (o do órgão), não o do navegador
export const todayStr = (ms = Date.now()) => new Date(ms).toLocaleDateString("sv-SE", { timeZone: "America/Manaus" });

export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
export const startOfWeek = (d) => addDays(d, -d.getDay());

// Dias exibidos: o mês inteiro completado até domingo/sábado, ou a semana do dia de referência
export function periodDays(view, cursor) {
  let start;
  let end;
  if (view === "week") {
    start = startOfWeek(cursor);
    end = addDays(start, 6);
  } else {
    start = startOfWeek(new Date(cursor.getFullYear(), cursor.getMonth(), 1));
    const last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
    end = addDays(last, 6 - last.getDay());
  }
  const days = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  return days;
}

export function chunkWeeks(days) {
  const weeks = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  return weeks;
}

export function periodLabel(view, cursor, days) {
  if (view === "month") return cursor.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const a = days[0];
  const b = days[6];
  const fmt = (d, withMonth = true) => d.toLocaleDateString("pt-BR", withMonth ? { day: "numeric", month: "short" } : { day: "numeric" });
  const sameMonth = a.getMonth() === b.getMonth();
  return `${fmt(a, !sameMonth)} – ${fmt(b)} de ${b.getFullYear()}`;
}

// "09:30" quando o valor do evento traz horário (YYYY-MM-DDTHH:mm); senão, null
export function timeOf(raw) {
  const s = String(raw ?? "");
  if (s.length <= 10) return null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  const t = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return t === "00:00" ? null : t;
}
