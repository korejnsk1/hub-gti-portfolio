import { z } from "zod";
import { ApprovalStatus } from "@prisma/client";
import multer from "multer";
import sharp from "sharp";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { prisma } from "../config/prisma.js";
import { searchTerm, sqlContains } from "../utils/search.js";
import { emitTicket, STAFF_ROOM, userRoom } from "../utils/socketRooms.js";
import { getSlaPolicy, slaPause, slaResume } from "../utils/sla.js";
import { allowedOsNext, canOsTransition, canOsReopen } from "../utils/osStateMachine.js";
import { nextOsSeq } from "../utils/nextSequence.js";
import { saveDeliveryPhoto, deliveryPhotoUrl, osPhotoUrl } from "../utils/osDeliveryPhoto.js";
import { catalogPhotoUrl } from "../utils/catalogPhoto.js";
import { canPause } from "../utils/ticketStateMachine.js";
import { OS_CHAIN_TYPES, buildChain } from "../utils/osChain.js";
import { notifyUser } from "../utils/notifications.js";
import { effectiveRole, SECTOR_STAFF_ROLE } from "../utils/sector.js";
import { closeWork, formatWorkSession, isMaintenanceType, pauseReasonError, workConflict, workSessionsInclude } from "../utils/osWork.js";
import { OS_REQUIRE_TEAM_FLAG, OS_WORK_TIME_FLAG, osRuleOn } from "../utils/osRules.js";
import { discordTicketChanged } from "../utils/discord.js";
import { discordOsChanged, discordOsCreated } from "../utils/discordModules.js";

const __dirname  = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_OS = path.join(__dirname, "../../uploads/os");

const _multer = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    if (!file.mimetype.startsWith("image/")) return cb(new Error("Apenas imagens são permitidas"));
    cb(null, true);
  },
});
export const uploadMiddleware = _multer.array("images", 10);

function fmtImage(img) {
  return {
    id:           img.id,
    url:          `/uploads/os/${img.workOrderId}/${img.filename}`,
    originalName: img.originalName,
    size:         img.size,
    createdBy:    img.createdBy ? { id: img.createdBy.id, name: img.createdBy.name } : null,
    createdAt:    img.createdAt,
  };
}

// Resolve a foto efetiva do ativo (própria ou herdada da subcategoria/categoria/departamento)
// e o resumo da hierarquia — mesma lógica de assetController.js's fmt(), duplicada aqui pois
// os includes/campos retornados por cada endpoint são moldados para necessidades diferentes.
function formatOsAsset(a) {
  if (!a) return null;
  const sub = a.subcategory;
  const photoUrl = a.photo
    ? catalogPhotoUrl("item", a.id, a.photo)
    : sub?.photo
      ? catalogPhotoUrl("subcategory", sub.id, sub.photo)
      : sub?.category?.photo
        ? catalogPhotoUrl("category", sub.category.id, sub.category.photo)
        : sub?.category?.department?.photo
          ? catalogPhotoUrl("department", sub.category.department.id, sub.category.department.photo)
          : null;
  return {
    id:          a.id,
    tombo:       a.tombo,
    hostname:    a.hostname,
    status:      a.status,
    setor:       a.setor,
    responsavel: a.responsavel,
    attributes:  a.attributes ?? {},
    photoUrl,
    subcategory: sub ? {
      id: sub.id, name: sub.name, fields: sub.fields ?? [],
      category: sub.category ? {
        id: sub.category.id, name: sub.category.name,
        department: sub.category.department ? { id: sub.category.department.id, name: sub.category.department.name } : null,
      } : null,
    } : null,
  };
}

// Remove imagens base64 (campos dinâmicos tipo "image") do formData antes de devolver
// nas telas de lista/quadro/calendário — essas telas só leem prazo/local/nomeEvento e
// as chaves de data do calendário, nunca as imagens, mas cada uma pode ter alguns MB
// embutidos como data URI. A tela de detalhe (getWorkOrder) continua recebendo o
// formData completo, com imagens, pois é aberta sob demanda para uma única OS.
function stripInlineImages(formData) {
  if (!formData || typeof formData !== "object") return formData;
  const isDataImage = (v) => typeof v === "string" && v.startsWith("data:image");
  const out = {};
  for (const [key, value] of Object.entries(formData)) {
    if (isDataImage(value)) continue;
    if (Array.isArray(value) && value.some(isDataImage)) {
      const filtered = value.filter((v) => !isDataImage(v));
      if (filtered.length > 0) out[key] = filtered;
      continue;
    }
    out[key] = value;
  }
  return out;
}

function buildOsNumber(seq) {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `OS-${y}${m}${day}-${String(seq).padStart(4, "0")}`;
}

export function formatOs(os) {
  return {
    id:          os.id,
    osNumber:    os.osNumber,
    tipo:        os.tipo ? {
      id:     os.tipo.id,
      name:   os.tipo.name,
      color:  os.tipo.color,
      fields: os.tipo.fields ?? [],
      authorizationLabel: os.tipo.authorizationLabel ?? null,
      // chaves de formData que guardam título e datas do evento (tipos com calendário)
      calendarTitleField:   os.tipo.calendarTitleField   ?? null,
      calendarDateField:    os.tipo.calendarDateField    ?? null,
      calendarEndDateField: os.tipo.calendarEndDateField ?? null,
    } : null,
    status:      os.status,
    formData:    os.formData ?? {},
    relatorio:   os.relatorio,
    problema:    os.problema ?? null,
    solucao:     os.solucao  ?? null,
    assets:      (os.assets ?? []).map((wa) => formatOsAsset(wa.asset)).filter(Boolean),
    images:      os.images?.map(fmtImage) ?? [],
    preVisita:   os.preVisita ? {
      id:       os.preVisita.id,
      osNumber: os.preVisita.osNumber,
      tipo:     os.preVisita.tipo ? { id: os.preVisita.tipo.id, name: os.preVisita.tipo.name, color: os.preVisita.tipo.color } : null,
      formData: os.preVisita.formData ?? {},
      status:   os.preVisita.status,
      tecnicos: os.preVisita.tecnicos?.map((t) => ({ id: t.user.id, name: t.user.name })) ?? [],
    } : null,
    unit:        os.unit ? { id: os.unit.id, name: os.unit.name } : null,
    createdBy:   os.createdBy ? { id: os.createdBy.id, name: os.createdBy.name } : null,
    authorizer:             os.authorizer ? { id: os.authorizer.id, name: os.authorizer.name } : null,
    authorizationStatus:    os.authorizationStatus ?? "NOT_REQUIRED",
    authorizationNote:      os.authorizationNote ?? null,
    authorizationDecidedAt: os.authorizationDecidedAt ?? null,
    recipient:              os.recipient ? { id: os.recipient.id, name: os.recipient.name, telefone: os.recipient.telefone } : null,
    deliveryTermStatus:     os.deliveryTermStatus ?? "NOT_REQUIRED",
    deliveryTermDecidedAt:  os.deliveryTermDecidedAt ?? null,
    deliveryPhotoUrl:       deliveryPhotoUrl(os.id, os.deliveryPhoto),
    guestRecipientName:     os.guestRecipientName ?? null,
    guestRecipientSetor:    os.guestRecipientSetor ?? null,
    guestRecipientContact:  os.guestRecipientContact ?? null,
    // Itens do estoque vinculados a uma OS de Evento (empréstimo temporário — ver
    // WorkOrderInventoryItem). requestedItems inclui linhas ativas e já resolvidas
    // (removedAt/returnedAt fazem a distinção no frontend); requestedItemsHistory é o
    // log de auditoria append-only; itemReturns são as "rodadas" de devolução com fotos.
    requestedItems: (os.requestedItems ?? []).map((r) => ({
      id:               r.id,
      inventoryItem:    r.inventoryItem ? { id: r.inventoryItem.id, name: r.inventoryItem.name, unitMeasure: r.inventoryItem.unitMeasure } : null,
      quantity:         r.quantity,
      addedBy:          r.addedBy ? { id: r.addedBy.id, name: r.addedBy.name } : null,
      createdAt:        r.createdAt,
      removedAt:        r.removedAt,
      removedBy:        r.removedBy ? { id: r.removedBy.id, name: r.removedBy.name } : null,
      returnedAt:       r.returnedAt,
      returned:         r.returned,
      returnedQuantity: r.returnedQuantity,
      returnNote:       r.returnNote,
    })),
    requestedItemsHistory: (os.requestedItemsHistory ?? []).map((h) => ({
      id:               h.id,
      requestedItemId:  h.requestedItemId,
      itemName:         h.itemNameSnapshot,
      action:           h.action,
      quantity:         h.quantity,
      previousQuantity: h.previousQuantity,
      note:             h.note,
      actor:            h.actor ? { id: h.actor.id, name: h.actor.name } : null,
      createdAt:        h.createdAt,
    })),
    itemReturns: (os.itemReturns ?? []).map((ir) => ({
      id:        ir.id,
      photoUrls: (Array.isArray(ir.photos) ? ir.photos : []).map((f) => osPhotoUrl(os.id, f)),
      createdBy: ir.createdBy ? { id: ir.createdBy.id, name: ir.createdBy.name } : null,
      createdAt: ir.createdAt,
    })),
    flags: (os.flags ?? []).map((f) => ({
      id:         f.id,
      label:      f.label,
      typeId:     f.typeId ?? null,
      // Flag antiga de texto livre (sem catálogo) fica âmbar, como era
      color:      f.type?.color ?? "#f59e0b",
      createdAt:  f.createdAt,
      createdBy:  f.createdBy ? { id: f.createdBy.id, name: f.createdBy.name } : null,
      resolvedAt: f.resolvedAt ?? null,
      resolvedBy: f.resolvedBy ? { id: f.resolvedBy.id, name: f.resolvedBy.name } : null,
    })),
    tecnicos:    os.tecnicos?.map((t) => ({ id: t.user.id, name: t.user.name, unitId: t.user.unitId, cpf: t.user.cpf })) ?? [],
    tickets:     os.tickets?.map((tw) => ({
      id:            tw.ticket.id,
      ticketNumber:  tw.ticket.ticketNumber,
      requesterName: tw.ticket.requesterName,
      department:    tw.ticket.department,
      status:        tw.ticket.status,
    })) ?? [],
    createdAt:   os.createdAt,
    updatedAt:   os.updatedAt,
    startedAt:   os.startedAt,
    concludedAt: os.concludedAt,
    cancelledAt: os.cancelledAt,
    allowedNext: allowedOsNext(os.status),
    // Só na OS de manutenção carregada com osInclude (detalhe e respostas das ações); a listagem não traz
    work: os.workSessions && isMaintenanceType(os.tipo) ? { sessions: os.workSessions.map(formatWorkSession) } : null,
  };
}

