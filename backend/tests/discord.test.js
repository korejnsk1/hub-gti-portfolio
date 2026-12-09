import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import { prisma } from "../src/config/prisma.js";
import { authFor, getApp } from "./helpers.js";
import { USERS, category, dept, subcategory } from "./setup.js";
import { checkSla } from "../src/jobs/slaJob.js";
import { SLA_POLICY_KEY } from "../src/utils/sla.js";
import { DEFAULT_SLA_POLICY } from "../src/utils/slaCore.js";
import crypto from "crypto";
import {
  buildChatMessage, buildSlaDigest, discordIdle, discordSla, discordTicketChanged, discordTicketCreated, escapeMd, kickDiscord, snippetOf, sweepClosedTicketNotices,
} from "../src/utils/discord.js";
import { digestPeriod, isWorkday, maybeSendDigest, sendDiscordDigest } from "../src/utils/discordDigest.js";
import { discordOsChanged, discordOsCreated } from "../src/utils/discordModules.js";
import { verifyDiscordSignature } from "../src/controllers/discordInteractionController.js";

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
  await setFlag("DISCORD_ROLES", JSON.stringify(over.roles ?? {}));
  await setFlag("DISCORD_MENTIONS", JSON.stringify(over.mentions ?? {}));
  await setFlag("DISCORD_CREATED_MIN", over.createdMin ?? "ALL");
  await setFlag("DISCORD_DIGEST", JSON.stringify(over.digest ?? {}));
  await setFlag("DISCORD_SECTOR_CHANNELS", JSON.stringify(over.sectorChannels ?? {}));
  await setFlag("DISCORD_PUBLIC_KEY", over.publicKey ?? "");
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

  it("teste avisa quando falta Inserir links (o Discord descarta o quadro)", async () => {
    reply = (c) => (c.method === "POST" ? json(200, { id: "1", embeds: [] }) : null);
    const res = await req().post("/api/admin/discord/test").set(await authFor("admin")).send({ nucleo: "NSS", channelId: NSS });
    expect(res.body.warning).toMatch(/Inserir links/);
  });

  it("valida cargos, horário, chave pública e módulos", async () => {
    expect((await put({ roles: { NSS: "x", NIR: "", NMT: "" } })).status).toBe(400);
    expect((await put({ digest: { time: "25:00", skipOffDays: true } })).status).toBe(400);
    expect((await put({ publicKey: "abc" })).status).toBe(400);
    expect((await put({ sectorChannels: { NAOEXISTE: NSS } })).status).toBe(400);
    const res = await put({ digest: { time: "07:30", skipOffDays: false }, publicKey: "A".repeat(64) });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ digest: { time: "07:30", skipOffDays: false }, publicKey: "a".repeat(64) });
    expect(res.body.interactionsUrl).toBe("https://hub.exemplo.br/api/discord/interactions");
  });
});

describe("fila persistente", () => {
  it("o que ficou na fila (ex.: reinício) sai na próxima passada", async () => {
    const t = await makeTicket();
    await prisma.discordMessage.create({ data: { channelId: NSS, kind: "breach", refType: "TICKET", refId: t.id, body: JSON.stringify({ content: "x", embeds: [], components: [] }) } });
    await kickDiscord();
    await discordIdle();
    expect(calls).toHaveLength(1);
    expect((await prisma.discordMessage.findFirst({ where: { refId: t.id } })).status).toBe("SENT");
  });

  it("canal errado vira falha, aparece no status e pode ser reenviado", async () => {
    await prisma.discordMessage.deleteMany();
    const t = await makeTicket({ slaDeadline: new Date() });
    reply = () => json(404, { code: 10003 });
    await discordSla([{ kind: "breach", ticketId: t.id }]);
    await discordIdle();
    let res = await req().get("/api/admin/discord").set(await authFor("admin"));
    expect(res.body.delivery).toMatchObject({ failed24h: 1, pending: 0 });
    expect(res.body.delivery.lastError.text).toMatch(/Canal não encontrado/);
    reply = null;
    calls = [];
    res = await req().post("/api/admin/discord/retry").set(await authFor("admin"));
    expect(res.body.count).toBe(1);
    await discordIdle();
    expect(calls).toHaveLength(1);
  });

  it("aviso de SLA na fila de chamado já concluído não sai, nem no reenvio das falhas", async () => {
    await prisma.discordMessage.deleteMany();
    const t = await makeTicket({ slaDeadline: new Date(), status: "COMPLETED" });
    await discordSla([{ kind: "breach", ticketId: t.id }]);
    await discordIdle();
    expect(calls).toHaveLength(0);

    await prisma.ticket.update({ where: { id: t.id }, data: { status: "VIEWED" } });
    reply = () => json(404, { code: 10003 });
    await discordSla([{ kind: "breach", ticketId: t.id }]);
    await discordIdle();
    await prisma.ticket.update({ where: { id: t.id }, data: { status: "COMPLETED" } });
    reply = null;
    calls = [];
    await req().post("/api/admin/discord/retry").set(await authFor("admin"));
    await discordIdle();
    expect(calls).toHaveLength(0);
    expect((await prisma.discordMessage.findFirst({ where: { refId: t.id } })).lastError).toMatch(/encerrado antes do envio/);
  });
});

