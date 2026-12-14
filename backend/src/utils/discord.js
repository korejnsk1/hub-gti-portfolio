import { prisma } from "../config/prisma.js";
import { osWebhookBaseUrl } from "./osWebhookPayload.js";
import { getWahaConfig } from "./waha.js";
import { IMG_PREFIX } from "./messageImages.js";

// Bot do Discord: leva para o canal de cada núcleo (e de cada módulo de setor) os avisos do HubGTI. Só envia pela
// REST (sem gateway), então não precisa de biblioteca nem de conexão aberta; os botões chegam por HTTP
// (controllers/discordInteractionController.js). A configuração fica em ConfigFlag (Sistema → Discord).
// Todo aviso é uma linha de DiscordMessage: a fila sobrevive a reinícios e o aviso publicado pode ser editado
// depois (o chamado andou, o solicitante escreveu de novo). Falha no Discord nunca derruba a ação que gerou o aviso.

export const DISCORD_NUCLEOS = ["NSS", "NIR", "NMT"];
// Os avisos que já existiam nascem ligados; os novos, desligados até o ADMIN escolher
export const DISCORD_EVENT_DEFAULTS = {
  slaWarn: true, slaBreach: true, message: true,
  created: false, digest: false, os: false, sectorRequest: false, sectorMessage: false,
};
export const DISCORD_EVENTS = Object.keys(DISCORD_EVENT_DEFAULTS);
export const DISCORD_MENTIONS = ["slaBreach", "urgent"];
export const DISCORD_CREATED_MIN = ["ALL", "HIGH", "URGENT"];
const KEYS = [
  "DISCORD_ENABLED", "DISCORD_TOKEN", "DISCORD_CHANNELS", "DISCORD_EVENTS", "DISCORD_SHOW_DETAILS", "DISCORD_ROLES",
  "DISCORD_MENTIONS", "DISCORD_CREATED_MIN", "DISCORD_DIGEST", "DISCORD_SECTOR_CHANNELS", "DISCORD_PUBLIC_KEY", "DISCORD_CLEANUP",
];

const API = "https://discord.com/api/v10";
export const COLOR = { warn: 0xf59e0b, breach: 0xdc2626, message: 0x3b82f6, test: 0x22c55e, created: 0x6366f1, closed: 0x94a3b8, ok: 0x16a34a };
export const PRIORITY_LABEL = { LOW: "Baixa", MEDIUM: "Média", HIGH: "Alta", URGENT: "Urgente" };

// A partir daqui, os avisos da mesma passada do SLA saem juntos numa mensagem só (ex.: logo depois de ligar o SLA)
const DIGEST_FROM = 6;
const DIGEST_LINES = 15;
// Mensagens seguidas do solicitante dentro desta janela atualizam o mesmo aviso
const CHAT_WINDOW_MS = 10 * 60 * 1000;
const SNIPPET_MAX = 280;
const DAY_MS = 24 * 3600 * 1000;
// Aviso mais antigo que isso não é mais editado quando o chamado anda (e sai da tabela na limpeza)
const KEEP_MS = 30 * DAY_MS;

function parse(text) {
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export const isSnowflake = (v) => /^\d{17,20}$/.test(String(v ?? ""));
export const isPublicKey = (v) => /^[0-9a-f]{64}$/i.test(String(v ?? ""));
export const isClock = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v ?? ""));
export const SECTOR_CODE_RE = /^[A-Z][A-Z0-9_]{1,19}$/;
const snowflakes = (obj, keys) => Object.fromEntries(keys.map((k) => [k, isSnowflake(obj[k]) ? String(obj[k]) : ""]));

