import { z } from "zod";
import multer from "multer";
import fs from "fs";
import { prisma } from "../config/prisma.js";
import { avatarUrl } from "../utils/avatarPhoto.js";
import { notifyUsers } from "../utils/notifications.js";
import { createAuditLog } from "./auditController.js";
import { SECTOR_STAFF_ROLE } from "../utils/sector.js";
import {
  statusByKey, initialStatus, isFinalStatus, availableTransitions, validateRequestForm, validateFlow,
} from "../utils/sectorFlow.js";
import { getDefinition } from "../sectors/index.js";
import {
  MAX_FILE_BYTES, MAX_FILES_PER_REQUEST, decodeOriginalName, fileExt, serveInfo,
  saveRequestFile, requestFilePath, deleteRequestFile, deleteRequestFiles,
  saveTypePhoto, deleteTypePhotos,
} from "../utils/sectorFiles.js";

const fire = (promise) => { Promise.resolve(promise).catch((err) => console.error("Erro ao notificar:", err)); };
const todayStr = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date());
// Colunas DATE: o Prisma grava e lê o dia como meia-noite UTC. Fixar o Z na ida e ler em UTC na volta
// evita o dia "andar" (formatar em Manaus recuaria um dia). Timestamps (createdAt...) usam ymd().
const dateOnly = (str) => (str ? new Date(`${str}T00:00:00Z`) : null);
const dayStr = (d) => (d ? d.toISOString().slice(0, 10) : null);
const ymd = (d) => (d ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date(d)) : null);

// ── Acesso ──────────────────────────────────────────────────────────────────────
// Equipe do próprio setor: tudo. ADMIN da GTI: só leitura (supervisão). Demais: apenas as
// solicitações que eles mesmos abriram.
const isSectorStaff = (u, code) => u.role === SECTOR_STAFF_ROLE && u.sector === code;
const isSupervisor  = (u) => u.role === "ADMIN";
const canSeeAll     = (u, code) => isSectorStaff(u, code) || isSupervisor(u);

async function loadSector(req, res) {
  const code = String(req.params.code || "").toUpperCase();
  const sector = await prisma.sector.findUnique({ where: { code } });
  if (!sector || !sector.active) { res.status(404).json({ error: "Módulo não encontrado" }); return null; }
  return sector;
}

const io = (req) => req.app.get("io");
// Sinal mínimo de invalidação (sem conteúdo): o socket é global, então quem escuta refaz a consulta,
// que já aplica as regras de acesso.
const signal = (req, sectorCode, id) => io(req)?.emit("sector:request-updated", { sectorCode, id });

async function staffIds(sectorCode, excludeId = null) {
  const users = await prisma.user.findMany({
    where: { active: true, role: "TECHNICIAN", sector: sectorCode },
    select: { id: true },
  });
  return users.map((u) => u.id).filter((id) => id !== excludeId);
}

const requestHref = (sector, id) => `/setor/${sector.code.toLowerCase()}/solicitacao/${id}`;

// ── Sequência e número ──────────────────────────────────────────────────────────
async function nextSectorSeq(sectorCode) {
  // Mesmo padrão atômico de utils/nextSequence.js: um statement só, LAST_INSERT_ID para ler de volta
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`
      INSERT INTO SectorCounter (sectorCode, \`date\`, \`count\`)
      VALUES (${sectorCode}, CURDATE(), LAST_INSERT_ID(1))
      ON DUPLICATE KEY UPDATE \`count\` = LAST_INSERT_ID(\`count\` + 1)
    `;
    const [{ seq }] = await tx.$queryRaw`SELECT LAST_INSERT_ID() AS seq`;
    return Number(seq);
  });
}

function buildNumber(prefix, seq, date = new Date()) {
  const d = ymd(date).replaceAll("-", "");
  return `${prefix}-${d}-${String(seq).padStart(4, "0")}`;
}

// ── Upload ──────────────────────────────────────────────────────────────────────
const attachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: MAX_FILES_PER_REQUEST },
}).any();

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype)),
}).single("photo");

function runUpload(mw) {
  return (req, res, next) => mw(req, res, (err) => {
    if (!err) return next();
    const tooBig = err.code === "LIMIT_FILE_SIZE";
    res.status(400).json({ error: tooBig ? "Arquivo maior que o permitido (15 MB)" : "Falha no envio dos arquivos" });
  });
}
export const uploadAttachments = runUpload(attachmentUpload);
export const uploadTypePhotoMiddleware = runUpload(photoUpload);

// Valida e normaliza os arquivos recebidos: { kind → [{file, originalName, ext}] }
function groupFiles(files, allowedKinds) {
  const grouped = {};
  for (const file of files ?? []) {
    if (!allowedKinds.includes(file.fieldname)) return { error: `Campo de arquivo inválido: ${file.fieldname}` };
    const originalName = decodeOriginalName(file.originalname);
    const ext = fileExt(originalName);
    if (!ext) return { error: `Tipo de arquivo não permitido: ${originalName}` };
    (grouped[file.fieldname] ??= []).push({ file, originalName, ext });
  }
  return { grouped };
}

