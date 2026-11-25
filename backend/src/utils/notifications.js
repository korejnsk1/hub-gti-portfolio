import { prisma } from "../config/prisma.js";
import { sendPushToUser } from "../controllers/pushController.js";

// Central de notificações. Um único caminho para tudo que avisa alguém: grava no histórico do
// usuário (o sino), empurra em tempo real para a sala dele (socket) e dispara o push do navegador.
// Os destinatários e as preferências do perfil são decididos AQUI, no servidor — o navegador só
// mostra o que recebe. Falha ao notificar nunca derruba a ação que gerou o aviso.

// tipo → coluna de preferência do usuário (Perfil → Receber notificações). Sem entrada: sempre avisa.
const PREF_BY_TYPE = {
  new_ticket: "notifyNewTickets",
  message: "notifyTicketMessages",
  status: "notifyTicketStatus",
  approval: "notifyApprovals",
  sla: "notifySla",
  password_reset: "notifyPasswordReset",
};

export function formatNotification(n, fresh = true) {
  return {
    id: n.id, type: n.type, title: n.title, body: n.body, href: n.href,
    count: n.count, readAt: n.readAt, createdAt: n.createdAt, fresh,
  };
}

// `dedupeKey`: se o usuário já tem um aviso NÃO lido com a mesma chave, ele é atualizado (contador
// +1, sobe para o topo) em vez de criar outro — 5 mensagens do mesmo chamado viram um aviso só.
export async function notifyUsers(io, userIds, { type, title, body = null, href = null, dedupeKey = null, tag }) {
  try {
    const ids = [...new Set((userIds ?? []).filter(Boolean).map(Number))];
    if (ids.length === 0) return;
    const pref = PREF_BY_TYPE[type];
    const users = await prisma.user.findMany({
      where: { id: { in: ids }, active: true },
      select: { id: true, ...(pref ? { [pref]: true } : {}) },
    });

    for (const user of users) {
      if (pref && user[pref] === false) continue;

      let row = null;
      let fresh = true;
      if (dedupeKey) {
        const existing = await prisma.notification.findFirst({ where: { userId: user.id, dedupeKey, readAt: null } });
        if (existing) {
          row = await prisma.notification.update({
            where: { id: existing.id },
            data: { count: { increment: 1 }, title, body, href, createdAt: new Date() },
          });
          fresh = false;
        }
      }
      if (!row) row = await prisma.notification.create({ data: { userId: user.id, type, title, body, href, dedupeKey } });

      io?.to(`user:${user.id}`).emit("notification:new", { ...formatNotification(row, fresh), tag: tag ?? `notification-${row.id}` });
      sendPushToUser(user.id, { title, body: body ?? "", tag: tag ?? `notification-${row.id}`, url: href ?? "/painel" }, pref).catch(() => {});
    }
  } catch (err) {
    console.error("Erro ao criar notificação:", err);
  }
}

export const notifyUser = (io, userId, payload) => notifyUsers(io, [userId], payload);
