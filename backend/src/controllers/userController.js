import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { stripCpf, isValidCpf, maskCpf } from "../utils/cpf.js";
import { toTitleCase } from "../utils/name.js";
import { computeActiveWorkOrder } from "./ticketController.js";
import { createAuditLog } from "./auditController.js";
import { notifyPasswordReset, auditPasswordReset, loadMe } from "./authController.js";
import { clientIp } from "../utils/clientIp.js";
import { setAuthCookie } from "../utils/authCookie.js";
import { DEFAULT_RESET_PASSWORD } from "../constants/index.js";
import { getSlaPolicy, requesterDeadline } from "../utils/sla.js";
import { NOTIFICATION_PREFS, formatNotificationPrefs } from "../utils/notificationPrefs.js";
import {
  saveNotificationSound, resolveNotificationSoundPath,
  deleteNotificationSoundFile, mimeForSoundFilename, MAX_AUDIO_B64,
} from "../utils/notificationSound.js";
import { effectiveRole, GTI_SECTOR } from "../utils/sector.js";
import { closeWork } from "../utils/osWork.js";
import { saveAvatarPhoto, deleteAvatarPhoto, avatarUrl } from "../utils/avatarPhoto.js";

const VALID_PREFIXOS = ["GOVERNO", "TERCEIRIZADO", "ESTAGIARIO"];

const registerSchema = z.object({
  name:         z.string().min(3, "Nome muito curto"),
  cpf:          z.string(),
  password:     z.string().min(6, "Senha mínima de 6 caracteres"),
  departmentId: z.number().int().positive("Selecione um setor"),
  matricula:    z.string().optional().nullable(),
  prefixo:      z.enum(["GOVERNO", "TERCEIRIZADO", "ESTAGIARIO"]).optional().nullable(),
  email:        z.string().email("E-mail inválido"),
  telefone:     z.string().min(10, "Telefone inválido"),
  isChefe:      z.boolean().optional().default(false),
});

// POST /api/auth/register — público, cria conta ativa imediatamente
export async function register(req, res) {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Dados inválidos", details: parsed.error.issues });
  }
  const { name, password, departmentId, matricula, prefixo, email, telefone, isChefe } = parsed.data;
  const cleanCpf = stripCpf(parsed.data.cpf);
  if (!isValidCpf(cleanCpf)) {
    return res.status(400).json({ error: "CPF inválido" });
  }
  const exists = await prisma.user.findUnique({ where: { cpf: cleanCpf } });
  if (exists) {
    return res.status(409).json({ error: "CPF já cadastrado" });
  }

  const dept = await prisma.department.findUnique({ where: { id: departmentId } });
  if (!dept || !dept.active) {
    return res.status(400).json({ error: "Setor inválido ou inativo" });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.user.create({
    data: {
      name: toTitleCase(name),
      cpf: cleanCpf,
      passwordHash,
      role: "USER",
      active: true,
      departmentId,
      matricula: matricula || null,
      prefixo: prefixo || null,
      email: email || null,
      telefone: telefone || null,
      isChefe: isChefe ?? false,
    },
  });
  res.status(201).json({ ok: true });
}

// GET /api/users — lista todos os usuários (ADMIN only)
export async function listUsers(req, res) {
  const { role, active } = req.query;
  const where = {};
  if (role) where.role = role;
  if (active !== undefined) where.active = active === "true";

  const users = await prisma.user.findMany({
    where,
    select: {
      id: true,
      name: true,
      cpf: true,
      role: true,
      active: true,
      isChefe: true,
      isGtiChief: true,
      sector: true,
      matricula: true,
      prefixo: true,
      email: true,
      telefone: true,
      nucleoResponsavel: true,
      photo: true,
      createdAt: true,
      unit: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
      chiefDepartments: {
        select: { department: { select: { id: true, name: true } } },
        orderBy: { department: { name: "asc" } },
      },
      _count: {
        select: {
          assignedTickets: { where: { status: "COMPLETED" } },
          openedTickets: true,
        },
      },
    },
    orderBy: [{ role: "asc" }, { createdAt: "desc" }],
  });
  res.json(users.map(({ photo, ...u }) => ({
    ...u,
    cpf: maskCpf(u.cpf),
    photoUrl: avatarUrl(u.id, photo),
    chiefDepartments: u.chiefDepartments.map((cd) => cd.department),
  })));
}

