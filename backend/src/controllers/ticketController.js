import { avatarUrl } from "../utils/avatarPhoto.js";
import { DEFAULT_BLOCK_MESSAGE, combineBlockRules, findBlockingRule } from "../utils/textBlockRules.js";
import { z } from "zod";
import { ApprovalStatus } from "@prisma/client";
import crypto from "crypto";
import { prisma } from "../config/prisma.js";
import { searchTerm } from "../utils/search.js";
import { maskCpf } from "../utils/cpf.js";
import { buildTicketNumber } from "../utils/ticketNumber.js";
import { nextTicketSeq, nextOsSeq } from "../utils/nextSequence.js";
import { STATUS, canTransition, allowedNext, canReopen, canPause, canResume } from "../utils/ticketStateMachine.js";
import { IMG_PREFIX, saveImageFromDataUrl, resolveImagePath, mimeForFilename, deleteTicketImages, deleteSingleImage } from "../utils/messageImages.js";
import { buildStatusPush } from "./pushController.js";
import { notifyUser, notifyUsers } from "../utils/notifications.js";
import { discordTicketChanged, discordTicketCreated, discordTicketDeleted, discordTicketMessage } from "../utils/discord.js";
import { discordOsCreated } from "../utils/discordModules.js";
import { staffRecipients, ticketStaffRecipients, approverRecipients, approversByDept } from "../utils/notificationRecipients.js";
import { extractInventoryRequests } from "../utils/inventoryRequests.js";
import { effectiveRole, SECTOR_STAFF_ROLE } from "../utils/sector.js";
import { createAuditLog } from "./auditController.js";
import { emitTicket, STAFF_ROOM, CHEFE_ROOM } from "../utils/socketRooms.js";
import { clientIp } from "../utils/clientIp.js";
import {
  SLA_SELECT, formatSla, getSlaPolicy, mergeSla, requesterDeadline, slaComplete, slaPause, slaReopen, slaRespond,
  slaResume, slaRetarget, slaStart,
} from "../utils/sla.js";

// O SLA é controle interno: quem pediu e o chefe recebem no máximo a previsão (requesterDeadline)
const STAFF = ["TECHNICIAN", "ADMIN"];

// Compara o token de acompanhamento em tempo constante — o número do chamado sozinho é
// sequencial (YYYYMMDD-XXXX) e enumerável, então toda rota pública exige também esse
// segredo (gerado em createTicket, embutido no link /acompanhar/:numero/:token).
function isValidTrackToken(ticket, token) {
  if (!ticket || !token) return false;
  const a = Buffer.from(String(ticket.trackToken));
  const b = Buffer.from(String(token));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Deriva a unidade responsável a partir do núcleo (Unit.name segue a convenção de
// nomear as unidades igual ao enum Nucleo — ex: unidade "NIR" para o núcleo NIR).
// Evita chamados ficarem sem unidade quando a subcategoria já define o núcleo.
async function resolveUnitIdForNucleo(nucleo) {
  if (!nucleo) return null;
  const unit = await prisma.unit.findFirst({ where: { name: nucleo } });
  return unit?.id ?? null;
}

// Um chefe de setor sempre tem alçada sobre o próprio setor (User.departmentId),
// além de quaisquer setores adicionais atribuídos via DepartmentChief. Setores só
// entram em DepartmentChief quando explicitamente atribuídos (troca de setor do chefe
// ou edição da lista de setores sob chefia não recriam esse registro automaticamente),
// então o setor "principal" precisa ser somado aqui em toda checagem de alçada.
async function getChiefDeptIds(userId, ownDepartmentId) {
  const extra = await prisma.departmentChief.findMany({
    where: { userId },
    select: { departmentId: true },
  });
  const ids = extra.map((c) => c.departmentId);
  if (ownDepartmentId) ids.push(ownDepartmentId);
  return [...new Set(ids)];
}

// Mesmas regras de escopo do técnico usadas em listTickets (OR de atribuído/unidade/núcleo/
// cancelado/aprovação GTI pendente) — repetidas aqui porque getTicket e transitionTicket
// hoje só checam o cargo, não o escopo, deixando um técnico ver ou agir em chamados de
// outro núcleo só sabendo o id (sequencial, fácil de adivinhar).
export async function isTicketInTechnicianScope(ticket, techUserId) {
  if (ticket.assignedTechId === techUserId) return true;
  if (ticket.status === STATUS.CANCELADO) return true;

  const techUser = await prisma.user.findUnique({
    where: { id: techUserId },
    select: { unitId: true, nucleoResponsavel: true, isGtiChief: true },
  });
  if (!techUser) return false;

  if (techUser.unitId != null && ticket.unitId === techUser.unitId) return true;
  if (techUser.nucleoResponsavel && ticket.nucleoResponsavel === techUser.nucleoResponsavel) return true;

  if (techUser.isGtiChief) {
    const hasGtiApproval = await prisma.ticketApproval.findFirst({
      where: { ticketId: ticket.id, isGtiApproval: true },
      select: { id: true },
    });
    if (hasGtiApproval) return true;
  }

  return false;
}

// Alçada do chefe de setor: os chamados dos setores que chefia, os que esperam a aprovação de um
// deles (no remanejamento com aprovação dupla, o setor de destino), os que ele mesmo abriu e, para
// o chefe da GTI, os que passam pela aprovação da GTI
export async function isTicketInChiefScope(ticket, userId) {
  if (ticket.openedById === userId) return true;
  const actor = await prisma.user.findUnique({ where: { id: userId }, select: { departmentId: true, isGtiChief: true } });
  if (!actor) return false;
  const deptIds = await getChiefDeptIds(userId, actor.departmentId);
  if (ticket.departmentId != null && deptIds.includes(ticket.departmentId)) return true;

  const approvalWhere = [];
  if (deptIds.length) approvalWhere.push({ chefDeptId: { in: deptIds } });
  if (actor.isGtiChief) approvalWhere.push({ isGtiApproval: true });
  if (!approvalWhere.length) return false;
  const approval = await prisma.ticketApproval.findFirst({
    where: { ticketId: ticket.id, OR: approvalWhere },
    select: { id: true },
  });
  return !!approval;
}

const SCOPE_SELECT = {
  id: true, status: true, openedById: true, assignedTechId: true,
  unitId: true, nucleoResponsavel: true, departmentId: true,
};

// Quem age num chamado pela equipe: ADMIN em qualquer um, técnico no escopo, chefe de setor na alçada.
// Quem só pede (USER, equipe de módulo de setor) não passa — as rotas dele têm regras próprias.
export async function hasTicketAccess(user, ticket) {
  if (user.role === "ADMIN") return true;
  if (user.role === "TECHNICIAN") return isTicketInTechnicianScope(ticket, user.id);
  if (user.role === "CHEFE_SETOR") return isTicketInChiefScope(ticket, user.id);
  return false;
}

const SCOPE_DENIED = {
  TECHNICIAN: "Este chamado não está no seu escopo de atendimento",
  CHEFE_SETOR: "Este chamado não é de um setor sob sua chefia",
};

// Middleware das rotas /tickets/:id/* da equipe. transition e start não usam: assumir um chamado sem
// responsável vale em qualquer núcleo, e eles conferem o escopo por conta própria.
export async function ticketScope(req, res, next) {
  const ticket = await prisma.ticket.findUnique({ where: { id: Number(req.params.id) }, select: SCOPE_SELECT });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });
  if (!(await hasTicketAccess(req.user, ticket))) {
    return res.status(403).json({ error: SCOPE_DENIED[req.user.role] ?? "Acesso negado" });
  }
  next();
}

// Comentários: quem abriu, o ADMIN e o técnico da GTI no escopo. O chefe de setor só lê, e só na
// alçada dele. Equipe de módulo de setor (SECTOR_STAFF) não entra nos chamados da GTI.
async function canUseComments(user, ticket, { write }) {
  if (ticket.openedById === user.id) return true;
  if (user.role === "ADMIN") return true;
  if (user.role === "TECHNICIAN") return isTicketInTechnicianScope(ticket, user.id);
  if (!write && user.role === "CHEFE_SETOR") return isTicketInChiefScope(ticket, user.id);
  return false;
}

const CONFLICT_MSG = "Este chamado acabou de ser alterado por outra pessoa. Atualize a tela e tente de novo.";

// Grava só se o chamado ainda está como foi lido (status e responsável): dois técnicos assumindo ou
// movendo ao mesmo tempo não sobrescrevem um ao outro nem duplicam histórico e avisos. O updateMany
// trava a linha até o fim da transação; quem chega depois não encontra mais o estado antigo.
// writes: funções (db) => escrita, executadas na mesma transação. null = conflito (responder 409).
export async function guardedTicketUpdate(ticket, data, writes = []) {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.ticket.updateMany({
      where: { id: ticket.id, status: ticket.status, assignedTechId: ticket.assignedTechId },
      data: { status: data.status ?? ticket.status, assignedTechId: data.assignedTechId ?? ticket.assignedTechId },
    });
    if (count === 0) return null;
    for (const write of writes) await write(tx);
    return tx.ticket.update({ where: { id: ticket.id }, data });
  });
}

// ── Notificações (central/sino) ─────────────────────────────────────────────────
// Disparadas sem await: avisar nunca atrasa nem derruba a ação que gerou o aviso.
const fire = (promise) => { Promise.resolve(promise).catch((err) => console.error("Erro ao notificar:", err)); };
const brief = (ticket, category, sub) => [ticket.department, category, sub].filter(Boolean).join(" · ");

function notifyNewTicket(io, ticket, category, sub, actorId) {
  fire((async () => {
    const ids = await staffRecipients({ nucleoResponsavel: ticket.nucleoResponsavel, excludeId: actorId });
    await notifyUsers(io, ids, {
      type: "new_ticket", title: `Novo chamado — ${ticket.ticketNumber}`, body: brief(ticket, category, sub),
      href: `/painel/chamado/${ticket.id}`, tag: ticket.ticketNumber,
    });
  })());
}

function notifyApprovalNeeded(io, ticket, category, sub, gti = false, approvalDeptId = ticket.departmentId) {
  fire((async () => {
    await notifyUsers(io, await approverRecipients(approvalDeptId, gti), {
      type: "approval",
      title: `${gti ? "Aprovação GTI necessária" : "Aprovação necessária"} — ${ticket.ticketNumber}`,
      body: brief(ticket, category, sub),
      href: gti ? `/painel/chamado/${ticket.id}` : "/painel",
      tag: `${gti ? "gti-" : ""}approval-${ticket.ticketNumber}`,
    });
  })());
}

// Avisa o solicitante da mudança de status do chamado dele
function notifyRequesterStatus(io, ticket, status) {
  if (!ticket.openedById) return;
  const push = buildStatusPush(ticket, status);
  fire(notifyUser(io, ticket.openedById, {
    type: "status", title: push.title, body: push.body, href: `/meus-chamados?q=${encodeURIComponent(ticket.ticketNumber)}`, tag: push.tag,
  }));
}

// Avisa o técnico que recebeu o chamado (assumiu por outro, ou foi transferido para ele)
function notifyAssignment(io, ticket, techId, actorId, verb) {
  if (!techId || techId === actorId) return;
  fire(notifyUser(io, techId, {
    type: "assignment", title: `Chamado ${verb} você — ${ticket.ticketNumber}`,
    body: [ticket.department, ticket.requesterName].filter(Boolean).join(" · "), href: `/painel/chamado/${ticket.id}`,
    tag: `assign-${ticket.id}`,
  }));
}

const createTicketSchema = z.object({
  departmentId:         z.number().int().positive().optional().nullable(),
  categoryId:           z.number().int().positive(),
  subcategoryId:        z.number().int().positive().optional().nullable(),
  freeTextDescription:  z.string().max(2000).optional().nullable(),
  anyDeskCode:          z.string().max(20).optional().nullable(),
  extraData:            z.record(z.unknown()).optional().nullable(),
  // Chamado aberto em nome de outra pessoa (todos opcionais)
  beneficiaryName:      z.string().min(2).max(191).optional().nullable(),
  beneficiaryMatricula: z.string().max(191).optional().nullable(),
  beneficiaryEmail:     z.string().email().max(191).optional().nullable(),
  beneficiaryDept:      z.string().max(191).optional().nullable(),
});

