import { describe, it, expect, beforeAll, afterAll } from "vitest";
import supertest from "supertest";
import { getApp, authFor } from "./helpers.js";
import { syncSectors } from "../src/sectors/index.js";
import { prisma } from "../src/config/prisma.js";
import { USERS, dept } from "./setup.js";
import { validateFlow } from "../src/utils/sectorFlow.js";
import { validateFormFields } from "../src/utils/sectorForm.js";
import { TEMPLATES } from "../src/sectors/templates.js";
import fs from "node:fs";
import path from "node:path";
import { REQUEST_FILES_DIR } from "../src/utils/sectorFiles.js";

const req = () => supertest(getApp());
const firstCategory = async (code) => (await prisma.sectorCategory.findFirst({ where: { sectorCode: code }, orderBy: { sortOrder: "asc" } })).id;
const todayPlus = (days) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date(Date.now() + days * 86400000));

let bannerId;
let outroId;
let reqId;

const validFields = () => ({
  secretaria: "SEDH", setor: "Gabinete", responsavelNome: "Fulano", responsavelContato: "(92) 90000-0000", memorando: "123/2026",
  conteudo: "Texto completo da arte", cores: "Azul e branco", quantidade: 20,
  dataEntrega: todayPlus(3), dataEvento: todayPlus(10), observacoes: "",
});

function submit(role, typeId, fields, files = []) {
  return authFor(role).then((headers) => {
    let r = req().post("/api/sectors/ASCOM/requests").set(headers)
      .field("data", JSON.stringify({ typeId, fields }));
    for (const [name, buf, filename] of files) r = r.attach(name, buf, filename);
    return r;
  });
}

beforeAll(async () => {
  await syncSectors();
  const types = await prisma.sectorRequestType.findMany({ where: { sectorCode: "ASCOM" } });
  bannerId = types.find((t) => t.name === "Banner").id;
  outroId = types.find((t) => t.name === "Outro").id;
});

describe("Módulo ASCOM — sincronização", () => {
  it("cria o setor e o catálogo inicial sem duplicar a cada subida", async () => {
    await syncSectors();
    expect(await prisma.sector.count({ where: { code: "ASCOM" } })).toBe(1);
    expect(await prisma.sectorRequestType.count({ where: { sectorCode: "ASCOM" } })).toBe(16);
  });
});

describe("Isolamento: técnico ASCOM fora da GTI", () => {
  it("/auth/me devolve papel SECTOR_STAFF e o setor", async () => {
    const res = await req().get("/api/auth/me").set(await authFor("ascom"));
    expect(res.status).toBe(200);
    expect(res.body.role).toBe("SECTOR_STAFF");
    expect(res.body.sector).toBe("ASCOM");
    expect(res.body.sectorInfo.name).toBe("ASCOM");
  });

  const gtiRoutes = [
    "/api/tickets", "/api/work-orders", "/api/work-orders/calendar", "/api/inventory", "/api/assets",
    "/api/analytics/by-unit", "/api/analytics/totals", "/api/analytics/os/by-status", "/api/users/search?q=ab",
    "/api/canned-replies", "/api/os-webhooks/buttons",
  ];
  for (const path of gtiRoutes) {
    it(`GET ${path} → 403 para técnico ASCOM`, async () => {
      const res = await req().get(path).set(await authFor("ascom"));
      expect(res.status).toBe(403);
    });
  }

  it("não aparece na lista de técnicos da GTI", async () => {
    const res = await req().get("/api/technicians").set(await authFor("tech"));
    const ids = res.body.map((t) => t.id);
    expect(ids).toContain(USERS.tech.id);
    expect(ids).not.toContain(USERS.ascom.id);
  });

  it("não pode ser atribuído a um chamado da GTI", async () => {
    const ticket = await prisma.ticket.create({
      data: {
        ticketNumber: "20260101-0001", trackToken: "x".repeat(48), requesterName: "A", requesterCpf: "1",
        department: "TI Teste", categoryId: (await prisma.category.findFirst()).id,
      },
    });
    const res = await req().patch(`/api/tickets/${ticket.id}/assign`).set(await authFor("admin")).send({ assignedTechId: USERS.ascom.id });
    expect(res.status).toBe(400);
  });

  it("técnico da GTI não acessa a área da ASCOM", async () => {
    const headers = await authFor("tech");
    expect((await req().get("/api/sectors/ASCOM/calendar?from=2026-01-01&to=2026-01-31").set(headers)).status).toBe(403);
    expect((await req().get("/api/sectors/ASCOM/reports").set(headers)).status).toBe(403);
    expect((await req().get("/api/sectors/ASCOM/team").set(headers)).status).toBe(403);
    expect((await req().post("/api/sectors/ASCOM/types").set(headers).send({ name: "X" })).status).toBe(403);
  });

  it("lembretes da ASCOM não vazam para a agenda da GTI", async () => {
    const created = await req().post("/api/sectors/ASCOM/reminders").set(await authFor("ascom"))
      .send({ title: "Reunião ASCOM", date: todayPlus(1) });
    expect(created.status).toBe(201);
    const res = await req().get(`/api/reminders?from=${todayPlus(0)}&to=${todayPlus(5)}`).set(await authFor("tech"));
    expect(res.body.map((r) => r.title)).not.toContain("Reunião ASCOM");
    const cal = await req().get(`/api/sectors/ASCOM/calendar?from=${todayPlus(0)}&to=${todayPlus(5)}`).set(await authFor("ascom"));
    expect(cal.body.reminders.map((r) => r.title)).toContain("Reunião ASCOM");
    expect(cal.body.reminders.find((r) => r.title === "Reunião ASCOM").date).toBe(todayPlus(1));
  });
});

describe("Abertura de solicitação", () => {
  it("exige login", async () => {
    expect((await req().post("/api/sectors/ASCOM/requests")).status).toBe(401);
  });

  it("rejeita campos obrigatórios vazios e devolve o erro por campo", async () => {
    const res = await submit("user", bannerId, { secretaria: "SEDH" });
    expect(res.status).toBe(400);
    expect(res.body.fields.memorando).toBeTruthy();
    expect(res.body.fields.responsavelNome).toBeTruthy();
    expect(res.body.fields.responsavelContato).toBeTruthy();
    expect(res.body.fields.conteudo).toBeTruthy();
    expect(res.body.fields.dataEntrega).toBeTruthy();
  });

  it("rejeita data no passado e entrega depois do evento", async () => {
    const past = await submit("user", bannerId, { ...validFields(), dataEntrega: "2020-01-01" });
    expect(past.status).toBe(400);
    const after = await submit("user", bannerId, { ...validFields(), dataEntrega: todayPlus(20) });
    expect(after.status).toBe(400);
  });

  it("'Outro' exige a descrição do material", async () => {
    const res = await submit("user", outroId, validFields());
    expect(res.status).toBe(400);
    expect(res.body.fields.tipoOutro).toBeTruthy();
  });

  it("rejeita tipo de arquivo não permitido", async () => {
    const res = await submit("user", bannerId, validFields(), [["referencias", Buffer.from("MZ"), "virus.exe"]]);
    expect(res.status).toBe(400);
  });

  it("cria a solicitação com número, status inicial e anexos", async () => {
    const res = await submit("user", bannerId, validFields(), [["referencias", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]), "ref.png"]]);
    expect(res.status).toBe(201);
    expect(res.body.number).toMatch(/^ASC-\d{8}-0001$/);
    expect(res.body.status).toBe("SOLICITADO");
    reqId = res.body.id;
    // O dia gravado volta igual (colunas DATE não podem "andar" por causa de fuso)
    const detail = await req().get(`/api/sectors/ASCOM/requests/${reqId}`).set(await authFor("user"));
    expect(detail.body.deliveryDate).toBe(validFields().dataEntrega);
    expect(detail.body.eventDate).toBe(validFields().dataEvento);
  });

  it("a numeração segue sequencial no dia", async () => {
    const res = await submit("other", bannerId, validFields());
    expect(res.body.number).toMatch(/-0002$/);
  });
});

describe("Visibilidade das solicitações", () => {
  it("quem pediu vê só as próprias; a equipe vê todas; o admin vê (supervisão)", async () => {
    const mine = await req().get("/api/sectors/ASCOM/requests").set(await authFor("user"));
    expect(mine.body).toHaveLength(1);
    const all = await req().get("/api/sectors/ASCOM/requests").set(await authFor("ascom"));
    expect(all.body).toHaveLength(2);
    const admin = await req().get("/api/sectors/ASCOM/requests").set(await authFor("admin"));
    expect(admin.body).toHaveLength(2);
    const gti = await req().get("/api/sectors/ASCOM/requests").set(await authFor("tech"));
    expect(gti.body).toHaveLength(0);
  });

  it("/sectors/requests/mine junta o que o usuário pediu a todos os módulos, com o status do fluxo", async () => {
    const mine = (await req().get("/api/sectors/requests/mine").set(await authFor("user"))).body;
    expect(mine).toHaveLength(1);
    expect(mine[0].sector).toMatchObject({ code: "ASCOM", name: expect.any(String) });
    expect(mine[0].status).toMatchObject({ key: expect.any(String), label: expect.any(String), final: false });
    const others = (await req().get("/api/sectors/requests/mine").set(await authFor("other"))).body;
    expect(others.map((r) => r.id)).not.toContain(mine[0].id);
    expect((await req().get("/api/sectors/requests/mine").set(await authFor("tech"))).body).toEqual([]);
    expect((await req().get("/api/sectors/requests/mine")).status).toBe(401);
  });

  it("outro usuário não abre a solicitação alheia", async () => {
    const res = await req().get(`/api/sectors/ASCOM/requests/${reqId}`).set(await authFor("other"));
    expect(res.status).toBe(404);
  });

  it("anexo: dono baixa, estranho não", async () => {
    const detail = await req().get(`/api/sectors/ASCOM/requests/${reqId}`).set(await authFor("user"));
    const fileId = detail.body.files[0].id;
    expect((await req().get(`/api/sectors/ASCOM/requests/${reqId}/files/${fileId}`).set(await authFor("user"))).status).toBe(200);
    expect((await req().get(`/api/sectors/ASCOM/requests/${reqId}/files/${fileId}`).set(await authFor("other"))).status).toBe(404);
    expect((await req().get(`/api/uploads/sector-files/${reqId}`)).status).toBe(404);
    expect((await supertest(getApp()).get(`/uploads/sector-files/${reqId}/qualquer.png`)).status).toBe(404);
  });

  it("admin supervisiona as solicitações (lê, mas não age) e pode configurar o módulo", async () => {
    const headers = await authFor("admin");
    expect((await req().get(`/api/sectors/ASCOM/requests/${reqId}`).set(headers)).status).toBe(200);
    expect((await req().post(`/api/sectors/ASCOM/requests/${reqId}/transition`).set(headers).send({ to: "EM_CRIACAO" })).status).toBe(404);
    expect((await req().post(`/api/sectors/ASCOM/requests/${reqId}/messages`).set(headers).send({ content: "oi" })).status).toBe(404);
    // passa da permissão e cai na validação (nome curto demais)
    expect((await req().post("/api/sectors/ASCOM/types").set(headers).send({ name: "X" })).status).toBe(400);
  });
});

