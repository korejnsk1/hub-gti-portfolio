import { z } from "zod";
import { prisma } from "../config/prisma.js";
import {
  DEFAULT_SLA_POLICY, SLA_PRIORITIES, businessMsBetween, compileCalendar, computeDeadline, isTime, resolveTargets,
} from "./slaCore.js";

// SLA dos chamados: política (ConfigFlag SLA_POLICY, editada em Configurações › SLA) e o que muda no chamado em cada
// passo. As funções sla* devolvem o pedaço do `data` do Prisma a espalhar na MESMA escrita que muda o chamado, para o
// prazo nunca ficar fora de sincronia com o status. Regras de conta em slaCore.js.

export const SLA_POLICY_KEY = "SLA_POLICY";

const PAUSED = ["PAUSADO", "MANUTENCAO"];

// ── Política ──────────────────────────────────────────────────────────────────

const minutes = z.number().int().min(1, "A meta precisa ser de pelo menos 1 minuto").max(525600, "Meta acima de 1 ano").nullable();
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;

const daySchema = z.array(z.tuple([z.string(), z.string()])).max(4).superRefine((windows, ctx) => {
  let last = "";
  for (const [from, to] of windows) {
    const fail = !isTime(from) || !isTime(to, true) ? "Horário de expediente inválido"
      : from >= to ? "No expediente, o fim precisa ser depois do início"
      : from < last ? "Os turnos do mesmo dia não podem se sobrepor" : null;
    if (fail) { ctx.addIssue({ code: "custom", message: fail }); return; }
    last = to;
  }
});

const targetSchema = z.object({ response: minutes, resolve: minutes }).refine(
  (t) => t.response == null || t.resolve == null || t.response <= t.resolve,
  "O 1º atendimento não pode ter meta maior que a solução",
);

export const policySchema = z.object({
  enabled: z.boolean(),
  calendar: z.object({
    mode: z.enum(["BUSINESS", "24X7"]),
    week: z.object(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, daySchema]))),
    holidays: z.array(z.object({
      date: z.string().refine(isDate, "Data de feriado inválida"),
      name: z.string().trim().min(1, "Informe o nome do feriado").max(60),
      yearly: z.boolean().default(false),
    })).max(200),
  }).refine((c) => c.mode === "24X7" || Object.values(c.week).some((d) => d.length > 0), "Defina ao menos um dia de expediente"),
  targets: z.object(Object.fromEntries(SLA_PRIORITIES.map((p) => [p, targetSchema]))),
  warnPct: z.number().int().min(10, "O alerta deve ficar entre 10% e 99%").max(99, "O alerta deve ficar entre 10% e 99%"),
  goalPct: z.number().int().min(1, "A meta de cumprimento deve ficar entre 1% e 100%").max(100, "A meta de cumprimento deve ficar entre 1% e 100%"),
  showToRequester: z.boolean(),
  notify: z.object({ warn: z.boolean(), breach: z.boolean(), escalate: z.boolean() }),
});

// JSON gravado à mão ou de versão futura nunca derruba a abertura de chamados: o que faltar vem do padrão
export function parsePolicy(value) {
  if (!value) return DEFAULT_SLA_POLICY;
  try {
    const p = JSON.parse(value);
    return {
      ...DEFAULT_SLA_POLICY, ...p,
      calendar: { ...DEFAULT_SLA_POLICY.calendar, ...p.calendar },
      targets: { ...DEFAULT_SLA_POLICY.targets, ...p.targets },
      notify: { ...DEFAULT_SLA_POLICY.notify, ...p.notify },
    };
  } catch {
    return DEFAULT_SLA_POLICY;
  }
}

export async function getSlaPolicy(client = prisma) {
  const row = await client.configFlag.findUnique({ where: { key: SLA_POLICY_KEY } });
  return parsePolicy(row?.value);
}

// O que as telas precisam para mostrar o prazo (GET /config)
export const publicSla = (p) => ({
  enabled: p.enabled, calendar: p.calendar, warnPct: p.warnPct, goalPct: p.goalPct, showToRequester: p.showToRequester,
});

// ── Mudanças no chamado ───────────────────────────────────────────────────────