// PATCH /api/users/:id — atualiza usuário (ADMIN only)
export async function updateUser(req, res) {
  const id = Number(req.params.id);
  const {
    active, unitId, departmentId, role, name, isChefe, isGtiChief,
    email, telefone, matricula, prefixo, nucleoResponsavel, chiefDepartmentIds, sector,
  } = req.body || {};

  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return res.status(404).json({ error: "Usuário não encontrado" });

  if (id === req.user.id && active === false) {
    return res.status(400).json({ error: "Você não pode desativar sua própria conta" });
  }

  const data = {};
  if (active !== undefined) data.active = active;
  if (unitId !== undefined) data.unitId = unitId ? Number(unitId) : null;
  if (departmentId !== undefined) {
    if (departmentId) {
      const dept = await prisma.department.findUnique({ where: { id: Number(departmentId) } });
      if (!dept || !dept.active) return res.status(400).json({ error: "Setor inválido ou inativo" });
    }
    data.departmentId = departmentId ? Number(departmentId) : null;
  }
  if (isChefe !== undefined)    data.isChefe    = Boolean(isChefe);
  if (isGtiChief !== undefined) data.isGtiChief = Boolean(isGtiChief);
  if (email !== undefined) data.email = email || null;
  if (telefone !== undefined) data.telefone = telefone || null;
  if (matricula !== undefined) data.matricula = matricula || null;
  if (nucleoResponsavel !== undefined) {
    const validNucleos = ["NMT", "NIR", "NSS"];
    if (nucleoResponsavel && !validNucleos.includes(nucleoResponsavel)) {
      return res.status(400).json({ error: "Núcleo inválido" });
    }
    data.nucleoResponsavel = nucleoResponsavel || null;
  }
  if (sector !== undefined) {
    const code = String(sector || GTI_SECTOR).toUpperCase();
    if (code !== GTI_SECTOR) {
      const exists = await prisma.sector.findFirst({ where: { code, active: true }, select: { code: true } });
      if (!exists) return res.status(400).json({ error: "Setor (módulo) inválido ou inativo" });
    }
    data.sector = code;
  }
  if (prefixo !== undefined) {
    if (prefixo && !VALID_PREFIXOS.includes(prefixo)) {
      return res.status(400).json({ error: "Prefixo inválido" });
    }
    data.prefixo = prefixo || null;
  }

  if (name !== undefined) {
    const trimmed = name.trim();
    if (trimmed.length < 3) return res.status(400).json({ error: "Nome muito curto (mínimo 3 caracteres)" });
    data.name = toTitleCase(trimmed);
  }

  if (role !== undefined) {
    const validRoles = ["USER", "TECHNICIAN", "CHEFE_SETOR", "ADMIN"];
    if (!validRoles.includes(role)) {
      return res.status(400).json({ error: "Papel inválido" });
    }
    if ((role === "ADMIN" || user.role === "ADMIN") && req.user.role !== "ADMIN") {
      return res.status(403).json({ error: "Apenas administradores podem alterar permissões de administrador" });
    }
    if (id === req.user.id && role !== "ADMIN") {
      return res.status(400).json({ error: "Você não pode remover sua própria permissão de administrador" });
    }
    data.role = role;
  }

  // Setores sob chefia (um chefe de setor pode responder por mais de um)
  const nextRole = data.role ?? user.role;
  // Módulo de setor só existe para técnicos; outros perfis voltam para a GTI para não carregarem
  // um módulo escondido caso virem técnicos de novo
  if (nextRole !== "TECHNICIAN") {
    if (data.sector && data.sector !== GTI_SECTOR) {
      return res.status(400).json({ error: "Apenas técnicos podem pertencer a um módulo de setor" });
    }
    if (user.sector !== GTI_SECTOR) data.sector = GTI_SECTOR;
  }
  let chiefDeptIds = null;
  if (chiefDepartmentIds !== undefined) {
    if (nextRole !== "CHEFE_SETOR") {
      return res.status(400).json({ error: "Apenas chefes de setor podem ter setores sob chefia" });
    }
    if (!Array.isArray(chiefDepartmentIds)) {
      return res.status(400).json({ error: "Lista de setores inválida" });
    }
    chiefDeptIds = [...new Set(chiefDepartmentIds.map(Number))].filter((n) => Number.isInteger(n) && n > 0);
    if (chiefDeptIds.length > 0) {
      const validCount = await prisma.department.count({ where: { id: { in: chiefDeptIds }, active: true } });
      if (validCount !== chiefDeptIds.length) {
        return res.status(400).json({ error: "Um ou mais setores selecionados são inválidos" });
      }
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.user.update({
      where: { id },
      data,
      include: {
        unit: { select: { id: true, name: true } },
        department: { select: { id: true, name: true } },
      },
    });

    if (chiefDeptIds !== null) {
      // Lista explícita enviada pelo admin — substitui os setores sob chefia
      await tx.departmentChief.deleteMany({ where: { userId: id } });
      if (chiefDeptIds.length > 0) {
        await tx.departmentChief.createMany({
          data: chiefDeptIds.map((deptId) => ({ userId: id, departmentId: deptId })),
        });
      }
    } else if (data.role === "CHEFE_SETOR" && user.role !== "CHEFE_SETOR") {
      // Promoção sem lista explícita — vira chefe do seu próprio setor por padrão
      const existing = await tx.departmentChief.count({ where: { userId: id } });
      if (existing === 0 && u.departmentId) {
        await tx.departmentChief.create({ data: { userId: id, departmentId: u.departmentId } });
      }
    } else if (data.role !== undefined && data.role !== "CHEFE_SETOR" && user.role === "CHEFE_SETOR") {
      // Rebaixamento — revoga toda a alçada de aprovação
      await tx.departmentChief.deleteMany({ where: { userId: id } });
    }

    // Lotação num módulo = membro dele, e só dele (quem é lotado num módulo não enxerga outros).
    // Ao sair da lotação, sai também daquela equipe.
    if (u.sector !== user.sector) {
      if (user.sector !== GTI_SECTOR) {
        await tx.sectorMember.deleteMany({ where: { userId: id, sectorCode: user.sector } });
      }
      if (u.sector !== GTI_SECTOR) {
        await tx.sectorMember.deleteMany({ where: { userId: id, sectorCode: { not: u.sector } } });
        await tx.sectorMember.upsert({
          where: { sectorCode_userId: { sectorCode: u.sector, userId: id } },
          create: { sectorCode: u.sector, userId: id }, update: {},
        });
      }
    }

    const chiefDepartments = await tx.departmentChief.findMany({
      where: { userId: id },
      select: { department: { select: { id: true, name: true } } },
      orderBy: { department: { name: "asc" } },
    });

    return { ...u, chiefDepartments: chiefDepartments.map((cd) => cd.department) };
  });

  // Quem não pode mais atuar em OS (desativado, deixou de ser técnico/ADMIN ou foi lotado num módulo) para
  // de trabalhar na OS de manutenção em que estava — senão o tempo ficaria correndo sem ninguém para parar
  const effective = effectiveRole(updated);
  if (!updated.active || !["TECHNICIAN", "ADMIN"].includes(effective)) {
    const osIds = await closeWork(prisma, { activeUserId: id }, { reason: "DESATIVADO", endedById: req.user.id });
    for (const osId of osIds) req.app.get("io")?.emit("workorder:updated", { id: osId });
  }

  // Notifica via Socket.io para que a sessão do usuário afetado atualize imediatamente
  if (data.role !== undefined || data.active !== undefined || data.nucleoResponsavel !== undefined || data.isGtiChief !== undefined || data.sector !== undefined) {
    const io = req.app.get("io");
    if (io) {
      io.emit("user:updated", {
        id: updated.id,
        role: effectiveRole(updated),
        active: updated.active,
        nucleoResponsavel: updated.nucleoResponsavel,
      });
    }
  }

  const changedFields = Object.keys(data).join(", ");
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name,
    action: "UPDATE_USER", targetType: "User", targetId: id,
    details: `Campos alterados: ${changedFields} | Usuário: ${user.name}`,
  });

  res.json({
    id: updated.id,
    name: updated.name,
    role: updated.role,
    sector: updated.sector,
    active: updated.active,
    isChefe: updated.isChefe,
    isGtiChief: updated.isGtiChief,
    matricula: updated.matricula,
    prefixo: updated.prefixo,
    email: updated.email,
    telefone: updated.telefone,
    nucleoResponsavel: updated.nucleoResponsavel,
    unit: updated.unit,
    department: updated.department,
    chiefDepartments: updated.chiefDepartments,
  });
}

