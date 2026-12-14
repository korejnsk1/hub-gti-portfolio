import { createHash, timingSafeEqual } from "node:crypto";
import { BackupRunStatus } from "@prisma/client";
import { z } from "zod";
import { hostsDisabled } from "../utils/hostsModule.js";
import { clientIp } from "../utils/clientIp.js";
import { BACKUP_TARGETS } from "../utils/backups.js";
import { backupOverview, completeBackup, nextBackup, recordBackup, requestBackup } from "../utils/backupMonitor.js";

const MAX_INT = 2147483647;
const requestId = z.number().int().positive().max(MAX_INT);
const runSchema = z.object({ target: z.enum(BACKUP_TARGETS.map(item => item.target)).nullish() }).strict();
const doneSchema = z.object({
  id: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(requestId),
  ok: z.boolean(),
});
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
  forced: z.boolean().optional(),
  requestId: requestId.optional(),
});

const digest = (token) => createHash("sha256").update(token).digest();

// O servidor continua consultando e enviando resultados mesmo com a tela desligada.
export function requireBackupToken(req, res, next) {
  const expected = process.env.BACKUP_REPORT_TOKEN;
  if (!expected) return res.status(503).json({ error: "Recebimento de backups desligado", code: "BACKUP_REPORT_DISABLED" });
  const token = /^Bearer (\S+)$/i.exec(req.get("Authorization") ?? "")?.[1];
  if (!token || !timingSafeEqual(digest(token), digest(expected))) {
    return res.status(401).json({ error: "Token de backup ausente ou inválido" });
  }

  next();
}

export async function runBackup(req, res) {
  const parsed = runSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Destino de backup inválido" });
  const result = await requestBackup(parsed.data.target ?? null, {
    actorId: req.user.id, actorName: req.user.name, ip: clientIp(req),
  });
  if (!result) return hostsDisabled(res);
  res.status(result.existing ? 200 : 202).json(result);
}

export async function claimBackup(req, res) {
  const request = await nextBackup();
  if (!request) return res.status(204).end();
  res.json(request);
}

export async function finishBackup(req, res) {
  const parsed = doneSchema.safeParse({ id: req.params.id, ok: req.body.ok });
  if (!parsed.success) return res.status(400).json({ error: "Conclusão de backup inválida" });
  const result = await completeBackup(parsed.data.id, parsed.data.ok);
  if (!result) return res.status(404).json({ error: "Solicitação de backup não encontrada" });
  if (!result.ok) return res.status(409).json({ error: "O backup não está em execução" });
  res.json(result);
}

export async function reportBackup(req, res) {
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
