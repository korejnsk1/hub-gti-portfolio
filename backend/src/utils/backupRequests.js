import { BackupRequestStatus } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { createAuditLog } from "../controllers/auditController.js";
import { hostsEnabled } from "./hostsModule.js";

const { PENDING, RUNNING, DONE, FAILED, EXPIRED } = BackupRequestStatus;
const ACTIVE = [PENDING, RUNNING];
const OLDEST_FIRST = [{ requestedAt: "asc" }, { id: "asc" }];
const CLAIM_ATTEMPTS = 2;
const REQUEST_FIELDS = {
  id: true, target: true, status: true, requestedAt: true, claimedAt: true,
  requestedBy: { select: { id: true, name: true } },
};

export function expireRequests({ now, pendingBefore, runningBefore }, db = prisma) {
  return db.backupRequest.updateMany({
    where: { OR: [
      { status: PENDING, requestedAt: { lt: pendingBefore } },
      { status: RUNNING, claimedAt: { lt: runningBefore } },
    ] },
    data: { status: EXPIRED, finishedAt: now },
  });
}

export function enqueueRequest(target, actor, deadlines) {
  return prisma.$transaction(async tx => {
    // A linha do módulo serializa os cliques mesmo quando a fila está vazia.
    if (!(await hostsEnabled({ lockIn: tx }))) return null;
    await expireRequests(deadlines, tx);
    const existing = await tx.backupRequest.findFirst({
      where: { status: { in: ACTIVE }, OR: [{ target }, { target: null }] },
      orderBy: OLDEST_FIRST, select: REQUEST_FIELDS,
    });
    if (existing) return { request: existing, existing: true };

    const request = await tx.backupRequest.create({
      data: { target, requestedById: actor.actorId }, select: REQUEST_FIELDS,
    });
    await createAuditLog(tx, {
      ...actor, action: "BACKUP_REQUEST", targetType: "BackupRequest", targetId: request.id,
      details: `Backup solicitado para ${target ?? "todos os destinos"}`,
    });
    return { request, existing: false };
  });
}

export async function claimRequest() {
  for (let attempt = 0; attempt < CLAIM_ATTEMPTS; attempt++) {
    const request = await prisma.backupRequest.findFirst({
      where: { status: PENDING }, orderBy: OLDEST_FIRST, select: { id: true, target: true },
    });
    if (!request) return null;
    const { count } = await prisma.backupRequest.updateMany({
      where: { id: request.id, status: PENDING },
      data: { status: RUNNING, claimedAt: new Date() },
    });
    if (count) return request;
  }
  return null;
}

export async function finishRequest(id, ok) {
  const { count } = await prisma.backupRequest.updateMany({
    where: { id, status: RUNNING }, data: { status: ok ? DONE : FAILED, finishedAt: new Date() },
  });
  if (count) return { ok: true };
  const found = await prisma.backupRequest.findUnique({ where: { id }, select: { id: true } });
  return found ? { ok: false } : null;
}

export async function listRequests(since) {
  const [requests, lastExpired] = await prisma.$transaction([
    prisma.backupRequest.findMany({
      where: { status: { in: ACTIVE } }, orderBy: OLDEST_FIRST, select: REQUEST_FIELDS,
    }),
    prisma.backupRequest.findFirst({
      where: { status: EXPIRED, finishedAt: { gte: since } },
      orderBy: [{ finishedAt: "desc" }, { id: "desc" }], select: REQUEST_FIELDS,
    }),
  ]);
  return { requests, lastExpired };
}