// DELETE /api/users/:id — exclui usuário (ADMIN only)
export async function deleteUser(req, res) {
  const id = Number(req.params.id);
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return res.status(404).json({ error: "Usuário não encontrado" });
  if (id === req.user.id) {
    return res.status(400).json({ error: "Você não pode excluir sua própria conta" });
  }
  if (user.role === "ADMIN") {
    return res.status(403).json({ error: "Não é possível excluir um administrador" });
  }
  try {
    await prisma.user.delete({ where: { id } });
  } catch (e) {
    // Chave estrangeira: o usuário tem histórico (equipe/horas de OS, chamados…) que não pode sumir junto
    if (e.code === "P2003") {
      return res.status(409).json({ error: "Este usuário tem histórico no sistema (OS, chamados ou horas de trabalho) e não pode ser excluído. Desative o cadastro em vez de excluir." });
    }
    throw e;
  }
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name,
    action: "DELETE_USER", targetType: "User", targetId: id,
    details: `Usuário excluído: ${user.name} (CPF: ${user.cpf})`,
  });
  res.json({ ok: true });
}

// POST /api/users/:id/reset-password — redefine senha para Troque@123
export async function resetPassword(req, res) {
  const id = Number(req.params.id);
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return res.status(404).json({ error: "Usuário não encontrado" });
  if (user.role === "ADMIN" && id !== req.user.id) {
    return res.status(403).json({ error: "Não é possível resetar senha de outro administrador" });
  }

  const passwordHash = await bcrypt.hash(DEFAULT_RESET_PASSWORD, 10);
  await prisma.user.update({
    where: { id },
    data: { passwordHash, mustChangePassword: true },
  });

  await auditPasswordReset(req, user);
  notifyPasswordReset(req, user);

  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, userId: id, telefone: user.telefone ?? null });
}

