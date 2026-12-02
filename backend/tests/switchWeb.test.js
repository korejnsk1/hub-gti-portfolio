import crypto from "node:crypto";
import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanOutput, encryptPassword, fetchMacTable, loginStateOf, sessionOf } from "../src/utils/switchWeb.js";
import { applyWebTable } from "../src/utils/zabbix.js";

// Switch falso com o mesmo protocolo do site do Intelbras SG 2404 MR (js/login.js e js/xmlhttp.js do firmware)
const TABLE = [
  " VID  |    MAC Address    |       Type        |   Interface    ",
  "------+-------------------+-------------------+----------------",
  "    1 |    443B.324B.C88A |       MANAGEMENT  | CPU",
  "    1 |    0050.56A3.5F12 |       DYNAMIC     | gi0/7 ",
  "    1 |    00D7.6D86.EB88 |       DYNAMIC     | gi0/27 ",
].join("\n");

const decrypt = (b64) => {
  const d = crypto.createDecipheriv("aes-256-cbc", Buffer.from("UDqwyh673ebuy7GFsuaJUDFUYW67qcGH"), Buffer.from("1029384756103856"));
  return Buffer.concat([d.update(Buffer.from(b64, "base64")), d.final()]).toString("utf8");
};

const log = [];
let server;
let ip;
const sessions = new Set();

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const cmd = decodeURI(req.headers.command1 ?? "");
    const session = /Session=([^;]+)/.exec(req.headers.cookie ?? "")?.[1];
    log.push({ cmd: cmd.split(" ")[0], mode: req.headers.mode, session });
    let out = "Unknown command\n";
    if (cmd === "logChallenge") {
      const s = crypto.randomBytes(4).toString("hex");
      sessions.add(s);
      out = `Session = [${s}]\n`;
    } else if (cmd.startsWith("logCheck ")) {
      const [, user64, enc] = cmd.split(" ");
      const ok = Buffer.from(user64, "base64").toString() === "leitura" && decrypt(enc) === "s3nh@ çerta";
      out = `login check state = ${ok ? 1 : 0}\n`;
      if (!ok) sessions.delete(session);
    } else if (cmd === "show mac-address all") {
      out = sessions.has(session) ? TABLE : "Unknown command\n";
    } else if (cmd === "logOut") {
      sessions.delete(session);
      out = "State = [1]\n";
    }
    res.end(`${out}@@@@@@`);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  ip = `127.0.0.1:${server.address().port}`;
});

afterAll(() => new Promise((r) => server.close(r)));

describe("Site do switch: regras puras", () => {
  it("cifra a senha como o login.js do firmware (AES-256-CBC, chave e IV fixos, base64)", () => {
    expect(decrypt(encryptPassword("s3nh@ çerta"))).toBe("s3nh@ çerta");
    expect(encryptPassword("abc")).toBe(encryptPassword("abc"));
  });

  it("lê sessão, estado do login e limpa o separador", () => {
    expect(sessionOf("Session = [a1b2c3]\n@@@@@@")).toBe("a1b2c3");
    expect(sessionOf("nada")).toBeNull();
    expect(loginStateOf("login check state = 1")).toBe(1);
    expect(loginStateOf("loginCheckState = 8")).toBe(8);
    expect(cleanOutput(" tabela \n@@@@@@")).toBe("tabela");
  });

  it("tabela da web só vale quando o Zabbix não trouxe MACs", () => {
    const fromZabbix = { id: 1, fdb: [{ mac: "AA:BB:CC:00:11:22", port: "Gi1/0/1", vlan: 1 }], collectedAt: "z", source: "zabbix", webError: null };
    expect(applyWebTable(fromZabbix, { text: TABLE, at: "w" })).toBe(fromZabbix);
    const empty = { id: 2, fdb: [], collectedAt: "z", source: "zabbix", webError: null };
    expect(applyWebTable(empty, { text: TABLE, at: "w", error: null })).toMatchObject({ source: "web", collectedAt: "w", fdb: [{ port: "gi0/7" }, { port: "gi0/27" }] });
    const none = { id: 3, fdb: null, collectedAt: null, source: null, webError: null };
    expect(applyWebTable(none, { error: "Usuário ou senha da web do switch recusados" })).toMatchObject({ fdb: null, webError: "Usuário ou senha da web do switch recusados" });
    expect(applyWebTable(none, null)).toBe(none);
  });
});