const tipoSelect = {
  id: true, name: true, color: true, fields: true, authorizationLabel: true,
  calendarTitleField: true, calendarDateField: true, calendarEndDateField: true,
};

const assetSelect = {
  id: true, tombo: true, hostname: true, status: true, setor: true, responsavel: true,
  photo: true, attributes: true,
  subcategory: {
    select: {
      id: true, name: true, photo: true, fields: true,
      category: {
        select: {
          id: true, name: true, photo: true,
          department: { select: { id: true, name: true, photo: true } },
        },
      },
    },
  },
};

// Include enxuto para listagem (board/lista de OS e calendário) — carrega só o que essas
// telas realmente exibem. authorizer/recipient/createdBy/flags/preVisita e a cadeia
// subcategory→category→department dos ativos são coisas de tela de detalhe; cada uma
// vira uma query separada no Prisma (relações são resolvidas com round-trips próprios,
// não em uma única query), então incluí-las aqui só pra listar OS multiplicava o tempo
// de resposta sem nenhum dado a mais sendo mostrado.
const osListInclude = {
  tipo:      { select: tipoSelect },
  unit:      { select: { id: true, name: true } },
  recipient: { select: { id: true, name: true } },
  tecnicos:  { include: { user: { select: { id: true, name: true, unitId: true } } } },
  tickets:   { include: { ticket: { select: { id: true, ticketNumber: true, requesterName: true, department: true, status: true } } } },
  assets:    { include: { asset: { select: { id: true, tombo: true, hostname: true } } } },
  // Flags abertas aparecem ao lado do título da OS no painel
  flags:     { where: { resolvedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true, label: true, typeId: true, createdAt: true, type: { select: { color: true } } } },
};

export const osInclude = {
  tipo:      true,
  unit:      true,
  createdBy: { select: { id: true, name: true } },
  authorizer: { select: { id: true, name: true } },
  recipient: { select: { id: true, name: true, telefone: true } },
  tecnicos:  { include: { user: { select: { id: true, name: true, unitId: true, cpf: true } } } },
  tickets:   { include: { ticket: { select: { id: true, ticketNumber: true, requesterName: true, department: true, status: true } } } },
  assets:    { include: { asset: { select: assetSelect } } },
  flags:     { where: { resolvedAt: null }, orderBy: { createdAt: "asc" }, include: { createdBy: { select: { id: true, name: true } }, type: { select: { color: true } } } },
  images:    { select: { id: true, workOrderId: true, filename: true, originalName: true, size: true, createdAt: true, createdBy: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } },
  workSessions: workSessionsInclude,
  requestedItems: {
    orderBy: { createdAt: "asc" },
    include: {
      inventoryItem: { select: { id: true, name: true, unitMeasure: true } },
      addedBy:       { select: { id: true, name: true } },
      removedBy:     { select: { id: true, name: true } },
    },
  },
  requestedItemsHistory: {
    orderBy: { createdAt: "asc" },
    include: { actor: { select: { id: true, name: true } } },
  },
  itemReturns: {
    orderBy: { createdAt: "asc" },
    include: { createdBy: { select: { id: true, name: true } } },
  },
  preVisita: {
    include: {
      tipo:     { select: { id: true, name: true, color: true } },
      tecnicos: { include: { user: { select: { id: true, name: true } } } },
    },
  },
};