describe("Fluxo de status", () => {
  it("quem pediu não executa transições da equipe", async () => {
    const res = await req().post(`/api/sectors/ASCOM/requests/${reqId}/transition`).set(await authFor("user")).send({ to: "EM_CRIACAO" });
    expect(res.status).toBe(400);
  });

  it("transição inválida é recusada", async () => {
    const res = await req().post(`/api/sectors/ASCOM/requests/${reqId}/transition`).set(await authFor("ascom")).send({ to: "CONCLUIDO" });
    expect(res.status).toBe(400);
  });

  it("pedir complemento exige motivo", async () => {
    const res = await req().post(`/api/sectors/ASCOM/requests/${reqId}/transition`).set(await authFor("ascom")).send({ to: "AGUARDANDO_COMPLEMENTO" });
    expect(res.status).toBe(400);
  });

  it("equipe assume (vira responsável) e percorre o fluxo até concluir", async () => {
    const staff = await authFor("ascom");
    const step = (to, note) => req().post(`/api/sectors/ASCOM/requests/${reqId}/transition`).set(staff).send({ to, note });
    expect((await step("EM_CRIACAO")).status).toBe(200);
    let detail = (await req().get(`/api/sectors/ASCOM/requests/${reqId}`).set(staff)).body;
    expect(detail.assignedTo.id).toBe(USERS.ascom.id);
    expect(detail.startedAt).toBeTruthy();

    expect((await step("AGUARDANDO_APROVACAO")).status).toBe(200);
    // solicitante pede ajustes (precisa de nota) e depois aprova
    const asker = await authFor("user");
    const askerStep = (to, note) => req().post(`/api/sectors/ASCOM/requests/${reqId}/transition`).set(asker).send({ to, note });
    expect((await askerStep("EM_CRIACAO")).status).toBe(400);
    expect((await askerStep("EM_CRIACAO", "Trocar a cor")).status).toBe(200);
    expect((await step("AGUARDANDO_APROVACAO")).status).toBe(200);
    expect((await askerStep("ARTE_APROVADA")).status).toBe(200);
    expect((await step("CONCLUIDO")).status).toBe(200);

    detail = (await req().get(`/api/sectors/ASCOM/requests/${reqId}`).set(staff)).body;
    expect(detail.status).toBe("CONCLUIDO");
    expect(detail.completedAt).toBeTruthy();
    expect(detail.history.length).toBeGreaterThanOrEqual(7);
    expect(detail.transitions.map((t) => t.to)).toEqual(["EM_CRIACAO"]);
  });

  it("solicitante cancela a própria solicitação com motivo", async () => {
    const created = await submit("user", bannerId, validFields());
    const id = created.body.id;
    const asker = await authFor("user");
    expect((await req().post(`/api/sectors/ASCOM/requests/${id}/transition`).set(asker).send({ to: "CANCELADO" })).status).toBe(400);
    expect((await req().post(`/api/sectors/ASCOM/requests/${id}/transition`).set(asker).send({ to: "CANCELADO", note: "Evento adiado" })).status).toBe(200);
  });
});

describe("Botões de fase de quem só pediu", () => {
  it("o solicitante só recebe as transições marcadas para o solicitante (ou ambos)", async () => {
    const sector = await prisma.sector.findUnique({ where: { code: "ASCOM" } });
    const created = await submit("user", bannerId, validFields());
    const id = created.body.id;
    const asker = await authFor("user");
    for (const status of sector.statuses.filter((s) => !s.final)) {
      await prisma.sectorRequest.update({ where: { id }, data: { status: status.key } });
      const view = (await req().get(`/api/sectors/ASCOM/requests/${id}`).set(asker)).body;
      const allowed = (status.next ?? []).filter((e) => e.by !== "staff").map((e) => e.to);
      expect(view.transitions.map((t) => t.to).sort()).toEqual(allowed.sort());
      // e o servidor recusa as da equipe, mesmo chamando a rota direto
      const staffOnly = (status.next ?? []).find((e) => e.by === "staff");
      if (staffOnly) expect((await req().post(`/api/sectors/ASCOM/requests/${id}/transition`).set(asker).send({ to: staffOnly.to, note: "x" })).status).toBeGreaterThanOrEqual(400);
    }
    // supervisão (ADMIN fora da equipe) só lê
    expect((await req().get(`/api/sectors/ASCOM/requests/${id}`).set(await authFor("admin"))).body.transitions).toEqual([]);
    await prisma.sectorRequest.delete({ where: { id } }); // os próximos testes contam os pedidos da ASCOM
  });
});

describe("Mensagens, atribuição e catálogo", () => {
  it("troca de mensagens entre solicitante e equipe", async () => {
    expect((await req().post(`/api/sectors/ASCOM/requests/${reqId}/messages`).set(await authFor("user")).send({ content: "Pode usar o logo novo?" })).status).toBe(201);
    expect((await req().post(`/api/sectors/ASCOM/requests/${reqId}/messages`).set(await authFor("ascom")).send({ content: "Sim, anexe." })).status).toBe(201);
    const list = await req().get(`/api/sectors/ASCOM/requests/${reqId}/messages`).set(await authFor("user"));
    expect(list.body.map((m) => m.fromRequester)).toEqual([true, false]);
    expect((await req().get(`/api/sectors/ASCOM/requests/${reqId}/messages`).set(await authFor("other"))).status).toBe(404);
  });

  it("atribuição só a membros ativos do setor", async () => {
    const staff = await authFor("ascom");
    const ok = await req().patch(`/api/sectors/ASCOM/requests/${reqId}/assign`).set(staff).send({ assignedToId: USERS.ascom2.id });
    expect(ok.status).toBe(200);
    const bad = await req().patch(`/api/sectors/ASCOM/requests/${reqId}/assign`).set(staff).send({ assignedToId: USERS.tech.id });
    expect(bad.status).toBe(400);
  });

  it("equipe edita o catálogo; item já usado é só desativado", async () => {
    const staff = await authFor("ascom");
    const created = await req().post("/api/sectors/ASCOM/types").set(staff).send({ categoryId: await firstCategory("ASCOM"), name: "Totem", specs: "1,80 m" });
    expect(created.status).toBe(201);
    expect((await req().patch(`/api/sectors/ASCOM/types/${created.body.id}`).set(staff).send({ name: "Totem Digital" })).body.name).toBe("Totem Digital");
    expect((await req().delete(`/api/sectors/ASCOM/types/${created.body.id}`).set(staff)).body.deactivated).toBe(false);
    const used = await req().delete(`/api/sectors/ASCOM/types/${bannerId}`).set(staff);
    expect(used.body.deactivated).toBe(true);
    await prisma.sectorRequestType.update({ where: { id: bannerId }, data: { active: true } });
  });

  it("usuário comum não edita o catálogo", async () => {
    expect((await req().post("/api/sectors/ASCOM/types").set(await authFor("user")).send({ name: "X" })).status).toBe(403);
  });
});

describe("Relatórios", () => {
  it("equipe e admin leem; solicitante e GTI não", async () => {
    const staff = await req().get("/api/sectors/ASCOM/reports").set(await authFor("ascom"));
    expect(staff.status).toBe(200);
    expect(staff.body.totals.requested).toBe(3);
    expect(staff.body.totals.done).toBe(1);
    expect(staff.body.byType[0].key).toBe("Banner");
    expect((await req().get("/api/sectors/ASCOM/reports").set(await authFor("admin"))).status).toBe(200);
    expect((await req().get("/api/sectors/ASCOM/reports").set(await authFor("user"))).status).toBe(403);
    expect((await req().get("/api/sectors/ASCOM/reports").set(await authFor("tech"))).status).toBe(403);
  });

  it("relatórios da GTI não contam solicitações da ASCOM", async () => {
    const res = await req().get("/api/analytics/totals").set(await authFor("admin"));
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/ASC-/);
  });
});

describe("Gestão de usuários", () => {
  it("só técnico pode receber um módulo; ao deixar de ser técnico volta para a GTI", async () => {
    const admin = await authFor("admin");
    const bad = await req().patch(`/api/users/${USERS.user.id}`).set(admin).send({ sector: "ASCOM" });
    expect(bad.status).toBe(400);
    const invalid = await req().patch(`/api/users/${USERS.tech.id}`).set(admin).send({ sector: "INEXISTENTE" });
    expect(invalid.status).toBe(400);
    const demote = await req().patch(`/api/users/${USERS.ascom2.id}`).set(admin).send({ role: "USER" });
    expect(demote.status).toBe(200);
    expect(demote.body.sector).toBe("GTI");
    // saiu da lotação → saiu da equipe
    expect(await prisma.sectorMember.count({ where: { userId: USERS.ascom2.id, sectorCode: "ASCOM" } })).toBe(0);
    const back = await req().patch(`/api/users/${USERS.ascom2.id}`).set(admin).send({ role: "TECHNICIAN", sector: "ASCOM" });
    expect(back.status).toBe(200);
    expect(await prisma.sectorMember.count({ where: { userId: USERS.ascom2.id, sectorCode: "ASCOM" } })).toBe(1);
  });
});

describe("Fluxo de status editável", () => {
  const getFlow = async (role) => (await req().get("/api/sectors/ASCOM/flow").set(await authFor(role)));
  const putFlow = async (role, statuses) => req().put("/api/sectors/ASCOM/flow").set(await authFor(role)).send({ statuses });
  const edge = (to, extra = {}) => ({ to, by: "staff", ...extra });

  it("a equipe e o admin leem; solicitante e GTI não", async () => {
    expect((await getFlow("ascom")).status).toBe(200);
    expect((await getFlow("admin")).status).toBe(200);
    expect((await getFlow("user")).status).toBe(403);
    expect((await getFlow("tech")).status).toBe(403);
  });

  it("só o gestor edita: o admin e, enquanto o módulo não tem departamento, a própria equipe", async () => {
    const flow = (await getFlow("ascom")).body.statuses;
    expect((await putFlow("user", flow)).status).toBe(403);
    expect((await putFlow("tech", flow)).status).toBe(403);
    expect((await putFlow("admin", flow)).status).toBe(200);
    expect((await req().post("/api/sectors/ASCOM/flow/reset").set(await authFor("admin"))).status).toBe(200);
  });

  it("recusa fluxo inválido, com a mensagem do problema", async () => {
    const noInitial = [
      { key: "AA", label: "A", next: [edge("BB")] },
      { key: "BB", label: "B", final: true, done: true, next: [] },
    ];
    expect((await putFlow("ascom", noInitial)).body.errors.join(" ")).toMatch(/status inicial/);
    const noDone = [
      { key: "AA", label: "A", initial: true, next: [edge("BB")] },
      { key: "BB", label: "B", final: true, next: [] },
    ];
    expect((await putFlow("ascom", noDone)).body.errors.join(" ")).toMatch(/final de conclusão/);
    const stuck = [
      { key: "AA", label: "A", initial: true, next: [edge("BB")] },
      { key: "BB", label: "B", next: [] },
      { key: "CC", label: "C", final: true, done: true, next: [] },
    ];
    expect((await putFlow("ascom", stuck)).body.errors.join(" ")).toMatch(/não tem para onde seguir/);
    const unreachable = [
      { key: "AA", label: "A", initial: true, next: [edge("CC")] },
      { key: "BB", label: "B", next: [edge("CC")] },
      { key: "CC", label: "C", final: true, done: true, next: [] },
    ];
    expect((await putFlow("ascom", unreachable)).body.errors.join(" ")).toMatch(/alcançável/);
    const badTarget = [{ key: "AA", label: "A", initial: true, next: [edge("ZZ")] }];
    expect((await putFlow("ascom", badTarget)).status).toBe(400);
  });

  it("não deixa remover um status que ainda tem pedidos", async () => {
    const flow = (await getFlow("ascom")).body.statuses;
    expect((await getFlow("ascom")).body.counts.SOLICITADO).toBeGreaterThan(0);
    const withoutInitial = flow.filter((s) => s.key !== "SOLICITADO").map((s) => ({ ...s, initial: s.key === "EM_ANALISE" ? true : undefined, next: s.next.filter((e) => e.to !== "SOLICITADO") }));
    const res = await putFlow("ascom", withoutInitial);
    expect(res.status).toBe(409);
    expect(res.body.orphans.some((o) => o.key === "SOLICITADO")).toBe(true);
  });

  it("salva um fluxo novo: status e transições passam a valer para os pedidos", async () => {
    const current = (await getFlow("ascom")).body.statuses;
    const custom = current.map((s) => (s.key === "EM_CRIACAO"
      ? { ...s, label: "Diagramação", color: "#123456", next: [...s.next, { to: "EM_PRODUCAO", by: "staff", label: "Pular para produção" }] }
      : s));
    custom.push({ key: "REVISAO_FINAL", label: "Revisão final", color: "#aa00aa", next: [edge("CONCLUIDO")] });
    const idx = custom.findIndex((s) => s.key === "ARTE_APROVADA");
    custom[idx] = { ...custom[idx], next: [...custom[idx].next, edge("REVISAO_FINAL", { label: "Enviar para revisão" })] };

    const res = await putFlow("ascom", custom);
    expect(res.status).toBe(200);

    const config = (await req().get("/api/sectors/ASCOM/config").set(await authFor("user"))).body;
    expect(config.statuses.find((s) => s.key === "EM_CRIACAO").label).toBe("Diagramação");
    expect(config.statuses.some((s) => s.key === "REVISAO_FINAL")).toBe(true);
    expect((await getFlow("ascom")).body.customized).toBe(true);

    // a transição nova aparece no pedido que está em "Em criação" (o primeiro, já concluído antes, não)
    const list = (await req().get("/api/sectors/ASCOM/requests").set(await authFor("ascom"))).body;
    const target = list.find((r) => r.status === "SOLICITADO");
    await req().post(`/api/sectors/ASCOM/requests/${target.id}/transition`).set(await authFor("ascom")).send({ to: "EM_CRIACAO" });
    const detail = (await req().get(`/api/sectors/ASCOM/requests/${target.id}`).set(await authFor("ascom"))).body;
    expect(detail.transitions.map((t) => t.label)).toContain("Pular para produção");
  });

  it("o deploy (syncSectors) não sobrescreve o fluxo editado", async () => {
    await syncSectors();
    const config = (await req().get("/api/sectors/ASCOM/config").set(await authFor("user"))).body;
    expect(config.statuses.find((s) => s.key === "EM_CRIACAO").label).toBe("Diagramação");
  });

  it("restaurar o padrão volta o fluxo original (se não houver pedidos em status extras)", async () => {
    const blocked = await req().post("/api/sectors/ASCOM/flow/reset").set(await authFor("ascom"));
    expect(blocked.status).toBe(200); // nenhum pedido está em "Revisão final"
    const config = (await req().get("/api/sectors/ASCOM/config").set(await authFor("user"))).body;
    expect(config.statuses.find((s) => s.key === "EM_CRIACAO").label).toBe("Em criação");
    expect(config.statuses.some((s) => s.key === "REVISAO_FINAL")).toBe(false);
    expect((await getFlow("ascom")).body.customized).toBe(false);
  });
});

