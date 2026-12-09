import jwt from "jsonwebtoken";
import { prisma } from "../config/prisma.js";
import { effectiveRole, sectorAccess } from "../utils/sector.js";
import { tokenVersionMatches } from "../utils/session.js";

function extractToken(req) {
  if (req.cookies?.hd_token) return req.cookies.hd_token;
  const [, token] = (req.headers.authorization || "").split(" ");
  return token || null;
}

// Rotas acessíveis mesmo quando mustChangePassword === true
const ALLOWED_WHILE_FORCED = ["/auth/change-password", "/auth/me", "/auth/logout"];

export async function authRequired(req, res, next) {
  const token = extractToken(req);
  if (!token) return res.status(401).json({ error: "Token ausente" });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);

    // Garante que role/active reflitam o estado atual do banco,
    // independente do que estava no JWT quando foi emitido
    const dbUser = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        role: true, active: true, nucleoResponsavel: true, sector: true,
        mustChangePassword: true, tokenVersion: true,
        sectorMemberships: { select: { sectorCode: true } },
      },
    });
    // tokenVersion muda quando a senha é trocada ou redefinida: derruba as sessões antigas
    if (!dbUser || !dbUser.active || !tokenVersionMatches(req.user, dbUser)) {
      return res.status(401).json({ error: "Token inválido ou expirado" });
    }
    // role = papel efetivo: técnico de módulo de setor vira SECTOR_STAFF e deixa de passar
    // em qualquer requireRole("TECHNICIAN", ...) da GTI
    req.user = {
      ...req.user,
      role: effectiveRole(dbUser),
      sector: dbUser.sector,
      sectors: dbUser.sectorMemberships.map((m) => m.sectorCode),
      nucleoResponsavel: dbUser.nucleoResponsavel,
      mustChangePassword: dbUser.mustChangePassword,
    };

    if (req.user.mustChangePassword && !ALLOWED_WHILE_FORCED.some((p) => req.path.endsWith(p))) {
      return res.status(403).json({ error: "Troque sua senha antes de continuar", code: "MUST_CHANGE_PASSWORD" });
    }

    next();
  } catch {
    return res.status(401).json({ error: "Token inválido ou expirado" });
  }
}

export function optionalAuth(req, res, next) {
  const token = extractToken(req);
  if (token) {
    try {
      req.user = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      // token inválido — ignora
    }
  }
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: "Acesso negado" });
    }
    next();
  };
}

// Acesso à área interna de um módulo de setor (:code na rota), por nível:
//  · read   = equipe, gestor e ADMIN da GTI (supervisão);
//  · write  = só a equipe (quem atende);
//  · manage = só o gestor (ADMIN da GTI ou chefe do departamento do módulo) — configuração.
// Técnicos de outros setores e da GTI que não são membros ficam de fora.
export function sectorStaff({ level = "write" } = {}) {
  return async (req, res, next) => {
    const code = String(req.params.code || "").toUpperCase();
    const sector = await prisma.sector.findUnique({ where: { code }, select: { code: true, departmentId: true } });
    if (!sector) return res.status(404).json({ error: "Módulo não encontrado" });
    const access = await sectorAccess(req.user, sector);
    const allowed = level === "manage" ? access.manager : level === "read" ? access.canSeeAll : access.member;
    if (!allowed) return res.status(403).json({ error: "Acesso negado" });
    req.sectorCode = code;
    req.sectorAccess = access;
    next();
  };
}
