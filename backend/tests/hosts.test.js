import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import { prisma } from "../src/config/prisma.js";
import { authFor, getApp } from "./helpers.js";
import { HOSTS_ENABLED_FLAG } from "../src/utils/hostsModule.js";
import { clearHostsCache } from "../src/utils/zabbix.js";
import { USERS } from "./setup.js";

const req = () => supertest(getApp());
const URL = "http://zabbix.teste/api_jsonrpc.php";
const TOKEN = "token-zabbix-de-teste";

// Zabbix falso: guarda as chamadas e responde conforme o método
let calls = [];
let fail = null;
const now = () => Math.floor(Date.now() / 1000);
const RESULT = {
  "apiinfo.version": () => "7.0.30",
  "hostgroup.get": (p) => {
    if (p.selectHosts) return [{ name: "PCs", hosts: "2" }];
    return [{ groupid: "23", name: "PCs" }, { groupid: "30", name: "Switches" }].filter((g) => !p.filter?.name || p.filter.name.includes(g.name));
  },
  "host.get": (p) => (p.groupids.includes("30")
    ? [{ hostid: "900", host: "SW-2ANDAR", name: "Switch 2º andar", interfaces: [{ ip: "10.0.0.2", type: "2", available: "1" }] }]
    : [
      { hostid: "101", host: "GTI-001", status: "0", interfaces: [{ ip: "10.0.4.10" }], hostgroups: [{ name: "PCs" }] },
      { hostid: "102", host: "ORG-ADM001", status: "0", interfaces: [{ ip: "10.0.2.20" }], hostgroups: [{ name: "PCs" }] },
    ]),
  // Switch sem BRIDGE-MIB: item SNMP vazio (mais novo) e a tabela pelo SSH
  "item.get": (p) => (p.search?.key_ === "hub.switch.fdb" ? [
    { hostid: "900", key_: "hub.switch.fdb", lastclock: String(now() - 60), lastvalue: "" },
    { hostid: "900", key_: "ssh.run[hub.switch.fdb]", lastclock: String(now() - 120),
      lastvalue: "Vlan  MAC Address     Type     Interface\n10    0050.56a3.5f12  DYNAMIC  Gi1/0/7" },
  ] : [
    { hostid: "101", key_: 'wmi.getall[root\\cimv2,"select MACAddress from Win32_NetworkAdapterConfiguration where IPEnabled=True"]', lastvalue: '[{"MACAddress":"00:50:56:A3:5F:12"}]', lastclock: String(now() - 60) },
    { hostid: "101", key_: "agent.ping", lastvalue: "1", lastclock: String(now() - 30) },
    { hostid: "101", key_: "system.uname", lastvalue: "Windows GTI-001 10.0.26100 Microsoft Windows 11 Pro x64", lastclock: String(now() - 60) },
    { hostid: "101", key_: 'wmi.get[root\\cimv2,"Select UserName from Win32_ComputerSystem"]', lastvalue: `ORG\\${USERS.user.cpf}`, lastclock: String(now() - 60) },
    { hostid: "102", key_: 'wmi.get[root\\cimv2,"Select UserName from Win32_ComputerSystem"]', lastvalue: "ORG\\00000000000", lastclock: String(now() - 60) },
  ]),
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
  await prisma.configFlag.deleteMany({ where: { key: { in: [HOSTS_ENABLED_FLAG, "ZABBIX_URL", "ZABBIX_TOKEN", "ZABBIX_GROUPS", "ZABBIX_INTERVAL", "ZABBIX_SWITCH_GROUPS"] } } });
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
    expect(org).toMatchObject({ hostname: "ORG-ADM001", status: "offline", tombo: null, department: "ADM" });
    // login do Windows = CPF: casa com o cadastro, sem mandar CPF de outras pessoas
    expect(gti.user).toBe(USERS.user.cpf);
    expect(gti.hubUser).toMatchObject({ name: USERS.user.name, active: true });
    expect(gti.hubUser.cpf).toBeUndefined();
    expect(org.hubUser).toBeNull();
    expect(r.body.alerts[gti.id]).toEqual([expect.objectContaining({ name: "Firewall do Windows desligado (perfil Domínio)", technique: expect.objectContaining({ id: "T1562.004" }) })]);

    // Switch do grupo "Switches": o GTI-001 está na porta Gi1/0/7 pela tabela MAC; o outro não tem MAC
    expect(gti).toMatchObject({ mac: "00:50:56:A3:5F:12", switchPort: { switchId: 900, switchName: "Switch 2º andar", port: "Gi1/0/7", vlan: 10 } });
    expect(org.switchPort).toBeNull();
    expect(r.body.switches).toEqual([expect.objectContaining({ id: 900, hostname: "SW-2ANDAR", ip: "10.0.0.2", status: "online", hosts: 1, macs: 1 })]);
    expect(r.body.switchError).toBeNull();

    // segunda chamada dentro do intervalo usa o cache
    const before = calls.length;
    await req().get("/api/hosts").set(await authFor("admin"));
    expect(calls.length).toBe(before);
  });
});

