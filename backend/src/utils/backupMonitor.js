import { BACKUP_DAYS, BACKUP_SCHEDULE, DAY_MS, summarizeBackups } from "./backups.js";
import { listBackupRuns, saveBackupRun } from "./backupRuns.js";
import { claimRequest, enqueueRequest, expireRequests, finishRequest, listRequests } from "./backupRequests.js";
import { hostsEnabled } from "./hostsModule.js";

const RETENTION_DAYS = 120;
const HISTORY_DAYS = BACKUP_DAYS + 1;
const MINUTE_MS = 60000;
const PENDING_TIMEOUT = 10 * MINUTE_MS;
const RUNNING_TIMEOUT = 40 * MINUTE_MS;

function deadlines(now) {
  return { now, pendingBefore: new Date(now - PENDING_TIMEOUT), runningBefore: new Date(now - RUNNING_TIMEOUT) };
}

export function requestBackup(target, actor) {
  return enqueueRequest(target, actor, deadlines(new Date()));
}

export async function nextBackup() {
  await expireRequests(deadlines(new Date()));
  return claimRequest();
}

export function completeBackup(id, ok) {
  return finishRequest(id, ok);
}

export function recordBackup(data) {
  return saveBackupRun(data, new Date(Date.now() - RETENTION_DAYS * DAY_MS));
}

export async function backupOverview() {
  if (!(await hostsEnabled())) return null;
  const now = new Date();
  await expireRequests(deadlines(now));
  const [runs, queue] = await Promise.all([
    listBackupRuns(new Date(now - HISTORY_DAYS * DAY_MS)),
    listRequests(new Date(now - DAY_MS)),
  ]);
  return { schedule: BACKUP_SCHEDULE, generatedAt: now.toISOString(), targets: summarizeBackups(runs, now), ...queue };
}
