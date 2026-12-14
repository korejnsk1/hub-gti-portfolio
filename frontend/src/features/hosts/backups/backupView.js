const UNITS = ["B", "KB", "MB", "GB"];
const UNIT_STEP = 1024;
const sizeNumber = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const DROP_LIMIT_PCT = 30;
const MINUTE_MS = 60_000;
export const RUN_SUCCESS = "SUCCESS";
export const RUN_FAILED = "FAILED";

function validMeasure(value) {
  return Number.isFinite(value) && value >= 0;
}

export function formatBytes(bytes) {
  if (!validMeasure(bytes)) return "—";
  let unit = 0;
  while (unit < UNITS.length - 1 && bytes >= UNIT_STEP ** (unit + 1)) unit++;
  return `${sizeNumber.format(bytes / UNIT_STEP ** unit)} ${UNITS[unit]}`;
}

export function formatDuration(seconds) {
  if (!validMeasure(seconds)) return "—";
  const total = Math.round(seconds);
  if (total < 60) return `${total} s`;
  return `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, "0")} s`;
}

export function sizeChange(days) {
  const [previous, latest] = days.filter((day) => day.status === RUN_SUCCESS).slice(-2);
  if (!latest || !validMeasure(previous.sizeBytes) || !previous.sizeBytes || !validMeasure(latest.sizeBytes)) return null;
  const change = ((latest.sizeBytes - previous.sizeBytes) * 100) / previous.sizeBytes;
  return { pct: Math.round(change), alarming: change < -DROP_LIMIT_PCT };
}

export function formatFinishedAt(value, timeZone) {
  const date = new Date(value);
  const day = date.toLocaleDateString("pt-BR", { timeZone, day: "2-digit", month: "2-digit" });
  const time = date.toLocaleTimeString("pt-BR", { timeZone, hour: "2-digit", minute: "2-digit" });
  return `${day} ${time}`;
}

export function relativeTime(value, now = Date.now()) {
  if (value == null) return "—";
  const minutes = Math.floor((new Date(now) - new Date(value)) / MINUTE_MS);
  if (!Number.isFinite(minutes)) return "—";
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return `há ${days} ${days === 1 ? "dia" : "dias"}`;
}