async function storeFiles(requestId, grouped, uploadedById) {
  const rows = [];
  try {
    for (const [kind, list] of Object.entries(grouped)) {
      for (const { file, originalName, ext } of list) {
        const filename = await saveRequestFile(requestId, file, originalName, ext);
        rows.push({ requestId, kind, filename, originalName, mime: serveInfo(filename).mime, size: file.size, uploadedById });
      }
    }
  } catch (err) {
    await deleteRequestFiles(requestId);
    throw err;
  }
  if (rows.length) await prisma.sectorRequestFile.createMany({ data: rows });
  return rows.length;
}

// ── Formatação ──────────────────────────────────────────────────────────────────
const userBrief = { select: { id: true, name: true, photo: true } };
const fmtUser = (u) => (u ? { id: u.id, name: u.name, photoUrl: avatarUrl(u.id, u.photo) } : null);

function fmtRequest(r) {
  return {
    id: r.id, number: r.number, sectorCode: r.sectorCode, typeId: r.typeId, typeName: r.typeName,
    typePhoto: r.type?.photo ?? null,
    status: r.status, requesterId: r.requesterId, requesterName: r.requesterName,
    assignedTo: fmtUser(r.assignedTo),
    secretaria: r.formData?.secretaria ?? null, setor: r.formData?.setor ?? null,
    quantity: r.quantity, deliveryDate: dayStr(r.deliveryDate), eventDate: dayStr(r.eventDate),
    createdAt: r.createdAt, updatedAt: r.updatedAt, startedAt: r.startedAt, completedAt: r.completedAt,
  };
}

// ── Módulos e configuração ──────────────────────────────────────────────────────

// GET /sectors — módulos ativos (tela inicial de escolha) e se o usuário atende em algum deles
export async function listSectors(req, res) {
  const sectors = await prisma.sector.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { code: true, name: true, description: true },
  });
  res.json(sectors.map((s) => ({ ...s, isMember: isSectorStaff(req.user, s.code) })));
}

// GET /sectors/:code/config — fluxo, formulário e catálogo. ?all=1 inclui itens inativos (equipe)
export async function getSectorConfig(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const includeInactive = req.query.all === "1" && canSeeAll(req.user, sector.code);
  const types = await prisma.sectorRequestType.findMany({
    where: { sectorCode: sector.code, ...(includeInactive ? {} : { active: true }) },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  res.json({
    code: sector.code, name: sector.name, description: sector.description,
    statuses: sector.statuses, formFields: sector.formFields, settings: sector.settings ?? {},
    types: types.map((t) => ({
      id: t.id, name: t.name, specs: t.specs, photo: t.photo, gallery: t.gallery ?? [],
      requiresQuantity: t.requiresQuantity, active: t.active, sortOrder: t.sortOrder,
    })),
    access: { staff: isSectorStaff(req.user, sector.code), supervisor: isSupervisor(req.user) },
  });
}

// GET /sectors/:code/team — equipe do setor (atribuição de solicitações)
export async function listTeam(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const users = await prisma.user.findMany({
    where: { active: true, role: "TECHNICIAN", sector: sector.code },
    select: { id: true, name: true, photo: true }, orderBy: { name: "asc" },
  });
  res.json(users.map(fmtUser));
}

// ── Catálogo (equipe do setor) ──────────────────────────────────────────────────
const typeSchema = z.object({
  name: z.string().trim().min(2).max(120),
  specs: z.string().trim().max(500).optional().nullable(),
  requiresQuantity: z.boolean().optional(),
  active: z.boolean().optional(),
});

export async function createType(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const parsed = typeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Dados inválidos", details: parsed.error.issues });
  const last = await prisma.sectorRequestType.aggregate({ where: { sectorCode: sector.code }, _max: { sortOrder: true } });
  const type = await prisma.sectorRequestType.create({
    data: {
      sectorCode: sector.code, name: parsed.data.name, specs: parsed.data.specs || null,
      requiresQuantity: parsed.data.requiresQuantity ?? false, active: parsed.data.active ?? true,
      sortOrder: (last._max.sortOrder ?? -1) + 1,
    },
  });
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "SECTOR_TYPE_CREATE",
    targetType: "SectorRequestType", targetId: type.id, details: `${sector.name}: item "${type.name}" criado`,
  });
  res.status(201).json(type);
}

