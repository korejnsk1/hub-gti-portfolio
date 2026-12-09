import { prisma } from "../config/prisma.js";
import { emitTicket, STAFF_ROOM, CHEFE_ROOM } from "../utils/socketRooms.js";
import { createAuditLog } from "./auditController.js";
import { SLA_POLICY_KEY, SLA_SELECT, formatSla, getSlaPolicy, policySchema, slaRetarget } from "../utils/sla.js";
import { SLA_PRIORITIES, SLA_REASONS, compileCalendar, fmtBusinessMin, resolveTargets, slaSortKey, slaView } from "../utils/slaCore.js";
import { unitScope } from "./analyticsController.js";

// SLA dos chamados: política (ADMIN), justificativa de atraso, painel ao vivo e relatório. As contas ficam em
// utils/slaCore.js; o que muda no chamado a cada passo, em utils/sla.js.

const CLOSED = ["COMPLETED", "CANCELADO"];
const PRIORITY_LABEL = { LOW: "Baixa", MEDIUM: "Média", HIGH: "Alta", URGENT: "Urgente" };
const MANAUS_OFFSET_MS = 4 * 3600000;
const DAY = 86400000;

const audit = (req, action, details, metadata) => createAuditLog(prisma, {
  actorId: req.user.id, actorName: req.user.name, action, targetType: "SlaPolicy", details, metadata,
});

// ── Política (ADMIN) ──────────────────────────────────────────────────────────

const openWhere = { status: { notIn: CLOSED }, approvalStatus: { not: "PENDING" } };

async function openCounts() {
  const [tracked, untracked] = await Promise.all([
    prisma.ticket.count({ where: { ...openWhere, slaStartAt: { not: null } } }),
    prisma.ticket.count({ where: { ...openWhere, slaStartAt: null } }),
  ]);
  return { tracked, untracked };
}

export async function getPolicy(req, res) {
  const [policy, open] = await Promise.all([getSlaPolicy(), openCounts()]);
  res.json({ policy, open });
}

// O que mudou, em texto, para a auditoria
function policyDiff(before, after) {
  const out = [];
  if (before.enabled !== after.enabled) out.push(after.enabled ? "SLA ligado" : "SLA desligado");
  for (const p of SLA_PRIORITIES) {
    for (const [k, label] of [["response", "1º atendimento"], ["resolve", "solução"]]) {
      if (before.targets[p][k] !== after.targets[p][k]) {
        out.push(`${PRIORITY_LABEL[p]}/${label}: ${fmtBusinessMin(before.targets[p][k])} → ${fmtBusinessMin(after.targets[p][k])}`);
      }
    }
  }
  if (JSON.stringify(before.calendar) !== JSON.stringify(after.calendar)) out.push("Expediente/feriados alterados");
  if (before.warnPct !== after.warnPct) out.push(`Alerta: ${before.warnPct}% → ${after.warnPct}%`);
  if (before.goalPct !== after.goalPct) out.push(`Meta de cumprimento: ${before.goalPct}% → ${after.goalPct}%`);
  if (before.showToRequester !== after.showToRequester) out.push(`Previsão para quem pediu: ${after.showToRequester ? "ligada" : "desligada"}`);
  if (JSON.stringify(before.notify) !== JSON.stringify(after.notify)) out.push("Avisos alterados");
  return out;
}

export async function setPolicy(req, res) {
  const parsed = policySchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Configuração de SLA inválida" });
  const before = await getSlaPolicy();
  // "Em vigor desde": a última vez em que foi ligado
  const startsAt = parsed.data.enabled ? (before.enabled && before.startsAt) || new Date().toISOString() : before.startsAt;
  const policy = { ...parsed.data, startsAt };
  const value = JSON.stringify(policy);
  await prisma.configFlag.upsert({ where: { key: SLA_POLICY_KEY }, update: { value }, create: { key: SLA_POLICY_KEY, value } });
  const diff = policyDiff(before, policy);
  if (diff.length) await audit(req, "SLA_POLICY", diff.join(" · "), { antes: before, depois: policy });
  res.json({ policy, open: await openCounts() });
}

