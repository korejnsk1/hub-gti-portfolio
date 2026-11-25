import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { createAuditLog } from "./auditController.js";
import { clientIp } from "../utils/clientIp.js";
import { getSlaPolicy } from "../utils/sla.js";
import {
  DISCORD_EVENTS, DISCORD_NUCLEOS, DiscordError, discordBaseUrl, getDiscordConfig, isSnowflake, saveDiscordConfig, sendDiscordTest,
} from "../utils/discord.js";

const cleanToken = (v) => String(v ?? "").trim().replace(/^Bot\s+/i, "");
const channelId = z.string().trim().refine((v) => v === "" || isSnowflake(v), "ID de canal inválido: copie o ID do canal no Discord (só números)");

const settingsSchema = z.object({
  enabled: z.boolean(),
  token: z.string().max(200),
  channels: z.object(Object.fromEntries(DISCORD_NUCLEOS.map((n) => [n, channelId]))),
  events: z.object(Object.fromEntries(DISCORD_EVENTS.map((e) => [e, z.boolean()]))),
  showDetails: z.boolean(),
}).partial();

// GET /admin/discord — o token nunca volta para o navegador, só se está definido
export async function getDiscordSettings(req, res) {
  const [cfg, policy, baseUrl] = await Promise.all([getDiscordConfig(), getSlaPolicy(), discordBaseUrl()]);
  const { token, ...settings } = cfg;
  res.json({ ...settings, tokenSet: !!token, slaEnabled: policy.enabled, baseUrl });
}

// PUT /admin/discord — token vazio ou ausente mantém o atual
export async function setDiscordSettings(req, res) {
  const parsed = settingsSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const before = await getDiscordConfig();
  const token = cleanToken(parsed.data.token);
  const next = { ...before, ...parsed.data, token: token || before.token };
  if (next.enabled && !next.token) return res.status(400).json({ error: "Informe o token do bot para ativar os avisos" });
  if (next.enabled && !Object.values(next.channels).some(Boolean)) {
    return res.status(400).json({ error: "Informe o canal de pelo menos um núcleo para ativar os avisos" });
  }

  await saveDiscordConfig({ ...parsed.data, token });

  const changed = [];
  if (before.enabled !== next.enabled) changed.push(next.enabled ? "ativado" : "desativado");
  if (next.token !== before.token) changed.push("token trocado");
  DISCORD_NUCLEOS.forEach((n) => { if (before.channels[n] !== next.channels[n]) changed.push(`canal do ${n}: ${next.channels[n] || "nenhum"}`); });
  if (DISCORD_EVENTS.some((e) => before.events[e] !== next.events[e])) changed.push("avisos enviados");
  if (before.showDetails !== next.showDetails) changed.push(next.showDetails ? "passa a mostrar nome e texto" : "deixa de mostrar nome e texto");
  if (changed.length) {
    await createAuditLog(prisma, {
      actorId: req.user.id, actorName: req.user.name, action: "DISCORD_CONFIG", targetType: "Config",
      ip: clientIp(req), details: `Discord: ${changed.join("; ")}`,
    });
  }
  return getDiscordSettings(req, res);
}

// POST /admin/discord/test — manda uma mensagem de teste com os dados do formulário (ainda não salvos)
export async function testDiscord(req, res) {
  const { nucleo, channelId: channel } = req.body ?? {};
  if (!DISCORD_NUCLEOS.includes(nucleo)) return res.status(400).json({ error: "Núcleo inválido" });
  if (!isSnowflake(channel)) return res.status(400).json({ error: "Informe o ID do canal (só números)" });
  const token = cleanToken(req.body.token) || (await getDiscordConfig()).token;
  if (!token) return res.status(400).json({ error: "Informe o token do bot" });

  try {
    res.json({ ok: true, ...(await sendDiscordTest(token, channel, nucleo, req.user.name)) });
  } catch (err) {
    console.error("[discord] teste:", err.message);
    res.status(502).json({ error: err instanceof DiscordError ? err.message : "Falha ao enviar pelo Discord" });
  }
}
