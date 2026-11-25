import { prisma } from "../config/prisma.js";
import { osWebhookBaseUrl } from "./osWebhookPayload.js";
import { getWahaConfig } from "./waha.js";
import { IMG_PREFIX } from "./messageImages.js";

// Bot do Discord: leva para o canal de cada núcleo os avisos de SLA e as respostas do solicitante no chat. Só envia
// (REST, sem gateway), então não precisa de biblioteca nem de porta aberta. A configuração fica em ConfigFlag
// (Sistema → Discord), como a do WhatsApp. Falha no Discord nunca derruba a ação que gerou o aviso.

export const DISCORD_NUCLEOS = ["NSS", "NIR", "NMT"];
export const DISCORD_EVENTS = ["slaWarn", "slaBreach", "message"];
const KEYS = ["DISCORD_ENABLED", "DISCORD_TOKEN", "DISCORD_CHANNELS", "DISCORD_EVENTS", "DISCORD_SHOW_DETAILS"];

const API = "https://discord.com/api/v10";
const COLOR = { warn: 0xf59e0b, breach: 0xdc2626, message: 0x3b82f6, test: 0x22c55e };
const PRIORITY_LABEL = { LOW: "Baixa", MEDIUM: "Média", HIGH: "Alta", URGENT: "Urgente" };

// A partir daqui, os avisos da mesma passada do SLA saem juntos numa mensagem só (ex.: logo depois de ligar o SLA)
const DIGEST_FROM = 6;
const DIGEST_LINES = 15;
// Mensagens seguidas do solicitante dentro desta janela atualizam o mesmo aviso
const CHAT_WINDOW_MS = 10 * 60 * 1000;
const SNIPPET_MAX = 280;
const QUEUE_MAX = 200;

