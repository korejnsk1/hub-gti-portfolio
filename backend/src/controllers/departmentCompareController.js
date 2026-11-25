import { prisma } from "../config/prisma.js";
import { GTI_STAFF_WHERE } from "../utils/sector.js";

// Relatório "Por setor": compara dois meses (A e B) para um ou mais setores (dados
// compilados) e, opcionalmente, um único técnico.
//
// Regras de recorte (mantidas iguais às das outras abas de Relatórios para os números
// baterem entre si):
//  - Chamados entram pelo mês de ABERTURA (openedAt), como em parseRange/analyticsController.
//  - Avaliações entram pelo mês em que foram ENVIADAS (Feedback.createdAt), como na aba
//    "Avaliações", e usam o técnico gravado na própria avaliação (snapshot).
//  - Chamados CANCELADOS ficam fora de todas as contagens e médias.
//  - Setor = Ticket.departmentId; chamados antigos sem departmentId caem no setor pelo nome.
//  - Filtro de técnico: chamados atribuídos a ele (Ticket.assignedTechId) e avaliações cujo
//    técnico gravado é ele (Feedback.technicianId).

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const LIST_LIMIT = 100;
const TREND_MONTHS = 6;
const MAX_DEPARTMENTS = 200;

function monthRange(m) {
  const start = new Date(`${m}-01T00:00:00`);
  const end = new Date(start);
  end.setMonth(end.getMonth() + 1);
  return { start, end };
}

function monthKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function shiftMonth(m, delta) {
  const d = new Date(`${m}-01T00:00:00`);
  d.setMonth(d.getMonth() + delta);
  return monthKey(d);
}

// scope = { depts: [{id, name}], techId: number | null }
function ticketScope(scope) {
  return {
    OR: [
      { departmentId: { in: scope.depts.map((d) => d.id) } },
      { departmentId: null, department: { in: scope.depts.map((d) => d.name) } },
    ],
    ...(scope.techId ? { assignedTechId: scope.techId } : {}),
  };
}

function feedbackScope(scope) {
  return {
    ticket: ticketScope({ depts: scope.depts, techId: null }),
    ...(scope.techId ? { technicianId: scope.techId } : {}),
  };
}

const minutes = (ms) => ms / 60000;
const avg = (arr) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : null);
const round1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const round2 = (v) => (v == null ? null : Math.round(v * 100) / 100);

// Chaves de agrupamento — compartilhadas entre a agregação e o drill-down, para a lista
// de chamados aberta ao clicar numa linha sempre bater com o número mostrado na tabela.
function ticketKeys(t) {
  return {
    subcategory: t.subcategoryId ? `s${t.subcategoryId}` : `c${t.categoryId}-sem`,
    category:    `c${t.categoryId}`,
    requester:   t.openedById ? `u${t.openedById}` : `g${t.requesterCpf}`,
    department:  t.departmentId ? `d${t.departmentId}` : `n${t.department}`,
    technician:  t.assignedTechId ? `t${t.assignedTechId}` : null,
  };
}

async function fetchTickets(scope, month) {
  const { start, end } = monthRange(month);
  const tickets = await prisma.ticket.findMany({
    where: { ...ticketScope(scope), openedAt: { gte: start, lt: end }, status: { not: "CANCELADO" } },
    select: {
      id: true, ticketNumber: true, status: true,
      departmentId: true, department: true,
      categoryId: true, category: { select: { name: true } },
      subcategoryId: true, subcategory: { select: { name: true } },
      openedById: true, openedBy: { select: { name: true } },
      requesterName: true, requesterCpf: true,
      assignedTechId: true, assignedTech: { select: { name: true } },
      openedAt: true, enRouteAt: true, inServiceAt: true, completedAt: true, slaStartAt: true, slaDeadline: true,
    },
    orderBy: { openedAt: "asc" },
  });
  // Chamado antigo sem departmentId: resolve pelo nome, para entrar na mesma linha do setor
  const idByName = new Map(scope.depts.map((d) => [d.name, d.id]));
  return tickets.map((t) => (t.departmentId ? t : { ...t, departmentId: idByName.get(t.department) ?? null }));
}

