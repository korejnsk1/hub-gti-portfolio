import { prisma } from "../config/prisma.js";
import { isSectorManager, sectorMemberWhere } from "./sector.js";

// Aprovação das solicitações dos módulos (configurada por subcategoria):
//  · etapa 1 — chefe do departamento de quem pede (aprovação simples);
//  · etapa 2 — gestor do módulo (só na aprovação dupla), depois da etapa 1.
// Quem pede e já é o aprovador daquela etapa aprova sozinho; departamento sem chefe pula a etapa 1.

export const STAGE_REQUESTER_CHIEF = 1;
export const STAGE_MODULE_MANAGER = 2;

const chiefWhere = (departmentId) => ({
  chiefDepartments: { some: { departmentId } }, role: "CHEFE_SETOR", active: true,
});

const isChiefOf = async (userId, departmentId) =>
  !!departmentId && !!(await prisma.user.findFirst({ where: { id: userId, ...chiefWhere(departmentId) }, select: { id: true } }));

// Etapas com que a solicitação nasce e o status geral
export async function buildApprovals(sector, type, requester) {
  if (!type.requiresApproval) return { approvalStatus: "NOT_REQUIRED", approvals: [] };
  const now = new Date();
  const approvals = [];

  const deptId = requester.departmentId ?? null;
  const hasChief = deptId ? (await prisma.user.count({ where: chiefWhere(deptId) })) > 0 : false;
  if (!hasChief) {
    approvals.push({ stage: STAGE_REQUESTER_CHIEF, departmentId: deptId, status: "SKIPPED", note: "Departamento de quem pediu sem chefe cadastrado", decidedAt: now });
  } else if (await isChiefOf(requester.id, deptId)) {
    approvals.push({ stage: STAGE_REQUESTER_CHIEF, departmentId: deptId, status: "APPROVED", note: "Aprovação automática: quem pediu é o chefe do departamento", decidedById: requester.id, decidedAt: now });
  } else {
    approvals.push({ stage: STAGE_REQUESTER_CHIEF, departmentId: deptId, status: "PENDING" });
  }

  if (type.dualApproval) {
    const self = await isSectorManager({ id: requester.id, role: requester.role, sector: requester.sector, sectors: requester.sectors }, sector);
    approvals.push(self
      ? { stage: STAGE_MODULE_MANAGER, status: "APPROVED", note: "Aprovação automática: quem pediu é gestor do módulo", decidedById: requester.id, decidedAt: now }
      : { stage: STAGE_MODULE_MANAGER, status: "PENDING" });
  }

  return { approvalStatus: approvals.some((a) => a.status === "PENDING") ? "PENDING" : "APPROVED", approvals };
}

// Etapa que espera decisão agora (a primeira pendente)
export const currentApproval = (approvals) =>
  [...approvals].sort((a, b) => a.stage - b.stage).find((a) => a.status === "PENDING") ?? null;

export async function canDecide(user, sector, approval) {
  if (!approval || approval.status !== "PENDING") return false;
  if (user.role === "ADMIN") return true;
  if (approval.stage === STAGE_REQUESTER_CHIEF) return isChiefOf(user.id, approval.departmentId);
  return isSectorManager(user, sector);
}

// Quem é avisado de que uma etapa espera decisão. Sem ninguém (ex.: módulo sem departamento e sem
// equipe), os administradores.
export async function approverIds(sector, approval) {
  let users = [];
  if (approval.stage === STAGE_REQUESTER_CHIEF && approval.departmentId) {
    users = await prisma.user.findMany({ where: chiefWhere(approval.departmentId), select: { id: true } });
  } else if (approval.stage === STAGE_MODULE_MANAGER) {
    users = sector.departmentId
      ? await prisma.user.findMany({ where: chiefWhere(sector.departmentId), select: { id: true } })
      : await prisma.user.findMany({ where: sectorMemberWhere(sector.code), select: { id: true } });
  }
  if (users.length === 0) users = await prisma.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } });
  return users.map((u) => u.id);
}

export const approvalLabel = (approval, sector) => (approval.stage === STAGE_REQUESTER_CHIEF
  ? `Chefe de ${approval.department?.name ?? "quem pediu"}`
  : `Gestor do módulo ${sector.name}`);