export async function updateType(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const id = Number(req.params.typeId);
  const type = await prisma.sectorRequestType.findFirst({ where: { id, sectorCode: sector.code } });
  if (!type) return res.status(404).json({ error: "Item não encontrado" });
  const parsed = typeSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Dados inválidos", details: parsed.error.issues });
  const data = { ...parsed.data };
  if (data.specs !== undefined) data.specs = data.specs || null;
  const updated = await prisma.sectorRequestType.update({ where: { id }, data });
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "SECTOR_TYPE_UPDATE",
    targetType: "SectorRequestType", targetId: id,
    details: `${sector.name}: item "${type.name}" alterado (${Object.keys(data).join(", ")})`,
  });
  res.json(updated);
}

// Item que já recebeu pedidos só é desativado (o histórico das solicitações continua apontando para ele)
export async function deleteType(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const id = Number(req.params.typeId);
  const type = await prisma.sectorRequestType.findFirst({ where: { id, sectorCode: sector.code } });
  if (!type) return res.status(404).json({ error: "Item não encontrado" });
  const used = await prisma.sectorRequest.count({ where: { typeId: id } });
  if (used > 0) {
    await prisma.sectorRequestType.update({ where: { id }, data: { active: false } });
  } else {
    await prisma.sectorRequestType.delete({ where: { id } });
    await deleteTypePhotos(id);
  }
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "SECTOR_TYPE_DELETE",
    targetType: "SectorRequestType", targetId: id,
    details: `${sector.name}: item "${type.name}" ${used > 0 ? "desativado" : "excluído"}`,
  });
  res.json({ ok: true, deactivated: used > 0 });
}

export async function reorderTypes(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isInteger) : null;
  if (!ids?.length) return res.status(400).json({ error: "Lista de itens inválida" });
  const owned = await prisma.sectorRequestType.count({ where: { sectorCode: sector.code, id: { in: ids } } });
  if (owned !== ids.length) return res.status(400).json({ error: "Itens inválidos para este módulo" });
  await prisma.$transaction(ids.map((id, i) => prisma.sectorRequestType.update({ where: { id }, data: { sortOrder: i } })));
  res.json({ ok: true });
}

export async function uploadTypePhoto(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const id = Number(req.params.typeId);
  const type = await prisma.sectorRequestType.findFirst({ where: { id, sectorCode: sector.code } });
  if (!type) return res.status(404).json({ error: "Item não encontrado" });
  if (!req.file) return res.status(400).json({ error: "Envie uma imagem JPG, PNG ou WebP" });
  const photo = await saveTypePhoto(req.file.buffer, id);
  const updated = await prisma.sectorRequestType.update({ where: { id }, data: { photo, gallery: null } });
  res.json({ photo: updated.photo });
}

export async function deleteTypePhoto(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const id = Number(req.params.typeId);
  const type = await prisma.sectorRequestType.findFirst({ where: { id, sectorCode: sector.code } });
  if (!type) return res.status(404).json({ error: "Item não encontrado" });
  await deleteTypePhotos(id);
  await prisma.sectorRequestType.update({ where: { id }, data: { photo: null, gallery: null } });
  res.json({ ok: true });
}

// ── Solicitações ────────────────────────────────────────────────────────────────

// POST /sectors/:code/requests — multipart: `data` (JSON {typeId, fields}) + arquivos pelo nome do campo
export async function createRequest(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;

  let body;
  try { body = JSON.parse(req.body?.data ?? "{}"); } catch { return res.status(400).json({ error: "Dados inválidos" }); }
  const typeId = Number(body.typeId);
  const type = Number.isInteger(typeId)
    ? await prisma.sectorRequestType.findFirst({ where: { id: typeId, sectorCode: sector.code, active: true } })
    : null;
  if (!type) return res.status(400).json({ error: "Selecione o tipo de material" });

  const fileKeys = sector.formFields.filter((f) => f.type === "files").map((f) => f.key);
  const { grouped, error } = groupFiles(req.files, fileKeys);
  if (error) return res.status(400).json({ error });
  const fileCounts = Object.fromEntries(Object.entries(grouped).map(([k, list]) => [k, list.length]));

  const { errors, formData, columns } = validateRequestForm(sector.formFields, type, body.fields, fileCounts, todayStr());
  if (Object.keys(errors).length > 0) return res.status(400).json({ error: "Corrija os campos destacados", fields: errors });
  if (columns.deliveryDate && columns.eventDate && columns.deliveryDate > columns.eventDate) {
    return res.status(400).json({ error: "A entrega da arte não pode ser depois do evento", fields: { dataEntrega: "Deve ser até a data do evento" } });
  }

  const requester = await prisma.user.findUnique({ where: { id: req.user.id }, select: { id: true, name: true, active: true } });
  if (!requester?.active) return res.status(401).json({ error: "Usuário não encontrado" });

  const initial = initialStatus(sector.statuses);
  const seq = await nextSectorSeq(sector.code);
  const request = await prisma.sectorRequest.create({
    data: {
      number: buildNumber(sector.prefix, seq), sectorCode: sector.code,
      typeId: type.id, typeName: type.name, status: initial.key,
      requesterId: requester.id, requesterName: requester.name,
      formData, quantity: columns.quantity,
      deliveryDate: dateOnly(columns.deliveryDate), eventDate: dateOnly(columns.eventDate),
      history: { create: { toStatus: initial.key, actorId: requester.id } },
    },
  });

  try {
    await storeFiles(request.id, grouped, requester.id);
  } catch (err) {
    console.error("Falha ao gravar anexos da solicitação:", err);
    await prisma.sectorRequest.delete({ where: { id: request.id } });
    return res.status(500).json({ error: "Não foi possível salvar os anexos. Tente novamente." });
  }

  signal(req, sector.code, request.id);
  fire((async () => {
    await notifyUsers(io(req), await staffIds(sector.code, requester.id), {
      type: "new_ticket", title: `Nova solicitação — ${request.number}`,
      body: [type.name, formData.setor, formData.secretaria].filter(Boolean).join(" · "),
      href: requestHref(sector, request.id), tag: request.number,
    });
  })());

  res.status(201).json({ id: request.id, number: request.number, status: request.status });
}