export async function createTicket(req, res) {
  const parsed = createTicketSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Dados inválidos", details: parsed.error.issues });
  }
  const data = parsed.data;

  const requester = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!requester || !requester.active) {
    return res.status(401).json({ error: "Usuário não encontrado" });
  }

  const deptId = data.departmentId || requester.departmentId;
  if (!deptId) return res.status(400).json({ error: "Selecione um setor" });

  const dept = await prisma.department.findUnique({ where: { id: deptId } });
  if (!dept || !dept.active) {
    return res.status(400).json({ error: "Setor inválido ou inativo" });
  }

  const category = await prisma.category.findUnique({
    where: { id: data.categoryId },
    include: { subcategories: true },
  });
  if (!category) return res.status(400).json({ error: "Categoria inexistente" });

  const isRemote    = category.code === "REMOTE";
  const selectedSub = (!isRemote && data.subcategoryId)
    ? category.subcategories.find((s) => s.id === data.subcategoryId)
    : null;
  const isOutro = selectedSub?.name === "Outro";
  const blockedBy = findBlockingRule(combineBlockRules(selectedSub?.blockRules, category.blockRules), data.freeTextDescription);
  if (blockedBy) {
    return res.status(400).json({ error: blockedBy.message || DEFAULT_BLOCK_MESSAGE });
  }

  if (isRemote) {
    if (!data.anyDeskCode || data.anyDeskCode.trim().length < 3) {
      return res.status(400).json({ error: "Informe o código do AnyDesk (mínimo 3 caracteres)" });
    }
    if (!data.freeTextDescription || data.freeTextDescription.trim().length < 5) {
      return res.status(400).json({ error: "Descreva o problema (mínimo 5 caracteres)" });
    }
  } else if (category.allowsFreeText) {
    if (!data.freeTextDescription || data.freeTextDescription.trim().length < 5) {
      return res.status(400).json({ error: "Descreva o problema (mínimo 5 caracteres)" });
    }
  } else {
    if (!data.subcategoryId) {
      return res.status(400).json({ error: "Subcategoria é obrigatória" });
    }
    if (!selectedSub) return res.status(400).json({ error: "Subcategoria inválida para essa categoria" });
    if (isOutro && (!data.freeTextDescription || data.freeTextDescription.trim().length < 5)) {
      return res.status(400).json({ error: "Descreva o problema (mínimo 5 caracteres)" });
    }
  }

  // ── Campos "item de inventário" com itens pré-definidos na subcategoria ──
  if (selectedSub?.formType === "custom" && selectedSub.customFields) {
    let fields = [];
    try { fields = JSON.parse(selectedSub.customFields); } catch {}
    for (const f of fields) {
      if (f.type !== "inventory_item" || !f.inventoryItems?.length) continue;
      const allowed = new Set(f.inventoryItems.map((i) => i.id));
      const requested = extractInventoryRequests({ [f.key]: data.extraData?.[f.key] });
      if (requested.some((r) => !allowed.has(r.itemId))) {
        return res.status(400).json({ error: `Item não permitido no campo "${f.label}"` });
      }
    }
  }

  // ── Flags da subcategoria ────────────────────────────────────────────────
  const requiresApproval      = selectedSub?.requiresApproval      ?? false;
  const dualApproval          = selectedSub?.dualApproval           ?? false;
  const requiresPresential    = isRemote ? false : (selectedSub?.requiresPresential    ?? true);
  const requiresCauseSolution = isRemote ? true  : (selectedSub?.requiresCauseSolution ?? true);
  // Subcategoria com OS vinculada → fluxo de Solicitação de Evento (aprovação dupla: setor + GTI)
  const isEvento = !!(selectedSub?.linkedOsTypeId);

  // Para aprovação dupla padrão (ex: remanejamento de setor), o targetDeptId vem em extraData
  const extraData   = data.extraData ?? null;
  const targetDeptId = (dualApproval && !isEvento && extraData?.targetDeptId)
    ? Number(extraData.targetDeptId)
    : null;

  // Valida setor alvo para aprovação dupla padrão
  if (dualApproval && !isEvento && !targetDeptId) {
    return res.status(400).json({ error: "Selecione o setor de destino para a realocação" });
  }
  if (targetDeptId) {
    const targetDept = await prisma.department.findUnique({ where: { id: targetDeptId } });
    if (!targetDept || !targetDept.active) {
      return res.status(400).json({ error: "Setor de destino inválido ou inativo" });
    }
  }

  // ── Monta registros de aprovação ────────────────────────────────────────
  const approvalDeptId = (dualApproval && !isEvento && targetDeptId) ? targetDeptId : deptId;
  // Evento: sem auto-aprovação (requer deliberação explícita do setor + GTI)
  let selfApproval = false;
  if (requiresApproval && !isEvento) {
    if (req.user.role === "ADMIN" || req.user.role === "CHEFE_SETOR") {
      // req.user vem do JWT e não carrega departmentId — busca no banco
      const actor = await prisma.user.findUnique({ where: { id: req.user.id }, select: { departmentId: true } });
      if (req.user.role === "ADMIN") {
        selfApproval = actor?.departmentId === approvalDeptId;
      } else {
        const chiefDeptIds = await getChiefDeptIds(req.user.id, actor?.departmentId);
        selfApproval = chiefDeptIds.includes(approvalDeptId);
      }
    }
  }

  let approvalRecords = [];
  if (isEvento && requiresApproval) {
    // Solicitação de Evento: chefe do setor solicitante + chefe da GTI
    approvalRecords = [
      { chefDeptId: deptId, isGtiApproval: false },
      { chefDeptId: null,   isGtiApproval: true  },
    ];
  } else if (requiresApproval && !selfApproval) {
    approvalRecords = [{ chefDeptId: approvalDeptId, isGtiApproval: false }];
  }

  // SLA: o relógio só começa quando o chamado pode ser atendido (o que espera aprovação começa ao ser aprovado)
  const priority = selectedSub?.defaultPriority ?? category.defaultPriority ?? "MEDIUM";
  const sla = requiresApproval && !selfApproval
    ? {}
    : slaStart(await getSlaPolicy(), { category, subcategory: selectedSub, priority });

  const nucleoResponsavel = selectedSub?.nucleoResponsavel ?? null;
  const autoUnitId        = await resolveUnitIdForNucleo(nucleoResponsavel);

  const ticketPayload = {
    requesterName:       requester.name,
    requesterCpf:        requester.cpf,
    requesterMatricula:   requester.matricula || null,
    requesterEmail:       requester.email     || null,
    beneficiaryName:      data.beneficiaryName      || null,
    beneficiaryMatricula: data.beneficiaryMatricula || null,
    beneficiaryEmail:     data.beneficiaryEmail     || null,
    beneficiaryDept:      data.beneficiaryDept      || null,
    department:           dept.name,
    departmentId:        dept.id,
    priority,
    nucleoResponsavel,
    unitId:              autoUnitId,
    ...sla,
    categoryId:          data.categoryId,
    subcategoryId:       (!isRemote && !category.allowsFreeText) ? data.subcategoryId : null,
    freeTextDescription: isRemote
      ? (data.freeTextDescription?.trim() || null)
      : (!isRemote && (category.allowsFreeText || isOutro))
        ? data.freeTextDescription.trim()
        : (data.freeTextDescription?.trim() || null),
    anyDeskCode:    isRemote ? data.anyDeskCode.trim() : null,
    extraData,
    presential:            requiresPresential,
    requiresCauseSolution: requiresCauseSolution,
    approvalStatus: requiresApproval ? (selfApproval ? "APPROVED" : "PENDING") : "NOT_REQUIRED",
    openedById:     req.user?.id ?? null,
    status:         STATUS.OPEN,
    history: { create: { toStatus: STATUS.OPEN } },
    ...(approvalRecords.length > 0 && {
      approvals: { create: approvalRecords },
    }),
  };

  const seq          = await nextTicketSeq();
  const ticketNumber = buildTicketNumber(seq);
  // Segredo não-adivinhável exigido junto do número em toda ação pública de acompanhamento
  // (ver/chat/avaliar) — o número sozinho é sequencial (YYYYMMDD-XXXX) e enumerável.
  const trackToken    = crypto.randomBytes(24).toString("hex");
  const ticket        = await prisma.ticket.create({ data: { ticketNumber, trackToken, ...ticketPayload } });

  const io = req.app.get("io");
  io?.to([STAFF_ROOM, CHEFE_ROOM]).emit("ticket:created", {
    id:                ticket.id,
    ticketNumber:      ticket.ticketNumber,
    requesterName:     ticket.requesterName,
    department:        ticket.department,
    category:          category.name,
    subcategory:       selectedSub?.name ?? null,
    nucleoResponsavel: ticket.nucleoResponsavel ?? null,
    fromUserId:        req.user?.id ?? null,
  });

  if (requiresApproval && !selfApproval) {
    io?.to(CHEFE_ROOM).emit("ticket:approval-needed", {
      ticketNumber: ticket.ticketNumber,
      department:   ticket.department,
      departmentId: isEvento ? deptId : approvalDeptId,
      category:     category.name,
      subcategory:  selectedSub?.name ?? null,
    });
    if (isEvento) {
      io?.to(CHEFE_ROOM).emit("ticket:gti-approval-needed", {
        ticketNumber: ticket.ticketNumber,
        department:   ticket.department,
        category:     category.name,
        subcategory:  selectedSub?.name ?? null,
      });
    }
  }

  notifyNewTicket(io, ticket, category.name, selectedSub?.name ?? null, req.user?.id ?? null);
  fire(discordTicketCreated(ticket.id));
  if (requiresApproval && !selfApproval) {
    notifyApprovalNeeded(io, ticket, category.name, selectedSub?.name ?? null, false, isEvento ? deptId : approvalDeptId);
    if (isEvento) notifyApprovalNeeded(io, ticket, category.name, selectedSub?.name ?? null, true);
  }

  res.status(201).json({
    ticketNumber: ticket.ticketNumber,
    trackToken:   ticket.trackToken,
    openedAt:     ticket.openedAt,
    approvalStatus: ticket.approvalStatus,
  });
}

// ── GET público ──────────────────────────────────────────────────────────────
export async function getTicketPublic(req, res) {
  const { ticketNumber, token } = req.params;
  const ticket = await prisma.ticket.findUnique({
    where: { ticketNumber },
    include: {
      category:     true,
      subcategory:  { include: { linkedOsType: { select: { name: true, fields: true } } } },
      unit:         true,
      assignedTech: { select: { name: true, id: true, photo: true } },
      pauseFlag:    { select: { label: true, color: true } },
      feedback:     true,
      approvals: {
        where:  { status: "REJECTED" },
        select: { note: true, decidedAt: true },
        take:   1,
      },
      // Histórico simples de OS's vinculadas — endpoint é público, então só nome do tipo e
      // status (sem número da OS, técnico, ou qualquer outro dado interno).
      workOrders: {
        select: { workOrder: { select: { status: true, createdAt: true, tipo: { select: { name: true } } } } },
        orderBy: { workOrder: { createdAt: "asc" } },
      },
    },
  });
  if (!isValidTrackToken(ticket, token)) return res.status(404).json({ error: "Chamado não encontrado" });

  // Preview dos dados do evento (data, hora, local...). O solicitante preenche esses campos
  // na abertura, mas eles só ficavam visíveis depois que todas as aprovações saíam e a OS era
  // criada. Manda o valor cru + o tipo para o navegador formatar datas no fuso do usuário;
  // imagens viram só a contagem, para não trafegar base64 num endpoint público.
  const osTypeFields = Array.isArray(ticket.subcategory?.linkedOsType?.fields)
    ? ticket.subcategory.linkedOsType.fields
    : [];
  const preFillData = ticket.extraData?.osPreFill?.formData ?? {};
  const eventFields = osTypeFields
    .map((f) => {
      const raw = preFillData[f.key];
      if (f.type === "image") {
        return { label: f.label, type: "image", value: Array.isArray(raw) ? raw.length : (raw ? 1 : 0) };
      }
      return { label: f.label, type: f.type, value: raw ?? null };
    })
    .filter((f) => (f.type === "image"
      ? f.value > 0
      : f.value !== null && f.value !== "" && !(Array.isArray(f.value) && f.value.length === 0)));

  res.json({
    ticketNumber:        ticket.ticketNumber,
    status:              ticket.status,
    approvalStatus:      ticket.approvalStatus,
    approvalNote:        ticket.approvals?.[0]?.note || null,
    approvalDecidedAt:   ticket.approvals?.[0]?.decidedAt || null,
    requesterName:       ticket.requesterName,
    beneficiaryName:     ticket.beneficiaryName || null,
    department:          ticket.department,
    category:            ticket.category?.name,
    subcategory:         ticket.subcategory?.name,
    subcategoryCode:     ticket.subcategory?.code ?? null,
    freeTextDescription: ticket.freeTextDescription,
    anyDeskCode:         ticket.anyDeskCode || null,
    isRemote:            !!(ticket.anyDeskCode),
    presential:          ticket.presential,
    completionNote:      ticket.completionNote || null,
    cancelNote:          ticket.cancelNotePublic ? (ticket.cancelNote || null) : null,
    previousStatus:      ticket.previousStatus || null,
    pauseNote:           ticket.pauseNote || null,
    pauseFlag:           ticket.status === "PAUSADO" && ticket.pauseFlag ? { label: ticket.pauseFlag.label, color: ticket.pauseFlag.color } : null,
    pausedAt:            ticket.pausedAt || null,
    totalPausedMs:       Number(ticket.totalPausedMs ?? 0),
    unit:                ticket.unit?.name || null,
    technician:          ticket.assignedTech?.name || null,
    technicianPhotoUrl:  ticket.assignedTech ? avatarUrl(ticket.assignedTech.id, ticket.assignedTech.photo) : null,
    openedAt:            ticket.openedAt,
    viewedAt:            ticket.viewedAt,
    enRouteAt:           ticket.enRouteAt,
    inServiceAt:         ticket.inServiceAt,
    completedAt:         ticket.completedAt,
    priority:            ticket.priority,
    expectedBy:          requesterDeadline(await getSlaPolicy(), ticket),
    hasFeedback:         !!ticket.feedback,
    feedback: ticket.feedback ? {
      rating:          ticket.feedback.rating,
      comment:         ticket.feedback.comment,
      adminResponse:   ticket.feedback.adminResponse,
      adminResponseAt: ticket.feedback.adminResponseAt,
    } : null,
    osChain: ticket.workOrders.map((tw) => ({ tipo: tw.workOrder.tipo?.name || "OS", status: tw.workOrder.status })),
    eventTypeName: ticket.subcategory?.linkedOsType?.name || null,
    eventFields,
  });
}

