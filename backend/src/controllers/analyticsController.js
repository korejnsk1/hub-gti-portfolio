import { prisma } from "../config/prisma.js";
import { maskCpf } from "../utils/cpf.js";
import { isTicketSlaBreached } from "../utils/slaStatus.js";

export function parseRange(q) {
  const where = {};
  if (q.from || q.to) {
    where.openedAt = {};
    if (q.from) where.openedAt.gte = new Date(q.from);
    if (q.to) where.openedAt.lte = new Date(q.to);
  }
  return where;
}

export function unitScope(user) {
  return user.role === "TECHNICIAN" && user.unitId ? { unitId: user.unitId } : {};
}

export function osUnitScope(user) {
  return user.role === "TECHNICIAN" && user.unitId ? { unitId: user.unitId } : {};
}

export async function ticketsByUnit(req, res) {
  const where = { ...parseRange(req.query), ...unitScope(req.user) };
  const data = await prisma.ticket.groupBy({
    by: ["unitId"],
    where,
    _count: { _all: true },
  });
  const unitIds = data.map((d) => d.unitId).filter(Boolean);
  const units = unitIds.length > 0
    ? await prisma.unit.findMany({ where: { id: { in: unitIds } }, select: { id: true, name: true } })
    : [];
  const map = new Map(units.map((u) => [u.id, u.name]));
  res.json(
    data.map((d) => ({
      unitId: d.unitId,
      unit: d.unitId ? (map.get(d.unitId) || "Unidade removida") : "Sem unidade",
      total: d._count._all,
    })).sort((a, b) => b.total - a.total)
  );
}

export async function ticketsByTechnician(req, res) {
  const where = { ...parseRange(req.query), ...unitScope(req.user) };
  const data = await prisma.ticket.groupBy({
    by: ["assignedTechId"],
    where,
    _count: { _all: true },
  });
  const techIds = data.map((d) => d.assignedTechId).filter(Boolean);
  const techs = techIds.length > 0
    ? await prisma.user.findMany({ where: { id: { in: techIds } }, select: { id: true, name: true } })
    : [];
  const map = new Map(techs.map((t) => [t.id, t.name]));
  res.json(
    data.map((d) => ({
      technicianId: d.assignedTechId,
      technician: d.assignedTechId ? (map.get(d.assignedTechId) || "Técnico removido") : "Não atribuído",
      total: d._count._all,
    })).sort((a, b) => b.total - a.total)
  );
}

export async function ticketsByDepartment(req, res) {
  const where = { ...parseRange(req.query), ...unitScope(req.user) };
  const data = await prisma.ticket.groupBy({
    by: ["department"],
    where,
    _count: { _all: true },
    orderBy: { _count: { department: "desc" } },
  });
  res.json(data.map((d) => ({ department: d.department, total: d._count._all })));
}

export async function ticketsByCategory(req, res) {
  const where = { ...parseRange(req.query), ...unitScope(req.user) };
  const data = await prisma.ticket.groupBy({
    by: ["categoryId"],
    where,
    _count: { _all: true },
  });
  const catIds = data.map((d) => d.categoryId).filter(Boolean);
  const cats = catIds.length > 0
    ? await prisma.category.findMany({ where: { id: { in: catIds } }, select: { id: true, name: true } })
    : [];
  const map = new Map(cats.map((c) => [c.id, c.name]));
  res.json(
    data.map((d) => ({
      categoryId: d.categoryId,
      category: map.get(d.categoryId) || "-",
      total: d._count._all,
    })).sort((a, b) => b.total - a.total)
  );
}

export async function ticketsBySubcategory(req, res) {
  const where = { ...parseRange(req.query), ...unitScope(req.user), subcategoryId: { not: null } };
  const data = await prisma.ticket.groupBy({
    by: ["subcategoryId"],
    where,
    _count: { _all: true },
  });
  const subIds = data.map((d) => d.subcategoryId).filter(Boolean);
  const subs = subIds.length > 0
    ? await prisma.subcategory.findMany({
        where: { id: { in: subIds } },
        select: { id: true, name: true, category: { select: { name: true } } },
      })
    : [];
  const map = new Map(subs.map((s) => [s.id, s]));
  res.json(
    data.map((d) => {
      const s = map.get(d.subcategoryId);
      return {
        subcategoryId: d.subcategoryId,
        subcategory: s?.name || "-",
        category: s?.category?.name || "-",
        total: d._count._all,
      };
    }).sort((a, b) => b.total - a.total)
  );
}

