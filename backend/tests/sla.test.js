import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/config/prisma.js";
import supertest from "supertest";
import { authFor, getApp } from "./helpers.js";
import { USERS, category, dept, subcategory, subcategoryApproval } from "./setup.js";
import { checkSla } from "../src/jobs/slaJob.js";
import { SLA_POLICY_KEY, slaReopen, slaResume, slaRetarget, slaStart } from "../src/utils/sla.js";
import {
  DEFAULT_SLA_POLICY, addBusinessMs, businessMsBetween, businessMsLeft, compileCalendar, isOpenAt, nextOpenAt, resolveTargets, slaView,
} from "../src/utils/slaCore.js";

const req = () => supertest(getApp());
const MIN = 60000;
const H = 60 * MIN;
// Horário de Manaus. 2026-11-23 é segunda-feira.
const at = (s) => new Date(`${s}:00-04:00`);
const iso = (ms) => new Date(ms).toISOString();
const cal = compileCalendar(DEFAULT_SLA_POLICY.calendar);
const policy = { ...DEFAULT_SLA_POLICY, enabled: true };
const always = { ...policy, calendar: { ...policy.calendar, mode: "24X7" } };

describe("tempo útil", () => {
  it("soma dentro do expediente, atravessa a noite e o fim de semana", () => {
    expect(iso(addBusinessMs(cal, at("2026-11-23T09:00"), 2 * H))).toBe(iso(at("2026-11-23T11:00")));
    expect(iso(addBusinessMs(cal, at("2026-11-23T16:00"), 2 * H))).toBe(iso(at("2026-11-24T09:00")));
    expect(iso(addBusinessMs(cal, at("2026-11-27T16:30"), H))).toBe(iso(at("2026-11-30T08:30")));
  });

  it("fora do expediente o relógio só começa na próxima abertura", () => {
    expect(iso(addBusinessMs(cal, at("2026-11-28T10:00"), H))).toBe(iso(at("2026-11-30T09:00")));
    expect(iso(addBusinessMs(cal, at("2026-11-23T06:00"), H))).toBe(iso(at("2026-11-23T09:00")));
    expect(isOpenAt(cal, at("2026-11-23T17:00"))).toBe(false);
    expect(iso(nextOpenAt(cal, at("2026-11-27T17:00")))).toBe(iso(at("2026-11-30T08:00")));
  });

  it("prazo que fecha junto com o expediente fica no mesmo dia", () => {
    expect(iso(addBusinessMs(cal, at("2026-11-23T08:00"), 9 * H))).toBe(iso(at("2026-11-23T17:00")));
  });

  it("feriado (na data e todo ano) e intervalo de almoço não contam", () => {
    const c = compileCalendar({
      mode: "BUSINESS", week: { 1: [["08:00", "12:00"], ["13:00", "17:00"]], 2: [["08:00", "12:00"], ["13:00", "17:00"]], 3: [["08:00", "17:00"]] },
      holidays: [{ date: "2026-11-24", name: "Feriado" }, { date: "2020-11-25", name: "Anual", yearly: true }],
    });
    expect(iso(addBusinessMs(c, at("2026-11-23T11:00"), 2 * H))).toBe(iso(at("2026-11-23T14:00")));
    expect(iso(addBusinessMs(c, at("2026-11-23T16:00"), 2 * H))).toBe(iso(at("2026-11-30T09:00")));
    expect(businessMsBetween(c, at("2026-11-23T11:30"), at("2026-11-23T13:30"))).toBe(H);
  });

  it("somar e medir são inversos, em qualquer ponto da semana", () => {
    for (let i = 0; i < 400; i++) {
      const from = at("2026-11-23T00:00").getTime() + i * 37 * MIN;
      const span = ((i * 53) % 3000) * MIN + MIN;
      expect(businessMsBetween(cal, from, addBusinessMs(cal, from, span))).toBe(span);
    }
  });

  it("24x7 e expediente vazio contam o tempo corrido; tempo restante fica negativo depois do prazo", () => {
    expect(addBusinessMs(compileCalendar({ mode: "24X7", week: {} }), 0, H)).toBe(H);
    expect(addBusinessMs(compileCalendar({ mode: "BUSINESS", week: {} }), 0, H)).toBe(H);
    expect(businessMsLeft(cal, at("2026-11-24T09:00"), at("2026-11-23T16:00"))).toBe(-2 * H);
  });
});