describe("Equipe do módulo e gestor (chefe do departamento)", () => {
  const members = async (role) => req().get("/api/sectors/ASCOM/members").set(await authFor(role));
  const addMember = async (role, userId) => req().post("/api/sectors/ASCOM/members").set(await authFor(role)).send({ userId });
  const removeMember = async (role, userId) => req().delete(`/api/sectors/ASCOM/members/${userId}`).set(await authFor(role));

  it("técnicos lotados no módulo já são membros da equipe", async () => {
    const res = await members("ascom");
    expect(res.status).toBe(200);
    const ascom = res.body.find((m) => m.id === USERS.ascom.id);
    expect(ascom.lotado).toBe(true);
    expect(res.body.map((m) => m.id)).toContain(USERS.ascom2.id);
  });

  it("técnico da GTI entra na equipe: atende o módulo sem perder a GTI", async () => {
    expect((await req().get("/api/sectors/ASCOM/reports").set(await authFor("tech"))).status).toBe(403);
    expect((await addMember("user", USERS.tech.id)).status).toBe(403);
    expect((await addMember("admin", USERS.tech.id)).status).toBe(201);

    const me = (await req().get("/api/auth/me").set(await authFor("tech"))).body;
    expect(me.role).toBe("TECHNICIAN");
    expect(me.sectorMemberships.map((s) => s.code)).toContain("ASCOM");
    expect((await req().get("/api/sectors/ASCOM/reports").set(await authFor("tech"))).status).toBe(200);
    expect((await req().get("/api/tickets").set(await authFor("tech"))).status).toBe(200);
    const sectors = (await req().get("/api/sectors").set(await authFor("tech"))).body;
    expect(sectors.find((s) => s.code === "ASCOM").isMember).toBe(true);

    // pode ser responsável e agir nas solicitações
    expect((await req().patch(`/api/sectors/ASCOM/requests/${reqId}/assign`).set(await authFor("ascom")).send({ assignedToId: USERS.tech.id })).status).toBe(200);
    expect((await req().post(`/api/sectors/ASCOM/requests/${reqId}/messages`).set(await authFor("tech")).send({ content: "Assumo daqui." })).status).toBe(201);
  });

  it("ao sair da equipe perde o acesso; pedidos em aberto dele ficam sem responsável", async () => {
    const open = await submit("user", bannerId, validFields());
    await req().patch(`/api/sectors/ASCOM/requests/${open.body.id}/assign`).set(await authFor("ascom")).send({ assignedToId: USERS.tech.id });
    expect((await removeMember("admin", USERS.tech.id)).status).toBe(200);
    expect((await req().get("/api/sectors/ASCOM/reports").set(await authFor("tech"))).status).toBe(403);
    expect((await prisma.sectorRequest.findUnique({ where: { id: open.body.id } })).assignedToId).toBeNull();
  });

  it("lotado não sai pela equipe, e lotado em outro módulo não entra", async () => {
    expect((await removeMember("admin", USERS.ascom.id)).status).toBe(400);
    await prisma.sector.create({
      data: {
        code: "TESTE", name: "Teste", prefix: "TST", formFields: [],
        statuses: [{ key: "A", label: "A", initial: true, next: [{ to: "B", by: "staff" }] }, { key: "B", label: "B", final: true, done: true, next: [] }],
      },
    });
    const res = await req().post("/api/sectors/TESTE/members").set(await authFor("admin")).send({ userId: USERS.ascom.id });
    expect(res.status).toBe(400);
    await prisma.sector.delete({ where: { code: "TESTE" } });
  });

  describe("módulo vinculado a um departamento", () => {
    beforeAll(async () => {
      await prisma.sector.update({ where: { code: "ASCOM" }, data: { departmentId: dept.id } });
      await prisma.departmentChief.create({ data: { userId: USERS.chefe.id, departmentId: dept.id } });
    });
    afterAll(async () => {
      await prisma.departmentChief.deleteMany({ where: { userId: USERS.chefe.id } });
      await prisma.sector.update({ where: { code: "ASCOM" }, data: { departmentId: null } });
    });

    it("o chefe do departamento é o gestor: configura, lê tudo, mas não atende", async () => {
      const flow = (await req().get("/api/sectors/ASCOM/flow").set(await authFor("chefe"))).body.statuses;
      expect((await req().put("/api/sectors/ASCOM/flow").set(await authFor("chefe")).send({ statuses: flow })).status).toBe(200);
      expect((await req().post("/api/sectors/ASCOM/types").set(await authFor("chefe")).send({ categoryId: await firstCategory("ASCOM"), name: "Placa" })).status).toBe(201);
      expect((await addMember("chefe", USERS.tech.id)).status).toBe(201);
      expect((await removeMember("chefe", USERS.tech.id)).status).toBe(200);
      expect((await req().get("/api/sectors/ASCOM/reports").set(await authFor("chefe"))).status).toBe(200);
      const me = (await req().get("/api/auth/me").set(await authFor("chefe"))).body;
      expect(me.sectorManaged).toContain("ASCOM");
      // atender é da equipe
      expect((await req().post(`/api/sectors/ASCOM/requests/${reqId}/messages`).set(await authFor("chefe")).send({ content: "x" })).status).toBe(404);
      expect((await req().post("/api/sectors/ASCOM/reminders").set(await authFor("chefe")).send({ title: "x", date: todayPlus(1) })).status).toBe(403);
    });

    it("com departamento, a equipe atende mas não configura mais", async () => {
      const flow = (await req().get("/api/sectors/ASCOM/flow").set(await authFor("ascom"))).body.statuses;
      expect((await req().put("/api/sectors/ASCOM/flow").set(await authFor("ascom")).send({ statuses: flow })).status).toBe(403);
      expect((await req().post("/api/sectors/ASCOM/types").set(await authFor("ascom")).send({ name: "Outra placa" })).status).toBe(403);
      expect((await addMember("ascom", USERS.tech.id)).status).toBe(403);
      expect((await req().post(`/api/sectors/ASCOM/requests/${reqId}/messages`).set(await authFor("ascom")).send({ content: "Seguimos." })).status).toBe(201);
    });

    it("chefe de outro departamento não é gestor", async () => {
      const other = await prisma.department.create({ data: { name: "Outro Depto", active: true } });
      await prisma.sector.update({ where: { code: "ASCOM" }, data: { departmentId: other.id } });
      expect((await req().get("/api/sectors/ASCOM/flow").set(await authFor("chefe"))).status).toBe(403);
      await prisma.sector.update({ where: { code: "ASCOM" }, data: { departmentId: dept.id } });
    });
  });
});