export async function avgResolutionByCategory(req, res) {
  const from   = req.query.from ? new Date(req.query.from) : null;
  const to     = req.query.to   ? new Date(req.query.to)   : null;
  const unitId = req.user.role === "TECHNICIAN" && req.user.unitId ? req.user.unitId : null;

  const rows = await (
    unitId && from && to ? prisma.$queryRaw`
      SELECT t.categoryId, c.name AS categoryName,
             ROUND(AVG(TIMESTAMPDIFF(MINUTE, t.openedAt, t.completedAt))) AS avgMinutes,
             COUNT(*) AS samples
      FROM Ticket t JOIN Category c ON c.id = t.categoryId
      WHERE t.status = 'COMPLETED' AND t.completedAt IS NOT NULL
        AND t.unitId = ${unitId} AND t.openedAt >= ${from} AND t.openedAt <= ${to}
      GROUP BY t.categoryId, c.name`
    : unitId ? prisma.$queryRaw`
      SELECT t.categoryId, c.name AS categoryName,
             ROUND(AVG(TIMESTAMPDIFF(MINUTE, t.openedAt, t.completedAt))) AS avgMinutes,
             COUNT(*) AS samples
      FROM Ticket t JOIN Category c ON c.id = t.categoryId
      WHERE t.status = 'COMPLETED' AND t.completedAt IS NOT NULL AND t.unitId = ${unitId}
      GROUP BY t.categoryId, c.name`
    : from && to ? prisma.$queryRaw`
      SELECT t.categoryId, c.name AS categoryName,
             ROUND(AVG(TIMESTAMPDIFF(MINUTE, t.openedAt, t.completedAt))) AS avgMinutes,
             COUNT(*) AS samples
      FROM Ticket t JOIN Category c ON c.id = t.categoryId
      WHERE t.status = 'COMPLETED' AND t.completedAt IS NOT NULL
        AND t.openedAt >= ${from} AND t.openedAt <= ${to}
      GROUP BY t.categoryId, c.name`
    : prisma.$queryRaw`
      SELECT t.categoryId, c.name AS categoryName,
             ROUND(AVG(TIMESTAMPDIFF(MINUTE, t.openedAt, t.completedAt))) AS avgMinutes,
             COUNT(*) AS samples
      FROM Ticket t JOIN Category c ON c.id = t.categoryId
      WHERE t.status = 'COMPLETED' AND t.completedAt IS NOT NULL
      GROUP BY t.categoryId, c.name`
  );

  res.json(rows.map((r) => ({
    categoryId: Number(r.categoryId),
    category:   r.categoryName || "-",
    avgMinutes: Number(r.avgMinutes),
    samples:    Number(r.samples),
  })).sort((a, b) => b.avgMinutes - a.avgMinutes));
}

export async function topRequesters(req, res) {
  const where = { ...parseRange(req.query), ...unitScope(req.user), openedById: { not: null } };
  const data = await prisma.ticket.groupBy({
    by: ["openedById"],
    where,
    _count: { _all: true },
    orderBy: { _count: { openedById: "desc" } },
    // Sem limite prático: "limit" no query só é respeitado para telas que
    // deliberadamente pedem um recorte (ex: widget "Top 5"); o relatório completo
    // não passa esse parâmetro e recebe todos os solicitantes do período.
    ...(req.query.limit ? { take: Math.min(Number(req.query.limit), 2000) } : {}),
  });
  const ids = data.map((d) => d.openedById);
  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, cpf: true, department: { select: { name: true } } },
  });
  const map = new Map(users.map((u) => [u.id, u]));
  res.json(
    data.map((d) => {
      const u = map.get(d.openedById);
      return {
        userId: d.openedById,
        name: u?.name || "—",
        cpf: u ? maskCpf(u.cpf) : "—",
        department: u?.department?.name || "—",
        total: d._count._all,
      };
    })
  );
}

export async function ticketsByDay(req, res) {
  const start = req.query.from ? new Date(req.query.from) : new Date(Date.now() - 30 * 86400000);
  const end   = req.query.to   ? new Date(req.query.to)   : new Date();
  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);

  const isTech = req.user.role === "TECHNICIAN" && req.user.unitId;
  const rows = isTech
    ? await prisma.$queryRaw`
        SELECT DATE(openedAt) AS day, COUNT(*) AS total
        FROM Ticket
        WHERE openedAt >= ${start} AND openedAt <= ${end} AND unitId = ${req.user.unitId}
        GROUP BY DATE(openedAt)
        ORDER BY day ASC
      `
    : await prisma.$queryRaw`
        SELECT DATE(openedAt) AS day, COUNT(*) AS total
        FROM Ticket
        WHERE openedAt >= ${start} AND openedAt <= ${end}
        GROUP BY DATE(openedAt)
        ORDER BY day ASC
      `;

  // MySQL DATE() returns a JS Date; convert to YYYY-MM-DD string
  const map = new Map(
    rows.map((r) => [
      (r.day instanceof Date ? r.day : new Date(r.day)).toISOString().slice(0, 10),
      Number(r.total),
    ])
  );

  // Fill zeros for days without tickets
  const result = [];
  const cur = new Date(start);
  while (cur <= end) {
    const key = cur.toISOString().slice(0, 10);
    result.push({ date: key, total: map.get(key) ?? 0 });
    cur.setDate(cur.getDate() + 1);
  }

  res.json(result);
}

