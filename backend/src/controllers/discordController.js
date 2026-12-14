import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { createAuditLog } from "./auditController.js";
import { clientIp } from "../utils/clientIp.js";
import { getSlaPolicy } from "../utils/sla.js";
import {
  DISCORD_CREATED_MIN, DISCORD_EVENTS, DISCORD_MENTIONS, DISCORD_NUCLEOS, DiscordError, SECTOR_CODE_RE, discordBaseUrl,
  discordDeliveryStatus, getDiscordConfig, isClock, isPublicKey, isSnowflake, retryFailedDiscord, saveDiscordConfig, sendDiscordTest,
} from "../utils/discord.js";
import { sendDiscordDigest } from "../utils/discordDigest.js";
import { cleanDiscordChannels, cleanupChannels } from "../utils/discordCleanup.js";

const cleanToken = (v) => String(v ?? "").trim().replace(/^Bot\s+/i, "");
const snowflake = (what) => z.string().trim().refine((v) => v === "" || isSnowflake(v), `ID de ${what} inválido: copie o ID no Discord (só números)`);
const channelId = snowflake("canal");
const perNucleo = (schema) => z.object(Object.fromEntries(DISCORD_NUCLEOS.map((n) => [n, schema])));

const settingsSchema = z.object({
  enabled: z.boolean(),
  token: z.string().max(200),
  channels: perNucleo(channelId),
  events: z.object(Object.fromEntries(DISCORD_EVENTS.map((e) => [e, z.boolean()]))),
  showDetails: z.boolean(),
  roles: perNucleo(snowflake("cargo")),
  mentions: z.object(Object.fromEntries(DISCORD_MENTIONS.map((m) => [m, z.boolean()]))),
  createdMin: z.enum(DISCORD_CREATED_MIN),
  digest: z.object({ time: z.string().refine(isClock, "Horário do resumo inválido (use HH:MM)"), skipOffDays: z.boolean() }),
  sectorChannels: z.record(z.string().regex(SECTOR_CODE_RE, "Módulo inválido"), channelId),
  publicKey: z.string().trim().refine((v) => v === "" || isPublicKey(v), "Chave pública inválida: copie a Public Key do aplicativo (64 caracteres)"),
  cleanup: z.object({
    enabled: z.boolean(),
    time: z.string().refine(isClock, "Horário da limpeza inválido (use HH:MM)"),
    extraChannels: z.array(z.string().trim().refine(isSnowflake, "ID de canal inválido: copie o ID no Discord (só números)")).max(20),
  }),
}).partial();

const interactionsUrl = (base) => (base ? `${base}/api/discord/interactions` : null);