describe("metas", () => {
  it("subcategoria vence categoria, que vence a prioridade", () => {
    expect(resolveTargets(policy, { category: {}, subcategory: {}, priority: "URGENT" })).toMatchObject({ response: 30, resolve: 240, resolveFrom: "priority" });
    expect(resolveTargets(policy, { category: { slaHours: 8 }, subcategory: {}, priority: "LOW" })).toMatchObject({ resolve: 480, resolveFrom: "category", responseFrom: "priority" });
    expect(resolveTargets(policy, { category: { slaHours: 8 }, subcategory: { slaHours: 2, slaResponseMinutes: 15 } })).toMatchObject({ resolve: 120, response: 15, resolveFrom: "subcategory" });
  });

  it("isenção: na subcategoria vale sempre; na categoria só para quem não tem prazo próprio", () => {
    expect(resolveTargets(policy, { category: {}, subcategory: { slaExempt: true, slaHours: 4 } })).toMatchObject({ exempt: true, resolve: null });
    expect(resolveTargets(policy, { category: { slaExempt: true }, subcategory: {} })).toMatchObject({ exempt: true });
    expect(resolveTargets(policy, { category: { slaExempt: true }, subcategory: { slaHours: 4 } })).toMatchObject({ exempt: false, resolve: 240 });
  });
});

describe("pausas e recálculo", () => {
  const start = at("2026-11-23T08:00");
  const open = () => { const { slaEvents, ...t } = slaStart(policy, { priority: "URGENT" }, start); return { ...t, status: "IN_SERVICE", priority: "URGENT" }; };

  it("pausa de um dia para o outro empurra só o tempo útil", () => {
    const t = { ...open(), status: "PAUSADO", pausedAt: at("2026-11-23T10:00") };
    expect(iso(t.slaDeadline)).toBe(iso(at("2026-11-23T12:00")));
    const r = slaResume(policy, t, at("2026-11-24T09:00"));
    expect(r.slaPausedSec).toBe(8 * 3600);
    expect(iso(r.slaDeadline)).toBe(iso(at("2026-11-24T11:00"))); // restavam 2h
  });

  it("quem já estava pausado quando o SLA começou não ganha o tempo anterior", () => {
    const t = { ...open(), status: "PAUSADO", pausedAt: at("2026-11-20T08:00") };
    expect(slaResume(policy, t, at("2026-11-23T09:00")).slaPausedSec).toBe(3600);
  });

  it("pausado mostra o tempo congelado; estourado antes da pausa continua estourado", () => {
    const t = open();
    const view = (x, now) => slaView({ ...x, sla: { startAt: x.slaStartAt, resolveMinutes: x.slaResolveMinutes, deadline: x.slaDeadline } }, now, cal, 75);
    expect(view({ ...t, status: "PAUSADO", pausedAt: at("2026-11-23T11:30") }, at("2026-11-30T11:30")).main).toMatchObject({ status: "paused", leftMin: 30 });
    expect(view({ ...t, status: "PAUSADO", pausedAt: at("2026-11-23T13:00") }, at("2026-11-30T11:30")).main).toMatchObject({ status: "late", leftMin: -60 });
  });

  it("alerta, estouro e encerramento", () => {
    const t = open();
    const view = (now, extra = {}) => slaView({ ...t, ...extra, sla: { startAt: t.slaStartAt, resolveMinutes: 240, deadline: t.slaDeadline } }, now, cal, 75).main.status;
    expect(view(at("2026-11-23T10:59"))).toBe("ok");
    expect(view(at("2026-11-23T11:00"))).toBe("warn");
    expect(view(at("2026-11-23T12:01"))).toBe("late");
    expect(view(at("2026-11-30T12:00"), { status: "COMPLETED", completedAt: at("2026-11-23T11:59") })).toBe("met");
    expect(view(at("2026-11-30T12:00"), { status: "COMPLETED", completedAt: at("2026-11-23T12:30") })).toBe("missed");
    expect(slaView({ ...t, status: "CANCELADO", sla: { startAt: start, resolveMinutes: 1, deadline: start } }, new Date(), cal, 75)).toBeNull();
  });

  it("reabrir não conta o tempo encerrado", () => {
    const t = { ...open(), status: "COMPLETED", completedAt: at("2026-11-23T11:00") };
    expect(iso(slaReopen(policy, t, t.completedAt, at("2026-11-26T08:00")).slaDeadline)).toBe(iso(at("2026-11-26T09:00")));
  });

  it("recategorizar mantém o início; mesma meta não mexe; virar isento limpa", () => {
    const t = open();
    expect(slaRetarget(policy, t, { category: {}, subcategory: {} }, start)).toEqual({});
    const r = slaRetarget(policy, t, { category: {}, subcategory: { slaHours: 9 } }, at("2026-11-23T10:00"));
    expect(iso(r.slaDeadline)).toBe(iso(at("2026-11-23T17:00")));
    expect(slaRetarget(policy, t, { category: {}, subcategory: { slaExempt: true } }, start)).toMatchObject({ slaStartAt: null, slaDeadline: null });
  });

  it("política desligada ou aprovação pendente: nada acontece", () => {
    expect(slaStart(DEFAULT_SLA_POLICY, { priority: "URGENT" })).toEqual({});
    expect(slaRetarget(policy, { ...open(), slaStartAt: null, approvalStatus: "PENDING" }, {}, start)).toEqual({});
  });
});

