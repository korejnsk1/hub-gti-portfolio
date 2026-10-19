import { prisma } from "../config/prisma.js";
import { feedbackRange, osUnitScope, parseOsRange, parseRange, unitScope } from "./analyticsController.js";

// Indicadores adicionais dos relatórios: etapas do atendimento, backlog, fluxo de aprovação, OS,
// estoque, parque de ativos, carga por técnico, auditoria e notificações. Tudo é calculado em JS a
// partir de seleções enxutas, porque o volume (alguns milhares de linhas no período) não justifica
// SQL específico e mantém as regras de núcleo/escopo num lugar só.

const MIN = 60000;
const DAY = 86400000;
const MANAUS_OFFSET_MS = 4 * 3600000; // UTC-4, sem horário de verão
const OPEN_STATUSES = ["COMPLETED", "CANCELADO"];

const PRIORITY_LABEL = { LOW: "Baixa", MEDIUM: "Média", HIGH: "Alta", URGENT: "Urgente" };
const STATUS_LABEL = {
  OPEN: "Aberto", VIEWED: "Visualizado", EN_ROUTE: "A caminho", IN_SERVICE: "Em atendimento",
  PAUSADO: "Pausado", MANUTENCAO: "Em manutenção",
};

// Diferença em minutos; ignora pares incompletos ou invertidos (datas gravadas fora de ordem)
function diffMin(from, to) {
  if (!from || !to) return null;
  const d = (new Date(to) - new Date(from)) / MIN;
  return d >= 0 ? d : null;
}

function avg(values) {
  const v = values.filter((x) => x != null);
  return { avgMinutes: v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null, samples: v.length };
}

function tally(list, keyFn) {
  const map = new Map();
  for (const item of list) {
    const key = keyFn(item);
    if (key == null || key === "") continue;
    map.set(key, (map.get(key) || 0) + 1);
  }
  return map;
}

// As telas de período mandam `to` com horário (…T23:59:59); feedbackRange espera só a data
function dayRange(req) {
  const { from, to, month } = req.query;
  return feedbackRange({ query: { from: from?.slice(0, 10), to: to?.slice(0, 10), month } });
}

const toRows = (map, label = "label") => [...map.entries()].map(([k, total]) => ({ [label]: k, total })).sort((a, b) => b.total - a.total);

