import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { searchTerm, sqlContains } from "../utils/search.js";

const SEARCH_COLUMNS = ["actorName", "action", "targetType", "details", "ip", "metadata"];

// A busca é em SQL cru porque o Prisma não procura texto dentro do JSON inteiro de `metadata`
async function searchAuditLogs({ q, action, actorId, cursor, take }) {
  const conditions = [sqlContains(SEARCH_COLUMNS.map((c) => (c === "metadata" ? "CAST(metadata AS CHAR)" : c)), q)];
  if (action)  conditions.push(Prisma.sql`action = ${action}`);
  if (actorId) conditions.push(Prisma.sql`actorId = ${Number(actorId)}`);
  const where = Prisma.join(conditions, " AND ");

  // Cursor = id do último registro da página anterior, na mesma ordem (data, id)
  const after = cursor
    ? Prisma.sql`AND (createdAt, id) < (SELECT createdAt, id FROM AuditLog WHERE id = ${Number(cursor)})`
    : Prisma.empty;

  const [found, [{ total }]] = await Promise.all([
    prisma.$queryRaw`SELECT id FROM AuditLog WHERE ${where} ${after} ORDER BY createdAt DESC, id DESC LIMIT ${take + 1}`,
    prisma.$queryRaw`SELECT COUNT(*) AS total FROM AuditLog WHERE ${where}`,
  ]);
  const rows = await prisma.auditLog.findMany({
    where: { id: { in: found.map((r) => r.id) } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return { rows, total: Number(total) };
}

export async function listAuditLogs(req, res) {
  const { limit = 100, cursor, action, actorId } = req.query;
  const where = {};
  if (action)  where.action  = action;
  if (actorId) where.actorId = Number(actorId);

  const take = Math.min(Number(limit), 200);
  const page = (rows) => {
    const hasMore = rows.length > take;
    const logs    = hasMore ? rows.slice(0, take) : rows;
    return { logs, nextCursor: hasMore ? logs[logs.length - 1].id : null };
  };

  const q = searchTerm(req.query.q);
  if (q) {
    const { rows, total } = await searchAuditLogs({ q, action, actorId, cursor, take });
    return res.json({ ...page(rows), total });
  }

  const cursorClause = cursor ? { cursor: { id: Number(cursor) }, skip: 1 } : {};

  const rows = await prisma.auditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: take + 1,
    ...cursorClause,
  });

  res.json(page(rows));
}

export async function createAuditLog(prismaClient, { actorId, actorName, action, targetType, targetId, details, ip, metadata }) {
  return prismaClient.auditLog.create({
    data: {
      actorId: actorId || null, actorName, action, targetType,
      targetId: targetId ? String(targetId) : null, details: details || null,
      ip: ip || null, metadata: metadata ?? undefined,
    },
  });
}