export async function getDiscordConfig() {
  const rows = await prisma.configFlag.findMany({ where: { key: { in: KEYS } } });
  const db = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const events = parse(db.DISCORD_EVENTS);
  const mentions = parse(db.DISCORD_MENTIONS);
  const digest = parse(db.DISCORD_DIGEST);
  const sectors = parse(db.DISCORD_SECTOR_CHANNELS);
  const cleanup = parse(db.DISCORD_CLEANUP);
  return {
    enabled: db.DISCORD_ENABLED === "true",
    token: db.DISCORD_TOKEN || "",
    channels: snowflakes(parse(db.DISCORD_CHANNELS), DISCORD_NUCLEOS),
    events: Object.fromEntries(DISCORD_EVENTS.map((e) => [e, typeof events[e] === "boolean" ? events[e] : DISCORD_EVENT_DEFAULTS[e]])),
    // Nome do solicitante e texto do chat saem do HubGTI para um serviço externo: só com autorização do ADMIN
    showDetails: db.DISCORD_SHOW_DETAILS === "true",
    // Cargo do Discord marcado nos avisos graves de cada núcleo (vazio = ninguém é marcado)
    roles: snowflakes(parse(db.DISCORD_ROLES), DISCORD_NUCLEOS),
    mentions: Object.fromEntries(DISCORD_MENTIONS.map((m) => [m, mentions[m] === true])),
    createdMin: DISCORD_CREATED_MIN.includes(db.DISCORD_CREATED_MIN) ? db.DISCORD_CREATED_MIN : "ALL",
    digest: { time: isClock(digest.time) ? digest.time : "08:00", skipOffDays: digest.skipOffDays !== false },
    sectorChannels: Object.fromEntries(
      Object.entries(sectors).filter(([k, v]) => SECTOR_CODE_RE.test(k) && isSnowflake(v)).map(([k, v]) => [k, String(v)])
    ),
    // Chave pública do aplicativo (Developer Portal › General Information): liga os botões dos avisos
    publicKey: isPublicKey(db.DISCORD_PUBLIC_KEY) ? db.DISCORD_PUBLIC_KEY.toLowerCase() : "",
    // Limpeza diária dos canais (utils/discordCleanup.js): núcleos + módulos + extraChannels (ex.: canal de outra equipe)
    cleanup: {
      enabled: cleanup.enabled === true,
      time: isClock(cleanup.time) ? cleanup.time : "18:00",
      extraChannels: [...new Set((Array.isArray(cleanup.extraChannels) ? cleanup.extraChannels : []).map(String).filter(isSnowflake))],
    },
  };
}

export async function saveDiscordConfig(patch) {
  const data = {};
  if (patch.enabled !== undefined) data.DISCORD_ENABLED = String(patch.enabled);
  if (patch.token) data.DISCORD_TOKEN = patch.token;
  if (patch.channels) data.DISCORD_CHANNELS = JSON.stringify(patch.channels);
  if (patch.events) data.DISCORD_EVENTS = JSON.stringify(patch.events);
  if (patch.showDetails !== undefined) data.DISCORD_SHOW_DETAILS = String(patch.showDetails);
  if (patch.roles) data.DISCORD_ROLES = JSON.stringify(patch.roles);
  if (patch.mentions) data.DISCORD_MENTIONS = JSON.stringify(patch.mentions);
  if (patch.createdMin) data.DISCORD_CREATED_MIN = patch.createdMin;
  if (patch.digest) data.DISCORD_DIGEST = JSON.stringify(patch.digest);
  if (patch.sectorChannels) data.DISCORD_SECTOR_CHANNELS = JSON.stringify(patch.sectorChannels);
  if (patch.publicKey !== undefined) data.DISCORD_PUBLIC_KEY = patch.publicKey;
  if (patch.cleanup) data.DISCORD_CLEANUP = JSON.stringify(patch.cleanup);
  await prisma.$transaction(
    Object.entries(data).map(([key, value]) => prisma.configFlag.upsert({ where: { key }, update: { value }, create: { key, value } }))
  );
}

export const discordReady = (cfg, event) => cfg.enabled && !!cfg.token && cfg.events[event];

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

const isLink = (c) => c.style === 5;
const hasLinks = (body) => (body.components ?? []).some((r) => r.components.some(isLink)) || (body.embeds ?? []).some((e) => e.url);
const withoutLinks = (body) => ({
  ...body,
  components: (body.components ?? []).map((r) => ({ ...r, components: r.components.filter((c) => !isLink(c)) })).filter((r) => r.components.length),
  embeds: (body.embeds ?? []).map(({ url, ...e }) => e),
});

// O Discord recusa a mensagem inteira se não aceitar o endereço do link (ex.: servidor sem domínio): vai sem link
async function deliver(token, path, method, body) {
  try {
    return await discordRequest(token, path, { method, body });
  } catch (err) {
    if (err.status !== 400 || !hasLinks(body)) throw err;
    return discordRequest(token, path, { method, body: withoutLinks(body) });
  }
}

// ── Fila (DiscordMessage) ─────────────────────────────────────────────────────
// Um envio por vez, na ordem em que aconteceu. Rede fora, erro do Discord e limite de envio voltam para a fila com
// espera crescente; token ou canal errado viram FAILED (aparece na tela do Discord, que pode mandar reenviar).

const RETRY_MS = [2_000, 10_000, 30_000, 120_000, 600_000, 1_800_000];
// Aviso novo que não saiu em 6h perdeu o sentido (ex.: "SLA vencendo" de ontem)
const EXPIRE_MS = 6 * 3600 * 1000;
// Espera curta (ex.: limite de envio) é feita aqui mesmo; mais longa fica para a próxima passada do job
const WAIT_MAX_MS = 5_000;
const CHAT_KINDS = ["chat", "sectorChat"];
// DELETE = na fila para ser apagado do canal; DELETED = apagado (ou nunca chegou a sair)
const QUEUED = ["PENDING", "DELETE"];

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
export const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

