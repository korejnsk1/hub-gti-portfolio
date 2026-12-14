import { describe, it, expect, beforeAll } from "vitest";
import supertest from "supertest";
import { prisma } from "../src/config/prisma.js";
import { getApp, authFor } from "./helpers.js";
import { USERS, category, subcategory, unit } from "./setup.js";

const req = () => supertest(getApp());
const get = async (role, url, query) => req().get(url).query(query).set(await authFor(role));

beforeAll(async () => {
  const base = { requesterCpf: "87748248800", categoryId: category.id, subcategoryId: subcategory.id, status: "COMPLETED", unitId: unit.id };
  for (const [i, extra] of [
    { requesterName: "João Zebra", department: "Protocolo" },
    { requesterName: "Maria", department: "Financeiro", freeTextDescription: "impressora zebra travando" },
    { requesterName: "Pedro", department: "Financeiro" },
  ].entries()) {
    await prisma.ticket.create({ data: { ...base, ...extra, ticketNumber: `BUSCA-${i}`, trackToken: `busca-${i}` } });
  }

  const tipo = await prisma.workOrderType.create({ data: { name: "Ação" } });
  await prisma.workOrder.create({ data: { osNumber: "OS-BUSCA-1", tipoId: tipo.id, status: "CONCLUIDA", formData: { local: "Auditório Águia" } } });
  await prisma.workOrder.create({ data: { osNumber: "OS-BUSCA-2", tipoId: tipo.id, status: "ABERTA", formData: { nomeEvento: "Feira Águia" } } });

  const log = { actorName: "Admin Teste", action: "USER_UPDATE", targetType: "User" };
  await prisma.auditLog.create({ data: { ...log, details: "troca de ramal girafa" } });
  await prisma.auditLog.create({ data: { ...log, metadata: { conta: { nome: "Girafa da Silva" } } } });
  await prisma.auditLog.create({ data: { ...log, details: "100% concluído" } });
});

describe("busca no servidor (parâmetro q)", () => {
  it("chamados: acha por nome e descrição, com total e paginação", async () => {
    const first = await get("admin", "/api/tickets", { q: "zebra", status: "COMPLETED", limit: 1 });
    expect(first.status).toBe(200);
    expect(first.body.total).toBe(2);
    const second = await get("admin", "/api/tickets", { q: "zebra", limit: 1, cursor: first.body.nextCursor });
    expect(second.body.nextCursor).toBeNull();
    expect(new Set([first.body.tickets[0].ticketNumber, second.body.tickets[0].ticketNumber])).toEqual(new Set(["BUSCA-0", "BUSCA-1"]));
  });

  it("chamados: a busca não amplia o que o usuário comum enxerga", async () => {
    const res = await get("chefe", "/api/tickets", { q: "zebra" });
    expect(res.status).toBe(200);
    expect(res.body.tickets).toEqual([]);
  });

  it("OS: acha pelo local e nome do evento sem acento, respeitando a situação", async () => {
    const all = await get("admin", "/api/work-orders", { q: "aguia" });
    expect(all.body).toHaveLength(2);
    const closed = await get("admin", "/api/work-orders", { q: "aguia", statuses: "CONCLUIDA,CANCELADA" });
    expect(closed.body.map((o) => o.osNumber)).toEqual(["OS-BUSCA-1"]);
    expect(closed.headers["x-total-count"]).toBe("1");
  });

  it("auditoria: acha em detalhes e no JSON de metadata, paginando", async () => {
    const first = await get("admin", "/api/audit-logs", { q: "girafa", limit: 1 });
    expect(first.body.total).toBe(2);
    const second = await get("admin", "/api/audit-logs", { q: "girafa", limit: 1, cursor: first.body.nextCursor });
    expect(second.body.logs).toHaveLength(1);
    expect(second.body.logs[0].id).not.toBe(first.body.logs[0].id);
    expect(second.body.nextCursor).toBeNull();
  });

  it("auditoria: % é texto literal e só ADMIN busca", async () => {
    const res = await get("admin", "/api/audit-logs", { q: "0%" });
    expect(res.body.total).toBe(1);
    expect((await get("tech", "/api/audit-logs", { q: "girafa" })).status).toBe(403);
  });
});