describe("aviso acompanha o chamado", () => {
  it("é editado quando o chamado anda e perde o botão Assumir; sem mudança, não edita", async () => {
    await setup({ publicKey: "a".repeat(64) });
    const t = await makeTicket({ slaDeadline: new Date() });
    await discordSla([{ kind: "breach", ticketId: t.id }]);
    await discordIdle();
    expect(calls[0].body.components[0].components.map((c) => c.label)).toEqual(["Assumir", "Abrir chamado"]);

    await prisma.ticket.update({ where: { id: t.id }, data: { status: "IN_SERVICE", assignedTechId: USERS.tech.id } });
    await discordTicketChanged(t.id);
    await discordIdle();
    expect(calls[1]).toMatchObject({ method: "PATCH", path: `/channels/${NSS}/messages/msg-1` });
    const embed = calls[1].body.embeds[0];
    expect(embed.fields.find((f) => f.name === "Situação").value).toMatch(/Em atendimento/);
    expect(embed.fields.find((f) => f.name === "Responsável").value).toBe("Tech Teste");
    expect(embed.timestamp).toBe(calls[0].body.embeds[0].timestamp);
    expect(calls[1].body.components[0].components.map((c) => c.label)).toEqual(["Abrir chamado"]);

    calls = [];
    await discordTicketChanged(t.id);
    await discordIdle();
    expect(calls).toHaveLength(0);
  });

  it("concluído: os avisos saem do canal e não chega mais nada do chamado", async () => {
    await setup({ events: { message: true } });
    const t = await makeTicket({ slaDeadline: new Date(), status: "VIEWED" });
    await discordSla([{ kind: "breach", ticketId: t.id }]);
    await discordIdle();
    // Um aviso que falhou e nunca saiu não vira chamada ao Discord
    await prisma.discordMessage.create({ data: { channelId: NSS, kind: "warn", refType: "TICKET", refId: t.id, status: "FAILED", body: "{}" } });

    calls = [];
    await prisma.ticket.update({ where: { id: t.id }, data: { status: "COMPLETED", completedAt: new Date() } });
    await discordTicketChanged(t.id);
    await discordIdle();
    expect(calls).toEqual([expect.objectContaining({ method: "DELETE", path: `/channels/${NSS}/messages/msg-1` })]);
    const rows = await prisma.discordMessage.findMany({ where: { refId: t.id } });
    expect(rows.map((r) => r.status)).toEqual(["DELETED", "DELETED"]);

    calls = [];
    await discordTicketChanged(t.id);
    await techSays(t);
    await say(t, "Obrigado!");
    expect(calls).toHaveLength(0);
    const res = await req().post("/api/admin/discord/retry").set(await authFor("admin"));
    expect(res.body.count).toBe(0);
  });

  it("varredura apaga os avisos que ficaram no canal de chamados já encerrados", async () => {
    await prisma.discordMessage.deleteMany();
    const done = await makeTicket({ status: "COMPLETED" });
    const open = await makeTicket({ status: "VIEWED" });
    const body = JSON.stringify({ content: "x", embeds: [], components: [] });
    await prisma.discordMessage.createMany({ data: [
      { channelId: NSS, kind: "breach", refType: "TICKET", refId: done.id, status: "SENT", messageId: "m-1", body },
      { channelId: NSS, kind: "chat", refType: "TICKET", refId: done.id, status: "SENT", messageId: "m-2", body },
      { channelId: NSS, kind: "breach", refType: "TICKET", refId: open.id, status: "SENT", messageId: "m-3", body },
    ] });
    expect(await sweepClosedTicketNotices()).toBe(2);
    await discordIdle();
    expect(calls.map((c) => `${c.method} ${c.path}`).sort()).toEqual([`DELETE /channels/${NSS}/messages/m-1`, `DELETE /channels/${NSS}/messages/m-2`]);
    calls = [];
    expect(await sweepClosedTicketNotices()).toBe(0);
    expect(calls).toHaveLength(0);
  });

  it("apagado à mão no Discord: dá como apagado sem erro", async () => {
    const t = await makeTicket({ slaDeadline: new Date(), status: "VIEWED" });
    await discordSla([{ kind: "breach", ticketId: t.id }]);
    await discordIdle();
    reply = (c) => (c.method === "DELETE" ? json(404, { code: 10008 }) : null);
    await prisma.ticket.update({ where: { id: t.id }, data: { status: "CANCELADO" } });
    await discordTicketChanged(t.id);
    await discordIdle();
    expect(await prisma.discordMessage.findFirst({ where: { refId: t.id } })).toMatchObject({ status: "DELETED", messageId: null, lastError: null });
  });
});