// POST /sla/apply-open { scope } — leva a política atual aos chamados em aberto:
//   "untracked" = só os que ainda não têm SLA (o relógio deles começa agora)
//   "all"       = também refaz os prazos dos que já têm, com as metas e o expediente atuais
export async function applyToOpen(req, res) {
  const scope = req.body?.scope;
  if (!["untracked", "all"].includes(scope)) return res.status(400).json({ error: "Escolha quais chamados atualizar" });
  const policy = await getSlaPolicy();
  if (!policy.enabled) return res.status(400).json({ error: "Ligue o SLA antes de aplicar aos chamados em aberto" });

  const tickets = await prisma.ticket.findMany({
    where: { ...openWhere, ...(scope === "untracked" ? { slaStartAt: null } : {}) },
    include: { category: true, subcategory: true },
  });
  const now = new Date();
  let updated = 0;
  for (const t of tickets) {
    const patch = slaRetarget(policy, t, t, now, { actorId: req.user.id, note: "Política de SLA aplicada aos chamados em aberto", always: true });
    if (Object.keys(patch).length === 0) continue;
    await prisma.ticket.update({ where: { id: t.id }, data: patch });
    updated++;
  }
  await audit(req, "SLA_APPLY", `Política aplicada a ${updated} chamado(s) em aberto (${scope === "all" ? "todos" : "só os sem SLA"})`);
  req.app.get("io")?.to([STAFF_ROOM, CHEFE_ROOM]).emit("ticket:updated", {});
  res.json({ updated, skipped: tickets.length - updated, open: await openCounts() });
}

// ── Justificativa ─────────────────────────────────────────────────────────────

export function slaReasonError(body) {
  const { reason, note } = body ?? {};
  if (!SLA_REASONS.some((r) => r.key === reason)) return "Escolha o motivo do atraso";
  if (reason === "OUTRO" && !String(note ?? "").trim()) return "Descreva o motivo do atraso";
  if (String(note ?? "").length > 1000) return "Descrição com até 1000 caracteres";
  return null;
}

// PUT /tickets/:id/sla-justification { reason, note } — só em chamado com prazo estourado
export function justifySla(isInScope) {
  return async (req, res) => {
    const id = Number(req.params.id);
    const err = slaReasonError(req.body);
    if (err) return res.status(400).json({ error: err });
    const t = await prisma.ticket.findUnique({ where: { id } });
    if (!t) return res.status(404).json({ error: "Chamado não encontrado" });
    if (req.user.role === "TECHNICIAN" && !(await isInScope(t, req.user.id))) {
      return res.status(403).json({ error: "Este chamado não está no seu escopo de atendimento" });
    }
    const policy = await getSlaPolicy();
    const view = viewOf(t, new Date(), compileCalendar(policy.calendar), policy.warnPct);
    if (!view || !isMissed(view)) return res.status(400).json({ error: "Este chamado está dentro do prazo" });
    const reason = req.body.reason;
    const note = String(req.body.note ?? "").trim() || null;
    const label = SLA_REASONS.find((r) => r.key === reason).label;
    await prisma.ticket.update({
      where: { id },
      data: {
        slaReason: reason, slaReasonNote: note,
        slaEvents: { create: [{ type: "JUSTIFY", actorId: req.user.id, note: note ? `${label} — ${note}` : label }] },
      },
    });
    emitTicket(req.app.get("io"), "ticket:updated", { ticketId: id, ticketNumber: t.ticketNumber, status: t.status });
    res.json({ ok: true, reason, note });
  };
}

// ── Leitura para painel e relatório ───────────────────────────────────────────

const viewOf = (t, now, cal, warnPct) => slaView(
  { status: t.status, pausedAt: t.pausedAt, completedAt: t.completedAt, sla: formatSla(t) }, now, cal, warnPct,
);
const bad = (x) => x?.status === "late" || x?.status === "missed";
const isMissed = (view) => bad(view.resolve) || bad(view.response);

