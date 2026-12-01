import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { createAuditLog } from "./auditController.js";
import { clientIp } from "../utils/clientIp.js";
import { AD_FIELD_LABEL, AD_IDLE_OPTIONS, AD_MODES, getAdConfig, saveAdConfig } from "../utils/adConfig.js";

const dnPart = /^(?:(?:OU|CN|DC)=(?:[^,\\]|\\.)+)(?:,(?:OU|CN|DC)=(?:[^,\\]|\\.)+)*$/i;
const endsWithBase = (dn, base) => dn.toLowerCase().endsWith(base.toLowerCase());

const schema = z.object({
  mode: z.enum(AD_MODES),
  // Só LDAPS: a senha do administrador passa pela conexão e nunca pode ir em texto puro
  server: z.string().trim().max(200).regex(/^ldaps:\/\/[a-z0-9.\-]+(?::\d{1,5})?\/?$/i, "Servidor inválido: use ldaps://servidor:636"),
  baseDn: z.string().trim().max(200).regex(/^DC=[^,]+(?:,DC=[^,]+)*$/i, "Base DN inválido: use DC=orgao,DC=local"),
  netbios: z.string().trim().max(15).regex(/^[A-Za-z0-9-]+$/, "Domínio NetBIOS inválido (até 15 letras, números ou hífen)").transform((v) => v.toUpperCase()),
  upnSuffix: z.string().trim().max(100).regex(/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i, "Sufixo UPN inválido: use orgao.local").transform((v) => v.toLowerCase()),
  usersOu: z.string().trim().max(300).regex(dnPart, "OU de usuários inválida"),
  groupsOu: z.string().trim().max(300).regex(dnPart, "OU de grupos inválida"),
  verifyTls: z.boolean(),
  idleMin: z.coerce.number().refine((v) => AD_IDLE_OPTIONS.includes(v), "Tempo de sessão inválido"),
}).partial();

// GET /admin/ad
export async function getAdSettings(req, res) {
  res.json({ ...(await getAdConfig()), modes: AD_MODES, idleOptions: AD_IDLE_OPTIONS });
}

// PUT /admin/ad
export async function setAdSettings(req, res) {
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const before = await getAdConfig();
  const next = { ...before, ...parsed.data };
  for (const key of ["usersOu", "groupsOu"]) {
    if (!endsWithBase(next[key], next.baseDn)) return res.status(400).json({ error: `A ${AD_FIELD_LABEL[key]} precisa terminar com o base DN (${next.baseDn})` });
  }
  await saveAdConfig(parsed.data);

  const changed = Object.keys(parsed.data).filter((k) => String(parsed.data[k]) !== String(before[k]));
  if (changed.length) {
    await createAuditLog(prisma, {
      actorId: req.user.id, actorName: req.user.name, action: "AD_CONFIG", targetType: "Config", ip: clientIp(req),
      details: `AD: ${changed.map((k) => `${AD_FIELD_LABEL[k]} = ${parsed.data[k]}`).join("; ")}`,
    });
  }
  return getAdSettings(req, res);
}