export async function queueDiscord({ channelId, kind, refType = null, refId = null, body, state = null }) {
  const row = await prisma.discordMessage.create({
    data: { channelId, kind, refType, refId, body: JSON.stringify(body), state: state ? JSON.stringify(state) : null },
  });
  kickDiscord();
  return row;
}

// Troca o conteúdo de um aviso. Já publicado: volta para a fila para ser editado. Ainda na fila: sai já com o
// conteúdo novo. Apagado no Discord ou que desistiu de enviar: só guarda.
export async function reviseDiscord(row, body, state) {
  const text = JSON.stringify(body);
  const stateText = state === undefined ? row.state : (state ? JSON.stringify(state) : null);
  if (text === row.body && stateText === row.state) return;
  const requeue = !!row.messageId || row.status === "PENDING";
  await prisma.discordMessage.update({
    where: { id: row.id },
    data: {
      body: text, state: stateText, version: { increment: 1 },
      ...(requeue ? { status: "PENDING", attempts: 0, nextAttemptAt: new Date(), lastError: null } : {}),
    },
  });
  if (requeue) kickDiscord();
}

let working = null;
let again = false;

export function kickDiscord() {
  if (working) {
    again = true;
    return working;
  }
  working = drain()
    .catch((err) => console.error("[discord]", err.message))
    .finally(() => {
      working = null;
      if (again) {
        again = false;
        kickDiscord();
      }
    });
  return working;
}

// Resolve quando a fila não tem mais nada para agora (os testes esperam por isto)
export async function discordIdle() {
  while (working) await working;
}

async function drain() {
  for (;;) {
    again = false;
    const now = new Date();
    const row = await prisma.discordMessage.findFirst({ where: { status: { in: QUEUED }, nextAttemptAt: { lte: now } }, orderBy: { id: "asc" } });
    if (row) {
      await sendRow(row);
      continue;
    }
    const next = await prisma.discordMessage.findFirst({ where: { status: { in: QUEUED } }, orderBy: { nextAttemptAt: "asc" }, select: { nextAttemptAt: true } });
    const wait = next ? next.nextAttemptAt.getTime() - now.getTime() : Infinity;
    if (wait > WAIT_MAX_MS) return;
    await sleep(Math.max(wait, 10));
  }
}

// Grava o resultado só se o conteúdo não mudou durante o envio; se mudou, a versão nova continua na fila (e, se
// acabou de ser publicada, já sabe qual mensagem editar)
async function finish(row, data) {
  const { count } = await prisma.discordMessage.updateMany({ where: { id: row.id, version: row.version }, data });
  if (count === 0 && data.messageId !== undefined) {
    await prisma.discordMessage.update({ where: { id: row.id }, data: { messageId: data.messageId } });
  }
}

// Aviso de SLA que ainda não saiu (fila atrasada, Discord fora, "reenviar falhas") e cujo chamado já foi concluído ou
// cancelado não é mais publicado: sairia como mensagem nova, marcando o cargo, por um chamado já resolvido
async function slaAlertOutdated(row) {
  let ids = null;
  if (row.kind === "slaDigest") ids = parse(row.state)?.ticketIds;
  else if (row.refType === "TICKET" && SLA_KIND[row.kind]) ids = [row.refId];
  if (!ids?.length) return false;
  const open = await prisma.ticket.count({ where: { id: { in: ids }, status: { notIn: CLOSED } } });
  return open === 0;
}

const retryable = (err) => err instanceof DiscordError && (err.status === 0 || err.status === 429 || err.status >= 500);

async function sendRow(row) {
  const cfg = await getDiscordConfig();
  if (row.status === "DELETE") return removeRow(row, cfg);
  const fail = (text) => finish(row, { status: "FAILED", lastError: cut(text, 300) });
  if (!cfg.enabled || !cfg.token) return fail("Bot desligado ou sem token");
  if (!row.messageId && Date.now() - row.createdAt.getTime() > EXPIRE_MS) return fail("Expirou sem conseguir enviar");
  if (!row.messageId && await slaAlertOutdated(row)) {
    return finish(row, { status: "SENT", lastError: "Descartado: o chamado foi encerrado antes do envio" });
  }

  const body = JSON.parse(row.body);
  try {
    let messageId = row.messageId;
    if (messageId) await deliver(cfg.token, `/channels/${row.channelId}/messages/${messageId}`, "PATCH", body);
    else messageId = (await deliver(cfg.token, `/channels/${row.channelId}/messages`, "POST", body)).id;
    await finish(row, { status: "SENT", messageId, sentAt: new Date(), attempts: 0, lastError: null });
  } catch (err) {
    console.error("[discord]", err.message);
    // 10008 = a mensagem foi apagada no Discord. Conversa: publica outra. Os demais: não há o que editar.
    if (row.messageId && err.code === 10008) {
      return finish(row, CHAT_KINDS.includes(row.kind) ? { messageId: null } : { status: "SENT", messageId: null, lastError: "Apagado no Discord" });
    }
    const attempts = row.attempts + 1;
    if (!retryable(err) || attempts > RETRY_MS.length) return fail(err.message);
    await finish(row, {
      attempts, lastError: cut(err.message, 300),
      nextAttemptAt: new Date(Date.now() + Math.min(err.retryMs ?? RETRY_MS[attempts - 1], 3600 * 1000)),
    });
  }
}