describe("chamado novo e cargo", () => {
  const ROLE = "333333333333333333";

  it("avisa o chamado novo, respeita o filtro de prioridade e marca o cargo no urgente", async () => {
    await setup({ events: { created: true }, createdMin: "HIGH", roles: { NSS: ROLE }, mentions: { urgent: true } });
    const low = await makeTicket({ priority: "MEDIUM" });
    const urgent = await makeTicket({ priority: "URGENT" });
    const pending = await makeTicket({ priority: "URGENT", approvalStatus: "PENDING" });
    for (const x of [low, urgent, pending, urgent]) await discordTicketCreated(x.id);
    await discordIdle();
    expect(calls).toHaveLength(1);
    expect(calls[0].body.content).toBe(`<@&${ROLE}> 🚨 **Chamado urgente** — ${urgent.ticketNumber}`);
    expect(calls[0].body.allowed_mentions).toEqual({ parse: [], roles: [ROLE] });
  });

  it("SLA estourado marca o cargo; vencendo não", async () => {
    await setup({ roles: { NSS: ROLE }, mentions: { slaBreach: true } });
    const a = await makeTicket({ slaDeadline: new Date() });
    const b = await makeTicket({ slaDeadline: new Date() });
    await discordSla([{ kind: "breach", ticketId: a.id }, { kind: "warn", ticketId: b.id }]);
    await discordIdle();
    const contents = calls.map((c) => c.body.content);
    expect(contents.some((c) => c.startsWith(`<@&${ROLE}> 🔴`))).toBe(true);
    expect(contents.some((c) => c.startsWith("🟡"))).toBe(true);
  });

  it("resumo de avisos só de 'vencendo' não sai vermelho", () => {
    const t = { id: 1, ticketNumber: "20261125-0001", nucleoResponsavel: "NSS", slaDeadline: new Date(), subcategory: { name: "X" } };
    const body = buildSlaDigest("NSS", Array(6).fill({ kind: "warn", ticket: t }), null);
    expect(body.content).toBe("🟡 **6 avisos de SLA** — NSS");
    expect(body.embeds[0].color).toBe(0xf59e0b);
  });
});

