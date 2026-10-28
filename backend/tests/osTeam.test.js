import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import supertest from "supertest";
import { prisma } from "../src/config/prisma.js";
import { getApp, authFor } from "./helpers.js";
import { USERS } from "./setup.js";

const req = () => supertest(getApp());
const setRule = (value) => prisma.configFlag.upsert({ where: { key: "OS_REQUIRE_TEAM" }, update: { value }, create: { key: "OS_REQUIRE_TEAM", value } });
const transition = async (osId, toStatus) => req().post(`/api/work-orders/${osId}/transition`).set(await authFor("admin")).send({ toStatus });

let tipo, seq = 0;
async function newOs(data = {}) {
  seq += 1;
  return prisma.workOrder.create({ data: { osNumber: `OS-EQUIPE-${Date.now()}-${seq}`, tipoId: tipo.id, status: "EM_ANDAMENTO", ...data } });
}

beforeAll(async () => {
  tipo = await prisma.workOrderType.create({ data: { name: "Visita Técnica" } });
});

beforeEach(async () => {
  await prisma.osTecnico.deleteMany();
  await prisma.osHistory.deleteMany();
  await prisma.workOrder.deleteMany();
  await setRule("true");
});

describe("Equipe obrigatória para concluir OS", () => {
  it("OS sem técnico na equipe não é concluída", async () => {
    const os = await newOs();
    const res = await transition(os.id, "CONCLUIDA");
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/técnico à equipe/);
    expect((await prisma.workOrder.findUnique({ where: { id: os.id } })).status).toBe("EM_ANDAMENTO");
  });

  it("com um técnico na equipe conclui normalmente", async () => {
    const os = await newOs({ tecnicos: { create: { userId: USERS.tech.id } } });
    const res = await transition(os.id, "CONCLUIDA");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("CONCLUIDA");
  });

  it("cancelar continua possível sem equipe", async () => {
    const os = await newOs();
    expect((await transition(os.id, "CANCELADA")).status).toBe(200);
  });

  it("com a regra desligada em Sistema, conclui sem equipe", async () => {
    await setRule("false");
    const os = await newOs();
    expect((await transition(os.id, "CONCLUIDA")).status).toBe(200);
  });
});