// ── Pela API ──────────────────────────────────────────────────────────────────

const setPolicy = (p) => prisma.configFlag.upsert({ where: { key: SLA_POLICY_KEY }, update: { value: JSON.stringify(p) }, create: { key: SLA_POLICY_KEY, value: JSON.stringify(p) } });
const body = () => { const { startsAt, ...p } = always; return p; };
const getDb = (id) => prisma.ticket.findUnique({ where: { id }, include: { slaEvents: { orderBy: { id: "asc" } } } });
const post = async (role, url, data = {}) => req().post(`/api${url}`).set(await authFor(role)).send(data);
const get = async (role, url) => req().get(`/api${url}`).set(await authFor(role));

async function open(sub = subcategory, role = "user") {
  const res = await post(role, "/tickets", { categoryId: category.id, subcategoryId: sub.id });
  expect(res.status).toBe(201);
  return prisma.ticket.findUnique({ where: { ticketNumber: res.body.ticketNumber } });
}
const assume = (t) => post("tech", `/tickets/${t.id}/transition`, { toStatus: "VIEWED", assignedTechId: USERS.tech.id });
const finish = async (t) => {
  await post("admin", `/tickets/${t.id}/transition`, { toStatus: "IN_SERVICE" });
  return post("admin", `/tickets/${t.id}/transition`, { toStatus: "COMPLETED", cause: "x", solution: "y" });
};
// Atrasa o chamado: leva o início e os prazos para o passado
const age = (id, min) => prisma.$executeRaw`UPDATE Ticket SET slaStartAt = slaStartAt - INTERVAL ${min} MINUTE, slaDeadline = slaDeadline - INTERVAL ${min} MINUTE, slaResponseDeadline = slaResponseDeadline - INTERVAL ${min} MINUTE WHERE id = ${id}`;

