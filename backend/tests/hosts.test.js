import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import { prisma } from "../src/config/prisma.js";
import { authFor, getApp } from "./helpers.js";
import { HOSTS_ENABLED_FLAG } from "../src/utils/hostsModule.js";
import { clearHostsCache } from "../src/utils/zabbix.js";

const req = () => supertest(getApp());
const URL = "http://zabbix.teste/api_jsonrpc.php";
const TOKEN = "token-zabbix-de-teste";

// Zabbix falso: guarda as chamadas e responde conforme o método
let calls = [];
let fail = null;
const now = () => Math.floor(Date.now() / 1000);
const RESULT = {
  "apiinfo.version": () => "7.0.30",
  "hostgroup.get": (p) => (p.selectHosts ? [{ name: "PCs", hosts: "2" }] : [{ groupid: "23", name: "PCs" }]),
  "host.get": () => [
    { hostid: "101", host: "GTI-001", status: "0", interfaces: [{ ip: "10.0.4.10" }], hostgroups: [{ name: "PCs" }] },
    { hostid: "102", host: "ORG-ADM001", status: "0", interfaces: [{ ip: "10.0.2.20" }], hostgroups: [{ name: "PCs" }] },
  ],
  "item.get": () => [
    { hostid: "101", key_: "agent.ping", lastvalue: "1", lastclock: String(now() - 30) },
    { hostid: "101", key_: "system.uname", lastvalue: "Windows GTI-001 10.0.26100 Microsoft Windows 11 Pro x64", lastclock: String(now() - 60) },
  ],
  "problem.get": () => [
    { eventid: "900", objectid: "5001", name: "Firewall do Windows desligado (perfil Domínio) em GTI-001", severity: "3", clock: String(now() - 100), tags: [{ tag: "scope", value: "security" }, { tag: "mitre_technique", value: "T1562.004" }] },
  ],
  "trigger.get": () => [{ triggerid: "5001", hosts: [{ hostid: "101" }] }],
};

beforeAll(() => {
  vi.stubGlobal("fetch", async (url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push({ url, method: body.method, auth: opts.headers.Authorization, params: body.params });
    if (fail) return fail(body);
    return new Response(JSON.stringify({ jsonrpc: "2.0", result: RESULT[body.method](body.params), id: 1 }), { status: 200 });
  });
});
afterAll(() => vi.unstubAllGlobals());

const setFlag = (key, value) => prisma.configFlag.upsert({ where: { key }, update: { value }, create: { key, value } });

beforeEach(async () => {
  calls = [];
  fail = null;
  clearHostsCache();
  await prisma.configFlag.deleteMany({ where: { key: { in: [HOSTS_ENABLED_FLAG, "ZABBIX_URL", "ZABBIX_TOKEN", "ZABBIX_GROUPS", "ZABBIX_INTERVAL"] } } });
});

describe("Configuração do Zabbix (Sistema › Zabbix / AD)", () => {
  it("só o ADMIN lê e grava; o token nunca volta", async () => {
    expect((await req().get("/api/admin/zabbix").set(await authFor("tech"))).status).toBe(403);

    const put = await req().put("/api/admin/zabbix").set(await authFor("admin")).send({ url: URL, token: TOKEN, groups: ["PCs"], interval: 10 });
    expect(put.status).toBe(200);
    expect(put.body).toMatchObject({ url: URL, groups: ["PCs"], interval: 10, tokenSet: true });
    expect(JSON.stringify(put.body)).not.toContain(TOKEN);

    // token vazio mantém o salvo
    await req().put("/api/admin/zabbix").set(await authFor("admin")).send({ token: "", interval: 5 });
    const row = await prisma.configFlag.findUnique({ where: { key: "ZABBIX_TOKEN" } });
    expect(row.value).toBe(TOKEN);
    expect((await prisma.auditLog.findFirst({ where: { action: "ZABBIX_CONFIG" }, orderBy: { id: "desc" } })).details).toContain("5 min");
  });

  it("recusa URL e intervalo inválidos", async () => {
    const auth = await authFor("admin");
    expect((await req().put("/api/admin/zabbix").set(auth).send({ url: "ftp://x" })).status).toBe(400);
    expect((await req().put("/api/admin/zabbix").set(auth).send({ interval: 7 })).status).toBe(400);
  });

  it("testa a conexão com os dados do formulário, sem salvar", async () => {
    const r = await req().post("/api/admin/zabbix/test").set(await authFor("admin")).send({ url: URL, token: TOKEN, groups: ["PCs", "Notebooks"] });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, version: "7.0.30", hosts: 2, missing: ["Notebooks"] });
    expect(calls.find((c) => c.method === "apiinfo.version").auth).toBeUndefined();
    expect(calls.find((c) => c.method === "hostgroup.get").auth).toBe(`Bearer ${TOKEN}`);
    expect(await prisma.configFlag.findUnique({ where: { key: "ZABBIX_URL" } })).toBeNull();
  });

  it("explica o token recusado", async () => {
    fail = () => new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32602, message: "Invalid params.", data: "Not authorized." }, id: 1 }), { status: 200 });
    const r = await req().post("/api/admin/zabbix/test").set(await authFor("admin")).send({ url: URL, token: "errado" });
    expect(r.status).toBe(502);
    expect(r.body.error).toMatch(/Token recusado/);
  });
});

describe("GET /hosts", () => {
  it("bloqueia técnico e módulo desligado; pede configuração", async () => {
    expect((await req().get("/api/hosts").set(await authFor("tech"))).status).toBe(403);
    const off = await req().get("/api/hosts").set(await authFor("admin"));
    expect(off.status).toBe(403);
    expect(off.body.code).toBe("HOSTS_DISABLED");

    await setFlag(HOSTS_ENABLED_FLAG, "true");
    const r = await req().get("/api/hosts").set(await authFor("admin"));
    expect(r.status).toBe(409);
    expect(r.body.code).toBe("ZABBIX_NOT_READY");
  });

  it("devolve os computadores com status, avisos e o tombo do parqueamento", async () => {
    await setFlag(HOSTS_ENABLED_FLAG, "true");
    await setFlag("ZABBIX_URL", URL);
    await setFlag("ZABBIX_TOKEN", TOKEN);
    const sub = await prisma.assetSubcategory.findFirst() ?? await prisma.assetSubcategory.create({
      data: { name: "Desktop", category: { create: { name: "Computadores", department: { create: { name: "TI" } } } } },
    });
    await prisma.asset.create({ data: { tombo: "T-0001", hostname: "GTI-001", setor: "GTI", subcategoryId: sub.id } });

    const r = await req().get("/api/hosts").set(await authFor("admin"));
    expect(r.status).toBe(200);
    expect(r.body.center).toMatchObject({ name: "ORGAO", network: "10.0.0.0/16" });
    const [gti, org] = r.body.hosts;
    expect(gti).toMatchObject({ hostname: "GTI-001", status: "online", os: "Windows 11 Pro (build 26100)", tombo: "T-0001", department: "GTI" });
    expect(org).toMatchObject({ hostname: "ORG-ADM001", status: "offline", tombo: null, department: "ORG" });
    expect(r.body.alerts[gti.id]).toEqual([expect.objectContaining({ name: "Firewall do Windows desligado (perfil Domínio)", technique: expect.objectContaining({ id: "T1562.004" }) })]);

    // segunda chamada dentro do intervalo usa o cache
    const before = calls.length;
    await req().get("/api/hosts").set(await authFor("admin"));
    expect(calls.length).toBe(before);
  });
});