// GET /sectors/:code/requests — equipe/supervisão veem todas; os demais, só as próprias.
// ?scope=mine força "só as minhas" (inclusive para a equipe, quando ela também pede materiais).
export async function listRequests(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const { scope, status, typeId, assignedTo, q, from, to, deadline } = req.query;

  const where = { sectorCode: sector.code };
  if (!canSeeAll(req.user, sector.code) || scope === "mine") where.requesterId = req.user.id;

  if (status) where.status = { in: String(status).split(",") };
  if (typeId) where.typeId = Number(typeId);
  if (assignedTo === "none") where.assignedToId = null;
  else if (assignedTo) where.assignedToId = Number(assignedTo);
  if (from || to) {
    where.createdAt = {
      ...(from ? { gte: new Date(`${from}T00:00:00`) } : {}),
      ...(to ? { lte: new Date(`${to}T23:59:59.999`) } : {}),
    };
  }
  if (deadline === "overdue") {
    const finals = sector.statuses.filter((s) => s.final).map((s) => s.key);
    where.deliveryDate = { lt: dateOnly(todayStr()) };
    where.status = { notIn: finals };
  }
  if (q) {
    const term = String(q).trim();
    where.OR = [
      { number: { contains: term } }, { requesterName: { contains: term } }, { typeName: { contains: term } },
    ];
  }

  const rows = await prisma.sectorRequest.findMany({
    where, orderBy: { createdAt: "desc" }, take: 500,
    include: { assignedTo: userBrief, type: { select: { photo: true } } },
  });
  res.json(rows.map(fmtRequest));
}

async function loadRequestFor(req, res, sector, { forWrite = false } = {}) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) { res.status(400).json({ error: "ID inválido" }); return null; }
  const request = await prisma.sectorRequest.findFirst({ where: { id, sectorCode: sector.code } });
  if (!request) { res.status(404).json({ error: "Solicitação não encontrada" }); return null; }

  const staff = isSectorStaff(req.user, sector.code);
  const owner = request.requesterId === req.user.id;
  const viewable = staff || owner || isSupervisor(req.user);
  // Supervisão (ADMIN GTI) lê, mas não age; o ADMIN que é o próprio solicitante age como solicitante
  if (!viewable || (forWrite && !staff && !owner)) {
    res.status(404).json({ error: "Solicitação não encontrada" });
    return null;
  }
  return { request, staff, owner };
}

