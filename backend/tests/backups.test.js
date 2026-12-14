import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import { prisma } from "../src/config/prisma.js";
import { HOSTS_ENABLED_FLAG } from "../src/utils/hostsModule.js";
import { authFor, getApp } from "./helpers.js";

const path = "/api/monitoring/backups";
const token = randomUUID();
const req = () => supertest(getApp());
const report = () => req().post(`${path}/report`).set("Authorization", `Bearer ${token}`);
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
      target, label, state: "ok", lastRun: run,
      lastSuccess: { finishedAt, sizeBytes, durationSec, fileName }, days: expect.any(Array),
    });
    expect(hub.days).toHaveLength(30);
    expect(hub.days).toContainEqual({ date: expect.any(String), status: "SUCCESS", sizeBytes });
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