export async function createWorkOrder(req, res) {
  const schema = z.object({
    tipoId:      z.number().int().positive(),
    formData:    z.record(z.unknown()).default({}),
    unitId:      z.number().int().positive().optional().nullable(),
    ticketId:    z.number().int().positive().optional().nullable(),
    tecnicoIds:  z.array(z.number().int().positive()).optional(),
    preVisitaId: z.number().int().positive().optional().nullable(),
    assetIds:    z.array(z.number().int().positive()).optional().default([]),
    inventoryUnitIds: z.array(z.number().int().positive()).optional().default([]),
    inventoryItemQuantities: z.array(z.object({
      itemId:   z.number().int().positive(),
      quantity: z.number().int().positive(),
    })).optional().default([]),
    authorizerId: z.number().int().positive().optional().nullable(),
    recipientId: z.number().int().positive().optional().nullable(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Dados inválidos", details: parsed.error.issues });
  const data = parsed.data;
  const assetIds = [...new Set(data.assetIds)];
  const inventoryUnitIds = [...new Set(data.inventoryUnitIds)];
  // Soma quantidades repetidas do mesmo item (ex: selecionado duas vezes no picker)
  const inventoryItemQuantities = Object.values(
    data.inventoryItemQuantities.reduce((acc, r) => {
      acc[r.itemId] = { itemId: r.itemId, quantity: (acc[r.itemId]?.quantity ?? 0) + r.quantity };
      return acc;
    }, {}),
  );

  const tipo = await prisma.workOrderType.findUnique({ where: { id: data.tipoId } });
  if (!tipo || !tipo.active) return res.status(400).json({ error: "Tipo de OS não encontrado ou inativo" });

  const fields = Array.isArray(tipo.fields) ? tipo.fields : [];
  for (const field of fields) {
    if (field.required) {
      const val = data.formData[field.key];
      const isEmpty = val === undefined || val === null || val === ""
        || (Array.isArray(val) && val.length === 0);
      if (isEmpty) {
        return res.status(400).json({ error: `Campo "${field.label}" é obrigatório` });
      }
    }
  }

  if (assetIds.length > 0) {
    const found = await prisma.asset.count({ where: { id: { in: assetIds } } });
    if (found !== assetIds.length) return res.status(400).json({ error: "Um ou mais ativos selecionados não foram encontrados" });
  }

  if (inventoryUnitIds.length > 0) {
    const found = await prisma.inventoryUnit.count({ where: { id: { in: inventoryUnitIds } } });
    if (found !== inventoryUnitIds.length) return res.status(400).json({ error: "Uma ou mais unidades de estoque não foram encontradas" });
  }

  if (inventoryItemQuantities.length > 0) {
    const found = await prisma.inventoryItem.count({ where: { id: { in: inventoryItemQuantities.map((r) => r.itemId) } } });
    if (found !== inventoryItemQuantities.length) return res.status(400).json({ error: "Um ou mais itens de estoque não foram encontrados" });
  }

  let authorizationStatus = "NOT_REQUIRED";
  if (tipo.requiresRecipientAuth) {
    if (!data.authorizerId) {
      return res.status(400).json({ error: "Selecione o responsável que deve autorizar esta OS" });
    }
    const authorizer = await prisma.user.findUnique({ where: { id: data.authorizerId } });
    if (!authorizer || !authorizer.active) {
      return res.status(400).json({ error: "Autorizador não encontrado ou inativo" });
    }
    if (authorizer.id === req.user.id) {
      return res.status(400).json({ error: "Você não pode se designar como autorizador da própria OS" });
    }
    authorizationStatus = "PENDING";
  }

  let deliveryTermStatus = "NOT_REQUIRED";
  if (tipo.requiresDeliveryTerm) {
    if (!data.recipientId) {
      return res.status(400).json({ error: "Selecione o destinatário que deve aceitar o termo de recebimento" });
    }
    const recipient = await prisma.user.findUnique({ where: { id: data.recipientId } });
    if (!recipient || !recipient.active) {
      return res.status(400).json({ error: "Destinatário não encontrado ou inativo" });
    }
    deliveryTermStatus = "PENDING";
  }

  const seq = await nextOsSeq();
  const osNumber = buildOsNumber(seq);

  let os;
  try {
    os = await prisma.$transaction(async (tx) => {
      const created = await tx.workOrder.create({
        data: {
          osNumber,
          tipoId:      data.tipoId,
          formData:    data.formData,
          unitId:      data.unitId      ?? null,
          createdById: req.user.id,
          preVisitaId: data.preVisitaId ?? null,
          authorizerId: tipo.requiresRecipientAuth ? data.authorizerId : null,
          authorizationStatus,
          recipientId: tipo.requiresDeliveryTerm ? data.recipientId : null,
          deliveryTermStatus,
          history:     { create: { toStatus: "ABERTA", actorId: req.user.id } },
          ...(data.ticketId ? { tickets: { create: { ticketId: data.ticketId } } } : {}),
          ...(data.tecnicoIds?.length
            ? { tecnicos: { createMany: { data: data.tecnicoIds.map((uid) => ({ userId: uid })), skipDuplicates: true } } }
            : {}),
          ...(assetIds.length > 0
            ? { assets: { createMany: { data: assetIds.map((assetId) => ({ assetId })) } } }
            : {}),
        },
        include: osInclude,
      });

      // Promove unidades do Estoque selecionadas a Ativos de verdade (Parqueamento),
      // reaproveitando o mesmo loop de alocação abaixo para os recém-criados. O
      // updateMany com where:status:"DISPONIVEL" toma o lock da linha atomicamente —
      // é o que garante que duas OS criadas ao mesmo tempo não consumam a mesma unidade
      // (uma simples leitura antes da transação não protegeria contra isso).
      const promotedAssetIds = [];
      for (const unitId of inventoryUnitIds) {
        const guard = await tx.inventoryUnit.updateMany({
          where: { id: unitId, status: "DISPONIVEL" },
          data:  { status: "EM_USO" },
        });
        if (guard.count !== 1) {
          throw new Error(`UNIT_UNAVAILABLE:${unitId}`);
        }
        const unit = await tx.inventoryUnit.findUnique({ where: { id: unitId }, include: { item: true } });
        const item = unit.item;

        // Itens controlados por tombo/unidade não mexem em `quantity` — quem representa
        // a baixa é o status da InventoryUnit (já travado acima pelo updateMany).
        if (item.trackingMode !== "UNITS") {
          await tx.inventoryItem.update({
            where: { id: item.id },
            data:  { quantity: Math.max(0, item.quantity - 1) },
          });
        }
        await tx.inventoryMovement.create({
          data: {
            itemId:      item.id,
            type:        "SAIDA",
            quantity:    1,
            note:        `${created.osNumber} — ${item.name}`.trim(),
            createdById: req.user.id,
            workOrderId: created.id,
          },
        });

        let assetAttributes = {};
        if (item.defaultAssetSubcategoryId) {
          const sub = await tx.assetSubcategory.findUnique({ where: { id: item.defaultAssetSubcategoryId } });
          const allowedKeys = new Set((sub?.fields || []).map((f) => f.key));
          for (const [k, v] of Object.entries(unit.attributes || {})) {
            if (allowedKeys.has(k)) assetAttributes[k] = v;
          }
        }

        const newAsset = await tx.asset.create({
          data: {
            tombo:           unit.tombo ?? null,
            hostname:        item.name,
            status:          "ATIVO",
            inventoryItemId: item.id,
            subcategoryId:   item.defaultAssetSubcategoryId,
            attributes:      assetAttributes,
            createdById:     req.user.id,
          },
        });
        await tx.workOrderAsset.create({ data: { workOrderId: created.id, assetId: newAsset.id } });
        promotedAssetIds.push(newAsset.id);
      }

      // Itens do Estoque sem unidade individual (só quantidade) — mesmo princípio do
      // loop acima, mas o guard é no próprio InventoryItem.quantity: o updateMany com
      // where:quantity >= qty só afeta a linha se ainda houver saldo suficiente,
      // travando a linha atomicamente contra outra OS concorrente.
      for (const { itemId, quantity } of inventoryItemQuantities) {
        const guard = await tx.inventoryItem.updateMany({
          where: { id: itemId, quantity: { gte: quantity } },
          data:  { quantity: { decrement: quantity } },
        });
        if (guard.count !== 1) {
          throw new Error(`ITEM_INSUFFICIENT:${itemId}`);
        }
        const item = await tx.inventoryItem.findUnique({ where: { id: itemId } });

        await tx.inventoryMovement.create({
          data: {
            itemId,
            type:        "SAIDA",
            quantity,
            note:        `${created.osNumber} — ${item.name}`.trim(),
            createdById: req.user.id,
            workOrderId: created.id,
          },
        });
        const newAsset = await tx.asset.create({
          data: {
            hostname:        item.name,
            status:          "ATIVO",
            notes:           `Qtd: ${quantity} ${item.unitMeasure || ""}`.trim(),
            inventoryItemId: itemId,
            subcategoryId:   item.defaultAssetSubcategoryId,
            attributes:      {},
            createdById:     req.user.id,
          },
        });
        await tx.workOrderAsset.create({ data: { workOrderId: created.id, assetId: newAsset.id } });
        promotedAssetIds.push(newAsset.id);
      }

      for (const assetId of [...assetIds, ...promotedAssetIds]) {
        const releasesAsset = tipo.releasesAssetOnLink;
        const newStatus = releasesAsset ? "ATIVO" : "RECOLHIDO";
        const noteText  = releasesAsset ? `Entregue — ${created.osNumber}` : `Recolhido — ${created.osNumber}`;
        await tx.assetAllocation.updateMany({ where: { assetId, endedAt: null }, data: { endedAt: new Date() } });
        await tx.assetAllocation.create({
          data: { assetId, workOrderId: created.id, notes: noteText, createdById: req.user.id },
        });
        await tx.asset.update({ where: { id: assetId }, data: { status: newStatus } });
      }

      return created;
    });
  } catch (err) {
    if (typeof err.message === "string" && err.message.startsWith("UNIT_UNAVAILABLE:")) {
      return res.status(400).json({ error: "Uma ou mais unidades de estoque não estão mais disponíveis" });
    }
    if (typeof err.message === "string" && err.message.startsWith("ITEM_INSUFFICIENT:")) {
      return res.status(400).json({ error: "Quantidade insuficiente em estoque para um ou mais itens selecionados" });
    }
    throw err;
  }

  req.app.get("io")?.emit("workorder:created", { id: os.id, osNumber: os.osNumber });
  discordOsCreated(os.id);
  if (authorizationStatus === "PENDING" && data.authorizerId) {
    notifyUser(req.app.get("io"), data.authorizerId, { type: "os_authorization", title: `Autorização necessária — ${os.osNumber}`, body: tipo.name, href: `/painel/os/${os.id}` }).catch(() => {});
  }
  if (deliveryTermStatus === "PENDING" && data.recipientId) {
    notifyUser(req.app.get("io"), data.recipientId, { type: "os_term", title: `Termo de recebimento pendente — ${os.osNumber}`, body: tipo.name, href: `/painel/os/${os.id}` }).catch(() => {});
  }
  if (authorizationStatus === "PENDING") {
    req.app.get("io")?.to([STAFF_ROOM, userRoom(data.authorizerId)]).emit("workorder:authorization-needed", {
      osId: os.id,
      osNumber: os.osNumber,
      authorizerId: data.authorizerId,
      tipoName: tipo.name,
    });
  }
  if (deliveryTermStatus === "PENDING") {
    req.app.get("io")?.to([STAFF_ROOM, userRoom(data.recipientId)]).emit("workorder:delivery-term-needed", {
      osId: os.id,
      osNumber: os.osNumber,
      recipientId: data.recipientId,
      tipoName: tipo.name,
    });
  }
  res.status(201).json(formatOs(os));
}

// GET /work-orders/count?status=ABERTA,EM_ANDAMENTO — contagem leve, usada pelo badge
// da sidebar. Aceita múltiplos status separados por vírgula (sem o limite de 500 do
// listWorkOrders, que existe para paginar registros completos, não para contar).
export async function countWorkOrders(req, res) {
  try {
    const { status, unitId, tipoId } = req.query;
    const where = {};
    if (status) {
      const statuses = status.split(",").map((s) => s.trim()).filter((s) => ["ABERTA","EM_ANDAMENTO","CONCLUIDA","CANCELADA"].includes(s));
      if (statuses.length > 0) where.status = { in: statuses };
    }
    if (unitId && !isNaN(Number(unitId))) where.unitId = Number(unitId);
    if (tipoId && !isNaN(Number(tipoId))) where.tipoId = Number(tipoId);

    const count = await prisma.workOrder.count({ where });
    res.json({ count });
  } catch (e) {
    console.error("countWorkOrders:", e);
    res.status(500).json({ error: "Erro ao contar ordens de serviço" });
  }
}

const OS_STATUSES = ["ABERTA", "EM_ANDAMENTO", "CONCLUIDA", "CANCELADA"];

const OS_SEARCH_EXPRESSIONS = [
  "osNumber", "problema", "solucao", "relatorio",
  "JSON_UNQUOTE(JSON_EXTRACT(formData, '$.local'))",
  "JSON_UNQUOTE(JSON_EXTRACT(formData, '$.nomeEvento'))",
];

// GET /work-orders
//   status=ABERTA | statuses=ABERTA,EM_ANDAMENTO   filtro por situação (um ou vários)
//   id, unitId, tipoId, ticketId                    filtros diretos
//   from/to                                         data de CRIAÇÃO
//   closedFrom/closedTo                             data de FECHAMENTO (concluída ou cancelada)
//   limit (máx. 500) / offset                       paginação
//   q                                               busca; o total achado vai no cabeçalho X-Total-Count
// Lista só de OS fechadas (statuses ⊂ {CONCLUIDA, CANCELADA}) vem da mais recém-fechada para a
// mais antiga; as demais, da mais recém-criada. Cada OS traz `pendingItemReturns` (itens de
// Evento ainda sem devolução) e, quando faz parte da cadeia Recolhimento → Manutenção →
// Entrega de um chamado, `chain` com as etapas.
export async function listWorkOrders(req, res) {
  try {
    const { status, statuses, unitId, tipoId, limit, offset, ticketId, from, to, closedFrom, closedTo } = req.query;
    const where = {};

    // Atualização de um cartão com os mesmos campos da lista (cadeia e devoluções).
    if (req.query.id !== undefined) {
      const id = Number(req.query.id);
      if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: "ID inválido" });
      where.id = id;
    }

    const wanted = (statuses ? String(statuses).split(",") : status ? [status] : []).filter((x) => OS_STATUSES.includes(x));
    if (wanted.length === 1) where.status = wanted[0];
    else if (wanted.length > 1) where.status = { in: wanted };

    if (unitId  && !isNaN(Number(unitId)))  where.unitId  = Number(unitId);
    if (tipoId  && !isNaN(Number(tipoId)))  where.tipoId  = Number(tipoId);
    if (ticketId && !isNaN(Number(ticketId))) where.tickets = { some: { ticketId: Number(ticketId) } };
    if (from || to) {
      where.createdAt = {};
      if (from) where.createdAt.gte = new Date(from);
      if (to)   where.createdAt.lte = new Date(to);
    }
    if (closedFrom || closedTo) {
      const range = {};
      if (closedFrom) range.gte = new Date(closedFrom);
      if (closedTo)   range.lte = new Date(closedTo);
      where.OR = [{ concludedAt: range }, { cancelledAt: range }];
    }

    // SQL cru só para achar os ids: local e nome do evento ficam dentro do JSON de formData
    const q = searchTerm(req.query.q);
    if (q) {
      const found = await prisma.$queryRaw`SELECT id FROM WorkOrder WHERE ${sqlContains(OS_SEARCH_EXPRESSIONS, q)}`;
      where.id = { in: found.map((r) => r.id) };
    }

    const take = Math.min(Number(limit)  || 100, 500);
    const skip = Math.max(Number(offset) || 0,   0);
    const onlyClosed = wanted.length > 0 && wanted.every((x) => x === "CONCLUIDA" || x === "CANCELADA");

    const rows = await prisma.workOrder.findMany({
      where,
      // itens de Evento sem devolução entram só para contar (pendingItemReturns)
      include: { ...osListInclude, requestedItems: { where: { removedAt: null, returnedAt: null }, select: { id: true } } },
      orderBy: onlyClosed
        ? [{ concludedAt: "desc" }, { cancelledAt: "desc" }, { createdAt: "desc" }, { id: "desc" }]
        : [{ createdAt: "desc" }, { id: "desc" }],
      take,
      skip,
    });

    // Cadeia: uma consulta só para todas as OS irmãs (mesmo chamado) dos tipos da cadeia
    const chainTicketIds = [...new Set(
      rows.filter((os) => OS_CHAIN_TYPES.includes(os.tipo?.name)).flatMap((os) => os.tickets.map((t) => t.ticketId)),
    )];
    const siblings = chainTicketIds.length === 0 ? [] : await prisma.workOrder.findMany({
      where: {
        status: { not: "CANCELADA" },
        tipo: { name: { in: OS_CHAIN_TYPES } },
        tickets: { some: { ticketId: { in: chainTicketIds } } },
      },
      select: { id: true, osNumber: true, status: true, tipo: { select: { name: true } }, tickets: { select: { ticketId: true } } },
    });

    if (q) res.set("X-Total-Count", String(await prisma.workOrder.count({ where })));

    res.json(rows.map((os) => ({
      ...formatOs({ ...os, formData: stripInlineImages(os.formData), requestedItems: [] }),
      pendingItemReturns: os.requestedItems?.length ?? 0,
      chain: buildChain(os, siblings),
    })));
  } catch (e) {
    console.error("listWorkOrders:", e);
    res.status(500).json({ error: "Erro ao listar ordens de serviço" });
  }
}

// GET /work-orders/calendar?from=YYYY-MM-DD&to=YYYY-MM-DD&mine=1
// Lista OS de tipos com calendarDateField configurado, cuja data (dentro de
// formData, na key indicada pelo tipo) cai no intervalo pedido.
// Por padrão é visível para todos os técnicos e admins — o calendário funciona
// como agenda compartilhada da equipe. Com `mine=1`, filtra só as OS em que o
// usuário logado está na lista de técnicos atribuídos (usado pelo card "Meus eventos").
export async function listCalendarWorkOrders(req, res) {
  try {
    const { from, to, mine } = req.query;
    if (!from || !to) return res.status(400).json({ error: "Parâmetros 'from' e 'to' são obrigatórios" });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      return res.status(400).json({ error: "Parâmetros 'from'/'to' devem estar no formato YYYY-MM-DD" });
    }

    const calendarTypes = await prisma.workOrderType.findMany({
      where: { calendarDateField: { not: null } },
      select: { id: true, calendarDateField: true, calendarEndDateField: true, calendarTitleField: true },
    });
    if (calendarTypes.length === 0) return res.json([]);

    const configByTipo = new Map(calendarTypes.map((t) => [t.id, t]));

    const where = { tipoId: { in: calendarTypes.map((t) => t.id) } };
    if (mine === "1" || mine === "true") {
      where.tecnicos = { some: { userId: req.user.id } };
    }

    const rows = await prisma.workOrder.findMany({ where, include: osListInclude });

    const fromMs = new Date(`${from}T00:00:00`).getTime();
    const toMs   = new Date(`${to}T23:59:59.999`).getTime();

    const events = rows
      .map((os) => {
        const config = configByTipo.get(os.tipoId);
        const rawStart = os.formData?.[config.calendarDateField];
        if (!rawStart) return null;
        const startTs = new Date(rawStart).getTime();
        if (isNaN(startTs)) return null;

        const rawEnd = config.calendarEndDateField ? os.formData?.[config.calendarEndDateField] : null;
        const endTs  = rawEnd ? new Date(rawEnd).getTime() : NaN;
        const eventEndDate = !isNaN(endTs) && endTs >= startTs ? rawEnd : rawStart;
        const endTsClamped = !isNaN(endTs) && endTs >= startTs ? endTs : startTs;

        // Evento entra se o intervalo [início, término] cruzar o range pedido
        if (endTsClamped < fromMs || startTs > toMs) return null;

        const title = (config.calendarTitleField && os.formData?.[config.calendarTitleField]) || os.osNumber;

        return { ...formatOs({ ...os, formData: stripInlineImages(os.formData) }), eventDate: rawStart, eventEndDate, title };
      })
      .filter(Boolean);

    res.json(events);
  } catch (e) {
    console.error("listCalendarWorkOrders:", e);
    res.status(500).json({ error: "Erro ao listar eventos do calendário" });
  }
}