describe("Administração dos módulos (Configurações > Módulos)", () => {
  const create = async (role, body) => req().post("/api/sectors").set(await authFor(role)).send(body);
  const patch = async (role, code, body) => req().patch(`/api/sectors/${code}`).set(await authFor(role)).send(body);
  let deptJur;

  beforeAll(async () => {
    deptJur = await prisma.department.create({ data: { name: "Jurídico Teste", active: true } });
    await prisma.departmentChief.create({ data: { userId: USERS.chefe.id, departmentId: deptJur.id } });
  });
  afterAll(async () => {
    await prisma.departmentChief.deleteMany({ where: { userId: USERS.chefe.id, departmentId: deptJur.id } });
  });

  it("só o admin cria; código, prefixo e departamento são validados", async () => {
    const body = { code: "juridico", name: "Jurídico", prefix: "jur", departmentId: deptJur.id, settings: { icon: "Scale", color: "#123abc" } };
    expect((await create("chefe", body)).status).toBe(403);
    expect((await create("admin", { ...body, code: "GTI" })).status).toBe(400);
    expect((await create("admin", { ...body, prefix: "ASC" })).body.error).toMatch(/já é usado/);
    expect((await create("admin", { ...body, departmentId: 999999 })).status).toBe(400);
    expect((await create("admin", { ...body, settings: { color: "azul" } })).status).toBe(400);
    const ok = await create("admin", body);
    expect(ok.status).toBe(201);
    expect(ok.body.code).toBe("JURIDICO");
    expect((await create("admin", body)).status).toBe(400);
  });

  it("o módulo novo nasce como rascunho: só quem monta o vê, e só recebe pedidos depois de publicado", async () => {
    // quem pede não vê o rascunho
    expect((await req().get("/api/sectors").set(await authFor("user"))).body.some((s) => s.code === "JURIDICO")).toBe(false);
    expect((await req().get("/api/sectors/JURIDICO/config").set(await authFor("user"))).status).toBe(404);
    // o gestor (chefe do departamento) vê, com o estado de rascunho
    const jur = (await req().get("/api/sectors").set(await authFor("chefe"))).body.find((s) => s.code === "JURIDICO");
    expect(jur.published).toBe(false);
    expect(jur.icon).toBe("Scale");
    expect(jur.features.calendar).toBe(true);

    // pendências: falta item no catálogo e equipe
    const before = (await req().get("/api/sectors/JURIDICO/admin").set(await authFor("chefe"))).body;
    expect(before.published).toBe(false);
    expect(before.readiness.ready).toBe(false);
    const missing = before.readiness.items.filter((i) => i.required && !i.done).map((i) => i.key);
    expect(missing).toEqual(["catalog", "team"]);
    const refused = await req().post("/api/sectors/JURIDICO/publish").set(await authFor("chefe"));
    expect(refused.status).toBe(400);
    expect(refused.body.missing).toEqual(["catalog", "team"]);

    const type = await req().post("/api/sectors/JURIDICO/types").set(await authFor("chefe")).send({ categoryId: await firstCategory("JURIDICO"), name: "Parecer" });
    expect(type.status).toBe(201);
    expect((await req().post("/api/sectors/JURIDICO/members").set(await authFor("chefe")).send({ userId: USERS.tech.id })).status).toBe(201);
    const send = async (role) => req().post("/api/sectors/JURIDICO/requests").set(await authFor(role))
      .field("data", JSON.stringify({ typeId: type.body.id, fields: { descricao: "Preciso de um parecer" } }));
    // nem a equipe abre pedido num rascunho; quem pede nem enxerga o módulo
    expect((await send("tech")).body.error).toMatch(/rascunho/);
    expect((await send("user")).status).toBe(404);

    expect((await req().post("/api/sectors/JURIDICO/publish").set(await authFor("user"))).status).toBe(403);
    expect((await req().post("/api/sectors/JURIDICO/publish").set(await authFor("chefe"))).status).toBe(200);
    expect((await req().get("/api/sectors").set(await authFor("user"))).body.find((s) => s.code === "JURIDICO").published).toBe(true);
    const res = await send("user");
    expect(res.status).toBe(201);
    expect(res.body.number).toMatch(/^JUR-\d{8}-0001$/);
    expect(res.body.status).toBe("SOLICITADO");
    // depois do primeiro pedido não volta a rascunho
    expect((await req().post("/api/sectors/JURIDICO/unpublish").set(await authFor("chefe"))).body.error).toMatch(/já recebeu/);
  });

  it("gestor edita nome, textos e telas; prefixo, departamento e ativação são do admin", async () => {
    expect((await patch("chefe", "JURIDICO", { name: "Assessoria Jurídica", settings: { notice: "Prazo médio: 5 dias", panelView: "list" } })).status).toBe(200);
    expect((await patch("chefe", "JURIDICO", { prefix: "AJU" })).status).toBe(403);
    expect((await patch("chefe", "JURIDICO", { active: false })).status).toBe(403);
    expect((await patch("user", "JURIDICO", { name: "X y" })).status).toBe(403);
    expect((await patch("chefe", "JURIDICO", { settings: { inventado: 1 } })).status).toBe(400);

    const admin = (await req().get("/api/sectors/JURIDICO/admin").set(await authFor("chefe"))).body;
    expect(admin.name).toBe("Assessoria Jurídica");
    expect(admin.settings.notice).toBe("Prazo médio: 5 dias");
    expect(admin.settings.panelView).toBe("list");
    expect(admin.settings.contact).toEqual({ label: "", phone: "" });
    expect(admin.canAdmin).toBe(false);
    expect((await patch("admin", "JURIDICO", { prefix: "aju" })).status).toBe(200);
  });

  it("telas desligadas somem também no servidor", async () => {
    expect((await req().post("/api/sectors/JURIDICO/members").set(await authFor("chefe")).send({ userId: USERS.tech.id })).status).toBe(201);
    expect((await req().get("/api/sectors/JURIDICO/reports").set(await authFor("tech"))).status).toBe(200);
    expect((await patch("chefe", "JURIDICO", { settings: { features: { reports: false, messages: false } } })).status).toBe(200);
    expect((await req().get("/api/sectors/JURIDICO/reports").set(await authFor("tech"))).status).toBe(404);
    const list = (await req().get("/api/sectors/JURIDICO/requests").set(await authFor("tech"))).body;
    const msg = await req().post(`/api/sectors/JURIDICO/requests/${list[0].id}/messages`).set(await authFor("tech")).send({ content: "oi" });
    expect(msg.status).toBe(404);
    const detail = (await req().get(`/api/sectors/JURIDICO/requests/${list[0].id}`).set(await authFor("tech"))).body;
    expect(detail.can.message).toBe(false);
    // o calendário, que não foi desligado, continua
    expect((await req().get(`/api/sectors/JURIDICO/calendar?from=${todayPlus(0)}&to=${todayPlus(30)}`).set(await authFor("tech"))).status).toBe(200);
  });

  it("busca de membros: não lista quem já é da equipe nem quem é lotado em outro módulo", async () => {
    const res = await req().get("/api/sectors/JURIDICO/member-candidates?q=te").set(await authFor("chefe"));
    expect(res.status).toBe(200);
    const ids = res.body.map((u) => u.id);
    expect(ids).toContain(USERS.admin.id);
    expect(ids).not.toContain(USERS.tech.id);
    expect(ids).not.toContain(USERS.ascom.id);
    expect((await req().get("/api/sectors/JURIDICO/member-candidates?q=te").set(await authFor("tech"))).status).toBe(403);
  });

  it("visão geral do admin e desativação (bloqueada se houver técnico lotado)", async () => {
    const overview = await req().get("/api/sectors/admin/overview").set(await authFor("admin"));
    expect(overview.status).toBe(200);
    const jur = overview.body.find((s) => s.code === "JURIDICO");
    expect(jur.department.name).toBe("Jurídico Teste");
    expect(jur.openRequests).toBe(1);
    expect(jur.members).toBe(1);
    expect((await req().get("/api/sectors/admin/overview").set(await authFor("chefe"))).status).toBe(403);

    expect((await patch("admin", "ASCOM", { active: false })).body.error).toMatch(/lotado/);
    expect((await patch("admin", "JURIDICO", { active: false })).status).toBe(200);
    expect((await req().get("/api/sectors").set(await authFor("user"))).body.some((s) => s.code === "JURIDICO")).toBe(false);
    expect((await req().get("/api/sectors/JURIDICO/config").set(await authFor("user"))).status).toBe(404);
    // o admin ainda abre a configuração para reativar
    expect((await req().get("/api/sectors/JURIDICO/admin").set(await authFor("admin"))).body.active).toBe(false);
    expect((await patch("admin", "JURIDICO", { active: true })).status).toBe(200);
  });
});

