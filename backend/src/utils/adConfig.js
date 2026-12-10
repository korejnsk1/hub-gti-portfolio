import { prisma } from "../config/prisma.js";

// Configuração do Gerenciamento AD (Configurações › Sistema › Zabbix / AD). Nenhuma senha fica aqui:
// cada administrador entra com a própria conta do AD na aba de Hosts, e a senha não é guardada.
// Modos: "mock" (diretório de exemplo no navegador) e "ldaps" (login e listagem de usuários no AD, utils/adSessions.js).

const KEYS = {
  mode: "AD_MODE", server: "AD_SERVER", baseDn: "AD_BASE_DN", netbios: "AD_NETBIOS", upnSuffix: "AD_UPN_SUFFIX",
  usersOu: "AD_USERS_OU", groupsOu: "AD_GROUPS_OU", verifyTls: "AD_VERIFY_TLS", idleMin: "AD_IDLE_MIN", caCert: "AD_CA_CERT", serverIp: "AD_SERVER_IP",
};

export const AD_MODES = ["mock", "ldaps"];
export const AD_IDLE_OPTIONS = [5, 10, 15, 30, 60];
export const AD_DEFAULTS = {
  mode: "mock",
  server: "ldaps://dc01.orgao.local:636",
  baseDn: "DC=orgao,DC=local",
  netbios: "ORGAO",
  upnSuffix: "orgao.local",
  usersOu: "OU=Usuarios,DC=orgao,DC=local",
  groupsOu: "OU=Grupos,DC=orgao,DC=local",
  verifyTls: true,
  idleMin: 15,
  caCert: "",
  serverIp: "",
};

export async function getAdConfig() {
  const rows = await prisma.configFlag.findMany({ where: { key: { in: Object.values(KEYS) } } });
  const db = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const idle = Number(db[KEYS.idleMin]);
  return {
    mode: AD_MODES.includes(db[KEYS.mode]) ? db[KEYS.mode] : AD_DEFAULTS.mode,
    server: db[KEYS.server] || AD_DEFAULTS.server,
    baseDn: db[KEYS.baseDn] || AD_DEFAULTS.baseDn,
    netbios: db[KEYS.netbios] || AD_DEFAULTS.netbios,
    upnSuffix: db[KEYS.upnSuffix] || AD_DEFAULTS.upnSuffix,
    usersOu: db[KEYS.usersOu] || AD_DEFAULTS.usersOu,
    groupsOu: db[KEYS.groupsOu] || AD_DEFAULTS.groupsOu,
    verifyTls: db[KEYS.verifyTls] === undefined ? AD_DEFAULTS.verifyTls : db[KEYS.verifyTls] === "true",
    idleMin: AD_IDLE_OPTIONS.includes(idle) ? idle : AD_DEFAULTS.idleMin,
    caCert: db[KEYS.caCert] ?? AD_DEFAULTS.caCert,
    serverIp: db[KEYS.serverIp] ?? AD_DEFAULTS.serverIp,
  };
}

export async function saveAdConfig(patch) {
  const entries = Object.entries(patch)
    .filter(([k, v]) => KEYS[k] && v !== undefined)
    .map(([k, v]) => [KEYS[k], String(v)]);
  await prisma.$transaction(entries.map(([key, value]) => prisma.configFlag.upsert({ where: { key }, update: { value }, create: { key, value } })));
}

export const AD_FIELD_LABEL = {
  mode: "modo", server: "servidor", baseDn: "base DN", netbios: "domínio NetBIOS", upnSuffix: "sufixo UPN",
  usersOu: "OU de usuários", groupsOu: "OU de grupos", verifyTls: "conferir certificado", idleMin: "sessão sem uso", caCert: "certificado da CA", serverIp: "IP do controlador",
};

// Quem pode entrar no Gerenciamento AD: ids de usuários do HUB, escolhidos pelos administradores em
// Sistema › Zabbix / AD. Lista vazia = ninguém entra (fechado por padrão).
export const AD_ACCESS_KEY = "AD_ALLOWED_USERS";

export function parseAllowedIds(value) {
  try {
    const list = JSON.parse(value ?? "[]");
    return Array.isArray(list) ? [...new Set(list.map(Number).filter((n) => Number.isInteger(n) && n > 0))] : [];
  } catch {
    return [];
  }
}

export async function getAdAllowedIds() {
  const row = await prisma.configFlag.findUnique({ where: { key: AD_ACCESS_KEY } });
  return parseAllowedIds(row?.value);
}

export async function saveAdAllowedIds(ids) {
  const value = JSON.stringify([...new Set(ids)].sort((a, b) => a - b));
  await prisma.configFlag.upsert({ where: { key: AD_ACCESS_KEY }, update: { value }, create: { key: AD_ACCESS_KEY, value } });
}