const pct = (part, whole) => (whole ? Math.round((part / whole) * 1000) / 10 : null);
const mean = (list) => (list.length ? Math.round(list.reduce((s, x) => s + x, 0) / list.length) : null);
const nucleoLabel = (n) => n ?? "GTI";

// Dia de Manaus (YYYY-MM-DD) para o intervalo e os agrupamentos; aceita o formato das telas (…T23:59:59)
function dayRange(q) {
  const day = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v ?? "")) ? String(v).slice(0, 10) : null);
  const from = day(q.from);
  const to = day(q.to);
  return {
    from, to,
    where: from || to ? {
      openedAt: {
        ...(from ? { gte: new Date(`${from}T00:00:00-04:00`) } : {}),
        ...(to ? { lt: new Date(Date.parse(`${to}T00:00:00-04:00`) + DAY) } : {}),
      },
    } : {},
  };
}
const localIso = (d) => new Date(new Date(d).getTime() - MANAUS_OFFSET_MS).toISOString().slice(0, 10);

const REPORT_SELECT = {
  id: true, ticketNumber: true, status: true, priority: true, department: true, nucleoResponsavel: true, requesterName: true,
  openedAt: true, pausedAt: true, completedAt: true, ...SLA_SELECT, slaPausedSec: true,
  category: { select: { id: true, name: true } }, subcategory: { select: { id: true, name: true } },
  assignedTech: { select: { id: true, name: true } },
};

const row = (t, view) => ({
  id: t.id, ticketNumber: t.ticketNumber, status: t.status, priority: t.priority, department: t.department,
  nucleo: nucleoLabel(t.nucleoResponsavel), category: t.category?.name ?? "-", subcategory: t.subcategory?.name ?? null,
  requester: t.requesterName, technician: t.assignedTech?.name ?? null, technicianId: t.assignedTech?.id ?? null,
  openedAt: t.openedAt, completedAt: t.completedAt, pausedAt: t.pausedAt, sla: formatSla(t),
  overdueMin: bad(view.resolve) ? -view.resolve.leftMin : null,
  responseOverdueMin: bad(view.response) ? -view.response.leftMin : null,
});

function scopeWhere(req) {
  const { nucleo, priority } = req.query;
  return {
    ...unitScope(req.user),
    ...(nucleo ? { nucleoResponsavel: nucleo === "GTI" ? null : nucleo } : {}),
    ...(priority ? { priority } : {}),
  };
}

const NUCLEOS = ["NMT", "NIR", "NSS", "GTI"];
function invalidFilter(req) {
  const { nucleo, priority } = req.query;
  return (nucleo && !NUCLEOS.includes(nucleo)) || (priority && !SLA_PRIORITIES.includes(priority));
}

// GET /analytics/sla/live — chamados em aberto com SLA, do mais urgente ao menos (não depende de período)
export async function slaLive(req, res) {
  if (invalidFilter(req)) return res.status(400).json({ error: "Filtro inválido" });
  const policy = await getSlaPolicy();
  const cal = compileCalendar(policy.calendar);
  const now = new Date();
  const tickets = await prisma.ticket.findMany({
    where: { ...scopeWhere(req), slaStartAt: { not: null }, status: { notIn: CLOSED } },
    select: REPORT_SELECT,
  });
  const counts = { late: 0, warn: 0, ok: 0, paused: 0, unassigned: 0 };
  const rows = tickets
    .map((t) => ({ t, view: viewOf(t, now, cal, policy.warnPct) }))
    .filter((x) => x.view)
    .sort((a, b) => slaSortKey(a.view) - slaSortKey(b.view))
    .map(({ t, view }) => {
      // Estourado continua estourado mesmo pausado
      counts[view.main.status]++;
      if (!t.assignedTech) counts.unassigned++;
      return row(t, view);
    });
  res.json({ counts, total: rows.length, tickets: rows.slice(0, 300), untracked: await prisma.ticket.count({ where: { ...scopeWhere(req), ...openWhere, slaStartAt: null } }) });
}

