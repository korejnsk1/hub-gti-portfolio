import net from "node:net";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { createAuditLog } from "./auditController.js";
import { clientIp } from "../utils/clientIp.js";
import { AD_FIELD_LABEL, AD_IDLE_OPTIONS, AD_MODES, getAdAllowedIds, getAdConfig, saveAdAllowedIds, saveAdConfig } from "../utils/adConfig.js";
import { AdError, closeAdSession, closeAdSessionsOf, closeAllAdSessions, listAdUsers, openAdSession, pingAdSession, activeAdSession, resetAdPassword, setAdAccountEnabled } from "../utils/adSessions.js";
import { HOSTS_ENABLED_FLAG } from "../utils/hostsModule.js";
import { describeCa, parseCaBundle, probeAdTls } from "../utils/adTls.js";
import { adBindLogin, cpfDigits } from "../utils/adDirectory.js";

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
  // CA interna do domínio (PEM, uma ou mais); vazio = só as CAs públicas
  serverIp: z.string().trim().max(45).refine((v) => v === "" || net.isIP(v) !== 0, "IP do controlador inválido"),
  caCert: z.string().max(30000).transform((v, ctx) => {
    try {
      return parseCaBundle(v).join("\n");
    } catch (err) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: err.message });
      return z.NEVER;
    }
  }),
}).partial();

const caSummary = (pem) => {
  const list = describeCa(pem);
  return list.length ? list.map((c) => `${c.subject} (SHA-256 ${c.fingerprint.slice(0, 23)}…)`).join(", ") : "nenhum";
};

const accessUserSelect = { id: true, name: true, email: true, role: true, active: true };

// Quem está na lista e se ainda pode usar (só ADMIN ativo chega às rotas do AD)
async function accessInfo(ids) {
  const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: accessUserSelect, orderBy: { name: "asc" } }) : [];
  return users.map((u) => ({ ...u, usable: u.active && u.role === "ADMIN" }));
}

// GET /admin/ad — canEnter diz se quem pede está na lista (o front esconde o painel de quem não está)
export async function getAdSettings(req, res) {
  const [cfg, ids] = await Promise.all([getAdConfig(), getAdAllowedIds()]);
  res.json({
    ...cfg, caInfo: describeCa(cfg.caCert), modes: AD_MODES, idleOptions: AD_IDLE_OPTIONS,
    canEnter: ids.includes(req.user.id),
    access: { userIds: ids, users: await accessInfo(ids) },
  });
}

const accessSchema = z.object({ userIds: z.array(z.number().int().positive()).max(200) }).strict();

// PUT /admin/ad/access { userIds } — lista completa de quem pode entrar no Gerenciamento AD
export async function setAdAccess(req, res) {
  const parsed = accessSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const ids = [...new Set(parsed.data.userIds)];
  const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: accessUserSelect }) : [];
  const invalid = ids.filter((id) => !users.some((u) => u.id === id && u.active && u.role === "ADMIN"));
  if (invalid.length) {
    return res.status(400).json({ error: "Só administradores ativos podem entrar no Gerenciamento AD (a aba Hosts é só do ADMIN)", code: "AD_ACCESS_INVALID", invalid });
  }

  const before = await getAdAllowedIds();
  const added = ids.filter((id) => !before.includes(id));
  const removed = before.filter((id) => !ids.includes(id));
  await saveAdAllowedIds(ids);
  if (removed.length) await closeAdSessionsOf(removed);
  if (added.length || removed.length) {
    const names = await prisma.user.findMany({ where: { id: { in: [...added, ...removed] } }, select: { id: true, name: true } });
    const nameOf = (id) => names.find((n) => n.id === id)?.name ?? `#${id}`;
    await createAuditLog(prisma, {
      actorId: req.user.id, actorName: req.user.name, action: "AD_ACCESS", targetType: "Config", ip: clientIp(req),
      details: `AD: acesso ao Gerenciamento AD${added.length ? ` · liberado para ${added.map(nameOf).join(", ")}` : ""}${removed.length ? ` · retirado de ${removed.map(nameOf).join(", ")}` : ""}`,
    });
  }
  return getAdSettings(req, res);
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
    await closeAllAdSessions();
    await createAuditLog(prisma, {
      actorId: req.user.id, actorName: req.user.name, action: "AD_CONFIG", targetType: "Config", ip: clientIp(req),
      details: `AD: ${changed.map((k) => `${AD_FIELD_LABEL[k]} = ${k === "caCert" ? caSummary(parsed.data[k]) : parsed.data[k]}`).join("; ")}`,
    });
  }
  return getAdSettings(req, res);
}

