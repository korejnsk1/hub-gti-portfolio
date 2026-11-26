import { prisma } from "../config/prisma.js";
import { statusByKey } from "./sectorFlow.js";
import { osNucleos } from "./discordDigest.js";
import {
  COLOR, PRIORITY_LABEL, actionRow, cut, discordBaseUrl, discordChat, discordReady, escapeMd, getDiscordConfig, linkButton,
  queueDiscord, reviseDiscord, snippetOf, unix,
} from "./discord.js";

// Avisos do Discord fora dos chamados: Ordens de Serviço (no canal dos núcleos do tipo) e solicitações dos
// módulos de setor (no canal do módulo). Mesma fila e mesma regra dos chamados: o aviso é editado quando a OS ou
// a solicitação anda, e nada aqui lança erro para quem chamou.

const KEEP_MS = 30 * 24 * 3600 * 1000;
const parse = (text) => {
  try { return JSON.parse(text) || {}; } catch { return {}; }
};
const iso = (at) => new Date(at ?? Date.now()).toISOString();

// ── Ordens de Serviço ─────────────────────────────────────────────────────────

const OS_STATE = { ABERTA: "🆕 Aberta", EM_ANDAMENTO: "🔧 Em andamento", CONCLUIDA: "✅ Concluída", CANCELADA: "🚫 Cancelada" };
const OS_SELECT = {
  id: true, osNumber: true, status: true, concludedAt: true,
  tipo: { select: { name: true, nucleos: true } }, unit: { select: { name: true } },
  tecnicos: { select: { user: { select: { name: true } } } },
  tickets: { select: { ticket: { select: { ticketNumber: true, nucleoResponsavel: true } } } },
};

export function buildOsMessage(os, nucleo, base, opts = {}) {
  const url = base ? `${base}/painel/os/${os.id}` : null;
  const closed = ["CONCLUIDA", "CANCELADA"].includes(os.status);
  const techs = os.tecnicos.map((t) => t.user.name).join(", ");
  const tickets = os.tickets.map((l) => l.ticket?.ticketNumber).filter(Boolean).join(", ");
  const state = OS_STATE[os.status] ?? os.status;
  return {
    content: `🛠️ **Nova OS** — ${os.osNumber}`,
    embeds: [{
      title: `${os.osNumber} · ${escapeMd(cut(os.tipo?.name ?? "Ordem de Serviço", 100))}`,
      ...(url ? { url } : {}),
      color: closed ? COLOR.closed : COLOR.created,
      fields: [
        { name: "Situação", value: os.status === "CONCLUIDA" && os.concludedAt ? `${state} <t:${unix(os.concludedAt)}:R>` : state, inline: true },
        { name: "Unidade", value: escapeMd(cut(os.unit?.name || "—", 200)), inline: true },
        { name: "Técnicos", value: escapeMd(cut(techs || "Sem técnico", 500)), inline: true },
        ...(tickets ? [{ name: "Chamados", value: cut(tickets, 500), inline: false }] : []),
      ],
      footer: { text: `HubGTI · ${nucleo}` },
      timestamp: iso(opts.at),
    }],
    components: actionRow(url ? [linkButton("Abrir OS", url)] : []),
    allowed_mentions: { parse: [] },
  };
}

export async function discordOsCreated(osId) {
  try {
    const cfg = await getDiscordConfig();
    if (!discordReady(cfg, "os")) return;
    const os = await prisma.workOrder.findUnique({ where: { id: osId }, select: OS_SELECT });
    if (!os) return;
    const base = await discordBaseUrl();
    const at = new Date();
    for (const nucleo of osNucleos(os)) {
      const channelId = cfg.channels[nucleo];
      if (!channelId) continue;
      await queueDiscord({ channelId, kind: "os", refType: "OS", refId: os.id, body: buildOsMessage(os, nucleo, base, { at }), state: { at, nucleo } });
    }
  } catch (err) {
    console.error("[discord]", err.message);
  }
}

export async function discordOsChanged(osId) {
  try {
    const rows = await prisma.discordMessage.findMany({ where: { refType: "OS", refId: Number(osId), kind: "os", createdAt: { gte: new Date(Date.now() - KEEP_MS) } } });
    if (rows.length === 0) return;
    const cfg = await getDiscordConfig();
    if (!cfg.enabled || !cfg.token) return;
    const os = await prisma.workOrder.findUnique({ where: { id: Number(osId) }, select: OS_SELECT });
    if (!os) return;
    const base = await discordBaseUrl();
    for (const row of rows) {
      const st = parse(row.state);
      await reviseDiscord(row, buildOsMessage(os, st.nucleo, base, st));
    }
  } catch (err) {
    console.error("[discord]", err.message);
  }
}

// ── Módulos de setor ──────────────────────────────────────────────────────────

const REQUEST_SELECT = {
  id: true, number: true, sectorCode: true, typeName: true, categoryName: true, status: true, priority: true,
  requesterName: true, dueAt: true, approvalStatus: true, assignedTo: { select: { name: true } },
};
const sectorOf = (code) => prisma.sector.findUnique({ where: { code }, select: { code: true, name: true, statuses: true } });
const requestUrl = (base, r) => (base ? `${base}/setor/${r.sectorCode.toLowerCase()}/solicitacao/${r.id}` : null);

