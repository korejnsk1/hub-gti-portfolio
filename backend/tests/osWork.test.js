import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import supertest from "supertest";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { prisma } from "../src/config/prisma.js";
import { getApp, authFor } from "./helpers.js";
import { USERS, dept, category, subcategory } from "./setup.js";
import { isMaintenanceType } from "../src/utils/osWork.js";

const req = () => supertest(getApp());

let maintenance, delivery, tech2, seq = 0;
const tech2Auth = () => ({ Authorization: `Bearer ${jwt.sign({ id: tech2.id, role: "TECHNICIAN", name: tech2.name, mustChangePassword: false }, process.env.JWT_SECRET)}` });

async function newOs(data = {}) {
  seq += 1;
  return prisma.workOrder.create({ data: { osNumber: `OS-TRAB-${Date.now()}-${seq}`, tipoId: maintenance.id, ...data } });
}
const start = async (osId, auth) => req().post(`/api/work-orders/${osId}/work/start`).set(await auth);
const stop = async (osId, auth, body = {}) => req().post(`/api/work-orders/${osId}/work/stop`).set(await auth).send(body);
const PAUSE = { pauseReason: "INTERVALO" };
const openSessions = (osId) => prisma.osWorkSession.findMany({ where: { osId, endedAt: null } });

beforeAll(async () => {
  maintenance = await prisma.workOrderType.create({ data: { name: "Manutenção" } });
  delivery = await prisma.workOrderType.create({ data: { name: "Entrega" } });
  tech2 = await prisma.user.create({
    data: { name: "Técnico Dois", cpf: "15350946056", role: "TECHNICIAN", sector: "GTI", active: true, departmentId: dept.id, passwordHash: await bcrypt.hash("Tech2@test123", 10) },
  });
});

beforeEach(async () => {
  await prisma.osWorkSession.deleteMany();
  await prisma.osTecnico.deleteMany();
  await prisma.osHistory.deleteMany();
  await prisma.ticketWorkOrder.deleteMany();
  await prisma.ticketHistory.deleteMany();
  await prisma.ticket.deleteMany();
  await prisma.dailyCounter.deleteMany();
  await prisma.workOrder.deleteMany();
  await prisma.user.update({ where: { id: tech2.id }, data: { active: true } });
  await prisma.configFlag.upsert({ where: { key: "OS_WORK_TIME_ENABLED" }, update: { value: "true" }, create: { key: "OS_WORK_TIME_ENABLED", value: "true" } });
});