// ── LIST ─────────────────────────────────────────────────────────────────────
export async function listTickets(req, res) {
  const { status, unitId, technicianId, from, to, completedFrom, completedTo, categoryId, cursor, limit, search, pendingForDept, department, pendingGti, reopened, nucleoResponsavel, openDept } = req.query;

  // Retorno antecipado para Chefe da GTI buscando aprovações de eventos pendentes
  if (pendingGti === "true") {
    const gtiUser = await prisma.user.findUnique({ where: { id: req.user.id }, select: { isGtiChief: true } });
    if (!gtiUser?.isGtiChief) return res.json({ tickets: [], nextCursor: null });
    const gtiTickets = await prisma.ticket.findMany({
      where: {
        approvalStatus: "PENDING",
        approvals: { some: { isGtiApproval: true, status: "PENDING" } },
      },
      include: {
        category:    true,
        subcategory: true,
        unit:        { select: { id: true, name: true } },
        assignedTech: { select: { id: true, name: true } },
        approvals: {
          include: {
            chefDept: { select: { id: true, name: true } },
            chefUser: { select: { name: true } },
          },
        },
      },
      orderBy: { openedAt: "asc" },
      take: Math.min(Number(limit) || 100, 100),
    });
    return res.json({ tickets: gtiTickets.map(formatTicket), nextCursor: null });
  }

  const where = {};

  if (status)       where.status      = status;
  if (!status && req.query.active === "true") where.status = { notIn: [STATUS.COMPLETED, STATUS.CANCELADO] };
  if (unitId)       where.unitId      = Number(unitId);
  if (technicianId) where.assignedTechId = Number(technicianId);
  if (categoryId)   where.categoryId  = Number(categoryId);
  if (department)   where.department  = department;
  if (nucleoResponsavel === "__null__") {
    where.nucleoResponsavel = null;
  } else if (nucleoResponsavel) {
    where.nucleoResponsavel = nucleoResponsavel;
  }
  // A reabertura não altera a data de abertura original.
  if (reopened === "true") where.reopenedAt = { not: null };
  if (from || to) {
    where.openedAt = {};
    if (from) where.openedAt.gte = new Date(from);
    if (to)   where.openedAt.lte = new Date(to);
  }
  // Recorte pela data de CONCLUSÃO (o quadro de concluídos do dia): `from`/`to` filtram a data
  // de abertura, então um chamado aberto em outro dia/mês nunca entraria por eles.
  if (completedFrom || completedTo) {
    where.completedAt = {};
    if (completedFrom) where.completedAt.gte = new Date(completedFrom);
    if (completedTo)   where.completedAt.lte = new Date(completedTo);
  }
  // Busca e filtro de role geram ORs independentes — combinados via AND no final
  const andClauses = [];
  if (search) {
    const q = search.trim();
    andClauses.push({
      OR: [
        { ticketNumber:        { contains: q } },
        { requesterName:       { contains: q } },
        { freeTextDescription: { contains: q } },
        { department:          { contains: q } },
      ],
    });
  }

  const q = searchTerm(req.query.q);
  if (q) {
    andClauses.push({
      OR: [
        { ticketNumber:        { contains: q } },
        { requesterName:       { contains: q } },
        { freeTextDescription: { contains: q } },
        { department:          { contains: q } },
        { category:            { name: { contains: q } } },
        { subcategory:         { name: { contains: q } } },
      ],
    });
  }

  // ── Filtros por role ────────────────────────────────────────────────────
  if (req.user.role === "CHEFE_SETOR") {
    const actor = await prisma.user.findUnique({ where: { id: req.user.id }, select: { departmentId: true } });
    const chiefDeptIds = await getChiefDeptIds(req.user.id, actor?.departmentId);
    if (chiefDeptIds.length === 0) return res.json({ tickets: [], nextCursor: null });

    if (openDept === "true") {
      // Visão somente-leitura: todos os chamados abertos do(s) setor(es) sob sua chefia,
      // não só os que aguardam a aprovação dele (que é o filtro padrão abaixo). Chefe não
      // é atribuído a chamados nem tem acesso ao chat — só acompanhamento.
      where.departmentId = { in: chiefDeptIds };
      where.status = { notIn: [STATUS.COMPLETED, STATUS.CANCELADO] };
    } else {
      // Chefe vê apenas chamados PENDENTES da aprovação dos setores sob sua chefia (pode ser mais de um)
      where.approvalStatus = "PENDING";
      where.approvals = {
        some: { chefDeptId: { in: chiefDeptIds }, status: "PENDING" },
      };
    }
  } else if (req.user.role === "ADMIN") {
    // Aprovações paradas: o setor que aprova não tem nenhum chefe validado e ativo — só o ADMIN decide
    if (req.query.pendingOrphan === "true") {
      const pending = await prisma.ticket.findMany({
        where: { approvalStatus: "PENDING", approvals: { some: { isGtiApproval: false, status: "PENDING" } } },
        select: { id: true, approvals: { where: { isGtiApproval: false, status: "PENDING" }, select: { chefDeptId: true } } },
        take: 500,
      });
      const byDept = await approversByDept(pending.flatMap((t) => t.approvals.map((a) => a.chefDeptId)));
      const orphanIds = pending.filter((t) => t.approvals.some((a) => !a.chefDeptId || !byDept[a.chefDeptId]?.approvers.length)).map((t) => t.id);
      where.id = { in: orphanIds };
    } else if (pendingForDept) {
      where.approvalStatus = "PENDING";
      where.approvals = { some: { chefDeptId: Number(pendingForDept), status: "PENDING" } };
    }
    // ADMIN sem pendingForDept vê tudo (sem filtro adicional)
  } else if (req.user.role === "TECHNICIAN") {
    const techUser = await prisma.user.findUnique({ where: { id: req.user.id }, select: { unitId: true, nucleoResponsavel: true, isGtiChief: true } });
    // Técnico padrão não vê chamados aguardando aprovação; Chefe da GTI pode ver os de evento
    if (!techUser?.isGtiChief) {
      where.approvalStatus = { not: "PENDING" };
    }
    const orConditions = [
      { assignedTechId: req.user.id },
      { unitId: techUser?.unitId || -1 },
      // Cancelados por rejeição do chefe não têm atribuição — visíveis para todos os técnicos
      { status: STATUS.CANCELADO },
    ];
    if (techUser?.nucleoResponsavel) {
      orConditions.push({ nucleoResponsavel: techUser.nucleoResponsavel });
    }
    if (techUser?.isGtiChief) {
      // Chefe da GTI também vê tickets de evento aguardando sua aprovação
      orConditions.push({ approvals: { some: { isGtiApproval: true } } });
    }
    andClauses.push({ OR: orConditions });
  } else if (req.user.role === "USER") {
    where.openedById = req.user.id;
  }
  // ADMIN vê tudo (sem filtro adicional)

  if (andClauses.length > 0) where.AND = andClauses;

  // O quadro percorre as páginas de ativos sem aumentar o teto por consulta.
  const take        = Math.min(Number(limit) || 200, 500);
  const cursorClause = cursor ? { cursor: { id: Number(cursor) }, skip: 1 } : {};

  const rows = await prisma.ticket.findMany({
    where,
    select: {
      id:                    true,
      ticketNumber:          true,
      openedById:            true,
      trackToken:            true,
      requesterName:         true,
      requesterCpf:          true,
      requesterMatricula:    true,
      requesterEmail:        true,
      beneficiaryName:       true,
      beneficiaryMatricula:  true,
      beneficiaryEmail:      true,
      beneficiaryDept:       true,
      department:            true,
      freeTextDescription:   true,
      extraData:             true,
      anyDeskCode:           true,
      priority:              true,
      nucleoResponsavel:     true,
      presential:            true,
      requiresCauseSolution: true,
      approvalStatus:        true,
      status:                true,
      ...SLA_SELECT,
      openedAt:              true,
      viewedAt:              true,
      enRouteAt:             true,
      inServiceAt:           true,
      completedAt:           true,
      reopenedAt:            true,
      pausedAt:              true,
      totalPausedMs:         true,
      pauseFlag: { select: { id: true, label: true, color: true } },
      category:    { select: { id: true, name: true, code: true, icon: true, color: true } },
      subcategory: { select: { id: true, name: true, code: true } },
      unit:        { select: { id: true, name: true } },
      assignedTech: { select: { id: true, name: true } },
      approvals: {
        select: {
          id: true, chefDeptId: true, isGtiApproval: true, status: true, note: true, decidedAt: true,
          chefDept: { select: { name: true } },
          chefUser: { select: { name: true } },
        },
      },
      workOrders: { select: { workOrder: { select: { id: true, osNumber: true, status: true, tipo: { select: { name: true, color: true } } } } } },
    },
    // Desempate estável para o cursor quando várias aberturas têm a mesma data.
    orderBy: [{ openedAt: "desc" }, { id: "desc" }],
    take:    take + 1,
    ...cursorClause,
  });

  // Total do que a busca encontrou, para a tela dizer quanto falta carregar
  const total = q ? await prisma.ticket.count({ where }) : undefined;

  const hasMore   = rows.length > take;
  const tickets   = hasMore ? rows.slice(0, take) : rows;
  const nextCursor = hasMore ? tickets[tickets.length - 1].id : null;

  // trackToken só vai pra quem abriu o próprio chamado — dá pra montar o link de
  // acompanhamento (com chat) sem expor o token de chamados de outras pessoas que
  // apareçam na mesma listagem (ex: chefe de setor vendo os chamados do setor dele).
  const formatted = tickets.map((t) => {
    const f = formatTicket(t);
    if (!STAFF.includes(req.user.role)) delete f.sla;
    if (t.openedById === req.user.id) f.trackToken = t.trackToken;
    return f;
  });

  res.json({ tickets: formatted, nextCursor, total });
}

