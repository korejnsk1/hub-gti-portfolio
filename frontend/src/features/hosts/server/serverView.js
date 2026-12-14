export { formatBytes } from "../backups/backupView";

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
export const RANGES = [
  { key: "24h", label: "24 h", seconds: DAY },
  { key: "7d", label: "7 dias", seconds: 7 * DAY },
];
const WARN_PCT = 80;
const CRIT_PCT = 90;
const RATE_UNITS = ["b/s", "Kb/s", "Mb/s", "Gb/s", "Tb/s"];
const RATE_STEP = 1000;
const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const TIME_ZONE = "America/Manaus";
const time = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" });
const date = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, day: "2-digit", month: "2-digit" });

export function agentLabel(available) {
  if (available == null) return "Agente sem dados";
  return available ? "Agente respondendo" : "Agente sem resposta";
}

export function measure(value, unit = "") {
  return Number.isFinite(value) ? number.format(value) + unit : "—";
}

export function formatBps(value) {
  if (!Number.isFinite(value) || value < 0) return "—";
  let unit = 0;
  while (unit < RATE_UNITS.length - 1 && value >= RATE_STEP ** (unit + 1)) unit++;
  return measure(value / RATE_STEP ** unit, " " + RATE_UNITS[unit]);
}

export function formatUptime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "—";
  if (seconds < MINUTE) return measure(Math.floor(seconds), " s");
  const minutes = Math.floor(seconds % HOUR / MINUTE);
  const hours = Math.floor(seconds % DAY / HOUR);
  const days = Math.floor(seconds / DAY);
  if (days) return measure(days, days === 1 ? " dia" : " dias") + (hours ? ` ${hours} h` : "");
  if (hours) return `${hours} h` + (minutes ? ` ${minutes} min` : "");
  return `${minutes} min`;
}

export function uptimeCoverage(seconds, range) {
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  return Math.min(100, seconds * 100 / RANGES.find((r) => r.key === range).seconds);
}

export function meterLevel(pct) {
  if (pct >= CRIT_PCT) return "crit";
  if (pct >= WARN_PCT) return "warn";
  return "ok";
}

export function sortContainers(list) {
  return [...list].sort((a, b) => Number(a.running) - Number(b.running) || a.name.localeCompare(b.name, "pt-BR"));
}

export function axisTick(ms, range) {
  if (!Number.isFinite(ms)) return "—";
  return (range === RANGES[0].key ? time : date).format(ms);
}

export function dateTime(value) {
  if (value == null) return "—";
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? `${date.format(ms)} ${time.format(ms)}` : "—";
}

export function historyRows(series) {
  const rows = new Map();
  for (const [key, points] of Object.entries(series)) {
    for (const [ms, value] of points) {
      if (Number.isFinite(ms)) rows.set(ms, { ...rows.get(ms), ms, [key]: value });
    }
  }
  return [...rows.values()].sort((a, b) => a.ms - b.ms);
}
