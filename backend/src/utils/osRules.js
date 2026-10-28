import { prisma } from "../config/prisma.js";

// Regras de OS ligadas/desligadas em Configurações › Sistema (tabela ConfigFlag). Sem linha no banco = desligada:
// a versão nova sobe sem mudar nada até o ADMIN ligar.
export const OS_WORK_TIME_FLAG = "OS_WORK_TIME_ENABLED";
export const OS_REQUIRE_TEAM_FLAG = "OS_REQUIRE_TEAM";

export async function osRuleOn(key) {
  const row = await prisma.configFlag.findUnique({ where: { key } });
  return row?.value === "true";
}