export async function ticketsByMonth(req, res) {
  const start = req.query.from ? new Date(req.query.from) : new Date(Date.now() - 365 * 86400000);
  const end   = req.query.to   ? new Date(req.query.to)   : new Date();
  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);

  // Status válidos: OPEN, VIEWED, EN_ROUTE, IN_SERVICE, COMPLETED, CANCELADO
  // (o valor "IN_PROGRESS" nunca existiu no enum — o filtro antigo sempre dava 0
  // e chamados em atendimento/cancelados ficavam de fora do detalhamento mensal,
  // aparecendo só somados no "Total")
  const isTech = req.user.role === "TECHNICIAN" && req.user.unitId;
  const rows = isTech
    ? await prisma.$queryRaw`
        SELECT
          DATE_FORMAT(openedAt, '%Y-%m') AS month,
          COUNT(*) AS total,
          SUM(status = 'COMPLETED') AS completed,
          SUM(status = 'OPEN') AS open_count,
          SUM(status IN ('VIEWED', 'EN_ROUTE', 'IN_SERVICE')) AS in_progress,
          SUM(status = 'CANCELADO') AS cancelled
        FROM Ticket
        WHERE openedAt >= ${start} AND openedAt <= ${end} AND unitId = ${req.user.unitId}
        GROUP BY DATE_FORMAT(openedAt, '%Y-%m')
        ORDER BY month ASC
      `
    : await prisma.$queryRaw`
        SELECT
          DATE_FORMAT(openedAt, '%Y-%m') AS month,
          COUNT(*) AS total,
          SUM(status = 'COMPLETED') AS completed,
          SUM(status = 'OPEN') AS open_count,
          SUM(status IN ('VIEWED', 'EN_ROUTE', 'IN_SERVICE')) AS in_progress,
          SUM(status = 'CANCELADO') AS cancelled
        FROM Ticket
        WHERE openedAt >= ${start} AND openedAt <= ${end}
        GROUP BY DATE_FORMAT(openedAt, '%Y-%m')
        ORDER BY month ASC
      `;

  res.json(rows.map((r) => ({
    month:      r.month,
    total:      Number(r.total),
    completed:  Number(r.completed),
    open:       Number(r.open_count),
    inProgress: Number(r.in_progress),
    cancelled:  Number(r.cancelled),
  })));
}

export async function avgResolutionByUnit(req, res) {
  const from   = req.query.from ? new Date(req.query.from) : null;
  const to     = req.query.to   ? new Date(req.query.to)   : null;
  const unitId = req.user.role === "TECHNICIAN" && req.user.unitId ? req.user.unitId : null;

  const rows = await (
    unitId && from && to ? prisma.$queryRaw`
      SELECT t.unitId, u.name AS unitName,
             ROUND(AVG(TIMESTAMPDIFF(MINUTE, t.openedAt, t.completedAt))) AS avgMinutes,
             COUNT(*) AS samples
      FROM Ticket t LEFT JOIN Unit u ON u.id = t.unitId
      WHERE t.status = 'COMPLETED' AND t.completedAt IS NOT NULL
        AND t.unitId = ${unitId} AND t.openedAt >= ${from} AND t.openedAt <= ${to}
      GROUP BY t.unitId, u.name`
    : unitId ? prisma.$queryRaw`
      SELECT t.unitId, u.name AS unitName,
             ROUND(AVG(TIMESTAMPDIFF(MINUTE, t.openedAt, t.completedAt))) AS avgMinutes,
             COUNT(*) AS samples
      FROM Ticket t LEFT JOIN Unit u ON u.id = t.unitId
      WHERE t.status = 'COMPLETED' AND t.completedAt IS NOT NULL AND t.unitId = ${unitId}
      GROUP BY t.unitId, u.name`
    : from && to ? prisma.$queryRaw`
      SELECT t.unitId, u.name AS unitName,
             ROUND(AVG(TIMESTAMPDIFF(MINUTE, t.openedAt, t.completedAt))) AS avgMinutes,
             COUNT(*) AS samples
      FROM Ticket t LEFT JOIN Unit u ON u.id = t.unitId
      WHERE t.status = 'COMPLETED' AND t.completedAt IS NOT NULL
        AND t.openedAt >= ${from} AND t.openedAt <= ${to}
      GROUP BY t.unitId, u.name`
    : prisma.$queryRaw`
      SELECT t.unitId, u.name AS unitName,
             ROUND(AVG(TIMESTAMPDIFF(MINUTE, t.openedAt, t.completedAt))) AS avgMinutes,
             COUNT(*) AS samples
      FROM Ticket t LEFT JOIN Unit u ON u.id = t.unitId
      WHERE t.status = 'COMPLETED' AND t.completedAt IS NOT NULL
      GROUP BY t.unitId, u.name`
  );

  res.json(rows.map((r) => ({
    unitId:     r.unitId ? Number(r.unitId) : null,
    unit:       r.unitName || "Sem unidade",
    avgMinutes: Number(r.avgMinutes),
    samples:    Number(r.samples),
  })).sort((a, b) => b.avgMinutes - a.avgMinutes));
}