describe("resumo do dia", () => {
  const H = 3600000;
  const WED_8 = new Date("2026-11-25T12:05:00Z"); // quarta-feira, 08:05 em Manaus

  beforeEach(async () => {
    await prisma.ticket.updateMany({ data: { status: "COMPLETED" } });
    await setFlag(SLA_POLICY_KEY, JSON.stringify({ ...DEFAULT_SLA_POLICY, enabled: true }));
    await prisma.configFlag.deleteMany({ where: { key: "DISCORD_DIGEST_LAST" } });
  });

  it("dias úteis pelo expediente do SLA; segunda cobre desde sexta", () => {
    const cal = DEFAULT_SLA_POLICY.calendar;
    expect(isWorkday(cal, "2026-11-28")).toBe(false);
    expect(isWorkday(cal, "2026-11-25")).toBe(true);
    expect(isWorkday({ ...cal, holidays: [{ date: "2026-11-25" }] }, "2026-11-25")).toBe(false);
    expect(digestPeriod("2026-11-30", cal, true).from).toBe("2026-11-27");
    expect(digestPeriod("2026-11-30", cal, false).from).toBe("2026-11-29");
  });

  it("mostra a fila de agora e o balanço do dia útil anterior", async () => {
    await setup({ events: { digest: true } });
    const start = new Date(WED_8 - 30 * H);
    await makeTicket({ status: "OPEN" });
    await makeTicket({
      status: "VIEWED", assignedTechId: USERS.tech.id, slaStartAt: start, slaResponseMinutes: 60, slaResolveMinutes: 120,
      slaResponseDeadline: new Date(+start + H), slaDeadline: new Date(WED_8 - 20 * H), slaRespondedAt: start,
    });
    await makeTicket({ status: "PAUSADO", pausedAt: new Date(WED_8 - 48 * H), assignedTechId: USERS.tech.id });
    await makeTicket({ status: "COMPLETED", openedAt: new Date("2026-11-24T14:00:00Z"), completedAt: new Date("2026-11-24T18:00:00Z") });

    expect(await sendDiscordDigest(WED_8)).toEqual(["NSS"]);
    await discordIdle();
    expect(calls).toHaveLength(1);
    const { content, embeds, allowed_mentions: mentions } = calls[0].body;
    expect(content).toBe("☀️ **Resumo do dia — NSS** · quarta, 25/11");
    expect(mentions).toEqual({ parse: [] });
    const text = embeds[0].description;
    expect(text).toMatch(/Fila agora: 3 em aberto/);
    expect(text).toMatch(/1 com SLA estourado/);
    expect(text).toMatch(/1 sem responsável/);
    expect(text).toMatch(/1 pausados/);
    expect(text).toMatch(/Ontem \(24\/11\)/);
    expect(text).toMatch(/abertos · 1 concluídos/);
    expect(text).not.toMatch(/Maria/);
  });

  it("sai uma vez no horário, só em dia útil e nunca à tarde", async () => {
    await setup({ events: { digest: true } });
    expect(await maybeSendDigest(new Date("2026-11-25T11:55:00Z"))).toBe(false);
    expect(await maybeSendDigest(WED_8)).toBe(true);
    expect(await maybeSendDigest(new Date("2026-11-25T12:06:00Z"))).toBe(false);
    expect(await maybeSendDigest(new Date("2026-11-26T17:00:00Z"))).toBe(false);
    expect(await maybeSendDigest(new Date("2026-11-28T12:05:00Z"))).toBe(false);
    await discordIdle();
    expect(calls).toHaveLength(1);
  });

  it("desligado não sai sozinho, e o botão 'enviar agora' manda com a configuração salva", async () => {
    expect(await maybeSendDigest(WED_8)).toBe(false);
    const res = await req().post("/api/admin/discord/digest").set(await authFor("admin")).send({});
    expect(res.body).toEqual({ ok: true, sent: ["NSS"] });
    await discordIdle();
    expect(calls[0].body.content).toMatch(/Resumo do dia — NSS/);
  });
});