// Junta vários pedaços numa escrita só (ex.: retomar + 1º atendimento), somando os eventos
export function mergeSla(...patches) {
  const events = patches.flatMap((p) => p?.slaEvents?.create ?? []);
  const out = Object.assign({}, ...patches);
  delete out.slaEvents;
  return events.length ? { ...out, slaEvents: { create: events } } : out;
}

const deadlines = (cal, t) => ({
  slaResponseDeadline: t.slaRespondedAt ? t.slaResponseDeadline : computeDeadline(cal, t.slaStartAt, t.slaResponseMinutes, t.slaPausedSec),
  slaDeadline: computeDeadline(cal, t.slaStartAt, t.slaResolveMinutes, t.slaPausedSec),
});

// Prazo que voltou para o futuro (recategorizado, reaberto, recalculado): alerta e estouro valem de novo
const rearm = (next, now) => ({
  ...(next.slaDeadline && next.slaDeadline > now ? { slaWarnedAt: null, slaBreachedAt: null } : {}),
  ...(!next.slaRespondedAt && next.slaResponseDeadline && next.slaResponseDeadline > now ? { slaResponseBreachedAt: null } : {}),
});

// Liga o relógio. Sem política ligada, sem meta ou isento: devolve {} e o chamado fica sem SLA.
export function slaStart(policy, { category, subcategory, priority }, now = new Date(), { response = true, actorId = null, note = null } = {}) {
  if (!policy.enabled) return {};
  const goals = resolveTargets(policy, { category, subcategory, priority });
  const slaResponseMinutes = response ? goals.response : null;
  if (slaResponseMinutes == null && goals.resolve == null) return {};
  const base = { slaStartAt: now, slaResponseMinutes, slaResolveMinutes: goals.resolve, slaPausedSec: 0, slaRespondedAt: null };
  const next = deadlines(compileCalendar(policy.calendar), base);
  return {
    ...base, ...next,
    slaWarnedAt: null, slaBreachedAt: null, slaResponseBreachedAt: null,
    slaEvents: { create: [{ type: "START", createdAt: now, deadline: next.slaDeadline, actorId, note }] },
  };
}

export function slaPause(ticket, now, { actorId = null, note = null } = {}) {
  return ticket.slaStartAt ? { slaEvents: { create: [{ type: "PAUSE", createdAt: now, actorId, note }] } } : {};
}

// Tempo parado (em tempo útil) empurra os prazos. `since` = quando parou.
function shift(policy, ticket, since, now, type, actorId) {
  const cal = compileCalendar(policy.calendar);
  const from = since ? new Date(Math.max(since.getTime(), ticket.slaStartAt.getTime())) : now;
  const stopped = Math.round(businessMsBetween(cal, from, now) / 1000);
  const base = { ...ticket, slaPausedSec: (ticket.slaPausedSec ?? 0) + stopped };
  const next = deadlines(cal, base);
  return {
    slaPausedSec: base.slaPausedSec, ...next, ...rearm({ ...base, ...next }, now),
    slaEvents: { create: [{ type, createdAt: now, deadline: next.slaDeadline, actorId }] },
  };
}

export function slaResume(policy, ticket, now, { actorId = null } = {}) {
  return ticket.slaStartAt ? shift(policy, ticket, ticket.pausedAt, now, "RESUME", actorId) : {};
}

// 1º atendimento: alguém assumiu
export function slaRespond(ticket, now, { actorId = null } = {}) {
  if (!ticket.slaStartAt || ticket.slaRespondedAt) return {};
  const late = ticket.slaResponseDeadline && now > ticket.slaResponseDeadline;
  return {
    slaRespondedAt: now,
    ...(late && !ticket.slaResponseBreachedAt ? { slaResponseBreachedAt: ticket.slaResponseDeadline } : {}),
    ...(ticket.slaResponseMinutes != null
      ? { slaEvents: { create: [{ type: late ? "RESPONSE_LATE" : "RESPONSE", createdAt: now, deadline: ticket.slaResponseDeadline, actorId }] } }
      : {}),
  };
}

export function slaComplete(ticket, now, { actorId = null } = {}) {
  if (!ticket.slaStartAt || !ticket.slaDeadline) return {};
  const late = now > ticket.slaDeadline;
  return {
    // Estourou entre duas passadas do job: o estouro vale do prazo
    ...(late && !ticket.slaBreachedAt ? { slaBreachedAt: ticket.slaDeadline } : {}),
    slaEvents: { create: [{ type: late ? "DONE_LATE" : "DONE", createdAt: now, deadline: ticket.slaDeadline, actorId }] },
  };
}

