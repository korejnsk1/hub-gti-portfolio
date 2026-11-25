import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import { prisma } from "../src/config/prisma.js";
import { authFor, getApp } from "./helpers.js";
import { USERS, category, dept, subcategory } from "./setup.js";
import { checkSla } from "../src/jobs/slaJob.js";
import { SLA_POLICY_KEY } from "../src/utils/sla.js";
import { DEFAULT_SLA_POLICY } from "../src/utils/slaCore.js";
import { buildChatMessage, buildSlaDigest, discordIdle, discordSla, escapeMd, snippetOf } from "../src/utils/discord.js";

const req = () => supertest(getApp());
const NSS = "111111111111111111";
const NIR = "222222222222222222";
const TOKEN = "token-de-teste";

// Discord falso: guarda as chamadas e responde o que `reply` mandar (padrão: sucesso)
let calls = [];
let reply = null;
const json = (status, body) => new Response(status === 204 ? null : JSON.stringify(body), { status });

beforeAll(() => {
  vi.stubGlobal("fetch", async (url, opts) => {
    const call = { method: opts.method, path: url.replace("https://discord.com/api/v10", ""), auth: opts.headers.Authorization, body: opts.body ? JSON.parse(opts.body) : null };
    calls.push(call);
    const custom = reply?.(call, calls.length);
    if (custom) return custom;
    if (call.path === "/users/@me") return json(200, { username: "HubBot" });
    if (call.method === "GET") return json(200, { name: "avisos-nss" });
    return json(200, { id: `msg-${calls.length}` });
  });
});
afterAll(() => vi.unstubAllGlobals());

const setFlag = (key, value) => prisma.configFlag.upsert({ where: { key }, update: { value }, create: { key, value } });

async function setup(over = {}) {
  await setFlag("DISCORD_ENABLED", String(over.enabled ?? true));
  await setFlag("DISCORD_TOKEN", TOKEN);
  await setFlag("DISCORD_CHANNELS", JSON.stringify(over.channels ?? { NSS }));
  await setFlag("DISCORD_EVENTS", JSON.stringify(over.events ?? {}));
  await setFlag("DISCORD_SHOW_DETAILS", String(over.showDetails ?? false));
  await setFlag("WAHA_PUBLIC_URL", over.base ?? "https://hub.exemplo.br");
}

let seq = 0;
const makeTicket = (over = {}) => prisma.ticket.create({
  data: {
    ticketNumber: `20261125-9${String(++seq).padStart(3, "0")}`, trackToken: `tok-${seq}`,
    requesterName: "Maria *Souza*", requesterCpf: USERS.user.cpf, department: "Gabinete", departmentId: dept.id,
    categoryId: category.id, subcategoryId: subcategory.id, openedById: USERS.user.id, nucleoResponsavel: "NSS", ...over,
  },
});

const say = async (t, content) => {
  const res = await req().post(`/api/tickets/track/${t.ticketNumber}/${t.trackToken}/messages`).set(await authFor("user")).send({ content });
  expect(res.status).toBe(201);
  // O aviso entra na fila depois da resposta HTTP
  await vi.waitFor(() => expect(calls.length).toBeGreaterThan(0)).catch(() => {});
  await new Promise((r) => { setTimeout(r, 150); });
  await discordIdle();
};
const techSays = (t) => prisma.ticketMessage.create({ data: { ticketId: t.id, authorId: USERS.tech.id, fromUser: false, content: "Olá" } });

beforeEach(async () => {
  await discordIdle();
  calls = [];
  reply = null;
  await setup();
});

describe("textos", () => {
  it("escapa a marcação e mostra imagem só como indicação", () => {
    expect(escapeMd("**oi** @everyone [x](y)")).toBe("\\*\\*oi\\*\\* \\@everyone \\[x\\]\\(y\\)");
    expect(snippetOf("img:1.png")).toBe("📷 Imagem");
    expect(snippetOf("a\nb").includes("\n")).toBe(false);
  });

  it("respeita os limites do Discord mesmo com textos longos", () => {
    const t = { id: 1, ticketNumber: "20261125-0001", nucleoResponsavel: "NSS", priority: "HIGH", department: "*".repeat(500), requesterName: "*".repeat(500), slaDeadline: new Date(), subcategory: { name: "*".repeat(191) } };
    const chat = buildChatMessage(t, Array(5).fill(snippetOf("*".repeat(900))), 5, "https://hub.exemplo.br", true).embeds[0];
    expect(chat.title.length).toBeLessThanOrEqual(256);
    expect(chat.description.length).toBeLessThanOrEqual(4096);
    chat.fields.forEach((f) => expect(f.value.length).toBeLessThanOrEqual(1024));
    const digest = buildSlaDigest("NSS", Array(40).fill({ kind: "breach", ticket: t }), "https://hubgti.orgao.gov.br").embeds[0];
    expect(digest.description.length).toBeLessThanOrEqual(4096);
    expect(digest.description).toContain("e mais 25");
  });
});

