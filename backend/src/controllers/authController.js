import { avatarUrl } from "../utils/avatarPhoto.js";
import bcrypt from "bcrypt";
import { prisma } from "../config/prisma.js";
import { stripCpf, isValidCpf, maskCpf } from "../utils/cpf.js";
import { RESET_STATUS } from "../constants/index.js";
import { issueSession, tempPasswordReset, tempPasswordExpired, dropSockets } from "../utils/session.js";
import { formatNotificationPrefs } from "../utils/notificationPrefs.js";
import { clientIp } from "../utils/clientIp.js";
import { recordFailedLogin, recentFailedLogins, LOGIN_WINDOW_MS } from "../utils/loginAttempts.js";
import { registerBlock } from "../utils/loginBlocks.js";
import { notifyUser, notifyUsers } from "../utils/notifications.js";
import { adminRecipients } from "../utils/notificationRecipients.js";
import { createAuditLog } from "./auditController.js";
import { effectiveRole, GTI_SECTOR, sectorAccess } from "../utils/sector.js";

// Módulos do usuário, para o frontend montar menu e rotas: a lotação (sector/sectorInfo, null = GTI),
// os módulos que ele atende (sectorMemberships) e os que ele gerencia (sectorManaged)
async function sectorPayload(user) {
  const lotado = user.sector && user.sector !== GTI_SECTOR;
  const [sectorInfo, sectors, memberships] = await Promise.all([
    lotado ? prisma.sector.findUnique({ where: { code: user.sector }, select: { code: true, name: true } }) : null,
    prisma.sector.findMany({ where: { active: true }, select: { code: true, name: true, departmentId: true } }),
    prisma.sectorMember.findMany({ where: { userId: user.id }, select: { sectorCode: true } }),
  ]);
  const ctx = { id: user.id, role: effectiveRole(user), sector: user.sector, sectors: memberships.map((m) => m.sectorCode) };
  const sectorMemberships = [];
  const sectorManaged = [];
  for (const s of sectors) {
    const access = await sectorAccess(ctx, s);
    if (access.member) sectorMemberships.push({ code: s.code, name: s.name });
    if (access.manager) sectorManaged.push(s.code);
  }
  return { sector: lotado ? user.sector : GTI_SECTOR, sectorInfo, sectorMemberships, sectorManaged };
}

const normalize = (s) => s.trim().toLowerCase().replace(/\s+/g, " ");

export async function login(req, res) {
  const { cpf, password } = req.body || {};
  if (!cpf || !password) {
    return res.status(400).json({ error: "CPF e senha são obrigatórios" });
  }
  const cleanCpf = stripCpf(cpf);
  if (!isValidCpf(cleanCpf)) {
    return res.status(400).json({ error: "CPF inválido" });
  }

  const user = await prisma.user.findUnique({
    where: { cpf: cleanCpf },
    include: {
      unit: true,
      department: true,
      chiefDepartments: { select: { department: { select: { id: true, name: true } } } },
    },
  });
  if (!user || !user.active) {
    recordFailedLogin(clientIp(req), {
      cpf: cleanCpf, userId: user?.id ?? null, userName: user?.name ?? null,
      reason: user ? "conta_inativa" : "cpf_sem_conta",
    });
    return res.status(401).json({ error: "Credenciais inválidas ou conta inativa" });
  }
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    recordFailedLogin(clientIp(req), { cpf: cleanCpf, userId: user.id, userName: user.name, reason: "senha_incorreta" });
    return res.status(401).json({ error: "Credenciais inválidas ou conta inativa" });
  }

  // Conferido só depois da senha certa, para não dizer a quem chuta que a conta tem redefinição pendente
  if (tempPasswordExpired(user)) {
    return res.status(401).json({ error: "A senha provisória expirou. Peça uma nova redefinição à GTI.", code: "TEMP_PASSWORD_EXPIRED" });
  }

  issueSession(res, user);

  res.json({
    user: {
      id: user.id,
      name: user.name,
      cpf: maskCpf(user.cpf),
      role: effectiveRole(user),
      ...(await sectorPayload(user)),
      mustChangePassword: user.mustChangePassword,
      matricula: user.matricula,
      prefixo: user.prefixo,
      email: user.email,
      telefone: user.telefone,
      isChefe: user.isChefe,
      isGtiChief: user.isGtiChief,
      nucleoResponsavel: user.nucleoResponsavel,
      hasCustomNotificationSound: !!user.notificationSoundFile,
      photoUrl: avatarUrl(user.id, user.photo),
      notifications: formatNotificationPrefs(user),
      unit: user.unit ? { id: user.unit.id, name: user.unit.name } : null,
      department: user.department ? { id: user.department.id, name: user.department.name } : null,
      chiefDepartments: user.chiefDepartments.map((cd) => cd.department),
    },
  });
}

export function logout(req, res) {
  res.clearCookie("hd_token", { httpOnly: true, sameSite: "strict" });
  res.json({ ok: true });
}