// ── SLA — cumprimento de prazo dos chamados ──────────────────────────────────
export async function ticketsSla(req, res) {
  const where = { ...parseRange(req.query), ...unitScope(req.user), slaDeadline: { not: null } };
  const tickets = await prisma.ticket.findMany({
    where,
    select: { status: true, slaDeadline: true, completedAt: true },
  });

  const now = new Date();
  let completedOnTime = 0, completedLate = 0, openBreached = 0, openWithinDeadline = 0, cancelled = 0, paused = 0;
  let overrunMinutesSum = 0, overrunSamples = 0;

  for (const t of tickets) {
    if (t.status === "CANCELADO") {
      cancelled++;
    } else if (t.status === "PAUSADO" || t.status === "MANUTENCAO") {
      // Prazo não corre enquanto pausado/em manutenção — não conta como atrasado nem no prazo
      paused++;
    } else if (t.status === "COMPLETED" && t.completedAt) {
      if (t.completedAt <= t.slaDeadline) {
        completedOnTime++;
      } else {
        completedLate++;
        overrunMinutesSum += (t.completedAt - t.slaDeadline) / 60000;
        overrunSamples++;
      }
    } else {
      if (t.slaDeadline < now) {
        openBreached++;
        overrunMinutesSum += (now - t.slaDeadline) / 60000;
        overrunSamples++;
      } else {
        openWithinDeadline++;
      }
    }
  }

  const completedTotal = completedOnTime + completedLate;
  res.json({
    withSla:            tickets.length,
    completedOnTime,
    completedLate,
    openBreached,
    openWithinDeadline,
    cancelled,
    paused,
    onTimePct:          completedTotal ? Math.round((completedOnTime / completedTotal) * 1000) / 10 : null,
    avgOverrunMinutes:  overrunSamples ? Math.round(overrunMinutesSum / overrunSamples) : 0,
  });
}

// ── SLA segmentado por núcleo ─────────────────────────────────────────────────
export async function ticketsSlaByUnit(req, res) {
  const where = { ...parseRange(req.query), ...unitScope(req.user), slaDeadline: { not: null } };
  const tickets = await prisma.ticket.findMany({
    where,
    select: { status: true, slaDeadline: true, completedAt: true, unit: { select: { id: true, name: true } } },
  });

  const now = new Date();
  const byUnit = new Map();
  function bucket(unit) {
    const key = unit?.id ?? "none";
    if (!byUnit.has(key)) {
      byUnit.set(key, { unit: unit?.name ?? "Sem núcleo", completedOnTime: 0, completedLate: 0, openBreached: 0, openWithinDeadline: 0, cancelled: 0, paused: 0 });
    }
    return byUnit.get(key);
  }

  for (const t of tickets) {
    const b = bucket(t.unit);
    if (t.status === "CANCELADO") {
      b.cancelled++;
    } else if (t.status === "PAUSADO" || t.status === "MANUTENCAO") {
      b.paused++;
    } else if (t.status === "COMPLETED" && t.completedAt) {
      if (t.completedAt <= t.slaDeadline) b.completedOnTime++;
      else b.completedLate++;
    } else {
      if (t.slaDeadline < now) b.openBreached++;
      else b.openWithinDeadline++;
    }
  }

  res.json(
    Array.from(byUnit.values())
      .map((b) => {
        const completedTotal = b.completedOnTime + b.completedLate;
        return {
          ...b,
          withSla:   b.completedOnTime + b.completedLate + b.openBreached + b.openWithinDeadline + b.cancelled + b.paused,
          onTimePct: completedTotal ? Math.round((b.completedOnTime / completedTotal) * 1000) / 10 : null,
        };
      })
      .sort((a, b) => b.withSla - a.withSla)
  );
}

// ── Dados analíticos — listagem detalhada para anexo do relatório ───────────
export async function ticketsDetail(req, res) {
  const where = { ...parseRange(req.query), ...unitScope(req.user) };
  const tickets = await prisma.ticket.findMany({
    where,
    select: {
      ticketNumber:  true,
      status:        true,
      priority:      true,
      department:    true,
      openedAt:      true,
      completedAt:   true,
      slaDeadline:   true,
      category:      { select: { name: true } },
      subcategory:   { select: { name: true } },
      assignedTech:  { select: { name: true } },
      unit:          { select: { name: true } },
    },
    orderBy: { openedAt: "asc" },
    take: 5000,
  });

  res.json(tickets.map((t) => {
    const breached = t.slaDeadline ? isTicketSlaBreached(t) : null;
    return {
      ticketNumber: t.ticketNumber,
      status:       t.status,
      priority:     t.priority,
      department:   t.department,
      unit:         t.unit?.name ?? "Sem núcleo",
      category:     t.category?.name    ?? "-",
      subcategory:  t.subcategory?.name ?? "-",
      technician:   t.assignedTech?.name ?? "Não atribuído",
      openedAt:     t.openedAt,
      completedAt:  t.completedAt,
      slaBreached:  breached,
    };
  }));
}

