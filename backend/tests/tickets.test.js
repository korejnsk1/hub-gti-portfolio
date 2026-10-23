import { describe, it, expect, beforeEach, afterAll } from "vitest";
import supertest from "supertest";
import { prisma } from "../src/config/prisma.js";
import { getApp, authFor } from "./helpers.js";
import { USERS, dept, unit, category, subcategory, subcategoryApproval } from "./setup.js";

const req = () => supertest(getApp());

async function cleanTickets() {
  await prisma.ticketApproval.deleteMany();
  await prisma.ticketHistory.deleteMany();
  await prisma.ticketComment.deleteMany();
  await prisma.ticketMessage.deleteMany();
  await prisma.feedback.deleteMany();
  await prisma.ticketWorkOrder.deleteMany();
  await prisma.ticket.deleteMany();
  await prisma.dailyCounter.deleteMany();
}

beforeEach(async () => {
  await cleanTickets();
});

// ── Helpers internos ──────────────────────────────────────────────────────────

async function createTicket(role = "user", extraBody = {}) {
  const headers = await authFor(role);
  return req()
    .post("/api/tickets")
    .set(headers)
    .send({ categoryId: category.id, subcategoryId: subcategory.id, ...extraBody });
}

async function createApprovalTicket() {
  const headers = await authFor("user");
  return req()
    .post("/api/tickets")
    .set(headers)
    .send({ categoryId: category.id, subcategoryId: subcategoryApproval.id });
}

// ── Criação ───────────────────────────────────────────────────────────────────

describe("POST /api/tickets", () => {
  it("cria chamado comum como USER e retorna 201", async () => {
    const res = await createTicket();
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ approvalStatus: "NOT_REQUIRED" });
    expect(res.body.ticketNumber).toMatch(/^\d{8}-\d{4}$/);
  });

  it("cria chamado com aprovação pendente quando requiresApproval=true", async () => {
    const res = await createApprovalTicket();
    expect(res.status).toBe(201);
    expect(res.body.approvalStatus).toBe("PENDING");
  });

  it("retorna 401 sem autenticação", async () => {
    const res = await req()
      .post("/api/tickets")
      .send({ categoryId: category.id, subcategoryId: subcategory.id });
    expect(res.status).toBe(401);
  });

  it("retorna 400 com categoryId inválido", async () => {
    const res = await createTicket("user", { categoryId: 999999 });
    expect(res.status).toBe(400);
  });
});

// ── Listagem ──────────────────────────────────────────────────────────────────

describe("GET /api/tickets", () => {
  it("TECHNICIAN vê lista de chamados", async () => {
    await createTicket();
    const headers = await authFor("tech");
    const res = await req().get("/api/tickets").set(headers);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.tickets ?? res.body)).toBe(true);
  });

  it("USER não acessa a listagem geral (403)", async () => {
    const headers = await authFor("user");
    const res = await req().get("/api/tickets").set(headers);
    expect(res.status).toBe(403);
  });

  it("retorna 401 sem token", async () => {
    const res = await req().get("/api/tickets");
    expect(res.status).toBe(401);
  });
});

// ── Transições de status ──────────────────────────────────────────────────────

describe("POST /api/tickets/:id/transition", () => {
  it("TECHNICIAN avança OPEN → VIEWED", async () => {
    await createTicket();
    const ticketId = (await prisma.ticket.findFirst({ orderBy: { id: "desc" } })).id;

    const headers = await authFor("tech");
    const res = await req()
      .post(`/api/tickets/${ticketId}/transition`)
      .set(headers)
      .send({ toStatus: "VIEWED", unitId: unit.id, assignedTechId: USERS.tech.id });

    expect(res.status).toBe(200);
  });

  it("rejeita transição inválida OPEN → COMPLETED (400)", async () => {
    await createTicket();
    const ticketId = (await prisma.ticket.findFirst({ orderBy: { id: "desc" } })).id;

    const headers = await authFor("tech");
    const res = await req()
      .post(`/api/tickets/${ticketId}/transition`)
      .set(headers)
      .send({ toStatus: "COMPLETED" });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Transição inválida/);
  });

  it("USER não pode fazer transição (403)", async () => {
    await createTicket();
    const ticketId = (await prisma.ticket.findFirst({ orderBy: { id: "desc" } })).id;

    const headers = await authFor("user");
    const res = await req()
      .post(`/api/tickets/${ticketId}/transition`)
      .set(headers)
      .send({ toStatus: "VIEWED" });

    expect(res.status).toBe(403);
  });

  it("percorre o fluxo completo OPEN → VIEWED → IN_SERVICE → COMPLETED", async () => {
    await createTicket();
    const ticket = await prisma.ticket.findFirst({ orderBy: { id: "desc" } });
    const id = ticket.id;
    const headers = await authFor("tech");

    const transitions = [
      { toStatus: "VIEWED",     unitId: unit.id, assignedTechId: USERS.tech.id },
      { toStatus: "IN_SERVICE" },
      { toStatus: "COMPLETED",  cause: "Causa teste", solution: "Solução teste" },
    ];
    for (const body of transitions) {
      const res = await req()
        .post(`/api/tickets/${id}/transition`)
        .set(headers)
        .send(body);
      expect(res.status).toBe(200);
    }

    const final = await prisma.ticket.findUnique({ where: { id } });
    expect(final.status).toBe("COMPLETED");
  });
});