describe("Tempo de trabalho em OS de manutenção", () => {
  it("reconhece os tipos de manutenção pelo começo do nome, sem acento", () => {
    expect(["Manutenção", "Manutenção de Rede", "manutencao de camera"].every((name) => isMaintenanceType({ name }))).toBe(true);
    expect(["Entrega", "Recolhimento de Equipamento", "Infraestrutura de Redes"].some((name) => isMaintenanceType({ name }))).toBe(false);
  });

  it("OS que não é de manutenção não tem controle de tempo", async () => {
    const os = await newOs({ tipoId: delivery.id });
    expect((await start(os.id, authFor("tech"))).status).toBe(400);
    expect((await req().get(`/api/work-orders/${os.id}`).set(await authFor("tech"))).body.work).toBeNull();
  });

  it("assumir OS aberta inicia a OS, entra na equipe e abre a contagem", async () => {
    const os = await newOs();
    const res = await start(os.id, authFor("tech"));
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("EM_ANDAMENTO");
    expect(res.body.tecnicos.map((t) => t.id)).toContain(USERS.tech.id);
    expect(res.body.work.sessions).toHaveLength(1);
    expect(res.body.work.sessions[0]).toMatchObject({ user: { id: USERS.tech.id }, endedAt: null });
    const hist = await prisma.osHistory.findMany({ where: { osId: os.id } });
    expect(hist.map((h) => [h.fromStatus, h.toStatus])).toEqual([["ABERTA", "EM_ANDAMENTO"]]);
  });

  it("assumir leva o chamado vinculado para Em manutenção, como o botão Iniciar", async () => {
    const created = await req().post("/api/tickets").set(await authFor("user")).send({ categoryId: category.id, subcategoryId: subcategory.id });
    const ticket = await prisma.ticket.update({ where: { ticketNumber: created.body.ticketNumber }, data: { status: "IN_SERVICE" } });
    const os = await newOs({ tickets: { create: { ticketId: ticket.id } } });
    expect((await start(os.id, authFor("tech"))).status).toBe(200);
    expect((await prisma.ticket.findUnique({ where: { id: ticket.id } })).status).toBe("MANUTENCAO");
  });

  it("OS aberta com trava (autorização pendente) não é assumida e não abre contagem", async () => {
    const os = await newOs({ authorizationStatus: "PENDING" });
    const res = await start(os.id, authFor("tech"));
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/autoriza/i);
    expect(await openSessions(os.id)).toHaveLength(0);
    expect((await prisma.workOrder.findUnique({ where: { id: os.id } })).status).toBe("ABERTA");
  });

  it("enquanto alguém trabalha, outra pessoa não assume e vê quem está", async () => {
    const os = await newOs();
    await start(os.id, authFor("tech"));
    const res = await start(os.id, tech2Auth());
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: "OS_BUSY", worker: { id: USERS.tech.id } });
    expect((await start(os.id, authFor("tech"))).body.code).toBe("ALREADY_WORKING");
  });

  it("uma OS de manutenção por vez: a segunda mostra a OS em andamento", async () => {
    const a = await newOs();
    const b = await newOs();
    await start(a.id, authFor("tech"));
    const res = await start(b.id, authFor("tech"));
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: "USER_BUSY", activeOs: { id: a.id, osNumber: a.osNumber } });
    expect((await prisma.workOrder.findUnique({ where: { id: b.id } })).status).toBe("ABERTA");
    const mine = await req().get("/api/work-orders/my-work").set(await authFor("tech"));
    expect(mine.body.active).toMatchObject({ osId: a.id, osNumber: a.osNumber });
  });

  it("dois cliques ao mesmo tempo: só um assume", async () => {
    const os = await newOs();
    const results = await Promise.all([start(os.id, authFor("tech")), start(os.id, tech2Auth())]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await openSessions(os.id)).toHaveLength(1);
    expect(await prisma.osHistory.count({ where: { osId: os.id } })).toBe(1);
  });

  it("parar: só quem trabalha ou o ADMIN; o tempo acumula em sessões", async () => {
    const os = await newOs();
    await start(os.id, authFor("tech"));
    expect((await stop(os.id, tech2Auth(), PAUSE)).status).toBe(403);

    // Motivo obrigatório; "Outro" precisa de descrição
    expect((await stop(os.id, authFor("tech"))).status).toBe(400);
    expect((await stop(os.id, authFor("tech"), { pauseReason: "INVENTADO" })).status).toBe(400);
    expect((await stop(os.id, authFor("tech"), { pauseReason: "OUTRO", note: "  " })).status).toBe(400);
    expect(await openSessions(os.id)).toHaveLength(1);

    const own = await stop(os.id, authFor("tech"), { pauseReason: "AGUARDANDO_PECA" });
    expect(own.status).toBe(200);
    expect(own.body.work.sessions[0]).toMatchObject({ endReason: "PAUSA", pauseReason: "AGUARDANDO_PECA", endNote: null, endedBy: { id: USERS.tech.id } });
    expect((await stop(os.id, authFor("tech"), PAUSE)).status).toBe(409);

    await start(os.id, authFor("tech"));
    const forced = await stop(os.id, authFor("admin"), { pauseReason: "ESQUECIDO", note: "  Esqueceu ligado  " });
    expect(forced.status).toBe(200);
    const last = forced.body.work.sessions.at(-1);
    expect(last).toMatchObject({ endReason: "ADMIN", pauseReason: "ESQUECIDO", endNote: "Esqueceu ligado", user: { id: USERS.tech.id } });
    expect(forced.body.work.sessions).toHaveLength(2);

    // Depois de parado, outra pessoa pode assumir
    expect((await start(os.id, tech2Auth())).status).toBe(200);
  });

  it("concluir ou cancelar a OS encerra a contagem; OS finalizada não é assumida", async () => {
    const os = await newOs();
    await start(os.id, authFor("tech"));
    const done = await req().post(`/api/work-orders/${os.id}/transition`).set(await authFor("admin")).send({ toStatus: "CONCLUIDA" });
    expect(done.status).toBe(200);
    expect(done.body.work.sessions[0]).toMatchObject({ endReason: "CONCLUIDA" });
    expect(await openSessions(os.id)).toHaveLength(0);
    expect((await start(os.id, authFor("tech"))).status).toBe(400);
    // Liberou o técnico para outra OS
    expect((await start((await newOs()).id, authFor("tech"))).status).toBe(200);
  });

  it("sair da equipe, trocar o tipo da OS ou desativar o usuário encerra a contagem", async () => {
    const a = await newOs();
    await start(a.id, authFor("tech"));
    await req().delete(`/api/work-orders/${a.id}/tecnicos/${USERS.tech.id}`).set(await authFor("admin"));
    expect((await prisma.osWorkSession.findFirst({ where: { osId: a.id } })).endReason).toBe("REMOVIDO");

    const b = await newOs();
    await start(b.id, authFor("tech"));
    const changed = await req().patch(`/api/work-orders/${b.id}`).set(await authFor("admin")).send({ tipoId: delivery.id });
    expect(changed.status).toBe(200);
    expect(changed.body.work).toBeNull();
    expect((await prisma.osWorkSession.findFirst({ where: { osId: b.id } })).endReason).toBe("TIPO");

    const c = await newOs();
    await start(c.id, tech2Auth());
    expect((await req().patch(`/api/users/${tech2.id}`).set(await authFor("admin")).send({ active: false })).status).toBe(200);
    expect((await prisma.osWorkSession.findFirst({ where: { osId: c.id } })).endReason).toBe("DESATIVADO");
  });

  it("usuário com horas registradas não é excluído (orienta a desativar)", async () => {
    const os = await newOs();
    await start(os.id, tech2Auth());
    await stop(os.id, tech2Auth(), PAUSE);
    const res = await req().delete(`/api/users/${tech2.id}`).set(await authFor("admin"));
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/Desative/);
  });

  it("desligado em Sistema: não assume, não aparece em my-work e desligar encerra as contagens abertas", async () => {
    const os = await newOs();
    await start(os.id, authFor("tech"));
    const off = await req().put("/api/admin/config-flags").set(await authFor("admin")).send({ OS_WORK_TIME_ENABLED: "false" });
    expect(off.status).toBe(200);
    const closed = await prisma.osWorkSession.findFirst({ where: { osId: os.id } });
    expect(closed).toMatchObject({ endReason: "RECURSO", endedById: USERS.admin.id, activeUserId: null });
    expect(closed.endedAt).not.toBeNull();

    expect((await start(os.id, authFor("tech"))).status).toBe(400);
    expect((await req().get("/api/work-orders/my-work").set(await authFor("tech"))).body.active).toBeNull();
    expect((await req().get("/api/config")).body.osWorkTimeEnabled).toBe(false);

    // Religado, as horas antigas continuam na OS
    await req().put("/api/admin/config-flags").set(await authFor("admin")).send({ OS_WORK_TIME_ENABLED: "true" });
    expect((await req().get("/api/config")).body.osWorkTimeEnabled).toBe(true);
    const res = await start(os.id, authFor("tech"));
    expect(res.status).toBe(200);
    expect(res.body.work.sessions).toHaveLength(2);
  });
});
