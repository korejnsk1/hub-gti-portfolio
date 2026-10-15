import { prisma } from "../config/prisma.js";
import { STATUS } from "../utils/ticketStateMachine.js";
import { notifyUsers } from "../utils/notifications.js";
import { approverRecipients } from "../utils/notificationRecipients.js";

const TIMEOUT_MS         = 24 * 60 * 60 * 1000;
const CHECK_INTERVAL_MS  = 15 * 60 * 1000;

const AUTO_CANCEL_MESSAGE =
  "Chamado cancelado automaticamente — não houve aprovação do Chefe de Setor responsável dentro do prazo de 24 horas.";

export async function checkExpiredApprovals(io) {
  const cutoff = new Date(Date.now() - TIMEOUT_MS);

  const tickets = await prisma.ticket.findMany({
    where: {
      approvalStatus: "PENDING",
      status:         { notIn: [STATUS.CANCELADO, STATUS.COMPLETED] },
      openedAt:       { lt: cutoff },
    },
    include: { approvals: true },
  });

  for (const ticket of tickets) {
    const pendingApprovals = ticket.approvals.filter((a) => a.status === "PENDING");
    if (pendingApprovals.length === 0) continue;

    const chiefIdSets = await Promise.all(
      pendingApprovals.map((a) => approverRecipients(a.chefDeptId, a.isGtiApproval)),
    );
    const chiefIds = [...new Set(chiefIdSets.flat())];

    await prisma.$transaction([
      prisma.ticketApproval.updateMany({
        where: { ticketId: ticket.id, status: "PENDING" },
        data:  { status: "EXPIRED", decidedAt: new Date() },
      }),
      prisma.ticket.update({
        where: { id: ticket.id },
        data: {
          status:         STATUS.CANCELADO,
          approvalStatus: "REJECTED",
          completionNote: AUTO_CANCEL_MESSAGE,
          history: {
            create: {
              fromStatus:   ticket.status,
              toStatus:     STATUS.CANCELADO,
              actorId:      null,
              internalNote: AUTO_CANCEL_MESSAGE,
            },
          },
        },
      }),
    ]);

    io?.emit("ticket:updated", { id: ticket.id });
    io?.emit("ticket:approval", { ticketId: ticket.id, approvalStatus: "REJECTED" });

    notifyUsers(io, chiefIds, {
      type: "approval",
      title: `Chamado ${ticket.ticketNumber} cancelado`,
      body: "O prazo de 24h para aprovação expirou e o chamado foi cancelado automaticamente.",
      href: "/painel",
      tag: `ticket-${ticket.id}-approval-expired`,
    }).catch(() => {});
  }

  return tickets.length;
}

export function startApprovalTimeoutJob(io) {
  checkExpiredApprovals(io).catch((err) => console.error("Erro ao verificar aprovações expiradas:", err));
  setInterval(() => {
    checkExpiredApprovals(io).catch((err) => console.error("Erro ao verificar aprovações expiradas:", err));
  }, CHECK_INTERVAL_MS);
}
