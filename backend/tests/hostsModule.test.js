import { describe, it, expect, beforeEach } from "vitest";
import supertest from "supertest";
import { prisma } from "../src/config/prisma.js";
import { getApp, authFor } from "./helpers.js";
import { HOSTS_ENABLED_FLAG } from "../src/utils/hostsModule.js";

const req = () => supertest(getApp());

beforeEach(async () => {
  await prisma.configFlag.deleteMany({ where: { key: HOSTS_ENABLED_FLAG } });
});

describe("Módulo Hosts (Sistema › Zabbix / AD)", () => {
  it("nasce desligado", async () => {
    expect((await req().get("/api/config")).body.hostsEnabled).toBe(false);
    const admin = await req().get("/api/admin/config-flags").set(await authFor("admin"));
    expect(admin.body[HOSTS_ENABLED_FLAG]).toBe("false");
  });

  it("o ADMIN liga e desliga", async () => {
    const on = await req().put("/api/admin/config-flags").set(await authFor("admin")).send({ [HOSTS_ENABLED_FLAG]: "true" });
    expect(on.status).toBe(200);
    expect((await req().get("/api/config")).body.hostsEnabled).toBe(true);

    await req().put("/api/admin/config-flags").set(await authFor("admin")).send({ [HOSTS_ENABLED_FLAG]: "false" });
    expect((await req().get("/api/config")).body.hostsEnabled).toBe(false);
  });

  it("técnico não muda a chave", async () => {
    const r = await req().put("/api/admin/config-flags").set(await authFor("tech")).send({ [HOSTS_ENABLED_FLAG]: "true" });
    expect(r.status).toBe(403);
    expect((await req().get("/api/config")).body.hostsEnabled).toBe(false);
  });
});