describe("Assistente de módulos: modelos, cópia, equipe inicial, publicação e ordem", () => {
  const create = async (body, role = "admin") => req().post("/api/sectors").set(await authFor(role)).send(body);
  const identity = (code, prefix, extra = {}) => ({ code, name: `Módulo ${code}`, prefix, settings: { icon: "Package", color: "#16a34a" }, ...extra });
  const adminView = async (code, role = "admin") => (await req().get(`/api/sectors/${code}/admin`).set(await authFor(role))).body;

  it("modelos: só o admin lista; todos têm fluxo e formulário válidos", async () => {
    expect((await req().get("/api/sectors/templates").set(await authFor("chefe"))).status).toBe(403);
    const res = await req().get("/api/sectors/templates").set(await authFor("admin"));
    expect(res.status).toBe(200);
    expect(res.body.map((t) => t.key)).toEqual(["blank", "material", "service", "approval"]);
    expect(res.body[1].settings.catalogLabel).toBe("Materiais");
    expect(res.body[1].settings.contact).toEqual({ label: "", phone: "" });
    for (const t of TEMPLATES) {
      expect(validateFlow(t.statuses).errors).toEqual([]);
      expect(validateFormFields(t.formFields, { allowHighlight: true }).errors).toEqual([]);
      for (const c of t.categories) for (const type of c.types) {
        expect(validateFormFields(type.fields ?? [], {}).errors).toEqual([]);
      }
    }
  });

  it("verifica código e prefixo enquanto se digita", async () => {
    const check = async (q) => (await req().get(`/api/sectors/admin/check?${q}`).set(await authFor("admin"))).body;
    expect((await check("code=ascom")).code).toMatch(/Já existe/);
    expect((await check("code=gti")).code).toMatch(/reservado/);
    expect((await check("code=1x")).code).toMatch(/letra/);
    expect((await check("code=compras&prefix=asc")).prefix).toMatch(/já é usado/);
    expect(await check("code=compras&prefix=cmp")).toEqual({ code: null, prefix: null });
    expect((await req().get("/api/sectors/admin/check?code=x").set(await authFor("chefe"))).status).toBe(403);
  });

  it("equipe inicial: busca sem lotados de outro módulo; inválidos são recusados", async () => {
    const found = (await req().get("/api/sectors/admin/member-candidates?q=te").set(await authFor("admin"))).body.map((u) => u.id);
    expect(found).toContain(USERS.tech.id);
    expect(found).not.toContain(USERS.ascom.id);
    expect((await create(identity("EQUIPE_X", "EQX", { memberIds: [USERS.ascom.id] }))).body.error).toMatch(/lotado em outro módulo/);
    expect((await create(identity("EQUIPE_X", "EQX", { memberIds: [999999] }))).body.error).toMatch(/inválidas/);
    expect((await create(identity("EQUIPE_X", "EQX", { template: "material", copyFrom: "ASCOM" }))).body.error).toMatch(/não os dois/);
    expect((await create(identity("EQUIPE_X", "EQX", { copyFrom: "NAO_EXISTE" }))).body.error).toMatch(/origem/);
    expect(await prisma.sector.count({ where: { code: "EQUIPE_X" } })).toBe(0);
  });

  it("a partir de um modelo: catálogo de exemplo, formulário, textos, tags e equipe já prontos", async () => {
    const res = await create(identity("ALMOX", "ALM", { template: "material", memberIds: [USERS.tech.id], description: "Almoxarifado" }));
    expect(res.status).toBe(201);
    const sector = await prisma.sector.findUnique({ where: { code: "ALMOX" } });
    expect(sector.published).toBe(false);
    expect(sector.statuses.map((s) => s.key)).toContain("PRONTO");
    expect(sector.formFields.map((f) => f.key)).toEqual(["quantidade", "dataEntrega", "localEntrega", "responsavel", "contato", "observacoes"]);
    expect(sector.settings.catalogLabel).toBe("Materiais");
    expect(sector.settings.icon).toBe("Package");
    expect(sector.settings.formVersion).toBe(2);
    expect(await prisma.sectorRequestType.count({ where: { sectorCode: "ALMOX" } })).toBe(2);
    expect((await prisma.sectorTag.findMany({ where: { sectorCode: "ALMOX" } })).map((t) => t.label)).toEqual(["Urgente", "Recorrente"]);
    expect(await prisma.sectorMember.count({ where: { sectorCode: "ALMOX", userId: USERS.tech.id } })).toBe(1);

    // a equipe já vê o rascunho no menu (e quem pede, não)
    expect((await req().get("/api/auth/me").set(await authFor("tech"))).body.sectorMemberships.map((s) => s.code)).toContain("ALMOX");
    expect((await req().get("/api/sectors").set(await authFor("tech"))).body.find((s) => s.code === "ALMOX").published).toBe(false);
    expect((await req().get("/api/sectors").set(await authFor("user"))).body.some((s) => s.code === "ALMOX")).toBe(false);

    const view = await adminView("ALMOX");
    expect(view.readiness.ready).toBe(true);
    expect(view.readiness.items.find((i) => i.key === "manager").done).toBe(false);
    expect(view.totalRequests).toBe(0);
    expect((await req().post("/api/sectors/ALMOX/publish").set(await authFor("admin"))).status).toBe(200);
    expect((await req().post("/api/sectors/ALMOX/publish").set(await authFor("admin"))).body.error).toMatch(/já está publicado/);
    expect((await req().get("/api/sectors/ALMOX/config").set(await authFor("user"))).status).toBe(200);

    // sem pedidos ainda, pode voltar a rascunho
    expect((await req().post("/api/sectors/ALMOX/unpublish").set(await authFor("admin"))).status).toBe(200);
    expect((await req().get("/api/sectors/ALMOX/config").set(await authFor("user"))).status).toBe(404);
  });

  it("modelo com aprovação: itens já exigem aprovação simples e dupla", async () => {
    expect((await create(identity("LICENCAS", "LIC", { template: "approval" }))).status).toBe(201);
    const types = await prisma.sectorRequestType.findMany({ where: { sectorCode: "LICENCAS" }, orderBy: { sortOrder: "asc" } });
    expect(types.map((t) => [t.requiresApproval, t.dualApproval])).toEqual([[true, false], [true, true]]);
    // sem equipe, o rascunho não publica
    const refused = await req().post("/api/sectors/LICENCAS/publish").set(await authFor("admin"));
    expect(refused.body.missing).toEqual(["team"]);
  });

  it("copiando um módulo: fluxo, formulário (com as condições apontando para os itens novos), catálogo e tags", async () => {
    const src = await prisma.sector.findUnique({ where: { code: "ASCOM" } });
    const srcTypes = await prisma.sectorRequestType.findMany({ where: { sectorCode: "ASCOM", active: true, category: { active: true } } });
    await prisma.sectorTag.create({ data: { sectorCode: "ASCOM", label: "Evento grande", color: "#f97316" } });

    expect((await create(identity("COMUNICA2", "CM2", { copyFrom: "ascom" }))).status).toBe(201);
    const copy = await prisma.sector.findUnique({ where: { code: "COMUNICA2" } });
    expect(copy.statuses).toEqual(src.statuses);
    expect(copy.settings.catalogLabel).toBe("Materiais");
    expect(copy.settings.icon).toBe("Package");
    const copyTypes = await prisma.sectorRequestType.findMany({ where: { sectorCode: "COMUNICA2" } });
    expect(copyTypes.map((t) => t.name).sort()).toEqual(srcTypes.map((t) => t.name).sort());
    expect(copyTypes.every((t) => t.photo === null && t.defaultAssigneeId === null)).toBe(true);
    const ids = new Set(copyTypes.map((t) => t.id));
    const conditioned = copy.formFields.filter((f) => f.showWhen?.typeIds);
    expect(conditioned.length).toBeGreaterThan(0);
    expect(conditioned.every((f) => f.showWhen.typeIds.every((id) => ids.has(id)))).toBe(true);
    expect(copy.formFields.some((f) => f.archived)).toBe(false);
    expect((await prisma.sectorTag.findMany({ where: { sectorCode: "COMUNICA2" } })).map((t) => t.label)).toContain("Evento grande");
    // o original não muda
    expect((await prisma.sector.findUnique({ where: { code: "ASCOM" } })).formFields).toEqual(src.formFields);
  });

  it("exclusão: só o admin, só sem solicitações e sem lotados; leva catálogo, equipe, tags e lembretes", async () => {
    expect((await create(identity("DESCARTE", "DSC", { template: "material", memberIds: [USERS.tech.id] }))).status).toBe(201);
    await prisma.calendarReminder.create({ data: { title: "Reunião", date: new Date("2026-11-01T00:00:00Z"), sectorCode: "DESCARTE" } });
    await prisma.sectorCounter.create({ data: { sectorCode: "DESCARTE", date: new Date("2026-10-20T00:00:00Z"), count: 0 } });

    expect((await req().delete("/api/sectors/DESCARTE").set(await authFor("chefe"))).status).toBe(403);
    expect((await req().delete("/api/sectors/NAO_EXISTE").set(await authFor("admin"))).status).toBe(404);
    const res = await req().delete("/api/sectors/descarte").set(await authFor("admin"));
    expect(res.status).toBe(200);
    expect(await prisma.sector.count({ where: { code: "DESCARTE" } })).toBe(0);
    expect(await prisma.sectorRequestType.count({ where: { sectorCode: "DESCARTE" } })).toBe(0);
    expect(await prisma.sectorCategory.count({ where: { sectorCode: "DESCARTE" } })).toBe(0);
    expect(await prisma.sectorMember.count({ where: { sectorCode: "DESCARTE" } })).toBe(0);
    expect(await prisma.sectorTag.count({ where: { sectorCode: "DESCARTE" } })).toBe(0);
    expect(await prisma.calendarReminder.count({ where: { sectorCode: "DESCARTE" } })).toBe(0);
    expect(await prisma.sectorCounter.count({ where: { sectorCode: "DESCARTE" } })).toBe(0);
    const log = await prisma.auditLog.findFirst({ where: { action: "SECTOR_DELETE", targetId: "DESCARTE" } });
    expect(log.details).toMatch(/2 item\(ns\) do catálogo/);
    // código e prefixo ficam livres para reuso
    expect((await create(identity("DESCARTE", "DSC"))).status).toBe(201);
  });

  it("exclusão recusada: módulo com solicitações (desativar) ou com técnico lotado", async () => {
    expect((await req().delete("/api/sectors/JURIDICO").set(await authFor("admin"))).body.error).toMatch(/já recebeu .* solicitaç.*desative/);
    expect(await prisma.sector.count({ where: { code: "JURIDICO" } })).toBe(1);
    await prisma.user.update({ where: { id: USERS.tech.id }, data: { sector: "DESCARTE" } });
    try {
      expect((await req().delete("/api/sectors/DESCARTE").set(await authFor("admin"))).body.error).toMatch(/lotado/);
    } finally {
      await prisma.user.update({ where: { id: USERS.tech.id }, data: { sector: "GTI" } });
    }
    expect((await req().delete("/api/sectors/DESCARTE").set(await authFor("admin"))).status).toBe(200);
  });

  it("visão geral traz estado e pendências; o admin reordena os módulos", async () => {
    const overview = (await req().get("/api/sectors/admin/overview").set(await authFor("admin"))).body;
    const almox = overview.find((s) => s.code === "ALMOX");
    expect(almox.published).toBe(false);
    expect(almox.readiness).toEqual({ done: expect.any(Number), total: 7, ready: true });

    const codes = overview.map((s) => s.code).reverse();
    expect((await req().patch("/api/sectors/admin/reorder").set(await authFor("chefe")).send({ codes })).status).toBe(403);
    expect((await req().patch("/api/sectors/admin/reorder").set(await authFor("admin")).send({ codes: codes.slice(1) })).status).toBe(400);
    expect((await req().patch("/api/sectors/admin/reorder").set(await authFor("admin")).send({ codes })).status).toBe(200);
    const after = await prisma.sector.findMany({ orderBy: { sortOrder: "asc" }, select: { code: true } });
    expect(after.map((s) => s.code)).toEqual(codes);
  });
});

