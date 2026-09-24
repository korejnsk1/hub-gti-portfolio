import { prisma } from "../config/prisma.js";
import { createAuditLog } from "./auditController.js";
import { activeBlocks, takeBlock } from "../utils/loginBlocks.js";
import { clearFailedLogins } from "../utils/loginAttempts.js";
import { clientIp } from "../utils/clientIp.js";

function fmt(b) {
  return {
    id: b.id, ip: b.ip, origem: b.origem,
    bloqueadoEm: b.bloqueadoEm, bloqueadoAte: b.bloqueadoAte,
    limite: b.limite, janelaMinutos: b.janelaMinutos,
    contas: b.contas, tentativaBloqueada: b.tentativaBloqueada,
    auditId: b.auditId,
  };
}

// GET /api/admin/login-blocks — IPs bloqueados agora por excesso de tentativas
export function listLoginBlocks(req, res) {
  res.json(activeBlocks().map(fmt));
}

// POST /api/admin/login-blocks/:id/release — libera o IP antes do fim do bloqueio
export async function releaseLoginBlock(req, res) {
  const id = Number(req.params.id);
  const block = Number.isInteger(id) ? takeBlock(id) : null;
  if (!block) return res.status(404).json({ error: "Este bloqueio não está mais ativo" });

  await block.release();
  clearFailedLogins(block.ip);

  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name,
    action: "LOGIN_UNBLOCKED", targetType: "IP", targetId: block.ip,
    ip: clientIp(req),
    details: `IP ${block.ip} desbloqueado manualmente (${block.origem})`,
    metadata: {
      ipLiberado: block.ip,
      origem: block.origem,
      bloqueadoEm: block.bloqueadoEm,
      bloqueadoAte: block.bloqueadoAte,
      bloqueioAuditId: block.auditId,
      contas: block.contas,
    },
  });
  res.json({ ok: true });
}
