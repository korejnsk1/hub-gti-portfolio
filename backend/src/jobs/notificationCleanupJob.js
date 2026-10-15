import { prisma } from "../config/prisma.js";

// Mantém o histórico enxuto: lidas com mais de 30 dias e qualquer uma com mais de 90 saem.
const DAY = 24 * 60 * 60 * 1000;
const EVERY = 6 * 60 * 60 * 1000;

export async function cleanupNotifications() {
  const now = Date.now();
  const { count } = await prisma.notification.deleteMany({
    where: {
      OR: [
        { readAt: { not: null }, createdAt: { lt: new Date(now - 30 * DAY) } },
        { createdAt: { lt: new Date(now - 90 * DAY) } },
      ],
    },
  });
  return count;
}

export function startNotificationCleanupJob() {
  const run = () => cleanupNotifications().catch((err) => console.error("Erro ao limpar notificações:", err));
  run();
  setInterval(run, EVERY);
}
