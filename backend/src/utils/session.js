import crypto from "node:crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { setAuthCookie } from "./authCookie.js";

export const TEMP_PASSWORD_TTL_MS = 24 * 60 * 60 * 1000;

// Sem letras/números que se confundem ao ditar ou ler no celular (0/o, 1/l/i)
const TEMP_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export function generateTempPassword() {
  const groups = [];
  for (let g = 0; g < 3; g++) {
    let part = "";
    for (let i = 0; i < 4; i++) part += TEMP_ALPHABET[crypto.randomInt(TEMP_ALPHABET.length)];
    groups.push(part);
  }
  return groups.join("-");
}

// mustChangePassword não vai no token: é lido do banco a cada requisição (authRequired)
export function issueSession(res, user) {
  const token = jwt.sign(
    {
      id: user.id, role: user.role, name: user.name, unitId: user.unitId,
      nucleoResponsavel: user.nucleoResponsavel ?? null, tv: user.tokenVersion ?? 0,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "8h" },
  );
  setAuthCookie(res, token);
  return token;
}

// Token sem tv é anterior ao campo: vale como versão 0 até expirar
export const tokenVersionMatches = (payload, dbUser) => (payload?.tv ?? 0) === dbUser.tokenVersion;

// Dados da redefinição feita pelo ADMIN: senha provisória nova, com validade, e derruba as sessões
export async function tempPasswordReset() {
  const password = generateTempPassword();
  const data = {
    passwordHash: await bcrypt.hash(password, 10),
    mustChangePassword: true,
    tempPasswordExpiresAt: new Date(Date.now() + TEMP_PASSWORD_TTL_MS),
    tokenVersion: { increment: 1 },
  };
  return { password, data };
}

export function dropSockets(io, userId) {
  io?.in(`user:${userId}`).disconnectSockets(true);
}

export const tempPasswordExpired = (user, now = Date.now()) =>
  !!(user.mustChangePassword && user.tempPasswordExpiresAt && user.tempPasswordExpiresAt.getTime() <= now);