// ── Aprovação ─────────────────────────────────────────────────────────────────

describe("POST /api/tickets/:id/approve", () => {
  it("CHEFE_SETOR aprova chamado pendente", async () => {
    const created = await createApprovalTicket();
    const ticketId = (await prisma.ticket.findFirst({ orderBy: { id: "desc" } })).id;

    const headers = await authFor("chefe");
    const res = await req()
      .post(`/api/tickets/${ticketId}/approve`)
      .set(headers)
      .send({ status: "APPROVED" });

    expect(res.status).toBe(200);
    expect(res.body.approvalStatus).toBe("APPROVED");
  });

  it("ADMIN pode aprovar chamado pendente", async () => {
    await createApprovalTicket();
    const ticketId = (await prisma.ticket.findFirst({ orderBy: { id: "desc" } })).id;

    const headers = await authFor("admin");
    const res = await req()
      .post(`/api/tickets/${ticketId}/approve`)
      .set(headers)
      .send({ status: "APPROVED" });

    expect(res.status).toBe(200);
  });

  it("USER não pode aprovar (403)", async () => {
    await createApprovalTicket();
    const ticketId = (await prisma.ticket.findFirst({ orderBy: { id: "desc" } })).id;

    const headers = await authFor("user");
    const res = await req()
      .post(`/api/tickets/${ticketId}/approve`)
      .set(headers)
      .send({ status: "APPROVED" });

    expect(res.status).toBe(403);
  });

  it("retorna 400 ao tentar aprovar chamado sem aprovação pendente", async () => {
    await createTicket(); // NOT_REQUIRED
    const ticketId = (await prisma.ticket.findFirst({ orderBy: { id: "desc" } })).id;

    const headers = await authFor("admin");
    const res = await req()
      .post(`/api/tickets/${ticketId}/approve`)
      .set(headers)
      .send({ status: "APPROVED" });

    expect(res.status).toBe(400);
  });

  it("CHEFE_SETOR pode rejeitar chamado", async () => {
    await createApprovalTicket();
    const ticketId = (await prisma.ticket.findFirst({ orderBy: { id: "desc" } })).id;

    const headers = await authFor("chefe");
    const res = await req()
      .post(`/api/tickets/${ticketId}/approve`)
      .set(headers)
      .send({ status: "REJECTED", note: "Não autorizado" });

    expect(res.status).toBe(200);
    expect(res.body.approvalStatus).toBe("REJECTED");
  });
});

// ── Rastreamento público ──────────────────────────────────────────────────────

describe("GET /api/tickets/track/:ticketNumber", () => {
  it("retorna dados do chamado pelo número público sem autenticação", async () => {
    await createTicket();
    const ticket = await prisma.ticket.findFirst({ orderBy: { id: "desc" } });

    const res = await req().get(`/api/tickets/track/${ticket.ticketNumber}`);
    expect(res.status).toBe(200);
    expect(res.body.ticketNumber).toBe(ticket.ticketNumber);
  });

  it("retorna 404 para número inexistente", async () => {
    const res = await req().get("/api/tickets/track/00000000-0000");
    expect(res.status).toBe(404);
  });
});