// ── Chamados: atendimento, fluxo e qualidade ──────────────────────────────────
export async function ticketInsights(req, res) {
  const where = { ...parseRange(req.query), ...unitScope(req.user) };
  const tickets = await prisma.ticket.findMany({
    where,
    select: {
      priority: true, status: true, presential: true, anyDeskCode: true, openedAt: true, viewedAt: true,
      enRouteAt: true, inServiceAt: true, completedAt: true, reopenedAt: true, totalPausedMs: true,
      cause: true,
      approvals: { select: { status: true, isGtiApproval: true, createdAt: true, decidedAt: true, chefDept: { select: { name: true } } } },
    },
  });
  const total = tickets.length;

  // Prioridade
  const byPriority = ["URGENT", "HIGH", "MEDIUM", "LOW"].map((p) => ({
    priority: p, label: PRIORITY_LABEL[p], total: tickets.filter((t) => t.priority === p).length,
  }));

  // Etapas: espera até a 1ª visualização, preparo até sair/atender, deslocamento e execução
  const completed = tickets.filter((t) => t.status === "COMPLETED");
  const stages = {
    wait:      avg(tickets.map((t) => diffMin(t.openedAt, t.viewedAt))),
    prepare:   avg(tickets.map((t) => diffMin(t.viewedAt, t.enRouteAt ?? t.inServiceAt))),
    travel:    avg(tickets.map((t) => diffMin(t.enRouteAt, t.inServiceAt))),
    execution: avg(completed.map((t) => diffMin(t.inServiceAt, t.completedAt))),
  };

  // Reaberturas
  const reopened = tickets.filter((t) => t.reopenedAt).length;

  // Modalidade
  const modality = {
    presential: tickets.filter((t) => t.presential).length,
    remote: tickets.filter((t) => !t.presential).length,
    anyDesk: tickets.filter((t) => t.anyDeskCode && String(t.anyDeskCode).trim()).length,
  };

  // Cancelados e pausados
  const pausedTickets = tickets.filter((t) => Number(t.totalPausedMs) > 0);
  const statusMix = {
    cancelled: tickets.filter((t) => t.status === "CANCELADO").length,
    pausedNow: tickets.filter((t) => t.status === "PAUSADO").length,
    maintenanceNow: tickets.filter((t) => t.status === "MANUTENCAO").length,
    everPaused: pausedTickets.length,
    avgPausedMinutes: pausedTickets.length
      ? Math.round(pausedTickets.reduce((s, t) => s + Number(t.totalPausedMs) / MIN, 0) / pausedTickets.length)
      : null,
  };

  // Aprovações (chefe de setor e GTI)
  const approvals = tickets.flatMap((t) => t.approvals);
  const decided = approvals.filter((a) => a.status !== "PENDING" && a.decidedAt);
  const byApprover = new Map();
  for (const a of approvals) {
    const name = a.isGtiApproval ? "GTI" : (a.chefDept?.name || "Chefia");
    const row = byApprover.get(name) || { name, total: 0, approved: 0, rejected: 0, pending: 0, waits: [] };
    row.total += 1;
    if (a.status === "APPROVED") row.approved += 1;
    else if (a.status === "REJECTED") row.rejected += 1;
    else row.pending += 1;
    const w = a.decidedAt ? diffMin(a.createdAt, a.decidedAt) : null;
    if (w != null) row.waits.push(w);
    byApprover.set(name, row);
  }
  const approvalsOut = {
    tickets: tickets.filter((t) => t.approvals.length > 0).length,
    total: approvals.length,
    approved: approvals.filter((a) => a.status === "APPROVED").length,
    rejected: approvals.filter((a) => a.status === "REJECTED").length,
    pending: approvals.filter((a) => a.status === "PENDING").length,
    ...avg(decided.map((a) => diffMin(a.createdAt, a.decidedAt))),
    byApprover: [...byApprover.values()]
      .map(({ waits, ...r }) => ({ ...r, avgMinutes: avg(waits).avgMinutes }))
      .sort((a, b) => b.total - a.total),
  };

  // Mapa de calor: dia da semana × hora (horário de Manaus)
  const heatmap = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const t of tickets) {
    const d = new Date(t.openedAt.getTime() - MANAUS_OFFSET_MS);
    heatmap[d.getUTCDay()][d.getUTCHours()] += 1;
  }

  // Causas mais recorrentes (texto livre normalizado)
  const causeMap = new Map();
  for (const t of completed) {
    const raw = (t.cause || "").trim();
    if (!raw) continue;
    const key = raw.toLowerCase().replace(/\s+/g, " ");
    const row = causeMap.get(key) || { cause: raw.length > 90 ? `${raw.slice(0, 89)}…` : raw, total: 0 };
    row.total += 1;
    causeMap.set(key, row);
  }
  const causes = [...causeMap.values()].sort((a, b) => b.total - a.total).slice(0, 10);

  res.json({ total, byPriority, stages, reopened, modality, statusMix, approvals: approvalsOut, heatmap, causes });
}

// Fila atual (independe de período): tudo que ainda não foi concluído nem cancelado
export async function ticketBacklog(req, res) {
  const now = Date.now();
  const open = await prisma.ticket.findMany({
    where: { ...unitScope(req.user), status: { notIn: OPEN_STATUSES } },
    select: {
      id: true, ticketNumber: true, department: true, status: true, priority: true, openedAt: true,
      assignedTechId: true, approvalStatus: true, assignedTech: { select: { name: true } },
    },
    orderBy: { openedAt: "asc" },
  });

  const buckets = [
    { label: "Menos de 1 dia", max: 1 },
    { label: "1 a 3 dias", max: 3 },
    { label: "3 a 7 dias", max: 7 },
    { label: "7 a 30 dias", max: 30 },
    { label: "Mais de 30 dias", max: Infinity },
  ].map((b) => ({ label: b.label, max: b.max, total: 0 }));
  for (const t of open) {
    const days = (now - t.openedAt.getTime()) / DAY;
    buckets.find((b) => days < b.max).total += 1;
  }

  res.json({
    total: open.length,
    unassigned: open.filter((t) => !t.assignedTechId).length,
    pendingApproval: open.filter((t) => t.approvalStatus === "PENDING").length,
    byStatus: toRows(tally(open, (t) => STATUS_LABEL[t.status] || t.status)),
    aging: buckets.map(({ label, total }) => ({ label, total })),
    oldest: open.slice(0, 10).map((t) => ({
      id: t.id, ticketNumber: t.ticketNumber, department: t.department, status: STATUS_LABEL[t.status] || t.status,
      priority: PRIORITY_LABEL[t.priority] || t.priority, technician: t.assignedTech?.name ?? null,
      openedAt: t.openedAt, days: Math.floor((now - t.openedAt.getTime()) / DAY),
    })),
  });
}