// ── Perfil do próprio usuário ────────────────────────────────────────────────
// Toda alteração que o usuário faz no próprio perfil vira um registro de auditoria. Setor, vínculo,
// função e núcleo continuam só com a administração (mudam para quem o chamado é encaminhado e quem o
// aprova). O CPF nunca muda.
async function auditProfile(req, action, details, metadata) {
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name,
    action, targetType: "User", targetId: req.user.id,
    details, ip: clientIp(req),
    metadata: { userId: req.user.id, ...(metadata ?? {}) },
  });
}

const PROFILE_FIELD_LABEL = { name: "Nome", email: "E-mail", telefone: "Telefone", matricula: "Matrícula" };

const profileSchema = z.object({
  name:      z.string().trim().min(3, "Nome muito curto (mínimo 3 caracteres)").max(120, "Nome muito longo").optional(),
  email:     z.string().trim().email("E-mail inválido").max(160, "E-mail muito longo").optional(),
  telefone:  z.string().transform((v) => v.replace(/\D/g, "")).refine((v) => v.length >= 10 && v.length <= 11, "Telefone inválido (DDD + número)").optional(),
  matricula: z.string().trim().max(30, "Matrícula muito longa").nullable().optional(),
}).strict();

// PATCH /api/users/me — o usuário edita os próprios dados de contato
export async function updateMyProfile(req, res) {
  const parsed = profileSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || "Dados inválidos" });
  }

  const current = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!current) return res.status(404).json({ error: "Usuário não encontrado" });

  const next = {};
  for (const [key, raw] of Object.entries(parsed.data)) {
    let value = raw;
    if (key === "name") value = toTitleCase(raw);
    if (key === "matricula") value = raw ? raw : null;
    if ((current[key] ?? null) !== value) next[key] = value;
  }

  const changed = Object.keys(next);
  if (changed.length === 0) return res.json({ ok: true, changed: [], user: await loadMe(req.user.id) });

  const updated = await prisma.user.update({ where: { id: req.user.id }, data: next });

  const changes = Object.fromEntries(changed.map((k) => [k, { de: current[k] ?? null, para: updated[k] ?? null }]));
  const show = (v) => (v == null || v === "" ? "vazio" : `"${v}"`);
  await auditProfile(
    req, "PROFILE_UPDATE",
    changed.map((k) => `${PROFILE_FIELD_LABEL[k]}: ${show(changes[k].de)} → ${show(changes[k].para)}`).join(" · "),
    { campos: changed, alteracoes: changes },
  );

  // O nome vai dentro do token (aparece nos registros e na auditoria): reemite para não ficar velho
  if (next.name) {
    const token = jwt.sign(
      { id: updated.id, role: updated.role, name: updated.name, unitId: updated.unitId, mustChangePassword: updated.mustChangePassword, nucleoResponsavel: updated.nucleoResponsavel ?? req.user.nucleoResponsavel },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "8h" },
    );
    setAuthCookie(res, token);
  }

  req.app.get("io")?.emit("user:updated", { id: updated.id, role: updated.role, active: updated.active, nucleoResponsavel: updated.nucleoResponsavel });
  res.json({ ok: true, changed, user: await loadMe(req.user.id) });
}