export async function getWorkOrder(req, res) {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
    const os = await prisma.workOrder.findUnique({
      where: { id },
      include: {
        ...osInclude,
        history: {
          include: { actor: { select: { id: true, name: true } } },
          orderBy: { createdAt: "asc" },
        },
      },
    });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });
    res.json({ ...formatOs(os), history: os.history });
  } catch (e) {
    console.error("getWorkOrder:", e);
    res.status(500).json({ error: "Erro ao buscar ordem de serviço" });
  }
}

export async function updateWorkOrder(req, res) {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });

    const schema = z.object({
      formData:    z.record(z.unknown()).optional(),
      unitId:      z.number().int().positive().optional().nullable(),
      tipoId:      z.number().int().positive().optional(),
      preVisitaId: z.number().int().positive().optional().nullable(),
      assetIds:    z.array(z.number().int().positive()).optional(),
      problema:    z.string().max(10000).optional().nullable(),
      solucao:     z.string().max(10000).optional().nullable(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Dados inválidos", details: parsed.error.issues });

    const os = await prisma.workOrder.findUnique({ where: { id }, include: { assets: true } });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });
    if (os.status === "CONCLUIDA" || os.status === "CANCELADA") {
      return res.status(400).json({ error: "Não é possível editar uma OS concluída ou cancelada" });
    }

    const data = parsed.data;

    // Merge formData with existing (partial update)
    let newFormData = undefined;
    if (data.formData !== undefined) {
      newFormData = { ...(os.formData ?? {}), ...data.formData };
    }

    if (data.assetIds !== undefined) {
      const found = await prisma.asset.count({ where: { id: { in: data.assetIds } } });
      if (found !== new Set(data.assetIds).size) return res.status(400).json({ error: "Um ou mais ativos selecionados não foram encontrados" });
    }

    // OS que deixa de ser de manutenção não tem mais controle de tempo: encerra quem estiver trabalhando
    const leavesMaintenance = data.tipoId !== undefined && data.tipoId !== os.tipoId
      && !isMaintenanceType(await prisma.workOrderType.findUnique({ where: { id: data.tipoId }, select: { name: true } }));

    const updated = await prisma.$transaction(async (tx) => {
      if (leavesMaintenance) await closeWork(tx, { activeOsId: id }, { reason: "TIPO", endedById: req.user.id });
      const result = await tx.workOrder.update({
        where: { id },
        data: {
          ...(newFormData !== undefined   ? { formData: newFormData }             : {}),
          ...(data.unitId      !== undefined ? { unitId: data.unitId }           : {}),
          ...(data.tipoId      !== undefined ? { tipoId: data.tipoId }           : {}),
          ...(data.preVisitaId !== undefined ? { preVisitaId: data.preVisitaId } : {}),
          ...(data.problema    !== undefined ? { problema: data.problema }       : {}),
          ...(data.solucao     !== undefined ? { solucao: data.solucao }         : {}),
        },
        include: osInclude,
      });

      if (data.assetIds !== undefined) {
        const newIds = new Set(data.assetIds);
        const oldIds = new Set(os.assets.map((wa) => wa.assetId));
        const toRemove = os.assets.filter((wa) => !newIds.has(wa.assetId)).map((wa) => wa.assetId);
        const toAdd    = [...newIds].filter((aid) => !oldIds.has(aid));
        if (toRemove.length > 0) {
          await tx.workOrderAsset.deleteMany({ where: { workOrderId: id, assetId: { in: toRemove } } });
        }
        if (toAdd.length > 0) {
          await tx.workOrderAsset.createMany({ data: toAdd.map((assetId) => ({ workOrderId: id, assetId })) });
        }
      }

      return result;
    });

    const final = data.assetIds !== undefined ? await prisma.workOrder.findUnique({ where: { id }, include: osInclude }) : updated;

    req.app.get("io")?.emit("workorder:updated", { id });
    discordOsChanged(id);
    res.json(formatOs(final));
  } catch (e) {
    console.error("updateWorkOrder:", e);
    res.status(500).json({ error: "Erro ao atualizar OS" });
  }
}