// POST /admin/ad/test { server?, verifyTls?, caCert? } — confere o certificado do controlador com o formulário,
// sem salvar e sem senha (só o aperto de mão TLS)
export async function testAdTls(req, res) {
  const parsed = schema.pick({ server: true, serverIp: true, verifyTls: true, caCert: true }).safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const cfg = { ...(await getAdConfig()), ...parsed.data };
  return res.json(await probeAdTls(cfg));
}

// ── Sessão LDAPS (modo "ldaps") ──────────────────────────────────────────────────────────────────

export const AD_SESSION_HEADER = "x-ad-session";

// min(1) importa: bind com senha vazia vira bind anônimo e o AD aceita
const loginSchema = z.object({ password: z.string().min(1, "Informe a senha do AD").max(256) }).strict();

async function adReady(req, res) {
  const flag = await prisma.configFlag.findUnique({ where: { key: HOSTS_ENABLED_FLAG } });
  if (flag?.value !== "true") {
    res.status(403).json({ error: "Módulo Monitoramento desligado", code: "HOSTS_DISABLED" });
    return null;
  }
  if (!(await getAdAllowedIds()).includes(req.user.id)) {
    res.status(403).json({ error: "Você não está na lista de quem pode entrar no Gerenciamento AD. Peça a um administrador (Sistema › Zabbix / AD)", code: "AD_NOT_ALLOWED" });
    return null;
  }
  const cfg = await getAdConfig();
  if (cfg.mode !== "ldaps") {
    res.status(409).json({ error: "O Gerenciamento AD está no modo de demonstração", code: "AD_MOCK" });
    return null;
  }
  return cfg;
}

function adFailure(res, err) {
  if (err instanceof AdError) return res.status(err.status).json({ error: err.message, code: err.code });
  console.error("[ad]", err);
  return res.status(502).json({ error: "Erro ao consultar o AD", code: "AD_ERROR" });
}

// POST /ad/session { password } — o login é sempre o CPF do cadastro de quem pede, nunca vem do navegador
export async function adLogin(req, res) {
  const cfg = await adReady(req, res);
  if (!cfg) return;
  const parsed = loginSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const me = await prisma.user.findUnique({ where: { id: req.user.id }, select: { cpf: true } });
  const cpf = cpfDigits(me?.cpf);
  if (cpf.length !== 11) return res.status(400).json({ error: "Seu cadastro no HUB não tem CPF válido", code: "AD_NO_CPF" });

  const login = adBindLogin(cfg, cpf);
  const audit = (details) => createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "AD_LOGIN", targetType: "Config", ip: clientIp(req), details,
  }).catch((e) => console.error("[ad] auditoria:", e.message));

  try {
    const s = await openAdSession({ cfg, userId: req.user.id, cpf, password: parsed.data.password });
    await audit(`AD: entrou como ${login}`);
    return res.json({ token: s.token, account: s.account, since: s.since, idleMin: cfg.idleMin });
  } catch (err) {
    if (err instanceof AdError) await audit(`AD: falha ao entrar como ${login} (${err.code}${err.reason ? ` ${err.reason}` : ""})`);
    return adFailure(res, err);
  }
}

// GET /ad/session — confere a sessão e mantém a conexão viva enquanto a pessoa usa a tela
export async function adSessionStatus(req, res) {
  const cfg = await adReady(req, res);
  if (!cfg) return;
  try {
    const s = await activeAdSession(req.get(AD_SESSION_HEADER), req.user.id);
    await pingAdSession(s);
    return res.json({ account: s.account, since: s.since, idleMin: cfg.idleMin });
  } catch (err) {
    return adFailure(res, err);
  }
}