export async function osDetail(req, res) {
  const where = { ...parseOsRange(req.query), ...osUnitScope(req.user) };
  const orders = await prisma.workOrder.findMany({
    where,
    select: {
      osNumber:    true,
      status:      true,
      createdAt:   true,
      concludedAt: true,
      tipo:        { select: { name: true } },
      unit:        { select: { name: true } },
    },
    orderBy: { createdAt: "asc" },
    take: 5000,
  });

  res.json(orders.map((o) => ({
    osNumber:    o.osNumber,
    status:      o.status,
    label:       OS_STATUS_LABELS[o.status] || o.status,
    tipo:        o.tipo?.name ?? "-",
    unit:        o.unit?.name ?? "Sem núcleo",
    createdAt:   o.createdAt,
    concludedAt: o.concludedAt,
  })));
}

// ── Totais do período — usado para comparação com período anterior ──────────
export async function periodTotals(req, res) {
  const ticketWhere = { ...parseRange(req.query), ...unitScope(req.user) };
  const osWhere      = { ...parseOsRange(req.query), ...osUnitScope(req.user) };

  const [ticketsTotal, ticketsCompleted, osTotal, osConcluida, completedTickets] = await Promise.all([
    prisma.ticket.count({ where: ticketWhere }),
    prisma.ticket.count({ where: { ...ticketWhere, status: "COMPLETED" } }),
    prisma.workOrder.count({ where: osWhere }),
    prisma.workOrder.count({ where: { ...osWhere, status: "CONCLUIDA" } }),
    prisma.ticket.findMany({
      where: { ...ticketWhere, status: "COMPLETED", completedAt: { not: null } },
      select: { openedAt: true, completedAt: true },
    }),
  ]);

  const avgResolutionMinutes = completedTickets.length
    ? Math.round(completedTickets.reduce((s, t) => s + (t.completedAt - t.openedAt) / 60000, 0) / completedTickets.length)
    : 0;

  res.json({ ticketsTotal, ticketsCompleted, osTotal, osConcluida, avgResolutionMinutes });
}

export async function otherReclassified(req, res) {
  const where = {
    ...parseRange(req.query),
    ...unitScope(req.user),
    freeTextDescription: { not: null },
  };
  const tickets = await prisma.ticket.findMany({
    where,
    select: {
      id: true,
      ticketNumber: true,
      freeTextDescription: true,
      category: { select: { name: true } },
    },
    take: 2000,
  });
  res.json(tickets);
}

// ── Feedback Analytics (ADMIN only) ──────────────────────────────────────────

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

// Resolve o período de feedback a partir de from/to (prioridade) ou month (fallback,
// default mês corrente) — permite os mesmos endpoints atenderem tanto a navegação
// mensal existente quanto um intervalo customizado, sem quebrar chamadas antigas.
export function feedbackRange(req) {
  const { from, to, month } = req.query;
  if (from) {
    return {
      start: new Date(`${from}T00:00:00`),
      end:   to ? new Date(`${to}T23:59:59.999`) : new Date(),
    };
  }
  const m = month || currentMonth();
  const start = new Date(`${m}-01T00:00:00`);
  const end = new Date(start);
  end.setMonth(end.getMonth() + 1);
  return { start, end };
}

export async function feedbackSummary(req, res) {
  const { start, end } = feedbackRange(req);
  const rows = await prisma.$queryRaw`
    SELECT
      COUNT(*)               AS total,
      ROUND(AVG(rating), 2)  AS avgRating,
      SUM(rating = 1)        AS star1,
      SUM(rating = 2)        AS star2,
      SUM(rating = 3)        AS star3,
      SUM(rating = 4)        AS star4,
      SUM(rating = 5)        AS star5
    FROM Feedback
    WHERE createdAt >= ${start} AND createdAt < ${end}`;
  const r = rows[0];
  res.json({
    total:     Number(r.total),
    avgRating: Number(r.avgRating) || 0,
    dist: [1, 2, 3, 4, 5].map((n) => ({ star: n, count: Number(r[`star${n}`]) || 0 })),
  });
}

export async function feedbackByTechnician(req, res) {
  const { start, end } = feedbackRange(req);
  const rows = await prisma.$queryRaw`
    SELECT
      f.technicianId,
      u.name              AS techName,
      ROUND(AVG(f.rating), 2) AS avgRating,
      COUNT(*)            AS total
    FROM Feedback f
    LEFT JOIN User u ON u.id = f.technicianId
    WHERE f.technicianId IS NOT NULL
      AND f.createdAt >= ${start} AND f.createdAt < ${end}
    GROUP BY f.technicianId, u.name
    ORDER BY avgRating DESC`;
  res.json(rows.map((r) => ({
    technicianId: r.technicianId ? Number(r.technicianId) : null,
    technician:   r.techName || "—",
    avgRating:    Number(r.avgRating) || 0,
    total:        Number(r.total),
  })));
}