// Apagar não marca FAILED: o "reenviar falhas" publicaria de novo o aviso que devia sumir
async function removeRow(row, cfg) {
  const gone = (lastError = null) => finish(row, { status: "DELETED", messageId: null, lastError: lastError && cut(lastError, 300) });
  if (!row.messageId) return gone();
  if (!cfg.enabled || !cfg.token) return gone("Bot desligado: não foi possível apagar do canal");
  try {
    await discordRequest(cfg.token, `/channels/${row.channelId}/messages/${row.messageId}`, { method: "DELETE" });
    return gone();
  } catch (err) {
    if (err.code === 10008) return gone();
    console.error("[discord]", err.message);
    const attempts = row.attempts + 1;
    if (!retryable(err) || attempts > RETRY_MS.length) return gone(err.message);
    await finish(row, {
      attempts, lastError: cut(err.message, 300),
      nextAttemptAt: new Date(Date.now() + Math.min(err.retryMs ?? RETRY_MS[attempts - 1], 3600 * 1000)),
    });
  }
}

export async function discordDeliveryStatus() {
  const since = new Date(Date.now() - DAY_MS);
  const [pending, failed24h, sent24h, lastSent, lastFail] = await Promise.all([
    prisma.discordMessage.count({ where: { status: { in: QUEUED } } }),
    prisma.discordMessage.count({ where: { status: "FAILED", updatedAt: { gte: since } } }),
    prisma.discordMessage.count({ where: { status: "SENT", sentAt: { gte: since } } }),
    prisma.discordMessage.findFirst({ where: { sentAt: { not: null } }, orderBy: { sentAt: "desc" }, select: { sentAt: true } }),
    prisma.discordMessage.findFirst({ where: { status: "FAILED" }, orderBy: { updatedAt: "desc" }, select: { updatedAt: true, lastError: true } }),
  ]);
  return {
    pending, failed24h, sent24h,
    lastSentAt: lastSent?.sentAt ?? null,
    lastError: lastFail ? { at: lastFail.updatedAt, text: lastFail.lastError } : null,
  };
}

// Devolve à fila o que falhou nas últimas 24h (ex.: depois de corrigir a permissão do bot no canal)
export async function retryFailedDiscord() {
  const now = new Date();
  const { count } = await prisma.discordMessage.updateMany({
    where: { status: "FAILED", updatedAt: { gte: new Date(now - DAY_MS) } },
    // createdAt recomeça para o aviso não expirar de novo na primeira tentativa
    data: { status: "PENDING", attempts: 0, nextAttemptAt: now, lastError: null, createdAt: now, version: { increment: 1 } },
  });
  if (count) kickDiscord();
  return count;
}

export async function cleanupDiscord(now = new Date()) {
  await prisma.discordMessage.deleteMany({ where: { createdAt: { lt: new Date(now - KEEP_MS) }, status: { notIn: QUEUED } } });
}

// ── Mensagens ─────────────────────────────────────────────────────────────────