async function fetchFeedbacks(scope, month) {
  const { start, end } = monthRange(month);
  return prisma.feedback.findMany({
    where: { createdAt: { gte: start, lt: end }, ...feedbackScope(scope) },
    select: {
      rating: true,
      technicianId: true, technician: { select: { name: true } },
      ticket: { select: { nucleoResponsavel: true } },
    },
  });
}

function summarize(tickets, feedbacks) {
  const completed = tickets.filter((t) => t.status === "COMPLETED" && t.completedAt);

  const totals = completed.map((t) => minutes(t.completedAt - t.openedAt)).filter((v) => v >= 0);

  // Espera = abertura → início do atendimento; execução = início → conclusão.
  // Início = em atendimento, ou a caminho quando o chamado pulou essa etapa.
  const waits = [], execs = [];
  for (const t of completed) {
    const started = t.inServiceAt ?? t.enRouteAt;
    if (!started || started < t.openedAt || t.completedAt < started) continue;
    waits.push(minutes(started - t.openedAt));
    execs.push(minutes(t.completedAt - started));
  }

  const withSla = completed.filter((t) => t.slaStartAt && t.slaDeadline);
  const onTime = withSla.filter((t) => t.completedAt <= t.slaDeadline).length;

  return {
    total:           tickets.length,
    completed:       completed.length,
    avgTotalMinutes: round1(avg(totals)),
    avgWaitMinutes:  round1(avg(waits)),
    avgExecMinutes:  round1(avg(execs)),
    timeSamples:     waits.length,
    slaPct:          withSla.length ? round1((onTime / withSla.length) * 100) : null,
    slaSamples:      withSla.length,
    avgRating:       round2(avg(feedbacks.map((f) => f.rating))),
    ratingCount:     feedbacks.length,
  };
}

// Agrupa em Map<key, { label, ...métricas }>
function groupTickets(tickets, kind) {
  const map = new Map();
  const completedOnly = kind === "technician";
  for (const t of tickets) {
    if (completedOnly && !(t.status === "COMPLETED" && t.completedAt)) continue;
    const key = ticketKeys(t)[kind];
    if (!key) continue;

    let label;
    if (kind === "subcategory") label = t.subcategory?.name ?? `${t.category?.name ?? "—"} (sem subcategoria)`;
    else if (kind === "category") label = t.category?.name ?? "—";
    else if (kind === "requester") label = t.openedBy?.name ?? t.requesterName ?? "—";
    else if (kind === "department") label = t.department || "—";
    else label = t.assignedTech?.name ?? "—";

    let row = map.get(key);
    if (!row) {
      row = { label, count: 0, _mins: [] };
      if (kind === "subcategory") row.category = t.category?.name ?? "—";
      map.set(key, row);
    }
    row.count++;
    if (t.status === "COMPLETED" && t.completedAt) row._mins.push(minutes(t.completedAt - t.openedAt));
  }
  for (const row of map.values()) {
    row.avgMinutes = round1(avg(row._mins));
    delete row._mins;
  }
  return map;
}

function groupRatings(feedbacks, kind) {
  const map = new Map();
  for (const f of feedbacks) {
    let key, label;
    if (kind === "technician") {
      if (!f.technicianId) continue;
      key = `t${f.technicianId}`; label = f.technician?.name ?? "—";
    } else {
      const n = f.ticket?.nucleoResponsavel;
      key = n ?? "sem"; label = n ?? "Sem núcleo";
    }
    const row = map.get(key) ?? { label, _sum: 0, count: 0 };
    row._sum += f.rating;
    row.count++;
    map.set(key, row);
  }
  for (const row of map.values()) {
    row.avgRating = round2(row._sum / row.count);
    delete row._sum;
  }
  return map;
}