// Includes que transitionBlocker/applyTransition precisam da OS carregada
const transitionOsInclude = { assets: true, tipo: true, tickets: { include: { ticket: true } }, tecnicos: { select: { userId: true } } };

// O que impede a OS de ir para `toStatus` (null = pode). Mesmas travas para o botão de status e para
// "Assumir" uma OS de manutenção ainda aberta.
async function transitionBlocker(os, toStatus) {
  if (!canOsTransition(os.status, toStatus)) return `Transição inválida: ${os.status} → ${toStatus}`;

  // Any OS with a pre-requisite must wait for it to be concluded
  if (toStatus === "EM_ANDAMENTO" && os.preVisitaId) {
    const preVisita = await prisma.workOrder.findUnique({ where: { id: os.preVisitaId }, select: { status: true } });
    if (preVisita && preVisita.status !== "CONCLUIDA") return "A OS pré-requisito precisa ser concluída antes de iniciar esta OS";
  }

  // OS que exige autorização do destinatário só pode iniciar após aprovação
  if (toStatus === "EM_ANDAMENTO" && ["PENDING", "REJECTED"].includes(os.authorizationStatus)) {
    return os.authorizationStatus === "REJECTED"
      ? "A autorização desta OS foi recusada. Resolva a pendência antes de iniciar o atendimento."
      : "Esta OS aguarda autorização do responsável antes de poder ser iniciada.";
  }

  // Toda OS concluída diz quem fez o serviço (com a regra ligada em Sistema). Cancelar continua livre.
  if (toStatus === "CONCLUIDA" && !os.tecnicos?.length && await osRuleOn(OS_REQUIRE_TEAM_FLAG)) {
    return "Adicione pelo menos um técnico à equipe antes de concluir esta OS.";
  }

  // OS que exige termo de recebimento só pode ser concluída após o aceite do destinatário
  if (toStatus === "CONCLUIDA" && os.deliveryTermStatus === "PENDING") {
    return "Esta OS aguarda o aceite do termo de recebimento pelo destinatário antes de poder ser concluída.";
  }

  // OS de Evento só pode ser concluída depois que todo item do estoque vinculado passar
  // pelo passo de devolução (devolvido ou marcado como não devolvido, com justificativa —
  // ver submitItemReturn). Contagem dinâmica: se um item for adicionado depois de uma
  // devolução já registrada, essa trava reativa sozinha, sem precisar de um campo "resetável".
  if (toStatus === "CONCLUIDA" && os.tipo?.name === "Evento") {
    const pendingReturn = await prisma.workOrderInventoryItem.count({
      where: { workOrderId: os.id, removedAt: null, returnedAt: null },
    });
    if (pendingReturn > 0) return "Registre a devolução dos itens do estoque antes de concluir esta OS de Evento.";
  }
  return null;
}

// Grava a mudança de status e os efeitos dela dentro de `tx`. Devolve a OS atualizada e os chamados que
// mudaram junto (para avisar as telas depois do commit).
async function applyTransition(tx, os, toStatus, { actorId, now = new Date(), note, relatorio, problema, solucao, deliveryPhotoFilename }) {
  const id = os.id;
  const timeFields = {};
  if (toStatus === "EM_ANDAMENTO") timeFields.startedAt   = now;
  if (toStatus === "CONCLUIDA")    timeFields.concludedAt = now;
  if (toStatus === "CANCELADA")    timeFields.cancelledAt = now;

  // Ticket(s) vinculado(s) mudam de status automaticamente conforme a OS avança —
  // ver contexto no plano: Manutenção EM_ANDAMENTO leva o chamado pra "Em manutenção"
  // (mesmo mecanismo de setTicketMaintenance, replicado aqui pra rodar na mesma
  // transação); Entrega CONCLUIDA retoma o chamado pro status anterior (mesmo
  // mecanismo de resumeTicket).
  const ticketsToNotify = [];

  // OS finalizada não tem mais ninguém trabalhando nela. Antes do update, para a resposta já vir sem a sessão aberta.
  if (toStatus === "CONCLUIDA" || toStatus === "CANCELADA") {
    await closeWork(tx, { activeOsId: id }, { reason: toStatus, endedById: actorId, now });
  }

  const result = await tx.workOrder.update({
    where: { id },
    data: {
      status: toStatus,
      ...timeFields,
      ...(relatorio !== undefined ? { relatorio }           : {}),
      ...(problema  !== undefined ? { problema: problema }  : {}),
      ...(solucao   !== undefined ? { solucao:  solucao  }  : {}),
      ...(deliveryPhotoFilename ? { deliveryPhoto: deliveryPhotoFilename } : {}),
      history: { create: { fromStatus: os.status, toStatus, actorId, note: note || null } },
    },
    include: osInclude,
  });

  // Ajusta o status dos ativos vinculados conforme configurado no tipo da OS
  // (assetStatusOnConclude). null = não mexe — ex: uma visita técnica que só referencia
  // o ativo não deve alterar seu status. Substituiu um comportamento antigo que forçava
  // ATIVO em qualquer conclusão, inclusive em OS de recolhimento (onde deveria virar
  // RECOLHIDO).
  const newAssetStatus = os.tipo?.assetStatusOnConclude;
  if (os.assets.length > 0 && newAssetStatus && (toStatus === "CONCLUIDA" || toStatus === "CANCELADA")) {
    const noteText = toStatus === "CONCLUIDA"
      ? `Concluído — ${os.osNumber}`
      : `Cancelado — ${os.osNumber}`;
    for (const { assetId } of os.assets) {
      await tx.assetAllocation.updateMany({ where: { assetId, endedAt: null }, data: { endedAt: now } });
      await tx.assetAllocation.create({
        data: { assetId, workOrderId: id, notes: noteText, createdById: actorId },
      });
      await tx.asset.update({ where: { id: assetId }, data: { status: newAssetStatus } });
    }
  }

  if (toStatus === "EM_ANDAMENTO" && os.tipo?.name === "Manutenção") {
    for (const { ticket } of os.tickets) {
      if (!canPause(ticket.status)) continue;
      await tx.ticket.update({
        where: { id: ticket.id },
        data: {
          status:         "MANUTENCAO",
          previousStatus: ticket.status,
          pausedAt:       now,
          ...slaPause(ticket, now, { actorId, note: os.osNumber }),
          history: {
            create: {
              fromStatus:   ticket.status,
              toStatus:     "MANUTENCAO",
              actorId,
              internalNote: `Iniciado automaticamente pela OS de manutenção ${os.osNumber}`,
            },
          },
        },
      });
      ticketsToNotify.push(ticket.id);
    }
  }

  if (toStatus === "CONCLUIDA" && os.tipo?.name === "Entrega") {
    const slaPolicy = await getSlaPolicy(tx);
    for (const { ticket } of os.tickets) {
      if (ticket.status !== "MANUTENCAO") continue;
      const target    = ticket.previousStatus || "OPEN";
      const pausedMs  = ticket.pausedAt ? now.getTime() - ticket.pausedAt.getTime() : 0;
      await tx.ticket.update({
        where: { id: ticket.id },
        data: {
          status:         target,
          previousStatus: null,
          pauseNote:      null,
          pausedAt:       null,
          // totalPausedMs é BigInt no banco — mesma correção do resumeTicket (P2020 com pausas longas)
          totalPausedMs:  ticket.totalPausedMs + BigInt(pausedMs),
          ...slaResume(slaPolicy, ticket, now, { actorId }),
          history: {
            create: {
              fromStatus:   ticket.status,
              toStatus:     target,
              actorId,
              internalNote: `Retomado automaticamente pela conclusão da OS de entrega ${os.osNumber}`,
            },
          },
        },
      });
      ticketsToNotify.push(ticket.id);
    }
  }

  return { result, ticketsToNotify };
}

