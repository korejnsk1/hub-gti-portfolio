import { describe, it, expect, beforeEach } from "vitest";
import supertest from "supertest";
import { prisma } from "../src/config/prisma.js";
import { getApp, authFor } from "./helpers.js";
import { AD_DEFAULTS } from "../src/utils/adConfig.js";

const req = () => supertest(getApp());

beforeEach(async () => {
  await prisma.configFlag.deleteMany({ where: { key: { startsWith: "AD_" } } });
  await prisma.auditLog.deleteMany({ where: { action: "AD_CONFIG" } });
});

describe("Configuração do AD (Sistema › Zabbix / AD)", () => {
  it("sem nada salvo, devolve o padrão do modo de demonstração", async () => {
    const r = await req().get("/api/admin/ad").set(await authFor("admin"));
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ...AD_DEFAULTS, modes: ["mock"] });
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
    expect((await req().put("/api/admin/ad").set(auth).send({ mode: "ldaps" })).status).toBe(400);
    const r = await req().put("/api/admin/ad").set(auth).send({ usersOu: "OU=Usuarios,DC=outro,DC=local" });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain("base DN");
  });

  it("só o ADMIN lê e muda", async () => {
    expect((await req().get("/api/admin/ad").set(await authFor("tech"))).status).toBe(403);
    expect((await req().put("/api/admin/ad").set(await authFor("tech")).send({ idleMin: 5 })).status).toBe(403);
  });
});