export async function feedbackByCategory(req, res) {
  const { start, end } = feedbackRange(req);
  const rows = await prisma.$queryRaw`
    SELECT
      t.categoryId,
      c.name              AS categoryName,
      ROUND(AVG(f.rating), 2) AS avgRating,
      COUNT(*)            AS total
    FROM Feedback f
    JOIN Ticket t ON t.id = f.ticketId
    JOIN Category c ON c.id = t.categoryId
    WHERE f.createdAt >= ${start} AND f.createdAt < ${end}
    GROUP BY t.categoryId, c.name
    ORDER BY avgRating DESC`;
  res.json(rows.map((r) => ({
    categoryId: Number(r.categoryId),
    category:   r.categoryName || "—",
    avgRating:  Number(r.avgRating) || 0,
    total:      Number(r.total),
  })));
}

export async function feedbackByDepartment(req, res) {
  const { start, end } = feedbackRange(req);
  const rows = await prisma.$queryRaw`
    SELECT
      t.department,
      ROUND(AVG(f.rating), 2) AS avgRating,
      COUNT(*)            AS total
    FROM Feedback f
    JOIN Ticket t ON t.id = f.ticketId
    WHERE t.department IS NOT NULL AND t.department != ''
      AND f.createdAt >= ${start} AND f.createdAt < ${end}
    GROUP BY t.department
    ORDER BY avgRating DESC`;
  res.json(rows.map((r) => ({
    department: r.department || "—",
    avgRating:  Number(r.avgRating) || 0,
    total:      Number(r.total),
  })));
}

export async function feedbackByNucleo(req, res) {
  const { start, end } = feedbackRange(req);
  const rows = await prisma.$queryRaw`
    SELECT
      t.nucleoResponsavel AS nucleo,
      ROUND(AVG(f.rating), 2) AS avgRating,
      COUNT(*)            AS total
    FROM Feedback f
    JOIN Ticket t ON t.id = f.ticketId
    WHERE t.nucleoResponsavel IS NOT NULL
      AND f.createdAt >= ${start} AND f.createdAt < ${end}
    GROUP BY t.nucleoResponsavel
    ORDER BY avgRating DESC`;
  res.json(rows.map((r) => ({
    nucleo:    r.nucleo,
    avgRating: Number(r.avgRating) || 0,
    total:     Number(r.total),
  })));
}

export async function feedbackByMonth(req, res) {
  const year = Number(req.query.year) || new Date().getFullYear();
  const rows = await prisma.$queryRaw`
    SELECT
      DATE_FORMAT(createdAt, '%Y-%m') AS month,
      ROUND(AVG(rating), 2)           AS avgRating,
      COUNT(*)                        AS total
    FROM Feedback
    WHERE YEAR(createdAt) = ${year}
    GROUP BY DATE_FORMAT(createdAt, '%Y-%m')
    ORDER BY month ASC`;
  res.json(rows.map((r) => ({
    month:     r.month,
    avgRating: Number(r.avgRating) || 0,
    total:     Number(r.total),
  })));
}

export async function feedbackComments(req, res) {
  const { limit: lim, offset: off, minRating, maxRating, q, sort } = req.query;
  const { start, end } = feedbackRange(req);

  const commentFilter = { not: null };
  if (q && q.trim()) commentFilter.contains = q.trim();

  const ratingFilter = {};
  if (minRating) ratingFilter.gte = Number(minRating);
  if (maxRating) ratingFilter.lte = Number(maxRating);

  const where = {
    comment:   commentFilter,
    createdAt: { gte: start, lt: end },
    ...(Object.keys(ratingFilter).length ? { rating: ratingFilter } : {}),
  };

  const ORDER_BY = {
    recent:      [{ createdAt: "desc" }],
    oldest:      [{ createdAt: "asc"  }],
    rating_desc: [{ rating: "desc" }, { createdAt: "desc" }],
    rating_asc:  [{ rating: "asc"  }, { createdAt: "desc" }],
  };
  const orderBy = ORDER_BY[sort] || ORDER_BY.recent;

  const take = Math.min(Number(lim) || 30, 2000);
  const skip = Math.max(Number(off) || 0, 0);

  const [rows, total] = await Promise.all([
    prisma.feedback.findMany({
      where,
      orderBy,
      take,
      skip,
      include: {
        ticket: {
          select: {
            ticketNumber: true,
            requesterName: true,
            department: true,
            nucleoResponsavel: true,
          },
        },
        technician:   { select: { name: true } },
        adminResponseBy: { select: { name: true } },
      },
    }),
    prisma.feedback.count({ where }),
  ]);

  res.json({
    total,
    items: rows.map((f) => ({
      id:                f.id,
      rating:            f.rating,
      comment:           f.comment,
      createdAt:         f.createdAt,
      ticketNumber:      f.ticket?.ticketNumber ?? null,
      requester:         f.ticket?.requesterName ?? null,
      department:        f.ticket?.department ?? null,
      nucleo:            f.ticket?.nucleoResponsavel ?? null,
      technician:        f.technician?.name ?? null,
      adminResponse:     f.adminResponse,
      adminResponseAt:   f.adminResponseAt,
      adminResponseBy:   f.adminResponseBy?.name ?? null,
    })),
  });
}