describe("Categorias e construtor de campos", () => {
  const admin = () => authFor("admin");
  const putForm = async (code, fields) => req().put(`/api/sectors/${code}/form`).set(await admin()).send({ fields });
  const openReq = async (role, code, typeId, fields) => req().post(`/api/sectors/${code}/requests`).set(await authFor(role))
    .field("data", JSON.stringify({ typeId, fields }));

  it("ASCOM antiga foi convertida: categoria, condições por subcategoria e destaques", async () => {
    const sector = await prisma.sector.findUnique({ where: { code: "ASCOM" } });
    expect(sector.settings.formVersion).toBe(2);
    const types = await prisma.sectorRequestType.findMany({ where: { sectorCode: "ASCOM" } });
    expect(types.every((t) => t.categoryId)).toBe(true);
    const qty = sector.formFields.find((f) => f.key === "quantidade");
    expect(qty.onlyIfType).toBeUndefined();
    expect(qty.showWhen.typeIds).toContain(bannerId);
    expect(qty.showWhen.typeIds).not.toContain(outroId);
    expect(sector.formFields.find((f) => f.key === "tipoOutro").showWhen.typeIds).toEqual([outroId]);
    expect(sector.formFields.find((f) => f.key === "secretaria").highlight).toBe(true);

    const list = (await req().get("/api/sectors/ASCOM/requests").set(await authFor("ascom"))).body;
    expect(list[0].highlights.map((h) => h.label)).toEqual(["Secretaria Executiva", "Setor / Departamento / Gerência"]);
    expect(list[0].categoryName).toBe("Materiais gráficos");
    const reports = (await req().get("/api/sectors/ASCOM/reports").set(await authFor("ascom"))).body;
    expect(reports.byField[0].items[0]).toEqual({ key: "SEDH", count: expect.any(Number) });
    expect(reports.byCategory[0].key).toBe("Materiais gráficos");
  });

  it("o construtor recusa definições inválidas", async () => {
    expect((await req().get("/api/sectors/JURIDICO/form").set(await authFor("user"))).status).toBe(403);
    const base = (await req().get("/api/sectors/JURIDICO/form").set(await admin())).body.fields;
    const bad = async (extra) => (await putForm("JURIDICO", [...base, extra])).body.error;
    expect(await bad({ key: "descricao", label: "Repetido", type: "text" })).toMatch(/repetido/);
    expect(await bad({ key: "tipo", label: "Tipo", type: "select", options: [] })).toMatch(/opção/);
    expect(await bad({ key: "prazo", label: "Prazo", type: "text", semantic: "deliveryDate" })).toMatch(/tipo/);
    expect(await bad({ key: "x", label: "X", type: "text", showWhen: { field: "naoExiste", values: ["a"] } })).toMatch(/condição/);
    expect(await bad({ key: "x", label: "X", type: "text", showWhen: { typeIds: [999999] } })).toMatch(/subcategoria/);
    expect(await bad({ key: "Maiuscula", label: "X", type: "text" })).toMatch(/identificador/);
  });

  it("condições por resposta, caixa de seleção e múltipla escolha valem na abertura", async () => {
    const res = await putForm("JURIDICO", [
      { key: "descricao", label: "Descreva o que você precisa", type: "textarea", required: true },
      { key: "urgencia", label: "Urgência", type: "select", options: ["Baixa", "Alta"], required: true, highlight: true },
      { key: "justificativa", label: "Justificativa da urgência", type: "text", required: true, showWhen: { field: "urgencia", values: ["Alta"] } },
      { key: "temas", label: "Temas", type: "multiselect", options: ["Contratos", "Licitações", "Pessoal"] },
      { key: "prazo", label: "Prazo desejado", type: "date", semantic: "deliveryDate" },
      { key: "ciente", label: "Li as orientações", type: "checkbox", required: true },
    ]);
    expect(res.status).toBe(200);
    const typeId = (await prisma.sectorRequestType.findFirst({ where: { sectorCode: "JURIDICO" } })).id;

    const missing = await openReq("user", "JURIDICO", typeId, { descricao: "x", urgencia: "Alta", ciente: true });
    expect(missing.status).toBe(400);
    expect(missing.body.fields.justificativa).toBeTruthy();
    const unchecked = await openReq("user", "JURIDICO", typeId, { descricao: "x", urgencia: "Baixa", ciente: false });
    expect(unchecked.body.fields.ciente).toBeTruthy();
    const badOption = await openReq("user", "JURIDICO", typeId, { descricao: "x", urgencia: "Baixa", ciente: true, temas: ["Outro"] });
    expect(badOption.body.fields.temas).toBeTruthy();

    const ok = await openReq("user", "JURIDICO", typeId, {
      descricao: "Parecer sobre contrato", urgencia: "Baixa", justificativa: "ignorada", ciente: true, temas: ["Pessoal", "Contratos"], prazo: todayPlus(5),
    });
    expect(ok.status).toBe(201);
    const saved = await prisma.sectorRequest.findUnique({ where: { id: ok.body.id } });
    expect(saved.formData.justificativa).toBeUndefined();
    expect(saved.formData.temas).toEqual(["Contratos", "Pessoal"]);
    expect(saved.formData.ciente).toBe(true);
    expect(saved.deliveryDate.toISOString().slice(0, 10)).toBe(todayPlus(5));
    const row = (await req().get("/api/sectors/JURIDICO/requests").set(await admin())).body.find((r) => r.id === ok.body.id);
    expect(row.highlights).toEqual([{ key: "urgencia", label: "Urgência", value: "Baixa" }]);
  });

  it("campo com respostas não muda de tipo e, removido, fica arquivado", async () => {
    const form = (await req().get("/api/sectors/JURIDICO/form").set(await admin())).body;
    expect(form.usage.urgencia).toBeGreaterThan(0);
    expect(form.usage.justificativa).toBe(0);
    const retyped = form.fields.map((f) => (f.key === "urgencia" ? { ...f, type: "text", options: undefined } : f));
    expect((await putForm("JURIDICO", retyped)).body.error).toMatch(/tipo não pode mudar/);

    const without = form.fields.filter((f) => !["temas", "justificativa"].includes(f.key));
    const res = await putForm("JURIDICO", without);
    expect(res.status).toBe(200);
    expect(res.body.archived).toEqual(["Temas"]);
    expect(res.body.fields.find((f) => f.key === "temas").archived).toBe(true);
    expect(res.body.fields.some((f) => f.key === "justificativa")).toBe(false);
  });

  it("subcategoria com campos próprios e orientações", async () => {
    const catId = await firstCategory("JURIDICO");
    const clash = await req().post("/api/sectors/JURIDICO/types").set(await admin())
      .send({ categoryId: catId, name: "Contrato", fields: [{ key: "urgencia", label: "Urgência", type: "text" }] });
    expect(clash.body.error).toMatch(/repetido/);
    const semantic = await req().post("/api/sectors/JURIDICO/types").set(await admin())
      .send({ categoryId: catId, name: "Contrato", fields: [{ key: "entrega", label: "Entrega", type: "date", semantic: "deliveryDate" }] });
    expect(semantic.body.error).toMatch(/campo especial/);

    const created = await req().post("/api/sectors/JURIDICO/types").set(await admin()).send({
      categoryId: catId, name: "Contrato", instructions: "Anexe a minuta.",
      fields: [{ key: "numeroContrato", label: "Número do contrato", type: "text", required: true }],
    });
    expect(created.status).toBe(201);
    const config = (await req().get("/api/sectors/JURIDICO/config").set(await authFor("user"))).body;
    const t = config.types.find((x) => x.id === created.body.id);
    expect(t.instructions).toBe("Anexe a minuta.");
    expect(t.fields[0].key).toBe("numeroContrato");

    const base = { descricao: "x", urgencia: "Baixa", ciente: true };
    expect((await openReq("user", "JURIDICO", created.body.id, base)).body.fields.numeroContrato).toBeTruthy();
    const ok = await openReq("user", "JURIDICO", created.body.id, { ...base, numeroContrato: "12/2026" });
    expect(ok.status).toBe(201);
    const detail = (await req().get(`/api/sectors/JURIDICO/requests/${ok.body.id}`).set(await authFor("user"))).body;
    expect(detail.formData.numeroContrato).toBe("12/2026");
    expect(detail.type.fields[0].label).toBe("Número do contrato");
  });

  it("categorias: criar, mover subcategoria, desativar e excluir", async () => {
    const created = await req().post("/api/sectors/JURIDICO/categories").set(await admin()).send({ name: "Contratos" });
    expect(created.status).toBe(201);
    expect((await req().post("/api/sectors/JURIDICO/categories").set(await authFor("user")).send({ name: "Xx" })).status).toBe(403);
    const contrato = await prisma.sectorRequestType.findFirst({ where: { sectorCode: "JURIDICO", name: "Contrato" } });
    expect((await req().patch(`/api/sectors/JURIDICO/types/${contrato.id}`).set(await admin()).send({ categoryId: created.body.id })).status).toBe(200);
    expect((await req().patch(`/api/sectors/JURIDICO/types/${contrato.id}`).set(await admin()).send({ categoryId: 999999 })).status).toBe(400);

    // categoria desativada esconde as subcategorias de quem abre
    await req().patch(`/api/sectors/JURIDICO/categories/${created.body.id}`).set(await admin()).send({ active: false });
    const config = (await req().get("/api/sectors/JURIDICO/config").set(await authFor("user"))).body;
    expect(config.categories.some((c) => c.id === created.body.id)).toBe(false);
    expect(config.types.some((t) => t.id === contrato.id)).toBe(false);
    expect((await openReq("user", "JURIDICO", contrato.id, { descricao: "x", urgencia: "Baixa", ciente: true, numeroContrato: "1" })).status).toBe(400);

    expect((await req().delete(`/api/sectors/JURIDICO/categories/${created.body.id}`).set(await admin())).body.error).toMatch(/subcategorias/);
    const empty = await req().post("/api/sectors/JURIDICO/categories").set(await admin()).send({ name: "Vazia" });
    const del = await req().delete(`/api/sectors/JURIDICO/categories/${empty.body.id}`).set(await admin());
    expect(del.body).toEqual({ ok: true, deactivated: false });
  });

  it("excluir uma subcategoria tira ela das condições dos campos gerais", async () => {
    const catId = await firstCategory("JURIDICO");
    const temp = await req().post("/api/sectors/JURIDICO/types").set(await admin()).send({ categoryId: catId, name: "Temporária" });
    const form = (await req().get("/api/sectors/JURIDICO/form").set(await admin())).body.fields;
    await putForm("JURIDICO", [...form, { key: "soTemp", label: "Só da temporária", type: "text", showWhen: { typeIds: [temp.body.id] } }]);
    await req().delete(`/api/sectors/JURIDICO/types/${temp.body.id}`).set(await admin());
    const after = (await req().get("/api/sectors/JURIDICO/form").set(await admin())).body.fields;
    expect(after.find((f) => f.key === "soTemp").archived).toBe(true);
  });
});

describe("SLA, prioridade, responsável padrão, tags e pendências", () => {
  const admin = () => authFor("admin");
  const answers = { descricao: "Parecer", urgencia: "Baixa", ciente: true };
  let parecerId;
  let requestId;
  const path = (sub = "") => `/api/sectors/JURIDICO/requests/${requestId}${sub}`;

  beforeAll(async () => {
    parecerId = (await prisma.sectorRequestType.findFirst({ where: { sectorCode: "JURIDICO", name: "Parecer" } })).id;
    await req().patch("/api/sectors/JURIDICO").set(await admin()).send({ settings: { features: { reports: true } } });
  });

  it("a subcategoria define SLA, prioridade e responsável padrão (da equipe)", async () => {
    const bad = await req().patch(`/api/sectors/JURIDICO/types/${parecerId}`).set(await admin()).send({ defaultAssigneeId: USERS.user.id });
    expect(bad.body.error).toMatch(/equipe/);
    expect((await req().patch(`/api/sectors/JURIDICO/types/${parecerId}`).set(await admin()).send({ priority: "MAXIMA" })).status).toBe(400);
    const ok = await req().patch(`/api/sectors/JURIDICO/types/${parecerId}`).set(await admin()).send({ slaHours: 4, priority: "HIGH", defaultAssigneeId: USERS.tech.id });
    expect(ok.status).toBe(200);
  });

  it("a solicitação nasce com prioridade, limite do SLA e responsável", async () => {
    const before = Date.now();
    const res = await req().post("/api/sectors/JURIDICO/requests").set(await authFor("user")).field("data", JSON.stringify({ typeId: parecerId, fields: answers }));
    expect(res.status).toBe(201);
    requestId = res.body.id;
    const saved = await prisma.sectorRequest.findUnique({ where: { id: requestId } });
    expect(saved.priority).toBe("HIGH");
    expect(saved.assignedToId).toBe(USERS.tech.id);
    const hours = (saved.dueAt.getTime() - before) / 3600000;
    expect(hours).toBeGreaterThan(3.99);
    expect(hours).toBeLessThan(4.01);
  });

  it("só a equipe muda a prioridade", async () => {
    expect((await req().patch(path("/priority")).set(await authFor("user")).send({ priority: "LOW" })).status).toBe(403);
    expect((await req().patch(path("/priority")).set(await authFor("tech")).send({ priority: "XX" })).status).toBe(400);
    expect((await req().patch(path("/priority")).set(await authFor("tech")).send({ priority: "URGENT" })).status).toBe(200);
    const list = (await req().get("/api/sectors/JURIDICO/requests?priority=URGENT").set(await authFor("tech"))).body;
    expect(list.map((r) => r.id)).toContain(requestId);
  });

  it("tags: o gestor cria, a equipe aplica, quem pediu não vê", async () => {
    expect((await req().post("/api/sectors/JURIDICO/tags").set(await authFor("tech")).send({ label: "X" })).status).toBe(403);
    expect((await req().post("/api/sectors/JURIDICO/tags").set(await admin()).send({ label: "Prazo legal", color: "azul" })).status).toBe(400);
    const tag = await req().post("/api/sectors/JURIDICO/tags").set(await admin()).send({ label: "Prazo legal", color: "#dc2626" });
    expect(tag.status).toBe(201);

    expect((await req().put(path("/tags")).set(await authFor("user")).send({ tagIds: [tag.body.id] })).status).toBe(403);
    expect((await req().put(path("/tags")).set(await authFor("tech")).send({ tagIds: [999999] })).status).toBe(400);
    expect((await req().put(path("/tags")).set(await authFor("tech")).send({ tagIds: [tag.body.id] })).status).toBe(200);

    const staffList = (await req().get(`/api/sectors/JURIDICO/requests?tagId=${tag.body.id}`).set(await authFor("tech"))).body;
    expect(staffList).toHaveLength(1);
    expect(staffList[0].tags).toEqual([{ id: tag.body.id, label: "Prazo legal", color: "#dc2626" }]);
    const mine = (await req().get("/api/sectors/JURIDICO/requests").set(await authFor("user"))).body.find((r) => r.id === requestId);
    expect(mine.tags).toEqual([]);
    expect((await req().get("/api/sectors/JURIDICO/config").set(await authFor("user"))).body.tags).toEqual([]);

    // tag já usada só é desativada
    expect((await req().delete(`/api/sectors/JURIDICO/tags/${tag.body.id}`).set(await admin())).body.deactivated).toBe(true);
  });

  it("pendências não são mais criadas na solicitação", async () => {
    expect((await req().post(path("/flags")).set(await authFor("tech")).send({ label: "Aguardando documento" })).status).toBe(404);
    expect(await prisma.sectorRequestFlag.count()).toBe(0);
  });

  it("SLA estourado aparece no filtro e nos relatórios", async () => {
    await prisma.sectorRequest.update({ where: { id: requestId }, data: { dueAt: new Date(Date.now() - 3600000) } });
    const overdue = (await req().get("/api/sectors/JURIDICO/requests?sla=overdue").set(await authFor("tech"))).body;
    expect(overdue.map((r) => r.id)).toEqual([requestId]);
    const reports = (await req().get("/api/sectors/JURIDICO/reports").set(await authFor("tech"))).body;
    expect(reports.totals.slaBreached).toBe(1);
    expect(reports.byPriority.find((p) => p.key === "URGENT").count).toBe(1);
    expect(reports.byTag[0].key).toBe("Prazo legal");
  });

  it("relatórios por setor e por solicitante, mapa de calor e busca por nome", async () => {
    const reports = (await req().get("/api/sectors/JURIDICO/reports").set(await authFor("tech"))).body;
    const total = reports.totals.requested;
    expect(reports.byRequester.reduce((n, x) => n + x.count, 0)).toBe(total);
    expect(reports.byDepartment.reduce((n, x) => n + x.count, 0)).toBe(total);
    expect(reports.heatmap).toHaveLength(7);
    expect(reports.heatmap.every((row) => row.length === 24)).toBe(true);
    expect(reports.heatmap.flat().reduce((a, b) => a + b, 0)).toBe(total);
    expect(reports.matches).toBeNull();

    const name = reports.byRequester[0].key;
    // sem acento e em minúsculas também acha
    const term = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().slice(0, 5);
    const found = (await req().get("/api/sectors/JURIDICO/reports").query({ q: term }).set(await authFor("tech"))).body;
    expect(found.totals.requested).toBeGreaterThan(0);
    expect(found.matches.every((m) => m.requesterName === name || (m.assignee ?? "").toLowerCase().includes(term))).toBe(true);
    const none = (await req().get("/api/sectors/JURIDICO/reports").query({ q: "zzz-ninguem" }).set(await authFor("tech"))).body;
    expect(none.totals.requested).toBe(0);
    expect(none.matches).toEqual([]);
  });

  it("a tela de configuração salva de volta o que recebeu (sem chaves internas)", async () => {
    const loaded = (await req().get("/api/sectors/ASCOM/admin").set(await admin())).body;
    expect(loaded.settings.formVersion).toBeUndefined();
    const { flagPresets, ...settings } = loaded.settings;
    const res = await req().patch("/api/sectors/ASCOM").set(await admin()).send({ name: loaded.name, description: loaded.description, settings });
    expect(res.status).toBe(200);
    expect((await prisma.sector.findUnique({ where: { code: "ASCOM" } })).settings.formVersion).toBe(2);
  });

  it("pendências prontas ficam na configuração do módulo", async () => {
    const res = await req().patch("/api/sectors/JURIDICO").set(await admin()).send({ settings: { flagPresets: ["Aguardando documento", "Aguardando assinatura"] } });
    expect(res.status).toBe(200);
    expect((await req().get("/api/sectors/JURIDICO/config").set(await authFor("tech"))).body.settings.flagPresets).toHaveLength(2);
  });
});