export async function transitionWorkOrder(req, res) {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
    const { toStatus, relatorio, note, problema, solucao, deliveryPhoto } = req.body || {};

    const os = await prisma.workOrder.findUnique({ where: { id }, include: transitionOsInclude });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });

    const blocker = await transitionBlocker(os, toStatus);
    if (blocker) return res.status(400).json({ error: blocker });

    // Ao concluir uma OS com termo de recebimento, o técnico deve anexar a foto de
    // comprovação da entrega do equipamento (o destinatário só aceita o termo, sem foto)
    let deliveryPhotoFilename;
    if (toStatus === "CONCLUIDA" && os.deliveryTermStatus !== "NOT_REQUIRED") {
      if (!deliveryPhoto) {
        return res.status(400).json({ error: "É obrigatório anexar uma foto da entrega do equipamento para concluir esta OS." });
      }
      deliveryPhotoFilename = await saveDeliveryPhoto(deliveryPhoto, id);
      if (!deliveryPhotoFilename) {
        return res.status(400).json({ error: "Foto inválida. Envie uma imagem em formato PNG, JPEG ou WEBP." });
      }
    }

    const { result: updated, ticketsToNotify } = await prisma.$transaction((tx) => applyTransition(tx, os, toStatus, {
      actorId: req.user.id, note, relatorio, problema, solucao, deliveryPhotoFilename,
    }));

    req.app.get("io")?.emit("workorder:updated", { id });
    discordOsChanged(id);
    for (const ticketId of ticketsToNotify) {
      emitTicket(req.app.get("io"), "ticket:updated", { id: ticketId });
      discordTicketChanged(ticketId);
    }
    res.json(formatOs(updated));
  } catch (e) {
    console.error("transitionWorkOrder:", e);
    res.status(500).json({ error: "Erro ao alterar status da OS" });
  }
}

// ── Tempo de trabalho (OS de manutenção) ─────────────────────────────────────

// POST /work-orders/:id/work/start — quem chama passa a trabalhar na OS. OS ainda aberta vai para "Em andamento"
// com as mesmas travas e efeitos do botão de status, na mesma transação da sessão.
export async function startWork(req, res) {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
    const userId = req.user.id;
    if (!(await osRuleOn(OS_WORK_TIME_FLAG))) {
      return res.status(400).json({ error: "O controle de tempo de trabalho está desligado em Configurações › Sistema." });
    }

    const os = await prisma.workOrder.findUnique({ where: { id }, include: transitionOsInclude });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });
    if (!isMaintenanceType(os.tipo)) return res.status(400).json({ error: "Só OS de manutenção têm controle de tempo de trabalho" });
    if (os.status === "CONCLUIDA" || os.status === "CANCELADA") {
      return res.status(400).json({ error: "Esta OS já foi finalizada. Reabra a OS para voltar a trabalhar nela." });
    }

    const conflict = await workConflict(prisma, id, userId);
    if (conflict) return res.status(409).json(conflict);

    if (os.status === "ABERTA") {
      const blocker = await transitionBlocker(os, "EM_ANDAMENTO");
      if (blocker) return res.status(400).json({ error: blocker });
    }

    const now = new Date();
    let ticketsToNotify = [];
    try {
      await prisma.$transaction(async (tx) => {
        // Releitura dentro da transação: a OS pode ter sido finalizada entre a checagem e aqui
        const current = await tx.workOrder.findUnique({ where: { id }, select: { status: true } });
        if (!current || current.status === "CONCLUIDA" || current.status === "CANCELADA") throw Object.assign(new Error("finalizada"), { code: "OS_FINISHED" });
        if (current.status === "ABERTA") {
          ({ ticketsToNotify } = await applyTransition(tx, os, "EM_ANDAMENTO", { actorId: userId, now, note: "Iniciada ao assumir o trabalho" }));
        }
        await tx.osTecnico.upsert({ where: { osId_userId: { osId: id, userId } }, create: { osId: id, userId }, update: {} });
        await tx.osWorkSession.create({ data: { osId: id, userId, startedAt: now, activeOsId: id, activeUserId: userId } });
      });
    } catch (e) {
      if (e.code === "OS_FINISHED") return res.status(409).json({ error: "Esta OS acabou de ser finalizada." });
      // Dois cliques ao mesmo tempo: o índice único barrou o segundo; a mensagem sai do estado atual
      if (e.code === "P2002") return res.status(409).json((await workConflict(prisma, id, userId)) ?? { error: "Não foi possível assumir agora. Tente de novo." });
      throw e;
    }

    const updated = await prisma.workOrder.findUnique({ where: { id }, include: osInclude });
    req.app.get("io")?.emit("workorder:updated", { id });
    discordOsChanged(id);
    for (const ticketId of ticketsToNotify) {
      emitTicket(req.app.get("io"), "ticket:updated", { id: ticketId });
      discordTicketChanged(ticketId);
    }
    res.json(formatOs(updated));
  } catch (e) {
    console.error("startWork:", e);
    res.status(500).json({ error: "Erro ao assumir o trabalho" });
  }
}

// POST /work-orders/:id/work/stop { pauseReason, note? } — quem está trabalhando pausa; o ADMIN pode parar o
// trabalho de outra pessoa. O motivo é obrigatório nos dois casos.
export async function stopWork(req, res) {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });

    const session = await prisma.osWorkSession.findUnique({ where: { activeOsId: id } });
    if (!session) return res.status(409).json({ error: "Ninguém está trabalhando nesta OS agora." });
    const mine = session.userId === req.user.id;
    if (!mine && req.user.role !== "ADMIN") {
      return res.status(403).json({ error: "Só quem está trabalhando ou um administrador pode parar este trabalho." });
    }
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 500) || null : null;
    const pauseReason = req.body?.pauseReason;
    const invalid = pauseReasonError(pauseReason, note);
    if (invalid) return res.status(400).json({ error: invalid });

    const n = await prisma.osWorkSession.updateMany({
      where: { id: session.id, endedAt: null },
      data: { endedAt: new Date(), activeOsId: null, activeUserId: null, endReason: mine ? "PAUSA" : "ADMIN", pauseReason, endedById: req.user.id, endNote: note },
    });
    if (!n.count) return res.status(409).json({ error: "Esse trabalho já tinha sido parado." });

    const updated = await prisma.workOrder.findUnique({ where: { id }, include: osInclude });
    req.app.get("io")?.emit("workorder:updated", { id });
    discordOsChanged(id);
    res.json(formatOs(updated));
  } catch (e) {
    console.error("stopWork:", e);
    res.status(500).json({ error: "Erro ao parar o trabalho" });
  }
}

// GET /work-orders/my-work — a OS de manutenção em que quem chama está trabalhando agora (ou null)
export async function myWork(req, res) {
  try {
    if (!(await osRuleOn(OS_WORK_TIME_FLAG))) return res.json({ active: null });
    const s = await prisma.osWorkSession.findUnique({
      where: { activeUserId: req.user.id },
      include: { os: { select: { id: true, osNumber: true } } },
    });
    res.json({ active: s ? { osId: s.os.id, osNumber: s.os.osNumber, startedAt: s.startedAt } : null });
  } catch (e) {
    console.error("myWork:", e);
    res.status(500).json({ error: "Erro ao buscar seu trabalho em andamento" });
  }
}

// POST /work-orders/:id/reopen — reabre uma OS concluída ou cancelada, voltando para ABERTA
export async function reopenWorkOrder(req, res) {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });

    const os = await prisma.workOrder.findUnique({ where: { id } });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });
    if (!canOsReopen(os.status)) {
      return res.status(400).json({ error: "Apenas OS concluídas ou canceladas podem ser reabertas" });
    }

    const { note } = req.body || {};

    const updated = await prisma.workOrder.update({
      where: { id },
      data: {
        status:      "ABERTA",
        concludedAt: null,
        cancelledAt: null,
        history: {
          create: {
            fromStatus: os.status,
            toStatus:   "ABERTA",
            actorId:    req.user.id,
            note:       note?.trim() ? `Reaberta: ${note.trim()}` : "OS reaberta",
          },
        },
      },
      include: osInclude,
    });

    req.app.get("io")?.emit("workorder:updated", { id });
    discordOsChanged(id);
    res.json(formatOs(updated));
  } catch (e) {
    console.error("reopenWorkOrder:", e);
    res.status(500).json({ error: "Erro ao reabrir OS" });
  }
}

