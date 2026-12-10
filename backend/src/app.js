import "express-async-errors";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { fileURLToPath } from "url";
import path from "path";
import routes from "./routes/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();
  // Quantos proxies ficam à frente do backend: 1 = só o nginx do frontend. Atrás de mais um
  // (ex: o Traefik do Coolify) use 2, senão req.ip vira o IP desse proxy e a auditoria e o
  // limite de tentativas de login enxergam todo mundo como um único endereço. Não use um valor
  // maior que o número real de proxies: o cliente passaria a poder forjar o próprio IP.
  app.set("trust proxy", Number(process.env.TRUST_PROXY) || 1);

  // No-op io — sobrescrito com o Socket.io real em server.js
  app.set("io", { emit: () => {}, to: () => ({ emit: () => {} }) });

  app.use(cors({
    origin: process.env.CORS_ORIGIN || "*",
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-AD-Session"],
    credentials: true,
  }));
  app.use(cookieParser());
  app.use(express.json({
    limit: "5mb",
    // A assinatura dos botões do Discord é sobre os bytes exatos do corpo
    verify: (req, _res, buf) => { if (req.originalUrl.startsWith("/api/discord/interactions")) req.rawBody = buf; },
  }));

  // Anexos das solicitações dos setores só saem pela rota autenticada do módulo
  app.use("/uploads/sector-files", (_req, res) => res.status(404).end());
  app.use("/uploads", express.static(path.join(__dirname, "../uploads")));
  app.get("/api/health", (_, res) => res.json({ ok: true, service: "helpdesk-orgao" }));
  app.use("/api", routes);

  app.use((err, req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: "Erro interno do servidor" });
  });

  return app;
}
