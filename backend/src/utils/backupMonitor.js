import { BACKUP_DAYS, BACKUP_SCHEDULE, DAY_MS, summarizeBackups } from "./backups.js";
import { listBackupRuns, saveBackupRun } from "./backupRuns.js";
import { hostsEnabled } from "./hostsModule.js";

const RETENTION_DAYS = 120;
const HISTORY_DAYS = BACKUP_DAYS + 1;

export function recordBackup(data) {
  return saveBackupRun(data, new Date(Date.now() - RETENTION_DAYS * DAY_MS));
}

export async function backupOverview() {
  if (!(await hostsEnabled())) return null;
  const now = new Date();
  const runs = await listBackupRuns(new Date(now - HISTORY_DAYS * DAY_MS));
  return { schedule: BACKUP_SCHEDULE, generatedAt: now.toISOString(), targets: summarizeBackups(runs, now) };
}