// GET /sectors/:code/requests/:id
export async function getRequest(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const access = await loadRequestFor(req, res, sector);
  if (!access) return;
  const { staff, owner } = access;

  const request = await prisma.sectorRequest.findUnique({
    where: { id: access.request.id },
    include: {
      assignedTo: userBrief, requester: { select: { id: true, name: true, photo: true, email: true, telefone: true, department: { select: { name: true } } } },
      type: { select: { photo: true, specs: true, gallery: true } },
      history: { orderBy: { createdAt: "asc" }, include: { actor: userBrief } },
      files: { orderBy: { createdAt: "asc" } },
    },
  });

  const viewerRole = staff ? "staff" : "requester";
  // Dono que também é equipe pode agir nos dois papéis
  const transitions = [
    ...(staff ? availableTransitions(sector.statuses, request.status, "staff") : []),
    ...(owner && !staff ? availableTransitions(sector.statuses, request.status, "requester") : []),
  ];

  res.json({
    ...fmtRequest(request),
    formData: request.formData,
    cancelNote: request.cancelNote,
    type: request.type ? { specs: request.type.specs, gallery: request.type.gallery ?? [] } : null,
    requester: request.requester ? {
      id: request.requester.id, name: request.requester.name, photoUrl: avatarUrl(request.requester.id, request.requester.photo),
      ...(staff || isSupervisor(req.user) ? { email: request.requester.email, telefone: request.requester.telefone, department: request.requester.department?.name ?? null } : {}),
    } : null,
    history: request.history.map((h) => ({
      id: h.id, fromStatus: h.fromStatus, toStatus: h.toStatus, note: h.note, createdAt: h.createdAt, actor: fmtUser(h.actor),
    })),
    files: request.files.map((f) => ({
      id: f.id, kind: f.kind, originalName: f.originalName, mime: f.mime, size: f.size, createdAt: f.createdAt,
      inline: serveInfo(f.filename).inline,
    })),
    transitions: transitions.map(({ to, label, requiresNote, danger }) => ({
      to, label: label ?? statusByKey(sector.statuses, to)?.label, requiresNote: !!requiresNote, danger: !!danger,
      done: !!statusByKey(sector.statuses, to)?.done, final: !!statusByKey(sector.statuses, to)?.final,
    })),
    can: {
      assign: staff, upload: staff || (owner && !isFinalStatus(sector.statuses, request.status)),
      message: staff || owner, viewerRole,
    },
  });
}

// POST /sectors/:code/requests/:id/transition { to, note }
export async function transitionRequest(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const access = await loadRequestFor(req, res, sector, { forWrite: true });
  if (!access) return;
  const { request, staff, owner } = access;

  const to = String(req.body?.to || "");
  const note = String(req.body?.note || "").trim().slice(0, 2000) || null;

  const edges = [
    ...(staff ? availableTransitions(sector.statuses, request.status, "staff") : []),
    ...(owner ? availableTransitions(sector.statuses, request.status, "requester") : []),
  ];
  const edge = edges.find((e) => e.to === to);
  if (!edge) return res.status(400).json({ error: "Transição não permitida a partir do status atual" });
  if (edge.requiresNote && !note) return res.status(400).json({ error: "Informe o motivo/observação" });

  const target = statusByKey(sector.statuses, to);
  const data = { status: to };
  if (!request.startedAt && statusByKey(sector.statuses, request.status)?.initial && !target.final) data.startedAt = new Date();
  if (target.done) data.completedAt = new Date();
  else if (request.completedAt) data.completedAt = null;
  // Encerrado sem entrega (cancelado/recusado...): o motivo fica na solicitação
  if (target.final && !target.done) data.cancelNote = note;
  // Quem da equipe tira o pedido do status inicial assume o trabalho, se ninguém tiver assumido
  if (staff && !request.assignedToId && statusByKey(sector.statuses, request.status)?.initial && !target.final) data.assignedToId = req.user.id;

  const updated = await prisma.sectorRequest.update({
    where: { id: request.id },
    data: { ...data, history: { create: { fromStatus: request.status, toStatus: to, actorId: req.user.id, note } } },
  });

  signal(req, sector.code, request.id);
  const href = requestHref(sector, request.id);
  fire((async () => {
    if (staff) {
      if (request.requesterId && request.requesterId !== req.user.id) {
        await notifyUsers(io(req), [request.requesterId], {
          type: "status", title: `${request.number}: ${target.label}`,
          body: note ? note.slice(0, 200) : request.typeName, href, tag: `sector-${request.id}`,
        });
      }
    } else {
      const ids = request.assignedToId ? [request.assignedToId] : await staffIds(sector.code);
      await notifyUsers(io(req), ids.filter((id) => id !== req.user.id), {
        type: "status", title: `${request.number}: ${target.label}`,
        body: `${request.requesterName}${note ? ` — ${note.slice(0, 160)}` : ""}`, href, tag: `sector-${request.id}`,
      });
    }
  })());

  res.json({ id: updated.id, status: updated.status });
}

// PATCH /sectors/:code/requests/:id/assign { assignedToId | null }
export async function assignRequest(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const access = await loadRequestFor(req, res, sector, { forWrite: true });
  if (!access) return;
  if (!access.staff) return res.status(403).json({ error: "Acesso negado" });

  const raw = req.body?.assignedToId;
  let assignedToId = null;
  if (raw !== null && raw !== undefined && raw !== "") {
    assignedToId = Number(raw);
    const member = await prisma.user.findFirst({
      where: { id: assignedToId, active: true, role: "TECHNICIAN", sector: sector.code }, select: { id: true },
    });
    if (!member) return res.status(400).json({ error: "Responsável inválido para este módulo" });
  }
  await prisma.sectorRequest.update({ where: { id: access.request.id }, data: { assignedToId } });
  signal(req, sector.code, access.request.id);
  if (assignedToId && assignedToId !== req.user.id) {
    fire(notifyUsers(io(req), [assignedToId], {
      type: "assignment", title: `Solicitação atribuída a você — ${access.request.number}`,
      body: access.request.typeName, href: requestHref(sector, access.request.id), tag: `sector-assign-${access.request.id}`,
    }));
  }
  res.json({ ok: true });
}

