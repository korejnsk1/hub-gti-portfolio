import { describe, it, expect, beforeAll } from "vitest";
import supertest from "supertest";
import { getApp, authFor } from "./helpers.js";
import { syncSectors } from "../src/sectors/index.js";
import { prisma } from "../src/config/prisma.js";
import { USERS } from "./setup.js";

const req = () => supertest(getApp());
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
    const res = await submit("user", bannerId, validFields(), [["referencias", Buffer.from("fakepng"), "ref.png"]]);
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

  it("admin supervisiona: lê, mas não age", async () => {
    const headers = await authFor("admin");
    expect((await req().get(`/api/sectors/ASCOM/requests/${reqId}`).set(headers)).status).toBe(200);
    expect((await req().post(`/api/sectors/ASCOM/requests/${reqId}/transition`).set(headers).send({ to: "EM_CRIACAO" })).status).toBe(404);
    expect((await req().post(`/api/sectors/ASCOM/requests/${reqId}/messages`).set(headers).send({ content: "oi" })).status).toBe(404);
    expect((await req().post("/api/sectors/ASCOM/types").set(headers).send({ name: "X" })).status).toBe(403);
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
    const created = await req().post("/api/sectors/ASCOM/types").set(staff).send({ name: "Totem", specs: "1,80 m", requiresQuantity: true });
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
    await prisma.user.update({ where: { id: USERS.ascom2.id }, data: { role: "TECHNICIAN", sector: "ASCOM" } });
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

  it("só a equipe do setor edita (admin da GTI e demais não)", async () => {
    const flow = (await getFlow("ascom")).body.statuses;
    expect((await putFlow("admin", flow)).status).toBe(403);
    expect((await putFlow("user", flow)).status).toBe(403);
    expect((await req().post("/api/sectors/ASCOM/flow/reset").set(await authFor("admin"))).status).toBe(403);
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
    expect((await putFlow("ascom", noDone)).body.errors.join(" ")).toMatch(/entrega/);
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