describe("resposta no chat", () => {
  it("avisa no canal do núcleo, sem nome nem texto por padrão", async () => {
    const t = await makeTicket();
    await techSays(t);
    await say(t, "minha senha é 123");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: "POST", path: `/channels/${NSS}/messages`, auth: `Bot ${TOKEN}` });
    expect(calls[0].body.allowed_mentions).toEqual({ parse: [] });
    expect(calls[0].body.components[0].components[0].url).toBe(`https://hub.exemplo.br/painel/chamado/${t.id}`);
    expect(JSON.stringify(calls[0].body)).not.toMatch(/senha|Maria/);
  });

  it("com detalhes ligados mostra nome e texto escapados", async () => {
    await setup({ showDetails: true });
    const t = await makeTicket();
    await techSays(t);
    await say(t, "olá @everyone");
    expect(calls[0].body.embeds[0].description).toBe("Maria \\*Souza\\* respondeu no chat.\n> olá \\@everyone");
  });

  it("mensagens seguidas editam o mesmo aviso; depois da resposta da equipe, sai outro", async () => {
    const t = await makeTicket();
    await techSays(t);
    await say(t, "um");
    await say(t, "dois");
    expect(calls.map((c) => c.method)).toEqual(["POST", "PATCH"]);
    expect(calls[1].path).toBe(`/channels/${NSS}/messages/msg-1`);
    expect(calls[1].body.embeds[0].description).toMatch(/2 mensagens/);
    await techSays(t);
    await say(t, "três");
    expect(calls.map((c) => c.method)).toEqual(["POST", "PATCH", "POST"]);
  });

  it("aviso apagado no Discord: manda outro", async () => {
    const t = await makeTicket();
    await techSays(t);
    await say(t, "um");
    reply = (c) => (c.method === "PATCH" ? json(404, { code: 10008 }) : null);
    await say(t, "dois");
    expect(calls.map((c) => c.method)).toEqual(["POST", "PATCH", "POST"]);
  });

  it("outro núcleo, evento desligado ou bot desligado não enviam nada", async () => {
    const other = await makeTicket({ nucleoResponsavel: "NIR" });
    const none = await makeTicket({ nucleoResponsavel: null });
    const t = await makeTicket();
    for (const x of [other, none, t]) await techSays(x);
    await say(other, "oi");
    await say(none, "oi");
    await setup({ events: { message: false } });
    await say(t, "oi");
    await setup({ enabled: false });
    await say(t, "oi");
    expect(calls).toHaveLength(0);
  });
});

describe("envio", () => {
  const alert = (t) => discordSla([{ kind: "breach", ticketId: t.id }]).then(discordIdle);

  it("espera e tenta de novo no limite de envio; token recusado não repete", async () => {
    const t = await makeTicket({ slaDeadline: new Date() });
    reply = (c, n) => (n === 1 ? json(429, { retry_after: 0.05 }) : null);
    await alert(t);
    expect(calls).toHaveLength(2);
    calls = [];
    reply = () => json(401, {});
    await alert(t);
    expect(calls).toHaveLength(1);
  });

  it("endereço recusado pelo Discord: manda sem link", async () => {
    const t = await makeTicket({ slaDeadline: new Date() });
    reply = (c, n) => (n === 1 ? json(400, { code: 50035, message: "Invalid Form Body" }) : null);
    await alert(t);
    expect(calls[1].body.components).toEqual([]);
    expect(calls[1].body.embeds[0].url).toBeUndefined();
  });

  it("falha no Discord não atrapalha o chat", async () => {
    reply = () => json(403, { code: 50013 });
    const t = await makeTicket();
    await techSays(t);
    await say(t, "oi");
    expect(await prisma.ticketMessage.count({ where: { ticketId: t.id, fromUser: true } })).toBe(1);
  });
});