// ── Mensagens ───────────────────────────────────────────────────────────────────
export async function listMessages(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const access = await loadRequestFor(req, res, sector);
  if (!access) return;
  const rows = await prisma.sectorRequestMessage.findMany({
    where: { requestId: access.request.id }, orderBy: { createdAt: "asc" }, include: { author: userBrief },
  });
  res.json(rows.map((m) => ({ id: m.id, content: m.content, fromRequester: m.fromRequester, createdAt: m.createdAt, author: fmtUser(m.author) })));
}

export async function sendMessage(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const access = await loadRequestFor(req, res, sector, { forWrite: true });
  if (!access) return;
  const content = String(req.body?.content || "").trim();
  if (!content) return res.status(400).json({ error: "Escreva a mensagem" });
  if (content.length > 4000) return res.status(400).json({ error: "Mensagem muito longa (máx. 4000 caracteres)" });

  const { request, staff } = access;
  const msg = await prisma.sectorRequestMessage.create({
    data: { requestId: request.id, authorId: req.user.id, fromRequester: !staff, content },
    include: { author: userBrief },
  });
  signal(req, sector.code, request.id);

  const href = requestHref(sector, request.id);
  const recipients = staff
    ? (request.requesterId ? [request.requesterId] : [])
    : (request.assignedToId ? [request.assignedToId] : await staffIds(sector.code));
  fire(notifyUsers(io(req), recipients.filter((id) => id !== req.user.id), {
    type: "message", title: `Nova mensagem — ${request.number}`, body: content.slice(0, 200),
    href, dedupeKey: `sector-msg-${request.id}`, tag: `sector-msg-${request.id}`,
  }));

  res.status(201).json({ id: msg.id, content: msg.content, fromRequester: msg.fromRequester, createdAt: msg.createdAt, author: fmtUser(msg.author) });
}

// ── Arquivos ────────────────────────────────────────────────────────────────────

// POST /sectors/:code/requests/:id/files — multipart, campo "files" (equipe: arte final = ENTREGA;
// quem pediu: complemento enquanto a solicitação estiver aberta)
export async function addFiles(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const access = await loadRequestFor(req, res, sector, { forWrite: true });
  if (!access) return;
  const { request, staff } = access;
  if (!staff && isFinalStatus(sector.statuses, request.status)) {
    return res.status(400).json({ error: "A solicitação já foi encerrada" });
  }
  const kind = staff ? "ENTREGA" : "COMPLEMENTO";
  const files = (req.files ?? []).map((f) => ({ ...f, fieldname: kind }));
  if (files.length === 0) return res.status(400).json({ error: "Nenhum arquivo enviado" });
  const { grouped, error } = groupFiles(files, [kind]);
  if (error) return res.status(400).json({ error });

  const existing = await prisma.sectorRequestFile.count({ where: { requestId: request.id } });
  if (existing + files.length > MAX_FILES_PER_REQUEST) return res.status(400).json({ error: "Limite de arquivos da solicitação atingido" });

  await storeFiles(request.id, grouped, req.user.id);
  signal(req, sector.code, request.id);

  if (staff && request.requesterId && request.requesterId !== req.user.id) {
    fire(notifyUsers(io(req), [request.requesterId], {
      type: "status", title: `Arquivos enviados — ${request.number}`, body: request.typeName,
      href: requestHref(sector, request.id), tag: `sector-files-${request.id}`,
    }));
  }
  res.status(201).json({ ok: true, added: files.length });
}

async function loadFile(req, res, sector) {
  const access = await loadRequestFor(req, res, sector);
  if (!access) return null;
  const file = await prisma.sectorRequestFile.findFirst({ where: { id: Number(req.params.fileId), requestId: access.request.id } });
  if (!file) { res.status(404).json({ error: "Arquivo não encontrado" }); return null; }
  return { ...access, file };
}

// GET /sectors/:code/requests/:id/files/:fileId
export async function downloadFile(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const found = await loadFile(req, res, sector);
  if (!found) return;
  const { file, request } = found;
  const filePath = requestFilePath(request.id, file.filename);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: "Arquivo não encontrado no servidor" });

  const { mime, inline } = serveInfo(file.filename);
  res.setHeader("Content-Type", mime);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'");
  res.setHeader("Cache-Control", "private, max-age=300");
  res.setHeader("Content-Disposition", `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.originalName)}`);
  fs.createReadStream(filePath).pipe(res);
}