// Placar de um conjunto. Cumprimento = encerrados no prazo ÷ (encerrados + abertos já estourados): deixar um chamado
// vencido em aberto conta contra, igual a concluí-lo atrasado.
function score(list) {
  let met = 0, missed = 0, openLate = 0, responseMet = 0, responseMissed = 0;
  const resolveMin = [], responseMin = [], overrun = [];
  for (const { view } of list) {
    const { resolve: r, response: p } = view;
    if (r?.status === "met") met++;
    if (r?.status === "missed") missed++;
    if (r?.status === "late") openLate++;
    if (bad(r)) overrun.push(-r.leftMin);
    if (r?.doneAt) resolveMin.push(r.elapsedMin);
    if (p?.status === "met") responseMet++;
    if (bad(p)) responseMissed++;
    if (p?.doneAt) responseMin.push(p.elapsedMin);
  }
  return {
    tracked: list.length, met, missed, openLate,
    pct: pct(met, met + missed + openLate),
    responseMet, responseMissed, responsePct: pct(responseMet, responseMet + responseMissed),
    avgResolveMin: mean(resolveMin), avgResponseMin: mean(responseMin), avgOverrunMin: mean(overrun),
  };
}

function groupBy(list, keyFn) {
  const map = new Map();
  for (const x of list) {
    const { key, label, ...extra } = keyFn(x.t);
    if (!map.has(key)) map.set(key, { key, label, extra, items: [] });
    map.get(key).items.push(x);
  }
  return [...map.values()].map((g) => ({ key: g.key, label: g.label, ...g.extra, ...score(g.items) }));
}
const byVolume = (rows) => rows.sort((a, b) => b.tracked - a.tracked || a.label.localeCompare(b.label, "pt-BR"));

// Dia, semana (segunda) ou mês, conforme o tamanho do período
function bucketOf(from, to) {
  const days = from && to ? Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1 : 366;
  if (days <= 31) return { unit: "day", of: (iso) => iso };
  if (days > 186) return { unit: "month", of: (iso) => iso.slice(0, 7) };
  return {
    unit: "week",
    of: (iso) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); },
  };
}

// Faixas de atraso da solução (minutos úteis)
const OVERRUN_BANDS = [
  { key: "1h", label: "Até 1h", max: 60 }, { key: "4h", label: "1h a 4h", max: 240 },
  { key: "8h", label: "4h a 8h", max: 480 }, { key: "24h", label: "8h a 24h", max: 1440 }, { key: "mais", label: "Mais de 24h", max: Infinity },
];