export async function forgotPassword(req, res) {
  const { cpf, name, phone } = req.body || {};
  if (!cpf || !name || !phone) {
    return res.status(400).json({ error: "CPF, nome e telefone são obrigatórios" });
  }
  const cleanCpf = stripCpf(cpf);
  if (!isValidCpf(cleanCpf)) {
    return res.status(400).json({ error: "CPF inválido" });
  }
  if (!/^\d{10,11}$/.test(phone.replace(/\D/g, ""))) {
    return res.status(400).json({ error: "Telefone inválido" });
  }

  // Resposta igual com ou sem conta: o formulário é público e não pode servir para descobrir
  // se um par nome + CPF existe
  const user = await prisma.user.findUnique({ where: { cpf: cleanCpf } });
  if (!user || !user.active || normalize(user.name) !== normalize(name)) {
    return res.json({ ok: true });
  }

  // Cancela solicitações pendentes anteriores do mesmo CPF
  await prisma.passwordResetRequest.updateMany({
    where: { cpf: cleanCpf, status: RESET_STATUS.PENDING },
    data: { status: "CANCELLED" },
  });

  const ip = clientIp(req);
  const request = await prisma.passwordResetRequest.create({
    data: { cpf: cleanCpf, name: user.name, phone: phone.replace(/\D/g, ""), requestIp: ip },
  });

  // O formulário é público: qualquer pessoa que saiba nome e CPF pede por qualquer conta, então
  // não há autor identificável — a conta é só o alvo ("solicitada para") e o que se sabe de quem
  // pediu é o IP e o telefone informado.
  await createAuditLog(prisma, {
    actorId: null, actorName: "Não autenticado",
    action: "PASSWORD_RESET_REQUEST", targetType: "User", targetId: user.id,
    ip,
    details: `Redefinição de senha solicitada para ${user.name} pelo formulário "Esqueci minha senha"`,
    metadata: {
      via: "esqueci-minha-senha",
      solicitacaoId: request.id,
      conta: { id: user.id, nome: user.name },
      telefoneInformado: request.phone,
    },
  });

  // Avisa a administração. O push já sai filtrado pela preferência de cada admin; o evento do
  // socket vai para todos e o frontend filtra por papel e preferência.
  req.app.get("io")?.emit("password-reset:requested", { name: user.name });
  notifyUsers(req.app.get("io"), await adminRecipients(), {
    type: "password_reset",
    title: "Redefinição de senha solicitada",
    body: `Pedido de redefinição de senha para ${user.name}.`,
    href: "/painel/usuarios?tab=resets",
    tag: `password-reset-${request.id}`,
  }).catch(() => {});

  res.json({ ok: true });
}

export async function listResetRequests(req, res) {
  const requests = await prisma.passwordResetRequest.findMany({
    where: { status: RESET_STATUS.PENDING },
    orderBy: { createdAt: "asc" },
  });
  res.json(requests.map((r) => ({
    id: r.id,
    name: r.name,
    cpf: maskCpf(r.cpf),
    phone: r.phone,
    createdAt: r.createdAt,
  })));
}

export async function resolveResetRequest(req, res) {
  const id = Number(req.params.id);
  const request = await prisma.passwordResetRequest.findUnique({ where: { id } });
  if (!request || request.status !== RESET_STATUS.PENDING) {
    return res.status(404).json({ error: "Solicitação não encontrada ou já resolvida" });
  }

  const user = await prisma.user.findUnique({ where: { cpf: request.cpf } });
  if (!user || !user.active) {
    return res.status(400).json({ error: "Usuário não encontrado ou inativo" });
  }

  const reset = await tempPasswordReset();
  await prisma.user.update({ where: { id: user.id }, data: reset.data });
  dropSockets(req.app.get("io"), user.id);

  await prisma.passwordResetRequest.update({
    where: { id },
    data: { status: RESET_STATUS.RESOLVED, resolvedAt: new Date(), resolvedById: req.user.id },
  });

  await auditPasswordReset(req, user, request);
  notifyPasswordReset(req, user);

  res.setHeader("Cache-Control", "no-store");
  // telefone/requestPhone: o modal mostra para qual número o aviso por WhatsApp vai (sempre o
  // do cadastro) e alerta quando o informado no formulário público é outro
  // tempPassword só existe nesta resposta (no banco fica o hash): o admin entrega ou envia agora
  res.json({
    ok: true, name: request.name, userId: user.id, telefone: user.telefone ?? null, requestPhone: request.phone,
    tempPassword: reset.password, expiresAt: reset.data.tempPasswordExpiresAt,
  });
}

// Uma entrada só com as duas pontas da redefinição: o pedido (para qual conta, quando, de qual
// IP e com qual telefone — sem nome de quem pediu, que no formulário público pode ser qualquer
// pessoa) e quem executou. request = null quando o admin redefiniu direto pela tela de Usuários.
export async function auditPasswordReset(req, user, request = null) {
  const ip = clientIp(req);
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name,
    action: "PASSWORD_RESET", targetType: "User", targetId: user.id,
    ip,
    details: request
      ? `Senha de ${user.name} redefinida a pedido (solicitação #${request.id})`
      : `Senha de ${user.name} redefinida diretamente pela tela de Usuários`,
    metadata: {
      origem: request ? "solicitacao" : "direto",
      solicitacaoId: request?.id ?? null,
      conta: { id: user.id, nome: user.name },
      solicitacao: request
        ? { em: request.createdAt, ip: request.requestIp ?? null, telefoneInformado: request.phone }
        : null,
      executor: { id: req.user.id, nome: req.user.name, ip },
    },
  });
}

