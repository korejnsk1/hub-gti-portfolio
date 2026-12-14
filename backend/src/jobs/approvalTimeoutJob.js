import { prisma } from "../config/prisma.js";
import { emitTicket } from "../utils/socketRooms.js";
import { STATUS } from "../utils/ticketStateMachine.js";
import { notifyUsers } from "../utils/notifications.js";
import { approverRecipients } from "../utils/notificationRecipients.js";

const TIMEOUT_MS         = 24 * 60 * 60 * 1000;
const CHECK_INTERVAL_MS  = 15 * 60 * 1000;
const PENDING = "PENDING";

const AUTO_CANCEL_MESSAGE =
  "Chamado cancelado automaticamente — não houve aprovação do Chefe de Setor responsável dentro do prazo de 24 horas.";

export async function checkExpiredApprovals(io) {
  const cutoff = new Date(Date.now() - TIMEOUT_MS);
  const expiredPending = { approvalStatus: PENDING, openedAt: { lt: cutoff } };

  const tickets = await prisma.ticket.findMany({
    where: { ...expiredPending, status: { notIn: [STATUS.CANCELADO, STATUS.COMPLETED] } },
    include: { approvals: true },
  });

  let cancelled = 0;
  for (const ticket of tickets) {
    const pendingApprovals = ticket.approvals.filter((a) => a.status === PENDING);
    if (pendingApprovals.length === 0) continue;

    const chiefIdSets = await Promise.all(
      pendingApprovals.map((a) => approverRecipients(a.chefDeptId, a.isGtiApproval)),
    );
    const chiefIds = [...new Set(chiefIdSets.flat())];

    const didCancel = await prisma.$transaction(async (tx) => {
      const { count } = await tx.ticket.updateMany({
        where: {
          id: ticket.id, status: ticket.status, ...expiredPending,
          // A decisão do chefe é gravada antes do status geral do chamado.
          approvals: { some: { status: PENDING } },
        },
        data: {
          status:         STATUS.CANCELADO,
          approvalStatus: "REJECTED",
          completionNote: AUTO_CANCEL_MESSAGE,
        },
      });
      if (count === 0) return false;

      await tx.ticketApproval.updateMany({
        where: { ticketId: ticket.id, status: PENDING },
        data:  { status: "EXPIRED", decidedAt: new Date() },
      });
      await tx.ticketHistory.create({
        data: {
          ticketId:     ticket.id,
          fromStatus:   ticket.status,
          toStatus:     STATUS.CANCELADO,
          actorId:      null,
          internalNote: AUTO_CANCEL_MESSAGE,
        },
      });
      return true;
    });
    if (!didCancel) continue;

    cancelled++;
    await emitTicket(io, "ticket:updated", { id: ticket.id });
    await notifyUsers(io, chiefIds, {
      type: "approval",
      title: `Chamado ${ticket.ticketNumber} cancelado`,
      body: "O prazo de 24h para aprovação expirou e o chamado foi cancelado automaticamente.",
      href: "/painel",
      tag: `ticket-${ticket.id}-approval-expired`,
    });
  }

  return cancelled;
}

export function startApprovalTimeoutJob(io) {
  checkExpiredApprovals(io).catch((err) => console.error("Erro ao verificar aprovações expiradas:", err));
  setInterval(() => {
    checkExpiredApprovals(io).catch((err) => console.error("Erro ao verificar aprovações expiradas:", err));
  }, CHECK_INTERVAL_MS);
}