describe("O chamado fica no grupo em que foi criado", () => {
  let nmt;
  let nss;
  const tech = () => authFor("tech");
  const admin = () => authFor("admin");
  const get = (id) => prisma.ticket.findUnique({ where: { id } });

  beforeEach(async () => {
    nmt = await prisma.unit.upsert({ where: { name: "NMT" }, update: {}, create: { name: "NMT" } });
    nss = await prisma.unit.upsert({ where: { name: "NSS" }, update: {}, create: { name: "NSS" } });
    await prisma.user.update({ where: { id: USERS.tech.id }, data: { nucleoResponsavel: "NSS", unitId: nss.id } });
    await prisma.user.update({ where: { id: USERS.admin.id }, data: { nucleoResponsavel: "NIR", unitId: null } });
  });

  afterAll(async () => {
    await prisma.user.updateMany({ where: { id: { in: [USERS.tech.id, USERS.admin.id] } }, data: { nucleoResponsavel: null, unitId: null } });
  });

  async function nmtTicket(data = {}) {
    const res = await createTicket();
    const t = await prisma.ticket.update({ where: { ticketNumber: res.body.ticketNumber }, data: { nucleoResponsavel: "NMT", unitId: null, ...data } });
    return t.id;
  }

  it("técnico do NSS assume chamado do NMT: núcleo e unidade continuam do NMT, e ele segue atendendo", async () => {
    const id = await nmtTicket();
    const claim = await req().post(`/api/tickets/${id}/transition`).set(await tech()).send({ toStatus: "VIEWED", assignedTechId: USERS.tech.id });
    expect(claim.status).toBe(200);
    const after = await get(id);
    expect([after.nucleoResponsavel, after.unitId, after.assignedTechId]).toEqual(["NMT", nmt.id, USERS.tech.id]);
    // Fora do núcleo dele, mas é o responsável: continua podendo agir e vê o chamado na lista
    expect((await req().post(`/api/tickets/${id}/transition`).set(await tech()).send({ toStatus: "IN_SERVICE" })).status).toBe(200);
    const list = await req().get("/api/tickets").set(await tech());
    expect(list.body.tickets.some((t) => t.id === id)).toBe(true);
  });

  it("pedido de troca de núcleo ou de unidade ao atribuir é ignorado", async () => {
    const id = await nmtTicket({ unitId: nmt.id });
    await req().post(`/api/tickets/${id}/transition`).set(await tech()).send({ toStatus: "VIEWED", assignedTechId: USERS.tech.id, nucleoResponsavel: "NSS", unitId: nss.id });
    const t = await get(id);
    expect([t.nucleoResponsavel, t.unitId]).toEqual(["NMT", nmt.id]);
  });

  it("transferir (para si ou para outra pessoa) só troca o responsável", async () => {
    const id = await nmtTicket();
    await req().post(`/api/tickets/${id}/transition`).set(await tech()).send({ toStatus: "VIEWED", assignedTechId: USERS.tech.id });
    expect((await req().patch(`/api/tickets/${id}/assign`).set(await admin()).send({ assignedTechId: USERS.admin.id })).status).toBe(200);
    let t = await get(id);
    expect([t.assignedTechId, t.nucleoResponsavel, t.unitId]).toEqual([USERS.admin.id, "NMT", nmt.id]);
    const back = await req().patch(`/api/tickets/${id}/assign`).set(await admin()).send({ assignedTechId: USERS.tech.id, nucleoResponsavel: "NSS", unitId: nss.id });
    expect(back.status).toBe(200);
    t = await get(id);
    expect([t.assignedTechId, t.nucleoResponsavel, t.unitId]).toEqual([USERS.tech.id, "NMT", nmt.id]);
    expect((await req().patch(`/api/tickets/${id}/assign`).set(await admin()).send({ assignedTechId: USERS.tech.id })).body.error).toMatch(/já está com esse técnico/);
  });

  it("com \"Transferir para o núcleo do técnico\" marcado, o chamado vai para o núcleo e a unidade de quem recebe", async () => {
    const id = await nmtTicket();
    await req().post(`/api/tickets/${id}/transition`).set(await admin()).send({ toStatus: "VIEWED", assignedTechId: USERS.admin.id });
    const res = await req().patch(`/api/tickets/${id}/assign`).set(await admin()).send({ assignedTechId: USERS.tech.id, moveToTechNucleo: true });
    expect(res.status).toBe(200);
    const t = await get(id);
    expect([t.assignedTechId, t.nucleoResponsavel, t.unitId]).toEqual([USERS.tech.id, "NSS", nss.id]);
    const last = await prisma.ticketHistory.findFirst({ where: { ticketId: id }, orderBy: { id: "desc" } });
    expect(last.internalNote).toMatch(/Núcleo: NMT → NSS/);
    // Tomar para si com "Levar para o meu núcleo": vai para o núcleo de quem assumiu
    await req().patch(`/api/tickets/${id}/assign`).set(await admin()).send({ assignedTechId: USERS.admin.id, moveToTechNucleo: true });
    expect((await get(id)).nucleoResponsavel).toBe("NIR");
  });

  it("assumir com \"Levar para o meu núcleo\" leva o chamado; sem a opção, fica", async () => {
    const keep = await nmtTicket();
    await req().post(`/api/tickets/${keep}/transition`).set(await tech()).send({ toStatus: "VIEWED", assignedTechId: USERS.tech.id });
    expect((await get(keep)).nucleoResponsavel).toBe("NMT");

    const bring = await nmtTicket();
    const res = await req().post(`/api/tickets/${bring}/transition`).set(await tech()).send({ toStatus: "VIEWED", assignedTechId: USERS.tech.id, moveToTechNucleo: true });
    expect(res.status).toBe(200);
    const t = await get(bring);
    expect([t.nucleoResponsavel, t.unitId, t.assignedTechId]).toEqual(["NSS", nss.id, USERS.tech.id]);
    const last = await prisma.ticketHistory.findFirst({ where: { ticketId: bring }, orderBy: { id: "desc" } });
    expect(last.internalNote).toMatch(/Núcleo: NMT → NSS/);
  });

  describe("iniciar atendimento (arrastar para Em atendimento)", () => {
    const start = async (id, who = "tech") => req().post(`/api/tickets/${id}/start`).set(await authFor(who));

    it("aberto: quem arrasta assume e já fica Em atendimento, sem sair do núcleo, com uma linha de histórico", async () => {
      const id = await nmtTicket();
      const res = await start(id);
      expect(res.status).toBe(200);
      const t = await get(id);
      expect([t.status, t.assignedTechId, t.nucleoResponsavel, t.unitId]).toEqual(["IN_SERVICE", USERS.tech.id, "NMT", nmt.id]);
      expect(t.viewedAt).toBeTruthy();
      expect(t.inServiceAt).toBeTruthy();
      const history = await prisma.ticketHistory.findMany({ where: { ticketId: id, fromStatus: "OPEN" } });
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({ toStatus: "IN_SERVICE", actorId: USERS.tech.id });
      expect(history[0].internalNote).toMatch(/Assumido por .* · Atendimento iniciado/);
    });

    it("pausado: retoma, soma o tempo pausado e inicia; de outro técnico, toma para si", async () => {
      const id = await nmtTicket();
      await req().post(`/api/tickets/${id}/transition`).set(await admin()).send({ toStatus: "VIEWED", assignedTechId: USERS.admin.id });
      await req().post(`/api/tickets/${id}/pause`).set(await admin()).send({ reason: "peça" });
      await prisma.ticket.update({ where: { id }, data: { pausedAt: new Date(Date.now() - 60000) } });
      await prisma.user.update({ where: { id: USERS.tech.id }, data: { nucleoResponsavel: "NMT" } }); // no escopo do técnico
      const res = await start(id);
      expect(res.status).toBe(200);
      const t = await get(id);
      expect([t.status, t.assignedTechId, t.pausedAt, t.previousStatus]).toEqual(["IN_SERVICE", USERS.tech.id, null, null]);
      expect(Number(t.totalPausedMs)).toBeGreaterThanOrEqual(60000);
      const last = await prisma.ticketHistory.findFirst({ where: { ticketId: id }, orderBy: { id: "desc" } });
      expect(last.internalNote).toMatch(/Transferência de responsabilidade: .* → .* · Chamado retomado · Atendimento iniciado/);
    });

    it("técnico não toma o chamado de outro fora do seu escopo", async () => {
      const id = await nmtTicket();
      await req().post(`/api/tickets/${id}/transition`).set(await admin()).send({ toStatus: "VIEWED", assignedTechId: USERS.admin.id });
      const res = await start(id);
      expect(res.status).toBe(403);
      expect((await get(id)).assignedTechId).toBe(USERS.admin.id);
    });

    it("recusa aprovação pendente, chamado encerrado e quem não é técnico", async () => {
      const pending = await createApprovalTicket();
      const pid = (await prisma.ticket.findUnique({ where: { ticketNumber: pending.body.ticketNumber } })).id;
      expect((await start(pid)).body.error).toMatch(/aprovação/);
      const id = await nmtTicket({ status: "COMPLETED" });
      expect((await start(id)).status).toBe(400);
      expect((await start(await nmtTicket(), "chefe")).status).toBe(403);
      expect((await start(await nmtTicket(), "user")).status).toBe(403);
    });

    it("já em atendimento com quem pediu: nada muda", async () => {
      const id = await nmtTicket();
      await start(id);
      const before = await prisma.ticketHistory.count({ where: { ticketId: id } });
      expect((await start(id)).status).toBe(200);
      expect(await prisma.ticketHistory.count({ where: { ticketId: id } })).toBe(before);
    });
  });
});