// ── DETAIL ────────────────────────────────────────────────────────────────────
export async function getTicket(req, res) {
  const id = Number(req.params.id);
  const ticket = await prisma.ticket.findUnique({
    where: { id },
    include: {
      category:    true,
      subcategory: true,
      unit:        true,
      assignedTech: { select: { id: true, name: true } },
      openedBy:     { select: { id: true, photo: true } },
      pauseFlag: { select: { id: true, label: true, color: true } },
      history: {
        include: { actor: { select: { id: true, name: true } } },
        orderBy: { createdAt: "asc" },
      },
      feedback: true,
      slaEvents: { include: { actor: { select: { id: true, name: true } } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
      comments: {
        include: { author: { select: { id: true, name: true, role: true } } },
        orderBy: { createdAt: "asc" },
      },
      approvals: {
        include: {
          chefDept: { select: { id: true, name: true } },
          chefUser: { select: { name: true } },
        },
      },
      workOrders: { include: { workOrder: { select: {
        id: true, osNumber: true, status: true, tipo: { select: { name: true, color: true } },
        flags: { where: { resolvedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true, label: true, type: { select: { color: true } } } },
      } } } },
    },
  });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });

  if (!(await hasTicketAccess(req.user, ticket))) {
    return res.status(403).json({ error: SCOPE_DENIED[req.user.role] ?? "Acesso negado" });
  }

  // Etapas do chefe de setor ainda pendentes: quem pode aprovar (ou o aviso de que ninguém pode)
  const pendingDeptIds = ticket.approvalStatus === "PENDING"
    ? ticket.approvals.filter((a) => a.status === "PENDING" && !a.isGtiApproval && a.chefDeptId).map((a) => a.chefDeptId)
    : [];
  const waiting = pendingDeptIds.length ? await approversByDept(pendingDeptIds) : {};

  const formatted = formatTicket(ticket);
  // Flags de OS são anotações internas da equipe: quem pediu (ou o chefe) não as recebe
  const isStaff = STAFF.includes(req.user.role);
  if (!isStaff && formatted.osSteps) {
    formatted.osSteps = formatted.osSteps.map(({ flags, ...s }) => s);
  }
  if (!isStaff) delete formatted.sla;

  res.json({
    ...formatted,
    approvalWaitingOn: pendingDeptIds.map((id) => ({
      departmentId: id,
      department: ticket.approvals.find((a) => a.chefDeptId === id)?.chefDept?.name ?? null,
      approvers: waiting[id].approvers.map((u) => u.name),
      declared: waiting[id].declared.map((u) => u.name),
    })),
    anyDeskCode:  ticket.anyDeskCode || null,
    isRemote:     !!(ticket.anyDeskCode),
    cause:        ticket.cause,
    solution:     ticket.solution,
    history:      ticket.history,
    ...(isStaff ? { slaEvents: ticket.slaEvents } : {}),
    comments:     ticket.comments,
    allowedNext:  allowedNext(ticket.status),
    feedback:     ticket.feedback,
    requesterPhotoUrl: ticket.openedBy ? avatarUrl(ticket.openedBy.id, ticket.openedBy.photo) : null,
  });
}

// ── APPROVE / REJECT (Chefe de Setor, Admin, ou Chefe da GTI) ────────────────
export async function approveTicket(req, res) {
  const id = Number(req.params.id);
  const { status, note } = req.body || {};
  const { APPROVED, REJECTED, PENDING } = ApprovalStatus;

  if (![APPROVED, REJECTED].includes(status)) {
    return res.status(400).json({ error: "Status inválido. Use APPROVED ou REJECTED." });
  }

  // Verifica permissão: CHEFE_SETOR, ADMIN ou Chefe da GTI
  const actorUser = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: { role: true, isGtiChief: true, departmentId: true },
  });
  const canApprove = ["CHEFE_SETOR", "ADMIN"].includes(actorUser?.role) || actorUser?.isGtiChief;
  if (!canApprove) {
    return res.status(403).json({ error: "Sem permissão para aprovar chamados." });
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id },
    include: { approvals: true, category: true, subcategory: true },
  });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });
  if (ticket.approvalStatus !== PENDING) {
    return res.status(400).json({ error: "Este chamado não está aguardando aprovação." });
  }

  // Determina qual registro de aprovação atualizar
  let targetApproval = null;

  if (actorUser.role === "ADMIN") {
    // Admin pode aprovar qualquer pendência
    targetApproval = ticket.approvals.find((a) => a.status === PENDING);
  } else if (actorUser.isGtiChief) {
    // Chefe da GTI: aprova o registro de aprovação GTI
    targetApproval = ticket.approvals.find((a) => a.isGtiApproval && a.status === PENDING);
  } else {
    // Chefe de Setor: busca o registro de algum dos setores sob sua chefia
    const chiefDeptIds = await getChiefDeptIds(req.user.id, actorUser.departmentId);
    if (chiefDeptIds.length === 0) {
      return res.status(403).json({ error: "Você não está associado a nenhum setor." });
    }
    targetApproval = ticket.approvals.find(
      (a) => !a.isGtiApproval && chiefDeptIds.includes(a.chefDeptId) && a.status === PENDING
    );
  }

  if (!targetApproval) {
    return res.status(403).json({ error: "Você não tem uma aprovação pendente neste chamado." });
  }

  const result = await prisma.$transaction(async (tx) => {
    // Trava o chamado antes de decidir a etapa: setor e GTI podem aprovar ao mesmo tempo.
    const guard = await tx.ticket.updateMany({
      where: { id, status: ticket.status, approvalStatus: PENDING },
      data: { approvalStatus: PENDING },
    });
    if (!guard.count) return null;

    const decision = await tx.ticketApproval.updateMany({
      where: { id: targetApproval.id, ticketId: id, status: PENDING },
      data: { status, note: note || null, decidedAt: new Date(), chefUserId: req.user.id },
    });
    if (!decision.count) return null;

    const approvals = await tx.ticketApproval.findMany({ where: { ticketId: id }, select: { status: true } });
    const approvalStatus = approvals.some((a) => a.status === REJECTED) ? REJECTED
      : approvals.every((a) => a.status === APPROVED) ? APPROVED : PENDING;
    if (approvalStatus === PENDING) return { approvalStatus };

    if (approvalStatus === REJECTED) {
      const completionNote = note?.trim() || "Recusado";
      await tx.ticket.update({
        where: { id },
        data: {
          approvalStatus, status: STATUS.CANCELADO, completionNote,
          history: {
            create: {
              fromStatus: ticket.status, toStatus: STATUS.CANCELADO,
              actorId: req.user.id, internalNote: completionNote,
            },
          },
        },
      });
      return { approvalStatus };
    }

    // O SLA começa na aprovação total, sem contar a espera pelos chefes.
    const approved = await tx.ticket.update({
      where: { id },
      data: {
        approvalStatus,
        ...slaStart(await getSlaPolicy(tx), ticket, new Date(), { note: "Chamado aprovado" }),
      },
      select: { subcategory: { select: { linkedOsTypeId: true } }, _count: { select: { workOrders: true } } },
    });
    const tipoId = approved.subcategory?.linkedOsTypeId;
    if (!tipoId || approved._count.workOrders) return { approvalStatus };

    const preFill = ticket.extraData?.osPreFill ?? {};
    const os = await tx.workOrder.create({
      data: {
        osNumber: `OS-${buildTicketNumber(await nextOsSeq(tx))}`,
        tipoId,
        problema:    preFill.problema  || null,
        formData:    preFill.formData  || undefined,
        createdById: ticket.openedById || req.user.id,
        tickets: { create: { ticketId: id } },
      },
      select: { id: true, osNumber: true },
    });
    return { approvalStatus, os };
  });

  if (!result) return res.status(409).json({ error: CONFLICT_MSG, code: "TICKET_CHANGED" });

  const { approvalStatus, os } = result;
  if (os) {
    req.app.get("io")?.to(STAFF_ROOM).emit("workorder:created", { id: os.id, osNumber: os.osNumber });
    fire(discordOsCreated(os.id));
  }
  fire(approvalStatus === APPROVED ? discordTicketCreated(id) : discordTicketChanged(id));

  res.json({ ok: true, approvalStatus });
}

// ── TRANSITION ────────────────────────────────────────────────────────────────
export async function transitionTicket(req, res) {
  const id = Number(req.params.id);
  const { toStatus, unitId, assignedTechId, internalNote, internalNoteImage, cause, solution, completionNote, unitSelections, moveToTechNucleo } = req.body || {};

  const ticket = await prisma.ticket.findUnique({ where: { id } });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });

  if (internalNoteImage && internalNoteImage.length > MAX_IMG_B64) {
    return res.status(400).json({ error: "Imagem muito grande. Máximo 3 MB." });
  }

  if (!canTransition(ticket.status, toStatus)) {
    return res.status(400).json({
      error: `Transição inválida: ${ticket.status} → ${toStatus}`,
    });
  }

  if (!["TECHNICIAN", "ADMIN"].includes(req.user.role)) {
    return res.status(403).json({ error: "Apenas técnicos e administradores podem alterar o status" });
  }

  if (req.user.role === "TECHNICIAN") {
    if (ticket.assignedTechId !== null && ticket.assignedTechId !== req.user.id) {
      return res.status(403).json({ error: "Este chamado está atribuído a outro técnico" });
    }
    // Assumir um chamado que ainda não tem técnico (Aberto → Visualizado) é permitido mesmo
    // fora do núcleo do técnico. O chamado continua no núcleo dele; quem assume passa a ter
    // escopo por ser o responsável (assignedTechId). Qualquer outra ação continua restrita ao escopo.
    const claiming = toStatus === STATUS.VIEWED && ticket.assignedTechId === null;
    if (!claiming && !(await isTicketInTechnicianScope(ticket, req.user.id))) {
      return res.status(403).json({ error: "Este chamado não está no seu escopo de atendimento" });
    }
  }

  // Bloqueia transição se aprovação ainda pendente ou rejeitada
  if (toStatus === STATUS.VIEWED) {
    if (ticket.approvalStatus === "PENDING") {
      return res.status(400).json({ error: "Este chamado aguarda aprovação do Chefe de Setor antes de ser atendido." });
    }
    if (ticket.approvalStatus === "REJECTED") {
      return res.status(400).json({ error: "Este chamado foi reprovado pelo Chefe de Setor e não pode ser atendido." });
    }
  }

  const updateData = { status: toStatus };
  let nucleoNote = null;
  const now = new Date();

  if (toStatus === STATUS.VIEWED) {
    updateData.viewedAt = now;
    Object.assign(updateData, slaRespond(ticket, now, { actorId: req.user.id }));
    if (!assignedTechId) {
      return res.status(400).json({ error: "Técnico é obrigatório ao visualizar" });
    }
    const tech = await prisma.user.findUnique({
      where: { id: Number(assignedTechId) },
      select: { unitId: true, nucleoResponsavel: true },
    });
    if (!tech) return res.status(400).json({ error: "Técnico inválido" });
    // O chamado fica no grupo em que foi criado: assumir/atribuir não muda núcleo nem troca a unidade,
    // a menos que se peça (`moveToTechNucleo`: "Levar para o meu núcleo" ao assumir, "Transferir para o
    // núcleo do técnico" ao atribuir a outra pessoa). A unidade só é preenchida quando o chamado ainda
    // não tem: a informada, a do núcleo dele ou, por último, a do técnico.
    if (moveToTechNucleo === true && tech.nucleoResponsavel && tech.nucleoResponsavel !== ticket.nucleoResponsavel) {
      updateData.nucleoResponsavel = tech.nucleoResponsavel;
      updateData.unitId = tech.unitId ?? (await resolveUnitIdForNucleo(tech.nucleoResponsavel)) ?? ticket.unitId;
      nucleoNote = `Núcleo: ${ticket.nucleoResponsavel ?? "GTI"} → ${tech.nucleoResponsavel}`;
    } else if (!ticket.unitId) {
      updateData.unitId = (unitId ? Number(unitId) : null) ?? (await resolveUnitIdForNucleo(ticket.nucleoResponsavel)) ?? tech.unitId ?? null;
    }
    updateData.assignedTechId  = Number(assignedTechId);
  }
  if (toStatus === STATUS.COMPLETED && ticket.requiresCauseSolution && (!cause || !solution)) {
    return res.status(400).json({ error: "Causa e solução são obrigatórias para concluir" });
  }

  // Só depois de validar tudo: pedido recusado não deixa imagem órfã no disco
  let internalNoteImageFilename = null;
  if (internalNoteImage) {
    internalNoteImageFilename = await saveImageFromDataUrl(internalNoteImage, id);
    if (!internalNoteImageFilename) {
      return res.status(400).json({ error: "Imagem inválida. Use PNG, JPEG, GIF ou WebP." });
    }
  }

  // Baixas de estoque da conclusão: rodam na mesma transação da troca de status
  const writes = [];
  if (toStatus === STATUS.EN_ROUTE)   updateData.enRouteAt   = now;
  if (toStatus === STATUS.IN_SERVICE) updateData.inServiceAt = now;
  if (toStatus === STATUS.COMPLETED) {
    updateData.completedAt    = now;
    Object.assign(updateData, slaComplete(ticket, now, { actorId: req.user.id }));
    updateData.cause          = cause          || null;
    updateData.solution       = solution       || null;
    updateData.completionNote = completionNote || null;

    const inventoryRequests = extractInventoryRequests(ticket.extraData);

    if (inventoryRequests.length > 0) {
      for (const r of inventoryRequests) {
        const qty = Number(r.quantity) || 0;
        const item = await prisma.inventoryItem.findUnique({ where: { id: r.itemId } });
        if (!item) continue;

        // Cada unidade pedida vira um patrimônio próprio no parqueamento. O técnico pode
        // indicar um tombo por unidade (unitSelections[itemId] é uma lista; chamados
        // fechados pela versão anterior mandavam um único id).
        const assetCount = Math.max(1, Math.floor(qty));
        const chosenIds  = [...new Set([unitSelections?.[r.itemId] ?? []].flat().filter(Boolean).map(Number))];
        const selectedUnits = chosenIds.length > 0
          ? await prisma.inventoryUnit.findMany({
              where: { id: { in: chosenIds }, itemId: r.itemId, status: "DISPONIVEL" },
              take:  assetCount,
            })
          : [];

        // Itens controlados por tombo/unidade não mexem em `quantity` — quem representa
        // a baixa é o status da InventoryUnit. Misturar os dois deixava `quantity`
        // decrescendo sem nunca aparecer em lugar nenhum da UI.
        if (item.trackingMode !== "UNITS") {
          const newQty = Math.max(0, item.quantity - qty);
          writes.push((db) => db.inventoryItem.update({ where: { id: r.itemId }, data: { quantity: newQty } }));
        }

        let allowedKeys = new Set();
        if (selectedUnits.length > 0 && item.defaultAssetSubcategoryId) {
          const sub = await prisma.assetSubcategory.findUnique({ where: { id: item.defaultAssetSubcategoryId } });
          allowedKeys = new Set((sub?.fields || []).map((f) => f.key));
        }

        writes.push(
          (db) => db.inventoryMovement.create({
            data: {
              itemId:        r.itemId,
              type:          "SAIDA",
              quantity:      qty,
              note:          `Chamado ${ticket.ticketNumber} concluído — ${r.itemName || ""}`.trim(),
              createdById:   req.user.id,
              ticketId:      ticket.id,
              deliveredToId: ticket.openedById,
            },
          }),
        );

        for (let n = 0; n < assetCount; n++) {
          const unit = selectedUnits[n] ?? null;
          const assetAttributes = {};
          if (unit) {
            for (const [k, v] of Object.entries(unit.attributes || {})) {
              if (allowedKeys.has(k)) assetAttributes[k] = v;
            }
          }
          writes.push(
            (db) => db.asset.create({
              data: {
                tombo:           unit?.tombo ?? null,
                hostname:        r.itemName || item.name,
                status:          "ATIVO",
                setor:           ticket.department,
                responsavel:     ticket.requesterName,
                notes:           `Entregue via chamado ${ticket.ticketNumber} (${n + 1}/${assetCount}).`,
                assignedUserId:  ticket.openedById,
                ticketId:        ticket.id,
                inventoryItemId: r.itemId,
                subcategoryId:   item.defaultAssetSubcategoryId,
                attributes:      assetAttributes,
                createdById:     req.user.id,
              },
            }),
          );
          if (unit) {
            writes.push(
              (db) => db.inventoryUnit.update({ where: { id: unit.id }, data: { status: "EM_USO" } }),
            );
          }
        }
      }
    }
  }

  const updated = await guardedTicketUpdate(ticket, {
      ...updateData,
      history: {
        create: {
          fromStatus:   ticket.status,
          toStatus,
          actorId:      req.user.id,
          internalNote: [internalNote, nucleoNote].filter(Boolean).join(" · ") || null,
          internalNoteImage: internalNoteImageFilename,
        },
      },
  }, writes);
  if (!updated) {
    if (internalNoteImageFilename) await deleteSingleImage(id, internalNoteImageFilename);
    return res.status(409).json({ error: CONFLICT_MSG, code: "TICKET_CHANGED" });
  }

  emitTicket(req.app.get("io"), "ticket:updated", {
    ticketId:     updated.id,
    ticketNumber: updated.ticketNumber,
    status:       updated.status,
    openedById:   ticket.openedById,
  });
  fire(discordTicketChanged(updated.id));

  // Avisa o solicitante (sino + push) e, se o chamado foi atribuído a outro técnico, esse técnico
  notifyRequesterStatus(req.app.get("io"), ticket, toStatus);
  if (toStatus === STATUS.VIEWED) notifyAssignment(req.app.get("io"), ticket, Number(assignedTechId), req.user.id, "atribuído a");

  res.json({ ok: true, status: updated.status });
}