function requestBody({ sector, request, base, content, description, opts = {} }) {
  const url = requestUrl(base, request);
  const status = statusByKey(sector.statuses, request.status);
  return {
    content,
    embeds: [{
      title: `${request.number} · ${escapeMd(cut(request.typeName || "Solicitação", 100))}`,
      ...(url ? { url } : {}),
      ...(description ? { description } : {}),
      color: status?.final ? COLOR.closed : opts.color ?? COLOR.created,
      fields: [
        { name: "Situação", value: escapeMd(cut(status?.label ?? request.status, 100)), inline: true },
        ...(request.categoryName ? [{ name: "Categoria", value: escapeMd(cut(request.categoryName, 200)), inline: true }] : []),
        { name: "Prioridade", value: PRIORITY_LABEL[request.priority] ?? request.priority ?? "—", inline: true },
        { name: "Responsável", value: escapeMd(cut(request.assignedTo?.name || "Sem responsável", 200)), inline: true },
        ...(request.dueAt ? [{ name: "Prazo", value: `<t:${unix(request.dueAt)}:f> (<t:${unix(request.dueAt)}:R>)`, inline: false }] : []),
      ],
      footer: { text: `HubGTI · ${cut(sector.name, 100)}` },
      timestamp: iso(opts.at),
    }],
    components: actionRow(url ? [linkButton("Abrir solicitação", url)] : []),
    allowed_mentions: { parse: [] },
  };
}

export function buildSectorRequestMessage(sector, request, base, showDetails, opts = {}) {
  return requestBody({
    sector, request, base, opts,
    content: `🆕 **Nova solicitação** — ${request.number}`,
    description: showDetails && request.requesterName ? `Pedido por ${escapeMd(cut(request.requesterName, 120))}.` : undefined,
  });
}

export function buildSectorChatMessage(sector, request, state, base, showDetails, opts = {}) {
  const who = showDetails && request.requesterName ? escapeMd(cut(request.requesterName, 120)) : "Quem pediu";
  const count = state.count ?? 1;
  const head = count > 1 ? `${who} enviou ${count} mensagens.` : `${who} escreveu na conversa.`;
  return requestBody({
    sector, request, base, opts: { ...opts, color: COLOR.message },
    content: `💬 **Mensagem na solicitação** — ${request.number}`,
    description: showDetails ? [head, ...(state.snippets ?? []).map((s) => `> ${s}`)].join("\n") : head,
  });
}

// A equipe do módulo passou a ver a solicitação (aberta sem aprovação, ou aprovada)
export async function discordSectorCreated(sectorCode, requestId) {
  try {
    const cfg = await getDiscordConfig();
    const channelId = cfg.sectorChannels[sectorCode];
    if (!channelId || !discordReady(cfg, "sectorRequest")) return;
    const [sector, request, base] = await Promise.all([
      sectorOf(sectorCode), prisma.sectorRequest.findUnique({ where: { id: requestId }, select: REQUEST_SELECT }), discordBaseUrl(),
    ]);
    if (!sector || !request) return;
    if (await prisma.discordMessage.findFirst({ where: { refType: "SECTOR", refId: request.id, kind: "sector" }, select: { id: true } })) return;
    const at = new Date();
    await queueDiscord({
      channelId, kind: "sector", refType: "SECTOR", refId: request.id,
      body: buildSectorRequestMessage(sector, request, base, cfg.showDetails, { at }), state: { at },
    });
  } catch (err) {
    console.error("[discord]", err.message);
  }
}

export async function discordSectorMessage(sectorCode, requestId, message) {
  try {
    const cfg = await getDiscordConfig();
    const channelId = cfg.sectorChannels[sectorCode];
    if (!channelId || !discordReady(cfg, "sectorMessage")) return;
    const [sector, request, base] = await Promise.all([
      sectorOf(sectorCode), prisma.sectorRequest.findUnique({ where: { id: requestId }, select: REQUEST_SELECT }), discordBaseUrl(),
    ]);
    if (!sector || !request) return;
    await discordChat({
      channelId, kind: "sectorChat", refType: "SECTOR", refId: request.id, at: message.createdAt,
      snippet: message.content ? snippetOf(message.content) : "📎 Anexo",
      answeredSince: (since) => prisma.sectorRequestMessage.findFirst({ where: { requestId: request.id, fromRequester: false, createdAt: { gte: since } }, select: { id: true } }),
      build: (state) => buildSectorChatMessage(sector, request, state, base, cfg.showDetails, { at: state.at }),
    });
  } catch (err) {
    console.error("[discord]", err.message);
  }
}

export async function discordSectorChanged(sectorCode, requestId) {
  try {
    const rows = await prisma.discordMessage.findMany({
      where: { refType: "SECTOR", refId: Number(requestId), kind: { in: ["sector", "sectorChat"] }, createdAt: { gte: new Date(Date.now() - KEEP_MS) } },
    });
    if (rows.length === 0) return;
    const cfg = await getDiscordConfig();
    if (!cfg.enabled || !cfg.token) return;
    const [sector, request, base] = await Promise.all([
      sectorOf(sectorCode), prisma.sectorRequest.findUnique({ where: { id: Number(requestId) }, select: REQUEST_SELECT }), discordBaseUrl(),
    ]);
    if (!sector || !request) return;
    for (const row of rows) {
      const st = parse(row.state);
      await reviseDiscord(row, row.kind === "sector"
        ? buildSectorRequestMessage(sector, request, base, cfg.showDetails, st)
        : buildSectorChatMessage(sector, request, st, base, cfg.showDetails, { at: st.at }));
    }
  } catch (err) {
    console.error("[discord]", err.message);
  }
}