// Reaberto: o tempo em que ficou encerrado não conta. `closedAt` = quando o relógio parou (pausa anterior ao
// cancelamento, cancelamento ou conclusão).
export function slaReopen(policy, ticket, closedAt, now, { actorId = null } = {}) {
  return ticket.slaStartAt ? shift(policy, ticket, closedAt, now, "REOPEN", actorId) : {};
}

const clear = (now, actorId, note) => ({
  slaStartAt: null, slaResponseMinutes: null, slaResolveMinutes: null, slaPausedSec: 0, slaResponseDeadline: null, slaDeadline: null,
  slaWarnedAt: null, slaBreachedAt: null, slaResponseBreachedAt: null, slaReason: null, slaReasonNote: null,
  slaEvents: { create: [{ type: "CLEAR", createdAt: now, actorId, note }] },
});

// Metas novas (recategorização ou recálculo pelo ADMIN) com o mesmo início e as mesmas pausas. Chamado que ainda não
// era acompanhado começa a contar agora. `always` refaz os prazos mesmo com a meta igual (o expediente mudou).
export function slaRetarget(policy, ticket, { category, subcategory, priority = ticket.priority }, now, { actorId = null, note = null, always = false } = {}) {
  if (!policy.enabled || ticket.approvalStatus === "PENDING" || ["COMPLETED", "CANCELADO"].includes(ticket.status)) return {};
  if (!ticket.slaStartAt) {
    return slaStart(policy, { category, subcategory, priority }, now, { response: !ticket.viewedAt, actorId, note });
  }
  const goals = resolveTargets(policy, { category, subcategory, priority });
  // 1º atendimento já dado (ou nunca cobrado deste chamado): o que valia continua valendo
  const keepResponse = !!ticket.slaRespondedAt || !!ticket.viewedAt;
  const slaResponseMinutes = keepResponse ? ticket.slaResponseMinutes : goals.response;
  if (goals.resolve == null && (keepResponse || goals.response == null)) return clear(now, actorId, note);
  if (!always && goals.resolve === ticket.slaResolveMinutes && slaResponseMinutes === ticket.slaResponseMinutes) return {};
  const base = { ...ticket, slaResponseMinutes, slaResolveMinutes: goals.resolve };
  const next = deadlines(compileCalendar(policy.calendar), base);
  return {
    slaResponseMinutes, slaResolveMinutes: goals.resolve, ...next, ...rearm({ ...base, ...next }, now),
    slaEvents: { create: [{ type: "RECALC", createdAt: now, deadline: next.slaDeadline, actorId, note }] },
  };
}

// ── Leitura ───────────────────────────────────────────────────────────────────

// Campos do chamado que o SLA usa (para `select` do Prisma)
export const SLA_SELECT = {
  slaStartAt: true, slaResponseMinutes: true, slaResolveMinutes: true, slaResponseDeadline: true, slaDeadline: true,
  slaRespondedAt: true, slaBreachedAt: true, slaResponseBreachedAt: true, slaReason: true, slaReasonNote: true,
};

// Objeto `sla` que vai para as telas e para slaView(); null = chamado sem SLA
export function formatSla(t) {
  if (!t.slaStartAt) return null;
  return {
    startAt: t.slaStartAt,
    responseMinutes: t.slaResponseMinutes, resolveMinutes: t.slaResolveMinutes,
    responseDeadline: t.slaResponseDeadline, deadline: t.slaDeadline,
    respondedAt: t.slaRespondedAt ?? null,
    breachedAt: t.slaBreachedAt ?? null, responseBreachedAt: t.slaResponseBreachedAt ?? null,
    reason: t.slaReason ?? null, reasonNote: t.slaReasonNote ?? null,
  };
}

// Previsão mostrada a quem pediu (só se o ADMIN ligar): nada enquanto pausado ou encerrado
export function requesterDeadline(policy, t) {
  if (!policy.enabled || !policy.showToRequester || !t.slaStartAt || !t.slaDeadline) return null;
  return [...PAUSED, "COMPLETED", "CANCELADO"].includes(t.status) ? null : t.slaDeadline;
}