export const escapeMd = (text) => String(text ?? "").replace(/[\\*_~`|>#[\]()<:@]/g, "\\$&");

export const unix = (date) => Math.floor(new Date(date).getTime() / 1000);
// O Discord mostra no fuso de quem lê, com a contagem viva ("há 5 minutos")
const stamp = (date) => `<t:${unix(date)}:f> (<t:${unix(date)}:R>)`;

const subject = (t, max = 100) => escapeMd(cut(t.subcategory?.name ?? t.category?.name ?? "Chamado", max));
export const ticketUrl = (t, base) => (base ? `${base}/painel/chamado/${t.id}` : null);
const iso = (at) => new Date(at ?? Date.now()).toISOString();

export const linkButton = (label, url) => ({ type: 2, style: 5, label, url });
export const actionRow = (buttons) => (buttons.length ? [{ type: 1, components: buttons }] : []);

// Marca o cargo só nos avisos que pedem atenção já; nenhuma outra menção (nem @everyone escrito por alguém) passa
export function withMention(content, roleId) {
  return roleId
    ? { content: `<@&${roleId}> ${content}`, allowed_mentions: { parse: [], roles: [roleId] } }
    : { content, allowed_mentions: { parse: [] } };
}

const CLOSED = ["COMPLETED", "CANCELADO"];
const TICKET_STATE = {
  OPEN: "🆕 Aberto", VIEWED: "👀 Assumido", EN_ROUTE: "🚗 A caminho", IN_SERVICE: "🔧 Em atendimento",
  PAUSADO: "⏸️ Pausado", MANUTENCAO: "🛠️ Em manutenção", COMPLETED: "✅ Concluído", CANCELADO: "🚫 Cancelado",
};

function ticketState(t) {
  if (t.approvalStatus === "PENDING") return "⏳ Aguardando aprovação";
  if (t.status === "PAUSADO" && t.pauseFlag?.label) return `⏸️ ${escapeMd(cut(t.pauseFlag.label, 40))}`;
  const label = TICKET_STATE[t.status] ?? t.status;
  return t.status === "COMPLETED" && t.completedAt ? `${label} <t:${unix(t.completedAt)}:R>` : label;
}

// "Assumir" só faz sentido enquanto ninguém pegou o chamado (e com os botões ligados)
const canAssume = (t, interactive) => interactive && t.status === "OPEN" && !t.assignedTechId && !["PENDING", "REJECTED"].includes(t.approvalStatus);

// opts: at (horário do aviso, fixo nas edições), interactive (botões ligados), mention (cargo marcado)
function ticketBody({ content, color, ticket, base, description, fields = [], opts = {} }) {
  const url = ticketUrl(ticket, base);
  const closed = CLOSED.includes(ticket.status);
  return {
    ...withMention(content, opts.mention),
    embeds: [{
      title: `${ticket.ticketNumber} · ${subject(ticket)}`,
      ...(url ? { url } : {}),
      ...(description ? { description } : {}),
      color: closed ? COLOR.closed : color,
      fields: [
        ...fields,
        ...(ticket.status ? [{ name: "Situação", value: ticketState(ticket), inline: true }] : []),
        { name: "Setor", value: escapeMd(cut(ticket.department || "—", 200)), inline: true },
        { name: "Prioridade", value: PRIORITY_LABEL[ticket.priority] ?? ticket.priority ?? "—", inline: true },
        { name: "Responsável", value: escapeMd(cut(ticket.assignedTech?.name || "Sem responsável", 200)), inline: true },
      ],
      footer: { text: `HubGTI · ${ticket.nucleoResponsavel}` },
      timestamp: iso(opts.at),
    }],
    components: actionRow([
      ...(canAssume(ticket, opts.interactive) ? [{ type: 2, style: 1, label: "Assumir", custom_id: `assume:${ticket.id}` }] : []),
      ...(url ? [linkButton("Abrir chamado", url)] : []),
    ]),
  };
}

const SLA_KIND = {
  warn:           { icon: "🟡", label: "SLA prestes a vencer",    color: COLOR.warn,   event: "slaWarn",   field: "Vence em",           deadline: "slaDeadline" },
  breach:         { icon: "🔴", label: "SLA estourado",           color: COLOR.breach, event: "slaBreach", field: "Venceu em",          deadline: "slaDeadline" },
  responseBreach: { icon: "🟠", label: "1º atendimento atrasado", color: COLOR.breach, event: "slaBreach", field: "Prazo para assumir", deadline: "slaResponseDeadline" },
};

export function buildSlaMessage(kind, ticket, base, opts = {}) {
  const k = SLA_KIND[kind];
  return ticketBody({
    ticket, base, color: k.color, opts,
    content: `${k.icon} **${k.label}** — ${ticket.ticketNumber}`,
    fields: [{ name: k.field, value: ticket[k.deadline] ? stamp(ticket[k.deadline]) : "—", inline: false }],
  });
}

export function buildSlaDigest(nucleo, items, base, opts = {}) {
  const lines = items.slice(0, DIGEST_LINES).map(({ kind, ticket }) => {
    const k = SLA_KIND[kind];
    const url = ticketUrl(ticket, base);
    const number = url ? `[${ticket.ticketNumber}](${url})` : ticket.ticketNumber;
    return `${k.icon} ${number} · ${subject(ticket, 60)} · ${k.label} · <t:${unix(ticket[k.deadline])}:R>`;
  });
  if (items.length > DIGEST_LINES) lines.push(`… e mais ${items.length - DIGEST_LINES}`);
  // Ícone e cor do pior item: só "vencendo" não é vermelho
  const severe = items.some((i) => i.kind !== "warn");
  return {
    ...withMention(`${severe ? "🔴" : "🟡"} **${items.length} avisos de SLA** — ${nucleo}`, opts.mention),
    embeds: [{ description: lines.join("\n"), color: severe ? COLOR.breach : COLOR.warn, footer: { text: `HubGTI · ${nucleo}` }, timestamp: iso(opts.at) }],
    components: [],
  };
}

export function snippetOf(content) {
  return content.startsWith(IMG_PREFIX) ? "📷 Imagem" : escapeMd(cut(content.trim().replace(/\s+/g, " "), SNIPPET_MAX));
}

export function buildChatMessage(ticket, snippets, count, base, showDetails, opts = {}) {
  const who = showDetails && ticket.requesterName ? escapeMd(cut(ticket.requesterName, 120)) : "O solicitante";
  const head = count > 1 ? `${who} enviou ${count} mensagens no chat.` : `${who} respondeu no chat.`;
  return ticketBody({
    ticket, base, color: COLOR.message, opts,
    content: `💬 **Resposta no chat** — ${ticket.ticketNumber}`,
    description: showDetails ? [head, ...snippets.map((s) => `> ${s}`)].join("\n") : head,
  });
}

export function buildCreatedMessage(ticket, base, showDetails, opts = {}) {
  const urgent = ticket.priority === "URGENT";
  const text = showDetails && ticket.freeTextDescription ? escapeMd(cut(ticket.freeTextDescription.trim().replace(/\s+/g, " "), 500)) : "";
  const who = showDetails && ticket.requesterName ? `Aberto por ${escapeMd(cut(ticket.requesterName, 120))}.` : "";
  return ticketBody({
    ticket, base, color: urgent ? COLOR.breach : COLOR.created, opts,
    content: `${urgent ? "🚨" : "🆕"} **${urgent ? "Chamado urgente" : "Novo chamado"}** — ${ticket.ticketNumber}`,
    description: [who, text && `> ${text}`].filter(Boolean).join("\n") || undefined,
  });
}

export async function sendDiscordTest(token, channelId, nucleo, actorName) {
  const bot = await discordRequest(token, "/users/@me");
  const channel = await discordRequest(token, `/channels/${channelId}`);
  const sent = await discordRequest(token, `/channels/${channelId}/messages`, {
    method: "POST",
    body: {
      content: "✅ **Teste do HubGTI**",
      embeds: [{
        description: `Os avisos do **${escapeMd(nucleo)}** vão chegar neste canal.`,
        color: COLOR.test, footer: { text: `HubGTI · teste enviado por ${actorName}` }, timestamp: new Date().toISOString(),
      }],
      allowed_mentions: { parse: [] },
    },
  });
  // Sem "Inserir links" o Discord aceita a mensagem mas descarta o quadro (e, nos avisos, o botão)
  const noEmbeds = Array.isArray(sent?.embeds) && sent.embeds.length === 0;
  return {
    bot: bot.username, channel: channel.name ?? null,
    ...(noEmbeds ? { warning: "A mensagem saiu sem o quadro: dê ao bot a permissão Inserir links nesse canal" } : {}),
  };
}

// ── Conversa (avisos que se juntam) ───────────────────────────────────────────

// Mensagens seguidas de quem pediu, dentro da janela e sem resposta da equipe no meio, editam o mesmo aviso
// (editar não notifica ninguém no Discord); depois disso sai outro. answeredSince(data) → a equipe respondeu?
export async function discordChat({ channelId, kind, refType, refId, at, snippet, answeredSince, build }) {
  const when = new Date(at);
  const prev = await prisma.discordMessage.findFirst({
    where: { refType, refId, kind, channelId, createdAt: { gte: new Date(when - DAY_MS) } },
    orderBy: { id: "desc" },
  });
  const st = prev ? parse(prev.state) : null;
  const last = st?.last ? new Date(st.last) : null;
  const open = prev && (prev.messageId || prev.status === "PENDING");
  if (open && last && when - last <= CHAT_WINDOW_MS && !(await answeredSince(last))) {
    const state = { ...st, snippets: [...(st.snippets ?? []), snippet].slice(-5), count: (st.count ?? 1) + 1, last: when };
    await reviseDiscord(prev, build(state), state);
    return;
  }
  const state = { snippets: [snippet], count: 1, at: when, last: when };
  await queueDiscord({ channelId, kind, refType, refId, body: build(state), state });
}

// ── Avisos de chamado ─────────────────────────────────────────────────────────

const TICKET_SELECT = {
  id: true, ticketNumber: true, department: true, priority: true, nucleoResponsavel: true, requesterName: true,
  status: true, approvalStatus: true, assignedTechId: true, completedAt: true, freeTextDescription: true,
  slaDeadline: true, slaResponseDeadline: true,
  category: { select: { name: true } }, subcategory: { select: { name: true } }, assignedTech: { select: { name: true } },
  pauseFlag: { select: { label: true } },
};

// O mesmo endereço público dos links do WhatsApp (Sistema → WhatsApp); vazio = CORS_ORIGIN
export async function discordBaseUrl() {
  return (await getWahaConfig()).publicUrl || osWebhookBaseUrl();
}

const ctxOf = async (cfg) => ({ base: await discordBaseUrl(), showDetails: cfg.showDetails, interactive: !!cfg.publicKey });

// Como refazer cada aviso de chamado a partir do chamado atual (state guarda o que não está no chamado)
const TICKET_KINDS = {
  warn: (t, c, s) => buildSlaMessage("warn", t, c.base, { ...s, interactive: c.interactive }),
  breach: (t, c, s) => buildSlaMessage("breach", t, c.base, { ...s, interactive: c.interactive }),
  responseBreach: (t, c, s) => buildSlaMessage("responseBreach", t, c.base, { ...s, interactive: c.interactive }),
  created: (t, c, s) => buildCreatedMessage(t, c.base, c.showDetails, { ...s, interactive: c.interactive }),
  chat: (t, c, s) => buildChatMessage(t, s.snippets ?? [], s.count ?? 1, c.base, c.showDetails, { at: s.at, interactive: c.interactive }),
};

const isSevere = (kind) => kind !== "warn";

// Chamado excluído: os avisos dele perdem botões e link (o "Assumir" apontaria para um chamado que não existe)
export async function discordTicketDeleted(ticketId, ticketNumber) {
  try {
    if (!ticketId) return;
    const rows = await prisma.discordMessage.findMany({
      where: { refType: "TICKET", refId: Number(ticketId), status: { notIn: ["DELETE", "DELETED"] }, createdAt: { gte: new Date(Date.now() - KEEP_MS) } },
      orderBy: { id: "asc" },
    });
    if (rows.length === 0) return;
    const cfg = await getDiscordConfig();
    if (!cfg.enabled || !cfg.token) return;
    const body = {
      content: "",
      allowed_mentions: { parse: [] },
      embeds: [{ title: `${escapeMd(ticketNumber ?? "")} · chamado excluído`, description: "Este chamado foi excluído no HubGTI.", color: COLOR.closed }],
      components: [],
    };
    for (const row of rows) await reviseDiscord(row, body, null);
  } catch (err) {
    console.error("[discord]", err.message);
  }
}

// alerts: [{ kind: "warn" | "breach" | "responseBreach", ticketId }], tudo o que uma passada do SLA encontrou
export async function discordSla(alerts) {
  try {
    if (alerts.length === 0) return;
    const cfg = await getDiscordConfig();
    const wanted = alerts.filter((a) => discordReady(cfg, SLA_KIND[a.kind].event));
    if (wanted.length === 0) return;
    const ctx = await ctxOf(cfg);
    const tickets = await prisma.ticket.findMany({ where: { id: { in: wanted.map((a) => a.ticketId) } }, select: TICKET_SELECT });
    const byId = new Map(tickets.map((t) => [t.id, t]));
    // O chamado pode ter sido concluído entre a marca do estouro e agora
    const found = wanted
      .map((a) => ({ kind: a.kind, ticket: byId.get(a.ticketId) }))
      .filter((i) => i.ticket && !CLOSED.includes(i.ticket.status));
    const at = new Date();

    for (const nucleo of DISCORD_NUCLEOS) {
      const channelId = cfg.channels[nucleo];
      const items = found.filter((i) => i.ticket?.nucleoResponsavel === nucleo);
      if (!channelId || items.length === 0) continue;
      const role = cfg.mentions.slaBreach ? cfg.roles[nucleo] || null : null;
      if (items.length >= DIGEST_FROM) {
        const mention = items.some((i) => isSevere(i.kind)) ? role : null;
        const state = { ticketIds: items.map((i) => i.ticket.id) };
        await queueDiscord({ channelId, kind: "slaDigest", body: buildSlaDigest(nucleo, items, ctx.base, { at, mention }), state });
        continue;
      }
      for (const i of items) {
        const state = { at, mention: isSevere(i.kind) ? role : null };
        await queueDiscord({ channelId, kind: i.kind, refType: "TICKET", refId: i.ticket.id, body: TICKET_KINDS[i.kind](i.ticket, ctx, state), state });
      }
    }
  } catch (err) {
    console.error("[discord]", err.message);
  }
}

const PRIORITY_RANK = { LOW: 0, MEDIUM: 1, HIGH: 2, URGENT: 3 };
const MIN_RANK = { ALL: 0, HIGH: 2, URGENT: 3 };

// Chamado novo no canal do núcleo. Com aprovação, sai quando for aprovado (a equipe não pode mexer antes).
export async function discordTicketCreated(ticketId) {
  try {
    const cfg = await getDiscordConfig();
    if (!discordReady(cfg, "created")) return;
    const ticket = await prisma.ticket.findUnique({ where: { id: ticketId }, select: TICKET_SELECT });
    if (!ticket || ["PENDING", "REJECTED"].includes(ticket.approvalStatus)) return;
    const channelId = cfg.channels[ticket.nucleoResponsavel];
    if (!channelId) return;
    if ((PRIORITY_RANK[ticket.priority] ?? 1) < MIN_RANK[cfg.createdMin]) return;
    if (await prisma.discordMessage.findFirst({ where: { refType: "TICKET", refId: ticket.id, kind: "created" }, select: { id: true } })) return;
    const mention = cfg.mentions.urgent && ticket.priority === "URGENT" ? cfg.roles[ticket.nucleoResponsavel] || null : null;
    const state = { at: new Date(), mention };
    await queueDiscord({ channelId, kind: "created", refType: "TICKET", refId: ticket.id, body: TICKET_KINDS.created(ticket, await ctxOf(cfg), state), state });
  } catch (err) {
    console.error("[discord]", err.message);
  }
}

// Publicado ou ainda na fila (inclusive no meio do envio: a versão nova faz o drain apagar depois de publicar) vai
// para DELETE; o que falhou e nunca saiu só é dado como apagado
async function clearTicketNotices(rows) {
  const queued = rows.filter((r) => r.messageId || r.status === "PENDING").map((r) => r.id);
  const never = rows.filter((r) => !queued.includes(r.id)).map((r) => r.id);
  if (queued.length) {
    await prisma.discordMessage.updateMany({
      where: { id: { in: queued } },
      data: { status: "DELETE", attempts: 0, nextAttemptAt: new Date(), lastError: null, version: { increment: 1 } },
    });
    kickDiscord();
  }
  if (never.length) await prisma.discordMessage.updateMany({ where: { id: { in: never } }, data: { status: "DELETED", version: { increment: 1 } } });
}

// Varredura: avisos ainda no canal de chamados já encerrados (os de antes da limpeza existir, ou de um caminho que
// encerrou sem chamar discordTicketChanged) saem pela mesma fila
export async function sweepClosedTicketNotices() {
  try {
    const rows = await prisma.discordMessage.findMany({
      where: {
        refType: "TICKET", kind: { in: Object.keys(TICKET_KINDS) },
        status: { notIn: ["DELETE", "DELETED"] }, createdAt: { gte: new Date(Date.now() - KEEP_MS) },
      },
      orderBy: { id: "asc" },
    });
    if (rows.length === 0) return 0;
    const closed = await prisma.ticket.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.refId))] }, status: { in: CLOSED } },
      select: { id: true },
    });
    const ids = new Set(closed.map((t) => t.id));
    const stale = rows.filter((r) => ids.has(r.refId));
    if (stale.length) await clearTicketNotices(stale);
    return stale.length;
  } catch (err) {
    console.error("[discord]", err.message);
    return 0;
  }
}

export async function discordTicketMessage(ticketId, message) {
  try {
    const cfg = await getDiscordConfig();
    if (!discordReady(cfg, "message")) return;
    const [ticket, ctx] = await Promise.all([prisma.ticket.findUnique({ where: { id: ticketId }, select: TICKET_SELECT }), ctxOf(cfg)]);
    const channelId = cfg.channels[ticket?.nucleoResponsavel];
    if (!channelId || CLOSED.includes(ticket.status)) return;
    await discordChat({
      channelId, kind: "chat", refType: "TICKET", refId: ticket.id, at: message.createdAt, snippet: snippetOf(message.content),
      answeredSince: (since) => prisma.ticketMessage.findFirst({ where: { ticketId: ticket.id, fromUser: false, createdAt: { gte: since } }, select: { id: true } }),
      build: (state) => TICKET_KINDS.chat(ticket, ctx, state),
    });
  } catch (err) {
    console.error("[discord]", err.message);
  }
}

// O chamado andou (assumido, pausado, transferido...): os avisos dele no Discord passam a mostrar a situação atual
// (e perdem o botão "Assumir"). Editar não notifica ninguém. Concluído ou cancelado: os avisos saem do canal.
export async function discordTicketChanged(ticketId) {
  try {
    if (!ticketId) return;
    const rows = await prisma.discordMessage.findMany({
      where: {
        refType: "TICKET", refId: Number(ticketId), kind: { in: Object.keys(TICKET_KINDS) },
        status: { notIn: ["DELETE", "DELETED"] }, createdAt: { gte: new Date(Date.now() - KEEP_MS) },
      },
      orderBy: { id: "asc" },
    });
    if (rows.length === 0) return;
    const ticket = await prisma.ticket.findUnique({ where: { id: Number(ticketId) }, select: TICKET_SELECT });
    if (!ticket) return;
    if (CLOSED.includes(ticket.status)) return await clearTicketNotices(rows);
    const cfg = await getDiscordConfig();
    if (!cfg.enabled || !cfg.token) return;
    const ctx = await ctxOf(cfg);
    for (const row of rows) await reviseDiscord(row, TICKET_KINDS[row.kind](ticket, ctx, parse(row.state)));
  } catch (err) {
    console.error("[discord]", err.message);
  }
}
