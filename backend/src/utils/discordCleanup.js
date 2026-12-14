import { prisma } from "../config/prisma.js";
import { DiscordError, cut, discordRequest, getDiscordConfig } from "./discord.js";
import { manausDay } from "./discordDigest.js";

// Limpeza diária dos canais (Sistema → Discord): no horário escolhido (Manaus), apaga as mensagens dos canais dos
// núcleos, dos módulos e dos canais extras, de qualquer autor. Mensagens fixadas ficam. Se o servidor estiver fora
// no horário, limpa quando voltar, mas só até a meia-noite: na manhã seguinte apagaria o resumo do dia.

const LAST_KEY = "DISCORD_CLEANUP_LAST";
const DAY_MS = 24 * 3600 * 1000;
// O Discord só apaga em lote mensagens com menos de 14 dias; a folga cobre o relógio do servidor
const BULK_MAX_AGE_MS = 14 * DAY_MS - 3600 * 1000;
const PAGE = 100;
// Teto por canal por passada (5.000 mensagens): o que sobrar sai na limpeza seguinte
const MAX_PAGES = 50;
const MAX_RETRIES = 5;
const DISCORD_EPOCH = 1420070400000n;

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const toMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

// Data de criação de uma mensagem, tirada do próprio ID (snowflake)
export const snowflakeTime = (id) => Number((BigInt(id) >> 22n) + DISCORD_EPOCH);

// Canais limpos: os dos núcleos, os dos módulos e os extras, sem repetir
export function cleanupChannels(cfg) {
  const all = [...Object.values(cfg.channels), ...Object.values(cfg.sectorChannels), ...cfg.cleanup.extraChannels];
  return [...new Set(all.filter(Boolean))];
}

// Separa o que sai em lote (recente) do que sai uma a uma (antigo). Fixadas e posteriores ao início ficam.
export function planDeletion(messages, until, now = Date.now()) {
  const bulk = [];
  const single = [];
  for (const m of messages) {
    if (m.pinned) continue;
    const at = snowflakeTime(m.id);
    if (at > until) continue;
    (now - at < BULK_MAX_AGE_MS ? bulk : single).push(m.id);
  }
  return { bulk, single };
}

const PERMISSION = "O bot precisa das permissões Ver canal, Ver histórico de mensagens e Gerenciar mensagens nesse canal";

async function call(token, path, opts) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await discordRequest(token, path, opts);
    } catch (err) {
      if (err.code === 50013 || err.code === 50001) throw new DiscordError(PERMISSION, { status: err.status, code: err.code });
      const retry = err.status === 429 || err.status === 0 || err.status >= 500;
      if (!retry || attempt >= MAX_RETRIES) throw err;
      await sleep(Math.min(err.retryMs ?? 2000 * (attempt + 1), 30_000));
    }
  }
}

async function deleteOne(token, channelId, id) {
  try {
    await call(token, `/channels/${channelId}/messages/${id}`, { method: "DELETE" });
    return 1;
  } catch (err) {
    if (err.code === 10008) return 0;
    throw err;
  }
}

// Apaga do canal as mensagens criadas até `until`. Devolve quantas saíram.
export async function cleanChannel(token, channelId, until = Date.now()) {
  let before = null;
  let deleted = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const messages = await call(token, `/channels/${channelId}/messages?limit=${PAGE}${before ? `&before=${before}` : ""}`);
    if (!messages?.length) break;
    before = messages[messages.length - 1].id;
    const { bulk, single } = planDeletion(messages, until);
    for (let i = 0; i < bulk.length; i += PAGE) {
      const chunk = bulk.slice(i, i + PAGE);
      if (chunk.length === 1) {
        single.push(chunk[0]);
        continue;
      }
      await call(token, `/channels/${channelId}/messages/bulk-delete`, { method: "POST", body: { messages: chunk } });
      deleted += chunk.length;
    }
    for (const id of single) deleted += await deleteOne(token, channelId, id);
    if (messages.length < PAGE) break;
  }
  return deleted;
}

// Os avisos que estavam no canal não existem mais: a fila não tenta editá-los (aviso de chamado que mudar fica só no
// banco; conversa nova abre outro aviso) e o "reenviar falhas" não os republica
async function markCleared(channelId, until) {
  await prisma.discordMessage.updateMany({
    where: { channelId, messageId: { not: null }, status: { in: ["SENT", "FAILED"] }, sentAt: { lte: new Date(until) } },
    data: { status: "DELETED", messageId: null, lastError: "Apagado na limpeza do canal", version: { increment: 1 } },
  });
}

// Limpa os canais agora (job ou botão). only = um canal específico. Falha num canal não impede os outros.
export async function cleanDiscordChannels({ cfg, only, now = new Date() } = {}) {
  const config = cfg ?? (await getDiscordConfig());
  const until = now.getTime();
  const channels = only ? [only] : cleanupChannels(config);
  const results = [];
  for (const channelId of channels) {
    try {
      const deleted = await cleanChannel(config.token, channelId, until);
      await markCleared(channelId, until);
      results.push({ channelId, deleted });
    } catch (err) {
      console.error(`[discord] limpeza do canal ${channelId}:`, err.message);
      results.push({ channelId, deleted: 0, error: cut(err.message, 300) });
    }
  }
  return results;
}

// Chamado a cada minuto pelo job. Grava o dia antes de limpar (só um processo ganha), então um reinício não repete.
export async function maybeCleanDiscord(now = new Date()) {
  const cfg = await getDiscordConfig();
  if (!cfg.enabled || !cfg.token || !cfg.cleanup.enabled) return null;
  const { date, minutes } = manausDay(now);
  if (minutes < toMin(cfg.cleanup.time)) return null;

  await prisma.configFlag.upsert({ where: { key: LAST_KEY }, update: {}, create: { key: LAST_KEY, value: "" } });
  const { count } = await prisma.configFlag.updateMany({ where: { key: LAST_KEY, NOT: { value: date } }, data: { value: date } });
  if (count === 0) return null;
  const results = await cleanDiscordChannels({ cfg, now });
  console.log(`[discord] limpeza diária: ${results.map((r) => `${r.channelId}=${r.error ? "erro" : r.deleted}`).join(", ") || "nenhum canal"}`);
  return results;
}