const BLOCK_ORIGIN = {
  "/auth/login":           "login",
  "/auth/register":        "cadastro",
  "/auth/forgot-password": "esqueci-senha",
};

// Chamado pelo limitador de tentativas na primeira requisição bloqueada da janela. O bloqueio
// é por IP (não por conta): registra o IP e as contas que ele tentou acessar nesse período.
export async function logLoginBlock(req, { limit, resetTime, windowMs, key, store }) {
  const ip = clientIp(req);
  const origem = BLOCK_ORIGIN[req.path] ?? req.path;

  const falhas = recentFailedLogins(ip);
  const contas = [...new Map(falhas.map((f) => [f.cpf, f])).values()].map((f) => ({
    id: f.userId, nome: f.userName, cpf: maskCpf(f.cpf), motivo: f.reason,
    tentativas: falhas.filter((x) => x.cpf === f.cpf).length,
  }));

  const cpfBloqueado = stripCpf(String(req.body?.cpf ?? ""));
  const contaBloqueada = isValidCpf(cpfBloqueado)
    ? await prisma.user.findUnique({ where: { cpf: cpfBloqueado }, select: { id: true, name: true } })
    : null;
  const unicaConta = contas.length === 1 && contas[0].id ? contas[0] : null;

  const log = await createAuditLog(prisma, {
    actorId: null, actorName: "Não autenticado",
    action: "LOGIN_BLOCKED",
    targetType: unicaConta ? "User" : "IP",
    targetId: unicaConta ? unicaConta.id : ip,
    ip,
    details: `IP ${ip} bloqueado após ${limit} tentativas (${origem})` +
      (contas.length ? ` · contas tentadas: ${contas.map((c) => c.nome ?? c.cpf).join(", ")}` : ""),
    metadata: {
      origem,
      limite: limit,
      janelaMinutos: Math.round(windowMs / 60000),
      bloqueadoAte: resetTime ? new Date(resetTime).toISOString() : null,
      tentativaBloqueada: cpfBloqueado
        ? { cpf: maskCpf(cpfBloqueado), id: contaBloqueada?.id ?? null, nome: contaBloqueada?.name ?? null }
        : null,
      contas,
      falhas: falhas.length,
      janelaFalhasMinutos: Math.round(LOGIN_WINDOW_MS / 60000),
      userAgent: req.get("user-agent") ?? null,
    },
  });

  registerBlock({
    key, store, ip, origem,
    bloqueadoEm: log.createdAt,
    bloqueadoAte: log.metadata.bloqueadoAte,
    limite: limit,
    janelaMinutos: log.metadata.janelaMinutos,
    contas,
    tentativaBloqueada: log.metadata.tentativaBloqueada,
    auditId: log.id,
  });
}

// Avisa o dono da conta que a senha foi redefinida. Nunca leva a senha provisória: ela é
// entregue pela equipe, e notificação fica armazenada no dispositivo.
export function notifyPasswordReset(req, user) {
  req.app.get("io")?.emit("password-reset:resolved", { userId: user.id });
  notifyUser(req.app.get("io"), user.id, {
    type: "password_reset",
    title: "Senha redefinida",
    body: "Sua senha foi redefinida pela GTI. Entre com a senha provisória informada pela equipe e cadastre uma nova.",
    tag: `password-reset-done-${user.id}`,
  }).catch(() => {});
}

// Dados do usuário logado no formato de /auth/me (também devolvido ao editar o próprio perfil)
export async function loadMe(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      unit: true,
      department: true,
      chiefDepartments: { select: { department: { select: { id: true, name: true } } } },
    },
  });
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    cpf: maskCpf(user.cpf),
    role: effectiveRole(user),
    ...(await sectorPayload(user)),
    mustChangePassword: user.mustChangePassword,
    matricula: user.matricula,
    prefixo: user.prefixo,
    email: user.email,
    telefone: user.telefone,
    isChefe: user.isChefe,
    isGtiChief: user.isGtiChief,
    nucleoResponsavel: user.nucleoResponsavel,
    hasCustomNotificationSound: !!user.notificationSoundFile,
    photoUrl: avatarUrl(user.id, user.photo),
    notifications: formatNotificationPrefs(user),
    discord: { linked: !!user.discordUserId, name: user.discordName ?? null },
    unit: user.unit ? { id: user.unit.id, name: user.unit.name } : null,
    department: user.department ? { id: user.department.id, name: user.department.name } : null,
    chiefDepartments: user.chiefDepartments.map((cd) => cd.department),
  };
}

export async function me(req, res) {
  const data = await loadMe(req.user.id);
  if (!data) return res.status(404).json({ error: "Usuário não encontrado" });
  res.json(data);
}