// POST /tickets/:id/start — "iniciar atendimento" de uma vez (arrastar para Em atendimento no quadro):
// quem chama assume o chamado se ele não for seu, retoma se estiver pausado/em manutenção e o coloca Em
// atendimento. Uma escrita, uma linha de histórico e um aviso ao solicitante (encadear transição +
// retomada mandaria dois). Núcleo e unidade do chamado não mudam.
export async function startTicketService(req, res) {
  const id = Number(req.params.id);
  const ticket = await prisma.ticket.findUnique({ where: { id }, include: { assignedTech: { select: { name: true } } } });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });
  const mine = ticket.assignedTechId === req.user.id;
  if (ticket.status === STATUS.IN_SERVICE && mine) return res.json({ ok: true, status: ticket.status });
  if (ticket.status === STATUS.COMPLETED || ticket.status === STATUS.CANCELADO) {
    return res.status(400).json({ error: "Chamado encerrado: reabra antes de iniciar o atendimento" });
  }

  const paused = canResume(ticket.status);
  const base = paused ? (ticket.previousStatus || STATUS.OPEN) : ticket.status;
  if (base === STATUS.OPEN && ticket.approvalStatus === "PENDING") {
    return res.status(400).json({ error: "Este chamado aguarda aprovação do Chefe de Setor antes de ser atendido." });
  }
  if (base === STATUS.OPEN && ticket.approvalStatus === "REJECTED") {
    return res.status(400).json({ error: "Este chamado foi reprovado pelo Chefe de Setor e não pode ser atendido." });
  }
  // Técnico: assume o que está sem ninguém (em qualquer núcleo, como no Assumir) ou toma o de um colega
  // dentro do seu escopo; o de outro técnico fora do escopo continua com quem está
  if (req.user.role === "TECHNICIAN" && ticket.assignedTechId && !mine && !(await isTicketInTechnicianScope(ticket, req.user.id))) {
    return res.status(403).json({ error: "Este chamado está atribuído a outro técnico" });
  }

  const actor = await prisma.user.findUnique({ where: { id: req.user.id }, select: { name: true, unitId: true } });
  const now = new Date();
  const data = {
    status: STATUS.IN_SERVICE,
    assignedTechId: req.user.id,
    viewedAt: ticket.viewedAt ?? now,
    inServiceAt: now,
    // Só preenche a unidade de quem ainda não tem (pelo núcleo do chamado; a de quem assume em último caso)
    ...(ticket.unitId ? {} : { unitId: (await resolveUnitIdForNucleo(ticket.nucleoResponsavel)) ?? actor?.unitId ?? null }),
  };
  if (paused) {
    const pausedMs = ticket.pausedAt ? now.getTime() - ticket.pausedAt.getTime() : 0;
    Object.assign(data, {
      previousStatus: null,
      pauseNote: null,
      pauseFlagId: null,
      pausedAt: null,
      totalPausedMs: ticket.totalPausedMs + BigInt(pausedMs),
    });
  }
  // Retomar empurra o prazo do 1º atendimento, então ele é conferido já com o prazo novo
  const by = { actorId: req.user.id };
  const resumed = paused ? slaResume(await getSlaPolicy(), ticket, now, by) : {};
  Object.assign(data, mergeSla(resumed, slaRespond({ ...ticket, ...resumed }, now, by)));
  const note = [
    !ticket.assignedTechId ? `Assumido por ${actor?.name ?? "técnico"}` : null,
    ticket.assignedTechId && !mine ? `Transferência de responsabilidade: ${ticket.assignedTech?.name ?? "—"} → ${actor?.name ?? "técnico"}` : null,
    paused ? "Chamado retomado" : null,
    "Atendimento iniciado",
  ].filter(Boolean).join(" · ");

  const updated = await guardedTicketUpdate(ticket, {
    ...data, history: { create: { fromStatus: ticket.status, toStatus: STATUS.IN_SERVICE, actorId: req.user.id, internalNote: note } },
  });
  if (!updated) return res.status(409).json({ error: CONFLICT_MSG, code: "TICKET_CHANGED" });

  emitTicket(req.app.get("io"), "ticket:updated", {
    ticketId: updated.id, ticketNumber: updated.ticketNumber, status: updated.status, openedById: ticket.openedById,
  });
  fire(discordTicketChanged(updated.id));
  notifyRequesterStatus(req.app.get("io"), ticket, STATUS.IN_SERVICE);
  res.json({ ok: true, status: updated.status });
}

// GET /tickets/similar-open?categoryId=&subcategoryId=&beneficiaryName= — chamados do próprio
// usuário ainda em andamento na mesma categoria (e subcategoria, quando informada). Alimenta o
// aviso de possível duplicidade na abertura; é só informativo e nunca bloqueia a criação.
// Chamado aberto para outra pessoa só conta como parecido se for para o mesmo beneficiário —
// e um chamado "para si" não se compara com os abertos para terceiros.
export async function similarOpenTickets(req, res) {
  const categoryId = Number(req.query.categoryId);
  if (!Number.isInteger(categoryId) || categoryId <= 0) return res.json([]);
  const subcategoryId = Number(req.query.subcategoryId);
  const beneficiaryName = String(req.query.beneficiaryName ?? "").trim();

  const rows = await prisma.ticket.findMany({
    where: {
      openedById: req.user.id,
      categoryId,
      ...(Number.isInteger(subcategoryId) && subcategoryId > 0 ? { subcategoryId } : {}),
      status: { notIn: [STATUS.COMPLETED, STATUS.CANCELADO] },
      beneficiaryName: beneficiaryName ? beneficiaryName : null,
    },
    orderBy: { openedAt: "desc" },
    take: 5,
    select: {
      ticketNumber: true, trackToken: true, status: true, openedAt: true,
      category: { select: { name: true } }, subcategory: { select: { name: true } },
    },
  });

  res.json(rows.map((t) => ({
    ticketNumber: t.ticketNumber,
    trackToken:   t.trackToken,
    status:       t.status,
    openedAt:     t.openedAt,
    category:     t.category?.name ?? null,
    subcategory:  t.subcategory?.name ?? null,
  })));
}

// GET /tickets/:id/history/:historyId/image — imagem anexada a uma nota interna
export async function getHistoryImage(req, res) {
  const id = Number(req.params.id);
  const historyId = Number(req.params.historyId);
  const entry = await prisma.ticketHistory.findUnique({ where: { id: historyId } });
  if (!entry || entry.ticketId !== id || !entry.internalNoteImage) {
    return res.status(404).json({ error: "Imagem não encontrada" });
  }
  const filePath = resolveImagePath(id, entry.internalNoteImage);
  if (!filePath) return res.status(404).json({ error: "Imagem não encontrada" });

  res.setHeader("Content-Type", mimeForFilename(entry.internalNoteImage));
  res.setHeader("Cache-Control", "private, max-age=86400");
  res.sendFile(filePath, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: "Imagem não encontrada" });
  });
}

// DELETE /tickets/:id/history/:historyId/note — remove a nota interna (texto/imagem) de uma
// transição, sem apagar o próprio registro de mudança de status (mantém o histórico auditável)
export async function deleteHistoryNote(req, res) {
  const id = Number(req.params.id);
  const historyId = Number(req.params.historyId);
  const entry = await prisma.ticketHistory.findUnique({
    where: { id: historyId },
    include: { ticket: { select: { ticketNumber: true } }, actor: { select: { id: true, name: true } } },
  });
  if (!entry || entry.ticketId !== id) return res.status(404).json({ error: "Registro não encontrado" });
  if (!entry.internalNote && !entry.internalNoteImage) return res.status(404).json({ error: "Este registro não tem nota" });

  await prisma.ticketHistory.update({
    where: { id: historyId },
    data: { internalNote: null, internalNoteImage: null },
  });
  if (entry.internalNoteImage) {
    await deleteSingleImage(id, entry.internalNoteImage);
  }

  // O texto apagado fica na auditoria (só o ADMIN lê): a nota some do chamado, mas não sem rastro
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name,
    action: "TICKET_NOTE_DELETE", targetType: "Ticket", targetId: id,
    ip: clientIp(req),
    details: `Nota interna apagada do chamado ${entry.ticket.ticketNumber}`,
    metadata: {
      chamado: { id, numero: entry.ticket.ticketNumber },
      registroId: historyId,
      autorDaNota: entry.actor ? { id: entry.actor.id, nome: entry.actor.name } : null,
      notaEm: entry.createdAt,
      texto: entry.internalNote ?? null,
      tinhaImagem: !!entry.internalNoteImage,
    },
  });

  emitTicket(req.app.get("io"), "ticket:updated", { ticketId: id });
  res.json({ ok: true });
}

