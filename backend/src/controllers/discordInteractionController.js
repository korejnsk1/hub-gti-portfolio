import crypto from "crypto";
import jwt from "jsonwebtoken";
import { prisma } from "../config/prisma.js";
import { createAuditLog } from "./auditController.js";
import { transitionTicket } from "./ticketController.js";
import { clientIp } from "../utils/clientIp.js";
import { effectiveRole } from "../utils/sector.js";
import { discordBaseUrl, getDiscordConfig } from "../utils/discord.js";

// Botões dos avisos do Discord. O Discord chama POST /api/discord/interactions (Interactions Endpoint URL do
// aplicativo) assinado com Ed25519; sem a chave pública configurada ou com assinatura inválida a rota responde 401
// (o próprio Discord testa isso ao salvar a URL). Quem clicou é identificado pela conta do Discord vinculada ao
// usuário do HubGTI (Meu perfil), e a ação passa pelo mesmo handler da tela, com as mesmas regras.

const SPKI_ED25519 = Buffer.from("302a300506032b6570032100", "hex");
const MAX_SKEW_S = 300;
// O Discord desiste da resposta em 3s: depois disso respondemos "pensando…" e editamos quando terminar
const QUICK_MS = 2_500;
const LINK_PURPOSE = "discord-link";
// Segredo próprio do link de vínculo: um token desses nunca vale como login (e vice-versa)
const linkSecret = () => `${process.env.JWT_SECRET}:${LINK_PURPOSE}`;

export function verifyDiscordSignature(publicKey, { signature, timestamp, rawBody }, now = Date.now()) {
  if (!publicKey || !rawBody || !/^[0-9a-f]{128}$/i.test(signature ?? "") || !/^\d{1,12}$/.test(timestamp ?? "")) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > MAX_SKEW_S) return false;
  try {
    const key = crypto.createPublicKey({ key: Buffer.concat([SPKI_ED25519, Buffer.from(publicKey, "hex")]), format: "der", type: "spki" });
    return crypto.verify(null, Buffer.concat([Buffer.from(timestamp), rawBody]), key, Buffer.from(signature, "hex"));
  } catch {
    return false;
  }
}

const EPHEMERAL = 64;
const reply = (content, components = []) => ({ type: 4, data: { content, flags: EPHEMERAL, components, allowed_mentions: { parse: [] } } });

// Roda um handler do Express sem HTTP, como se a pessoa tivesse clicado na tela
function runHandler(handler, req) {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ status: this.statusCode, body }); return this; },
      end() { resolve({ status: this.statusCode, body: null }); return this; },
    };
    Promise.resolve(handler({ headers: {}, query: {}, ...req }, res)).catch(reject);
  });
}

export const discordLinkToken = (discordUser) => jwt.sign(
  { purpose: LINK_PURPOSE, did: discordUser.id, dname: String(discordUser.global_name || discordUser.username || "").slice(0, 40) },
  linkSecret(),
  { expiresIn: "15m" },
);

async function linkPrompt(discordUser) {
  const base = await discordBaseUrl();
  if (!base) return reply("Sua conta do Discord não está vinculada ao HubGTI. Peça ao administrador para configurar a URL pública do HubGTI.");
  const url = `${base}/perfil?tab=avisos&discord=${discordLinkToken(discordUser)}`;
  return reply(
    "Sua conta do Discord ainda não está vinculada ao HubGTI. Abra o link abaixo já logado no HubGTI e confirme (vale por 15 minutos). Depois é só clicar de novo.",
    [{ type: 1, components: [{ type: 2, style: 5, label: "Vincular ao HubGTI", url }] }],
  );
}

async function assume(req, discordUser, ticketId) {
  const user = await prisma.user.findUnique({
    where: { discordUserId: discordUser.id },
    select: { id: true, name: true, role: true, active: true, sector: true, nucleoResponsavel: true, sectorMemberships: { select: { sectorCode: true } } },
  });
  if (!user?.active) return linkPrompt(discordUser);
  const role = effectiveRole(user);
  if (!["TECHNICIAN", "ADMIN"].includes(role)) return reply("Só técnicos da GTI podem assumir chamados.");
  const ticket = await prisma.ticket.findUnique({ where: { id: ticketId }, select: { ticketNumber: true } });
  if (!ticket) return reply("Chamado não encontrado.");

  const result = await runHandler(transitionTicket, {
    app: req.app, params: { id: String(ticketId) }, body: { toStatus: "VIEWED", assignedTechId: user.id },
    user: { id: user.id, name: user.name, role, sector: user.sector, sectors: user.sectorMemberships.map((m) => m.sectorCode), nucleoResponsavel: user.nucleoResponsavel },
  });
  if (result.status >= 400) return reply(`Não foi possível assumir o ${ticket.ticketNumber}: ${result.body?.error ?? "erro"}.`);
  return reply(`✅ Você assumiu o chamado ${ticket.ticketNumber}.`);
}

