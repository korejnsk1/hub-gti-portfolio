import { prisma } from "../config/prisma.js";

// Módulo Hosts (mapa de computadores da rede, Zabbix e AD), ligado em Configurações › Sistema › Zabbix / AD.
// Sem linha no ConfigFlag = desligado.
export const HOSTS_ENABLED_FLAG = "HOSTS_ENABLED";

export async function hostsEnabled({ lockIn } = {}) {
  const flag = lockIn
    ? (await lockIn.$queryRaw`SELECT value FROM ConfigFlag WHERE \`key\` = ${HOSTS_ENABLED_FLAG} FOR UPDATE`)[0]
    : await prisma.configFlag.findUnique({ where: { key: HOSTS_ENABLED_FLAG } });
  return flag?.value === "true";
}

export const hostsDisabled = (res) => res.status(403).json({ error: "Módulo Monitoramento desligado", code: "HOSTS_DISABLED" });