// POST /api/auth/change-password — usuário troca a própria senha
export async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body || {};
  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ error: "Nova senha deve ter ao menos 6 caracteres" });
  }

  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!user) return res.status(404).json({ error: "Usuário não encontrado" });

  // Se não é troca forçada (mustChangePassword), valida senha atual
  if (!user.mustChangePassword) {
    if (!currentPassword) {
      return res.status(400).json({ error: "Senha atual é obrigatória" });
    }
    const ok = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!ok) return res.status(400).json({ error: "Senha atual incorreta" });
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  const updated = await prisma.user.update({
    where: { id: req.user.id },
    data: { passwordHash, mustChangePassword: false },
  });

  // Re-emite o token com mustChangePassword: false para evitar re-login obrigatório
  const expiresIn = process.env.JWT_EXPIRES_IN || "8h";
  const newToken = jwt.sign(
    { id: updated.id, role: updated.role, name: updated.name, unitId: updated.unitId, mustChangePassword: false, nucleoResponsavel: updated.nucleoResponsavel ?? req.user.nucleoResponsavel },
    process.env.JWT_SECRET,
    { expiresIn }
  );
  setAuthCookie(res, newToken);

  await auditProfile(req, "PROFILE_PASSWORD_CHANGE", user.mustChangePassword ? "Senha alterada (troca obrigatória após redefinição)" : "Senha alterada pelo próprio usuário");

  res.json({ ok: true });
}

// GET /api/users/me/tickets — chamados abertos pelo usuário logado
export async function myTickets(req, res) {
  const tickets = await prisma.ticket.findMany({
    where: { openedById: req.user.id },
    include: {
      category: true, unit: true, feedback: { select: { id: true } },
      workOrders: { select: { workOrder: { select: { id: true, osNumber: true, status: true, tipo: { select: { name: true, color: true } } } } } },
    },
    orderBy: { openedAt: "desc" },
    take: 50,
  });
  const slaPolicy = await getSlaPolicy();
  res.json(tickets.map((t) => ({
    id: t.id,
    ticketNumber: t.ticketNumber,
    trackToken: t.trackToken,
    status: t.status,
    priority: t.priority,
    category: t.category?.name,
    categoryId: t.category?.id,
    department: t.department,
    unit: t.unit?.name || null,
    expectedBy: requesterDeadline(slaPolicy, t),
    openedAt: t.openedAt,
    completedAt: t.completedAt,
    pausedAt: t.pausedAt || null,
    totalPausedMs: Number(t.totalPausedMs ?? 0),
    hasFeedback: !!t.feedback,
    activeWorkOrder: computeActiveWorkOrder(t.workOrders),
  })));
}

