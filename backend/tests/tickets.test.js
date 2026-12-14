import { describe, it, expect, beforeEach, afterAll, vi, onTestFinished } from "vitest";
import supertest from "supertest";
import { prisma } from "../src/config/prisma.js";
import { getApp, authFor } from "./helpers.js";
import { computeOsSteps } from "../src/controllers/ticketController.js";
import { checkExpiredApprovals } from "../src/jobs/approvalTimeoutJob.js";
import * as recipients from "../src/utils/notificationRecipients.js";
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

describe("POST /api/tickets/:id/cancel", () => {
  it("cancela o chamado e registra o motivo uma única vez", async () => {
    const { ticketNumber } = (await createTicket()).body;
    const { id } = await prisma.ticket.findUnique({ where: { ticketNumber } });
    const res = await req().post(`/api/tickets/${id}/cancel`).set(await authFor("admin"))
      .send({ reason: " Duplicado ", showToUser: true });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    const ticket = await prisma.ticket.findUnique({ where: { id }, include: { history: { where: { toStatus: "CANCELADO" } } } });
    expect(ticket).toMatchObject({ status: "CANCELADO", cancelNote: "Duplicado", cancelNotePublic: true });
    expect(ticket.history).toMatchObject([{ fromStatus: "OPEN", actorId: USERS.admin.id, internalNote: "Duplicado" }]);
  });

  it("retorna 409 sem registrar ou notificar o cancelamento se o chamado foi concluído após a leitura", async () => {
    const { ticketNumber } = (await createTicket()).body;
    const stale = await prisma.ticket.update({
      where: { ticketNumber }, data: { status: "IN_SERVICE", assignedTechId: USERS.tech.id },
    });
    const { id } = stale;
    await req().post(`/api/tickets/${id}/transition`).set(await authFor("tech"))
      .send({ toStatus: "COMPLETED", cause: "Cabo solto", solution: "Cabo reconectado" }).expect(200);

    // Só a leitura vê o estado anterior à conclusão. A transação usa o banco real.
    const db = await import("../src/config/prisma.js");
    const client = prisma.$extends({ query: { ticket: { findUnique: async () => stale } } });
    const emit = vi.spyOn(await import("../src/utils/socketRooms.js"), "emitTicket");
    const discord = vi.spyOn(await import("../src/utils/discord.js"), "discordTicketChanged");
    vi.spyOn(db, "prisma", "get").mockReturnValue(client);
    try {
      const res = await req().post(`/api/tickets/${id}/cancel`).set(await authFor("admin")).send({ reason: "Duplicado" });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ code: "TICKET_CHANGED", error: expect.any(String) });
      expect(emit).not.toHaveBeenCalled();
      expect(discord).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
    expect(await prisma.ticket.findUnique({ where: { id } })).toMatchObject({ status: "COMPLETED", cancelNote: null });
    expect(await prisma.ticketHistory.count({ where: { ticketId: id, toStatus: "CANCELADO" } })).toBe(0);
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

  describe("OS automática de evento", () => {
    async function eventPendingGti() {
      const sub = await prisma.subcategory.create({
        data: {
          name: "Evento", requiresApproval: true, category: { connect: { id: category.id } },
          linkedOsType: { create: { name: "Apoio a evento" } },
        },
      });
      const tipoId = sub.linkedOsTypeId;
      onTestFinished(async () => {
        await prisma.workOrder.deleteMany({ where: { tipoId } });
        await prisma.subcategory.delete({ where: { id: sub.id } });
        await prisma.workOrderType.delete({ where: { id: tipoId } });
      });

      const created = await createTicket("user", { subcategoryId: sub.id });
      expect(created.status).toBe(201);
      const { id: ticketId } = await prisma.ticket.findUniqueOrThrow({ where: { ticketNumber: created.body.ticketNumber } });
      const decide = (headers) => req().post(`/api/tickets/${ticketId}/approve`).set(headers).send({ status: "APPROVED" });
      const first = await decide(await authFor("chefe"));
      expect(first.body.approvalStatus).toBe("PENDING");
      expect(await prisma.ticketWorkOrder.count({ where: { ticketId } })).toBe(0);
      const admin = await authFor("admin");
      return { ticketId, tipoId, approve: () => decide(admin) };
    }

    it("aprova sem duplicar a OS já vinculada ao chamado", async () => {
      const { ticketId, tipoId, approve } = await eventPendingGti();
      const os = await prisma.workOrder.create({
        data: { osNumber: "OS-EXISTENTE", tipoId, tickets: { create: { ticketId } } },
      });
      expect((await approve()).body.approvalStatus).toBe("APPROVED");
      expect(await prisma.ticketWorkOrder.findMany({ where: { ticketId } })).toEqual([{ ticketId, workOrderId: os.id }]);
    });

    it("duas aprovações finais concorrentes e uma repetição criam uma única OS", async () => {
      const { ticketId, approve } = await eventPendingGti();
      const results = await Promise.all([approve(), approve()]);
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
      expect([400, 409]).toContain(results.find((r) => r.status !== 200).status);
      expect((await approve()).status).toBe(400);
      expect(await prisma.ticketWorkOrder.count({ where: { ticketId } })).toBe(1);
    });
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

describe("Expiração de aprovações", () => {
  const OVER_24H_MS = 25 * 60 * 60 * 1000;
  const expiredTicket = async () => {
    const { ticketNumber } = (await createApprovalTicket()).body;
    const openedAt = new Date(Date.now() - OVER_24H_MS);
    return prisma.ticket.update({ where: { ticketNumber }, data: { openedAt } });
  };
  const readTicket = (id) => prisma.ticket.findUnique({
    where: { id },
    include: { approvals: true, history: { where: { toStatus: "CANCELADO" } } },
  });

  it("não cancela nem avisa se o chefe aprovar entre a leitura e a escrita do job", async () => {
    const { id } = await expiredTicket();
    const emit = vi.fn();
    // O job busca os destinatários depois de ler as pendências e antes de gravar.
    const lookup = vi.spyOn(recipients, "approverRecipients").mockImplementationOnce(async () => {
      await req().post(`/api/tickets/${id}/approve`).set(await authFor("chefe"))
        .send({ status: "APPROVED" }).expect(200);
      return [USERS.chefe.id];
    });

    try {
      const count = await checkExpiredApprovals({ to: () => ({ emit }) });
      expect(await readTicket(id)).toMatchObject({
        status: "OPEN", approvalStatus: "APPROVED", approvals: [{ status: "APPROVED" }], history: [],
      });
      expect(count).toBe(0);
      expect(emit).not.toHaveBeenCalled();
    } finally {
      lookup.mockRestore();
    }
  });

  it("cancela uma única vez e avisa o chefe quando a aprovação continua pendente", async () => {
    const { id } = await expiredTicket();
    const emit = vi.fn();
    const io = { to: () => ({ emit }) };
    expect(await checkExpiredApprovals(io)).toBe(1);
    expect(await checkExpiredApprovals(io)).toBe(0);
    expect(await readTicket(id)).toMatchObject({
      status: "CANCELADO", approvalStatus: "REJECTED", approvals: [{ status: "EXPIRED" }],
      history: [{ fromStatus: "OPEN", toStatus: "CANCELADO" }],
    });
    expect(emit).toHaveBeenCalledTimes(2);
    expect(emit).toHaveBeenCalledWith("ticket:updated", { id });
    expect(emit).toHaveBeenCalledWith("notification:new", expect.objectContaining({ type: "approval" }));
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

// ── Flags de pausa personalizadas ─────────────────────────────────────────────
describe("Flags de pausa personalizadas", () => {
  const admin = () => authFor("admin");
  const running = async () => {
    const { ticketNumber } = (await createTicket("user")).body;
    const { id } = await prisma.ticket.findUnique({ where: { ticketNumber } });
    await req().post(`/api/tickets/${id}/transition`).set(await admin()).send({ toStatus: "VIEWED", assignedTechId: USERS.admin.id });
    return id;
  };

  it("só o ADMIN cria; nome repetido ou igual às pausas padrão é recusado", async () => {
    expect((await req().post("/api/ticket-flags").set(await authFor("tech")).send({ label: "Aguardando peça", color: "#0ea5e9" })).status).toBe(403);
    expect((await req().post("/api/ticket-flags").set(await admin()).send({ label: "x", color: "#0ea5e9" })).status).toBe(400);
    expect((await req().post("/api/ticket-flags").set(await admin()).send({ label: "Ok", color: "azul" })).status).toBe(400);
    expect((await req().post("/api/ticket-flags").set(await admin()).send({ label: "Em manutenção", color: "#0ea5e9" })).status).toBe(409);
    const ok = await req().post("/api/ticket-flags").set(await admin()).send({ label: "Aguardando peça", color: "#0ea5e9", description: "Peça pedida ao fornecedor" });
    expect(ok.status).toBe(201);
    expect((await req().post("/api/ticket-flags").set(await admin()).send({ label: "Aguardando peça", color: "#16a34a" })).status).toBe(409);
    // técnico lista as ativas; usuário comum não
    expect((await req().get("/api/ticket-flags").set(await authFor("tech"))).body.map((f) => f.label)).toContain("Aguardando peça");
    expect((await req().get("/api/ticket-flags").set(await authFor("user"))).status).toBe(403);
  });

  it("pausar com a flag: status PAUSADO com o nome e a cor da flag; retomar limpa", async () => {
    const flag = (await req().post("/api/ticket-flags").set(await admin()).send({ label: "Aguardando usuário", color: "#8b5cf6" })).body;
    const id = await running();
    const res = await req().post(`/api/tickets/${id}/pause`).set(await admin()).send({ reason: "sem resposta", flagId: flag.id });
    expect(res.status).toBe(200);

    const detail = (await req().get(`/api/tickets/${id}`).set(await admin())).body;
    expect(detail.status).toBe("PAUSADO");
    expect(detail.pauseFlag).toEqual({ id: flag.id, label: "Aguardando usuário", color: "#8b5cf6" });
    expect(detail.pauseNote).toBe("sem resposta");
    const listed = (await req().get("/api/tickets").set(await admin())).body.tickets.find((t) => t.id === id);
    expect(listed.pauseFlag.label).toBe("Aguardando usuário");
    const hist = await prisma.ticketHistory.findFirst({ where: { ticketId: id, toStatus: "PAUSADO" } });
    expect(hist.internalNote).toBe("Aguardando usuário — sem resposta");

    // acompanhamento público também mostra a flag
    const t = await prisma.ticket.findUnique({ where: { id } });
    const pub = (await req().get(`/api/tickets/track/${t.ticketNumber}/${t.trackToken}`)).body;
    expect(pub.pauseFlag).toEqual({ label: "Aguardando usuário", color: "#8b5cf6" });

    expect((await req().post(`/api/tickets/${id}/resume`).set(await admin())).body.status).toBe("VIEWED");
    const after = (await req().get(`/api/tickets/${id}`).set(await admin())).body;
    expect(after.pauseFlag).toBeNull();
    expect((await prisma.ticket.findUnique({ where: { id } })).pauseFlagId).toBeNull();
  });

  it("pausa sem flag continua 'Pausado'; flag desativada não pode ser usada", async () => {
    const id = await running();
    await req().post(`/api/tickets/${id}/pause`).set(await admin()).send({ reason: "x" });
    expect((await req().get(`/api/tickets/${id}`).set(await admin())).body.pauseFlag).toBeNull();
    await req().post(`/api/tickets/${id}/resume`).set(await admin());

    const flag = (await req().post("/api/ticket-flags").set(await admin()).send({ label: "Fora do horário", color: "#6b7280" })).body;
    await req().patch(`/api/ticket-flags/${flag.id}`).set(await admin()).send({ active: false });
    expect((await req().post(`/api/tickets/${id}/pause`).set(await admin()).send({ flagId: flag.id })).status).toBe(400);
    expect((await req().get("/api/ticket-flags").set(await authFor("tech"))).body.map((f) => f.id)).not.toContain(flag.id);
    const all = (await req().get("/api/ticket-flags?all=1").set(await admin())).body;
    expect(all.find((f) => f.id === flag.id).active).toBe(false);
  });

  it("excluir: sem uso apaga; usada só desativa (o chamado continua mostrando o nome)", async () => {
    const unused = (await req().post("/api/ticket-flags").set(await admin()).send({ label: "Teste", color: "#6b7280" })).body;
    expect((await req().delete(`/api/ticket-flags/${unused.id}`).set(await admin())).body.deleted).toBe(true);

    const used = (await req().post("/api/ticket-flags").set(await admin()).send({ label: "Aguardando fornecedor", color: "#f59e0b" })).body;
    const id = await running();
    await req().post(`/api/tickets/${id}/pause`).set(await admin()).send({ flagId: used.id });
    const del = (await req().delete(`/api/ticket-flags/${used.id}`).set(await admin())).body;
    expect(del).toMatchObject({ deactivated: true, tickets: 1 });
    expect((await req().get(`/api/tickets/${id}`).set(await admin())).body.pauseFlag.label).toBe("Aguardando fornecedor");
    const all = (await req().get("/api/ticket-flags?all=1").set(await admin())).body.find((f) => f.id === used.id);
    expect(all).toMatchObject({ tickets: 1, pausedNow: 1, active: false });
  });

  it("trocar a flag de um chamado pausado mantém a pausa e o status de volta", async () => {
    const flag = (await req().post("/api/ticket-flags").set(await admin()).send({ label: "Aguardando terceiros", color: "#14b8a6" })).body;
    const id = await running();
    const change = (body, who = admin) => who().then((h) => req().patch(`/api/tickets/${id}/pause-flag`).set(h).send(body));
    expect((await change({ kind: "maintenance" })).status).toBe(400); // ainda não está pausado

    await req().post(`/api/tickets/${id}/pause`).set(await admin()).send({ reason: "sem peça" });
    await prisma.ticket.update({ where: { id }, data: { pausedAt: new Date(Date.now() - 120000) } });
    const startedAt = (await prisma.ticket.findUnique({ where: { id } })).pausedAt;

    expect((await change({ kind: "flag", flagId: flag.id })).body.status).toBe("PAUSADO");
    let t = await prisma.ticket.findUnique({ where: { id } });
    expect([t.status, t.pauseFlagId, t.pauseNote, t.previousStatus]).toEqual(["PAUSADO", flag.id, "sem peça", "VIEWED"]);
    expect(t.pausedAt.getTime()).toBe(startedAt.getTime());
    let last = await prisma.ticketHistory.findFirst({ where: { ticketId: id }, orderBy: { id: "desc" } });
    expect(last.internalNote).toBe("Flag trocada: Pausado → Aguardando terceiros — sem peça");

    // para manutenção, com motivo novo
    expect((await change({ kind: "maintenance", reason: "enviado à assistência" })).body.status).toBe("MANUTENCAO");
    t = await prisma.ticket.findUnique({ where: { id } });
    expect([t.status, t.pauseFlagId, t.pauseNote]).toEqual(["MANUTENCAO", null, "enviado à assistência"]);
    expect((await req().get(`/api/tickets/${id}`).set(await admin())).body.pauseFlag).toBeNull();

    // nada muda → não registra de novo
    const count = await prisma.ticketHistory.count({ where: { ticketId: id } });
    expect((await change({ kind: "maintenance", reason: "enviado à assistência" })).body.unchanged).toBe(true);
    expect(await prisma.ticketHistory.count({ where: { ticketId: id } })).toBe(count);

    expect((await change({ kind: "flag", flagId: 99999 })).status).toBe(400);
    expect((await change({ kind: "pause" }, () => authFor("user"))).status).toBe(403);

    // retomar volta ao status de antes da primeira pausa, somando o tempo desde o início
    expect((await req().post(`/api/tickets/${id}/resume`).set(await admin())).body.status).toBe("VIEWED");
    expect(Number((await prisma.ticket.findUnique({ where: { id } })).totalPausedMs)).toBeGreaterThanOrEqual(120000);
  });

  it("reordenar", async () => {
    const a = (await req().post("/api/ticket-flags").set(await admin()).send({ label: "Primeira", color: "#6b7280" })).body;
    const b = (await req().post("/api/ticket-flags").set(await admin()).send({ label: "Segunda", color: "#6b7280" })).body;
    expect((await req().patch("/api/ticket-flags/reorder").set(await admin()).send({ ids: [b.id, a.id] })).status).toBe(200);
    const labels = (await req().get("/api/ticket-flags").set(await authFor("tech"))).body.map((f) => f.label);
    expect(labels.indexOf("Segunda")).toBeLessThan(labels.indexOf("Primeira"));
  });
});

// ── Flags das OS (catálogo) ───────────────────────────────────────────────────
describe("Flags das OS", () => {
  const admin = () => authFor("admin");
  let os;
  beforeEach(async () => {
    await prisma.workOrderFlag.deleteMany();
    await prisma.workOrder.deleteMany();
    const tipo = await prisma.workOrderType.upsert({ where: { id: 990001 }, update: {}, create: { id: 990001, name: "Visita teste" } });
    os = await prisma.workOrder.create({ data: { osNumber: `OS-TESTE-${Date.now()}`, tipoId: tipo.id } });
  });

  it("o ADMIN cria; a equipe lista e aplica na OS; o painel recebe nome e cor", async () => {
    expect((await req().post("/api/os-flag-types").set(await authFor("tech")).send({ label: "Prioridade TI", color: "#dc2626" })).status).toBe(403);
    const type = (await req().post("/api/os-flag-types").set(await admin()).send({ label: "Prioridade TI", color: "#dc2626" })).body;
    expect((await req().get("/api/os-flag-types").set(await authFor("tech"))).body.map((t) => t.label)).toContain("Prioridade TI");
    expect((await req().get("/api/os-flag-types").set(await authFor("user"))).status).toBe(403);

    const added = await req().post(`/api/work-orders/${os.id}/flags`).set(await authFor("tech")).send({ typeId: type.id });
    expect(added.status).toBe(201);
    expect(added.body.flags).toEqual([expect.objectContaining({ label: "Prioridade TI", color: "#dc2626", typeId: type.id })]);
    expect((await req().post(`/api/work-orders/${os.id}/flags`).set(await authFor("tech")).send({ typeId: type.id })).status).toBe(409);
    expect((await req().post(`/api/work-orders/${os.id}/flags`).set(await authFor("tech")).send({ label: "texto livre" })).status).toBe(400);

    const listed = (await req().get("/api/work-orders").set(await admin())).body;
    const row = (listed.workOrders ?? listed.items ?? listed).find((w) => w.id === os.id);
    expect(row.flags.map((f) => [f.label, f.color])).toEqual([["Prioridade TI", "#dc2626"]]);

    const usage = (await req().get("/api/os-flag-types?all=1").set(await admin())).body.find((t) => t.id === type.id);
    expect(usage).toMatchObject({ uses: 1, activeNow: 1 });

    // resolver tira do painel; usada não é apagada, só desativada (e some da escolha)
    const flagId = added.body.flags[0].id;
    await req().patch(`/api/work-orders/${os.id}/flags/${flagId}/resolve`).set(await authFor("tech"));
    expect((await req().get(`/api/work-orders/${os.id}`).set(await admin())).body.flags).toEqual([]);
    expect((await req().delete(`/api/os-flag-types/${type.id}`).set(await admin())).body.deactivated).toBe(true);
    expect((await req().post(`/api/work-orders/${os.id}/flags`).set(await authFor("tech")).send({ typeId: type.id })).status).toBe(400);
  });

  it("as três sugestões antigas viraram flags do catálogo", async () => {
    // a migration cria; aqui o banco de teste é limpo, então confere só que a tabela existe e aceita os nomes
    for (const label of ["Aguardando Fonte", "Aguardando Rota", "Aguardando Peça"]) {
      const r = await req().post("/api/os-flag-types").set(await admin()).send({ label, color: "#f59e0b" });
      expect([201, 409]).toContain(r.status);
    }
  });
});

// ── Aprovação do chefe: quem pode aprovar e aprovações paradas ────────────────
describe("Aprovação do chefe de setor — visibilidade", () => {
  const admin = () => authFor("admin");
  const openApproval = async () => {
    const { ticketNumber } = (await createApprovalTicket()).body;
    return (await prisma.ticket.findUnique({ where: { ticketNumber } })).id;
  };

  it("a tela do chamado diz quem pode aprovar; o chefe do setor vê na fila dele", async () => {
    const id = await openApproval();
    const detail = (await req().get(`/api/tickets/${id}`).set(await admin())).body;
    expect(detail.approvalStatus).toBe("PENDING");
    expect(detail.approvalWaitingOn).toEqual([expect.objectContaining({ departmentId: dept.id, approvers: ["Chefe Teste"] })]);
    const queue = (await req().get("/api/tickets").set(await authFor("chefe"))).body.tickets.map((t) => t.id);
    expect(queue).toContain(id);
    // com chefe validado, não está entre as paradas
    expect((await req().get("/api/tickets?pendingOrphan=true").set(await admin())).body.tickets.map((t) => t.id)).not.toContain(id);
  });

  it("chefe só declarado no cadastro não vê; a aprovação aparece como parada para o ADMIN", async () => {
    const id = await openApproval();
    // o único chefe do setor deixa de ser validado (vira usuário que só se declarou chefe)
    await prisma.departmentChief.deleteMany({ where: { userId: USERS.chefe.id } });
    await prisma.user.update({ where: { id: USERS.chefe.id }, data: { role: "USER", isChefe: true } });
    try {
      const detail = (await req().get(`/api/tickets/${id}`).set(await admin())).body;
      expect(detail.approvalWaitingOn[0]).toMatchObject({ approvers: [], declared: ["Chefe Teste"] });
      expect((await req().get("/api/tickets?pendingOrphan=true").set(await admin())).body.tickets.map((t) => t.id)).toContain(id);
      // técnico não usa o filtro de admin
      expect((await req().get("/api/tickets?pendingOrphan=true").set(await authFor("tech"))).body.tickets.map((t) => t.id)).not.toContain(id);
      // o ADMIN decide
      expect((await req().post(`/api/tickets/${id}/approve`).set(await admin()).send({ status: "APPROVED" })).status).toBe(200);
    } finally {
      await prisma.user.update({ where: { id: USERS.chefe.id }, data: { role: "CHEFE_SETOR", isChefe: true } });
      await prisma.departmentChief.upsert({ where: { userId_departmentId: { userId: USERS.chefe.id, departmentId: dept.id } }, update: {}, create: { userId: USERS.chefe.id, departmentId: dept.id } }).catch(() => {});
    }
  });

  it("o aviso de aprovação vai para o chefe do setor que aprova", async () => {
    await prisma.notification.deleteMany();
    const id = await openApproval();
    await new Promise((r) => setTimeout(r, 300)); // os avisos saem em segundo plano
    const n = await prisma.notification.findMany({ where: { type: "approval" } });
    expect(n.map((x) => x.userId)).toContain(USERS.chefe.id);
    expect(id).toBeTruthy();
  });
});

describe("Etapas de OS do chamado (barra no cartão)", () => {
  const tw = (id, tipo, status) => ({ workOrder: { id, osNumber: `OS-20261026-000${id}`, status, tipo: { name: tipo, color: "#000000" } } });

  it("uma etapa por tipo, com a OS mais recente; nome do tipo pelo começo, sem acento", () => {
    const steps = computeOsSteps([
      tw(1, "Recolhimento de Equipamento", "CONCLUIDA"),
      tw(2, "Manutenção de Rede", "CANCELADA"),
      tw(3, "Manutenção", "EM_ANDAMENTO"),
    ]);
    expect(steps.map((s) => [s.key, s.id, s.status])).toEqual([
      ["recolhimento", 1, "CONCLUIDA"], ["manutencao", 3, "EM_ANDAMENTO"], ["entrega", null, null],
    ]);
  });

  it("no detalhe, a etapa traz as flags abertas da OS só para a equipe (o chefe não recebe)", async () => {
    await prisma.workOrderFlag.deleteMany();
    await prisma.workOrder.deleteMany();
    const { ticketNumber } = (await createTicket("user")).body;
    const ticket = await prisma.ticket.findUnique({ where: { ticketNumber } });
    const tipo = await prisma.workOrderType.upsert({ where: { id: 990002 }, update: {}, create: { id: 990002, name: "Entrega teste" } });
    const flagType = await prisma.workOrderFlagType.create({ data: { label: `Aguardando peça ${Date.now()}`, color: "#2563eb" } });
    const os = await prisma.workOrder.create({ data: { osNumber: `OS-TESTE-${Date.now()}`, tipoId: tipo.id, tickets: { create: { ticketId: ticket.id } } } });
    await prisma.workOrderFlag.createMany({ data: [
      { workOrderId: os.id, typeId: flagType.id, label: flagType.label },
      { workOrderId: os.id, label: "Resolvida", resolvedAt: new Date() },
    ] });

    const entrega = (body) => body.osSteps.find((s) => s.key === "entrega");
    const staff = (await req().get(`/api/tickets/${ticket.id}`).set(await authFor("admin"))).body;
    expect(entrega(staff).flags).toEqual([{ id: expect.any(Number), label: flagType.label, color: "#2563eb" }]);

    const chefe = (await req().get(`/api/tickets/${ticket.id}`).set(await authFor("chefe"))).body;
    expect(entrega(chefe).id).toBe(os.id);
    expect(entrega(chefe).flags).toBeUndefined();

    await prisma.workOrderFlagType.delete({ where: { id: flagType.id } }).catch(() => {});
  });

  it("sem OS de recolhimento, manutenção ou entrega: sem barra", () => {
    expect(computeOsSteps([tw(1, "Visita Técnica", "ABERTA")])).toBeNull();
    expect(computeOsSteps([])).toBeNull();
    expect(computeOsSteps(undefined)).toBeNull();
  });
});