// ── Ordens de Serviço ─────────────────────────────────────────────────────────
export async function osInsights(req, res) {
  const where = { ...parseOsRange(req.query), ...osUnitScope(req.user) };
  const orders = await prisma.workOrder.findMany({
    where,
    select: {
      status: true, createdAt: true, startedAt: true, concludedAt: true, authorizationStatus: true,
      authorizationDecidedAt: true, deliveryTermStatus: true, deliveryTermDecidedAt: true,
      tipo: { select: { name: true } },
      tecnicos: { select: { userId: true, user: { select: { name: true } } } },
      tickets: { select: { ticketId: true } },
    },
  });
  const done = orders.filter((o) => o.status === "CONCLUIDA" && o.concludedAt);

  const groupAvg = (list, keysOf) => {
    const map = new Map();
    for (const o of list) {
      const exec = diffMin(o.startedAt, o.concludedAt);
      for (const key of keysOf(o)) {
        const row = map.get(key) || { label: key, total: 0, times: [] };
        row.total += 1;
        if (exec != null) row.times.push(exec);
        map.set(key, row);
      }
    }
    return [...map.values()]
      .map(({ times, ...r }) => ({ ...r, ...avg(times) }))
      .sort((a, b) => b.total - a.total);
  };

  const approval = (statusKey, decidedKey) => {
    const rows = orders.filter((o) => o[statusKey] !== "NOT_REQUIRED");
    return {
      total: rows.length,
      approved: rows.filter((o) => o[statusKey] === "APPROVED").length,
      rejected: rows.filter((o) => o[statusKey] === "REJECTED").length,
      pending: rows.filter((o) => o[statusKey] === "PENDING").length,
      ...avg(rows.map((o) => diffMin(o.createdAt, o[decidedKey]))),
    };
  };

  // Itens de estoque emprestados em OS de Evento
  const lines = await prisma.workOrderInventoryItem.findMany({
    where: { removedAt: null, workOrder: where },
    select: { quantity: true, returned: true, inventoryItem: { select: { name: true } } },
  });
  const qty = (list) => list.reduce((s, l) => s + l.quantity, 0);
  const byItem = new Map();
  for (const l of lines) byItem.set(l.inventoryItem.name, (byItem.get(l.inventoryItem.name) || 0) + l.quantity);

  res.json({
    total: orders.length,
    completion: {
      ...avg(done.map((o) => diffMin(o.startedAt, o.concludedAt))),
      totalAvgMinutes: avg(done.map((o) => diffMin(o.createdAt, o.concludedAt))).avgMinutes,
      byTipo: groupAvg(done, (o) => [o.tipo?.name || "—"]),
      byTecnico: groupAvg(done, (o) => o.tecnicos.map((t) => t.user?.name || "—")),
    },
    linked: {
      fromTickets: orders.filter((o) => o.tickets.length > 0).length,
      standalone: orders.filter((o) => o.tickets.length === 0).length,
      tickets: new Set(orders.flatMap((o) => o.tickets.map((t) => t.ticketId))).size,
    },
    authorization: approval("authorizationStatus", "authorizationDecidedAt"),
    deliveryTerm: approval("deliveryTermStatus", "deliveryTermDecidedAt"),
    events: {
      lines: lines.length,
      quantity: qty(lines),
      returned: qty(lines.filter((l) => l.returned === true)),
      notReturned: qty(lines.filter((l) => l.returned === false)),
      pending: qty(lines.filter((l) => l.returned == null)),
      topItems: toRows(byItem, "label").slice(0, 10),
    },
  });
}