// DELETE /sectors/:code/requests/:id/files/:fileId — equipe; quem pediu só remove o que ele mesmo enviou
export async function removeFile(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const found = await loadFile(req, res, sector);
  if (!found) return;
  const { file, request, staff, owner } = found;
  const mine = file.uploadedById === req.user.id;
  if (!(staff || (owner && mine && !isFinalStatus(sector.statuses, request.status)))) {
    return res.status(403).json({ error: "Acesso negado" });
  }
  await prisma.sectorRequestFile.delete({ where: { id: file.id } });
  await deleteRequestFile(request.id, file.filename);
  signal(req, sector.code, request.id);
  res.json({ ok: true });
}

// ── Calendário e lembretes (equipe/supervisão) ──────────────────────────────────
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// GET /sectors/:code/calendar?from=&to= — prazos de entrega da arte, datas de evento e lembretes do setor
export async function sectorCalendar(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const { from, to } = req.query;
  if (!DATE_RE.test(from || "") || !DATE_RE.test(to || "")) return res.status(400).json({ error: "Parâmetros 'from' e 'to' (YYYY-MM-DD) são obrigatórios" });
  const range = { gte: dateOnly(from), lte: dateOnly(to) };

  const [requests, reminders] = await Promise.all([
    prisma.sectorRequest.findMany({
      where: { sectorCode: sector.code, OR: [{ deliveryDate: range }, { eventDate: range }] },
      include: { assignedTo: userBrief, type: { select: { photo: true } } },
      orderBy: { deliveryDate: "asc" },
    }),
    prisma.calendarReminder.findMany({
      where: { sectorCode: sector.code, date: range }, orderBy: { date: "asc" },
      include: { createdBy: { select: { id: true, name: true } } },
    }),
  ]);
  res.json({
    requests: requests.map(fmtRequest),
    reminders: reminders.map((r) => ({ id: r.id, title: r.title, note: r.note, date: dayStr(r.date), color: r.color, createdBy: r.createdBy })),
  });
}

const reminderSchema = z.object({
  title: z.string().trim().min(1, "Informe um título").max(120),
  note: z.string().trim().max(1000).optional().nullable(),
  date: z.string().regex(DATE_RE, "Data inválida"),
  color: z.string().trim().max(20).optional(),
});

export async function createSectorReminder(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const parsed = reminderSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Dados inválidos" });
  const { title, note, date, color } = parsed.data;
  const reminder = await prisma.calendarReminder.create({
    data: { title, note: note || null, date: dateOnly(date), color: color || undefined, isPublic: false, sectorCode: sector.code, createdById: req.user.id },
  });
  signal(req, sector.code, null);
  res.status(201).json({ id: reminder.id, title: reminder.title, note: reminder.note, date: dayStr(reminder.date), color: reminder.color, createdBy: { id: req.user.id, name: req.user.name } });
}

export async function deleteSectorReminder(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const reminder = await prisma.calendarReminder.findFirst({ where: { id: Number(req.params.reminderId), sectorCode: sector.code } });
  if (!reminder) return res.status(404).json({ error: "Lembrete não encontrado" });
  await prisma.calendarReminder.delete({ where: { id: reminder.id } });
  signal(req, sector.code, null);
  res.json({ ok: true });
}

