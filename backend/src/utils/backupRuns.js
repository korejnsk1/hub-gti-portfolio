import { prisma } from "../config/prisma.js";

export async function saveBackupRun(data, cutoff) {
  const [created] = await prisma.$transaction([
    prisma.backupRun.create({ data, select: { id: true } }),
    prisma.backupRun.deleteMany({ where: { finishedAt: { lt: cutoff } } }),
  ]);
  return created;
}

export async function listBackupRuns(since) {
  // O último sucesso pode estar fora do calendário mesmo quando há falhas recentes.
  return prisma.$queryRaw`
    SELECT id, target, label, status, startedAt, finishedAt, sizeBytes, durationSec, fileName, message, host, forced
    FROM (
      SELECT BackupRun.*,
        ROW_NUMBER() OVER (PARTITION BY target ORDER BY finishedAt DESC, id DESC) AS posTarget,
        ROW_NUMBER() OVER (PARTITION BY target, status ORDER BY finishedAt DESC, id DESC) AS posStatus
      FROM BackupRun
    ) AS runs
    WHERE finishedAt >= ${since} OR posTarget = 1 OR (status = 'SUCCESS' AND posStatus = 1)
  `;
}
