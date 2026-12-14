import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import { prisma } from "../src/config/prisma.js";
import { HOSTS_ENABLED_FLAG } from "../src/utils/hostsModule.js";
import { authFor, getApp } from "./helpers.js";
import { USERS } from "./setup.js";

const path = "/api/monitoring/backups";
const token = randomUUID();
const req = () => supertest(getApp());
const hostPost = route => req().post(`${path}/${route}`).set("Authorization", `Bearer ${token}`);
const report = () => hostPost("report");
const next = () => hostPost("requests/next");
const done = (id, ok) => hostPost(`requests/${id}/done`).send({ ok });
const run = (auth, body = {}) => req().post(`${path}/run`).set(auth).send(body);
const minutesAgo = minutes => new Date(Date.now() - minutes * 60000);
const enable = () => prisma.configFlag.create({ data: { key: HOSTS_ENABLED_FLAG, value: "true" } });

function payload(daysAgo = 0) {
  const end = Date.now() - daysAgo * 86400000;
  return {
    target: "hub-gti", label: "HUB GTi", status: "SUCCESS",
    startedAt: new Date(end - 60000).toISOString(), finishedAt: new Date(end).toISOString(),
    sizeBytes: 5000000000, durationSec: 60, fileName: "hub.sql", message: null, host: "srv",
  };
}

beforeEach(async () => {
  await prisma.backupRun.deleteMany();
  await prisma.backupRequest.deleteMany();
  await prisma.configFlag.deleteMany({ where: { key: HOSTS_ENABLED_FLAG } });
  vi.stubEnv("BACKUP_REPORT_TOKEN", token);
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /monitoring/backups/report", () => {
  it("responde 503 sem token configurado", async () => {
    vi.stubEnv("BACKUP_REPORT_TOKEN", undefined);
    const res = await report().send(payload()).expect(503);
    expect(res.body.code).toBe("BACKUP_REPORT_DISABLED");
  });

  it("recusa token ausente, errado ou fora do esquema Bearer", async () => {
    await req().post(`${path}/report`).send(payload()).expect(401);
    await req().post(`${path}/report`).set("Authorization", "Bearer errado").send(payload()).expect(401);
    await req().post(`${path}/report`).set("Authorization", `Basic ${token}`).send(payload()).expect(401);
  });

  it("rejeita campos inválidos antes de gravar", async () => {
    for (const invalid of [
      { target: "HUB GTi" }, { label: "" }, { status: "OK" },
      { startedAt: "2026-12-14T18:00:00" }, { finishedAt: "inválido" },
      { sizeBytes: -1 }, { durationSec: 1.5 }, { fileName: "a".repeat(161) },
      { message: "a".repeat(2001) }, { host: "a".repeat(81) },
      { forced: "true" }, { requestId: 0 }, { requestId: 1.5 }, { requestId: 2147483648 },
    ]) {
      await report().send({ ...payload(), ...invalid }).expect(400);
    }
    expect(await prisma.backupRun.count()).toBe(0);
  });

  it("grava sem sessão mesmo com o módulo desligado e remove execuções com mais de 120 dias", async () => {
    const old = payload(121);
    await prisma.backupRun.create({ data: { ...old, sizeBytes: null } });
    const res = await report().send(payload(119)).expect(201);
    expect(res.body).toEqual({ id: expect.any(Number) });
    expect(await prisma.backupRun.findMany({ select: { id: true } })).toEqual([res.body]);
  });
});