describe("Aprovação do chefe (simples e dupla) e notificações", () => {
  const admin = () => authFor("admin");
  const answers = { descricao: "Parecer", urgencia: "Baixa", ciente: true };
  let parecerId;
  const open = async (role = "user") => (await req().post("/api/sectors/JURIDICO/requests").set(await authFor(role))
    .field("data", JSON.stringify({ typeId: parecerId, fields: answers }))).body;
  const decide = async (role, id, decision, note) => req().post(`/api/sectors/JURIDICO/requests/${id}/approval`).set(await authFor(role)).send({ decision, note });
  const detail = async (role, id) => req().get(`/api/sectors/JURIDICO/requests/${id}`).set(await authFor(role));
  const setType = async (data) => req().patch(`/api/sectors/JURIDICO/types/${parecerId}`).set(await admin()).send(data);

  beforeAll(async () => {
    parecerId = (await prisma.sectorRequestType.findFirst({ where: { sectorCode: "JURIDICO", name: "Parecer" } })).id;
    // "chefe" chefia o departamento de "user"; o JURIDICO é de outro departamento, sem chefe → gestor = admin
    await prisma.departmentChief.create({ data: { userId: USERS.chefe.id, departmentId: dept.id } });
  });
  afterAll(async () => {
    await prisma.departmentChief.deleteMany({ where: { userId: USERS.chefe.id, departmentId: dept.id } });
    await setType({ requiresApproval: false });
  });

  it("aprovação simples: a equipe espera, o chefe de quem pede decide", async () => {
    expect((await setType({ requiresApproval: true, dualApproval: false })).status).toBe(200);
    const notifiedBefore = await prisma.notification.count({ where: { userId: USERS.tech.id, type: "new_ticket" } });
    const created = await open();
    expect(created.approvalStatus).toBe("PENDING");

    // equipe não move nem é avisada ainda; o chefe é
    const staffView = (await detail("tech", created.id)).body;
    expect(staffView.transitions).toEqual([]);
    expect(staffView.approvals[0]).toMatchObject({ stage: 1, status: "PENDING", current: true });
    expect((await req().post(`/api/sectors/JURIDICO/requests/${created.id}/transition`).set(await authFor("tech")).send({ to: "EM_ANDAMENTO" })).body.error).toMatch(/aguarda aprovação/);
    expect(await prisma.notification.count({ where: { userId: USERS.tech.id, type: "new_ticket" } })).toBe(notifiedBefore);
    expect(await prisma.notification.count({ where: { userId: USERS.chefe.id, type: "approval", href: { contains: `/${created.id}` } } })).toBe(1);

    // o chefe abre (só para ler e decidir), está na caixa dele; estranho não
    const chefView = await detail("chefe", created.id);
    expect(chefView.status).toBe(200);
    expect(chefView.body.can.approve).toBe(true);
    expect((await detail("other", created.id)).status).toBe(404);
    expect((await req().get("/api/sectors/approvals/pending").set(await authFor("chefe"))).body.map((a) => a.request.id)).toContain(created.id);
    expect((await decide("tech", created.id, "APPROVE")).status).toBe(403);

    expect((await decide("chefe", created.id, "APPROVE")).body.approvalStatus).toBe("APPROVED");
    expect((await detail("tech", created.id)).body.transitions.length).toBeGreaterThan(0);
    expect(await prisma.notification.count({ where: { userId: USERS.tech.id, href: { contains: `/${created.id}` } } })).toBeGreaterThan(0);
    expect((await req().get("/api/sectors/approvals/pending").set(await authFor("chefe"))).body.map((a) => a.request.id)).not.toContain(created.id);
  });

  it("reprovada: exige motivo e encerra a solicitação", async () => {
    const created = await open();
    expect((await decide("chefe", created.id, "REJECT")).status).toBe(400);
    expect((await decide("chefe", created.id, "REJECT", "Fora do escopo")).body.approvalStatus).toBe("REJECTED");
    const view = (await detail("user", created.id)).body;
    expect(view.status).toBe("CANCELADO");
    expect(view.cancelNote).toBe("Fora do escopo");
    expect(view.transitions).toEqual([]);
    expect(await prisma.notification.count({ where: { userId: USERS.user.id, title: { contains: "reprovada" } } })).toBe(1);
  });

  it("aprovação dupla: chefe de quem pede e depois o gestor do módulo", async () => {
    await setType({ dualApproval: true });
    const created = await open();
    expect((await decide("chefe", created.id, "APPROVE")).body.approvalStatus).toBe("PENDING");
    expect((await decide("chefe", created.id, "APPROVE")).status).toBe(403);
    expect((await req().get("/api/sectors/approvals/pending").set(await admin())).body.find((a) => a.request.id === created.id).stage).toBe(2);
    expect((await decide("admin", created.id, "APPROVE")).body.approvalStatus).toBe("APPROVED");
  });

  it("quem pede e já é o aprovador da etapa aprova sozinho; departamento sem chefe pula a etapa", async () => {
    const byChief = await open("chefe");
    const view = (await detail("chefe", byChief.id)).body;
    expect(view.approvals[0].status).toBe("APPROVED");
    expect(view.approvalStatus).toBe("PENDING"); // falta o gestor (dupla)

    await setType({ dualApproval: false });
    const lonely = await prisma.department.create({ data: { name: "Sem Chefe", active: true } });
    await prisma.user.update({ where: { id: USERS.other.id }, data: { departmentId: lonely.id } });
    const noChief = await open("other");
    expect(noChief.approvalStatus).toBe("APPROVED");
    await prisma.user.update({ where: { id: USERS.other.id }, data: { departmentId: dept.id } });
  });

  it("quem pediu ainda pode cancelar enquanto aguarda; a aprovação sai da caixa do chefe", async () => {
    const created = await open();
    const view = (await detail("user", created.id)).body;
    expect(view.transitions.map((t) => t.to)).toEqual(["CANCELADO"]);
    expect((await req().post(`/api/sectors/JURIDICO/requests/${created.id}/transition`).set(await authFor("user")).send({ to: "CANCELADO", note: "Desisti" })).status).toBe(200);
    expect((await prisma.sectorRequest.findUnique({ where: { id: created.id } })).approvalStatus).toBe("CANCELED");
    expect((await req().get("/api/sectors/approvals/pending").set(await authFor("chefe"))).body.map((a) => a.request.id)).not.toContain(created.id);
  });
});