// GET /admin/discord — o token nunca volta para o navegador, só se está definido
export async function getDiscordSettings(req, res) {
  const [cfg, policy, baseUrl, delivery, sectors] = await Promise.all([
    getDiscordConfig(), getSlaPolicy(), discordBaseUrl(), discordDeliveryStatus(),
    prisma.sector.findMany({ where: { active: true }, select: { code: true, name: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
  ]);
  const { token, ...settings } = cfg;
  res.json({
    ...settings, tokenSet: !!token, slaEnabled: policy.enabled, baseUrl, interactionsUrl: interactionsUrl(baseUrl), delivery,
    sectors: sectors.filter((s) => s.code !== "GTI"),
  });
}

// PUT /admin/discord — token vazio ou ausente mantém o atual
export async function setDiscordSettings(req, res) {
  const parsed = settingsSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const before = await getDiscordConfig();
  const token = cleanToken(parsed.data.token);
  const input = { ...parsed.data, ...(parsed.data.publicKey !== undefined ? { publicKey: parsed.data.publicKey.toLowerCase() } : {}) };

  if (input.sectorChannels) {
    const codes = Object.keys(input.sectorChannels);
    const known = new Set((await prisma.sector.findMany({ where: { code: { in: codes } }, select: { code: true } })).map((s) => s.code));
    const unknown = codes.find((c) => !known.has(c));
    if (unknown) return res.status(400).json({ error: `Módulo ${unknown} não existe` });
    input.sectorChannels = Object.fromEntries(Object.entries(input.sectorChannels).filter(([, v]) => v));
  }

  const next = { ...before, ...input, token: token || before.token };
  if (next.enabled && !next.token) return res.status(400).json({ error: "Informe o token do bot para ativar os avisos" });
  if (next.enabled && !Object.values(next.channels).some(Boolean) && !Object.values(next.sectorChannels).some(Boolean)) {
    return res.status(400).json({ error: "Informe o canal de pelo menos um núcleo para ativar os avisos" });
  }

  await saveDiscordConfig({ ...input, token });

  const changed = [];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (before.enabled !== next.enabled) changed.push(next.enabled ? "ativado" : "desativado");
  if (next.token !== before.token) changed.push("token trocado");
  DISCORD_NUCLEOS.forEach((n) => { if (before.channels[n] !== next.channels[n]) changed.push(`canal do ${n}: ${next.channels[n] || "nenhum"}`); });
  if (DISCORD_EVENTS.some((e) => before.events[e] !== next.events[e])) changed.push("avisos enviados");
  if (before.showDetails !== next.showDetails) changed.push(next.showDetails ? "passa a mostrar nome e texto" : "deixa de mostrar nome e texto");
  if (!same(before.roles, next.roles) || !same(before.mentions, next.mentions)) changed.push("cargos marcados");
  if (before.createdMin !== next.createdMin) changed.push(`chamado novo: ${next.createdMin}`);
  if (!same(before.digest, next.digest)) changed.push(`resumo diário às ${next.digest.time}`);
  if (!same(before.sectorChannels, next.sectorChannels)) changed.push("canais dos módulos");
  if (before.publicKey !== next.publicKey) changed.push(next.publicKey ? "botões ligados" : "botões desligados");
  if (!same(before.cleanup, next.cleanup)) {
    changed.push(next.cleanup.enabled ? `limpeza diária às ${next.cleanup.time} (${next.cleanup.extraChannels.length} canal(is) extra(s))` : "limpeza diária desligada");
  }
  if (changed.length) {
    await createAuditLog(prisma, {
      actorId: req.user.id, actorName: req.user.name, action: "DISCORD_CONFIG", targetType: "Config",
      ip: clientIp(req), details: `Discord: ${changed.join("; ")}`,
    });
  }
  return getDiscordSettings(req, res);
}

// POST /admin/discord/test — manda uma mensagem de teste com os dados do formulário (ainda não salvos).
// nucleo pode ser um núcleo ou o código de um módulo (só para o texto da mensagem).
export async function testDiscord(req, res) {
  const { nucleo, channelId: channel } = req.body ?? {};
  const target = String(nucleo ?? "");
  if (!DISCORD_NUCLEOS.includes(target) && !SECTOR_CODE_RE.test(target)) return res.status(400).json({ error: "Núcleo inválido" });
  if (!isSnowflake(channel)) return res.status(400).json({ error: "Informe o ID do canal (só números)" });
  const token = cleanToken(req.body.token) || (await getDiscordConfig()).token;
  if (!token) return res.status(400).json({ error: "Informe o token do bot" });

  try {
    res.json({ ok: true, ...(await sendDiscordTest(token, channel, target, req.user.name)) });
  } catch (err) {
    console.error("[discord] teste:", err.message);
    res.status(502).json({ error: err instanceof DiscordError ? err.message : "Falha ao enviar pelo Discord" });
  }
}

// POST /admin/discord/retry — devolve à fila o que falhou nas últimas 24h
export async function retryDiscord(req, res) {
  const count = await retryFailedDiscord();
  res.json({ ok: true, count, delivery: await discordDeliveryStatus() });
}

// POST /admin/discord/digest { nucleo? } — manda o resumo do dia agora (com a configuração salva)
export async function sendDigestNow(req, res) {
  const cfg = await getDiscordConfig();
  if (!cfg.token) return res.status(400).json({ error: "Salve o token do bot antes" });
  const nucleo = req.body?.nucleo;
  if (nucleo && !DISCORD_NUCLEOS.includes(nucleo)) return res.status(400).json({ error: "Núcleo inválido" });
  if (!cfg.enabled) return res.status(400).json({ error: "Ative os avisos no Discord antes" });
  const sent = await sendDiscordDigest(new Date(), { cfg, only: nucleo ? [nucleo] : undefined });
  if (sent.length === 0) return res.status(400).json({ error: "Nenhum núcleo com canal salvo" });
  res.json({ ok: true, sent });
}

// POST /admin/discord/cleanup { channelId? } — apaga agora as mensagens dos canais da limpeza (ou de um deles)
export async function cleanDiscordNow(req, res) {
  const cfg = await getDiscordConfig();
  if (!cfg.enabled || !cfg.token) return res.status(400).json({ error: "Ative os avisos e salve o token do bot antes" });
  const channels = cleanupChannels(cfg);
  const only = req.body?.channelId ? String(req.body.channelId) : null;
  if (channels.length === 0) return res.status(400).json({ error: "Nenhum canal salvo para limpar" });
  if (only && !channels.includes(only)) return res.status(400).json({ error: "Esse canal não está entre os canais da limpeza" });
  const results = await cleanDiscordChannels({ cfg, only });
  const deleted = results.reduce((sum, r) => sum + r.deleted, 0);
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "DISCORD_CLEANUP", targetType: "Config",
    ip: clientIp(req), details: `Discord: limpeza manual de ${results.length} canal(is), ${deleted} mensagem(ns) apagada(s)`,
  });
  res.json({ ok: results.every((r) => !r.error), deleted, results });
}
