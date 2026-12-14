const UNITS = ["B", "KB", "MB", "GB"];
const UNIT_STEP = 1024;
const sizeNumber = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const DROP_LIMIT_PCT = 30;
const MINUTE_MS = 60_000;
export const RUN_SUCCESS = "SUCCESS";
export const RUN_FAILED = "FAILED";
export const REQUEST_RUNNING = "RUNNING";
const REQUEST_LABELS = {
  PENDING: "Aguardando o servidor…",
  [REQUEST_RUNNING]: "Fazendo backup…",
};

function covers(request, target) {
  return request.target === null || request.target === target;
}

export function activeRequest(target, requests) {
  const matching = requests.filter((request) => covers(request, target));
  return matching.find((request) => request.status === REQUEST_RUNNING) ?? matching[0];
}

export function isBusy(target, requests) {
  return requests.some((request) => covers(request, target));
}

export function requestLabel(status) {
  return REQUEST_LABELS[status];
}

export function expiredNotice(lastExpired, targets, timeZone) {
  if (!lastExpired) return null;
  const missed = targets.some(({ target, lastSuccess }) => covers(lastExpired, target)
    && (!lastSuccess || Date.parse(lastSuccess.finishedAt) < Date.parse(lastExpired.requestedAt)));
  if (!missed) return null;
  return `O servidor não respondeu ao pedido de backup de ${formatTime(lastExpired.requestedAt, timeZone)}. Verifique se o agendador do servidor (orgao-db-backup-poll.timer) está ativo.`;
}

export function trackRequests(previous, { requests, targets }) {
  // Em um pedido de todos, um banco pode terminar vários ciclos antes dos demais.
  const tracking = requests.map((request) => previous.find(({ id }) => id === request.id) ?? {
    id: request.id,
    before: Object.fromEntries(targets.filter(({ target }) => covers(request, target))
      .map(({ target, lastRun }) => [target, lastRun?.finishedAt])),
  });
  const ended = previous.filter(({ id }) => !requests.some((request) => request.id === id));
  const results = targets.filter(({ target, lastRun }) => lastRun && ended.some(({ before }) =>
    Object.hasOwn(before, target) && before[target] !== lastRun.finishedAt))
    .map(({ label, lastRun }) => lastRun.status === RUN_SUCCESS
      ? { type: "success", message: `Backup do ${label} concluído` }
      : { type: "error", message: `Backup do ${label} falhou` });
  return { tracking, results };
}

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

export function formatTime(value, timeZone) {
  return new Date(value).toLocaleTimeString("pt-BR", { timeZone, hour: "2-digit", minute: "2-digit" });
}

export function formatFinishedAt(value, timeZone) {
  const day = new Date(value).toLocaleDateString("pt-BR", { timeZone, day: "2-digit", month: "2-digit" });
  return `${day} ${formatTime(value, timeZone)}`;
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
