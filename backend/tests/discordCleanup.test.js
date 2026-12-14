import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import { prisma } from "../src/config/prisma.js";
import { authFor, getApp } from "./helpers.js";
import { cleanChannel, cleanDiscordChannels, maybeCleanDiscord, planDeletion, snowflakeTime } from "../src/utils/discordCleanup.js";
import { getDiscordConfig } from "../src/utils/discord.js";

const req = () => supertest(getApp());
const NSS = "111111111111111111";
const EXTRA = "333333333333333333";
const TOKEN = "token-de-teste";
const DAY = 24 * 3600 * 1000;
const EPOCH = 1420070400000n;

let seq = 0;
// ID de mensagem com a data embutida, como o Discord faz
const idAt = (ms) => ((BigInt(ms) - EPOCH) << 22n | BigInt(++seq % 4096)).toString();

// Discord falso: um canal é uma lista de mensagens (mais nova primeiro); GET pagina com before/limit
let channels = {};
let calls = [];
let fail = null;
const json = (status, body) => new Response(status === 204 ? null : JSON.stringify(body), { status });
const newestFirst = (list) => [...list].sort((a, b) => (BigInt(b.id) > BigInt(a.id) ? 1 : -1));

beforeAll(() => {
  vi.stubGlobal("fetch", async (url, opts) => {
    const u = new URL(url);
    const path = u.pathname.replace("/api/v10", "");
    const body = opts.body ? JSON.parse(opts.body) : null;
    calls.push({ method: opts.method, path, body });
    const custom = fail?.({ method: opts.method, path });
    if (custom) return custom;
    const [, , channelId, , messageId] = path.split("/");
    const list = channels[channelId] ?? [];
    if (opts.method === "GET") {
      const before = u.searchParams.get("before");
      const limit = Number(u.searchParams.get("limit"));
      return json(200, newestFirst(list).filter((m) => !before || BigInt(m.id) < BigInt(before)).slice(0, limit));
    }
    if (path.endsWith("/bulk-delete")) {
      if (body.messages.length < 2 || body.messages.length > 100) return json(400, { code: 50016 });
      channels[channelId] = list.filter((m) => !body.messages.includes(m.id));
      return json(204);
    }
    if (opts.method === "DELETE") {
      if (!list.some((m) => m.id === messageId)) return json(404, { code: 10008 });
      channels[channelId] = list.filter((m) => m.id !== messageId);
      return json(204);
    }
    return json(404, {});
  });
});
afterAll(() => vi.unstubAllGlobals());

const setFlag = (key, value) => prisma.configFlag.upsert({ where: { key }, update: { value }, create: { key, value } });

async function setup(cleanup = {}) {
  await setFlag("DISCORD_ENABLED", "true");
  await setFlag("DISCORD_TOKEN", TOKEN);
  await setFlag("DISCORD_CHANNELS", JSON.stringify({ NSS }));
  await setFlag("DISCORD_CLEANUP", JSON.stringify({ enabled: true, time: "18:00", extraChannels: [EXTRA], ...cleanup }));
}

beforeEach(async () => {
  channels = {};
  calls = [];
  fail = null;
  await prisma.configFlag.deleteMany({ where: { key: "DISCORD_CLEANUP_LAST" } });
});

const fill = (channelId, count, at, extra = {}) => {
  channels[channelId] = [...(channels[channelId] ?? []), ...Array.from({ length: count }, (_, i) => ({ id: idAt(at - i * 1000), ...extra }))];
};

describe("regras da limpeza", () => {
  it("lê a data do ID e separa lote (recente) de uma a uma (antiga); fixadas e posteriores ficam", () => {
    const now = Date.UTC(2026, 11, 14, 22, 0);
    expect(Math.abs(snowflakeTime(idAt(now)) - now)).toBeLessThan(1);
    const recent = { id: idAt(now - DAY) };
    const old = { id: idAt(now - 20 * DAY) };
    const pinned = { id: idAt(now - DAY), pinned: true };
    const later = { id: idAt(now + 60_000) };
    expect(planDeletion([recent, old, pinned, later], now, now)).toEqual({ bulk: [recent.id], single: [old.id] });
  });

  it("padrão: desligada às 18:00 e sem canais extras; IDs inválidos são ignorados", async () => {
    expect((await getDiscordConfig()).cleanup).toEqual({ enabled: false, time: "18:00", extraChannels: [] });
    await setFlag("DISCORD_CLEANUP", JSON.stringify({ enabled: true, time: "25:00", extraChannels: ["x", EXTRA, EXTRA] }));
    expect((await getDiscordConfig()).cleanup).toEqual({ enabled: true, time: "18:00", extraChannels: [EXTRA] });
  });
});

describe("cleanChannel", () => {
  it("apaga tudo em lotes de até 100 e as antigas uma a uma, mantendo as fixadas", async () => {
    const now = Date.now();
    fill(NSS, 230, now - 60_000);
    fill(NSS, 3, now - 20 * DAY);
    fill(NSS, 1, now - 120_000, { pinned: true });
    const deleted = await cleanChannel(TOKEN, NSS, now);
    expect(deleted).toBe(233);
    expect(channels[NSS]).toHaveLength(1);
    expect(channels[NSS][0].pinned).toBe(true);
    const bulks = calls.filter((c) => c.path.endsWith("/bulk-delete"));
    expect(bulks.every((c) => c.body.messages.length >= 2 && c.body.messages.length <= 100)).toBe(true);
  });

  it("não apaga o que chegou depois do início da limpeza", async () => {
    const now = Date.now();
    fill(NSS, 5, now - 60_000);
    fill(NSS, 2, now + 60_000);
    expect(await cleanChannel(TOKEN, NSS, now)).toBe(5);
    expect(channels[NSS]).toHaveLength(2);
  });

  it("espera e tenta de novo no limite de envio", async () => {
    fill(NSS, 3, Date.now() - 60_000);
    let limited = false;
    fail = (c) => {
      if (c.path.endsWith("/bulk-delete") && !limited) {
        limited = true;
        return json(429, { retry_after: 0.01 });
      }
      return null;
    };
    expect(await cleanChannel(TOKEN, NSS)).toBe(3);
  });
});