// DELETE /ad/session
export async function adLogout(req, res) {
  await closeAdSession(req.get(AD_SESSION_HEADER), req.user.id);
  return res.status(204).end();
}

const resetSchema = z.object({
  dn: z.string().trim().min(3).max(1024),
  password: z.string().min(1, "Informe a senha nova").max(256),
  mustChange: z.boolean().default(true),
  unlock: z.boolean().default(false),
}).strict();

// POST /ad/users/reset-password { dn, password, mustChange, unlock } — grava no AD com a conta de quem entrou
export async function adResetPassword(req, res) {
  const cfg = await adReady(req, res);
  if (!cfg) return;
  const parsed = resetSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { dn, password, mustChange, unlock } = parsed.data;
  const audit = (details) => createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "AD_PASSWORD_RESET", targetType: "Config", ip: clientIp(req), details,
  }).catch((e) => console.error("[ad] auditoria:", e.message));
  const extras = [mustChange && "exigir troca no logon", unlock && "desbloquear"].filter(Boolean).join(", ");
  try {
    const s = await activeAdSession(req.get(AD_SESSION_HEADER), req.user.id);
    const r = await resetAdPassword(s, cfg, { dn, password, mustChange, unlock });
    await audit(`AD: senha de ${r.name} (${r.sam}) redefinida por ${s.account.sam}${extras ? ` · ${extras}` : ""}`);
    return res.json(r);
  } catch (err) {
    if (err instanceof AdError && err.code !== "AD_SESSION_EXPIRED") await audit(`AD: falha ao redefinir a senha de ${dn} (${err.code})`);
    return adFailure(res, err);
  }
}

export const AD_DISABLE_CONFIRM = "DESATIVAR";

const accountStateSchema = z.object({
  dn: z.string().trim().min(3).max(1024),
  enabled: z.boolean(),
  reason: z.string().trim().max(200).optional(),
  confirm: z.string().trim().max(40).optional(),
}).strict();

// POST /ad/users/account-state { dn, enabled, reason?, confirm? } — desativar exige motivo e a palavra digitada,
// conferidos aqui também, para um clique errado (ou uma chamada direta) não derrubar a conta de alguém
export async function adSetAccountState(req, res) {
  const cfg = await adReady(req, res);
  if (!cfg) return;
  const parsed = accountStateSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { dn, enabled, reason = "", confirm = "" } = parsed.data;
  if (!enabled && reason.length < 5) return res.status(400).json({ error: "Informe o motivo da desativação (mín. 5 caracteres)", code: "AD_REASON" });
  if (!enabled && confirm.toUpperCase() !== AD_DISABLE_CONFIRM) {
    return res.status(400).json({ error: `Digite ${AD_DISABLE_CONFIRM} para confirmar`, code: "AD_CONFIRM" });
  }
  const audit = (details) => createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "AD_ACCOUNT_STATE", targetType: "Config", ip: clientIp(req), details,
  }).catch((e) => console.error("[ad] auditoria:", e.message));
  try {
    const s = await activeAdSession(req.get(AD_SESSION_HEADER), req.user.id);
    const r = await setAdAccountEnabled(s, cfg, { dn, enabled });
    if (r.changed) {
      await audit(`AD: conta de ${r.name} (${r.sam}) ${enabled ? "reativada" : "desativada"} por ${s.account.sam}${reason ? ` · motivo: ${reason}` : ""}`);
    }
    return res.json(r);
  } catch (err) {
    if (err instanceof AdError && err.code !== "AD_SESSION_EXPIRED") {
      await audit(`AD: falha ao ${enabled ? "reativar" : "desativar"} ${dn} (${err.code})`);
    }
    return adFailure(res, err);
  }
}

// GET /ad/users — contas da OU de usuários, só leitura
export async function adUsers(req, res) {
  const cfg = await adReady(req, res);
  if (!cfg) return;
  try {
    const s = await activeAdSession(req.get(AD_SESSION_HEADER), req.user.id);
    return res.json({ ...(await listAdUsers(s, cfg)), fetchedAt: new Date().toISOString() });
  } catch (err) {
    return adFailure(res, err);
  }
}
