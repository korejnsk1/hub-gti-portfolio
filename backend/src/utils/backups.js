export const BACKUP_TARGETS = [
  { target: "hub-gti", label: "HUB GTi" },
  { target: "orgao-rh", label: "ORGAO RH" },
  { target: "pitrig", label: "PITRIG" },
];
export const BACKUP_SCHEDULE = { time: "18:00", timezone: "America/Manaus", lateAfterHours: 26 };

const HOUR_MS = 3600000;
export const DAY_MS = 24 * HOUR_MS;
export const BACKUP_DAYS = 30;
const calendar = new Intl.DateTimeFormat("sv-SE", { timeZone: BACKUP_SCHEDULE.timezone });

function stateOf(last, now) {
  if (!last) return "never";
  if (last.status === "FAILED") return "failed";
  if (now - last.finishedAt > BACKUP_SCHEDULE.lateAfterHours * HOUR_MS) return "late";
  return "ok";
}

function details({ finishedAt, sizeBytes, durationSec, fileName, forced }) {
  return { finishedAt, sizeBytes: sizeBytes == null ? null : Number(sizeBytes), durationSec, fileName, forced: Boolean(forced) };
}

export function summarizeBackups(runs, now, { days = BACKUP_DAYS } = {}) {
  const nowMs = new Date(now).getTime();
  const dates = Array.from({ length: days }, (_, i) => calendar.format(nowMs - (days - 1 - i) * DAY_MS));
  const groups = new Map(BACKUP_TARGETS.map(({ target, label }) => [target, { label, byDay: new Map() }]));

  // Do mais recente para o mais antigo, com o id desempatando envios no mesmo instante.
  const ordered = runs
    .map(run => ({ ...run, finishedAt: new Date(run.finishedAt) }))
    .sort((a, b) => b.finishedAt - a.finishedAt || b.id - a.id);
  for (const run of ordered) {
    const { target, label, status, startedAt, message, host } = run;
    if (!groups.has(target)) groups.set(target, { label, byDay: new Map() });
    const group = groups.get(target);
    const date = calendar.format(run.finishedAt);
    const info = details(run);
    group.lastRun ??= { status, startedAt, ...info, message, host };
    if (status === "SUCCESS") group.lastSuccess ??= info;
    if (!group.byDay.has(date)) group.byDay.set(date, { status, sizeBytes: info.sizeBytes, forced: info.forced });
  }

  return Array.from(groups, ([target, { label, lastRun = null, lastSuccess = null, byDay }]) => ({
    target, label, state: stateOf(lastRun, nowMs), lastRun, lastSuccess,
    days: dates.map(date => ({ date, ...(byDay.get(date) ?? { status: null, sizeBytes: null }) })),
  }));
}