// POST /discord/interactions (sem login: quem autentica é a assinatura do Discord)
export async function discordInteractions(req, res) {
  const cfg = await getDiscordConfig();
  const signed = verifyDiscordSignature(cfg.publicKey, {
    signature: req.get("x-signature-ed25519"), timestamp: req.get("x-signature-timestamp"), rawBody: req.rawBody,
  });
  if (!signed) return res.status(401).json({ error: "invalid request signature" });

  const it = req.body ?? {};
  if (it.type === 1) return res.json({ type: 1 });
  if (it.type !== 3) return res.json(reply("Ação não suportada."));
  if (!cfg.enabled) return res.json(reply("Os avisos do HubGTI no Discord estão desligados."));

  // Os botões só existem nos canais configurados; de qualquer outro lugar, nada acontece
  const channels = new Set([...Object.values(cfg.channels), ...Object.values(cfg.sectorChannels)].filter(Boolean));
  if (!channels.has(String(it.channel_id))) return res.json(reply("Este canal não é do HubGTI."));
  const discordUser = it.member?.user ?? it.user;
  if (!discordUser?.id) return res.json(reply("Não foi possível identificar quem clicou."));

  const [action, rawId] = String(it.data?.custom_id ?? "").split(":");
  const ticketId = Number(rawId);
  if (action !== "assume" || !Number.isInteger(ticketId) || ticketId <= 0) return res.json(reply("Ação não suportada."));

  const work = assume(req, discordUser, ticketId).catch((err) => {
    console.error("[discord] botão:", err);
    return reply("Erro ao processar. Tente pelo HubGTI.");
  });
  let timer;
  const quick = await Promise.race([work, new Promise((resolve) => { timer = setTimeout(() => resolve(null), QUICK_MS); })]);
  clearTimeout(timer);
  if (quick) return res.json(quick);

  res.json({ type: 5, data: { flags: EPHEMERAL } });
  const done = await work;
  await fetch(`https://discord.com/api/v10/webhooks/${it.application_id}/${it.token}/messages/@original`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(done.data), signal: AbortSignal.timeout(10_000),
  }).catch((err) => console.error("[discord] resposta do botão:", err.cause?.code || err.name));
}

// POST /auth/discord-link { token } — o usuário logado confirma o link que o bot mandou só para ele no Discord.
// Se a conta do Discord estava em outro usuário, passa para este (quem tem a conta do Discord é quem clicou).
export async function linkDiscord(req, res) {
  let payload;
  try {
    payload = jwt.verify(String(req.body?.token ?? ""), linkSecret());
  } catch {
    return res.status(400).json({ error: "Link expirado ou inválido. Clique de novo no botão do Discord para receber outro." });
  }
  if (payload.purpose !== LINK_PURPOSE || !/^\d{17,20}$/.test(payload.did ?? "")) return res.status(400).json({ error: "Link inválido" });

  const previous = await prisma.user.findUnique({ where: { discordUserId: payload.did }, select: { id: true, name: true } });
  await prisma.$transaction([
    ...(previous && previous.id !== req.user.id ? [prisma.user.update({ where: { id: previous.id }, data: { discordUserId: null, discordName: null } })] : []),
    prisma.user.update({ where: { id: req.user.id }, data: { discordUserId: payload.did, discordName: payload.dname || null } }),
  ]);
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "DISCORD_LINK", targetType: "User", targetId: req.user.id,
    ip: clientIp(req),
    details: `Discord vinculado: ${payload.dname || payload.did}${previous && previous.id !== req.user.id ? ` (antes em ${previous.name})` : ""}`,
  });
  res.json({ ok: true, discord: { linked: true, name: payload.dname || null } });
}

// GET /auth/discord-link?token= — quem é a conta do link, para a tela pedir confirmação
export async function peekDiscordLink(req, res) {
  try {
    const payload = jwt.verify(String(req.query.token ?? ""), linkSecret());
    if (payload.purpose !== LINK_PURPOSE) throw new Error("purpose");
    res.json({ name: payload.dname || null });
  } catch {
    res.status(400).json({ error: "Link expirado ou inválido. Clique de novo no botão do Discord para receber outro." });
  }
}

// DELETE /auth/discord-link
export async function unlinkDiscord(req, res) {
  await prisma.user.update({ where: { id: req.user.id }, data: { discordUserId: null, discordName: null } });
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "DISCORD_LINK", targetType: "User", targetId: req.user.id,
    ip: clientIp(req), details: "Discord desvinculado",
  });
  res.json({ ok: true, discord: { linked: false, name: null } });
}
