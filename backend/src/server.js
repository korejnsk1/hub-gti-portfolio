import "dotenv/config";
import http from "http";
import jwt from "jsonwebtoken";
import { Server as SocketServer } from "socket.io";
import { createApp } from "./app.js";
import { startApprovalTimeoutJob } from "./jobs/approvalTimeoutJob.js";
import { startNotificationCleanupJob } from "./jobs/notificationCleanupJob.js";
import { startSlaJob } from "./jobs/slaJob.js";
import { startDiscordJob } from "./jobs/discordJob.js";
import { startSwitchWebJob } from "./jobs/switchWebJob.js";
import { syncSectors } from "./sectors/index.js";
import { prisma } from "./config/prisma.js";
import { tokenVersionMatches } from "./utils/session.js";
import { roomsFor } from "./utils/socketRooms.js";

if (!process.env.JWT_SECRET) {
  console.error("FATAL: JWT_SECRET não está definido. Encerrando.");
  process.exit(1);
}
if (process.env.JWT_SECRET.length < 32) {
  console.warn("AVISO: JWT_SECRET muito curto — recomendado mínimo de 32 caracteres.");
}

const allowedOrigin = process.env.CORS_ORIGIN;
if (!allowedOrigin) {
  console.warn("AVISO: CORS_ORIGIN não definido — aceitando qualquer origem (somente dev)");
}

const app    = createApp();
const server = http.createServer(app);
const io     = new SocketServer(server, {
  cors: { origin: allowedOrigin || "*", credentials: true, methods: ["GET", "POST"] },
});

io.use(async (socket, next) => {
  const cookie = socket.handshake.headers.cookie || "";
  const match  = cookie.match(/hd_token=([^;]+)/);
  const token  = match?.[1];
  if (!token) return next(new Error("auth_required"));
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const dbUser = await prisma.user.findUnique({ where: { id: payload.id }, select: { active: true, tokenVersion: true } });
    if (!dbUser || !dbUser.active || !tokenVersionMatches(payload, dbUser)) return next(new Error("auth_invalid"));
    socket.user = payload;
    next();
  } catch {
    next(new Error("auth_invalid"));
  }
});

// Cada usuário entra na própria sala: as notificações vão só para quem deve recebê-las
io.on("connection", async (socket) => {
  if (socket.user?.id == null) return;
  const rooms = await roomsFor(socket.user.id).catch(() => []);
  if (rooms.length === 0) return socket.disconnect(true);
  socket.join(rooms);
});

app.set("io", io);

const PORT = Number(process.env.PORT || 3333);
server.listen(PORT, () => {
  console.log(`HelpDesk API rodando em http://localhost:${PORT}`);
  startApprovalTimeoutJob(io);
  startNotificationCleanupJob();
  startSlaJob(io);
  startDiscordJob();
  startSwitchWebJob();
  syncSectors().catch((err) => console.error("[setores] falha ao sincronizar módulos:", err));
});
