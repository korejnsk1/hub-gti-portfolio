import { prisma } from "../config/prisma.js";

// Grupos do mapa de Hosts, gravados no banco e vinculados pelo hostname (em maiúsculas), o mesmo do Parqueamento

export const GROUP_COLORS = ["#3b82f6", "#8b5cf6", "#0ea5e9", "#14b8a6", "#16a34a", "#f59e0b", "#f97316", "#dc2626", "#ec4899", "#6b7280"];
export const GENERIC_PREFIX = "_GENERICO";
export const OTHERS_PREFIX = "_OUTROS";
const SPECIAL_NAME = { [GENERIC_PREFIX]: "Nome genérico", [OTHERS_PREFIX]: "Outros" };
// Nomes que o Windows dá sozinho: não dizem nada sobre o setor
const GENERIC = new Set(["DESKTOP", "LAPTOP", "WIN", "PC", "USER", "USUARIO"]);

export const normHost = (h) => String(h ?? "").trim().toUpperCase();

// ORG-ADM001 → ORG; DESKTOP-ABC12 e SRVAPPSR → nome genérico
export function prefixKey(hostname) {
  const m = /^([A-Za-z][A-Za-z0-9]*)[-_]/.exec(String(hostname ?? "").trim());
  const p = m?.[1]?.toUpperCase();
  return p && !GENERIC.has(p) ? p : GENERIC_PREFIX;
}

// Plano do agrupamento automático: só os computadores sem grupo; quem já está num grupo não sai. Prefixo
// com um computador só vai para "Outros", para o mapa não virar dezenas de círculos de um.
export function planAutoGroups(hostnames, groups, minSize = 2) {
  const taken = new Set(groups.flatMap((g) => g.hostnames.map(normHost)));
  const byPrefix = new Map(groups.filter((g) => g.prefix).map((g) => [g.prefix, g]));
  const names = new Set(groups.map((g) => g.name.toLowerCase()));

  const loose = new Map();
  for (const raw of hostnames) {
    const h = normHost(raw);
    if (!h || taken.has(h)) continue;
    taken.add(h);
    const key = prefixKey(h);
    loose.set(key, [...(loose.get(key) ?? []), h]);
  }

  const buckets = new Map();
  const add = (key, list) => buckets.set(key, [...(buckets.get(key) ?? []), ...list]);
  for (const [key, list] of loose) {
    if (byPrefix.has(key) || key === GENERIC_PREFIX || list.length >= minSize) add(key, list);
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
    let name = SPECIAL_NAME[prefix] ?? prefix;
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

export async function applyAutoGroups(hostnames) {
  return prisma.$transaction(async (tx) => {
    const plan = planAutoGroups(hostnames, await listGroups(tx));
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