// ── DELETE ────────────────────────────────────────────────────────────────────
export async function deleteTicket(req, res) {
  const id = Number(req.params.id);
  const { reason } = req.body || {};
  const ticket = await prisma.ticket.findUnique({ where: { id } });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });
  await prisma.ticket.delete({ where: { id } });
  await deleteTicketImages(id);

  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name,
    action: "DELETE_TICKET", targetType: "Ticket", targetId: id,
    ip: clientIp(req),
    details: `Chamado ${ticket.ticketNumber} excluído`,
    metadata: {
      chamado: {
        id, numero: ticket.ticketNumber, status: ticket.status, abertoEm: ticket.createdAt,
        solicitante: ticket.requesterName ?? null, setor: ticket.department ?? null, nucleo: ticket.nucleoResponsavel ?? null,
      },
      motivo: typeof reason === "string" && reason.trim() ? reason.trim().slice(0, 500) : null,
    },
  });

  emitTicket(req.app.get("io"), "ticket:deleted", { id }, ticket.openedById);
  fire(discordTicketDeleted(id, ticket.ticketNumber));
  res.json({ ok: true });
}

// ── FEEDBACK ─────────────────────────────────────────────────────────────────
export async function submitFeedback(req, res) {
  if (process.env.FEEDBACK_ENABLED !== "true") {
    return res.status(404).json({ error: "Módulo de avaliação desativado" });
  }
  const { ticketNumber, token } = req.params;
  const { rating, comment } = req.body || {};
  const r = Number(rating);
  if (!Number.isInteger(r) || r < 1 || r > 5) {
    return res.status(400).json({ error: "Avaliação deve ser entre 1 e 5" });
  }
  const ticket = await prisma.ticket.findUnique({ where: { ticketNumber } });
  if (!isValidTrackToken(ticket, token)) return res.status(404).json({ error: "Chamado não encontrado" });
  if (ticket.status !== STATUS.COMPLETED) {
    return res.status(400).json({ error: "Chamado ainda não foi concluído" });
  }
  const existing = await prisma.feedback.findUnique({ where: { ticketId: ticket.id } });
  if (existing) return res.status(400).json({ error: "Avaliação já enviada" });

  const fb = await prisma.feedback.create({
    data: { ticketId: ticket.id, rating: r, comment: comment || null, technicianId: ticket.assignedTechId },
  });
  res.status(201).json({ ok: true, id: fb.id });
}

// ── REOPEN ────────────────────────────────────────────────────────────────────
export async function reopenTicket(req, res) {
  const id = Number(req.params.id);
  const ticket = await prisma.ticket.findUnique({
    where: { id },
    include: { approvals: true, history: { where: { toStatus: STATUS.CANCELADO }, orderBy: { id: "desc" }, take: 1 } },
  });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });
  if (!canReopen(ticket.status)) {
    return res.status(400).json({ error: "Apenas chamados concluídos ou cancelados podem ser reabertos" });
  }

  // Quem abriu reabre o próprio; os demais só pela equipe, no escopo (técnico) ou na alçada (chefe)
  if (ticket.openedById !== req.user.id && !(await hasTicketAccess(req.user, ticket))) {
    return res.status(403).json({ error: "Você não tem permissão para reabrir este chamado" });
  }

  const { reason } = req.body || {};

  // Um chamado REJECTED (recusado pelo chefe ou expirado após 24h sem decisão — ver
  // approvalTimeoutJob.js) fica com approvalStatus travado em "REJECTED". Sem resetar isso
  // aqui, o chamado reaberto nunca sai de OPEN: transitionTicket bloqueia VIEWED enquanto
  // approvalStatus for REJECTED, e approveTicket só age sobre aprovações "PENDING" — ou seja,
  // reabria mas ninguém conseguia mais fazer nada com ele. Reabrir reinicia o fluxo de aprovação
  // do zero, dando a mesma chance de decisão a todos os aprovadores originais.
  const wasRejected = ticket.approvalStatus === "REJECTED";

  // SLA parado desde que o chamado saiu da fila: a conclusão ou, no cancelado, a pausa em que ele já estava
  const now = new Date();
  const cancelled = ticket.history[0];
  const closedAt = ticket.status === STATUS.COMPLETED
    ? ticket.completedAt
    : (canResume(cancelled?.fromStatus) && ticket.pausedAt ? ticket.pausedAt : cancelled?.createdAt);
  const sla = wasRejected ? {} : slaReopen(await getSlaPolicy(), ticket, closedAt, now, { actorId: req.user.id });

  await prisma.ticket.update({
    where: { id },
    data: {
      status:           STATUS.OPEN,
      ...sla,
      completedAt:      null,
      cause:            null,
      solution:         null,
      cancelNote:       null,
      // Marca a reabertura para o painel conseguir achar o chamado independente de openedAt
      // (data original, nunca atualizada) — ver comentário no schema.
      reopenedAt:       now,
      cancelNotePublic: false,
      ...(wasRejected && {
        approvalStatus: "PENDING",
        approvals: {
          updateMany: {
            where: { ticketId: id },
            data:  { status: "PENDING", decidedAt: null, chefUserId: null, note: null },
          },
        },
      }),
      history: {
        create: {
          fromStatus:   ticket.status,
          toStatus:     STATUS.OPEN,
          actorId:      req.user.id,
          internalNote: reason ? `Reaberto: ${reason}` : "Chamado reaberto",
        },
      },
    },
  });

  const io = req.app.get("io");
  emitTicket(io, "ticket:updated", { ticketId: ticket.id, ticketNumber: ticket.ticketNumber, status: STATUS.OPEN }, ticket.openedById);
  fire(discordTicketChanged(ticket.id));
  if (wasRejected) {
    io?.to(CHEFE_ROOM).emit("ticket:approval-needed", { ticketNumber: ticket.ticketNumber, department: ticket.department, departmentId: ticket.departmentId });
    if (ticket.approvals.some((a) => a.isGtiApproval)) {
      io?.to(CHEFE_ROOM).emit("ticket:gti-approval-needed", { ticketNumber: ticket.ticketNumber, department: ticket.department });
    }
    notifyApprovalNeeded(io, ticket, null, null);
    if (ticket.approvals.some((a) => a.isGtiApproval)) notifyApprovalNeeded(io, ticket, null, null, true);
  }
  res.json({ ok: true });
}

// ── ASSIGN (transferir o responsável sem mudar status) ────────────────────────
// Por padrão o chamado fica no grupo em que foi criado: transferir (ou tomar para si) só troca quem
// atende, e quem recebe enxerga e age no chamado por ser o responsável. Com `moveToTechNucleo: true`
// (caixa "Transferir para o núcleo do técnico" ao passar para outra pessoa, marcada por padrão; ou "Levar
// para o meu núcleo" ao tomar para si, desmarcada por padrão) ele vai
// junto para o núcleo e a unidade de quem recebe — se essa pessoa tiver núcleo.
export async function assignTicket(req, res) {
  const id = Number(req.params.id);
  const { assignedTechId, moveToTechNucleo } = req.body || {};
  const ticket = await prisma.ticket.findUnique({ where: { id }, include: { assignedTech: { select: { name: true } } } });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });
  if ([STATUS.OPEN, STATUS.COMPLETED, STATUS.CANCELADO].includes(ticket.status)) {
    return res.status(400).json({ error: "Chamado precisa estar em andamento para transferir" });
  }

  const techId = Number(assignedTechId);
  if (!assignedTechId || !Number.isInteger(techId)) return res.status(400).json({ error: "Técnico inválido" });
  const newTech = await prisma.user.findUnique({
    where: { id: techId },
    select: { id: true, name: true, role: true, sector: true, active: true, unitId: true, nucleoResponsavel: true },
  });
  if (!newTech || !newTech.active || !["TECHNICIAN", "ADMIN"].includes(newTech.role) || effectiveRole(newTech) === SECTOR_STAFF_ROLE) {
    return res.status(400).json({ error: "Técnico inválido ou inativo" });
  }
  if (ticket.assignedTechId === techId) return res.status(400).json({ error: "O chamado já está com esse técnico" });

  const patch = { assignedTechId: techId };
  const moveNucleo = moveToTechNucleo === true && !!newTech.nucleoResponsavel
    && newTech.nucleoResponsavel !== ticket.nucleoResponsavel;
  if (moveNucleo) {
    patch.nucleoResponsavel = newTech.nucleoResponsavel;
    patch.unitId = newTech.unitId ?? (await resolveUnitIdForNucleo(newTech.nucleoResponsavel)) ?? ticket.unitId;
  } else if (!ticket.unitId) {
    // Chamado sem unidade ainda: preenche pelo núcleo dele (a de quem recebe só em último caso)
    patch.unitId = (await resolveUnitIdForNucleo(ticket.nucleoResponsavel)) ?? newTech.unitId ?? null;
  }

  const note = [
    `Transferência de responsabilidade${ticket.assignedTech ? `: ${ticket.assignedTech.name} → ${newTech.name}` : ` para ${newTech.name}`}`,
    moveNucleo ? `Núcleo: ${ticket.nucleoResponsavel ?? "GTI"} → ${newTech.nucleoResponsavel}` : null,
  ].filter(Boolean).join(" · ");

  const updated = await prisma.ticket.update({
    where: { id },
    data: {
      ...patch,
      history: {
        create: {
          fromStatus:   ticket.status,
          toStatus:     ticket.status,
          actorId:      req.user.id,
          internalNote: note,
        },
      },
    },
    include: { assignedTech: { select: { id: true, name: true } }, unit: true },
  });

  emitTicket(req.app.get("io"), "ticket:updated", {
    ticketNumber: updated.ticketNumber, status: updated.status, ticketId: updated.id, assignedTechId: updated.assignedTechId,
  });
  fire(discordTicketChanged(updated.id));
  notifyAssignment(req.app.get("io"), ticket, newTech.id, req.user.id, "transferido para");
  res.json({ ok: true, technician: updated.assignedTech, unit: updated.unit ? { id: updated.unit.id, name: updated.unit.name } : null });
}

// ── RECATEGORIZE ─────────────────────────────────────────────────────────────
export async function recategorizeTicket(req, res) {
  const id = Number(req.params.id);
  const { categoryId, subcategoryId } = req.body || {};

  if (!categoryId) return res.status(400).json({ error: "Categoria é obrigatória" });

  const ticket = await prisma.ticket.findUnique({ where: { id } });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });
  if (["COMPLETED", "CANCELADO"].includes(ticket.status)) {
    return res.status(400).json({ error: "Não é possível alterar a categoria de chamados concluídos ou cancelados" });
  }

  const category = await prisma.category.findUnique({
    where: { id: Number(categoryId) },
    include: { subcategories: true },
  });
  if (!category) return res.status(400).json({ error: "Categoria não encontrada" });

  const isRemote = category.code === "REMOTE";

  let selectedSub = null;
  if (subcategoryId) {
    selectedSub = category.subcategories.find((s) => s.id === Number(subcategoryId));
    if (!selectedSub) return res.status(400).json({ error: "Subcategoria inválida para essa categoria" });
  } else if (!category.allowsFreeText && !isRemote) {
    return res.status(400).json({ error: "Subcategoria é obrigatória para essa categoria" });
  }

  const newNucleo = selectedSub?.nucleoResponsavel ?? ticket.nucleoResponsavel;
  // Só backfila a unidade se o chamado ainda não tinha uma (não sobrescreve atribuição manual)
  const backfillUnitId = !ticket.unitId ? await resolveUnitIdForNucleo(newNucleo) : null;

  // Categoria nova pode ter outra meta: mantém o início e as pausas e refaz os prazos
  const sla = slaRetarget(await getSlaPolicy(), ticket, { category, subcategory: selectedSub }, new Date(), {
    actorId: req.user.id, note: `Categoria alterada: ${category.name}${selectedSub ? ` › ${selectedSub.name}` : ""}`,
  });

  const updated = await prisma.ticket.update({
    where: { id },
    data: {
      ...sla,
      categoryId:       Number(categoryId),
      subcategoryId:    selectedSub?.id ?? null,
      nucleoResponsavel: newNucleo,
      ...(backfillUnitId ? { unitId: backfillUnitId } : {}),
      history: {
        create: {
          fromStatus:   ticket.status,
          toStatus:     ticket.status,
          actorId:      req.user.id,
          internalNote: `Categoria alterada: ${category.name}${selectedSub ? ` › ${selectedSub.name}` : ""}`,
        },
      },
    },
    include: { category: true, subcategory: true },
  });

  emitTicket(req.app.get("io"), "ticket:updated", { ticketId: updated.id, ticketNumber: updated.ticketNumber, status: updated.status }, updated.openedById);
  fire(discordTicketChanged(updated.id));
  res.json({ category: updated.category, subcategory: updated.subcategory });
}

// ── COMMENTS ─────────────────────────────────────────────────────────────────
export async function listComments(req, res) {
  const id = Number(req.params.id);
  const ticket = await prisma.ticket.findUnique({ where: { id }, select: SCOPE_SELECT });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });
  if (!(await canUseComments(req.user, ticket, { write: false }))) {
    return res.status(403).json({ error: "Acesso negado" });
  }

  const comments = await prisma.ticketComment.findMany({
    where: { ticketId: id },
    include: { author: { select: { id: true, name: true, role: true } } },
    orderBy: { createdAt: "asc" },
  });
  res.json(comments);
}