describe("OS", () => {
  it("OS nova no canal do núcleo do tipo, editada quando conclui", async () => {
    await setup({ events: { os: true } });
    const tipo = await prisma.workOrderType.create({ data: { name: "Visita", nucleos: ["NSS"] } });
    const other = await prisma.workOrderType.create({ data: { name: "Rede", nucleos: ["NMT"] } });
    const os = await prisma.workOrder.create({ data: { osNumber: "OS-DISCORD-1", tipoId: tipo.id } });
    const skip = await prisma.workOrder.create({ data: { osNumber: "OS-DISCORD-2", tipoId: other.id } });
    await discordOsCreated(os.id);
    await discordOsCreated(skip.id);
    await discordIdle();
    expect(calls).toHaveLength(1);
    expect(calls[0].body.content).toBe("🛠️ **Nova OS** — OS-DISCORD-1");

    await prisma.workOrder.update({ where: { id: os.id }, data: { status: "CONCLUIDA", concludedAt: new Date() } });
    await discordOsChanged(os.id);
    await discordIdle();
    expect(calls[1].method).toBe("PATCH");
    expect(calls[1].body.embeds[0].fields[0].value).toMatch(/Concluída/);
  });
});

describe("botões", () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const PUB = publicKey.export({ format: "der", type: "spki" }).subarray(12).toString("hex");
  const DID = "444444444444444444";
  const signed = (body) => {
    const ts = String(Math.floor(Date.now() / 1000));
    const raw = JSON.stringify(body);
    const sig = crypto.sign(null, Buffer.from(ts + raw), privateKey).toString("hex");
    return req().post("/api/discord/interactions")
      .set({ "Content-Type": "application/json", "X-Signature-Ed25519": sig, "X-Signature-Timestamp": ts }).send(raw);
  };
  const click = (t, channel = NSS) => signed({
    type: 3, application_id: "1", token: "x", channel_id: channel,
    member: { user: { id: DID, username: "tecnico" } }, data: { custom_id: `assume:${t.id}` },
  });

  beforeEach(() => setup({ publicKey: PUB }));

  it("confere a assinatura do Discord", async () => {
    expect((await signed({ type: 1 })).body).toEqual({ type: 1 });
    const bad = await req().post("/api/discord/interactions")
      .set({ "Content-Type": "application/json", "X-Signature-Ed25519": "0".repeat(128), "X-Signature-Timestamp": String(Math.floor(Date.now() / 1000)) })
      .send(JSON.stringify({ type: 1 }));
    expect(bad.status).toBe(401);
    expect(verifyDiscordSignature(PUB, { signature: "zz", timestamp: "1", rawBody: Buffer.from("x") })).toBe(false);
    await setup({ publicKey: "" });
    expect((await signed({ type: 1 })).status).toBe(401);
  });

  it("sem vínculo manda o link; vinculado, assume o chamado; outro canal não faz nada", async () => {
    const t = await makeTicket();
    let res = await click(t);
    expect(res.body.data.flags).toBe(64);
    const token = new URL(res.body.data.components[0].components[0].url).searchParams.get("discord");

    // O token do vínculo nunca vale como login
    expect((await req().get("/api/auth/me").set({ Authorization: `Bearer ${token}` })).status).toBe(401);
    expect((await req().get("/api/auth/discord-link").query({ token }).set(await authFor("tech"))).body).toEqual({ name: "tecnico" });
    expect((await req().post("/api/auth/discord-link").set(await authFor("tech")).send({ token })).status).toBe(200);
    expect((await prisma.user.findUnique({ where: { id: USERS.tech.id } })).discordUserId).toBe(DID);

    expect((await click(t, NIR)).body.data.content).toMatch(/não é do HubGTI/);
    res = await click(t);
    expect(res.body.data.content).toMatch(/Você assumiu/);
    expect(await prisma.ticket.findUnique({ where: { id: t.id } })).toMatchObject({ status: "VIEWED", assignedTechId: USERS.tech.id });

    res = await click(t);
    expect(res.body.data.content).toMatch(/Não foi possível assumir/);
    await req().delete("/api/auth/discord-link").set(await authFor("tech"));
    expect((await prisma.user.findUnique({ where: { id: USERS.tech.id } })).discordUserId).toBeNull();
  });
});
