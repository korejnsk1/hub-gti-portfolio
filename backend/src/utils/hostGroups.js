import { prisma } from "../config/prisma.js";

// Grupos do mapa de Hosts, gravados no banco e vinculados pelo hostname (em maiúsculas), o mesmo do Parqueamento

export const GROUP_COLORS = ["#3b82f6", "#8b5cf6", "#0ea5e9", "#14b8a6", "#16a34a", "#f59e0b", "#f97316", "#dc2626", "#ec4899", "#6b7280"];
export const GENERIC_PREFIX = "_GENERICO";
export const OTHERS_PREFIX = "_OUTROS";
const SPECIAL_NAME = { [GENERIC_PREFIX]: "Nome genérico", [OTHERS_PREFIX]: "Outros" };
// Nomes que o Windows dá sozinho: não dizem nada sobre o setor
const GENERIC = new Set(["DESKTOP", "LAPTOP", "WIN", "PC", "USER", "USUARIO"]);

// Prefixos de local: depois deles vem o setor (ORG-ASCOM009 = sede, setor ASCOM)
export const SITE_PREFIXES = new Set(["ORG"]);

export const normHost = (h) => String(h ?? "").trim().toUpperCase();

// Siglas dos hostnames que não batem com o nome do setor no HUB, mas são o mesmo setor. Só valem quando
// o setor de destino existe no HUB. Na dúvida (ex.: SECDH, ASECEX), a sigla fica como está.
export const SECTOR_ALIASES = {
  PROT: "Protocolo", RCP: "Recepção ORGAO",
  ASCOMM: "ASCOM", GTRANS: "GTRAN", GCONT: "GCON", GECCO: "GCCO", GELOG: "GLOG",
};

const fold = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// Setores do HUB (Department.name) → índice pela sigla/nome sem acento e sem espaço
export const departmentIndex = (names) => new Map((names ?? []).map((n) => [fold(n), n]));

export function resolveSector(code, index) {
  if (!index?.size || !code) return null;
  return index.get(fold(code)) ?? (SECTOR_ALIASES[code] ? index.get(fold(SECTOR_ALIASES[code])) ?? null : null);
}

// Grupo que o nome do computador indica (index = setores do HUB, opcional):
//   ORG-ASCOM009 → setor ASCOM (na sede, o setor vem depois do ORG); com o HUB, o nome cadastrado lá
//   ORG-PROT003  → "Protocolo" (variante conhecida, se o HUB tiver o setor)
//   CDF-ASJUR001 → { key "CDF", name "CDF" } (prefixo de unidade, fora do HUB)
//   DESKTOP-ABC12, SRVAPPSR → nome genérico
// A chave é o setor: ORG-GTI015 e GTI-211 caem no mesmo grupo GTI. Setor que existe no HUB é grupo
// mesmo com um computador só (sector: true).
export function groupKeyOf(hostname, index = null) {
  const m = /^([A-Za-z][A-Za-z0-9]*)[-_](.*)$/.exec(String(hostname ?? "").trim());
  const p = m?.[1]?.toUpperCase();
  if (!p || GENERIC.has(p)) return { key: GENERIC_PREFIX, name: SPECIAL_NAME[GENERIC_PREFIX] };
  const site = SITE_PREFIXES.has(p);
  const code = site ? /^([A-Za-z]+)/.exec(m[2])?.[1]?.toUpperCase() : p;
  if (!code) return { key: p, name: p };
  const dept = resolveSector(code, index);
  if (dept) return { key: fold(dept), name: dept, sector: true, hub: true };
  return site ? { key: code, name: code, sector: true } : { key: code, name: code };
}

// Setor mostrado na ficha quando o computador não está no Parqueamento (null = nome genérico)
export function sectorOfHostname(hostname, index = null) {
  const g = groupKeyOf(hostname, index);
  return g.key === GENERIC_PREFIX ? null : g.name;
}