export async function addComment(req, res) {
  const id = Number(req.params.id);
  const { text } = req.body || {};
  if (!text || !text.trim()) return res.status(400).json({ error: "Comentário não pode ser vazio" });

  const ticket = await prisma.ticket.findUnique({ where: { id }, select: SCOPE_SELECT });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });
  if (!(await canUseComments(req.user, ticket, { write: true }))) {
    return res.status(403).json({ error: "Acesso negado" });
  }
  // Quem não é da equipe só comenta enquanto o chamado não está concluído
  if (!STAFF.includes(req.user.role) && ticket.status === STATUS.COMPLETED) {
    return res.status(400).json({ error: "Não é possível comentar em chamados concluídos" });
  }

  const comment = await prisma.ticketComment.create({
    data: { ticketId: id, authorId: req.user.id, text: text.trim() },
    include: { author: { select: { id: true, name: true, role: true } } },
  });

  res.status(201).json(comment);
}

// ── FEEDBACK (autenticado — por id do ticket) ─────────────────────────────────
export async function submitFeedbackAuth(req, res) {
  if (process.env.FEEDBACK_ENABLED !== "true") {
    return res.status(404).json({ error: "Módulo de avaliação desativado" });
  }
  const id = Number(req.params.id);
  const { rating, comment } = req.body || {};
  const r = Number(rating);
  if (!Number.isInteger(r) || r < 1 || r > 5) {
    return res.status(400).json({ error: "Avaliação deve ser entre 1 e 5" });
  }

  const ticket = await prisma.ticket.findUnique({ where: { id } });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });
  if (ticket.openedById !== req.user.id) return res.status(403).json({ error: "Acesso negado" });
  if (ticket.status !== STATUS.COMPLETED) return res.status(400).json({ error: "Chamado ainda não foi concluído" });

  const existing = await prisma.feedback.findUnique({ where: { ticketId: id } });
  if (existing) return res.status(400).json({ error: "Avaliação já enviada" });

  const fb = await prisma.feedback.create({
    data: { ticketId: id, rating: r, comment: comment || null, technicianId: ticket.assignedTechId },
  });
  res.status(201).json({ ok: true, id: fb.id });
}

// ── Formato base de ticket para listagens ─────────────────────────────────────
// A "tag" de OS ativa mostrada no chamado — prioriza a OS em andamento mais recente,
// senão a mais recente ainda aberta. Um chamado pode ter várias OS vinculadas ao longo
// do ciclo Recolhimento → Manutenção → Entrega; só a que está "acontecendo agora" importa aqui.
export function computeActiveWorkOrder(workOrders) {
  const list = (workOrders ?? []).map((tw) => tw.workOrder).filter(Boolean);
  const emAndamento = list.filter((os) => os.status === "EM_ANDAMENTO");
  const aberta      = list.filter((os) => os.status === "ABERTA");
  const os = emAndamento[emAndamento.length - 1] || aberta[aberta.length - 1] || null;
  if (!os) return null;
  return { id: os.id, osNumber: os.osNumber, status: os.status, tipo: os.tipo ? { name: os.tipo.name, color: os.tipo.color } : null };
}

// Etapas de OS do equipamento no chamado (barra de progresso no cartão): Recolhimento → Manutenção →
// Entrega, cada uma com a OS mais recente daquele tipo vinculada (pelo começo do nome do tipo, sem
// acento: "Manutenção de Rede" conta como manutenção). null quando o chamado não tem nenhuma delas.
const OS_STEP_KINDS = [
  { key: "recolhimento", label: "Recolhimento", match: /^recolhimento/ },
  { key: "manutencao", label: "Manutenção", match: /^manutencao/ },
  { key: "entrega", label: "Entrega", match: /^entrega/ },
];
const plainName = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

export function computeOsSteps(workOrders) {
  const list = (workOrders ?? []).map((tw) => tw.workOrder).filter(Boolean);
  const steps = OS_STEP_KINDS.map((k) => {
    const os = list.filter((w) => k.match.test(plainName(w.tipo?.name))).sort((a, b) => b.id - a.id)[0];
    return os
      ? {
          key: k.key, label: k.label, id: os.id, osNumber: os.osNumber, status: os.status,
          tipo: os.tipo ? { name: os.tipo.name, color: os.tipo.color } : null,
          // Só o detalhe do chamado busca as flags; sem catálogo, âmbar como as flags antigas
          ...(os.flags ? { flags: os.flags.map((f) => ({ id: f.id, label: f.label, color: f.type?.color ?? "#f59e0b" })) } : {}),
        }
      : { key: k.key, label: k.label, id: null, osNumber: null, status: null, tipo: null };
  });
  return steps.some((s) => s.id) ? steps : null;
}

function formatTicket(t) {
  return {
    id:                  t.id,
    ticketNumber:        t.ticketNumber,
    requesterId:          t.openedById            || null,
    requesterName:        t.requesterName,
    requesterMatricula:   t.requesterMatricula   || null,
    requesterEmail:       t.requesterEmail       || null,
    beneficiaryName:      t.beneficiaryName      || null,
    beneficiaryMatricula: t.beneficiaryMatricula || null,
    beneficiaryEmail:     t.beneficiaryEmail     || null,
    beneficiaryDept:      t.beneficiaryDept      || null,
    department:           t.department,
    category:            t.category     ? { id: t.category.id,     name: t.category.name, code: t.category.code, icon: t.category.icon, color: t.category.color } : null,
    subcategory:         t.subcategory  ? { id: t.subcategory.id,  name: t.subcategory.name, code: t.subcategory.code } : null,
    freeTextDescription: t.freeTextDescription,
    extraData:           t.extraData,
    anyDeskCode:         t.anyDeskCode || null,
    priority:            t.priority ?? "MEDIUM",
    nucleoResponsavel:   t.nucleoResponsavel ?? null,
    isRemote:             !!(t.anyDeskCode),
    presential:           t.presential,
    requiresCauseSolution: t.requiresCauseSolution,
    approvalStatus:       t.approvalStatus,
    approvals:           t.approvals?.map((a) => ({
      id:            a.id,
      chefDeptId:    a.chefDeptId,
      chefDeptName:  a.chefDept?.name,
      chefUserName:  a.chefUser?.name,
      isGtiApproval: a.isGtiApproval ?? false,
      status:        a.status,
      note:          a.note,
      decidedAt:     a.decidedAt,
    })) ?? [],
    status:        t.status,
    unit:          t.unit        ? { id: t.unit.id,        name: t.unit.name }        : null,
    technician:    t.assignedTech || null,
    completionNote: t.completionNote || null,
    previousStatus: t.previousStatus || null,
    pauseNote:      t.pauseNote      || null,
    // Só vale enquanto o chamado está pausado (a flag antiga pode ter ficado de uma pausa anterior)
    pauseFlag:      t.status === "PAUSADO" && t.pauseFlag ? { id: t.pauseFlag.id, label: t.pauseFlag.label, color: t.pauseFlag.color } : null,
    pausedAt:       t.pausedAt       || null,
    totalPausedMs:  Number(t.totalPausedMs ?? 0),
    sla:           formatSla(t),
    openedAt:      t.openedAt,
    viewedAt:      t.viewedAt,
    enRouteAt:     t.enRouteAt,
    inServiceAt:   t.inServiceAt,
    completedAt:   t.completedAt,
    reopenedAt:    t.reopenedAt || null,
    activeWorkOrder: computeActiveWorkOrder(t.workOrders),
    osSteps:         computeOsSteps(t.workOrders),
  };
}

// ── MENSAGENS AO SOLICITANTE ──────────────────────────────────────────────────

// Imagens são gravadas em disco (utils/messageImages.js) e o content vira "img:<arquivo>".
// Na resposta da API, esse marcador é trocado pela URL de download — mensagens
// antigas em base64 (data:image/...) passam intactas e seguem renderizando no client.
function withImageUrl(msg, urlBase) {
  if (!msg.content.startsWith(IMG_PREFIX)) return msg;
  return { ...msg, content: `${urlBase}/${msg.id}/image` };
}

// Valida e persiste o conteúdo de uma mensagem; retorna { content } ou { error }
async function prepareMessageContent(content, ticketId) {
  if (content.startsWith("data:image/")) {
    if (content.length > MAX_IMG_B64) {
      return { error: "Imagem muito grande. Máximo 3 MB." };
    }
    const filename = await saveImageFromDataUrl(content, ticketId);
    if (!filename) return { error: "Imagem inválida. Use PNG, JPEG, GIF ou WebP." };
    return { content: `${IMG_PREFIX}${filename}` };
  }
  return { content: content.trim() };
}

// GET /tickets/:id/messages — staff
export async function listMessages(req, res) {
  const id = Number(req.params.id);
  const msgs = await prisma.ticketMessage.findMany({
    where: { ticketId: id },
    include: { author: { select: { id: true, name: true, role: true } } },
    orderBy: { createdAt: "asc" },
  });
  res.json(msgs.map((m) => withImageUrl(m, `/api/tickets/${id}/messages`)));
}

// POST /tickets/:id/messages — staff envia mensagem ao solicitante
const MAX_IMG_B64 = 4 * 1024 * 1024; // 4 MB base64 ≈ 3 MB de arquivo

// Técnico só pode conversar com o solicitante depois de colocar o chamado em atendimento
export const PRE_SERVICE_STATUSES = ["OPEN", "VIEWED", "EN_ROUTE"];

export async function sendMessage(req, res) {
  const id = Number(req.params.id);
  const { content } = req.body || {};
  if (!content?.trim()) return res.status(400).json({ error: "Mensagem vazia" });

  const ticket = await prisma.ticket.findUnique({ where: { id }, select: { id: true, ticketNumber: true, openedById: true, nucleoResponsavel: true, status: true } });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });

  if (req.user.role === "TECHNICIAN" && PRE_SERVICE_STATUSES.includes(ticket.status)) {
    return res.status(403).json({ error: "Coloque o chamado em atendimento antes de enviar mensagens" });
  }

  const prepared = await prepareMessageContent(content, id);
  if (prepared.error) return res.status(400).json({ error: prepared.error });

  const msg = await prisma.ticketMessage.create({
    data: { ticketId: id, authorId: req.user.id, fromUser: false, content: prepared.content },
    include: { author: { select: { id: true, name: true, role: true } } },
  });

  emitTicket(req.app.get("io"), "ticket:message", {
    ticketId: id,
    ticketNumber: ticket.ticketNumber,
    fromUserId: req.user.id,
    openedById: ticket.openedById,
    nucleoResponsavel: ticket.nucleoResponsavel ?? null,
  });
  if (ticket.openedById) {
    fire(notifyUser(req.app.get("io"), ticket.openedById, {
      type: "message", title: "Nova resposta no seu chamado", body: `A equipe técnica respondeu — ${ticket.ticketNumber}.`,
      href: `/meus-chamados?q=${encodeURIComponent(ticket.ticketNumber)}`, dedupeKey: `msg:${id}`, tag: `ticket-${id}-message`,
    }));
  }
  res.status(201).json(withImageUrl(msg, `/api/tickets/${id}/messages`));
}

// GET /tickets/:id/messages/:msgId/image — staff
export async function getMessageImage(req, res) {
  return serveMessageImage(res, Number(req.params.id), Number(req.params.msgId));
}

// DELETE /tickets/:id/messages/:msgId — staff exclui uma mensagem enviada por ela mesma
export async function deleteMessage(req, res) {
  const id = Number(req.params.id);
  const msgId = Number(req.params.msgId);
  const msg = await prisma.ticketMessage.findUnique({ where: { id: msgId } });
  if (!msg || msg.ticketId !== id) return res.status(404).json({ error: "Mensagem não encontrada" });
  if (msg.fromUser) return res.status(400).json({ error: "Não é possível excluir mensagens do solicitante" });

  if (msg.content.startsWith(IMG_PREFIX)) {
    await deleteSingleImage(id, msg.content.slice(IMG_PREFIX.length));
  }

  await prisma.ticketMessage.delete({ where: { id: msgId } });
  // fromUserId presente (é sempre mensagem de staff, ver checagem acima) — sem isso o
  // payload incompleto passava direto pelo filtro "só notifica resposta do solicitante"
  // no frontend (fromUserId undefined não é "!= null"), soando como mensagem nova pra todo mundo
  emitTicket(req.app.get("io"), "ticket:message", { ticketId: id, fromUserId: req.user.id });
  res.json({ ok: true });
}

// GET /tickets/track/:ticketNumber/:token/messages/:msgId/image — exige login (authRequired)
export async function getMessageImagePublic(req, res) {
  const ticket = await prisma.ticket.findUnique({
    where: { ticketNumber: req.params.ticketNumber },
    select: { id: true, trackToken: true },
  });
  if (!isValidTrackToken(ticket, req.params.token)) return res.status(404).json({ error: "Chamado não encontrado" });
  return serveMessageImage(res, ticket.id, Number(req.params.msgId));
}