describe("Campos de anexo: imagens, documentos e todos os arquivos", () => {
  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("resto-do-png")]);
  const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("resto-do-jpeg")]);
  const PDF = Buffer.from("%PDF-1.4\n%resto do pdf");
  const XLSX = Buffer.from("PK\x03\x04planilha");
  let typeId;

  const open = async (files, role = "user") => {
    let r = req().post("/api/sectors/ANEXOS/requests").set(await authFor(role))
      .field("data", JSON.stringify({ typeId, fields: { descricao: "Pedido com anexos" } }));
    for (const [name, buf, filename] of files) r = r.attach(name, buf, filename);
    return r;
  };

  beforeAll(async () => {
    const admin = await authFor("admin");
    const created = await req().post("/api/sectors").set(admin).send({ code: "anexos", name: "Anexos", prefix: "anx" });
    expect(created.status).toBe(201);
    const form = await req().put("/api/sectors/ANEXOS/form").set(admin).send({
      fields: [
        { key: "descricao", label: "Descrição", type: "textarea", required: true },
        { key: "fotos", label: "Fotos", type: "images", maxFiles: 2 },
        { key: "docs", label: "Documentos", type: "documents" },
        { key: "outros", label: "Outros", type: "files" },
      ],
    });
    expect(form.status).toBe(200);
    expect(form.body.fields.find((f) => f.key === "fotos")).toMatchObject({ type: "images", maxFiles: 2 });
    expect(form.body.fields.find((f) => f.key === "docs").maxFiles).toBe(10);
    const type = await req().post("/api/sectors/ANEXOS/types").set(admin).send({ categoryId: await firstCategory("ANEXOS"), name: "Pedido" });
    typeId = type.body.id;
    // módulo novo nasce rascunho: com item e equipe, publica para receber pedidos
    expect((await req().post("/api/sectors/ANEXOS/members").set(admin).send({ userId: USERS.tech.id })).status).toBe(201);
    expect((await req().post("/api/sectors/ANEXOS/publish").set(admin)).status).toBe(200);
  });

  it("o construtor valida o limite de arquivos dos tipos novos", async () => {
    const admin = await authFor("admin");
    const base = (await req().get("/api/sectors/ANEXOS/form").set(admin)).body.fields;
    const res = await req().put("/api/sectors/ANEXOS/form").set(admin).send({ fields: [...base, { key: "mais", label: "Mais", type: "documents", maxFiles: 11 }] });
    expect(res.body.error).toMatch(/de 1 a 10 arquivos/);
    const highlight = await req().put("/api/sectors/ANEXOS/form").set(admin).send({ fields: [...base, { key: "mais", label: "Mais", type: "images", highlight: true }] });
    expect(highlight.body.error).toMatch(/destacado/);
  });

  it("campo de imagens recusa documento; campo de documentos recusa imagem", async () => {
    const pdfInImages = await open([["fotos", PDF, "contrato.pdf"]]);
    expect(pdfInImages.status).toBe(400);
    expect(pdfInImages.body.error).toMatch(/"Fotos" aceita só imagens/);
    expect(pdfInImages.body.fields.fotos).toBeTruthy();
    const svgInImages = await open([["fotos", Buffer.from("<svg/>"), "logo.svg"]]);
    expect(svgInImages.status).toBe(400);
    const jpgInDocs = await open([["docs", JPG, "foto.jpg"]]);
    expect(jpgInDocs.status).toBe(400);
    expect(jpgInDocs.body.fields.docs).toMatch(/aceita só documentos/);
  });

  it("cada campo aceita o seu grupo, e o campo geral aceita tudo", async () => {
    const res = await open([
      ["fotos", PNG, "foto.png"], ["docs", PDF, "oficio.pdf"], ["docs", XLSX, "planilha.xlsx"],
      ["outros", Buffer.from("8BPS"), "arte.psd"], ["outros", JPG, "foto.jpg"],
    ]);
    expect(res.status).toBe(201);
    const files = await prisma.sectorRequestFile.findMany({ where: { requestId: res.body.id }, orderBy: { id: "asc" } });
    expect(files.map((f) => f.kind)).toEqual(["fotos", "docs", "docs", "outros", "outros"]);
  });

  it("o limite de arquivos do campo vale no servidor", async () => {
    const res = await open([["fotos", PNG, "a.png"], ["fotos", PNG, "b.png"], ["fotos", PNG, "c.png"]]);
    expect(res.status).toBe(400);
    expect(res.body.fields.fotos).toMatch(/Máximo de 2/);
  });

  it("conteúdo precisa bater com o formato de quem abre no navegador", async () => {
    const html = await open([["fotos", Buffer.from("<html><script>alert(1)</script></html>"), "foto.png"]]);
    expect(html.status).toBe(400);
    expect(html.body.error).toMatch(/não corresponde/);
    const fakePdf = await open([["docs", Buffer.from("<html></html>"), "oficio.pdf"]]);
    expect(fakePdf.status).toBe(400);
    // .jpg que na verdade é PNG: aceito, guardado e servido como PNG
    const renamed = await open([["fotos", PNG, "foto.jpg"]]);
    expect(renamed.status).toBe(201);
    const [file] = await prisma.sectorRequestFile.findMany({ where: { requestId: renamed.body.id } });
    expect(file.filename).toMatch(/\.png$/);
    expect(file.mime).toBe("image/png");
    const download = await req().get(`/api/sectors/ANEXOS/requests/${renamed.body.id}/files/${file.id}`).set(await authFor("user"));
    expect(download.headers["content-type"]).toMatch(/^image\/png/);
    expect(download.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("extensões que coincidem com nomes do protótipo não passam", async () => {
    for (const name of ["x.constructor", "x.__proto__", "x.tostring", "x.hasownproperty"]) {
      expect((await open([["outros", Buffer.from("x"), name]])).status).toBe(400);
    }
    const proto = await open([["__proto__", PNG, "foto.png"]]);
    expect(proto.status).toBe(400);
    expect(proto.body.error).toMatch(/Campo de arquivo inválido/);
  });

  it("campo de anexo com respostas não troca de tipo, nem entre os tipos de anexo", async () => {
    const admin = await authFor("admin");
    const form = (await req().get("/api/sectors/ANEXOS/form").set(admin)).body;
    expect(form.usage.fotos).toBeGreaterThan(0);
    const retyped = form.fields.map((f) => (f.key === "fotos" ? { ...f, type: "files" } : f));
    expect((await req().put("/api/sectors/ANEXOS/form").set(admin).send({ fields: retyped })).body.error).toMatch(/tipo não pode mudar/);
  });

  it("a conversa aceita imagens e vários documentos numa mensagem", async () => {
    const created = await open([]);
    const url = `/api/sectors/ANEXOS/requests/${created.body.id}/messages`;
    const sent = await req().post(url).set(await authFor("user")).field("content", "Seguem os documentos")
      .attach("files", PNG, "print.png").attach("files", PDF, "oficio.pdf").attach("files", XLSX, "planilha.xlsx");
    expect(sent.status).toBe(201);
    expect(sent.body.files.map((f) => f.originalName)).toEqual(["print.png", "oficio.pdf", "planilha.xlsx"]);

    // só anexo, sem texto
    const onlyFile = await req().post(url).set(await authFor("user")).attach("files", PDF, "outro.pdf");
    expect(onlyFile.status).toBe(201);
    expect(onlyFile.body.content).toBe("");
    expect((await req().post(url).set(await authFor("user")).send({ content: "" })).status).toBe(400);
    expect((await req().post(url).set(await authFor("user")).attach("files", Buffer.from("<html></html>"), "foto.png")).status).toBe(400);

    const list = (await req().get(url).set(await authFor("user"))).body;
    expect(list.map((m) => m.files.length)).toEqual([3, 1]);
    // o anexo abre pelo mesmo endereço dos arquivos da solicitação, e aparece na lista de arquivos
    const fileId = list[0].files[1].id;
    expect((await req().get(`/api/sectors/ANEXOS/requests/${created.body.id}/files/${fileId}`).set(await authFor("user"))).status).toBe(200);
    expect((await req().get(`/api/sectors/ANEXOS/requests/${created.body.id}/files/${fileId}`).set(await authFor("other"))).status).toBe(404);
    const detail = (await req().get(`/api/sectors/ANEXOS/requests/${created.body.id}`).set(await authFor("user"))).body;
    expect(detail.files.filter((f) => f.kind === "CONVERSA")).toHaveLength(4);
  });

  it("comentários internos: a equipe comenta com imagens e documentos; quem pediu não vê nem baixa", async () => {
    const created = await open([]);
    const base = `/api/sectors/ANEXOS/requests/${created.body.id}`;
    const tech = await authFor("tech");
    const sent = await req().post(`${base}/comments`).set(tech).field("content", "Conferir com o jurídico")
      .attach("files", PNG, "print.png").attach("files", PDF, "parecer.pdf");
    expect(sent.status).toBe(201);
    expect(sent.body.files.map((f) => f.originalName)).toEqual(["print.png", "parecer.pdf"]);
    expect((await req().post(`${base}/comments`).set(tech).send({ content: "Só texto" })).status).toBe(201);
    expect((await req().post(`${base}/comments`).set(tech).send({ content: "" })).status).toBe(400);

    const list = (await req().get(`${base}/comments`).set(tech)).body;
    expect(list.map((c) => c.content)).toEqual(["Conferir com o jurídico", "Só texto"]);
    expect(list[0].author.id).toBe(USERS.tech.id);

    // quem pediu: não lista, não comenta, não vê os anexos nem pelo endereço do arquivo
    const user = await authFor("user");
    expect((await req().get(`${base}/comments`).set(user)).status).toBe(404);
    expect((await req().post(`${base}/comments`).set(user).send({ content: "oi" })).status).toBe(404);
    const fileId = list[0].files[1].id;
    expect((await req().get(`${base}/files/${fileId}`).set(user)).status).toBe(404);
    expect((await req().get(`${base}/files/${fileId}`).set(tech)).status).toBe(200);
    const asUser = (await req().get(base).set(user)).body;
    expect(asUser.files.some((f) => f.kind === "COMENTARIO")).toBe(false);
    expect(asUser.can.comments).toBe(false);
    const asTech = (await req().get(base).set(tech)).body;
    expect(asTech.files.filter((f) => f.kind === "COMENTARIO")).toHaveLength(2);
    expect(asTech.can).toMatchObject({ comments: true, comment: true });

    // supervisão (ADMIN fora da equipe) lê, mas não comenta
    const admin = await authFor("admin");
    expect((await req().get(`${base}/comments`).set(admin)).status).toBe(200);
    expect((await req().post(`${base}/comments`).set(admin).send({ content: "x" })).status).toBe(403);
  });

  it("a lista traz a data e hora da última movimentação (mudança de status)", async () => {
    const created = await open([]);
    const tech = await authFor("tech");
    const row = async () => (await req().get("/api/sectors/ANEXOS/requests").set(tech)).body.find((r) => r.id === created.body.id);
    const first = await row();
    expect(new Date(first.movedAt).getTime()).toBeGreaterThanOrEqual(new Date(first.createdAt).getTime() - 1000);

    const detail = (await req().get(`/api/sectors/ANEXOS/requests/${created.body.id}`).set(tech)).body;
    const next = detail.transitions.find((t) => !t.final);
    await new Promise((r) => setTimeout(r, 1100));
    expect((await req().post(`/api/sectors/ANEXOS/requests/${created.body.id}/transition`).set(tech).send({ to: next.to })).status).toBe(200);
    const moved = await row();
    expect(new Date(moved.movedAt).getTime()).toBeGreaterThan(new Date(first.movedAt).getTime());
    // mudar prioridade não é movimentação
    await req().patch(`/api/sectors/ANEXOS/requests/${created.body.id}/priority`).set(tech).send({ priority: "HIGH" });
    expect((await row()).movedAt).toBe(moved.movedAt);
  });

  it("cartões e relatórios trazem o setor de quem pediu (e a busca acha por ele)", async () => {
    const created = await open([]);
    const tech = await authFor("tech");
    const row = (await req().get("/api/sectors/ANEXOS/requests").set(tech)).body.find((r) => r.id === created.body.id);
    expect(row.requesterDept).toBe(dept.name);
    const detail = (await req().get(`/api/sectors/ANEXOS/requests/${created.body.id}`).set(tech)).body;
    expect(detail.requester).toMatchObject({ department: dept.name });
    expect(detail.requester).toHaveProperty("telefone");

    const term = dept.name.toLowerCase();
    const found = (await req().get("/api/sectors/ANEXOS/reports").query({ q: term }).set(tech)).body;
    expect(found.matches.map((m) => m.id)).toContain(created.body.id);
    expect(found.matches.every((m) => m.department === dept.name)).toBe(true);
    const panel = (await req().get("/api/sectors/ANEXOS/requests").query({ q: dept.name }).set(tech)).body;
    expect(panel.map((r) => r.id)).toContain(created.body.id);
  });

  it("excluir solicitação: ADMIN e gestor apagam de vez (com anexos e auditoria); equipe e quem pediu não", async () => {
    const created = await open([["fotos", PNG, "foto.png"]]);
    const id = created.body.id;
    const base = `/api/sectors/ANEXOS/requests/${id}`;
    expect((await req().post(`${base}/comments`).set(await authFor("tech")).send({ content: "nota" })).status).toBe(201);
    const number = (await prisma.sectorRequest.findUnique({ where: { id } })).number;

    // com o módulo ligado a um departamento, a equipe deixa de ser gestora
    await prisma.sector.update({ where: { code: "ANEXOS" }, data: { departmentId: dept.id } });
    try {
      expect((await req().get(base).set(await authFor("tech"))).body.can.delete).toBe(false);
      expect((await req().delete(base).set(await authFor("tech"))).status).toBe(403);
      expect((await req().delete(base).set(await authFor("user"))).status).toBe(403);
      expect((await req().get(base).set(await authFor("admin"))).body.can.delete).toBe(true);

      const del = await req().delete(base).set(await authFor("admin")).send({ reason: "Pedido duplicado" });
      expect(del.status).toBe(200);
    } finally {
      await prisma.sector.update({ where: { code: "ANEXOS" }, data: { departmentId: null } });
    }
    expect(await prisma.sectorRequest.findUnique({ where: { id } })).toBeNull();
    expect(await prisma.sectorRequestFile.count({ where: { requestId: id } })).toBe(0);
    expect(await prisma.sectorRequestComment.count({ where: { requestId: id } })).toBe(0);
    expect(fs.existsSync(path.join(REQUEST_FILES_DIR, String(id)))).toBe(false);
    const log = await prisma.auditLog.findFirst({ where: { action: "SECTOR_REQUEST_DELETE", targetId: String(id) } });
    expect(log?.details).toMatch(new RegExp(`${number}.*Pedido duplicado`));
    expect((await req().get(base).set(await authFor("admin"))).status).toBe(404);
    expect((await req().delete(base).set(await authFor("admin"))).status).toBe(404);
  });

  it("anexos da conversa continuam aceitando qualquer formato permitido", async () => {
    const created = await open([]);
    const res = await req().post(`/api/sectors/ANEXOS/requests/${created.body.id}/files`).set(await authFor("user"))
      .attach("files", Buffer.from("8BPS"), "arte.psd").attach("files", PDF, "oficio.pdf");
    expect(res.status).toBe(201);
    const fake = await req().post(`/api/sectors/ANEXOS/requests/${created.body.id}/files`).set(await authFor("user"))
      .attach("files", Buffer.from("<html></html>"), "foto.png");
    expect(fake.status).toBe(400);
  });
});
