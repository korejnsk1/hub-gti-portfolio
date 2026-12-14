import { expect, it } from "vitest";
import supertest from "supertest";
import { prisma } from "../src/config/prisma.js";
import { authFor, getApp } from "./helpers.js";
import { category, USERS } from "./setup.js";

it("pagina só os chamados ativos, inclusive empatados na abertura, sem mudar a listagem padrão", async () => {
  const statuses = ["PAUSADO", "OPEN", "COMPLETED", "CANCELADO"];
  const openedAt = new Date();
  await prisma.ticket.createMany({
    data: statuses.map((status) => ({
      status, openedAt, ticketNumber: `TEST-${status}`, trackToken: `test-${status}`,
      requesterName: USERS.user.name, requesterCpf: USERS.user.cpf, department: "TI", categoryId: category.id,
    })),
  });
  const headers = await authFor("admin");
  const list = (params) => supertest(getApp()).get("/api/tickets").query(params).set(headers).expect(200);
  const params = { active: "true", limit: 1, categoryId: category.id };
  const first = await list(params);
  const next = await list({ ...params, cursor: first.body.nextCursor });
  expect(first.body.tickets.map((t) => t.status)).toEqual(["OPEN"]);
  expect(next.body.tickets.map((t) => t.status)).toEqual(["PAUSADO"]);
  expect(next.body.nextCursor).toBeNull();
  expect((await list({})).body.tickets).toHaveLength(statuses.length);
});

it("filtra por ID mantendo o formato do cartão da OS e rejeita ID inválido", async () => {
  const tipo = await prisma.workOrderType.create({ data: { name: "Visita Técnica" } });
  const create = (osNumber) => prisma.workOrder.create({ data: { osNumber, tipoId: tipo.id, status: "ABERTA" } });
  const os = await create("OS-TEST-1");
  await create("OS-TEST-2");
  const headers = await authFor("admin");
  const list = (id) => supertest(getApp()).get("/api/work-orders").query({ id }).set(headers);
  const res = await list(os.id).expect(200);
  expect(res.body).toMatchObject([{ id: os.id, pendingItemReturns: 0, chain: null }]);
  await list("abc").expect(400);
});