export async function buildSlaReport(query, scope) {
  const policy = await getSlaPolicy();
  const cal = compileCalendar(policy.calendar);
  const now = new Date();
  const { from, to, where } = dayRange(query);
  const base = { ...where, ...scope };
  const [tickets, untracked, cancelled] = await Promise.all([
    prisma.ticket.findMany({ where: { ...base, slaStartAt: { not: null }, status: { not: "CANCELADO" } }, select: REPORT_SELECT, orderBy: { openedAt: "asc" } }),
    prisma.ticket.count({ where: { ...base, slaStartAt: null, status: { not: "CANCELADO" } } }),
    prisma.ticket.count({ where: { ...base, slaStartAt: { not: null }, status: "CANCELADO" } }),
  ]);
  const list = tickets.map((t) => ({ t, view: viewOf(t, now, cal, policy.warnPct) })).filter((x) => x.view);

  const open = { ok: 0, warn: 0, late: 0, paused: 0 };
  for (const { view } of list) if (!view.main.doneAt) open[view.main.status]++;

  const bucket = bucketOf(from, to);
  const trend = groupBy(list, (t) => { const k = bucket.of(localIso(t.openedAt)); return { key: k, label: k }; })
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((g) => ({ bucket: g.key, met: g.met, missed: g.missed + g.openLate, pct: g.pct, responsePct: g.responsePct }));

  const missedList = list.filter((x) => isMissed(x.view));
  const reasons = SLA_REASONS
    .map((r) => ({ key: r.key, label: r.label, total: missedList.filter((x) => x.t.slaReason === r.key).length }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total);
  const late = list.filter((x) => bad(x.view.resolve));
  const overruns = OVERRUN_BANDS.map((b, i) => ({
    key: b.key, label: b.label,
    total: late.filter((x) => { const m = -x.view.resolve.leftMin; return m <= b.max && (i === 0 || m > OVERRUN_BANDS[i - 1].max); }).length,
  }));
  const violations = missedList
    .sort((a, b) => Math.min(b.view.resolve?.leftMin ?? 0, 0) * -1 - Math.min(a.view.resolve?.leftMin ?? 0, 0) * -1)
    .map(({ t, view }) => row(t, view));

  return {
    policy: { enabled: policy.enabled, startsAt: policy.startsAt, goalPct: policy.goalPct, warnPct: policy.warnPct },
    totals: {
      ...score(list), open, untracked, cancelled,
      avgPausedMin: mean(list.map((x) => Math.round(x.t.slaPausedSec / 60))),
      violations: missedList.length, unjustified: missedList.filter((x) => !x.t.slaReason).length,
    },
    trendUnit: bucket.unit, trend,
    byNucleo: byVolume(groupBy(list, (t) => ({ key: nucleoLabel(t.nucleoResponsavel), label: nucleoLabel(t.nucleoResponsavel) }))),
    byPriority: groupBy(list, (t) => ({ key: t.priority, label: PRIORITY_LABEL[t.priority] }))
      .sort((a, b) => SLA_PRIORITIES.indexOf(a.key) - SLA_PRIORITIES.indexOf(b.key)),
    byCategory: byVolume(groupBy(list, (t) => ({ key: `c${t.category?.id}`, label: t.category?.name ?? "-" }))),
    bySubcategory: byVolume(groupBy(list, (t) => ({
      key: t.subcategory ? `s${t.subcategory.id}` : `c${t.category?.id}`, label: t.subcategory?.name ?? "Sem subcategoria", category: t.category?.name ?? "-",
    }))),
    byTechnician: byVolume(groupBy(list, (t) => ({ key: t.assignedTech ? `t${t.assignedTech.id}` : "none", label: t.assignedTech?.name ?? "Não atribuído" }))),
    byDepartment: byVolume(groupBy(list, (t) => ({ key: t.department, label: t.department }))),
    reasons, overruns,
    violations: violations.slice(0, 500),
  };
}

// GET /analytics/sla/report?from&to&nucleo&priority — chamados ABERTOS no período
export async function slaReport(req, res) {
  if (invalidFilter(req)) return res.status(400).json({ error: "Filtro inválido" });
  res.json(await buildSlaReport(req.query, scopeWhere(req)));
}

// GET /sla/coverage (ADMIN) — meta efetiva de cada subcategoria, com os chamados dos últimos 90 dias para dar peso
export async function slaCoverage(req, res) {
  const policy = await getSlaPolicy();
  const since = new Date(Date.now() - 90 * DAY);
  const [categories, counts] = await Promise.all([
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      select: {
        id: true, name: true, code: true, icon: true, color: true, allowsFreeText: true, defaultPriority: true, slaHours: true, slaResponseMinutes: true, slaExempt: true,
        subcategories: {
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          select: { id: true, name: true, defaultPriority: true, nucleoResponsavel: true, requiresApproval: true, slaHours: true, slaResponseMinutes: true, slaExempt: true },
        },
      },
    }),
    prisma.ticket.groupBy({ by: ["categoryId", "subcategoryId"], where: { openedAt: { gte: since } }, _count: { _all: true } }),
  ]);
  const total = (categoryId, subcategoryId) => counts.find((c) => c.categoryId === categoryId && c.subcategoryId === subcategoryId)?._count._all ?? 0;
  res.json(categories.map((c) => ({
    ...c,
    effective: resolveTargets(policy, { category: c, subcategory: null, priority: c.defaultPriority }),
    tickets: counts.filter((x) => x.categoryId === c.id).reduce((s, x) => s + x._count._all, 0),
    subcategories: c.subcategories.map((s) => ({
      ...s, effective: resolveTargets(policy, { category: c, subcategory: s, priority: s.defaultPriority }), tickets: total(c.id, s.id),
    })),
  })));
}