// ── Estoque ───────────────────────────────────────────────────────────────────
export const LOW_STOCK = 3;

export async function inventoryInsights(req, res) {
  const range = parseOsRange(req.query); // filtra por createdAt
  const [items, movements] = await Promise.all([
    prisma.inventoryItem.findMany({
      where: { status: "ATIVO" },
      select: { id: true, name: true, unitMeasure: true, quantity: true, trackingMode: true, category: true, units: { select: { status: true } } },
    }),
    prisma.inventoryMovement.findMany({
      where: range,
      select: { type: true, quantity: true, createdAt: true, itemId: true, item: { select: { name: true } } },
    }),
  ]);

  const available = (i) => (i.trackingMode === "UNITS" ? i.units.filter((u) => u.status === "DISPONIVEL").length : i.quantity);
  const stock = new Map(items.map((i) => [i.id, available(i)]));

  const sum = (type) => movements.filter((m) => m.type === type).reduce((s, m) => s + m.quantity, 0);
  const monthly = new Map();
  for (const m of movements) {
    const d = new Date(m.createdAt.getTime() - MANAUS_OFFSET_MS);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const row = monthly.get(key) || { month: key, entrada: 0, saida: 0, ajuste: 0 };
    if (m.type === "ENTRADA") row.entrada += m.quantity;
    else if (m.type === "SAIDA") row.saida += m.quantity;
    else row.ajuste += 1;
    monthly.set(key, row);
  }

  const outByItem = new Map();
  for (const m of movements.filter((x) => x.type === "SAIDA")) {
    const row = outByItem.get(m.itemId) || { name: m.item.name, saidas: 0 };
    row.saidas += m.quantity;
    outByItem.set(m.itemId, row);
  }
  const turnover = [...outByItem.entries()]
    .map(([id, r]) => ({ label: r.name, total: r.saidas, stock: stock.get(id) ?? null }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 10);

  const rows = items.map((i) => ({ label: i.name, unitMeasure: i.unitMeasure, available: available(i) }));
  const unitRows = items.filter((i) => i.trackingMode === "UNITS").flatMap((i) => i.units);

  res.json({
    items: items.length,
    lowThreshold: LOW_STOCK,
    zeroed: rows.filter((r) => r.available === 0).length,
    low: rows.filter((r) => r.available <= LOW_STOCK).length,
    movements: { entradas: sum("ENTRADA"), saidas: sum("SAIDA"), ajustes: movements.filter((m) => m.type === "AJUSTE").length, total: movements.length },
    monthly: [...monthly.values()].sort((a, b) => a.month.localeCompare(b.month)),
    turnover,
    lowStock: rows.filter((r) => r.available <= LOW_STOCK).sort((a, b) => a.available - b.available).slice(0, 15),
    units: {
      total: unitRows.length,
      available: unitRows.filter((u) => u.status === "DISPONIVEL").length,
      inUse: unitRows.filter((u) => u.status === "EM_USO").length,
    },
  });
}

// ── Parqueamento: pontos de atenção (estado atual) ────────────────────────────
export async function assetsInsights(req, res) {
  const now = Date.now();
  const assets = await prisma.asset.findMany({
    select: {
      id: true, tombo: true, hostname: true, status: true, setor: true, createdAt: true, updatedAt: true, assignedUserId: true,
      subcategory: { select: { name: true } },
      allocations: { where: { endedAt: null }, select: { id: true } },
      _count: { select: { workOrderLinks: true } },
    },
  });
  const days = (d) => Math.floor((now - d.getTime()) / DAY);
  const brief = (a, extra = {}) => ({ id: a.id, tombo: a.tombo, hostname: a.hostname, subcategory: a.subcategory?.name ?? null, setor: a.setor, ...extra });

  const inMaintenance = assets.filter((a) => a.status === "MANUTENCAO").sort((a, b) => a.updatedAt - b.updatedAt);
  const unallocated = assets.filter((a) => a.status === "ATIVO" && a.allocations.length === 0 && !a.assignedUserId).sort((a, b) => a.createdAt - b.createdAt);
  const mostOs = assets.filter((a) => a._count.workOrderLinks > 0).sort((a, b) => b._count.workOrderLinks - a._count.workOrderLinks).slice(0, 10);

  // Idade = tempo desde o cadastro no sistema (não há data de compra)
  const ageBuckets = [
    { label: "Menos de 6 meses", max: 182 }, { label: "6 meses a 1 ano", max: 365 }, { label: "1 a 2 anos", max: 730 },
    { label: "2 a 4 anos", max: 1460 }, { label: "Mais de 4 anos", max: Infinity },
  ].map((b) => ({ ...b, total: 0 }));
  for (const a of assets) ageBuckets.find((b) => days(a.createdAt) < b.max).total += 1;

  res.json({
    maintenance: { total: inMaintenance.length, items: inMaintenance.slice(0, 10).map((a) => brief(a, { days: days(a.updatedAt) })) },
    unallocated: { total: unallocated.length, items: unallocated.slice(0, 10).map((a) => brief(a, { days: days(a.createdAt) })) },
    mostOs: mostOs.map((a) => brief(a, { total: a._count.workOrderLinks })),
    age: ageBuckets.map(({ label, total }) => ({ label, total })),
  });
}

// ── Equipe: carga por técnico ─────────────────────────────────────────────────
export async function teamWorkload(req, res) {
  const isAdmin = req.user.role === "ADMIN";
  const ticketWhere = { ...parseRange(req.query), ...unitScope(req.user), assignedTechId: { not: null } };
  const osWhere = { ...parseOsRange(req.query), ...osUnitScope(req.user) };

  const [inPeriod, openNow, osLinks, csat] = await Promise.all([
    prisma.ticket.findMany({ where: ticketWhere, select: { assignedTechId: true, status: true, openedAt: true, completedAt: true } }),
    prisma.ticket.groupBy({
      by: ["assignedTechId"],
      where: { ...unitScope(req.user), assignedTechId: { not: null }, status: { notIn: OPEN_STATUSES } },
      _count: { _all: true },
    }),
    prisma.osTecnico.findMany({ where: { os: osWhere }, select: { userId: true, os: { select: { status: true } } } }),
    isAdmin
      ? (() => {
          const { start, end } = dayRange(req);
          return prisma.feedback.groupBy({
            by: ["technicianId"],
            where: { technicianId: { not: null }, createdAt: { gte: start, lt: end } },
            _avg: { rating: true },
            _count: { _all: true },
          });
        })()
      : Promise.resolve([]),
  ]);

  const rows = new Map();
  const row = (id) => {
    if (!rows.has(id)) rows.set(id, { technicianId: id, assigned: 0, completed: 0, resolution: [], openNow: 0, osTotal: 0, osDone: 0, csatAvg: null, csatTotal: 0 });
    return rows.get(id);
  };
  for (const t of inPeriod) {
    const r = row(t.assignedTechId);
    r.assigned += 1;
    if (t.status === "COMPLETED") {
      r.completed += 1;
      const d = diffMin(t.openedAt, t.completedAt);
      if (d != null) r.resolution.push(d);
    }
  }
  for (const o of openNow) row(o.assignedTechId).openNow = o._count._all;
  for (const l of osLinks) {
    const r = row(l.userId);
    r.osTotal += 1;
    if (l.os.status === "CONCLUIDA") r.osDone += 1;
  }
  for (const c of csat) {
    const r = row(c.technicianId);
    r.csatAvg = c._avg.rating != null ? Math.round(c._avg.rating * 100) / 100 : null;
    r.csatTotal = c._count._all;
  }

  const ids = [...rows.keys()];
  const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const names = new Map(users.map((u) => [u.id, u.name]));

  res.json({
    csatIncluded: isAdmin,
    technicians: [...rows.values()]
      .map(({ resolution, ...r }) => ({ ...r, technician: names.get(r.technicianId) || "Técnico removido", avgResolutionMinutes: avg(resolution).avgMinutes }))
      .sort((a, b) => b.completed - a.completed || b.openNow - a.openNow),
  });
}

// ── Uso do sistema (somente administradores) ──────────────────────────────────
export async function auditInsights(req, res) {
  const where = parseOsRange(req.query);
  const [byAction, byActor, days, total] = await Promise.all([
    prisma.auditLog.groupBy({ by: ["action"], where, _count: { _all: true } }),
    prisma.auditLog.groupBy({ by: ["actorId", "actorName"], where, _count: { _all: true } }),
    prisma.auditLog.findMany({ where, select: { createdAt: true }, take: 100000 }),
    prisma.auditLog.count({ where }),
  ]);
  const daily = new Map();
  for (const l of days) {
    const key = new Date(l.createdAt.getTime() - MANAUS_OFFSET_MS).toISOString().slice(0, 10);
    daily.set(key, (daily.get(key) || 0) + 1);
  }
  res.json({
    total,
    byAction: byAction.map((a) => ({ action: a.action, total: a._count._all })).sort((a, b) => b.total - a.total).slice(0, 15),
    byActor: byActor.map((a) => ({ actor: a.actorName, total: a._count._all })).sort((a, b) => b.total - a.total).slice(0, 10),
    daily: [...daily.entries()].map(([date, n]) => ({ date, total: n })).sort((a, b) => a.date.localeCompare(b.date)),
  });
}

export async function notificationInsights(req, res) {
  const where = parseOsRange(req.query);
  const [byType, readByType] = await Promise.all([
    prisma.notification.groupBy({ by: ["type"], where, _count: { _all: true } }),
    prisma.notification.groupBy({ by: ["type"], where: { ...where, readAt: { not: null } }, _count: { _all: true } }),
  ]);
  const read = new Map(readByType.map((r) => [r.type, r._count._all]));
  const rows = byType.map((r) => ({ type: r.type, total: r._count._all, read: read.get(r.type) || 0 })).sort((a, b) => b.total - a.total);
  const total = rows.reduce((s, r) => s + r.total, 0);
  const readTotal = rows.reduce((s, r) => s + r.read, 0);
  res.json({ total, read: readTotal, readPct: total ? Math.round((readTotal / total) * 100) : null, byType: rows.slice(0, 12) });
}

// ── Avaliações ────────────────────────────────────────────────────────────────
// Taxa de resposta: dos chamados concluídos no período, quantos receberam avaliação
export async function feedbackResponseRate(req, res) {
  const { start, end } = dayRange(req);
  const tickets = await prisma.ticket.findMany({
    where: { status: "COMPLETED", completedAt: { gte: start, lt: end } },
    select: { assignedTech: { select: { id: true, name: true } }, feedback: { select: { id: true } } },
  });
  const byTech = new Map();
  for (const t of tickets) {
    const key = t.assignedTech?.id ?? 0;
    const row = byTech.get(key) || { technicianId: key || null, technician: t.assignedTech?.name ?? "Não atribuído", completed: 0, rated: 0 };
    row.completed += 1;
    if (t.feedback) row.rated += 1;
    byTech.set(key, row);
  }
  const rated = tickets.filter((t) => t.feedback).length;
  res.json({
    completed: tickets.length,
    rated,
    pct: tickets.length ? Math.round((rated / tickets.length) * 100) : null,
    byTechnician: [...byTech.values()]
      .map((r) => ({ ...r, pct: r.completed ? Math.round((r.rated / r.completed) * 100) : null }))
      .sort((a, b) => b.completed - a.completed),
  });
}

// Evolução da nota de cada técnico mês a mês no ano
export async function feedbackTechnicianTrend(req, res) {
  const year = Number(req.query.year) || new Date().getFullYear();
  const rows = await prisma.$queryRaw`
    SELECT f.technicianId, u.name AS techName, DATE_FORMAT(f.createdAt, '%Y-%m') AS month,
           ROUND(AVG(f.rating), 2) AS avgRating, COUNT(*) AS total
    FROM Feedback f
    LEFT JOIN User u ON u.id = f.technicianId
    WHERE f.technicianId IS NOT NULL AND YEAR(f.createdAt) = ${year}
    GROUP BY f.technicianId, u.name, DATE_FORMAT(f.createdAt, '%Y-%m')
    ORDER BY month ASC`;
  const byTech = new Map();
  for (const r of rows) {
    const id = Number(r.technicianId);
    const t = byTech.get(id) || { technicianId: id, technician: r.techName || "—", total: 0, months: {} };
    t.months[r.month] = { avgRating: Number(r.avgRating) || 0, total: Number(r.total) };
    t.total += Number(r.total);
    byTech.set(id, t);
  }
  res.json([...byTech.values()].sort((a, b) => b.total - a.total));
}
