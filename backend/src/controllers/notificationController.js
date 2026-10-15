import { prisma } from "../config/prisma.js";
import { formatNotification } from "../utils/notifications.js";

// Central de notificações do usuário logado (o sino).

const PAGE = 30;

// GET /notifications?limit=&before=<id> — mais recentes primeiro; `before` pagina por id
export async function listNotifications(req, res) {
  const limit = Math.min(Math.max(Number(req.query.limit) || PAGE, 1), 100);
  const before = Number(req.query.before) || null;
  const where = { userId: req.user.id, ...(before ? { id: { lt: before } } : {}) };

  const [rows, unread] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit + 1 }),
    prisma.notification.count({ where: { userId: req.user.id, readAt: null } }),
  ]);
  const hasMore = rows.length > limit;
  res.json({ items: rows.slice(0, limit).map((n) => formatNotification(n, false)), unread, hasMore });
}

// POST /notifications/read  { ids?: number[], href?: string, all?: true } — marca como lidas
export async function markRead(req, res) {
  const { ids, href, all } = req.body || {};
  const where = { userId: req.user.id, readAt: null };
  if (all === true) {
    // todas
  } else if (Array.isArray(ids) && ids.length > 0) {
    where.id = { in: ids.map(Number).filter(Number.isInteger) };
  } else if (typeof href === "string" && href) {
    where.href = href;
  } else {
    return res.status(400).json({ error: "Informe ids, href ou all" });
  }
  const { count } = await prisma.notification.updateMany({ where, data: { readAt: new Date() } });
  const unread = await prisma.notification.count({ where: { userId: req.user.id, readAt: null } });
  res.json({ marked: count, unread });
}

// DELETE /notifications/:id — remove um aviso do histórico
export async function deleteNotification(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: "ID inválido" });
  await prisma.notification.deleteMany({ where: { id, userId: req.user.id } });
  const unread = await prisma.notification.count({ where: { userId: req.user.id, readAt: null } });
  res.json({ ok: true, unread });
}

// DELETE /notifications — limpa os já lidos
export async function clearRead(req, res) {
  await prisma.notification.deleteMany({ where: { userId: req.user.id, readAt: { not: null } } });
  res.json({ ok: true });
}