export async function authorizeWorkOrder(req, res) {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
    const { status, note } = req.body || {};
    if (!["APPROVED", "REJECTED"].includes(status)) {
      return res.status(400).json({ error: "Status inválido. Use APPROVED ou REJECTED." });
    }

    const os = await prisma.workOrder.findUnique({ where: { id } });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });

    if (os.authorizerId !== req.user.id) {
      return res.status(403).json({ error: "Você não é o autorizador designado desta OS." });
    }
    if (os.authorizationStatus !== "PENDING") {
      return res.status(400).json({ error: "Esta OS não está aguardando sua autorização." });
    }

    const updated = await prisma.workOrder.update({
      where: { id },
      data: {
        authorizationStatus:    status,
        authorizationNote:      note?.trim() || null,
        authorizationDecidedAt: new Date(),
      },
      include: osInclude,
    });

    req.app.get("io")?.to(STAFF_ROOM).emit("workorder:authorization-decided", { osId: id, authorizationStatus: status, authorizerId: req.user.id });
    req.app.get("io")?.emit("workorder:updated", { id });
    discordOsChanged(id);
    res.json(formatOs(updated));
  } catch (e) {
    console.error("authorizeWorkOrder:", e);
    res.status(500).json({ error: "Erro ao processar autorização" });
  }
}

// POST /work-orders/:id/authorizer — define ou troca o autorizador de uma OS já criada
// (na criação o autorizador só pode ser escolhido se o tipo já exigir; aqui permite
// atribuir depois, independente do tipo exigir ou não — cobre o caso do tipo ter sido
// marcado como "exige autorização" após a OS já existir)
export async function setWorkOrderAuthorizer(req, res) {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });

    const schema = z.object({ authorizerId: z.number().int().positive() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Selecione um autorizador válido" });

    const os = await prisma.workOrder.findUnique({ where: { id } });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });
    if (["CONCLUIDA", "CANCELADA"].includes(os.status)) {
      return res.status(400).json({ error: "Não é possível definir autorizador em uma OS já finalizada" });
    }

    const { authorizerId } = parsed.data;
    if (authorizerId === req.user.id) {
      return res.status(400).json({ error: "Você não pode se designar como autorizador da própria OS" });
    }
    const authorizer = await prisma.user.findUnique({ where: { id: authorizerId } });
    if (!authorizer || !authorizer.active) {
      return res.status(400).json({ error: "Autorizador não encontrado ou inativo" });
    }

    const updated = await prisma.workOrder.update({
      where: { id },
      data: {
        authorizerId,
        authorizationStatus:    "PENDING",
        authorizationNote:      null,
        authorizationDecidedAt: null,
      },
      include: osInclude,
    });

    req.app.get("io")?.to([STAFF_ROOM, userRoom(authorizerId)]).emit("workorder:authorization-needed", {
      osId: os.id,
      osNumber: os.osNumber,
      authorizerId,
      tipoName: undefined,
    });
    notifyUser(req.app.get("io"), authorizerId, { type: "os_authorization", title: `Autorização necessária — ${os.osNumber}`, href: `/painel/os/${os.id}` }).catch(() => {});
    req.app.get("io")?.emit("workorder:updated", { id });
    discordOsChanged(id);
    res.json(formatOs(updated));
  } catch (e) {
    console.error("setWorkOrderAuthorizer:", e);
    res.status(500).json({ error: "Erro ao definir autorizador" });
  }
}

// POST /work-orders/:id/delivery-term — o destinatário aceita o termo eletrônico de
// recebimento. Sem caminho de recusa: o termo só oferece aceite (ver texto legal no
// frontend). A foto de comprovação da entrega é responsabilidade do técnico, anexada
// ao concluir a OS (ver transitionWorkOrder), não do destinatário aqui.
export async function confirmDeliveryTerm(req, res) {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });

    const os = await prisma.workOrder.findUnique({ where: { id }, select: { recipientId: true, osNumber: true } });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });

    if (os.recipientId !== req.user.id) {
      return res.status(403).json({ error: "Você não é o destinatário designado desta OS." });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const now = new Date();
      // O destinatário pode mudar ou outro aceite pode chegar entre a leitura e a escrita.
      const guard = await tx.workOrder.updateMany({
        where: { id, recipientId: req.user.id, deliveryTermStatus: ApprovalStatus.PENDING },
        data:  { deliveryTermStatus: ApprovalStatus.APPROVED, deliveryTermDecidedAt: now },
      });
      if (guard.count !== 1) return null;

      const assets = await tx.workOrderAsset.findMany({
        where: { workOrderId: id }, select: { assetId: true }, orderBy: { assetId: "asc" },
      });
      for (const { assetId } of assets) {
        const { setor } = await tx.asset.update({
          where: { id: assetId },
          data: { responsavel: req.user.name, assignedUserId: req.user.id },
          select: { setor: true },
        });
        await tx.assetAllocation.updateMany({ where: { assetId, endedAt: null }, data: { endedAt: now } });
        await tx.assetAllocation.create({
          data: {
            assetId, workOrderId: id, setor, responsavel: req.user.name, createdById: req.user.id,
            startedAt: now, notes: `Termo de recebimento aceito — ${os.osNumber}`,
          },
        });
      }
      return tx.workOrder.findUniqueOrThrow({ where: { id }, include: osInclude });
    });
    if (!updated) {
      return res.status(400).json({ error: "Esta OS não está aguardando seu aceite do termo de recebimento." });
    }

    req.app.get("io")?.to(STAFF_ROOM).emit("workorder:delivery-term-decided", { osId: id, recipientId: req.user.id });
    req.app.get("io")?.emit("workorder:updated", { id });
    await discordOsChanged(id);
    res.json(formatOs(updated));
  } catch (e) {
    console.error("confirmDeliveryTerm:", e);
    res.status(500).json({ error: "Erro ao confirmar recebimento" });
  }
}

// POST /work-orders/:id/recipient — define ou troca o destinatário do termo de recebimento
// de uma OS já criada (mesmo racional do setWorkOrderAuthorizer, mas sem bloquear
// auto-designação: o próprio solicitante pode ser o destinatário do equipamento).
export async function setWorkOrderRecipient(req, res) {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });

    const schema = z.object({ recipientId: z.number().int().positive() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Selecione um destinatário válido" });

    const os = await prisma.workOrder.findUnique({ where: { id } });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });
    if (["CONCLUIDA", "CANCELADA"].includes(os.status)) {
      return res.status(400).json({ error: "Não é possível definir destinatário em uma OS já finalizada" });
    }

    const { recipientId } = parsed.data;
    const recipient = await prisma.user.findUnique({ where: { id: recipientId } });
    if (!recipient || !recipient.active) {
      return res.status(400).json({ error: "Destinatário não encontrado ou inativo" });
    }

    const updated = await prisma.workOrder.update({
      where: { id },
      data: {
        recipientId,
        deliveryTermStatus:    "PENDING",
        deliveryTermDecidedAt: null,
        deliveryPhoto:         null,
      },
      include: osInclude,
    });

    req.app.get("io")?.to([STAFF_ROOM, userRoom(recipientId)]).emit("workorder:delivery-term-needed", {
      osId: os.id,
      osNumber: os.osNumber,
      recipientId,
      tipoName: undefined,
    });
    notifyUser(req.app.get("io"), recipientId, { type: "os_term", title: `Termo de recebimento pendente — ${os.osNumber}`, href: `/painel/os/${os.id}` }).catch(() => {});
    req.app.get("io")?.emit("workorder:updated", { id });
    discordOsChanged(id);
    res.json(formatOs(updated));
  } catch (e) {
    console.error("setWorkOrderRecipient:", e);
    res.status(500).json({ error: "Erro ao definir destinatário" });
  }
}

// POST /work-orders/:id/delivery-term/guest — técnico confirma a retirada do equipamento
// por alguém sem cadastro no sistema (motorista/terceiro), depois de gerar e colher a
// assinatura em papel (ver GuestPickupModal.jsx no frontend). Diferente de
// confirmDeliveryTerm: aqui é o técnico logado quem confirma, não o próprio destinatário —
// não há recipientId porque a pessoa não tem conta.
export async function confirmGuestDelivery(req, res) {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });

    const schema = z.object({
      guestRecipientName:    z.string().trim().min(1).max(200),
      guestRecipientSetor:   z.string().trim().max(200).optional().nullable(),
      guestRecipientContact: z.string().trim().max(200).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Informe ao menos o nome de quem retirou o equipamento" });

    const os = await prisma.workOrder.findUnique({ where: { id } });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });
    if (os.deliveryTermStatus !== "PENDING") {
      return res.status(400).json({ error: "Esta OS não está aguardando confirmação de retirada." });
    }

    const updated = await prisma.workOrder.update({
      where: { id },
      data: {
        deliveryTermStatus:    "APPROVED",
        deliveryTermDecidedAt: new Date(),
        guestRecipientName:    parsed.data.guestRecipientName,
        guestRecipientSetor:   parsed.data.guestRecipientSetor || null,
        guestRecipientContact: parsed.data.guestRecipientContact || null,
      },
      include: osInclude,
    });

    req.app.get("io")?.to(STAFF_ROOM).emit("workorder:delivery-term-decided", { osId: id });
    req.app.get("io")?.emit("workorder:updated", { id });
    discordOsChanged(id);
    res.json(formatOs(updated));
  } catch (e) {
    console.error("confirmGuestDelivery:", e);
    res.status(500).json({ error: "Erro ao confirmar retirada" });
  }
}

