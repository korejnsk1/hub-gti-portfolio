import { createHash, timingSafeEqual } from "node:crypto";
import { BackupRunStatus } from "@prisma/client";
import { z } from "zod";
import { hostsDisabled } from "../utils/hostsModule.js";
import { backupOverview, recordBackup } from "../utils/backupMonitor.js";

const MAX_INT = 2147483647;
const timestamp = z.string().datetime({ offset: true }).pipe(z.coerce.date());
const reportSchema = z.object({
  target: z.string().regex(/^[a-z0-9-]{1,40}$/),
  label: z.string().trim().min(1).max(80),
  status: z.nativeEnum(BackupRunStatus),
  startedAt: timestamp,
  finishedAt: timestamp,
  sizeBytes: z.number().int().nonnegative().safe().transform(n => BigInt(n)).nullish(),
  durationSec: z.number().int().nonnegative().max(MAX_INT).nullish(),
  fileName: z.string().max(160).nullish(),
  message: z.string().max(2000).nullish(),
  host: z.string().max(80).nullish(),
});

const digest = (token) => createHash("sha256").update(token).digest();

// POST /monitoring/backups/report — o servidor envia mesmo com a tela desligada.
export async function reportBackup(req, res) {
  const expected = process.env.BACKUP_REPORT_TOKEN;
  if (!expected) return res.status(503).json({ error: "Recebimento de backups desligado", code: "BACKUP_REPORT_DISABLED" });
  const token = /^Bearer (\S+)$/i.exec(req.get("Authorization") ?? "")?.[1];
  if (!token || !timingSafeEqual(digest(token), digest(expected))) {
    return res.status(401).json({ error: "Token de backup ausente ou inválido" });
  }

  const parsed = reportSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Relatório de backup inválido" });
  const created = await recordBackup(parsed.data);
  res.status(201).json(created);
}

// GET /monitoring/backups
export async function getBackups(req, res) {
  const overview = await backupOverview();
  if (!overview) return hostsDisabled(res);
  res.json(overview);
}