describe("Grupos do mapa (gravados no banco)", () => {
  const ready = async () => {
    await setFlag(HOSTS_ENABLED_FLAG, "true");
    await setFlag("ZABBIX_URL", URL);
    await setFlag("ZABBIX_TOKEN", TOKEN);
  };

  it("agrupa pelo nome os computadores do Zabbix e devolve os grupos no GET /hosts", async () => {
    await ready();
    const auth = await authFor("admin");
    const r = await req().post("/api/hosts/groups/auto").set(auth);
    expect(r.status).toBe(200);
    // GTI-001 é o único GTI: vai para "Outros"; setor da sede vira grupo mesmo com um computador só
    expect(r.body).toMatchObject({ created: 2, assigned: 2 });
    expect(r.body.groups.map((g) => [g.name, g.prefix, g.hostnames])).toEqual([
      ["Outros", "_OUTROS", ["GTI-001"]],
      ["ADM", "ADM", ["ORG-ADM001"]],
    ]);

    const again = await req().post("/api/hosts/groups/auto").set(auth);
    expect(again.body).toMatchObject({ created: 0, assigned: 0 });

    const hosts = await req().get("/api/hosts").set(auth);
    expect(hosts.body.groups).toHaveLength(2);
    expect((await prisma.auditLog.findFirst({ where: { action: "HOST_GROUPS" } })).details).toContain("2 computadores");
  });

  it("cria, renomeia, move e exclui; cada computador fica num grupo só", async () => {
    await ready();
    const auth = await authFor("admin");
    const a = await req().post("/api/hosts/groups").set(auth).send({ name: "Gabinete", color: "#3b82f6", hostnames: ["gti-001"] });
    expect(a.status).toBe(201);
    const gab = a.body.groups.find((g) => g.name === "Gabinete");
    expect(gab.hostnames).toEqual(["GTI-001"]);

    expect((await req().post("/api/hosts/groups").set(auth).send({ name: "gabinete", color: "#3b82f6" })).status).toBe(409);
    expect((await req().post("/api/hosts/groups").set(auth).send({ name: "X", color: "azul" })).status).toBe(400);

    const b = await req().post("/api/hosts/groups").set(auth).send({ name: "Protocolo", color: "#16a34a", hostnames: ["GTI-001", "ORG-ADM001"] });
    const byName = Object.fromEntries(b.body.groups.map((g) => [g.name, g.hostnames]));
    expect(byName).toEqual({ Gabinete: [], Protocolo: ["GTI-001", "ORG-ADM001"] });

    const moved = await req().put("/api/hosts/members/ORG-ADM001").set(auth).send({ groupId: gab.id });
    expect(Object.fromEntries(moved.body.groups.map((g) => [g.name, g.hostnames]))).toEqual({ Gabinete: ["ORG-ADM001"], Protocolo: ["GTI-001"] });

    const renamed = await req().patch(`/api/hosts/groups/${gab.id}`).set(auth).send({ name: "Gabinete do Secretário" });
    expect(renamed.body.groups.map((g) => g.name)).toContain("Gabinete do Secretário");

    const loose = await req().put("/api/hosts/members/ORG-ADM001").set(auth).send({ groupId: null });
    expect(loose.body.groups.find((g) => g.id === gab.id).hostnames).toEqual([]);

    const del = await req().delete(`/api/hosts/groups/${gab.id}`).set(auth);
    expect(del.body.groups.map((g) => g.name)).toEqual(["Protocolo"]);
  });

  it("só o ADMIN, e com o módulo ligado", async () => {
    expect((await req().post("/api/hosts/groups").set(await authFor("tech")).send({ name: "Xx", color: "#000000" })).status).toBe(403);
    const off = await req().post("/api/hosts/groups").set(await authFor("admin")).send({ name: "Xx", color: "#000000" });
    expect(off.body.code).toBe("HOSTS_DISABLED");
  });
});