// GET /api/users/me/authorizations — OS de recolhimento/entrega aguardando a autorização do usuário logado
export async function myAuthorizations(req, res) {
  const orders = await prisma.workOrder.findMany({
    where: { authorizerId: req.user.id, authorizationStatus: "PENDING" },
    include: {
      tipo: { select: { id: true, name: true, color: true, authorizationLabel: true } },
      createdBy: { select: { id: true, name: true } },
      unit: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  res.json(orders.map((os) => ({
    id: os.id,
    osNumber: os.osNumber,
    tipo: os.tipo,
    formData: os.formData,
    createdBy: os.createdBy,
    unit: os.unit,
    createdAt: os.createdAt,
  })));
}

// GET /api/users/me/delivery-confirmations — OS de entrega aguardando o aceite do
// termo eletrônico de recebimento pelo usuário logado
export async function myDeliveryConfirmations(req, res) {
  const orders = await prisma.workOrder.findMany({
    where: { recipientId: req.user.id, deliveryTermStatus: "PENDING" },
    include: {
      tipo: { select: { id: true, name: true, color: true } },
      createdBy: { select: { id: true, name: true } },
      unit: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  res.json(orders.map((os) => ({
    id: os.id,
    osNumber: os.osNumber,
    tipo: os.tipo,
    formData: os.formData,
    createdBy: os.createdBy,
    unit: os.unit,
    createdAt: os.createdAt,
  })));
}

// GET /api/users/search?q=&limit= — busca leve de usuários ativos por nome (sem CPF/telefone/e-mail)
export async function searchUsers(req, res) {
  const q = (req.query.q || "").toString().trim();
  const limit = Math.min(Number(req.query.limit) || 10, 20);
  if (!q) return res.json([]);

  const users = await prisma.user.findMany({
    where: { active: true, name: { contains: q } },
    select: { id: true, name: true, role: true },
    take: limit,
    orderBy: { name: "asc" },
  });
  res.json(users);
}

// GET /api/users/:id — perfil de um usuário específico, para consulta por técnico/admin
// (ex: dados do solicitante de um chamado) — CPF mascarado, mesmo padrão de listUsers
export async function getUserById(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });

  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      role: true,
      active: true,
      cpf: true,
      matricula: true,
      prefixo: true,
      email: true,
      telefone: true,
      nucleoResponsavel: true,
      createdAt: true,
      unit: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
    },
  });
  if (!user) return res.status(404).json({ error: "Usuário não encontrado" });
  res.json({ ...user, cpf: maskCpf(user.cpf) });
}

// POST /api/users/me/notification-sound — técnico/admin envia áudio customizado (substitui o anterior)
export async function uploadNotificationSound(req, res) {
  const { audio } = req.body || {};
  if (!audio || typeof audio !== "string") {
    return res.status(400).json({ error: "Áudio ausente" });
  }
  if (audio.length > MAX_AUDIO_B64) {
    return res.status(400).json({ error: "Áudio muito grande. Máximo ~2 MB." });
  }

  const filename = await saveNotificationSound(audio, req.user.id);
  if (!filename) {
    return res.status(400).json({ error: "Áudio inválido. Use MP3, WAV, OGG ou M4A." });
  }

  await prisma.user.update({
    where: { id: req.user.id },
    data: { notificationSoundFile: filename },
  });
  await auditProfile(req, "PROFILE_SOUND_UPDATE", "Áudio de notificação personalizado enviado");

  res.json({ ok: true });
}

// DELETE /api/users/me/notification-sound — remove o áudio customizado
export async function removeNotificationSound(req, res) {
  await deleteNotificationSoundFile(req.user.id);
  await prisma.user.update({
    where: { id: req.user.id },
    data: { notificationSoundFile: null },
  });
  await auditProfile(req, "PROFILE_SOUND_REMOVE", "Áudio de notificação personalizado removido");
  res.json({ ok: true });
}

// POST /api/users/me/photo — qualquer usuário define a própria foto de perfil (data URL JPG/PNG/WebP, até 3 MB)
export async function uploadMyPhoto(req, res) {
  const had = !!(await prisma.user.findUnique({ where: { id: req.user.id }, select: { photo: true } }))?.photo;
  const saved = await saveAvatarPhoto(req.body?.photo, req.user.id);
  if (saved.error) return res.status(400).json({ error: saved.error });
  await prisma.user.update({ where: { id: req.user.id }, data: { photo: saved.filename } });
  const photoUrl = avatarUrl(req.user.id, saved.filename);
  req.app.get("io")?.emit("user:photo", { id: req.user.id, photoUrl });
  await auditProfile(req, "PROFILE_PHOTO_UPDATE", had ? "Foto de perfil trocada" : "Foto de perfil definida");
  res.json({ ok: true, photoUrl });
}

// DELETE /api/users/me/photo — volta às iniciais
export async function removeMyPhoto(req, res) {
  await deleteAvatarPhoto(req.user.id);
  await prisma.user.update({ where: { id: req.user.id }, data: { photo: null } });
  req.app.get("io")?.emit("user:photo", { id: req.user.id, photoUrl: null });
  await auditProfile(req, "PROFILE_PHOTO_REMOVE", "Foto de perfil removida");
  res.json({ ok: true });
}

// GET /api/users/lookup?cpf=&telefone=&matricula=&q= — identificação de pessoas pela busca
// rápida (Ctrl+K). Diferente de /users/search (seletores da OS), inclui contas inativas e
// devolve os dados de contato. Telefone e matrícula são gravados como digitados, então a
// comparação ignora pontuação dos dois lados: "(92) 99999-8888" casa com "92999998888".
const LOOKUP_MIN = { cpf: 3, telefone: 4, matricula: 2 };

export async function lookupUsers(req, res) {
  const digits = (v) => String(v ?? "").replace(/\D/g, "");
  const cpf       = digits(req.query.cpf);
  const telefone  = digits(req.query.telefone);
  const matricula = String(req.query.matricula ?? "").replace(/[^0-9A-Za-z]/g, "");
  const q         = String(req.query.q ?? "").trim().replace(/[\\%_]/g, "\\$&");

  if (!cpf && !telefone && !matricula) {
    return res.status(400).json({ error: "Informe cpf, telefone ou matricula" });
  }
  for (const [campo, valor] of Object.entries({ cpf, telefone, matricula })) {
    if (valor && valor.length < LOOKUP_MIN[campo]) {
      return res.status(400).json({ error: `Digite pelo menos ${LOOKUP_MIN[campo]} caracteres em ${campo}` });
    }
  }

  const conds = [];
  if (cpf)       conds.push(Prisma.sql`cpf LIKE ${`%${cpf}%`}`);
  if (telefone)  conds.push(Prisma.sql`REGEXP_REPLACE(COALESCE(telefone, ''), '[^0-9]', '') LIKE ${`%${telefone}%`}`);
  if (matricula) conds.push(Prisma.sql`REGEXP_REPLACE(COALESCE(matricula, ''), '[^0-9A-Za-z]', '') LIKE ${`%${matricula}%`}`);
  if (q)         conds.push(Prisma.sql`name LIKE ${`%${q}%`}`);

  const rows = await prisma.$queryRaw`
    SELECT id FROM User WHERE ${Prisma.join(conds, " AND ")}
    ORDER BY active DESC, name ASC LIMIT 10`;
  const ids = rows.map((r) => Number(r.id));
  if (ids.length === 0) return res.json([]);

  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: {
      id: true, name: true, role: true, active: true, cpf: true, telefone: true, matricula: true,
      department: { select: { name: true } },
      unit: { select: { name: true } },
    },
  });
  const byId = new Map(users.map((u) => [u.id, u]));
  res.json(ids.map((id) => byId.get(id)).filter(Boolean).map((u) => ({ ...u, cpf: maskCpf(u.cpf) })));
}

