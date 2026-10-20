import { prisma } from "../config/prisma.js";

// Módulos de setor. "GTI" é o sistema original; qualquer outro código é um módulo próprio (ASCOM...).
export const GTI_SECTOR = "GTI";

// Papel que o técnico de um módulo de setor assume em TODO o sistema (token, /auth/me, req.user).
// No banco ele continua sendo TECHNICIAN ("tag" do setor, sem poderes de admin), mas como nenhuma
// rota ou tela da GTI conhece esse papel, ele fica fora delas sem precisar de um filtro por rota.
export const SECTOR_STAFF_ROLE = "SECTOR_STAFF";

export function effectiveRole({ role, sector }) {
  return role === "TECHNICIAN" && sector && sector !== GTI_SECTOR ? SECTOR_STAFF_ROLE : role;
}

// Equipe da GTI para consultas ao banco: admins + técnicos que não são de outro módulo.
// Use onde antes se filtrava `role: { in: ["TECHNICIAN", "ADMIN"] }`.
export const GTI_STAFF_WHERE = {
  OR: [{ role: "ADMIN" }, { role: "TECHNICIAN", sector: GTI_SECTOR }],
};

export const GTI_TECHNICIAN_WHERE = { role: "TECHNICIAN", sector: GTI_SECTOR };

// Equipe ativa de um módulo (consulta em User)
export const sectorMemberWhere = (code) => ({ active: true, sectorMemberships: { some: { sectorCode: code } } });

// `req.user.sectors` (preenchido em authRequired) traz os módulos de que o usuário é membro; a lotação
// num módulo também conta, para o técnico lotado nunca ficar de fora por falta do vínculo.
export function isSectorMember(user, code) {
  if (!user) return false;
  return (user.sectors ?? []).includes(code) || (user.role === SECTOR_STAFF_ROLE && user.sector === code);
}

// Gestor = quem edita a configuração do módulo: o ADMIN da GTI ou um chefe do departamento dono do
// módulo. Módulo ainda sem departamento é gerido pela própria equipe (como antes de existir o vínculo).
export async function isSectorManager(user, sector) {
  if (!user) return false;
  if (user.role === "ADMIN") return true;
  if (!sector.departmentId) return isSectorMember(user, sector.code);
  const chief = await prisma.departmentChief.findFirst({
    where: { userId: user.id, departmentId: sector.departmentId, user: { active: true, role: "CHEFE_SETOR" } },
    select: { id: true },
  });
  return !!chief;
}

// member: atende (age nas solicitações) · manager: edita a configuração · canSeeAll: lê todas as
// solicitações (equipe, gestor e ADMIN da GTI em supervisão)
export async function sectorAccess(user, sector) {
  const member = isSectorMember(user, sector.code);
  const manager = await isSectorManager(user, sector);
  return { member, manager, canSeeAll: member || manager || user?.role === "ADMIN" };
}