// Plano do agrupamento automático: só os computadores sem grupo; quem já está num grupo não sai. Prefixo
// com um computador só vai para "Outros", para o mapa não virar dezenas de círculos de um; setor da sede
// é grupo mesmo com um computador só, porque ali o setor é a informação que importa.
export function planAutoGroups(hostnames, groups, minSize = 2, index = null) {
  const taken = new Set(groups.flatMap((g) => g.hostnames.map(normHost)));
  const byPrefix = new Map(groups.filter((g) => g.prefix).map((g) => [g.prefix, g]));
  const names = new Set(groups.map((g) => g.name.toLowerCase()));

  const loose = new Map();
  const info = new Map([[OTHERS_PREFIX, { key: OTHERS_PREFIX, name: SPECIAL_NAME[OTHERS_PREFIX] }]]);
  for (const raw of hostnames) {
    const h = normHost(raw);
    if (!h || taken.has(h)) continue;
    taken.add(h);
    const g = groupKeyOf(h, index);
    info.set(g.key, { ...g, sector: !!(g.sector || info.get(g.key)?.sector) });
    loose.set(g.key, [...(loose.get(g.key) ?? []), h]);
  }

  const buckets = new Map();
  const add = (key, list) => buckets.set(key, [...(buckets.get(key) ?? []), ...list]);
  for (const [key, list] of loose) {
    if (byPrefix.has(key) || key === GENERIC_PREFIX || info.get(key).sector || list.length >= minSize) add(key, list);
    else add(OTHERS_PREFIX, list);
  }

  const create = [];
  const assign = [];
  let colorIdx = groups.length;
  for (const [prefix, list] of [...buckets].sort(([a], [b]) => a.localeCompare(b))) {
    const existing = byPrefix.get(prefix);
    if (existing) {
      assign.push({ groupId: existing.id, hostnames: list.sort() });
      continue;
    }
    let name = info.get(prefix)?.name ?? prefix;
    if (names.has(name.toLowerCase())) name = `${name} (nome)`;
    names.add(name.toLowerCase());
    create.push({ prefix, name, color: GROUP_COLORS[colorIdx++ % GROUP_COLORS.length], hostnames: list.sort() });
  }
  return { create, assign };
}

export async function listGroups(client = prisma) {
  const rows = await client.hostGroup.findMany({ orderBy: { name: "asc" }, include: { members: { select: { hostname: true }, orderBy: { hostname: "asc" } } } });
  return rows.map((g) => ({ id: g.id, name: g.name, color: g.color, prefix: g.prefix, hostnames: g.members.map((m) => m.hostname) }));
}

// Setores ativos do HUB, para o agrupamento e a ficha usarem os nomes cadastrados
export async function hubDepartmentIndex(client = prisma) {
  const rows = await client.department.findMany({ where: { active: true }, select: { name: true } });
  return departmentIndex(rows.map((r) => r.name));
}

export async function applyAutoGroups(hostnames) {
  return prisma.$transaction(async (tx) => {
    const plan = planAutoGroups(hostnames, await listGroups(tx), 2, await hubDepartmentIndex(tx));
    for (const g of plan.create) {
      await tx.hostGroup.create({ data: { name: g.name, color: g.color, prefix: g.prefix, members: { create: g.hostnames.map((hostname) => ({ hostname })) } } });
    }
    for (const a of plan.assign) {
      await tx.hostGroupMember.createMany({ data: a.hostnames.map((hostname) => ({ hostname, groupId: a.groupId })), skipDuplicates: true });
    }
    return {
      created: plan.create.length,
      assigned: plan.create.reduce((n, g) => n + g.hostnames.length, 0) + plan.assign.reduce((n, a) => n + a.hostnames.length, 0),
    };
  });
}

// Coloca a lista de computadores no grupo: quem estava em outro grupo sai de lá; quem saiu da lista fica sem grupo
export async function setGroupMembers(tx, groupId, hostnames) {
  const list = [...new Set(hostnames.map(normHost).filter(Boolean))];
  await tx.hostGroupMember.deleteMany({ where: { OR: [{ hostname: { in: list } }, { groupId, hostname: { notIn: list } }] } });
  if (list.length) await tx.hostGroupMember.createMany({ data: list.map((hostname) => ({ hostname, groupId })) });
}