describe("SLA", () => {
  const H = 3600000;
  const late = { status: "VIEWED", slaRespondedAt: new Date(), slaResponseMinutes: 60, slaResolveMinutes: 120 };
  const withSla = (ageH, over = {}) => {
    const start = new Date(Date.now() - ageH * H);
    return makeTicket({ ...late, slaStartAt: start, slaResponseDeadline: new Date(+start + H), slaDeadline: new Date(+start + 2 * H), ...over });
  };
  const run = async () => { await checkSla(null); await discordIdle(); };

  beforeEach(async () => {
    await prisma.ticket.updateMany({ data: { status: "COMPLETED" } });
    await setFlag(SLA_POLICY_KEY, JSON.stringify({ ...DEFAULT_SLA_POLICY, enabled: true, calendar: { ...DEFAULT_SLA_POLICY.calendar, mode: "24X7" } }));
  });

  it("prestes a vencer, atrasado e 1º atendimento atrasado: um aviso de cada, uma vez", async () => {
    await withSla(1.75);
    await withSla(3);
    await withSla(1.2, { status: "OPEN", slaRespondedAt: null });
    await run();
    expect(calls.map((c) => c.body.content.replace(/ — .*/, "")).sort()).toEqual(["🔴 **SLA estourado**", "🟠 **1º atendimento atrasado**", "🟡 **SLA prestes a vencer**"]);
    expect(calls.every((c) => c.path === `/channels/${NSS}/messages`)).toBe(true);
    calls = [];
    await run();
    expect(calls).toHaveLength(0);
  });

  it("cada núcleo no seu canal e núcleo sem canal fica de fora", async () => {
    await setup({ channels: { NSS, NIR } });
    await withSla(3);
    await withSla(3, { nucleoResponsavel: "NIR" });
    await withSla(3, { nucleoResponsavel: "NMT" });
    await run();
    expect(calls.map((c) => c.path).sort()).toEqual([`/channels/${NSS}/messages`, `/channels/${NIR}/messages`]);
  });

  it("evento desligado não envia, e muitos de uma vez viram um resumo", async () => {
    await setup({ events: { slaBreach: false } });
    await withSla(3);
    await run();
    expect(calls).toHaveLength(0);
    await setup();
    for (let i = 0; i < 7; i++) await withSla(3);
    await run();
    expect(calls).toHaveLength(1);
    expect(calls[0].body.content).toBe("🔴 **7 avisos de SLA** — NSS");
  });
});

describe("configuração", () => {
  const put = async (body, who = "admin") => req().put("/api/admin/discord").set(await authFor(who)).send(body);
  const CH = { NSS, NIR: "", NMT: "" };

  it("só o ADMIN acessa, e o token nunca volta", async () => {
    for (const who of ["tech", "user", "chefe"]) expect((await put({ enabled: false }, who)).status).toBe(403);
    const res = await req().get("/api/admin/discord").set(await authFor("admin"));
    expect(res.body).toMatchObject({ tokenSet: true, channels: CH });
    expect(JSON.stringify(res.body)).not.toContain(TOKEN);
  });

  it("valida, mantém o token quando vem vazio e registra na auditoria sem o token", async () => {
    expect((await put({ channels: { ...CH, NSS: "abc" } })).status).toBe(400);
    expect((await put({ enabled: true, channels: { NSS: "", NIR: "", NMT: "" } })).status).toBe(400);
    expect((await put({ token: "", channels: { ...CH, NIR } })).status).toBe(200);
    expect((await prisma.configFlag.findUnique({ where: { key: "DISCORD_TOKEN" } })).value).toBe(TOKEN);
    expect((await put({ token: "Bot novo-token" })).status).toBe(200);
    expect((await prisma.configFlag.findUnique({ where: { key: "DISCORD_TOKEN" } })).value).toBe("novo-token");
    const logs = await prisma.auditLog.findMany({ where: { action: "DISCORD_CONFIG" } });
    expect(logs.map((l) => l.details)).toEqual([`Discord: canal do NIR: ${NIR}`, "Discord: token trocado"]);
  });

  it("teste envia ao canal e traduz os erros", async () => {
    const test = async () => req().post("/api/admin/discord/test").set(await authFor("admin")).send({ nucleo: "NSS", channelId: NSS });
    expect((await test()).body).toEqual({ ok: true, bot: "HubBot", channel: "avisos-nss" });
    reply = (c) => (c.method === "POST" ? json(403, { code: 50013 }) : null);
    const res = await test();
    expect(res.status).toBe(502);
    expect(res.body.error).toMatch(/permissão/);
  });
});