async function serveMessageImage(res, ticketId, msgId) {
  const msg = await prisma.ticketMessage.findUnique({ where: { id: msgId } });
  if (!msg || msg.ticketId !== ticketId || !msg.content.startsWith(IMG_PREFIX)) {
    return res.status(404).json({ error: "Imagem não encontrada" });
  }
  const filename = msg.content.slice(IMG_PREFIX.length);
  const filePath = resolveImagePath(ticketId, filename);
  if (!filePath) return res.status(404).json({ error: "Imagem não encontrada" });

  res.setHeader("Content-Type", mimeForFilename(filename));
  res.setHeader("Cache-Control", "private, max-age=86400");
  res.sendFile(filePath, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: "Imagem não encontrada" });
  });
}

// GET /tickets/track/:ticketNumber/:token/messages — exige login (authRequired)
export async function listMessagesPublic(req, res) {
  const { ticketNumber, token } = req.params;
  const ticket = await prisma.ticket.findUnique({
    where: { ticketNumber },
    select: { id: true, trackToken: true },
  });
  if (!isValidTrackToken(ticket, token)) return res.status(404).json({ error: "Chamado não encontrado" });

  const msgs = await prisma.ticketMessage.findMany({
    where: { ticketId: ticket.id },
    select: {
      id: true, fromUser: true, content: true, createdAt: true,
      author: { select: { id: true, name: true, photo: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  res.json(msgs.map(({ author, ...m }) => withImageUrl({
    ...m, author: author ? { name: author.name, photoUrl: avatarUrl(author.id, author.photo) } : null,
  }, `/api/tickets/track/${ticketNumber}/${token}/messages`)));
}

// Subcategorias que permitem o solicitante enviar a primeira mensagem
const COUNTER_SUBCATEGORY_CODES = ["PRINTER_NO_PAPER", "PRINTER_TONER"];

// POST /tickets/track/:ticketNumber/:token/messages — solicitante responde (ou inicia, para subcategorias de contador)
export async function sendMessagePublic(req, res) {
  const { ticketNumber, token } = req.params;
  const { content } = req.body || {};
  if (!content?.trim()) return res.status(400).json({ error: "Mensagem vazia" });

  const ticket = await prisma.ticket.findUnique({
    where: { ticketNumber },
    select: {
      id: true, ticketNumber: true, requesterName: true, assignedTechId: true,
      nucleoResponsavel: true, subcategory: { select: { code: true } }, trackToken: true,
    },
  });
  if (!isValidTrackToken(ticket, token)) return res.status(404).json({ error: "Chamado não encontrado" });

  const isCounterTicket = COUNTER_SUBCATEGORY_CODES.includes(ticket.subcategory?.code);

  if (!isCounterTicket) {
    // Para os demais tickets, só permite resposta se o técnico já enviou ao menos uma mensagem
    const techMsg = await prisma.ticketMessage.findFirst({
      where: { ticketId: ticket.id, fromUser: false },
    });
    if (!techMsg) {
      return res.status(403).json({ error: "Aguarde o técnico enviar uma mensagem primeiro" });
    }
  }

  const prepared = await prepareMessageContent(content, ticket.id);
  if (prepared.error) return res.status(400).json({ error: prepared.error });

  const msg = await prisma.ticketMessage.create({
    data: { ticketId: ticket.id, fromUser: true, content: prepared.content },
  });

  emitTicket(req.app.get("io"), "ticket:message", {
    ticketId: ticket.id,
    ticketNumber: ticket.ticketNumber,
    fromUserId: null,
    requesterName: ticket.requesterName,
    assignedTechId: ticket.assignedTechId ?? null,
    nucleoResponsavel: ticket.nucleoResponsavel ?? null,
  });
  fire((async () => {
    await notifyUsers(req.app.get("io"), await ticketStaffRecipients(ticket), {
      type: "message", title: `Nova mensagem — ${ticket.ticketNumber}`,
      body: `${ticket.requesterName || "O solicitante"} respondeu no chamado.`,
      href: `/painel/chamado/${ticket.id}`, dedupeKey: `msg:${ticket.id}`, tag: `ticket-${ticket.id}-message`,
    });
  })());
  fire(discordTicketMessage(ticket.id, msg));
  res.status(201).json(withImageUrl(msg, `/api/tickets/track/${ticketNumber}/${token}/messages`));
}

// ── PAUSAR / MANUTENÇÃO / RETOMAR ──────────────────────────────────────────────
export async function pauseTicket(req, res) {
  const id = Number(req.params.id);
  const { reason, flagId } = req.body || {};

  // Flag personalizada (opcional): precisa existir e estar ativa
  let flag = null;
  if (flagId != null && flagId !== "") {
    flag = await prisma.ticketFlag.findUnique({ where: { id: Number(flagId) } });
    if (!flag || !flag.active) return res.status(400).json({ error: "Flag de pausa inválida ou desativada" });
  }
  const note = reason?.trim() || null;

  const ticket = await prisma.ticket.findUnique({ where: { id }, select: { id: true, status: true, openedById: true, ticketNumber: true, slaStartAt: true } });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });
  if (!canPause(ticket.status)) {
    return res.status(400).json({ error: "Só é possível pausar chamados em andamento" });
  }

  const now = new Date();
  await prisma.ticket.update({
    where: { id },
    data: {
      status:         "PAUSADO",
      previousStatus: ticket.status,
      pauseNote:      note,
      pauseFlagId:    flag?.id ?? null,
      pausedAt:       now,
      ...slaPause(ticket, now, { actorId: req.user?.id ?? null, note: flag?.label ?? null }),
      history: {
        create: {
          fromStatus:   ticket.status,
          toStatus:     "PAUSADO",
          actorId:      req.user?.id ?? null,
          // O histórico guarda o nome da flag: continua legível mesmo se ela for renomeada depois
          internalNote: flag ? `${flag.label}${note ? ` — ${note}` : ""}` : note,
        },
      },
    },
  });

  emitTicket(req.app.get("io"), "ticket:updated", { id });
  fire(discordTicketChanged(id));
  notifyRequesterStatus(req.app.get("io"), ticket, "PAUSADO");
  res.json({ ok: true });
}

// PATCH /tickets/:id/pause-flag { kind: "pause" | "maintenance" | "flag", flagId?, reason? } — troca a flag
// de um chamado já pausado sem retomá-lo: a pausa continua contando desde o início (pausedAt) e
// "Retomar" volta para o mesmo status de antes (previousStatus). Só mudam a flag, o status entre
// PAUSADO e MANUTENCAO e o motivo.
const flagName = (status, flag) => (status === "MANUTENCAO" ? "Em manutenção" : flag?.label ?? "Pausado");

export async function changePauseFlag(req, res) {
  const id = Number(req.params.id);
  const { kind, flagId, reason } = req.body || {};
  if (!["pause", "maintenance", "flag"].includes(kind)) return res.status(400).json({ error: "Escolha a flag" });

  let flag = null;
  if (kind === "flag") {
    flag = flagId != null ? await prisma.ticketFlag.findUnique({ where: { id: Number(flagId) } }) : null;
    if (!flag || !flag.active) return res.status(400).json({ error: "Flag de pausa inválida ou desativada" });
  }
  const ticket = await prisma.ticket.findUnique({
    where: { id },
    select: { id: true, status: true, openedById: true, ticketNumber: true, pauseNote: true, pauseFlag: true },
  });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });
  if (!canResume(ticket.status)) return res.status(400).json({ error: "Só dá para trocar a flag de um chamado pausado ou em manutenção" });

  const status = kind === "maintenance" ? "MANUTENCAO" : "PAUSADO";
  const note = reason === undefined ? ticket.pauseNote : (String(reason).trim() || null);
  const before = flagName(ticket.status, ticket.status === "PAUSADO" ? ticket.pauseFlag : null);
  const after = flagName(status, flag);
  if (before === after && note === ticket.pauseNote) return res.json({ ok: true, unchanged: true });

  await prisma.ticket.update({
    where: { id },
    data: {
      status,
      pauseFlagId: flag?.id ?? null,
      pauseNote: note,
      history: {
        create: {
          fromStatus: ticket.status,
          toStatus: status,
          actorId: req.user?.id ?? null,
          internalNote: `${before === after ? `Motivo da pausa alterado (${after})` : `Flag trocada: ${before} → ${after}`}${note ? ` — ${note}` : ""}`,
        },
      },
    },
  });

  emitTicket(req.app.get("io"), "ticket:updated", { id });
  fire(discordTicketChanged(id));
  if (status !== ticket.status) notifyRequesterStatus(req.app.get("io"), ticket, status);
  res.json({ ok: true, status });
}

export async function setTicketMaintenance(req, res) {
  const id = Number(req.params.id);
  const { reason } = req.body || {};

  const ticket = await prisma.ticket.findUnique({ where: { id }, select: { id: true, status: true, openedById: true, ticketNumber: true, slaStartAt: true } });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });
  if (!canPause(ticket.status)) {
    return res.status(400).json({ error: "Só é possível colocar em manutenção chamados em andamento" });
  }

  const now = new Date();
  await prisma.ticket.update({
    where: { id },
    data: {
      status:         "MANUTENCAO",
      previousStatus: ticket.status,
      pauseNote:      reason?.trim() || null,
      pauseFlagId:    null,
      pausedAt:       now,
      ...slaPause(ticket, now, { actorId: req.user?.id ?? null, note: "Em manutenção" }),
      history: {
        create: {
          fromStatus:   ticket.status,
          toStatus:     "MANUTENCAO",
          actorId:      req.user?.id ?? null,
          internalNote: reason?.trim() || null,
        },
      },
    },
  });

  emitTicket(req.app.get("io"), "ticket:updated", { id });
  fire(discordTicketChanged(id));
  notifyRequesterStatus(req.app.get("io"), ticket, "MANUTENCAO");
  res.json({ ok: true });
}

export async function resumeTicket(req, res) {
  const id = Number(req.params.id);

  const ticket = await prisma.ticket.findUnique({ where: { id } });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });
  if (!canResume(ticket.status)) {
    return res.status(400).json({ error: "Chamado não está pausado nem em manutenção" });
  }

  const target = ticket.previousStatus || STATUS.OPEN;
  const now = new Date();
  const pausedMs = ticket.pausedAt ? now.getTime() - ticket.pausedAt.getTime() : 0;

  await prisma.ticket.update({
    where: { id },
    data: {
      status:         target,
      previousStatus: null,
      pauseNote:      null,
      pauseFlagId:    null,
      pausedAt:       null,
      // totalPausedMs é BigInt no banco (INT estourava com pausas > ~24,8 dias — P2020) —
      // pausedMs é number normal, precisa converter antes de somar com o BigInt existente
      totalPausedMs:  ticket.totalPausedMs + BigInt(pausedMs),
      ...slaResume(await getSlaPolicy(), ticket, now, { actorId: req.user?.id ?? null }),
      history: {
        create: {
          fromStatus:   ticket.status,
          toStatus:     target,
          actorId:      req.user?.id ?? null,
          internalNote: "Chamado retomado",
        },
      },
    },
  });

  emitTicket(req.app.get("io"), "ticket:updated", { id });
  fire(discordTicketChanged(id));
  notifyRequesterStatus(req.app.get("io"), ticket, target);
  res.json({ ok: true, status: target });
}

// ── CANCEL ────────────────────────────────────────────────────────────────────
export async function cancelTicket(req, res) {
  const id = Number(req.params.id);
  const { reason, showToUser } = req.body || {};

  const ticket = await prisma.ticket.findUnique({ where: { id }, select: { id: true, status: true, assignedTechId: true } });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });
  if (ticket.status === STATUS.CANCELADO) return res.status(400).json({ error: "Chamado já está cancelado" });
  if (ticket.status === STATUS.COMPLETED) return res.status(400).json({ error: "Não é possível cancelar um chamado concluído" });

  const updated = await guardedTicketUpdate(ticket, {
    status:           STATUS.CANCELADO,
    cancelNote:       reason?.trim() || null,
    cancelNotePublic: Boolean(showToUser),
    history: {
      create: {
        fromStatus:   ticket.status,
        toStatus:     STATUS.CANCELADO,
        actorId:      req.user?.id ?? null,
        internalNote: reason?.trim() || null,
      },
    },
  });
  if (!updated) return res.status(409).json({ error: CONFLICT_MSG, code: "TICKET_CHANGED" });

  emitTicket(req.app.get("io"), "ticket:updated", { id });
  fire(discordTicketChanged(id));
  res.json({ ok: true });
}