describe("Redes do mapa (faixas de IP / switch)", () => {
  it("cria, liga os computadores pela faixa, altera e exclui", async () => {
    await setFlag(HOSTS_ENABLED_FLAG, "true");
    await setFlag("ZABBIX_URL", URL);
    await setFlag("ZABBIX_TOKEN", TOKEN);
    const auth = await authFor("admin");

    expect((await req().post("/api/hosts/networks").set(auth).send({ name: "Anexo", color: "#0ea5e9", cidrs: ["10.0.2.300/24"] })).status).toBe(400);
    const c = await req().post("/api/hosts/networks").set(auth).send({ name: "Anexo", color: "#0ea5e9", cidrs: ["10.0.2.55/24"], switchHost: "SW-ANEXO" });
    expect(c.status).toBe(201);
    expect(c.body.networks).toEqual([expect.objectContaining({ name: "Anexo", cidrs: ["10.0.2.0/24"], switchHost: "SW-ANEXO" })]);
    expect((await req().post("/api/hosts/networks").set(auth).send({ name: "anexo", color: "#0ea5e9", cidrs: ["10.0.0.0/8"] })).status).toBe(409);

    const hosts = await req().get("/api/hosts").set(auth);
    const net = hosts.body.networks[0];
    const byName = Object.fromEntries(hosts.body.hosts.map((h) => [h.hostname, h.networkId]));
    expect(byName).toEqual({ "GTI-001": null, "ORG-ADM001": net.id });

    const up = await req().patch(`/api/hosts/networks/${net.id}`).set(auth).send({ cidrs: ["10.0.4.0/24", "10.0.2.0/24"] });
    expect(up.body.networks[0].cidrs).toEqual(["10.0.4.0/24", "10.0.2.0/24"]);

    const del = await req().delete(`/api/hosts/networks/${net.id}`).set(auth);
    expect(del.body.networks).toEqual([]);
    expect(await prisma.auditLog.count({ where: { action: "HOST_NETWORKS" } })).toBe(3);
  });

  it("só o ADMIN", async () => {
    expect((await req().post("/api/hosts/networks").set(await authFor("tech")).send({ name: "X", color: "#000000", cidrs: ["10.0.0.0/8"] })).status).toBe(403);
  });
});

describe("Problemas vistos e aviso no mapa", () => {
  it("cada pessoa marca o que viu; o GET devolve só o que está aberto", async () => {
    await setFlag(HOSTS_ENABLED_FLAG, "true");
    await setFlag("ZABBIX_URL", URL);
    await setFlag("ZABBIX_TOKEN", TOKEN);
    const auth = await authFor("admin");

    const before = await req().get("/api/hosts").set(auth);
    const gti = before.body.hosts.find((h) => h.hostname === "GTI-001");
    expect(before.body.problems[gti.id]).toEqual([expect.objectContaining({ eventId: "900", security: true })]);
    expect(before.body.seen).toEqual([]);
    expect(before.body.notify).toEqual({ blink: true, minSeverity: 4, securityMinSeverity: 3 });

    expect((await req().post("/api/hosts/problems/seen").set(auth).send({ eventIds: ["abc"] })).status).toBe(400);
    expect((await req().post("/api/hosts/problems/seen").set(auth).send({ eventIds: ["900", "777"] })).status).toBe(200);
    const after = await req().get("/api/hosts").set(auth);
    expect(after.body.seen).toEqual(["900"]);
  });

  it("o ADMIN ajusta quais problemas piscam (vai para a auditoria)", async () => {
    const auth = await authFor("admin");
    const r = await req().put("/api/admin/zabbix").set(auth).send({ notify: { blink: true, minSeverity: 3, securityMinSeverity: 2 } });
    expect(r.body.notify).toEqual({ blink: true, minSeverity: 3, securityMinSeverity: 2 });
    expect((await req().put("/api/admin/zabbix").set(auth).send({ notify: { blink: true, minSeverity: 7, securityMinSeverity: 2 } })).status).toBe(400);
    expect((await prisma.auditLog.findFirst({ where: { action: "ZABBIX_CONFIG" }, orderBy: { id: "desc" } })).details).toContain("Média ou pior");
  });
});
