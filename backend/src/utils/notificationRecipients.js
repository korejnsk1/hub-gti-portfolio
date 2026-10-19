import { prisma } from "../config/prisma.js";
import { GTI_STAFF_WHERE } from "./sector.js";

// Quem deve ser avisado em cada situação (as mesmas regras que antes ficavam no navegador).

// Equipe técnica (técnicos e admins) de um chamado: técnico com núcleo só recebe os do seu núcleo.
export async function staffRecipients({ nucleoResponsavel = null, excludeId = null } = {}) {
  const staff = await prisma.user.findMany({
    where: { active: true, ...GTI_STAFF_WHERE },
    select: { id: true, role: true, nucleoResponsavel: true },
  });
  return staff
    .filter((u) => u.id !== excludeId)
    .filter((u) => !(u.role === "TECHNICIAN" && u.nucleoResponsavel && nucleoResponsavel && u.nucleoResponsavel !== nucleoResponsavel))
    .map((u) => u.id);
}

// Quem recebe a resposta do solicitante: o técnico que atende; sem técnico atribuído, a equipe do núcleo.
export async function ticketStaffRecipients(ticket, excludeId = null) {
  if (ticket.assignedTechId) return ticket.assignedTechId === excludeId ? [] : [ticket.assignedTechId];
  return staffRecipients({ nucleoResponsavel: ticket.nucleoResponsavel, excludeId });
}

// Chefes que decidem uma aprovação: o chefe GTI (aprovação GTI) ou os chefes do setor.
export async function approverRecipients(departmentId, isGtiApproval = false) {
  if (isGtiApproval) {
    const users = await prisma.user.findMany({ where: { isGtiChief: true, active: true }, select: { id: true } });
    return users.map((u) => u.id);
  }
  if (!departmentId) return [];
  const users = await prisma.user.findMany({
    where: {
      role: "CHEFE_SETOR",
      active: true,
      OR: [{ departmentId }, { chiefDepartments: { some: { departmentId } } }],
    },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

export async function adminRecipients() {
  const users = await prisma.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } });
  return users.map((u) => u.id);
}
