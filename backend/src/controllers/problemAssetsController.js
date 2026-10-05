import { prisma } from "../config/prisma.js";

// Equipamentos problemáticos: patrimônios com várias ocorrências de chamado/OS num período.
//
// Uma "ocorrência" é um chamado distinto ligado ao patrimônio por uma OS (WorkOrderAsset ->
// WorkOrder -> TicketWorkOrder). OS sem chamado vinculado contam como uma ocorrência própria.
// Ficam de fora OS canceladas, chamados cancelados e OS de tipos que não indicam problema
// (EXCLUDED_OS_TYPES — a entrega de um equipamento novo não é falha dele). Os nomes dos tipos
// são os mesmos que o resto do sistema já usa para decidir fluxos (ex.: tipo "Entrega").
//
// Com departmentIds, só entram chamados desses setores; OS sem chamado entram quando o
// setor gravado no patrimônio (texto livre) é um deles.

const EXCLUDED_OS_TYPES = ["Entrega"];
const MAX_DAYS = 730;
const RECENT_PER_ASSET = 6;
const ROW_LIMIT = 100;
const GROUP_LIMIT = 10;

const clampInt = (v, min, max, fallback) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback;
};
const norm = (s) => String(s ?? "").trim().toLowerCase();

async function resolveDepartments(raw) {
  const ids = [...new Set(String(raw ?? "").split(",").map(Number))].filter((n) => Number.isInteger(n) && n > 0);
  if (ids.length === 0) return null;
  return prisma.department.findMany({ where: { id: { in: ids.slice(0, 200) } }, select: { id: true, name: true } });
}

function ticketInScope(t, depts) {
  if (!depts) return true;
  if (t.departmentId) return depts.some((d) => d.id === t.departmentId);
  return depts.some((d) => norm(d.name) === norm(t.department));
}

function tally(map, key, assetId, occurrences) {
  if (!key) return;
  const row = map.get(key) ?? { label: key, occurrences: 0, assets: new Set() };
  row.occurrences += occurrences;
  row.assets.add(assetId);
  map.set(key, row);
}

const topGroups = (map) => [...map.values()]
  .map((r) => ({ label: r.label, occurrences: r.occurrences, assets: r.assets.size }))
  .sort((a, b) => b.occurrences - a.occurrences || a.label.localeCompare(b.label, "pt-BR"))
  .slice(0, GROUP_LIMIT);

// GET /api/analytics/problem-assets?days=90&min=3&departmentIds=1,2  (ADMIN)
export async function problemAssets(req, res) {
  const days = clampInt(req.query.days, 1, MAX_DAYS, 90);
  const min = clampInt(req.query.min, 2, 50, 3);
  const depts = await resolveDepartments(req.query.departmentIds);
  const since = new Date(Date.now() - days * 86400000);

  const links = await prisma.workOrderAsset.findMany({
    where: {
      workOrder: {
        createdAt: { gte: since },
        status: { not: "CANCELADA" },
        tipo: { name: { notIn: EXCLUDED_OS_TYPES } },
      },
    },
    select: {
      asset: {
        select: {
          id: true, tombo: true, hostname: true, setor: true, responsavel: true, status: true,
          attributes: true, subcategory: { select: { name: true } },
        },
      },
      workOrder: {
        select: {
          id: true, osNumber: true, createdAt: true, tipo: { select: { name: true } },
          tickets: {
            select: { ticket: { select: { id: true, ticketNumber: true, openedAt: true, status: true, departmentId: true, department: true } } },
          },
        },
      },
    },
  });

  // asset.id -> { asset, occ: Map<chave, ocorrência> } (a chave deduplica o mesmo chamado
  // que aparece em várias OS do mesmo patrimônio, ex.: recolhimento + manutenção)
  const perAsset = new Map();
  for (const { asset, workOrder: os } of links) {
    const entry = perAsset.get(asset.id) ?? { asset, occ: new Map() };
    const tickets = os.tickets.map((l) => l.ticket).filter((t) => t.status !== "CANCELADO");

    if (os.tickets.length > 0) {
      for (const t of tickets) {
        if (!ticketInScope(t, depts)) continue;
        entry.occ.set(`t${t.id}`, { kind: "ticket", id: t.id, number: t.ticketNumber, via: os.tipo.name, date: t.openedAt });
      }
    } else if (!depts || depts.some((d) => norm(d.name) === norm(asset.setor))) {
      entry.occ.set(`o${os.id}`, { kind: "os", id: os.id, number: os.osNumber, via: os.tipo.name, date: os.createdAt });
    }
    if (entry.occ.size > 0) perAsset.set(asset.id, entry);
  }

  const byType = new Map();
  const byModel = new Map();
  const rows = [];
  for (const { asset, occ } of perAsset.values()) {
    const list = [...occ.values()].sort((a, b) => b.date - a.date);
    tally(byType, asset.subcategory?.name, asset.id, list.length);
    const model = asset.attributes && typeof asset.attributes === "object" ? asset.attributes.modelo : null;
    tally(byModel, typeof model === "string" ? model.trim() : null, asset.id, list.length);

    if (list.length < min) continue;
    rows.push({
      assetId: asset.id,
      tombo: asset.tombo,
      hostname: asset.hostname,
      type: asset.subcategory?.name ?? null,
      setor: asset.setor,
      responsavel: asset.responsavel,
      status: asset.status,
      count: list.length,
      lastAt: list[0].date,
      occurrences: list.slice(0, RECENT_PER_ASSET),
    });
  }
  rows.sort((a, b) => b.count - a.count || b.lastAt - a.lastAt);

  res.json({
    days,
    min,
    assetsWithOccurrences: perAsset.size,
    flaggedAssets: rows.length,
    assets: rows.slice(0, ROW_LIMIT),
    byType: topGroups(byType),
    byModel: topGroups(byModel),
  });
}