export async function addTecnico(req, res) {
  try {
    const id     = Number(req.params.id);
    const userId = Number(req.body.userId);
    if (isNaN(id) || !userId) return res.status(400).json({ error: "Parâmetros inválidos" });

    const os = await prisma.workOrder.findUnique({ where: { id } });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });
    if (os.status === "CONCLUIDA" || os.status === "CANCELADA") {
      return res.status(400).json({ error: "Não é possível alterar técnicos de uma OS finalizada" });
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !["TECHNICIAN", "ADMIN"].includes(user.role) || effectiveRole(user) === SECTOR_STAFF_ROLE) {
      return res.status(400).json({ error: "Usuário não encontrado ou não é técnico/admin" });
    }

    await prisma.osTecnico.upsert({
      where: { osId_userId: { osId: id, userId } },
      create: { osId: id, userId },
      update: {},
    });

    const updated = await prisma.workOrder.findUnique({ where: { id }, include: osInclude });
    req.app.get("io")?.emit("workorder:updated", { id });
    discordOsChanged(id);
    res.json(formatOs(updated));
  } catch (e) {
    console.error("addTecnico:", e);
    res.status(500).json({ error: "Erro ao adicionar técnico" });
  }
}

export async function removeTecnico(req, res) {
  try {
    const id     = Number(req.params.id);
    const userId = Number(req.params.userId);
    if (isNaN(id) || isNaN(userId)) return res.status(400).json({ error: "Parâmetros inválidos" });

    const os = await prisma.workOrder.findUnique({ where: { id } });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });

    await prisma.$transaction(async (tx) => {
      // Quem sai da equipe para de trabalhar nesta OS (o tempo já feito continua contando para ela)
      await closeWork(tx, { activeOsId: id, userId }, { reason: "REMOVIDO", endedById: req.user.id });
      await tx.osTecnico.deleteMany({ where: { osId: id, userId } });
    });
    const updated = await prisma.workOrder.findUnique({ where: { id }, include: osInclude });
    req.app.get("io")?.emit("workorder:updated", { id });
    discordOsChanged(id);
    res.json(formatOs(updated));
  } catch (e) {
    console.error("removeTecnico:", e);
    res.status(500).json({ error: "Erro ao remover técnico" });
  }
}

// POST /work-orders/:id/flags { typeId } — aplica uma flag do catálogo (Configurações › Flags › OS)
export async function addWorkOrderFlag(req, res) {
  try {
    const id = Number(req.params.id);
    const typeId = Number(req.body?.typeId);
    const type = Number.isInteger(typeId) ? await prisma.workOrderFlagType.findUnique({ where: { id: typeId } }) : null;
    if (!type || !type.active) return res.status(400).json({ error: "Escolha uma flag ativa do catálogo" });

    const os = await prisma.workOrder.findUnique({ where: { id } });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });
    const already = await prisma.workOrderFlag.findFirst({ where: { workOrderId: id, typeId, resolvedAt: null } });
    if (already) return res.status(409).json({ error: "A OS já está com essa flag" });

    await prisma.workOrderFlag.create({
      data: { workOrderId: id, typeId, label: type.label, createdById: req.user.id },
    });

    const updated = await prisma.workOrder.findUnique({ where: { id }, include: osInclude });
    req.app.get("io")?.emit("workorder:updated", { id });
    discordOsChanged(id);
    res.status(201).json(formatOs(updated));
  } catch (e) {
    console.error("addWorkOrderFlag:", e);
    res.status(500).json({ error: "Erro ao adicionar flag" });
  }
}

export async function resolveWorkOrderFlag(req, res) {
  try {
    const id     = Number(req.params.id);
    const flagId = Number(req.params.flagId);
    const flag = await prisma.workOrderFlag.findUnique({ where: { id: flagId } });
    if (!flag || flag.workOrderId !== id) return res.status(404).json({ error: "Flag não encontrada" });

    await prisma.workOrderFlag.update({
      where: { id: flagId },
      data: { resolvedAt: new Date(), resolvedById: req.user.id },
    });

    const updated = await prisma.workOrder.findUnique({ where: { id }, include: osInclude });
    req.app.get("io")?.emit("workorder:updated", { id });
    discordOsChanged(id);
    res.json(formatOs(updated));
  } catch (e) {
    console.error("resolveWorkOrderFlag:", e);
    res.status(500).json({ error: "Erro ao resolver flag" });
  }
}

export async function deleteWorkOrderFlag(req, res) {
  try {
    const id     = Number(req.params.id);
    const flagId = Number(req.params.flagId);
    const flag = await prisma.workOrderFlag.findUnique({ where: { id: flagId } });
    if (!flag || flag.workOrderId !== id) return res.status(404).json({ error: "Flag não encontrada" });

    await prisma.workOrderFlag.delete({ where: { id: flagId } });

    const updated = await prisma.workOrder.findUnique({ where: { id }, include: osInclude });
    req.app.get("io")?.emit("workorder:updated", { id });
    discordOsChanged(id);
    res.json(formatOs(updated));
  } catch (e) {
    console.error("deleteWorkOrderFlag:", e);
    res.status(500).json({ error: "Erro ao remover flag" });
  }
}

export async function linkTicket(req, res) {
  try {
    const id       = Number(req.params.id);
    const ticketId = Number(req.body.ticketId);
    if (isNaN(id) || !ticketId) return res.status(400).json({ error: "Parâmetros inválidos" });

    const [os, ticket] = await Promise.all([
      prisma.workOrder.findUnique({ where: { id } }),
      prisma.ticket.findUnique({ where: { id: ticketId } }),
    ]);
    if (!os)     return res.status(404).json({ error: "OS não encontrada" });
    if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });

    await prisma.ticketWorkOrder.upsert({
      where:  { ticketId_workOrderId: { ticketId, workOrderId: id } },
      create: { ticketId, workOrderId: id },
      update: {},
    });

    const updated = await prisma.workOrder.findUnique({ where: { id }, include: osInclude });
    req.app.get("io")?.emit("workorder:updated", { id });
    discordOsChanged(id);
    res.json(formatOs(updated));
  } catch (e) {
    console.error("linkTicket:", e);
    res.status(500).json({ error: "Erro ao vincular chamado" });
  }
}

export async function unlinkTicket(req, res) {
  try {
    const id       = Number(req.params.id);
    const ticketId = Number(req.params.ticketId);
    if (isNaN(id) || isNaN(ticketId)) return res.status(400).json({ error: "Parâmetros inválidos" });

    const os = await prisma.workOrder.findUnique({ where: { id } });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });

    await prisma.ticketWorkOrder.deleteMany({ where: { ticketId, workOrderId: id } });
    const updated = await prisma.workOrder.findUnique({ where: { id }, include: osInclude });
    req.app.get("io")?.emit("workorder:updated", { id });
    discordOsChanged(id);
    res.json(formatOs(updated));
  } catch (e) {
    console.error("unlinkTicket:", e);
    res.status(500).json({ error: "Erro ao desvincular chamado" });
  }
}

export async function deleteWorkOrder(req, res) {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
    const os = await prisma.workOrder.findUnique({ where: { id } });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });

    await prisma.workOrder.delete({ where: { id } });
    req.app.get("io")?.emit("workorder:deleted", { id });
    res.status(204).end();
  } catch (e) {
    console.error("deleteWorkOrder:", e);
    res.status(500).json({ error: "Erro ao excluir OS" });
  }
}

export async function uploadImages(req, res) {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });

    const os = await prisma.workOrder.findUnique({ where: { id } });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });
    if (!req.files?.length) return res.status(400).json({ error: "Nenhuma imagem enviada" });

    const dir = path.join(UPLOADS_OS, String(id));
    await fs.mkdir(dir, { recursive: true });

    const created = await Promise.all(req.files.map(async (file) => {
      const filename = `${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
      const outPath  = path.join(dir, filename);

      const info = await sharp(file.buffer)
        .rotate()
        .resize({ width: 1920, height: 1080, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 82 })
        .toFile(outPath);

      return prisma.workOrderImage.create({
        data: { workOrderId: id, filename, originalName: file.originalname, size: info.size, createdById: req.user.id },
        include: { createdBy: { select: { id: true, name: true } } },
      });
    }));

    req.app.get("io")?.emit("workorder:updated", { id });
    discordOsChanged(id);
    res.status(201).json(created.map(fmtImage));
  } catch (e) {
    console.error("uploadImages:", e);
    res.status(500).json({ error: "Erro ao fazer upload das imagens" });
  }
}

export async function deleteImage(req, res) {
  try {
    const osId  = Number(req.params.id);
    const imgId = Number(req.params.imageId);
    if (isNaN(osId) || isNaN(imgId)) return res.status(400).json({ error: "ID inválido" });

    const img = await prisma.workOrderImage.findFirst({ where: { id: imgId, workOrderId: osId } });
    if (!img) return res.status(404).json({ error: "Imagem não encontrada" });

    const filePath = path.join(UPLOADS_OS, String(osId), img.filename);
    await fs.unlink(filePath).catch(() => {});
    await prisma.workOrderImage.delete({ where: { id: imgId } });

    req.app.get("io")?.emit("workorder:updated", { id: osId });
    discordOsChanged(osId);
    res.status(204).end();
  } catch (e) {
    console.error("deleteImage:", e);
    res.status(500).json({ error: "Erro ao excluir imagem" });
  }
}