describe("Site do switch: login, comando e saída", () => {
  it("entra, lê a tabela no modo EN com a sessão do desafio e sai", async () => {
    log.length = 0;
    const text = await fetchMacTable(ip, { user: "leitura", password: "s3nh@ çerta" });
    expect(text).toContain("0050.56A3.5F12");
    expect(text).not.toContain("@@@@@@");
    expect(log.map((l) => l.cmd)).toEqual(["logChallenge", "logCheck", "show", "logOut"]);
    expect(log.every((l) => l.mode === "EN")).toBe(true);
    const session = log[1].session;
    expect(session).toBeTruthy();
    expect(log.slice(1).every((l) => l.session === session)).toBe(true);
    expect(sessions.has(session)).toBe(false);
  });

  it("senha errada: erro claro, sem rodar o comando, e sai mesmo assim", async () => {
    log.length = 0;
    await expect(fetchMacTable(ip, { user: "leitura", password: "errada" })).rejects.toThrow("Usuário ou senha da web do switch recusados");
    expect(log.map((l) => l.cmd)).toEqual(["logChallenge", "logCheck", "logOut"]);
  });

  it("switch fora do ar: erro de conexão, sem lançar outra coisa", async () => {
    await expect(fetchMacTable("127.0.0.1:1", { user: "a", password: "b" })).rejects.toThrow(/Não foi possível falar com o site do switch/);
  });
});

describe("Configuração (Sistema › Zabbix / AD › Switches pela web)", () => {
  it("só o ADMIN lê e grava; a senha nunca volta e a mudança vai para a auditoria", async () => {
    const { default: supertest } = await import("supertest");
    const { authFor, getApp } = await import("./helpers.js");
    const { prisma } = await import("../src/config/prisma.js");
    const req = () => supertest(getApp());

    expect((await req().get("/api/admin/switch-web").set(await authFor("tech"))).status).toBe(403);
    const auth = await authFor("admin");
    expect((await req().put("/api/admin/switch-web").set(auth).send({ hosts: ["10.0.2"] })).status).toBe(400);

    // 127.0.0.2 não responde: a coleta disparada ao salvar falha sem derrubar nada
    const put = await req().put("/api/admin/switch-web").set(auth).send({ hosts: ["127.0.0.2", "127.0.0.2"], user: "leitura", password: "segredo-do-switch" });
    expect(put.status).toBe(200);
    expect(put.body).toMatchObject({ hosts: ["127.0.0.2"], user: "leitura", passwordSet: true, command: "show mac-address all" });
    expect(JSON.stringify(put.body)).not.toContain("segredo-do-switch");

    await req().put("/api/admin/switch-web").set(auth).send({ password: "" });
    expect((await prisma.configFlag.findUnique({ where: { key: "SWITCH_WEB_PASSWORD" } })).value).toBe("segredo-do-switch");
    const audit = await prisma.auditLog.findFirst({ where: { action: "SWITCH_WEB_CONFIG" }, orderBy: { id: "desc" } });
    expect(audit.details).toContain("127.0.0.2");
    expect(audit.details).not.toContain("segredo-do-switch");

    const test = await req().post("/api/admin/switch-web/test").set(auth).send({ ip: "127.0.0.2" });
    expect(test.status).toBe(422);
    expect(test.body.error).toMatch(/127\.0\.0\.2: Não foi possível falar com o site do switch/);
  });
});
