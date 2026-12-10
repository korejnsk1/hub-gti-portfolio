import { describe, it, expect, beforeEach } from "vitest";
import supertest from "supertest";
import { prisma } from "../src/config/prisma.js";
import { getApp, authFor } from "./helpers.js";
import tls from "node:tls";
import { AD_DEFAULTS } from "../src/utils/adConfig.js";
import { adEndpoint, adTlsOptions } from "../src/utils/adTls.js";

const req = () => supertest(getApp());

beforeEach(async () => {
  await prisma.configFlag.deleteMany({ where: { key: { startsWith: "AD_" } } });
  await prisma.auditLog.deleteMany({ where: { action: "AD_CONFIG" } });
});

describe("Configuração do AD (Sistema › Zabbix / AD)", () => {
  it("sem nada salvo, devolve o padrão do modo de demonstração", async () => {
    const r = await req().get("/api/admin/ad").set(await authFor("admin"));
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ...AD_DEFAULTS, modes: ["mock", "ldaps"] });
  });

  it("salva, normaliza e registra na auditoria só o que mudou", async () => {
    const r = await req().put("/api/admin/ad").set(await authFor("admin")).send({
      server: "ldaps://dc02.orgao.local:636", netbios: "orgao", upnSuffix: "ORGAO.LOCAL", idleMin: 30, verifyTls: false,
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ server: "ldaps://dc02.orgao.local:636", netbios: "ORGAO", upnSuffix: "orgao.local", idleMin: 30, verifyTls: false });
    const logs = await prisma.auditLog.findMany({ where: { action: "AD_CONFIG" } });
    expect(logs).toHaveLength(1);
    expect(logs[0].details).toContain("servidor");
    expect(logs[0].details).not.toContain("domínio NetBIOS");
  });

  it("recusa LDAP sem TLS, modo desconhecido e OU fora do base DN", async () => {
    const auth = await authFor("admin");
    expect((await req().put("/api/admin/ad").set(auth).send({ server: "ldap://dc01.orgao.local:389" })).status).toBe(400);
    expect((await req().put("/api/admin/ad").set(auth).send({ mode: "ldap" })).status).toBe(400);
    const r = await req().put("/api/admin/ad").set(auth).send({ usersOu: "OU=Usuarios,DC=outro,DC=local" });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain("base DN");
  });

  it("só o ADMIN lê e muda", async () => {
    expect((await req().get("/api/admin/ad").set(await authFor("tech"))).status).toBe(403);
    expect((await req().put("/api/admin/ad").set(await authFor("tech")).send({ idleMin: 5 })).status).toBe(403);
  });
});

describe("Certificado da CA do domínio", () => {
  const CA = tls.rootCertificates[0];

  it("aceita PEM, mostra o resumo e não grava o PEM na auditoria", async () => {
    const auth = await authFor("admin");
    const r = await req().put("/api/admin/ad").set(auth).send({ caCert: `lixo antes
${CA}
` });
    expect(r.status).toBe(200);
    expect(r.body.caCert).toContain("-----BEGIN CERTIFICATE-----");
    expect(r.body.caInfo).toHaveLength(1);
    expect(r.body.caInfo[0].fingerprint).toMatch(/^[0-9A-F:]+$/);
    const logs = await prisma.auditLog.findMany({ where: { action: "AD_CONFIG" } });
    expect(logs[0].details).toContain("SHA-256");
    expect(logs[0].details).not.toContain("BEGIN CERTIFICATE");
  });

  it("aceita o PEM copiado do terminal do Windows (linhas juntas por espaços) e Base-64 sem cabeçalho", async () => {
    const auth = await authFor("admin");
    const body = CA.replace(/-----(BEGIN|END) CERTIFICATE-----/g, "").trim().split("\n");
    const joined = `-----BEGIN CERTIFICATE-----${" ".repeat(90)}${body.join(" ".repeat(90))}${" ".repeat(90)}-----END CERTIFICATE-----`;
    const r = await req().put("/api/admin/ad").set(auth).send({ caCert: joined });
    expect(r.status).toBe(200);
    expect(r.body.caInfo).toHaveLength(1);
    const bare = await req().put("/api/admin/ad").set(auth).send({ caCert: body.join("") });
    expect(bare.status).toBe(200);
    expect(bare.body.caInfo[0].fingerprint).toBe(r.body.caInfo[0].fingerprint);
    expect((await req().put("/api/admin/ad").set(auth).send({ caCert: "-----BEGIN PKCS7-----\nAAAA\n-----END PKCS7-----" })).body.error).toContain(".p7b");
  });

  it("IP do controlador: valida, salva e só muda para onde conecta (o certificado segue pelo nome)", async () => {
    const auth = await authFor("admin");
    expect((await req().put("/api/admin/ad").set(auth).send({ serverIp: "10.0.1" })).status).toBe(400);
    const r = await req().put("/api/admin/ad").set(auth).send({ server: "ldaps://SRVAD01.orgao.local:636", serverIp: " 10.0.1.10 " });
    expect(r.status).toBe(200);
    expect(r.body.serverIp).toBe("10.0.1.10");
    const ep = adEndpoint(r.body);
    expect(ep).toMatchObject({ name: "SRVAD01.orgao.local", connectHost: "10.0.1.10", url: "ldaps://10.0.1.10:636" });
    expect(adTlsOptions(r.body)).toMatchObject({ servername: "SRVAD01.orgao.local" });
    expect(adEndpoint({ ...r.body, serverIp: "" }).url).toBe("ldaps://SRVAD01.orgao.local:636");
    expect(adEndpoint({ ...r.body, serverIp: "fd00::10" }).url).toBe("ldaps://[fd00::10]:636");
  });

  it("recusa texto que não é certificado e aceita apagar", async () => {
    const auth = await authFor("admin");
    const bad = await req().put("/api/admin/ad").set(auth).send({ caCert: "não é um certificado" });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toContain("PEM");
    const broken = await req().put("/api/admin/ad").set(auth).send({ caCert: "-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----" });
    expect(broken.status).toBe(400);
    const cleared = await req().put("/api/admin/ad").set(auth).send({ caCert: "" });
    expect(cleared.body).toMatchObject({ caCert: "", caInfo: [] });
  });

  it("o teste de conexão responde sem salvar (servidor que não existe)", async () => {
    const r = await req().post("/api/admin/ad/test").set(await authFor("admin")).send({ server: "ldaps://127.0.0.1:1", verifyTls: true });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: false, code: "AD_UNREACHABLE", host: "127.0.0.1", port: 1 });
    expect((await req().post("/api/admin/ad/test").set(await authFor("tech")).send({})).status).toBe(403);
  });
});