export async function respondToFeedback(req, res) {
  const id = Number(req.params.id);
  const { response } = req.body || {};
  const text = typeof response === "string" ? response.trim() : "";

  const feedback = await prisma.feedback.findUnique({ where: { id } });
  if (!feedback) return res.status(404).json({ error: "Avaliação não encontrada" });

  const updated = await prisma.feedback.update({
    where: { id },
    data: text
      ? { adminResponse: text, adminResponseAt: new Date(), adminResponseById: req.user.id }
      : { adminResponse: null, adminResponseAt: null, adminResponseById: null },
    include: { adminResponseBy: { select: { name: true } } },
  });

  res.json({
    id:              updated.id,
    adminResponse:   updated.adminResponse,
    adminResponseAt: updated.adminResponseAt,
    adminResponseBy: updated.adminResponseBy?.name ?? null,
  });
}

// Anula (remove) uma avaliação — o ticket volta a poder ser avaliado, e a nota
// some das médias/estatísticas. Sem flag de "voided" no schema — feedback ruim
// tem valor legítimo para a gestão, então isso é reservado para casos de
// avaliação indevida (ex: enviada por alguém que não era o solicitante real).
export async function voidFeedback(req, res) {
  const id = Number(req.params.id);
  const feedback = await prisma.feedback.findUnique({ where: { id } });
  if (!feedback) return res.status(404).json({ error: "Avaliação não encontrada" });

  await prisma.feedback.delete({ where: { id } });
  res.json({ ok: true });
}

// ── OS Analytics ──────────────────────────────────────────────────────────────

export function parseOsRange(q) {
  const where = {};
  if (q.from || q.to) {
    where.createdAt = {};
    if (q.from) where.createdAt.gte = new Date(q.from);
    if (q.to)   where.createdAt.lte = new Date(q.to);
  }
  return where;
}

const OS_STATUS_LABELS = {
  ABERTA:       "Aberta",
  EM_ANDAMENTO: "Em Andamento",
  CONCLUIDA:    "Concluída",
  CANCELADA:    "Cancelada",
};

export async function osByStatus(req, res) {
  const where = { ...parseOsRange(req.query), ...osUnitScope(req.user) };
  const data = await prisma.workOrder.groupBy({
    by: ["status"],
    where,
    _count: { _all: true },
  });
  res.json(data.map((d) => ({
    status: d.status,
    label:  OS_STATUS_LABELS[d.status] || d.status,
    total:  d._count._all,
  })).sort((a, b) => b.total - a.total));
}

export async function osByTipo(req, res) {
  const where = { ...parseOsRange(req.query), ...osUnitScope(req.user) };
  const data = await prisma.workOrder.groupBy({
    by: ["tipoId"],
    where,
    _count: { _all: true },
    orderBy: { _count: { tipoId: "desc" } },
  });
  const tipoIds = data.map((d) => d.tipoId).filter(Boolean);
  const tipos = tipoIds.length > 0
    ? await prisma.workOrderType.findMany({ where: { id: { in: tipoIds } }, select: { id: true, name: true, color: true } })
    : [];
  const tipoMap = Object.fromEntries(tipos.map((t) => [t.id, t]));
  res.json(data.map((d) => ({
    tipoId: d.tipoId,
    label:  tipoMap[d.tipoId]?.name || `Tipo #${d.tipoId}`,
    color:  tipoMap[d.tipoId]?.color || "#6366f1",
    total:  d._count._all,
  })));
}

export async function osByUnit(req, res) {
  const where = { ...parseOsRange(req.query), ...osUnitScope(req.user) };
  const data = await prisma.workOrder.groupBy({
    by: ["unitId"],
    where,
    _count: { _all: true },
  });
  const unitIds = data.map((d) => d.unitId).filter(Boolean);
  const units = unitIds.length > 0
    ? await prisma.unit.findMany({ where: { id: { in: unitIds } }, select: { id: true, name: true } })
    : [];
  const map = new Map(units.map((u) => [u.id, u.name]));
  res.json(data.map((d) => ({
    unitId: d.unitId,
    unit:   d.unitId ? (map.get(d.unitId) || "Desconhecido") : "Sem núcleo",
    total:  d._count._all,
  })).sort((a, b) => b.total - a.total));
}

