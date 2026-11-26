import { cleanupDiscord, kickDiscord } from "../utils/discord.js";
import { maybeSendDigest } from "../utils/discordDigest.js";

// Fila do Discord: retoma o que ficou pendente (reinício, Discord fora) e confere o horário do resumo do dia.
// Os envios em si são disparados na hora por quem gera o aviso; isto só cobre as esperas longas.

const TICK_MS = 60 * 1000;
const CLEANUP_MS = 6 * 3600 * 1000;

export function startDiscordJob() {
  let lastCleanup = 0;
  const tick = async () => {
    kickDiscord();
    try {
      await maybeSendDigest();
      if (Date.now() - lastCleanup > CLEANUP_MS) {
        lastCleanup = Date.now();
        await cleanupDiscord();
      }
    } catch (err) {
      console.error("[discord] job:", err.message);
    }
  };
  tick();
  setInterval(tick, TICK_MS);
}