function parse(text) {
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export const isSnowflake = (v) => /^\d{17,20}$/.test(String(v ?? ""));

export async function getDiscordConfig() {
  const rows = await prisma.configFlag.findMany({ where: { key: { in: KEYS } } });
  const db = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const channels = parse(db.DISCORD_CHANNELS);
  const events = parse(db.DISCORD_EVENTS);
  return {
    enabled: db.DISCORD_ENABLED === "true",
    token: db.DISCORD_TOKEN || "",
    channels: Object.fromEntries(DISCORD_NUCLEOS.map((n) => [n, isSnowflake(channels[n]) ? String(channels[n]) : ""])),
    events: Object.fromEntries(DISCORD_EVENTS.map((e) => [e, events[e] !== false])),
    // Nome do solicitante e texto do chat saem do HubGTI para um serviço externo: só com autorização do ADMIN
    showDetails: db.DISCORD_SHOW_DETAILS === "true",
  };
}

export async function saveDiscordConfig(patch) {
  const data = {};
  if (patch.enabled !== undefined) data.DISCORD_ENABLED = String(patch.enabled);
  if (patch.token) data.DISCORD_TOKEN = patch.token;
  if (patch.channels) data.DISCORD_CHANNELS = JSON.stringify(patch.channels);
  if (patch.events) data.DISCORD_EVENTS = JSON.stringify(patch.events);
  if (patch.showDetails !== undefined) data.DISCORD_SHOW_DETAILS = String(patch.showDetails);
  await prisma.$transaction(
    Object.entries(data).map(([key, value]) => prisma.configFlag.upsert({ where: { key }, update: { value }, create: { key, value } }))
  );
}

const ready = (cfg, event) => cfg.enabled && !!cfg.token && cfg.events[event];

// ── Envio ─────────────────────────────────────────────────────────────────────

export class DiscordError extends Error {
  constructor(message, { status = 0, code = 0, retryMs = null } = {}) {
    super(message);
    Object.assign(this, { status, code, retryMs });
  }
}

const CODE_MESSAGE = {
  10003: "Canal não encontrado. Confira o ID e se o bot está no servidor",
  50001: "O bot não enxerga esse canal. Dê a ele a permissão Ver canal",
  50008: "Esse canal não aceita mensagens de texto",
  50013: "Falta permissão ao bot nesse canal (Enviar mensagens e Inserir links)",
};

export async function discordRequest(token, path, { method = "GET", body } = {}) {
  let res;
  try {
    res = await fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json", "User-Agent": "DiscordBot (https://discord.com, 1.0)" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    // err.message pode trazer o cabeçalho com o token: só o código do erro sai daqui
    throw new DiscordError(`Não foi possível conectar ao Discord (${err.cause?.code || err.name})`);
  }
  if (res.ok) return res.status === 204 ? null : res.json();
  const info = await res.json().catch(() => ({}));
  if (res.status === 429) {
    throw new DiscordError("Limite de envio do Discord atingido", { status: 429, retryMs: Math.ceil((Number(info.retry_after) || 1) * 1000) });
  }
  if (res.status === 401) throw new DiscordError("O Discord recusou o token do bot", { status: 401 });
  throw new DiscordError(CODE_MESSAGE[info.code] ?? `O Discord respondeu ${res.status}${info.message ? `: ${info.message}` : ""}`, { status: res.status, code: info.code });
}

const RETRY_MS = [2_000, 10_000, 30_000];
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// Rede fora, erro do Discord e limite de envio são tentados de novo; token ou canal errado, não
async function withRetry(call) {
  for (let i = 0; ; i++) {
    try {
      return await call();
    } catch (err) {
      const retryable = err instanceof DiscordError && (err.status === 0 || err.status === 429 || err.status >= 500);
      if (!retryable || i >= RETRY_MS.length) throw err;
      await sleep(Math.min(err.retryMs ?? RETRY_MS[i], 60_000));
    }
  }
}

const withoutLinks = (body) => ({ ...body, components: [], embeds: body.embeds.map(({ url, ...e }) => e) });

// O Discord recusa a mensagem inteira se não aceitar o endereço do link (ex.: servidor sem domínio): vai sem link
async function deliver(token, path, method, body) {
  const request = (b) => withRetry(() => discordRequest(token, path, { method, body: b }));
  try {
    return await request(body);
  } catch (err) {
    if (err.status !== 400 || !body.components?.length) throw err;
    return request(withoutLinks(body));
  }
}

const postMessage = (token, channelId, body) => deliver(token, `/channels/${channelId}/messages`, "POST", body);
const editMessage = (token, channelId, id, body) => deliver(token, `/channels/${channelId}/messages/${id}`, "PATCH", body);

// Um envio por vez, na ordem em que aconteceu. A fila fica em memória: o que não saiu se perde num reinício.
let tail = Promise.resolve();
let waiting = 0;

function enqueue(job) {
  if (waiting >= QUEUE_MAX) {
    console.error("[discord] fila cheia, aviso descartado");
    return;
  }
  waiting++;
  tail = tail.then(job).catch((err) => console.error("[discord]", err.message)).finally(() => { waiting--; });
}

export const discordIdle = () => tail;

// ── Mensagens ─────────────────────────────────────────────────────────────────

export const escapeMd = (text) => String(text ?? "").replace(/[\\*_~`|>#[\]()<:@]/g, "\\$&");

const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
const unix = (date) => Math.floor(new Date(date).getTime() / 1000);
// O Discord mostra no fuso de quem lê, com a contagem viva ("há 5 minutos")
const stamp = (date) => `<t:${unix(date)}:f> (<t:${unix(date)}:R>)`;

const subject = (t, max = 100) => escapeMd(cut(t.subcategory?.name ?? t.category?.name ?? "Chamado", max));
const ticketUrl = (t, base) => (base ? `${base}/painel/chamado/${t.id}` : null);

function ticketBody({ content, color, ticket, base, description, fields = [] }) {
  const url = ticketUrl(ticket, base);
  return {
    content,
    embeds: [{
      title: `${ticket.ticketNumber} · ${subject(ticket)}`,
      ...(url ? { url } : {}),
      ...(description ? { description } : {}),
      color,
      fields: [
        ...fields,
        { name: "Setor", value: escapeMd(cut(ticket.department || "—", 200)), inline: true },
        { name: "Prioridade", value: PRIORITY_LABEL[ticket.priority] ?? ticket.priority, inline: true },
        { name: "Responsável", value: escapeMd(cut(ticket.assignedTech?.name || "Sem responsável", 200)), inline: true },
      ],
      footer: { text: `HubGTI · ${ticket.nucleoResponsavel}` },
      timestamp: new Date().toISOString(),
    }],
    components: url ? [{ type: 1, components: [{ type: 2, style: 5, label: "Abrir chamado", url }] }] : [],
    allowed_mentions: { parse: [] },
  };
}

const SLA_KIND = {
  warn:           { icon: "🟡", label: "SLA prestes a vencer",    color: COLOR.warn,   event: "slaWarn",   field: "Vence em",           deadline: "slaDeadline" },
  breach:         { icon: "🔴", label: "SLA estourado",           color: COLOR.breach, event: "slaBreach", field: "Venceu em",          deadline: "slaDeadline" },
  responseBreach: { icon: "🟠", label: "1º atendimento atrasado", color: COLOR.breach, event: "slaBreach", field: "Prazo para assumir", deadline: "slaResponseDeadline" },
};

export function buildSlaMessage(kind, ticket, base) {
  const k = SLA_KIND[kind];
  return ticketBody({
    ticket, base, color: k.color,
    content: `${k.icon} **${k.label}** — ${ticket.ticketNumber}`,
    fields: [{ name: k.field, value: stamp(ticket[k.deadline]), inline: false }],
  });
}

export function buildSlaDigest(nucleo, items, base) {
  const lines = items.slice(0, DIGEST_LINES).map(({ kind, ticket }) => {
    const k = SLA_KIND[kind];
    const url = ticketUrl(ticket, base);
    const number = url ? `[${ticket.ticketNumber}](${url})` : ticket.ticketNumber;
    return `${k.icon} ${number} · ${subject(ticket, 60)} · ${k.label} · <t:${unix(ticket[k.deadline])}:R>`;
  });
  if (items.length > DIGEST_LINES) lines.push(`… e mais ${items.length - DIGEST_LINES}`);
  return {
    content: `🔴 **${items.length} avisos de SLA** — ${nucleo}`,
    embeds: [{ description: lines.join("\n"), color: COLOR.breach, footer: { text: `HubGTI · ${nucleo}` }, timestamp: new Date().toISOString() }],
    components: [],
    allowed_mentions: { parse: [] },
  };
}

export function snippetOf(content) {
  return content.startsWith(IMG_PREFIX) ? "📷 Imagem" : escapeMd(cut(content.trim().replace(/\s+/g, " "), SNIPPET_MAX));
}

export function buildChatMessage(ticket, snippets, count, base, showDetails) {
  const who = showDetails && ticket.requesterName ? escapeMd(cut(ticket.requesterName, 120)) : "O solicitante";
  const head = count > 1 ? `${who} enviou ${count} mensagens no chat.` : `${who} respondeu no chat.`;
  return ticketBody({
    ticket, base, color: COLOR.message,
    content: `💬 **Resposta no chat** — ${ticket.ticketNumber}`,
    description: showDetails ? [head, ...snippets.map((s) => `> ${s}`)].join("\n") : head,
  });
}

export async function sendDiscordTest(token, channelId, nucleo, actorName) {
  const bot = await discordRequest(token, "/users/@me");
  const channel = await discordRequest(token, `/channels/${channelId}`);
  await discordRequest(token, `/channels/${channelId}/messages`, {
    method: "POST",
    body: {
      content: "✅ **Teste do HubGTI**",
      embeds: [{
        description: `Os avisos do **${nucleo}** vão chegar neste canal.`,
        color: COLOR.test, footer: { text: `HubGTI · teste enviado por ${actorName}` }, timestamp: new Date().toISOString(),
      }],
      allowed_mentions: { parse: [] },
    },
  });
  return { bot: bot.username, channel: channel.name ?? null };
}

// ── Avisos ────────────────────────────────────────────────────────────────────

const TICKET_SELECT = {
  id: true, ticketNumber: true, department: true, priority: true, nucleoResponsavel: true, requesterName: true,
  slaDeadline: true, slaResponseDeadline: true,
  category: { select: { name: true } }, subcategory: { select: { name: true } }, assignedTech: { select: { name: true } },
};

// O mesmo endereço público dos links do WhatsApp (Sistema → WhatsApp); vazio = CORS_ORIGIN
export async function discordBaseUrl() {
  return (await getWahaConfig()).publicUrl || osWebhookBaseUrl();
}

// alerts: [{ kind: "warn" | "breach" | "responseBreach", ticketId }], tudo o que uma passada do SLA encontrou
export async function discordSla(alerts) {
  try {
    if (alerts.length === 0) return;
    const cfg = await getDiscordConfig();
    const wanted = alerts.filter((a) => ready(cfg, SLA_KIND[a.kind].event));
    if (wanted.length === 0) return;
    const base = await discordBaseUrl();
    const tickets = await prisma.ticket.findMany({ where: { id: { in: wanted.map((a) => a.ticketId) } }, select: TICKET_SELECT });
    const byId = new Map(tickets.map((t) => [t.id, t]));
    const found = wanted.map((a) => ({ kind: a.kind, ticket: byId.get(a.ticketId) }));

    for (const nucleo of DISCORD_NUCLEOS) {
      const channel = cfg.channels[nucleo];
      const items = found.filter((i) => i.ticket?.nucleoResponsavel === nucleo);
      if (!channel || items.length === 0) continue;
      const bodies = items.length >= DIGEST_FROM ? [buildSlaDigest(nucleo, items, base)] : items.map((i) => buildSlaMessage(i.kind, i.ticket, base));
      bodies.forEach((body) => enqueue(() => postMessage(cfg.token, channel, body)));
    }
  } catch (err) {
    console.error("[discord]", err.message);
  }
}

// chamado → último aviso de conversa, para as mensagens seguidas atualizarem o mesmo aviso
const chats = new Map();

export async function discordTicketMessage(ticketId, message) {
  try {
    const cfg = await getDiscordConfig();
    if (!ready(cfg, "message")) return;
    const [ticket, base] = await Promise.all([prisma.ticket.findUnique({ where: { id: ticketId }, select: TICKET_SELECT }), discordBaseUrl()]);
    const channel = cfg.channels[ticket?.nucleoResponsavel];
    if (!channel) return;
    enqueue(() => sendChat(cfg, channel, ticket, message, base));
  } catch (err) {
    console.error("[discord]", err.message);
  }
}

async function sendChat(cfg, channel, ticket, message, base) {
  const at = new Date(message.createdAt);
  for (const [id, c] of chats) if (at - c.at > CHAT_WINDOW_MS) chats.delete(id);

  const prev = chats.get(ticket.id);
  // Editar não gera notificação no Discord: se a equipe já respondeu, a nova resposta é outro aviso
  const answered = prev && await prisma.ticketMessage.findFirst({
    where: { ticketId: ticket.id, fromUser: false, createdAt: { gte: prev.at } }, select: { id: true },
  });
  const snippet = snippetOf(message.content);

  if (prev && prev.channel === channel && !answered) {
    const snippets = [...prev.snippets, snippet].slice(-5);
    const count = prev.count + 1;
    try {
      await editMessage(cfg.token, channel, prev.messageId, buildChatMessage(ticket, snippets, count, base, cfg.showDetails));
      chats.set(ticket.id, { ...prev, snippets, count, at });
      return;
    } catch (err) {
      if (err.status !== 404) throw err; // 404 = aviso apagado no Discord: manda outro
    }
  }
  const sent = await postMessage(cfg.token, channel, buildChatMessage(ticket, [snippet], 1, base, cfg.showDetails));
  chats.set(ticket.id, { channel, messageId: sent.id, snippets: [snippet], count: 1, at });
}
