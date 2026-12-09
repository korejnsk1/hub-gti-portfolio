import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import bcrypt from "bcrypt";
import supertest from "supertest";
import { prisma } from "../src/config/prisma.js";
import { getApp, authFor } from "./helpers.js";
import { USERS, dept, category, subcategory } from "./setup.js";

const req = () => supertest(getApp());

const cookieToken = (res) =>
  (res.headers["set-cookie"] || []).find((c) => c.startsWith("hd_token="))?.match(/hd_token=([^;]+)/)?.[1];
const bearer = (token) => ({ Authorization: `Bearer ${token}` });

// Conta própria deste arquivo: redefinir a senha derruba as sessões, e os tokens de USERS ficam em cache
const VICTIM = { cpf: "29537995593", password: "Vitima@test123", name: "Vitima Teste" };

async function login(cpf, password) {
  return req().post("/api/auth/login").send({ cpf, password });
}

describe("redefinição de senha e sessões", () => {
  beforeEach(async () => {
    await prisma.passwordResetRequest.deleteMany();
    await prisma.user.deleteMany({ where: { cpf: VICTIM.cpf } });
    const created = await prisma.user.create({
      data: {
        name: VICTIM.name, cpf: VICTIM.cpf, role: "USER", sector: "GTI", active: true, departmentId: dept.id,
        passwordHash: await bcrypt.hash(VICTIM.password, 10),
      },
    });
    VICTIM.id = created.id;
  });

  it("esqueci a senha responde igual com nome errado e não cria pedido", async () => {
    const res = await req().post("/api/auth/forgot-password").send({ cpf: VICTIM.cpf, name: "Outra Pessoa", phone: "92999990000" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(await prisma.passwordResetRequest.count()).toBe(0);

    const ok = await req().post("/api/auth/forgot-password").send({ cpf: VICTIM.cpf, name: VICTIM.name, phone: "92999990000" });
    expect(ok.body).toEqual({ ok: true });
    expect(await prisma.passwordResetRequest.count()).toBe(1);
  });

  it("redefinir gera senha provisória aleatória e derruba as sessões abertas", async () => {
    const oldToken = cookieToken(await login(VICTIM.cpf, VICTIM.password));
    expect((await req().get("/api/auth/me").set(bearer(oldToken))).status).toBe(200);

    const reset = await req().post(`/api/users/${VICTIM.id}/reset-password`).set(await authFor("admin"));
    expect(reset.status).toBe(200);
    expect(reset.body.tempPassword).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    expect(reset.body.tempPassword).not.toBe("Troque@123");

    const again = await req().post(`/api/users/${VICTIM.id}/reset-password`).set(await authFor("admin"));
    expect(again.body.tempPassword).not.toBe(reset.body.tempPassword);

    expect((await req().get("/api/auth/me").set(bearer(oldToken))).status).toBe(401);
    expect((await login(VICTIM.cpf, reset.body.tempPassword)).status).toBe(401);
    expect((await login(VICTIM.cpf, "Troque@123")).status).toBe(401);

    const tempLogin = await login(VICTIM.cpf, again.body.tempPassword);
    expect(tempLogin.status).toBe(200);
    const tempToken = cookieToken(tempLogin);
    const blocked = await req().get("/api/tickets/similar-open").set(bearer(tempToken));
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe("MUST_CHANGE_PASSWORD");

    const changed = await req().post("/api/auth/change-password").set(bearer(tempToken)).send({ newPassword: "NovaSenha@123" });
    expect(changed.status).toBe(200);
    const newToken = cookieToken(changed);
    expect((await req().get("/api/auth/me").set(bearer(tempToken))).status).toBe(401);
    const me = await req().get("/api/auth/me").set(bearer(newToken));
    expect(me.status).toBe(200);
    expect(me.body.mustChangePassword).toBe(false);
  });

  it("trocar a senha derruba as outras sessões da conta", async () => {
    const a = cookieToken(await login(VICTIM.cpf, VICTIM.password));
    const b = cookieToken(await login(VICTIM.cpf, VICTIM.password));
    const changed = await req().post("/api/auth/change-password").set(bearer(a))
      .send({ currentPassword: VICTIM.password, newPassword: "Trocada@123" });
    expect(changed.status).toBe(200);
    expect((await req().get("/api/auth/me").set(bearer(b))).status).toBe(401);
    expect((await req().get("/api/auth/me").set(bearer(cookieToken(changed)))).status).toBe(200);
  });

  it("senha provisória vencida não entra; senha errada continua com a mensagem genérica", async () => {
    const reset = await req().post(`/api/users/${VICTIM.id}/reset-password`).set(await authFor("admin"));
    await prisma.user.update({ where: { id: VICTIM.id }, data: { tempPasswordExpiresAt: new Date(Date.now() - 1000) } });

    const expired = await login(VICTIM.cpf, reset.body.tempPassword);
    expect(expired.status).toBe(401);
    expect(expired.body.code).toBe("TEMP_PASSWORD_EXPIRED");

    const wrong = await login(VICTIM.cpf, "errada-123");
    expect(wrong.status).toBe(401);
    expect(wrong.body.code).toBeUndefined();
  });

  it("aprovar o pedido do formulário devolve a senha provisória", async () => {
    await req().post("/api/auth/forgot-password").send({ cpf: VICTIM.cpf, name: VICTIM.name, phone: "92999990000" });
    const request = await prisma.passwordResetRequest.findFirst();
    const res = await req().post(`/api/password-reset-requests/${request.id}/resolve`).set(await authFor("admin"));
    expect(res.status).toBe(200);
    expect(res.body.tempPassword).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    expect((await login(VICTIM.cpf, res.body.tempPassword)).status).toBe(200);
  });
});

describe("escopo do chefe de setor e comentários", () => {
  let otherDept;
  let ownTicket;     // aberto por USERS.user, no setor do chefe
  let foreignTicket; // aberto em outro setor

  beforeAll(async () => {
    otherDept = await prisma.department.create({ data: { name: "Outro Setor Teste", active: true } });
  });

  beforeEach(async () => {
    await prisma.ticketComment.deleteMany();
    await prisma.ticketHistory.deleteMany();
    await prisma.ticketApproval.deleteMany();
    await prisma.ticket.deleteMany();
    await prisma.dailyCounter.deleteMany();

    const open = async (role) => (await req().post("/api/tickets").set(await authFor(role))
      .send({ categoryId: category.id, subcategoryId: subcategory.id })).body;
    ownTicket = await open("user");
    foreignTicket = await open("other");
    await prisma.ticket.update({ where: { id: foreignTicket.id }, data: { departmentId: otherDept.id } });
    // Em andamento, para a pausa ser válida
    await prisma.ticket.updateMany({ data: { status: "IN_SERVICE", assignedTechId: USERS.admin.id } });
  });

  it("chefe abre e pausa só chamados do setor dele", async () => {
    const chefe = await authFor("chefe");
    expect((await req().get(`/api/tickets/${ownTicket.id}`).set(chefe)).status).toBe(200);
    expect((await req().get(`/api/tickets/${foreignTicket.id}`).set(chefe)).status).toBe(403);

    expect((await req().post(`/api/tickets/${foreignTicket.id}/pause`).set(chefe).send({ reason: "x" })).status).toBe(403);
    expect((await req().post(`/api/tickets/${ownTicket.id}/pause`).set(chefe).send({ reason: "x" })).status).toBe(200);
    expect((await req().post(`/api/tickets/${foreignTicket.id}/resume`).set(chefe)).status).toBe(403);
  });

  it("chefe vê chamado de outro setor que espera a aprovação dele", async () => {
    await prisma.ticketApproval.create({
      data: { ticketId: foreignTicket.id, chefDeptId: dept.id, status: "PENDING" },
    });
    expect((await req().get(`/api/tickets/${foreignTicket.id}`).set(await authFor("chefe"))).status).toBe(200);
  });

  it("comentários: equipe de módulo e técnico fora do escopo ficam de fora; chefe só lê", async () => {
    const url = `/api/tickets/${ownTicket.id}/comments`;
    expect((await req().post(url).set(await authFor("user")).send({ text: "do solicitante" })).status).toBe(201);
    expect((await req().post(url).set(await authFor("admin")).send({ text: "da GTI" })).status).toBe(201);

    expect((await req().get(url).set(await authFor("ascom"))).status).toBe(403);
    expect((await req().post(url).set(await authFor("ascom")).send({ text: "x" })).status).toBe(403);
    expect((await req().get(url).set(await authFor("tech"))).status).toBe(403);
    expect((await req().get(url).set(await authFor("other"))).status).toBe(403);

    expect((await req().get(url).set(await authFor("chefe"))).status).toBe(200);
    expect((await req().post(url).set(await authFor("chefe")).send({ text: "x" })).status).toBe(403);
    expect((await req().get(`/api/tickets/${foreignTicket.id}/comments`).set(await authFor("chefe"))).status).toBe(403);
  });
});