// Junta os dois meses numa lista única: { key, label, a, b } (a/b = métricas ou null).
// Ordena pelo mês B (o analisado), depois pelo A, para o ranking refletir o foco da tela.
function merge(mapA, mapB, sortBy, limit = LIST_LIMIT) {
  const keys = new Set([...mapA.keys(), ...mapB.keys()]);
  const strip = (r) => { if (!r) return null; const { label, category, ...rest } = r; return rest; };
  const rows = [...keys].map((key) => {
    const ra = mapA.get(key), rb = mapB.get(key);
    const { label, category } = rb ?? ra;
    return { key, label, ...(category ? { category } : {}), a: strip(ra), b: strip(rb) };
  });
  const v = (m) => (m?.[sortBy] ?? -Infinity);
  rows.sort((x, y) => v(y.b) - v(x.b) || v(y.a) - v(x.a) || x.label.localeCompare(y.label, "pt-BR"));
  return rows.slice(0, limit);
}

async function loadMonth(scope, month) {
  const [tickets, feedbacks] = await Promise.all([fetchTickets(scope, month), fetchFeedbacks(scope, month)]);
  return {
    summary:       summarize(tickets, feedbacks),
    departments:   groupTickets(tickets, "department"),
    subcategories: groupTickets(tickets, "subcategory"),
    categories:    groupTickets(tickets, "category"),
    requesters:    groupTickets(tickets, "requester"),
    techAttended:  groupTickets(tickets, "technician"),
    techRatings:   groupRatings(feedbacks, "technician"),
    nucleoRatings: groupRatings(feedbacks, "nucleo"),
  };
}

// Série dos últimos meses (terminando em `lastMonth`) para o gráfico de tendência.
async function loadTrend(scope, lastMonth) {
  const months = Array.from({ length: TREND_MONTHS }, (_, i) => shiftMonth(lastMonth, i - (TREND_MONTHS - 1)));
  const { start } = monthRange(months[0]);
  const { end } = monthRange(lastMonth);

  const [tickets, feedbacks] = await Promise.all([
    prisma.ticket.findMany({
      where: { ...ticketScope(scope), openedAt: { gte: start, lt: end }, status: { not: "CANCELADO" } },
      select: { openedAt: true, status: true, completedAt: true },
    }),
    prisma.feedback.findMany({
      where: { createdAt: { gte: start, lt: end }, ...feedbackScope(scope) },
      select: { createdAt: true, rating: true },
    }),
  ]);

  const buckets = new Map(months.map((m) => [m, { month: m, total: 0, _mins: [], _ratings: [] }]));
  for (const t of tickets) {
    const b = buckets.get(monthKey(t.openedAt));
    if (!b) continue;
    b.total++;
    if (t.status === "COMPLETED" && t.completedAt) b._mins.push(minutes(t.completedAt - t.openedAt));
  }
  for (const f of feedbacks) buckets.get(monthKey(f.createdAt))?._ratings.push(f.rating);

  return months.map((m) => {
    const b = buckets.get(m);
    return {
      month: m,
      total: b.total,
      avgMinutes: round1(avg(b._mins)),
      avgRating: round2(avg(b._ratings)),
      ratingCount: b._ratings.length,
    };
  });
}