describe("SLA nos chamados", () => {
  beforeEach(async () => {
    for (const m of ["notification", "ticketSlaEvent", "ticketApproval", "ticketHistory", "feedback", "ticketWorkOrder", "ticket", "dailyCounter"]) await prisma[m].deleteMany();
    await prisma.category.updateMany({ data: { slaHours: null, slaResponseMinutes: null, slaExempt: false } });
    await prisma.subcategory.updateMany({ data: { slaHours: null, slaResponseMinutes: null, slaExempt: false } });
    await prisma.user.update({ where: { id: USERS.tech.id }, data: { unitId: null, nucleoResponsavel: "NIR" } });
    await prisma.subcategory.updateMany({ data: { nucleoResponsavel: "NIR" } });
    await setPolicy(always);
  });

  it("desligado: o chamado nasce sem SLA, mesmo com prazo na subcategoria", async () => {
    await setPolicy({ ...always, enabled: false });
    await prisma.subcategory.update({ where: { id: subcategory.id }, data: { slaHours: 4 } });
    expect(await open()).toMatchObject({ slaStartAt: null, slaDeadline: null });
    expect((await get("admin", "/config")).body.sla.enabled).toBe(false);
  });

  it("nasce com as metas e os prazos congelados e some da conta se for isento", async () => {
    const t = await open();
    expect(t).toMatchObject({ slaResponseMinutes: 240, slaResolveMinutes: 1620 });
    expect(t.slaDeadline - t.slaStartAt).toBe(1620 * MIN);
    await prisma.subcategory.update({ where: { id: subcategory.id }, data: { slaExempt: true } });
    expect(await open()).toMatchObject({ slaStartAt: null });
  });

  it("chamado que espera aprovação só começa a contar quando é aprovado", async () => {
    const t = await open(subcategoryApproval);
    expect(t.slaStartAt).toBeNull();
    const res = await post("admin", `/tickets/${t.id}/approve`, { status: "APPROVED" });
    expect(res.status).toBe(200);
    expect((await getDb(t.id)).slaStartAt).not.toBeNull();
  });

  it("assumir registra o 1º atendimento; pausar, retomar e concluir entram na linha do tempo", async () => {
    const t = await open();
    expect((await assume(t)).status).toBe(200);
    expect((await getDb(t.id)).slaRespondedAt).not.toBeNull();
    await post("tech", `/tickets/${t.id}/pause`, { reason: "peça" });
    await prisma.ticket.update({ where: { id: t.id }, data: { pausedAt: new Date(Date.now() - 2 * H), slaStartAt: new Date(Date.now() - 3 * H) } });
    const before = await getDb(t.id);
    await post("tech", `/tickets/${t.id}/resume`);
    const after = await getDb(t.id);
    expect(Math.round(after.slaPausedSec / 60)).toBe(120);
    expect(Math.round((after.slaDeadline - before.slaStartAt) / MIN)).toBe(1620 + 120);
    expect((await finish(t)).status).toBe(200);
    expect((await getDb(t.id)).slaEvents.map((e) => e.type)).toEqual(["START", "RESPONSE", "PAUSE", "RESUME", "DONE"]);
    const detail = (await get("tech", `/tickets/${t.id}`)).body;
    expect(detail.sla.respondedAt).toBeTruthy();
    expect(detail.slaEvents).toHaveLength(5);
  });

  it("iniciar atendimento direto de um pausado sem dono retoma e responde numa escrita só", async () => {
    const t = await open();
    await post("admin", `/tickets/${t.id}/pause`, {});
    const res = await post("tech", `/tickets/${t.id}/start`);
    expect(res.status).toBe(200);
    expect((await getDb(t.id)).slaEvents.map((e) => e.type)).toEqual(["START", "PAUSE", "RESUME", "RESPONSE"]);
  });

  it("quem pediu e o chefe não recebem o SLA; a previsão só aparece se o ADMIN ligar", async () => {
    const t = await open();
    const chief = (await get("chefe", "/tickets?openDept=true")).body.tickets.find((x) => x.id === t.id);
    expect(chief).toBeTruthy();
    expect(chief.sla).toBeUndefined();
    expect((await get("tech", "/tickets")).body.tickets[0].sla.deadline).toBeTruthy();
    const track = async () => (await req().get(`/api/tickets/track/${t.ticketNumber}/${t.trackToken}`)).body;
    expect((await track()).expectedBy).toBeNull();
    await setPolicy({ ...always, showToRequester: true });
    expect((await track()).expectedBy).toBeTruthy();
    expect((await get("user", "/users/me/tickets")).body[0].expectedBy).toBeTruthy();
  });

  it("o job avisa uma vez de cada coisa: alerta, 1º atendimento atrasado e estouro", async () => {
    const t = await open();
    expect(await checkSla(null)).toEqual({ warned: 0, breached: 0, responseBreached: 0 });
    await age(t.id, 300);
    expect(await checkSla(null)).toEqual({ warned: 0, breached: 0, responseBreached: 1 });
    await age(t.id, 1000);
    expect(await checkSla(null)).toEqual({ warned: 1, breached: 0, responseBreached: 0 });
    await age(t.id, 400);
    expect(await checkSla(null)).toEqual({ warned: 0, breached: 1, responseBreached: 0 });
    expect(await checkSla(null)).toEqual({ warned: 0, breached: 0, responseBreached: 0 });
    const db = await getDb(t.id);
    expect(db.slaBreachedAt.getTime()).toBe(db.slaDeadline.getTime());
    // Escalonamento: o ADMIN também recebe o estouro
    expect(await prisma.notification.count({ where: { userId: USERS.admin.id, type: "sla" } })).toBe(1);
    expect((await prisma.notification.findFirst({ where: { userId: USERS.tech.id, type: "sla" } })).title).toMatch(/SLA estourado/);
  });

  it("o job tenta de novo sem duplicar o alerta se a criação do evento falhar", async () => {
    const t = await open();
    expect((await assume(t)).status).toBe(200);
    const now = new Date(t.slaDeadline.getTime() - MIN);
    const failure = new Error("Falha ao criar evento de SLA");
    // A extensão intercepta a criação também no cliente da transação.
    const client = prisma.$extends({
      query: { ticketSlaEvent: { create() { throw failure; } } },
    });
    const spy = vi.spyOn(await import("../src/config/prisma.js"), "prisma", "get").mockReturnValue(client);
    try {
      await expect(checkSla(null, now)).rejects.toThrow(failure);
    } finally {
      spy.mockRestore();
    }

    expect((await getDb(t.id)).slaWarnedAt).toBeNull();
    const [a, b] = await Promise.all([checkSla(null, now), checkSla(null, now)]);
    expect(a.warned + b.warned).toBe(1);
    const db = await getDb(t.id);
    expect(db.slaWarnedAt).toEqual(now);
    expect(db.slaEvents.filter((e) => e.type === "WARN")).toHaveLength(1);
    expect(await prisma.notification.findMany({ where: { userId: USERS.tech.id, type: "sla" }, select: { count: true } })).toEqual([{ count: 1 }]);
  });

  it("pausado e desligado não geram aviso; a preferência do perfil é respeitada", async () => {
    const t = await open();
    await assume(t);
    await post("tech", `/tickets/${t.id}/pause`, {});
    await age(t.id, 5000);
    expect((await checkSla(null)).breached).toBe(0);
    await post("tech", `/tickets/${t.id}/resume`);
    await setPolicy({ ...always, enabled: false });
    expect((await checkSla(null)).breached).toBe(0);
    await setPolicy(always);
    await age(t.id, 5000);
    await req().patch("/api/users/me/notifications").set(await authFor("tech")).send({ sla: false });
    expect((await checkSla(null)).breached).toBe(1);
    expect(await prisma.notification.count({ where: { userId: USERS.tech.id, type: "sla" } })).toBe(0);
    await req().patch("/api/users/me/notifications").set(await authFor("tech")).send({ sla: true });
  });

  it("justificativa só em prazo estourado, com motivo da lista, e dentro do escopo", async () => {
    const t = await open();
    const put = async (role, data) => req().put(`/api/tickets/${t.id}/sla-justification`).set(await authFor(role)).send(data);
    expect((await put("tech", { reason: "PECA" })).status).toBe(400);
    await age(t.id, 5000);
    expect((await put("tech", { reason: "XYZ" })).status).toBe(400);
    expect((await put("tech", { reason: "OUTRO" })).status).toBe(400);
    expect((await put("user", { reason: "PECA" })).status).toBe(403);
    expect((await put("tech", { reason: "PECA", note: "fonte ATX" })).status).toBe(200);
    expect(await getDb(t.id)).toMatchObject({ slaReason: "PECA", slaReasonNote: "fonte ATX" });
    await prisma.user.update({ where: { id: USERS.tech.id }, data: { nucleoResponsavel: "NSS" } });
    expect((await put("tech", { reason: "DEMANDA" })).status).toBe(403);
  });

  it("política: só o ADMIN, com validação, auditoria e data de início", async () => {
    expect((await get("tech", "/sla/policy")).status).toBe(403);
    const put = async (data) => req().put("/api/sla/policy").set(await authFor("admin")).send(data);
    const bad = (patch) => put({ ...body(), ...patch });
    const cal0 = policy.calendar;
    expect((await bad({ targets: { ...policy.targets, LOW: { response: 100, resolve: 50 } } })).status).toBe(400);
    expect((await bad({ calendar: { ...cal0, week: { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] } } })).status).toBe(400);
    expect((await bad({ calendar: { ...cal0, week: { ...cal0.week, 1: [["08:00", "12:00"], ["11:00", "17:00"]] } } })).status).toBe(400);
    expect((await bad({ calendar: { ...cal0, holidays: [{ date: "2026-02-30", name: "x" }] } })).status).toBe(400);
    expect((await bad({ warnPct: 100 })).status).toBe(400);
    await setPolicy({ ...always, enabled: false, startsAt: null });
    const ok = await put({ ...body(), calendar: cal0 });
    expect(ok.status).toBe(200);
    expect(ok.body.policy.startsAt).toBeTruthy();
    const again = await put({ ...body(), goalPct: 95 });
    expect(again.body.policy.startsAt).toBe(ok.body.policy.startsAt);
    expect(await prisma.auditLog.count({ where: { action: "SLA_POLICY" } })).toBeGreaterThanOrEqual(2);
  });

  it("aplicar aos abertos: os sem SLA começam agora; 'todos' refaz os prazos com as metas atuais", async () => {
    await setPolicy({ ...always, enabled: false });
    const old = await open();
    expect((await post("admin", "/sla/apply-open", { scope: "untracked" })).status).toBe(400);
    await setPolicy(always);
    const tracked = await open();
    const r = await post("admin", "/sla/apply-open", { scope: "untracked" });
    expect(r.body).toMatchObject({ updated: 1, open: { tracked: 2, untracked: 0 } });
    expect(Date.now() - (await getDb(old.id)).slaStartAt).toBeLessThan(60000);
    await setPolicy({ ...always, targets: { ...always.targets, MEDIUM: { response: 10, resolve: 60 } } });
    await post("admin", "/sla/apply-open", { scope: "all" });
    const t = await getDb(tracked.id);
    expect(t.slaResolveMinutes).toBe(60);
    expect(t.slaDeadline - t.slaStartAt).toBe(60 * MIN);
  });

  it("chamado já assumido antes do SLA não é cobrado pelo 1º atendimento", async () => {
    await setPolicy({ ...always, enabled: false });
    const t = await open();
    await assume(t);
    await setPolicy(always);
    await post("admin", "/sla/apply-open", { scope: "untracked" });
    expect(await getDb(t.id)).toMatchObject({ slaResponseMinutes: null, slaResolveMinutes: 1620 });
    await post("admin", "/sla/apply-open", { scope: "all" });
    expect((await getDb(t.id)).slaResponseMinutes).toBeNull();
  });

  it("reabrir um concluído segue de onde parou; recategorizar refaz o prazo", async () => {
    const t = await open();
    await assume(t);
    await finish(t);
    await prisma.ticket.update({ where: { id: t.id }, data: { completedAt: new Date(Date.now() - 5 * H), slaStartAt: new Date(Date.now() - 6 * H) } });
    expect((await post("admin", `/tickets/${t.id}/reopen`, {})).status).toBe(200);
    const re = await getDb(t.id);
    expect(Math.round(re.slaPausedSec / 60)).toBe(300);
    expect(re.slaRespondedAt).not.toBeNull();
    await prisma.subcategory.update({ where: { id: subcategoryApproval.id }, data: { slaHours: 2 } });
    const rc = await req().patch(`/api/tickets/${t.id}/recategorize`).set(await authFor("admin")).send({ categoryId: category.id, subcategoryId: subcategoryApproval.id });
    expect(rc.status).toBe(200);
    expect(await getDb(t.id)).toMatchObject({ slaResolveMinutes: 120 });
  });

  it("prazos da categoria e da subcategoria: validados e auditados", async () => {
    const url = `/api/categories/${category.id}/subcategories/${subcategory.id}`;
    const patch = async (data) => req().patch(url).set(await authFor("admin")).send(data);
    expect((await patch({ slaHours: "abc" })).status).toBe(400);
    expect((await patch({ slaHours: -1 })).status).toBe(400);
    expect((await patch({ slaHours: 8, slaResponseMinutes: 20 })).body).toMatchObject({ slaHours: 8, slaResponseMinutes: 20 });
    expect((await patch({ slaHours: null })).body.slaHours).toBeNull();
    expect(await prisma.auditLog.count({ where: { action: "SLA_TARGET" } })).toBe(2);
    const cov = (await get("admin", "/sla/coverage")).body.find((c) => c.id === category.id);
    expect(cov.subcategories.find((s) => s.id === subcategory.id).effective).toMatchObject({ response: 20, responseFrom: "subcategory", resolve: 1620, resolveFrom: "priority" });
  });

  it("relatório: cumprimento conta os abertos vencidos, ignora cancelados e os anteriores ao SLA", async () => {
    await setPolicy({ ...always, enabled: false });
    await open();
    await setPolicy(always);
    const met = await open(); await assume(met); await finish(met);
    const missed = await open(); await assume(missed); await age(missed.id, 5000); await finish(missed);
    const late = await open(); await age(late.id, 5000);
    const cancelled = await open(); await post("admin", `/tickets/${cancelled.id}/cancel`, {});
    await open();
    await req().put(`/api/tickets/${missed.id}/sla-justification`).set(await authFor("admin")).send({ reason: "DEMANDA" });

    const day = new Date(Date.now() - 4 * H).toISOString().slice(0, 10);
    const r = (await get("admin", `/analytics/sla/report?from=${day}&to=${day}T23:59:59`)).body;
    expect(r.totals).toMatchObject({ tracked: 4, met: 1, missed: 1, openLate: 1, pct: 33.3, untracked: 1, cancelled: 1, violations: 2, unjustified: 1 });
    // `age` leva o prazo do 1º atendimento para antes de quem já tinha assumido
    expect(r.totals).toMatchObject({ responseMet: 1, responseMissed: 2, responsePct: 33.3 });
    expect(r.totals.open).toMatchObject({ late: 1, ok: 1 });
    expect(r.trend).toEqual([{ bucket: day, met: 1, missed: 2, pct: 33.3, responsePct: 33.3 }]);
    expect(r.reasons).toEqual([{ key: "DEMANDA", label: "Alta demanda da equipe", total: 1 }]);
    expect(r.overruns.reduce((s, o) => s + o.total, 0)).toBe(2);
    expect(r.byNucleo[0]).toMatchObject({ label: "NIR", tracked: 4, pct: 33.3 });
    expect(r.violations).toHaveLength(2);
    expect(r.violations[0].overdueMin).toBeGreaterThan(3000);

    expect((await get("admin", "/analytics/sla/report?nucleo=NSS")).body.totals.tracked).toBe(0);
    expect((await get("admin", "/analytics/sla/report?nucleo=XX")).status).toBe(400);
    expect((await get("user", "/analytics/sla/report")).status).toBe(403);

    const live = (await get("admin", "/analytics/sla/live")).body;
    expect(live.counts).toMatchObject({ late: 1, ok: 1 });
    expect(live.tickets[0].id).toBe(late.id);

    const summary = (await get("admin", `/analytics/sla?from=${day}&to=${day}T23:59:59`)).body;
    expect(summary).toMatchObject({ withSla: 4, completedOnTime: 1, completedLate: 1, openBreached: 1, onTimePct: 33.3, goalPct: 90 });
    const detail = (await get("admin", "/analytics/tickets-detail")).body;
    expect(detail.filter((x) => x.slaBreached === true)).toHaveLength(2);
    expect(detail.filter((x) => x.slaBreached === null)).toHaveLength(2);
    expect(dept).toBeTruthy();
  });
});