describe("cleanDiscordChannels", () => {
  it("limpa núcleos e extras; falta de permissão num canal não impede o outro", async () => {
    await setup();
    fill(NSS, 4, Date.now() - 60_000);
    fill(EXTRA, 2, Date.now() - 60_000);
    fail = (c) => (c.path.startsWith(`/channels/${NSS}`) && c.method === "GET" ? json(403, { code: 50013 }) : null);
    const results = await cleanDiscordChannels();
    expect(results).toEqual([
      { channelId: NSS, deleted: 0, error: expect.stringMatching(/Gerenciar mensagens/) },
      { channelId: EXTRA, deleted: 2 },
    ]);
  });

  it("avisos que estavam no canal saem da fila: não são editados nem reenviados", async () => {
    await setup();
    const now = new Date();
    const row = (data) => prisma.discordMessage.create({ data: { kind: "created", body: "{}", status: "SENT", ...data } });
    const inChannel = await row({ channelId: NSS, messageId: "1", sentAt: new Date(+now - 60_000) });
    const failed = await row({ channelId: NSS, messageId: "2", sentAt: new Date(+now - 60_000), status: "FAILED" });
    const other = await row({ channelId: "444444444444444444", messageId: "3", sentAt: new Date(+now - 60_000) });
    const after = await row({ channelId: NSS, messageId: "4", sentAt: new Date(+now + 60_000) });
    await cleanDiscordChannels({ now });
    const get = (r) => prisma.discordMessage.findUnique({ where: { id: r.id } });
    expect(await get(inChannel)).toMatchObject({ status: "DELETED", messageId: null });
    expect(await get(failed)).toMatchObject({ status: "DELETED", messageId: null });
    expect(await get(other)).toMatchObject({ status: "SENT", messageId: "3" });
    expect(await get(after)).toMatchObject({ status: "SENT", messageId: "4" });
  });
});

describe("maybeCleanDiscord", () => {
  const AT_18_05 = new Date("2026-12-14T22:05:00Z"); // 18:05 em Manaus

  it("roda uma vez por dia a partir do horário, até a meia-noite", async () => {
    await setup();
    fill(NSS, 2, +AT_18_05 - 60_000);
    expect(await maybeCleanDiscord(new Date("2026-12-14T21:55:00Z"))).toBeNull();
    expect(await maybeCleanDiscord(AT_18_05)).toEqual([{ channelId: NSS, deleted: 2 }, { channelId: EXTRA, deleted: 0 }]);
    expect(await maybeCleanDiscord(new Date("2026-12-14T23:00:00Z"))).toBeNull();
    expect(await maybeCleanDiscord(new Date("2026-12-15T12:00:00Z"))).toBeNull();
    expect(await maybeCleanDiscord(new Date("2026-12-15T22:01:00Z"))).not.toBeNull();
  });

  it("não roda com a limpeza ou o bot desligados", async () => {
    await setup({ enabled: false });
    expect(await maybeCleanDiscord(AT_18_05)).toBeNull();
    await setup();
    await setFlag("DISCORD_ENABLED", "false");
    expect(await maybeCleanDiscord(AT_18_05)).toBeNull();
    expect(calls).toHaveLength(0);
  });
});

describe("API", () => {
  const put = async (body) => req().put("/api/admin/discord").set(await authFor("admin")).send(body);
  const clean = async (body = {}) => req().post("/api/admin/discord/cleanup").set(await authFor("admin")).send(body);

  it("valida e salva a configuração da limpeza, com auditoria", async () => {
    await setup({ enabled: false });
    expect((await put({ cleanup: { enabled: true, time: "18:60", extraChannels: [] } })).status).toBe(400);
    expect((await put({ cleanup: { enabled: true, time: "18:00", extraChannels: ["abc"] } })).status).toBe(400);
    const res = await put({ cleanup: { enabled: true, time: "17:30", extraChannels: [EXTRA] } });
    expect(res.status).toBe(200);
    expect(res.body.cleanup).toEqual({ enabled: true, time: "17:30", extraChannels: [EXTRA] });
    const log = await prisma.auditLog.findFirst({ where: { action: "DISCORD_CONFIG" }, orderBy: { id: "desc" } });
    expect(log.details).toMatch(/limpeza diária às 17:30/);
  });

  it("'limpar agora' apaga, registra na auditoria e recusa canal fora da lista", async () => {
    await setup();
    fill(EXTRA, 3, Date.now() - 60_000);
    const res = await clean({ channelId: EXTRA });
    expect(res.body).toEqual({ ok: true, deleted: 3, results: [{ channelId: EXTRA, deleted: 3 }] });
    expect(await prisma.auditLog.count({ where: { action: "DISCORD_CLEANUP" } })).toBe(1);
    expect((await clean({ channelId: "555555555555555555" })).status).toBe(400);
  });

  it("só ADMIN", async () => {
    await setup();
    const res = await req().post("/api/admin/discord/cleanup").set(await authFor("tech")).send({});
    expect(res.status).toBe(403);
  });
});