// ── Relatórios (equipe/supervisão) ──────────────────────────────────────────────
const countBy = (rows, keyFn) => {
  const map = new Map();
  for (const r of rows) { const k = keyFn(r) ?? "—"; map.set(k, (map.get(k) ?? 0) + 1); }
  return [...map.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
};

// GET /sectors/:code/reports?from=&to= — recorte pela data de abertura (createdAt)
export async function sectorReports(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const today = todayStr();
  const to = DATE_RE.test(req.query.to || "") ? req.query.to : today;
  const from = DATE_RE.test(req.query.from || "") ? req.query.from : ymd(new Date(Date.now() - 89 * 86400000));

  const rows = await prisma.sectorRequest.findMany({
    where: { sectorCode: sector.code, createdAt: { gte: new Date(`${from}T00:00:00`), lte: new Date(`${to}T23:59:59.999`) } },
    select: {
      id: true, number: true, status: true, typeName: true, formData: true, quantity: true,
      deliveryDate: true, eventDate: true, createdAt: true, startedAt: true, completedAt: true,
      assignedTo: { select: { id: true, name: true } },
    },
  });

  const finals = new Set(sector.statuses.filter((s) => s.final).map((s) => s.key));
  const doneKeys = new Set(sector.statuses.filter((s) => s.done).map((s) => s.key));
  const active = rows.filter((r) => !finals.has(r.status));
  const done = rows.filter((r) => doneKeys.has(r.status) && r.completedAt);
  const overdue = active.filter((r) => r.deliveryDate && dayStr(r.deliveryDate) < today);

  const leadHours = done.map((r) => (r.completedAt - r.createdAt) / 3600000);
  const avgLeadHours = leadHours.length ? leadHours.reduce((a, b) => a + b, 0) / leadHours.length : null;
  const withDeadline = done.filter((r) => r.deliveryDate);
  const onTime = withDeadline.filter((r) => ymd(r.completedAt) <= dayStr(r.deliveryDate)).length;

  const labelOf = (key) => statusByKey(sector.statuses, key)?.label ?? key;
  const colorOf = (key) => statusByKey(sector.statuses, key)?.color ?? "#94a3b8";

  const upcoming = active
    .filter((r) => r.deliveryDate && dayStr(r.deliveryDate) >= today)
    .sort((a, b) => a.deliveryDate - b.deliveryDate).slice(0, 8)
    .map((r) => ({ id: r.id, number: r.number, typeName: r.typeName, status: r.status, deliveryDate: dayStr(r.deliveryDate) }));

  res.json({
    range: { from, to },
    totals: {
      requested: rows.length, active: active.length, done: done.length,
      closedWithoutDelivery: rows.filter((r) => finals.has(r.status) && !doneKeys.has(r.status)).length,
      overdue: overdue.length,
      avgLeadHours: avgLeadHours === null ? null : Math.round(avgLeadHours * 10) / 10,
      onTimeRate: withDeadline.length ? Math.round((onTime / withDeadline.length) * 100) : null,
      printedUnits: rows.reduce((sum, r) => sum + (r.quantity ?? 0), 0),
    },
    byStatus: countBy(rows, (r) => r.status).map((s) => ({ ...s, label: labelOf(s.key), color: colorOf(s.key) })),
    byType: countBy(rows, (r) => r.typeName),
    bySecretaria: countBy(rows, (r) => r.formData?.secretaria),
    bySetor: countBy(rows, (r) => r.formData?.setor).slice(0, 10),
    byAssignee: countBy(rows, (r) => r.assignedTo?.name ?? "Sem responsável"),
    byMonth: countBy(rows, (r) => ymd(r.createdAt).slice(0, 7)).sort((a, b) => a.key.localeCompare(b.key)),
    upcoming,
  });
}

// ── Fluxo de status (editável pela equipe do setor) ─────────────────────────────

// GET /sectors/:code/flow — fluxo atual, quantos pedidos há em cada status e se há padrão a restaurar
export async function getFlow(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const grouped = await prisma.sectorRequest.groupBy({ by: ["status"], where: { sectorCode: sector.code }, _count: { _all: true } });
  res.json({
    statuses: sector.statuses,
    counts: Object.fromEntries(grouped.map((g) => [g.status, g._count._all])),
    customized: sector.flowCustomized,
    hasDefault: !!getDefinition(sector.code),
  });
}

// Pedidos em status que não existem mais no fluxo novo travariam: a troca só passa se ninguém estiver lá
async function orphanedStatuses(sectorCode, flow) {
  const grouped = await prisma.sectorRequest.groupBy({ by: ["status"], where: { sectorCode }, _count: { _all: true } });
  const keys = new Set(flow.map((s) => s.key));
  return grouped.filter((g) => !keys.has(g.status)).map((g) => ({ key: g.status, count: g._count._all }));
}

async function applyFlow(req, res, sector, flow, customized, action) {
  const orphans = await orphanedStatuses(sector.code, flow);
  if (orphans.length > 0) {
    const label = (k) => sector.statuses.find((s) => s.key === k)?.label ?? k;
    return res.status(409).json({
      error: `Há pedidos em status que seriam removidos: ${orphans.map((o) => `${label(o.key)} (${o.count})`).join(", ")}. Mova esses pedidos para outro status antes.`,
      orphans,
    });
  }
  await prisma.sector.update({ where: { code: sector.code }, data: { statuses: flow, flowCustomized: customized } });
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action, targetType: "Sector", targetId: sector.code,
    details: `${sector.name}: fluxo de status ${customized ? "alterado" : "restaurado ao padrão"} (${flow.length} status)`,
  });
  io(req)?.emit("sector:request-updated", { sectorCode: sector.code, id: null });
  res.json({ ok: true, statuses: flow });
}

// PUT /sectors/:code/flow { statuses }
export async function saveFlow(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const { errors, flow } = validateFlow(req.body?.statuses);
  if (errors.length > 0) return res.status(400).json({ error: errors[0], errors });
  return applyFlow(req, res, sector, flow, true, "SECTOR_FLOW_UPDATE");
}

// POST /sectors/:code/flow/reset — volta ao fluxo padrão do código
export async function resetFlow(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const def = getDefinition(sector.code);
  if (!def) return res.status(404).json({ error: "Este módulo não tem fluxo padrão" });
  const { errors, flow } = validateFlow(def.statuses);
  if (errors.length > 0) return res.status(500).json({ error: "Fluxo padrão inválido", errors });
  return applyFlow(req, res, sector, flow, false, "SECTOR_FLOW_RESET");
}