// PATCH /api/users/me/notifications — usuário liga/desliga cada categoria de notificação
const notificationPrefsSchema = z.object({
  newTickets:     z.boolean(),
  passwordReset:  z.boolean(),
  ticketMessages: z.boolean(),
  ticketStatus:   z.boolean(),
  approvals:      z.boolean(),
  sla:            z.boolean(),
  whatsapp:       z.boolean(),
}).partial();

export async function updateMyNotifications(req, res) {
  const parsed = notificationPrefsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Preferências inválidas" });

  const data = Object.fromEntries(
    Object.entries(parsed.data).map(([key, value]) => [NOTIFICATION_PREFS[key], value]),
  );
  if (Object.keys(data).length === 0) {
    return res.status(400).json({ error: "Nenhuma preferência enviada" });
  }

  const before = formatNotificationPrefs(await prisma.user.findUnique({ where: { id: req.user.id } }));
  const user = await prisma.user.update({ where: { id: req.user.id }, data });
  const after = formatNotificationPrefs(user);
  const diff = Object.keys(parsed.data).filter((k) => before[k] !== after[k]);
  if (diff.length > 0) {
    await auditProfile(
      req, "PROFILE_NOTIFICATIONS_UPDATE",
      diff.map((k) => `${k}: ${before[k] ? "ligado" : "desligado"} → ${after[k] ? "ligado" : "desligado"}`).join(" · "),
      { preferencias: Object.fromEntries(diff.map((k) => [k, { de: before[k], para: after[k] }])) },
    );
  }
  res.json(after);
}

// GET /api/users/me/notification-sound — serve o áudio customizado do usuário logado
export async function getNotificationSound(req, res) {
  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: { notificationSoundFile: true },
  });
  if (!user?.notificationSoundFile) {
    return res.status(404).json({ error: "Nenhum áudio customizado" });
  }
  const filePath = resolveNotificationSoundPath(req.user.id, user.notificationSoundFile);
  if (!filePath) return res.status(404).json({ error: "Nenhum áudio customizado" });

  res.setHeader("Content-Type", mimeForSoundFilename(user.notificationSoundFile));
  res.setHeader("Cache-Control", "private, max-age=86400");
  res.sendFile(filePath, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: "Nenhum áudio customizado" });
  });
}