export async function osByTecnico(req, res) {
  const start = req.query.from ? new Date(req.query.from) : new Date(Date.now() - 365 * 86400000);
  const end   = req.query.to   ? new Date(req.query.to)   : new Date();
  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);

  const isTech = req.user.role === "TECHNICIAN" && req.user.unitId;
  const rows = isTech
    ? await prisma.$queryRaw`
        SELECT ot.userId, COUNT(*) AS total
        FROM OsTecnico ot
        JOIN WorkOrder wo ON wo.id = ot.osId
        WHERE wo.createdAt >= ${start} AND wo.createdAt <= ${end} AND wo.unitId = ${req.user.unitId}
        GROUP BY ot.userId
        ORDER BY total DESC
      `
    : await prisma.$queryRaw`
        SELECT ot.userId, COUNT(*) AS total
        FROM OsTecnico ot
        JOIN WorkOrder wo ON wo.id = ot.osId
        WHERE wo.createdAt >= ${start} AND wo.createdAt <= ${end}
        GROUP BY ot.userId
        ORDER BY total DESC
      `;

  const ids = rows.map((r) => Number(r.userId));
  const users = ids.length > 0
    ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
    : [];
  const map = new Map(users.map((u) => [u.id, u.name]));

  res.json(rows.map((r) => ({
    userId:  Number(r.userId),
    tecnico: map.get(Number(r.userId)) || "-",
    total:   Number(r.total),
  })));
}

export async function osByMonth(req, res) {
  const start = req.query.from ? new Date(req.query.from) : new Date(Date.now() - 365 * 86400000);
  const end   = req.query.to   ? new Date(req.query.to)   : new Date();
  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);

  const isTech = req.user.role === "TECHNICIAN" && req.user.unitId;
  const rows = isTech
    ? await prisma.$queryRaw`
        SELECT
          DATE_FORMAT(createdAt, '%Y-%m') AS month,
          COUNT(*) AS total,
          SUM(status = 'CONCLUIDA')    AS concluida,
          SUM(status = 'ABERTA')       AS aberta,
          SUM(status = 'EM_ANDAMENTO') AS em_andamento,
          SUM(status = 'CANCELADA')    AS cancelada
        FROM WorkOrder
        WHERE createdAt >= ${start} AND createdAt <= ${end} AND unitId = ${req.user.unitId}
        GROUP BY DATE_FORMAT(createdAt, '%Y-%m')
        ORDER BY month ASC
      `
    : await prisma.$queryRaw`
        SELECT
          DATE_FORMAT(createdAt, '%Y-%m') AS month,
          COUNT(*) AS total,
          SUM(status = 'CONCLUIDA')    AS concluida,
          SUM(status = 'ABERTA')       AS aberta,
          SUM(status = 'EM_ANDAMENTO') AS em_andamento,
          SUM(status = 'CANCELADA')    AS cancelada
        FROM WorkOrder
        WHERE createdAt >= ${start} AND createdAt <= ${end}
        GROUP BY DATE_FORMAT(createdAt, '%Y-%m')
        ORDER BY month ASC
      `;

  res.json(rows.map((r) => ({
    month:       r.month,
    total:       Number(r.total),
    concluida:   Number(r.concluida),
    aberta:      Number(r.aberta),
    emAndamento: Number(r.em_andamento),
    cancelada:   Number(r.cancelada),
  })));
}

const ASSET_STATUS_LABELS = {
  ATIVO:      "Ativo",
  INATIVO:    "Inativo",
  MANUTENCAO: "Em Manutenção",
  RECOLHIDO:  "Recolhido",
};

// Ativos não são eventos ao longo de um período (como chamados/OS) — são estado atual
// do parqueamento, então este resumo não aceita from/to, reflete sempre o momento atual.
export async function assetsSummary(req, res) {
  const assets = await prisma.asset.findMany({
    select: {
      status: true,
      setor:  true,
      subcategory: {
        select: {
          name: true,
          category: { select: { name: true, department: { select: { name: true } } } },
        },
      },
    },
  });

  function tally(list, keyFn, limit) {
    const map = new Map();
    for (const item of list) {
      const key = keyFn(item);
      if (!key) continue;
      map.set(key, (map.get(key) || 0) + 1);
    }
    const rows = [...map.entries()].map(([label, total]) => ({ label, total })).sort((a, b) => b.total - a.total);
    return limit ? rows.slice(0, limit) : rows;
  }

  res.json({
    total:         assets.length,
    byStatus:      tally(assets, (a) => ASSET_STATUS_LABELS[a.status] || a.status),
    bySubcategory: tally(assets, (a) => a.subcategory?.name, 15),
    byCategory:    tally(assets, (a) => a.subcategory?.category?.name),
    byDepartment:  tally(assets, (a) => a.subcategory?.category?.department?.name),
    bySetor:       tally(assets, (a) => a.setor, 10),
  });
}