describe("Solicitações de backup", () => {
  it("cria e audita uma única solicitação para cliques simultâneos no mesmo destino", async () => {
    await enable();
    const auth = await authFor("admin");
    const target = "hub-gti";
    const results = await Promise.all([run(auth, { target }), run(auth, { target })]);
    expect(results.map(r => r.status).sort()).toEqual([200, 202]);
    const created = results.find(r => r.status === 202);
    expect(created.body).toEqual({
      existing: false,
      request: {
        id: expect.any(Number), target, status: "PENDING", requestedAt: expect.any(String), claimedAt: null,
        requestedBy: { id: USERS.admin.id, name: USERS.admin.name },
      },
    });
    const { request } = created.body;
    expect(results.find(r => r.status === 200).body).toEqual({ existing: true, request });
    const logs = await prisma.auditLog.findMany({ where: { targetType: "BackupRequest", targetId: String(request.id) } });
    expect(logs).toMatchObject([{
      actorId: USERS.admin.id, actorName: USERS.admin.name, action: "BACKUP_REQUEST", details: expect.stringContaining(target),
    }]);
    expect((await req().get(path).set(auth).expect(200)).body.requests).toEqual([request]);
  });

  it("assume por ordem de chegada e reutiliza o pedido geral até a conclusão", async () => {
    await enable();
    const auth = await authFor("admin");
    const target = "pitrig";
    const first = (await run(auth, { target }).expect(202)).body.request;
    const all = (await run(auth, { target: null }).expect(202)).body.request;
    await done(first.id, true).expect(409);
    await next().expect(200, { id: first.id, target });
    await done(first.id, false).expect(200, { ok: true });
    expect(await prisma.backupRequest.findUnique({ where: { id: first.id } })).toMatchObject({
      status: "FAILED", finishedAt: expect.any(Date),
    });
    await next().expect(200, { id: all.id, target: null });
    const repeated = await run(auth, { target }).expect(200);
    expect(repeated.body).toEqual({
      existing: true, request: { ...all, status: "RUNNING", claimedAt: expect.any(String) },
    });
    await next().expect(204);
    const data = { ...payload(), forced: true, requestId: all.id };
    const { body } = await report().send(data).expect(201);
    expect(await prisma.backupRun.findUnique({ where: body })).toMatchObject({ forced: true, requestId: all.id });
    const overview = (await req().get(path).set(auth).expect(200)).body;
    expect(overview.targets[0].lastRun.forced).toBe(true);
    expect(overview.requests).toEqual([repeated.body.request]);
    await done(all.id, true).expect(200, { ok: true });
    await done(all.id, false).expect(409);
    expect(await prisma.backupRequest.findUnique({ where: { id: all.id } })).toMatchObject({
      status: "DONE", finishedAt: expect.any(Date),
    });
    await run(auth).expect(202);
  });

  it("entrega o mesmo pedido a apenas um servidor", async () => {
    await enable();
    const { body } = await run(await authFor("admin")).expect(202);
    const results = await Promise.all([next(), next()]);
    expect(results.map(r => r.status).sort()).toEqual([200, 204]);
    expect(results.find(r => r.status === 200).body).toEqual({ id: body.request.id, target: null });
  });

  it("expira pendências em next e execuções no painel, exibindo só a última expiração por 24 h", async () => {
    await enable();
    const auth = await authFor("admin");
    const requestedById = USERS.admin.id;
    const pending = await prisma.backupRequest.create({ data: { requestedById, requestedAt: minutesAgo(11) } });
    await next().expect(204);
    expect(await prisma.backupRequest.findUnique({ where: { id: pending.id } })).toMatchObject({ status: "EXPIRED" });
    const running = await prisma.backupRequest.create({
      data: { requestedById, status: "RUNNING", requestedAt: minutesAgo(45), claimedAt: minutesAgo(41) },
    });
    const { body } = await req().get(path).set(auth).expect(200);
    expect(body.requests).toEqual([]);
    expect(body.lastExpired).toMatchObject({ id: running.id, status: "EXPIRED", requestedBy: { id: requestedById } });
    await done(running.id, true).expect(409);
    await prisma.backupRequest.updateMany({ data: { finishedAt: minutesAgo(25 * 60) } });
    expect((await req().get(path).set(auth).expect(200)).body.lastExpired).toBeNull();
  });

  it("conta os 40 minutos desde o início da execução e mantém pendências com menos de 10 minutos", async () => {
    await enable();
    const auth = await authFor("admin");
    const requestedById = USERS.admin.id;
    const running = await prisma.backupRequest.create({
      data: { requestedById, target: "pitrig", status: "RUNNING", requestedAt: minutesAgo(45), claimedAt: minutesAgo(39) },
    });
    const pending = await prisma.backupRequest.create({
      data: { requestedById, target: "hub-gti", requestedAt: minutesAgo(9) },
    });
    const { body } = await req().get(path).set(auth).expect(200);
    expect(body.requests.map(request => request.id)).toEqual([running.id, pending.id]);
    expect(body.lastExpired).toBeNull();
    await prisma.configFlag.update({ where: { key: HOSTS_ENABLED_FLAG }, data: { value: "false" } });
    await run(auth).expect(403);
    await next().expect(200, { id: pending.id, target: pending.target });
    await done(running.id, true).expect(200);
  });

  it("um pedido vencido não bloqueia uma nova solicitação", async () => {
    await enable();
    await prisma.backupRequest.create({ data: { requestedById: USERS.admin.id, requestedAt: minutesAgo(11) } });
    await run(await authFor("admin")).expect(202);
  });

  it("exige sessão de ADMIN e módulo ligado para solicitar", async () => {
    await req().post(`${path}/run`).send({}).expect(401);
    const off = await run(await authFor("admin")).expect(403);
    expect(off.body.code).toBe("HOSTS_DISABLED");
    await enable();
    await run(await authFor("tech")).expect(403);
  });

  it("recusa destinos fora da lista", async () => {
    await enable();
    const auth = await authFor("admin");
    for (const target of ["extra", "", 1]) await run(auth, { target }).expect(400);
  });

  it("exige o token do servidor para assumir e concluir", async () => {
    await req().post(`${path}/requests/next`).expect(401);
    await req().post(`${path}/requests/1/done`).set(await authFor("admin")).send({ ok: true }).expect(401);
    vi.stubEnv("BACKUP_REPORT_TOKEN", undefined);
    await next().expect(503);
    await done(1, true).expect(503);
  });

  it("responde 204 sem pendências, 404 para pedido desconhecido e 400 para conclusão inválida", async () => {
    await next().expect(204);
    await done(1, true).expect(404);
    await done(1, "false").expect(400);
    await done("abc", false).expect(400);
  });
});