// Lê departmentIds (lista separada por vírgula) e techId (opcional) da query.
async function resolveScope(req, res) {
  const ids = [...new Set(String(req.query.departmentIds ?? "").split(",").map(Number))]
    .filter((n) => Number.isInteger(n) && n > 0);
  if (ids.length === 0) {
    res.status(400).json({ error: "Informe ao menos um setor" });
    return null;
  }
  if (ids.length > MAX_DEPARTMENTS) {
    res.status(400).json({ error: "Setores demais selecionados" });
    return null;
  }
  const depts = await prisma.department.findMany({ where: { id: { in: ids } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  if (depts.length === 0) {
    res.status(404).json({ error: "Setor não encontrado" });
    return null;
  }

  let technician = null;
  if (req.query.techId) {
    const techId = Number(req.query.techId);
    if (!Number.isInteger(techId) || techId <= 0) {
      res.status(400).json({ error: "Técnico inválido" });
      return null;
    }
    technician = await prisma.user.findUnique({ where: { id: techId }, select: { id: true, name: true } });
    if (!technician) {
      res.status(404).json({ error: "Técnico não encontrado" });
      return null;
    }
  }
  return { depts, techId: technician?.id ?? null, technician };
}

// GET /api/analytics/department-compare/options  (ADMIN) — filtros do relatório.
// Técnicos inativos entram de propósito: relatórios de meses passados precisam deles.
export async function departmentCompareOptions(req, res) {
  const [departments, technicians] = await Promise.all([
    prisma.department.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, active: true } }),
    prisma.user.findMany({
      where: GTI_STAFF_WHERE,
      orderBy: { name: "asc" },
      select: { id: true, name: true, active: true },
    }),
  ]);
  res.json({ departments, technicians });
}

// GET /api/analytics/department-compare?departmentIds=1,2&techId=&monthA=YYYY-MM&monthB=YYYY-MM  (ADMIN)
export async function departmentCompare(req, res) {
  const { monthA, monthB } = req.query;
  if (!MONTH_RE.test(monthA || "") || !MONTH_RE.test(monthB || "")) {
    return res.status(400).json({ error: "Meses inválidos (use AAAA-MM)" });
  }
  const scope = await resolveScope(req, res);
  if (!scope) return;

  const [a, b, trend] = await Promise.all([
    loadMonth(scope, monthA),
    loadMonth(scope, monthB),
    loadTrend(scope, monthA > monthB ? monthA : monthB),
  ]);

  res.json({
    departments: scope.depts,
    technician: scope.technician,
    months: { a: monthA, b: monthB },
    summary: { a: a.summary, b: b.summary },
    departmentBreakdown: merge(a.departments, b.departments, "count"),
    subcategories: merge(a.subcategories, b.subcategories, "count"),
    categories:    merge(a.categories, b.categories, "count"),
    requesters:    merge(a.requesters, b.requesters, "count"),
    techAttended:  merge(a.techAttended, b.techAttended, "count"),
    techRatings:   merge(a.techRatings, b.techRatings, "avgRating"),
    nucleoRatings: merge(a.nucleoRatings, b.nucleoRatings, "avgRating"),
    trend,
  });
}

const DRILL_KINDS = new Set(["subcategory", "category", "requester", "technician", "department"]);

// GET /api/analytics/department-compare/tickets?departmentIds=&techId=&month=&kind=&key=  (ADMIN)
// Lista os chamados que compõem uma linha das tabelas (mesma regra de agrupamento).
export async function departmentCompareTickets(req, res) {
  const { month, kind, key } = req.query;
  if (!MONTH_RE.test(month || "")) return res.status(400).json({ error: "Mês inválido (use AAAA-MM)" });
  if (!DRILL_KINDS.has(kind) || !key) return res.status(400).json({ error: "Parâmetros inválidos" });
  const scope = await resolveScope(req, res);
  if (!scope) return;

  const tickets = await fetchTickets(scope, month);
  const rows = tickets
    .filter((t) => ticketKeys(t)[kind] === key)
    .filter((t) => kind !== "technician" || (t.status === "COMPLETED" && t.completedAt))
    .map((t) => ({
      id:           t.id,
      ticketNumber: t.ticketNumber,
      status:       t.status,
      category:     t.category?.name ?? "—",
      subcategory:  t.subcategory?.name ?? null,
      requester:    t.openedBy?.name ?? t.requesterName,
      technician:   t.assignedTech?.name ?? null,
      openedAt:     t.openedAt,
      completedAt:  t.completedAt,
    }))
    .reverse();

  res.json(rows.slice(0, 300));
}
