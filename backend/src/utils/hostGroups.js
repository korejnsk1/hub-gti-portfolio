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

function splitHostname(hostname) {
  const m = /^([A-Za-z][A-Za-z0-9]*)[-_](.*)$/.exec(String(hostname ?? "").trim());
  const prefix = m?.[1]?.toUpperCase() ?? null;
  const site = !!prefix && SITE_PREFIXES.has(prefix);
  const code = site ? /^([A-Za-z]+)/.exec(m[2])?.[1]?.toUpperCase() ?? null : prefix;
  return { prefix, site, code };
}

// Grupo que o nome do computador indica (index = setores do HUB, opcional):
//   ORG-ASCOM009, ORG-ASCOMM002 → grupos ASCOM e ASCOMM: na sede vale exatamente a sigla depois do
//     "ORG-", sem trocar pelo nome do HUB nem juntar variantes (decisão da GTI)
//   GTI-211      → GTI (prefixo); igual a um setor do HUB, ganha o nome cadastrado e junta com ORG-GTI…
//   CDF-ASJUR001 → { key "CDF", name "CDF" } (prefixo de unidade, fora do HUB)
//   DESKTOP-ABC12, SRVAPPSR → nome genérico
// Setor da sede ou do HUB é grupo mesmo com um computador só (sector: true).
export function groupKeyOf(hostname, index = null) {
  const { prefix, site, code } = splitHostname(hostname);
  if (!prefix || GENERIC.has(prefix)) return { key: GENERIC_PREFIX, name: SPECIAL_NAME[GENERIC_PREFIX] };
  if (!code) return { key: prefix, name: prefix };
  if (site) return { key: code, name: code, sector: true };
  const dept = index?.get(fold(code)) ?? null;
  if (dept) return { key: fold(dept), name: dept, sector: true, hub: true };
  return { key: code, name: code };
}

// Setor mostrado na ficha quando o computador não está no Parqueamento (null = nome genérico). Aqui
// as variantes conhecidas viram o setor do HUB (ORG-RCP001 → "Recepção ORGAO"), diferente do grupo.
export function sectorOfHostname(hostname, index = null) {
  const { prefix, code } = splitHostname(hostname);
  if (!prefix || GENERIC.has(prefix)) return null;
  if (!code) return prefix;
  return resolveSector(code, index) ?? code;
}

// Plano do agrupamento automático: só os computadores sem grupo; quem já está num grupo não sai. Prefixo
// com um computador só vai para "Outros", para o mapa não virar dezenas de círculos de um; setor da sede
// é grupo mesmo com um computador só, porque ali o setor é a informação que importa.
export function planAutoGroups(hostnames, rawGroups, minSize = 2, index = null) {
  // Computador da sede (ORG-…) que está num grupo automático de outra sigla (regra antiga juntava
  // variantes e trocava pelo nome do HUB) volta a ficar solto e vai para o grupo da sigla dele.
  // Grupo feito à mão (sem prefix) nunca é mexido.
  const present = new Set(hostnames.map(normHost));
  const release = [];
  const groups = rawGroups.map((g) => {
    if (!g.prefix) return g;
    const stay = g.hostnames.filter((h) => {
      const { site, code } = splitHostname(h);
      const misplaced = site && code && present.has(normHost(h)) && groupKeyOf(h, index).key !== g.prefix;
      if (misplaced) release.push(normHost(h));
      return !misplaced;
    });
    return stay.length === g.hostnames.length ? g : { ...g, hostnames: stay, lost: true };
  });
  const taken = new Set(groups.flatMap((g) => g.hostnames.map(normHost)));
  const byPrefix = new Map(groups.filter((g) => g.prefix).map((g) => [g.prefix, g]));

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

  // Grupo automático que ficou vazio por causa da correção acima é apagado (antes de criar os novos,
  // então o nome dele fica livre)
  const emptied = groups.filter((g) => g.lost && g.hostnames.length === 0 && !buckets.has(g.prefix)).map((g) => g.id);
  const names = new Set(groups.filter((g) => !emptied.includes(g.id)).map((g) => g.name.toLowerCase()));

  const create = [];
  const assign = [];
  let colorIdx = groups.length - emptied.length;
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
  return { create, assign, release: release.sort(), emptied };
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
    if (plan.release.length) await tx.hostGroupMember.deleteMany({ where: { hostname: { in: plan.release } } });
    if (plan.emptied.length) await tx.hostGroup.deleteMany({ where: { id: { in: plan.emptied } } });
    for (const g of plan.create) {
      await tx.hostGroup.create({ data: { name: g.name, color: g.color, prefix: g.prefix, members: { create: g.hostnames.map((hostname) => ({ hostname })) } } });
    }
    for (const a of plan.assign) {
      await tx.hostGroupMember.createMany({ data: a.hostnames.map((hostname) => ({ hostname, groupId: a.groupId })), skipDuplicates: true });
    }
    return {
      created: plan.create.length,
      assigned: plan.create.reduce((n, g) => n + g.hostnames.length, 0) + plan.assign.reduce((n, a) => n + a.hostnames.length, 0),
      moved: plan.release.length,
      removed: plan.emptied.length,
    };
  });
}

// Coloca a lista de computadores no grupo: quem estava em outro grupo sai de lá; quem saiu da lista fica sem grupo
export async function setGroupMembers(tx, groupId, hostnames) {
  const list = [...new Set(hostnames.map(normHost).filter(Boolean))];
  await tx.hostGroupMember.deleteMany({ where: { OR: [{ hostname: { in: list } }, { groupId, hostname: { notIn: list } }] } });
  if (list.length) await tx.hostGroupMember.createMany({ data: list.map((hostname) => ({ hostname, groupId })) });
}