describe("GET /monitoring/backups", () => {
  it("exige sessão e bloqueia o ADMIN com o módulo desligado", async () => {
    await req().get(path).expect(401);
    const res = await req().get(path).set(await authFor("admin")).expect(403);
    expect(res.body).toEqual({ error: "Módulo Monitoramento desligado", code: "HOSTS_DISABLED" });
  });

  it("bloqueia o técnico mesmo com o módulo ligado", async () => {
    await enable();
    await req().get(path).set(await authFor("tech")).expect(403);
  });

  it("entrega ao ADMIN o calendário e os dados da última execução em JSON", async () => {
    await enable();
    const { target, label, ...run } = payload();
    await report().send({ target, label, ...run }).expect(201);
    const { body } = await req().get(path).set(await authFor("admin")).expect(200);
    expect(body.schedule).toEqual({ time: "18:00", timezone: "America/Manaus", lateAfterHours: 26 });
    expect(new Date(body.generatedAt).toISOString()).toBe(body.generatedAt);
    expect(body.targets).toHaveLength(3);
    const [hub] = body.targets;
    const { finishedAt, sizeBytes, durationSec, fileName } = run;
    expect(hub).toEqual({
      target, label, state: "ok", lastRun: { ...run, forced: false },
      lastSuccess: { finishedAt, sizeBytes, durationSec, fileName, forced: false }, days: expect.any(Array),
    });
    expect(hub.days).toHaveLength(30);
    expect(hub.days).toContainEqual({ date: expect.any(String), status: "SUCCESS", sizeBytes, forced: false });
    expect(body.requests).toEqual([]);
    expect(body.lastExpired).toBeNull();
  });

  it("mantém a última falha e o último sucesso mesmo antes dos 31 dias", async () => {
    await enable();
    const success = payload(60);
    const failure = { ...payload(40), status: "FAILED", sizeBytes: null, message: "Sem espaço" };
    await report().send(failure).expect(201);
    await report().send(success).expect(201);
    const { body } = await req().get(path).set(await authFor("admin")).expect(200);
    expect(body.targets[0]).toMatchObject({
      state: "failed", lastRun: { finishedAt: failure.finishedAt, message: failure.message },
      lastSuccess: { finishedAt: success.finishedAt },
    });
    expect(body.targets[0].days.every(day => day.status === null)).toBe(true);
  });
});
