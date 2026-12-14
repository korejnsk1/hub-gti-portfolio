import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { prisma } from "../src/config/prisma.js";
import router from "../src/routes/index.js";
import { resetFleet } from "../../mocks/src/fleet.js";
import { loadPeople } from "../../mocks/src/people.js";
import { createHandler } from "../../mocks/src/zabbix.js";

const app = express().use(express.json()).use("/api", router);
const path = "/api/monitoring/server";
const settings = "/api/admin/zabbix";
const flags = new Map();
const server = createServer(createHandler({}));
const audit = vi.fn();
const countRequests = vi.fn();
const admin = (req) => req.auth(jwt.sign({ id: 1, name: "Admin" }, process.env.JWT_SECRET), { type: "bearer" });

beforeAll(async () => {
  vi.stubEnv("JWT_SECRET", randomUUID());
  vi.stubEnv("MOCK_HUB_DB_URL", "");
  vi.stubEnv("ZABBIX_MOCK_TOKEN", randomUUID());
  resetFleet((await loadPeople()).people);
  server.on("request", countRequests);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  vi.spyOn(prisma.user, "findUnique").mockImplementation(async ({ where }) => ({
    role: where.id === 1 ? "ADMIN" : "USER", active: true, tokenVersion: 0, sectorMemberships: [],
  }));
  vi.spyOn(prisma.configFlag, "findUnique").mockImplementation(async ({ where }) => ({ value: flags.get(where.key) }));
  vi.spyOn(prisma.configFlag, "findMany").mockImplementation(async ({ where }) =>
    where.key.in.filter(k => flags.has(k)).map(key => ({ key, value: flags.get(key) })));
  vi.spyOn(prisma.configFlag, "upsert").mockImplementation(async ({ create }) => flags.set(create.key, create.value));
  vi.spyOn(prisma, "$transaction").mockImplementation(ops => Promise.all(ops));
  vi.spyOn(prisma.auditLog, "create").mockImplementation(audit);
});

beforeEach(() => {
  flags.clear();
  countRequests.mockClear();
  audit.mockClear();
});

afterAll(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await new Promise(resolve => server.close(resolve));
});

it("exige sessão, ADMIN, módulo ligado, intervalo válido e configuração", async () => {
  await request(app).get(path).expect(401);
  await request(app).get(path).auth(jwt.sign({ id: 2 }, process.env.JWT_SECRET), { type: "bearer" }).expect(403);
  expect((await admin(request(app).get(path)).expect(403)).body.code).toBe("HOSTS_DISABLED");
  flags.set("HOSTS_ENABLED", "true");
  await admin(request(app).get(path).query({ range: "1h" })).expect(400);
  expect((await admin(request(app).get(path)).expect(409)).body.code).toBe("SERVER_NOT_CONFIGURED");
  flags.set("ZABBIX_SERVER_HOST", "SRV-COOLIFY");
  expect((await admin(request(app).get(path)).expect(409)).body.code).toBe("ZABBIX_NOT_READY");
});

it("valida, audita e preserva serverHost em formulários antigos, sem expor o token", async () => {
  const invalid = { serverHost: "a".repeat(129) };
  await admin(request(app).put(settings)).send(invalid).expect(400);
  await admin(request(app).post(settings + "/test")).send(invalid).expect(400);
  await admin(request(app).put(settings)).send({ serverHost: " SRV-COOLIFY " }).expect(200);
  expect(audit).toHaveBeenCalledWith({ data: expect.objectContaining({ action: "ZABBIX_CONFIG", details: expect.stringContaining("SRV-COOLIFY") }) });
  await admin(request(app).put(settings)).send({ interval: 5 }).expect(200);
  const result = await admin(request(app).get(settings)).expect(200);
  expect(result.body.serverHost).toBe("SRV-COOLIFY");
  expect(result.body).not.toHaveProperty("token");
  await admin(request(app).put(settings)).send({ serverHost: "" }).expect(200);
  expect(flags.get("ZABBIX_SERVER_HOST")).toBe("");
});

it("testa sem salvar, traduz erros e lê as cinco séries dos dois períodos no simulador", async () => {
  flags.set("HOSTS_ENABLED", "true");
  const url = `http://127.0.0.1:${server.address().port}/api_jsonrpc.php`;
  await admin(request(app).put(settings)).send({ url, token: process.env.ZABBIX_MOCK_TOKEN, serverHost: "ausente" }).expect(200);
  expect((await admin(request(app).get(path)).expect(404)).body.code).toBe("SERVER_HOST_NOT_FOUND");
  const missing = await admin(request(app).post(settings + "/test")).send({}).expect(200);
  expect(missing.body.server).toEqual({ found: false, available: null, itemCount: 0 });
  const config = { serverHost: "SRV-COOLIFY" };
  const test = await admin(request(app).post(settings + "/test")).send(config).expect(200);
  expect(test.body).toMatchObject({ ok: true, server: { found: true, available: true } });
  expect(test.body.server.itemCount).toBeGreaterThan(20);
  expect(flags.get("ZABBIX_SERVER_HOST")).toBe("ausente");
  await admin(request(app).put(settings)).send(config).expect(200);
  for (const range of ["24h", "7d"]) {
    const { body } = await admin(request(app).get(path).query({ range })).expect(200);
    expect(body).toMatchObject({ range, host: { technicalName: config.serverHost, available: true }, history: { netIface: "eno1" } });
    expect(body.problems[0]).toMatchObject({ severity: 2, acknowledged: false, since: expect.any(String) });
    for (const name of ["cpu", "memory", "rootfs", "netIn", "netOut"]) {
      const points = body.history[name];
      expect(points.length).toBe(range === "24h" ? 288 : 168);
      expect(points[0]).toEqual([expect.any(Number), expect.any(Number)]);
      expect(points.at(-1)[0]).toBeGreaterThan(points[0][0]);
    }
  }
  await admin(request(app).put(settings)).send({ token: randomUUID() }).expect(200);
  expect((await admin(request(app).get(path)).expect(502)).body.code).toBe("ZABBIX_ERROR");
});

it("compartilha coletas simultâneas e limita atualização forçada a uma a cada 30 s entre períodos", async () => {
  flags.set("HOSTS_ENABLED", "true");
  const url = `http://127.0.0.1:${server.address().port}/api_jsonrpc.php`;
  await admin(request(app).put(settings)).send({ url, token: process.env.ZABBIX_MOCK_TOKEN, serverHost: "SRV-COOLIFY" }).expect(200);
  const read = query => admin(request(app).get(path).query(query)).expect(200);
  const results = await Promise.all([read({}), read({})]);
  expect(results[0].body.range).toBe("24h");
  const calls = countRequests.mock.calls.length;
  expect(calls).toBeGreaterThan(0);
  await read({ range: "7d" });
  expect(countRequests).toHaveBeenCalledTimes(2 * calls);
  await read({ refresh: "1" });
  expect(countRequests).toHaveBeenCalledTimes(3 * calls);
  await read({ refresh: "1" });
  await read({ range: "7d", refresh: "1" });
  expect(countRequests).toHaveBeenCalledTimes(3 * calls);
  const now = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now + 30001);
  try {
    await read({ refresh: "1" });
    expect(countRequests).toHaveBeenCalledTimes(4 * calls);
    clock.mockReturnValue(now + 6 * 60000);
    await read({});
    expect(countRequests).toHaveBeenCalledTimes(5 * calls);
  } finally {
    clock.mockRestore();
  }
});
