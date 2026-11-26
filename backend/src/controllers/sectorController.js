import { z } from "zod";
import multer from "multer";
import fs from "fs";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { avatarUrl } from "../utils/avatarPhoto.js";
import { notifyUsers } from "../utils/notifications.js";
import { discordSectorChanged, discordSectorCreated, discordSectorMessage } from "../utils/discordModules.js";
import { createAuditLog } from "./auditController.js";
import { GTI_SECTOR, sectorAccess, sectorMemberWhere } from "../utils/sector.js";
import { statusByKey, initialStatus, isFinalStatus, availableTransitions, validateFlow } from "../utils/sectorFlow.js";
import { answerText, isFileField, validateFormFields, validateRequestForm, visibleFields } from "../utils/sectorForm.js";
import { approvalLabel, approverIds, buildApprovals, canDecide, currentApproval } from "../utils/sectorApproval.js";
import { getDefinition } from "../sectors/index.js";
import { TEMPLATES, TEMPLATE_KEYS, getTemplate } from "../sectors/templates.js";
import { applyContent, contentFromSector, inheritedSettings, readinessOf } from "../utils/sectorSetup.js";
import { PRIORITIES, PRIORITY_LABEL, STARTER_FLOW, STARTER_FORM, hasFeature, publicSettings, sectorSettings, settingsSchema } from "../utils/sectorSettings.js";
import {
  MAX_FILE_BYTES, MAX_FILES_PER_REQUEST, decodeOriginalName, fileExt, fileFieldAccepts, fileFieldDescription, serveInfo, sniffExt,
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
// Limites de um dia de Manaus (UTC-4 fixo, sem horário de verão) para filtrar timestamps: sem o
// offset o dia seria o do servidor (UTC) e os pedidos das 20h à meia-noite cairiam fora do filtro.
const dayStart = (str) => new Date(`${str}T00:00:00-04:00`);
const dayEnd = (str) => new Date(`${str}T23:59:59.999-04:00`);

// ── Acesso (utils/sector.js → sectorAccess) ─────────────────────────────────────
// Equipe do módulo: tudo. Gestor e ADMIN da GTI: leem todas (o gestor também configura, ver
// routes/sectors.js). Demais: apenas as solicitações que eles mesmos abriram.

async function loadSector(req, res) {
  const code = String(req.params.code || "").toUpperCase();
  const sector = await prisma.sector.findUnique({ where: { code } });
  // Rascunho ou desativado: só a equipe, o gestor e o ADMIN continuam enxergando (para montar ou reativar)
  const hidden = sector && (!sector.active || !sector.published);
  if (!sector || (hidden && !(await sectorAccess(req.user, sector)).canSeeAll)) {
    res.status(404).json({ error: "Módulo não encontrado" });
    return null;
  }
  return sector;
}

const isOpenForRequests = (sector) => sector.active && sector.published;

// Tela/recurso desligado na configuração do módulo (Sector.settings.features)
function featureOff(res, sector, key, label) {
  if (hasFeature(sector, key)) return false;
  res.status(404).json({ error: `${label} está desativado neste módulo` });
  return true;
}

const io = (req) => req.app.get("io");
// Sinal mínimo de invalidação (sem conteúdo): o socket é global, então quem escuta refaz a consulta,
// que já aplica as regras de acesso.
// Também atualiza os avisos da solicitação no Discord (situação, responsável), se houver.
const signal = (req, sectorCode, id) => {
  io(req)?.emit("sector:request-updated", { sectorCode, id });
  discordSectorChanged(sectorCode, id);
};

async function staffIds(sectorCode, excludeId = null) {
  const users = await prisma.user.findMany({ where: sectorMemberWhere(sectorCode), select: { id: true } });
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

// Valida e normaliza os arquivos recebidos: { kind → [{file, originalName, ext}] }. `kinds` = { nome do
// campo → { type, label } }; o tipo do campo (images/documents/files) limita as extensões.
function groupFiles(files, kinds) {
  const grouped = {};
  for (const file of files ?? []) {
    const kind = Object.hasOwn(kinds, file.fieldname) ? kinds[file.fieldname] : null;
    if (!kind) return { error: `Campo de arquivo inválido: ${file.fieldname}` };
    const originalName = decodeOriginalName(file.originalname);
    const declared = fileExt(originalName);
    if (!declared) return { error: `Tipo de arquivo não permitido: ${originalName}` };
    if (!fileFieldAccepts(kind.type, declared)) {
      return { error: `"${kind.label}" aceita só ${fileFieldDescription(kind.type)}: ${originalName}`, field: file.fieldname };
    }
    const ext = sniffExt(file.buffer, declared);
    if (!ext) return { error: `O conteúdo de "${originalName}" não corresponde ao formato do arquivo`, field: file.fieldname };
    (grouped[file.fieldname] ??= []).push({ file, originalName, ext });
  }
  return { grouped };
}

const fileKinds = (fields) => Object.fromEntries(fields.filter(isFileField).map((f) => [f.key, { type: f.type, label: f.label }]));

async function storeFiles(requestId, grouped, uploadedById, messageId = null, commentId = null) {
  const rows = [];
  try {
    for (const [kind, list] of Object.entries(grouped)) {
      for (const { file, originalName, ext } of list) {
        const filename = await saveRequestFile(requestId, file, originalName, ext);
        rows.push({ requestId, kind, filename, originalName, mime: serveInfo(filename).mime, size: file.size, uploadedById, messageId, commentId });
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

// Campos gerais marcados "destacar no painel": aparecem nos cartões, viram filtro e gráfico
const highlightFields = (sector) => (sector.formFields ?? []).filter((f) => f.highlight && !f.archived);

// O que as listas (painel, calendário) trazem de cada solicitação
const listInclude = {
  assignedTo: userBrief, type: { select: { photo: true } },
  tags: { include: { tag: true } }, flags: { where: { resolvedAt: null }, select: { id: true } },
  requester: { select: { department: { select: { name: true } } } },
  // Última movimentação (mudança de status; a abertura também entra no histórico)
  history: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
};
const fmtTag = (t) => ({ id: t.id, label: t.label, color: t.color });

function fmtRequest(r, highlights = []) {
  return {
    id: r.id, number: r.number, sectorCode: r.sectorCode, typeId: r.typeId, typeName: r.typeName,
    categoryId: r.categoryId, categoryName: r.categoryName,
    typePhoto: r.type?.photo ?? null,
    status: r.status, requesterId: r.requesterId, requesterName: r.requesterName,
    // Setor do cadastro de quem pediu
    requesterDept: r.requester?.department?.name ?? null,
    assignedTo: fmtUser(r.assignedTo),
    priority: r.priority, dueAt: r.dueAt, approvalStatus: r.approvalStatus,
    tags: (r.tags ?? []).map((x) => fmtTag(x.tag)),
    openFlags: (r.flags ?? []).filter((f) => !f.resolvedAt).length,
    highlights: highlights.map((f) => ({ key: f.key, label: f.label, value: answerText(f, r.formData?.[f.key]) })),
    quantity: r.quantity, deliveryDate: dayStr(r.deliveryDate), eventDate: dayStr(r.eventDate),
    createdAt: r.createdAt, updatedAt: r.updatedAt, startedAt: r.startedAt, completedAt: r.completedAt,
    // Data e hora da última mudança de status (no detalhe vem o histórico inteiro, do mais antigo ao mais novo)
    movedAt: r.history?.length ? r.history[r.history.length - 1].createdAt : r.createdAt,
  };
}

// Quantas solicitações já responderam cada campo (campo com respostas não muda de tipo e, se
// removido, fica arquivado). `typeId` restringe às solicitações daquela subcategoria.
async function fieldUsage(sectorCode, fields, typeId = null) {
  const usage = {};
  const byType = typeId ? Prisma.sql`AND r.typeId = ${typeId}` : Prisma.empty;
  for (const f of fields ?? []) {
    const rows = isFileField(f)
      ? await prisma.$queryRaw`SELECT COUNT(DISTINCT r.id) AS n FROM SectorRequestFile x JOIN SectorRequest r ON r.id = x.requestId WHERE r.sectorCode = ${sectorCode} AND x.kind = ${f.key} ${byType}`
      : await prisma.$queryRaw`SELECT COUNT(*) AS n FROM SectorRequest r WHERE r.sectorCode = ${sectorCode} AND JSON_CONTAINS_PATH(r.formData, 'one', ${`$.${f.key}`}) ${byType}`;
    usage[f.key] = Number(rows[0].n);
  }
  return usage;
}

// Chaves e campos especiais das subcategorias (não podem repetir nos campos gerais) e vice-versa
const activeSemantics = (fields) => (fields ?? []).filter((f) => f.semantic && !f.archived).map((f) => f.semantic);
async function typeFieldsOf(sectorCode, exceptTypeId = null) {
  const types = await prisma.sectorRequestType.findMany({
    where: { sectorCode, ...(exceptTypeId ? { id: { not: exceptTypeId } } : {}) }, select: { id: true, fields: true },
  });
  return types.flatMap((t) => t.fields ?? []);
}

// ── Módulos e configuração ──────────────────────────────────────────────────────

// GET /sectors — módulos ativos (tela inicial de escolha) e se o usuário atende em algum deles
export async function listSectors(req, res) {
  const sectors = await prisma.sector.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { code: true, name: true, description: true, departmentId: true, settings: true, published: true },
  });
  const out = [];
  for (const { departmentId, settings, ...s } of sectors) {
    const access = await sectorAccess(req.user, { code: s.code, departmentId });
    if (!s.published && !access.canSeeAll) continue;
    const { icon, color, catalogLabel, features } = sectorSettings(settings);
    out.push({ ...s, icon, color, catalogLabel, features, isMember: access.member, canManage: access.manager });
  }
  res.json(out);
}

// ── Administração dos módulos ───────────────────────────────────────────────────
const CODE_RE = /^[A-Z][A-Z0-9_]{1,19}$/;
const PREFIX_RE = /^[A-Z0-9]{2,8}$/;
const upper = (s) => (typeof s === "string" ? s.trim().toUpperCase() : s);

const sectorBaseSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome do módulo").max(80),
  description: z.string().trim().max(300).optional().nullable(),
  settings: settingsSchema.optional(),
});
const sectorAdminSchema = z.object({
  prefix: z.preprocess(upper, z.string().regex(PREFIX_RE, "Prefixo: 2 a 8 letras ou números")),
  departmentId: z.number().int().positive().nullable(),
  active: z.boolean(),
  sortOrder: z.number().int().min(0).max(999),
});
const createSectorSchema = sectorBaseSchema.extend({
  code: z.preprocess(upper, z.string().regex(CODE_RE, "Código: 2 a 20 letras maiúsculas, números ou _, começando por letra")),
  prefix: sectorAdminSchema.shape.prefix,
  departmentId: sectorAdminSchema.shape.departmentId.optional(),
  // Ponto de partida: um modelo pronto ou a cópia de um módulo existente (não os dois)
  template: z.enum(TEMPLATE_KEYS).optional(),
  copyFrom: z.preprocess(upper, z.string().regex(CODE_RE, "Módulo de origem inválido")).optional(),
  memberIds: z.array(z.number().int().positive()).max(30, "No máximo 30 pessoas na equipe inicial").optional(),
});

async function checkDepartment(departmentId) {
  if (departmentId == null) return null;
  const dept = await prisma.department.findFirst({ where: { id: departmentId, active: true }, select: { id: true } });
  return dept ? null : "Departamento inválido ou inativo";
}

async function checkPrefix(prefix, exceptCode = null) {
  const taken = await prisma.sector.findFirst({ where: { prefix, ...(exceptCode ? { code: { not: exceptCode } } : {}) }, select: { name: true } });
  return taken ? `O prefixo ${prefix} já é usado pelo módulo ${taken.name}` : null;
}

const lotadosCount = (code) => prisma.user.count({ where: { active: true, role: "TECHNICIAN", sector: code } });

function mergeSettings(current, patch) {
  const cur = sectorSettings(current);
  return {
    ...cur, ...patch,
    contact: { ...cur.contact, ...(patch.contact ?? {}) },
    features: { ...cur.features, ...(patch.features ?? {}) },
  };
}

// GET /sectors/admin/overview — todos os módulos (inclusive inativos), para Configurações > Módulos
export async function adminOverview(req, res) {
  const sectors = await prisma.sector.findMany({
    orderBy: [{ active: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
    include: { department: { select: { id: true, name: true } }, _count: { select: { members: true } } },
  });
  const out = [];
  for (const s of sectors) {
    const finals = s.statuses.filter((st) => st.final).map((st) => st.key);
    const [open, total] = await Promise.all([
      prisma.sectorRequest.count({ where: { sectorCode: s.code, status: { notIn: finals } } }),
      prisma.sectorRequest.count({ where: { sectorCode: s.code } }),
    ]);
    const { icon, color } = sectorSettings(s.settings);
    const readiness = await readinessOf(s);
    out.push({
      code: s.code, name: s.name, prefix: s.prefix, description: s.description, active: s.active, published: s.published,
      sortOrder: s.sortOrder, icon, color, department: s.department, members: s._count.members, openRequests: open, totalRequests: total,
      readiness: { done: readiness.done, total: readiness.total, ready: readiness.ready },
    });
  }
  res.json(out);
}

// POST /sectors — cria um módulo com um fluxo e um formulário iniciais (ADMIN)
export async function createSector(req, res) {
  const parsed = createSectorSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Dados inválidos" });
  const { code, name, prefix, description, departmentId, settings, template, copyFrom, memberIds = [] } = parsed.data;
  if (code === GTI_SECTOR) return res.status(400).json({ error: "O código GTI é reservado" });
  if (template && copyFrom) return res.status(400).json({ error: "Escolha um modelo ou um módulo para copiar, não os dois" });
  if (await prisma.sector.findUnique({ where: { code }, select: { code: true } })) {
    return res.status(400).json({ error: `Já existe um módulo com o código ${code}` });
  }
  const problem = (await checkPrefix(prefix)) ?? (await checkDepartment(departmentId));
  if (problem) return res.status(400).json({ error: problem });

  // Ponto de partida: módulo copiado, modelo escolhido ou o modelo em branco
  const start = copyFrom ? await contentFromSector(copyFrom) : getTemplate(template ?? "blank");
  if (!start) return res.status(400).json({ error: "Módulo de origem não encontrado" });

  const members = memberIds.length
    ? await prisma.user.findMany({ where: { id: { in: [...new Set(memberIds)] } }, select: { id: true, name: true, active: true, role: true, sector: true } })
    : [];
  if (members.length !== new Set(memberIds).size || members.some((u) => !u.active)) {
    return res.status(400).json({ error: "Há pessoas inválidas ou inativas na equipe" });
  }
  const lotadoElsewhere = members.find((u) => u.role === "TECHNICIAN" && u.sector !== GTI_SECTOR);
  if (lotadoElsewhere) return res.status(400).json({ error: `${lotadoElsewhere.name} é lotado em outro módulo. Altere a lotação em Usuários.` });

  const last = await prisma.sector.aggregate({ _max: { sortOrder: true } });
  await prisma.$transaction(async (tx) => {
    await tx.sector.create({
      data: {
        code, name, prefix, description: description || null, departmentId: departmentId ?? null,
        sortOrder: (last._max.sortOrder ?? 0) + 1, published: false,
        statuses: start.statuses, formFields: [],
        settings: { ...mergeSettings(null, { ...inheritedSettings(start.settings), ...(settings ?? {}) }), formVersion: 2 },
      },
    });
    const formFields = await applyContent(tx, code, start);
    await tx.sector.update({ where: { code }, data: { formFields } });
    if (members.length) await tx.sectorMember.createMany({ data: members.map((u) => ({ sectorCode: code, userId: u.id })) });
  });
  const origin = copyFrom ? `cópia de ${start.sourceName}` : `modelo ${start.name}`;
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "SECTOR_CREATE",
    targetType: "Sector", targetId: code, details: `Módulo ${name} (${code}) criado como rascunho (${origin})`,
  });
  res.status(201).json({ code });
}

// ── Montagem: modelos, verificação, equipe inicial, publicação e ordem ────────────

// GET /sectors/templates — modelos de partida, completos (o assistente pré-visualiza a tela de pedido)
export async function listTemplates(req, res) {
  res.json(TEMPLATES.map((t) => ({
    key: t.key, name: t.name, summary: t.summary, settings: publicSettings(t.settings),
    statuses: t.statuses, formFields: t.formFields, categories: t.categories, tags: t.tags,
  })));
}

// GET /sectors/admin/check?code=&prefix= — disponibilidade enquanto se digita no assistente
export async function checkAvailability(req, res) {
  const code = upper(String(req.query.code ?? ""));
  const prefix = upper(String(req.query.prefix ?? ""));
  const out = {};
  if (code) {
    out.code = !CODE_RE.test(code) ? "Use 2 a 20 letras maiúsculas, números ou _, começando por letra"
      : code === GTI_SECTOR ? "O código GTI é reservado"
        : (await prisma.sector.findUnique({ where: { code }, select: { name: true } })) ? `Já existe um módulo com o código ${code}` : null;
  }
  if (prefix) out.prefix = !PREFIX_RE.test(prefix) ? "Use 2 a 8 letras ou números" : await checkPrefix(prefix);
  res.json(out);
}

// GET /sectors/admin/member-candidates?q= — equipe inicial de um módulo que ainda não existe
export async function newModuleCandidates(req, res) {
  const q = String(req.query.q || "").trim();
  if (q.length < 2) return res.json([]);
  const users = await prisma.user.findMany({
    where: { active: true, name: { contains: q }, NOT: { role: "TECHNICIAN", sector: { not: GTI_SECTOR } } },
    select: { id: true, name: true, photo: true, role: true, department: { select: { name: true } } },
    orderBy: { name: "asc" }, take: 15,
  });
  res.json(users.map((u) => ({ ...fmtUser(u), role: u.role, department: u.department?.name ?? null })));
}

// PATCH /sectors/admin/reorder { codes } — ordem dos módulos no menu e na tela de abrir chamado
export async function reorderSectors(req, res) {
  const codes = Array.isArray(req.body?.codes) ? req.body.codes.map((c) => upper(String(c))) : null;
  const all = await prisma.sector.findMany({ select: { code: true } });
  if (!codes || codes.length !== all.length || new Set(codes).size !== codes.length || !all.every((s) => codes.includes(s.code))) {
    return res.status(400).json({ error: "Envie a lista completa de módulos, sem repetir" });
  }
  await prisma.$transaction(codes.map((code, i) => prisma.sector.update({ where: { code }, data: { sortOrder: i + 1 } })));
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "SECTOR_REORDER",
    targetType: "Sector", targetId: null, details: `Ordem dos módulos: ${codes.join(", ")}`,
  });
  res.json({ ok: true });
}

// POST /sectors/:code/publish — o rascunho passa a aparecer para quem pede (se não houver pendência)
export async function publishSector(req, res) {
  const sector = await prisma.sector.findUnique({ where: { code: req.sectorCode } });
  if (sector.published) return res.status(400).json({ error: "O módulo já está publicado" });
  if (!sector.active) return res.status(400).json({ error: "Reative o módulo antes de publicá-lo" });
  const readiness = await readinessOf(sector);
  if (!readiness.ready) {
    const missing = readiness.items.filter((i) => i.required && !i.done);
    return res.status(400).json({ error: `Antes de publicar: ${missing.map((i) => i.label.toLowerCase()).join("; ")}`, missing: missing.map((i) => i.key) });
  }
  await prisma.sector.update({ where: { code: sector.code }, data: { published: true } });
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "SECTOR_PUBLISH",
    targetType: "Sector", targetId: sector.code, details: `Módulo ${sector.name} publicado`,
  });
  signal(req, sector.code, null);
  res.json({ ok: true });
}

// POST /sectors/:code/unpublish — volta a rascunho. Só antes de o módulo receber o primeiro pedido:
// depois disso, quem pediu precisa continuar acompanhando, e o caminho é desativar (ADMIN).
export async function unpublishSector(req, res) {
  const sector = await prisma.sector.findUnique({ where: { code: req.sectorCode } });
  if (!sector.published) return res.status(400).json({ error: "O módulo já é um rascunho" });
  if (await prisma.sectorRequest.count({ where: { sectorCode: sector.code } })) {
    return res.status(400).json({ error: "O módulo já recebeu solicitações e não pode voltar a rascunho. Para tirá-lo do ar, desative-o." });
  }
  await prisma.sector.update({ where: { code: sector.code }, data: { published: false } });
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "SECTOR_UNPUBLISH",
    targetType: "Sector", targetId: sector.code, details: `Módulo ${sector.name} voltou a rascunho`,
  });
  signal(req, sector.code, null);
  res.json({ ok: true });
}

// DELETE /sectors/:code — exclui de vez um módulo que nunca recebeu solicitação (rascunho criado por
// engano, módulo de teste). Com solicitações, o caminho é desativar: elas carregam histórico, mensagens,
// anexos e entram nos relatórios. Catálogo, formulário, tags e equipe vão junto (cascata no banco);
// lembretes do calendário e o contador de numeração não têm chave estrangeira e são apagados aqui.
export async function deleteSector(req, res) {
  const code = upper(String(req.params.code || ""));
  const sector = await prisma.sector.findUnique({
    where: { code },
    include: { _count: { select: { requests: true, categories: true, types: true, members: true, tags: true } } },
  });
  if (!sector) return res.status(404).json({ error: "Módulo não encontrado" });
  const requests = sector._count.requests;
  if (requests > 0) {
    return res.status(400).json({ error: `Este módulo já recebeu ${requests} solicitaç${requests === 1 ? "ão" : "ões"} e não pode ser excluído. Para tirá-lo do ar, desative-o.` });
  }
  const lotados = await lotadosCount(code);
  if (lotados > 0) {
    return res.status(400).json({ error: `Há ${lotados} técnico(s) lotado(s) neste módulo. Mude a lotação deles em Usuários antes de excluí-lo.` });
  }

  const types = await prisma.sectorRequestType.findMany({ where: { sectorCode: code }, select: { id: true } });
  await prisma.$transaction([
    prisma.calendarReminder.deleteMany({ where: { sectorCode: code } }),
    prisma.sectorCounter.deleteMany({ where: { sectorCode: code } }),
    prisma.sector.delete({ where: { code } }),
  ]);
  // Fotos do catálogo ficam em disco: falha ao apagar um arquivo não desfaz a exclusão
  await Promise.all(types.map((t) => deleteTypePhotos(t.id).catch(() => {})));

  const c = sector._count;
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "SECTOR_DELETE",
    targetType: "Sector", targetId: code,
    details: `Módulo ${sector.name} (${code}) excluído${sector.published ? "" : " (rascunho)"}: ${c.categories} categoria(s), ${c.types} item(ns) do catálogo, ${c.tags} tag(s), ${c.members} pessoa(s) na equipe`,
    metadata: { name: sector.name, prefix: sector.prefix, published: sector.published, counts: { categories: c.categories, types: c.types, tags: c.tags, members: c.members } },
  });
  signal(req, code, null);
  res.json({ ok: true });
}

// GET /sectors/:code/admin — configuração completa para a tela do módulo (gestor), inclusive se inativo
export async function getSectorAdmin(req, res) {
  const sector = await prisma.sector.findUnique({
    where: { code: req.sectorCode }, include: { department: { select: { id: true, name: true } } },
  });
  const totalRequests = await prisma.sectorRequest.count({ where: { sectorCode: sector.code } });
  res.json({
    code: sector.code, name: sector.name, prefix: sector.prefix, description: sector.description,
    active: sector.active, published: sector.published, sortOrder: sector.sortOrder, department: sector.department,
    settings: publicSettings(sector.settings),
    canAdmin: req.user.role === "ADMIN",
    readiness: await readinessOf(sector),
    totalRequests,
  });
}

// PATCH /sectors/:code — o gestor altera nome, descrição e interface; prefixo, departamento, ordem e
// ativação são do ADMIN
export async function updateSector(req, res) {
  const sector = await prisma.sector.findUnique({ where: { code: req.sectorCode } });
  const isAdmin = req.user.role === "ADMIN";
  const adminKeys = Object.keys(sectorAdminSchema.shape).filter((k) => req.body?.[k] !== undefined);
  if (adminKeys.length && !isAdmin) return res.status(403).json({ error: "Somente o administrador altera prefixo, departamento, ordem e ativação do módulo" });

  const parsed = sectorBaseSchema.partial().merge(sectorAdminSchema.partial()).strict().safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Dados inválidos" });
  const { settings, ...data } = parsed.data;
  if (data.description !== undefined) data.description = data.description || null;

  if (data.prefix && data.prefix !== sector.prefix) {
    const problem = await checkPrefix(data.prefix, sector.code);
    if (problem) return res.status(400).json({ error: problem });
  }
  if (data.departmentId !== undefined) {
    const problem = await checkDepartment(data.departmentId);
    if (problem) return res.status(400).json({ error: problem });
  }
  if (data.active === false && sector.active) {
    const lotados = await lotadosCount(sector.code);
    if (lotados > 0) {
      return res.status(400).json({ error: `Há ${lotados} técnico(s) lotado(s) neste módulo. Mude a lotação deles em Usuários antes de desativá-lo.` });
    }
  }
  if (settings) data.settings = mergeSettings(sector.settings, settings);

  await prisma.sector.update({ where: { code: sector.code }, data });
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "SECTOR_UPDATE",
    targetType: "Sector", targetId: sector.code,
    details: `${sector.name}: alterado (${[...Object.keys(data).filter((k) => k !== "settings"), ...Object.keys(settings ?? {})].join(", ")})`,
  });
  signal(req, sector.code, null);
  res.json({ ok: true });
}

// GET /sectors/:code/member-candidates?q= — usuários que podem entrar na equipe
export async function memberCandidates(req, res) {
  const q = String(req.query.q || "").trim();
  if (q.length < 2) return res.json([]);
  const code = req.sectorCode;
  const users = await prisma.user.findMany({
    where: {
      active: true, name: { contains: q },
      sectorMemberships: { none: { sectorCode: code } },
      NOT: { role: "TECHNICIAN", sector: { notIn: [GTI_SECTOR, code] } },
    },
    select: { id: true, name: true, photo: true, role: true, department: { select: { name: true } } },
    orderBy: { name: "asc" }, take: 15,
  });
  res.json(users.map((u) => ({ ...fmtUser(u), role: u.role, department: u.department?.name ?? null })));
}

// GET /sectors/:code/config — fluxo, formulário e catálogo. ?all=1 inclui itens inativos (equipe/gestor)
export async function getSectorConfig(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const access = await sectorAccess(req.user, sector);
  const includeInactive = req.query.all === "1" && access.canSeeAll;
  const [categories, tags, types] = await Promise.all([
    prisma.sectorCategory.findMany({
      where: { sectorCode: sector.code, ...(includeInactive ? {} : { active: true }) },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    }),
    prisma.sectorTag.findMany({
      where: { sectorCode: sector.code, ...(includeInactive ? {} : { active: true }) },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    }),
    prisma.sectorRequestType.findMany({
      // Subcategoria de categoria desativada também some para quem abre solicitação
      where: { sectorCode: sector.code, ...(includeInactive ? {} : { active: true, category: { active: true } }) },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);
  res.json({
    code: sector.code, name: sector.name, prefix: sector.prefix, description: sector.description,
    statuses: sector.statuses, formFields: sector.formFields, settings: publicSettings(sector.settings),
    categories: categories.map((c) => ({ id: c.id, name: c.name, description: c.description, active: c.active, sortOrder: c.sortOrder })),
    types: types.map((t) => ({
      id: t.id, categoryId: t.categoryId, name: t.name, specs: t.specs, instructions: t.instructions,
      fields: t.fields ?? [], photo: t.photo, gallery: t.gallery ?? [], active: t.active, sortOrder: t.sortOrder,
      slaHours: t.slaHours, priority: t.priority, defaultAssigneeId: t.defaultAssigneeId,
      requiresApproval: t.requiresApproval, dualApproval: t.dualApproval,
    })),
    // Tags são da equipe (quem só pede não as vê)
    tags: access.canSeeAll ? tags.map((t) => ({ ...fmtTag(t), active: t.active })) : [],
    access: { staff: access.member, manager: access.manager, supervisor: access.canSeeAll && !access.member },
  });
}

// GET /sectors/:code/team — equipe do setor (atribuição de solicitações)
export async function listTeam(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const users = await prisma.user.findMany({
    where: sectorMemberWhere(sector.code),
    select: { id: true, name: true, photo: true }, orderBy: { name: "asc" },
  });
  res.json(users.map(fmtUser));
}

// ── Equipe (tag de técnico do módulo) ────────────────────────────────────────────
// Quem é LOTADO no módulo (User.sector) é sempre membro: para tirá-lo da equipe, troca-se a lotação
// em Usuários. Os demais (ex.: técnico da GTI que também atende o módulo) entram e saem por aqui.

// GET /sectors/:code/members
export async function listMembers(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const rows = await prisma.sectorMember.findMany({
    where: { sectorCode: sector.code },
    include: { user: { select: { id: true, name: true, photo: true, role: true, sector: true, active: true, department: { select: { name: true } } } } },
    orderBy: { user: { name: "asc" } },
  });
  res.json(rows.map(({ user: u, createdAt }) => ({
    ...fmtUser(u), role: u.role, active: u.active, department: u.department?.name ?? null,
    lotado: u.sector === sector.code, since: createdAt,
  })));
}

// POST /sectors/:code/members { userId }
export async function addMember(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const userId = Number(req.body?.userId);
  const user = Number.isInteger(userId)
    ? await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, active: true, role: true, sector: true } })
    : null;
  if (!user?.active) return res.status(400).json({ error: "Usuário inválido ou inativo" });
  // Lotado em OUTRO módulo não enxerga nada fora dele — juntá-lo a este não teria como funcionar no menu
  if (user.role === "TECHNICIAN" && user.sector !== GTI_SECTOR && user.sector !== sector.code) {
    return res.status(400).json({ error: "Este técnico é lotado em outro módulo. Altere a lotação dele em Usuários." });
  }
  await prisma.sectorMember.upsert({
    where: { sectorCode_userId: { sectorCode: sector.code, userId } },
    create: { sectorCode: sector.code, userId }, update: {},
  });
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "SECTOR_MEMBER_ADD",
    targetType: "Sector", targetId: sector.code, details: `${sector.name}: ${user.name} entrou na equipe`,
  });
  res.status(201).json({ ok: true });
}

// DELETE /sectors/:code/members/:userId
export async function removeMember(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const userId = Number(req.params.userId);
  const member = await prisma.sectorMember.findUnique({
    where: { sectorCode_userId: { sectorCode: sector.code, userId } },
    include: { user: { select: { name: true, role: true, sector: true } } },
  });
  if (!member) return res.status(404).json({ error: "Membro não encontrado" });
  if (member.user.role === "TECHNICIAN" && member.user.sector === sector.code) {
    return res.status(400).json({ error: "Técnico lotado neste módulo: para tirá-lo da equipe, altere a lotação dele em Usuários." });
  }
  await prisma.sectorMember.delete({ where: { id: member.id } });
  // Pedidos em aberto com ele como responsável voltam para "sem responsável"; os encerrados mantêm
  // o nome, que alimenta os relatórios por responsável
  const finals = sector.statuses.filter((s) => s.final).map((s) => s.key);
  await prisma.sectorRequest.updateMany({
    where: { sectorCode: sector.code, assignedToId: userId, status: { notIn: finals } }, data: { assignedToId: null },
  });
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "SECTOR_MEMBER_REMOVE",
    targetType: "Sector", targetId: sector.code, details: `${sector.name}: ${member.user.name} saiu da equipe`,
  });
  signal(req, sector.code, null);
  res.json({ ok: true });
}

// ── Catálogo: categorias (gestor) ───────────────────────────────────────────────
const categorySchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da categoria").max(80),
  description: z.string().trim().max(300).optional().nullable(),
  active: z.boolean().optional(),
});

const audit = (req, action, targetType, targetId, details) =>
  createAuditLog(prisma, { actorId: req.user.id, actorName: req.user.name, action, targetType, targetId, details });

export async function createCategory(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const parsed = categorySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Dados inválidos" });
  const last = await prisma.sectorCategory.aggregate({ where: { sectorCode: sector.code }, _max: { sortOrder: true } });
  const category = await prisma.sectorCategory.create({
    data: {
      sectorCode: sector.code, name: parsed.data.name, description: parsed.data.description || null,
      active: parsed.data.active ?? true, sortOrder: (last._max.sortOrder ?? -1) + 1,
    },
  });
  await audit(req, "SECTOR_CATEGORY_CREATE", "SectorCategory", category.id, `${sector.name}: categoria "${category.name}" criada`);
  res.status(201).json(category);
}

export async function updateCategory(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const id = Number(req.params.categoryId);
  const category = await prisma.sectorCategory.findFirst({ where: { id, sectorCode: sector.code } });
  if (!category) return res.status(404).json({ error: "Categoria não encontrada" });
  const parsed = categorySchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Dados inválidos" });
  const data = { ...parsed.data };
  if (data.description !== undefined) data.description = data.description || null;
  const updated = await prisma.sectorCategory.update({ where: { id }, data });
  await audit(req, "SECTOR_CATEGORY_UPDATE", "SectorCategory", id, `${sector.name}: categoria "${category.name}" alterada (${Object.keys(data).join(", ")})`);
  signal(req, sector.code, null);
  res.json(updated);
}

// Categoria com subcategorias não sai (mova ou exclua as subcategorias antes); a que já nomeou
// solicitações é só desativada
export async function deleteCategory(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const id = Number(req.params.categoryId);
  const category = await prisma.sectorCategory.findFirst({ where: { id, sectorCode: sector.code }, include: { _count: { select: { types: true, requests: true } } } });
  if (!category) return res.status(404).json({ error: "Categoria não encontrada" });
  if (category._count.types > 0) return res.status(400).json({ error: "A categoria ainda tem subcategorias. Mova-as para outra categoria ou exclua-as antes." });
  const used = category._count.requests > 0;
  if (used) await prisma.sectorCategory.update({ where: { id }, data: { active: false } });
  else await prisma.sectorCategory.delete({ where: { id } });
  await audit(req, "SECTOR_CATEGORY_DELETE", "SectorCategory", id, `${sector.name}: categoria "${category.name}" ${used ? "desativada" : "excluída"}`);
  res.json({ ok: true, deactivated: used });
}

export async function reorderCategories(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isInteger) : null;
  if (!ids?.length) return res.status(400).json({ error: "Lista de categorias inválida" });
  const owned = await prisma.sectorCategory.count({ where: { sectorCode: sector.code, id: { in: ids } } });
  if (owned !== ids.length) return res.status(400).json({ error: "Categorias inválidas para este módulo" });
  await prisma.$transaction(ids.map((id, i) => prisma.sectorCategory.update({ where: { id }, data: { sortOrder: i } })));
  res.json({ ok: true });
}

// ── Catálogo: subcategorias (gestor) ────────────────────────────────────────────
const typeSchema = z.object({
  categoryId: z.number().int().positive(),
  name: z.string().trim().min(2, "Informe o nome").max(120),
  specs: z.string().trim().max(500).optional().nullable(),
  instructions: z.string().trim().max(2000).optional().nullable(),
  fields: z.array(z.any()).max(60).optional(),
  active: z.boolean().optional(),
  slaHours: z.number().int().min(1, "SLA mínimo de 1 hora").max(8760, "SLA máximo de 1 ano").nullable().optional(),
  priority: z.enum(PRIORITIES).optional(),
  defaultAssigneeId: z.number().int().positive().nullable().optional(),
  requiresApproval: z.boolean().optional(),
  dualApproval: z.boolean().optional(),
  // Legado (formulário v1): aceito e ignorado na tela, a condição agora fica nos campos
  requiresQuantity: z.boolean().optional(),
});

// Categoria do módulo e responsável padrão da equipe
async function checkCategory(sector, categoryId) {
  const category = await prisma.sectorCategory.findFirst({ where: { id: categoryId, sectorCode: sector.code }, select: { id: true } });
  return category ? null : "Categoria inválida para este módulo";
}
async function checkAssignee(sector, userId) {
  if (userId == null) return null;
  const member = await prisma.user.findFirst({ where: { id: userId, ...sectorMemberWhere(sector.code) }, select: { id: true } });
  return member ? null : "O responsável padrão precisa ser da equipe do módulo";
}

// Campos próprios da subcategoria: as chaves e os campos especiais não podem repetir os dos campos gerais
async function checkTypeFields(sector, input, type = null) {
  const general = sector.formFields ?? [];
  const previous = type?.fields ?? [];
  return validateFormFields(input, {
    previous,
    usage: type ? await fieldUsage(sector.code, previous, type.id) : {},
    typeIds: null,
    reservedKeys: new Set(general.map((f) => f.key)),
    takenSemantic: activeSemantics(general),
    allowHighlight: false,
  });
}

export async function createType(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const parsed = typeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Dados inválidos" });
  const problem = (await checkCategory(sector, parsed.data.categoryId)) ?? (await checkAssignee(sector, parsed.data.defaultAssigneeId));
  if (problem) return res.status(400).json({ error: problem });
  let fields;
  if (parsed.data.fields) {
    const result = await checkTypeFields(sector, parsed.data.fields);
    if (result.errors.length) return res.status(400).json({ error: result.errors[0], errors: result.errors });
    fields = result.fields;
  }
  const last = await prisma.sectorRequestType.aggregate({ where: { sectorCode: sector.code }, _max: { sortOrder: true } });
  const type = await prisma.sectorRequestType.create({
    data: {
      sectorCode: sector.code, categoryId: parsed.data.categoryId, name: parsed.data.name,
      specs: parsed.data.specs || null, instructions: parsed.data.instructions || null, fields,
      requiresQuantity: parsed.data.requiresQuantity ?? false, active: parsed.data.active ?? true,
      slaHours: parsed.data.slaHours ?? null, priority: parsed.data.priority ?? "MEDIUM", defaultAssigneeId: parsed.data.defaultAssigneeId ?? null,
      // Dupla pressupõe a simples
      requiresApproval: !!parsed.data.requiresApproval, dualApproval: !!(parsed.data.requiresApproval && parsed.data.dualApproval),
      sortOrder: (last._max.sortOrder ?? -1) + 1,
    },
  });
  await audit(req, "SECTOR_TYPE_CREATE", "SectorRequestType", type.id, `${sector.name}: subcategoria "${type.name}" criada`);
  res.status(201).json(type);
}

export async function updateType(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const id = Number(req.params.typeId);
  const type = await prisma.sectorRequestType.findFirst({ where: { id, sectorCode: sector.code } });
  if (!type) return res.status(404).json({ error: "Item não encontrado" });
  const parsed = typeSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Dados inválidos" });
  const data = { ...parsed.data };
  if (data.specs !== undefined) data.specs = data.specs || null;
  if (data.instructions !== undefined) data.instructions = data.instructions || null;
  if (data.categoryId !== undefined) {
    const problem = await checkCategory(sector, data.categoryId);
    if (problem) return res.status(400).json({ error: problem });
  }
  if (data.defaultAssigneeId !== undefined) {
    const problem = await checkAssignee(sector, data.defaultAssigneeId);
    if (problem) return res.status(400).json({ error: problem });
  }
  // Dupla pressupõe a simples
  if (data.requiresApproval === false) data.dualApproval = false;
  if (data.dualApproval === true && !(data.requiresApproval ?? type.requiresApproval)) data.requiresApproval = true;
  let archived = [];
  if (data.fields !== undefined) {
    const result = await checkTypeFields(sector, data.fields, type);
    if (result.errors.length) return res.status(400).json({ error: result.errors[0], errors: result.errors });
    data.fields = result.fields;
    archived = result.archived;
  }
  const updated = await prisma.sectorRequestType.update({ where: { id }, data });
  await audit(req, "SECTOR_TYPE_UPDATE", "SectorRequestType", id, `${sector.name}: subcategoria "${type.name}" alterada (${Object.keys(data).join(", ")})`);
  signal(req, sector.code, null);
  res.json({ ...updated, archived });
}

// Subcategoria que já recebeu pedidos só é desativada (o histórico continua apontando para ela). Excluída
// de vez, sai também das condições "mostrar só para" dos campos gerais; campo que só valia para ela é
// arquivado (sem condição ele passaria a aparecer para todas).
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
    const fields = (sector.formFields ?? []).map((f) => {
      if (!f.showWhen?.typeIds?.includes(id)) return f;
      const typeIds = f.showWhen.typeIds.filter((x) => x !== id);
      return typeIds.length ? { ...f, showWhen: { ...f.showWhen, typeIds } } : { ...f, archived: true, highlight: undefined, semantic: undefined };
    });
    await prisma.sector.update({ where: { code: sector.code }, data: { formFields: JSON.parse(JSON.stringify(fields)) } });
  }
  await audit(req, "SECTOR_TYPE_DELETE", "SectorRequestType", id, `${sector.name}: subcategoria "${type.name}" ${used > 0 ? "desativada" : "excluída"}`);
  res.json({ ok: true, deactivated: used > 0 });
}

// GET /sectors/:code/types/:typeId/usage — quantas solicitações desta subcategoria responderam cada campo próprio
export async function getTypeUsage(req, res) {
  const type = await prisma.sectorRequestType.findFirst({ where: { id: Number(req.params.typeId), sectorCode: req.sectorCode } });
  if (!type) return res.status(404).json({ error: "Item não encontrado" });
  res.json({ usage: await fieldUsage(req.sectorCode, type.fields ?? [], type.id) });
}

// ── Formulário geral (gestor) ───────────────────────────────────────────────────

// GET /sectors/:code/form — campos gerais e quantas solicitações já responderam cada um
export async function getForm(req, res) {
  const sector = await prisma.sector.findUnique({ where: { code: req.sectorCode } });
  const fields = sector.formFields ?? [];
  res.json({ fields, usage: await fieldUsage(sector.code, fields) });
}

// PUT /sectors/:code/form { fields }
export async function saveForm(req, res) {
  const sector = await prisma.sector.findUnique({ where: { code: req.sectorCode } });
  const [types, typeFields] = await Promise.all([
    prisma.sectorRequestType.findMany({ where: { sectorCode: sector.code }, select: { id: true } }),
    typeFieldsOf(sector.code),
  ]);
  const previous = sector.formFields ?? [];
  const result = validateFormFields(req.body?.fields, {
    previous,
    usage: await fieldUsage(sector.code, previous),
    typeIds: new Set(types.map((t) => t.id)),
    reservedKeys: new Set(typeFields.map((f) => f.key)),
    takenSemantic: activeSemantics(typeFields),
    allowHighlight: true,
  });
  if (result.errors.length) return res.status(400).json({ error: result.errors[0], errors: result.errors });
  await prisma.sector.update({ where: { code: sector.code }, data: { formFields: result.fields } });
  await audit(req, "SECTOR_FORM_UPDATE", "Sector", sector.code, `${sector.name}: formulário alterado (${result.fields.filter((f) => !f.archived).length} campos${result.archived.length ? `; arquivados: ${result.archived.join(", ")}` : ""})`);
  signal(req, sector.code, null);
  res.json({ fields: result.fields, archived: result.archived });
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
  if (!isOpenForRequests(sector)) {
    return res.status(400).json({ error: sector.published ? "Este módulo está desativado e não recebe solicitações." : "Este módulo ainda é um rascunho: publique-o para receber solicitações." });
  }

  let body;
  try { body = JSON.parse(req.body?.data ?? "{}"); } catch { return res.status(400).json({ error: "Dados inválidos" }); }
  const typeId = Number(body.typeId);
  const type = Number.isInteger(typeId)
    ? await prisma.sectorRequestType.findFirst({
      where: { id: typeId, sectorCode: sector.code, active: true, category: { active: true } }, include: { category: true },
    })
    : null;
  if (!type) return res.status(400).json({ error: `Selecione o ${sectorSettings(sector.settings).itemLabel}` });

  // Campos que valem para esta subcategoria e estas respostas (condições "mostrar se...")
  const fields = visibleFields(sector.formFields, type, body.fields);
  const { grouped, error, field: badField } = groupFiles(req.files, fileKinds(fields));
  if (error) return res.status(400).json({ error, ...(badField ? { fields: { [badField]: error } } : {}) });
  const fileCounts = Object.fromEntries(Object.entries(grouped).map(([k, list]) => [k, list.length]));

  const { errors, formData, columns } = validateRequestForm(fields, body.fields, fileCounts, todayStr());
  if (Object.keys(errors).length > 0) return res.status(400).json({ error: "Corrija os campos destacados", fields: errors });
  if (columns.deliveryDate && columns.eventDate && columns.deliveryDate > columns.eventDate) {
    const deadline = fields.find((f) => f.semantic === "deliveryDate");
    const event = fields.find((f) => f.semantic === "eventDate");
    return res.status(400).json({
      error: `"${deadline.label}" não pode ser depois de "${event.label}"`,
      fields: { [deadline.key]: `Deve ser até ${event.label.toLowerCase()}` },
    });
  }

  const requester = await prisma.user.findUnique({ where: { id: req.user.id }, select: { id: true, name: true, active: true, departmentId: true } });
  if (!requester?.active) return res.status(401).json({ error: "Usuário não encontrado" });
  const { approvalStatus, approvals } = await buildApprovals(sector, type, { ...req.user, ...requester });

  // Responsável padrão da subcategoria só vale se ainda for da equipe
  const assignee = type.defaultAssigneeId
    ? await prisma.user.findFirst({ where: { id: type.defaultAssigneeId, ...sectorMemberWhere(sector.code) }, select: { id: true } })
    : null;

  const initial = initialStatus(sector.statuses);
  const seq = await nextSectorSeq(sector.code);
  const request = await prisma.sectorRequest.create({
    data: {
      number: buildNumber(sector.prefix, seq), sectorCode: sector.code,
      typeId: type.id, typeName: type.name, categoryId: type.categoryId, categoryName: type.category?.name ?? null, status: initial.key,
      requesterId: requester.id, requesterName: requester.name, assignedToId: assignee?.id ?? null,
      priority: type.priority ?? "MEDIUM", dueAt: type.slaHours ? new Date(Date.now() + type.slaHours * 3600000) : null,
      formData, quantity: columns.quantity,
      deliveryDate: dateOnly(columns.deliveryDate), eventDate: dateOnly(columns.eventDate),
      history: { create: { toStatus: initial.key, actorId: requester.id } },
      approvalStatus, approvals: approvals.length ? { create: approvals } : undefined,
    },
    include: { approvals: true },
  });

  try {
    await storeFiles(request.id, grouped, requester.id);
  } catch (err) {
    console.error("Falha ao gravar anexos da solicitação:", err);
    await prisma.sectorRequest.delete({ where: { id: request.id } });
    return res.status(500).json({ error: "Não foi possível salvar os anexos. Tente novamente." });
  }

  signal(req, sector.code, request.id);
  // Com aprovação pendente, quem é avisado agora é o aprovador; a equipe só quando aprovar
  fire(approvalStatus === "PENDING"
    ? notifyApprovers(req, sector, request, currentApproval(request.approvals))
    : notifyNewRequest(req, sector, request));

  res.status(201).json({ id: request.id, number: request.number, status: request.status, approvalStatus });
}

const requestBody = (sector, r) => [r.typeName, ...highlightFields(sector).map((f) => answerText(f, r.formData?.[f.key]))].filter(Boolean).join(" · ");

// Equipe: nova solicitação (para o responsável já definido, "atribuída a você")
async function notifyNewRequest(req, sector, request) {
  const body = requestBody(sector, request);
  const href = requestHref(sector, request.id);
  const others = (await staffIds(sector.code, request.requesterId)).filter((id) => id !== request.assignedToId);
  discordSectorCreated(sector.code, request.id);
  await notifyUsers(io(req), others, { type: "new_ticket", title: `Nova solicitação — ${request.number}`, body, href, tag: request.number });
  if (request.assignedToId && request.assignedToId !== request.requesterId) {
    await notifyUsers(io(req), [request.assignedToId], { type: "assignment", title: `Solicitação atribuída a você — ${request.number}`, body, href, tag: request.number });
  }
}

async function notifyApprovers(req, sector, request, approval) {
  if (!approval) return;
  const ids = (await approverIds(sector, approval)).filter((id) => id !== request.requesterId);
  await notifyUsers(io(req), ids, {
    type: "approval", title: `Aprovação pendente — ${request.number}`,
    body: `${request.requesterName} · ${requestBody(sector, request)}`, href: requestHref(sector, request.id), tag: `sector-approval-${request.id}`,
  });
}

// GET /sectors/:code/requests — equipe/supervisão veem todas; os demais, só as próprias.
// ?scope=mine força "só as minhas" (inclusive para a equipe, quando ela também pede materiais).
export async function listRequests(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const { scope, status, typeId, categoryId, assignedTo, q, from, to, deadline } = req.query;

  const where = { sectorCode: sector.code };
  const { canSeeAll } = await sectorAccess(req.user, sector);
  if (!canSeeAll || scope === "mine") where.requesterId = req.user.id;

  if (status) where.status = { in: String(status).split(",") };
  if (typeId) where.typeId = Number(typeId);
  if (categoryId) where.categoryId = Number(categoryId);
  if (assignedTo === "none") where.assignedToId = null;
  else if (assignedTo) where.assignedToId = Number(assignedTo);
  if (from || to) {
    where.createdAt = {
      ...(from ? { gte: dayStart(from) } : {}),
      ...(to ? { lte: dayEnd(to) } : {}),
    };
  }
  const finals = sector.statuses.filter((s) => s.final).map((s) => s.key);
  if (deadline === "overdue") {
    where.deliveryDate = { lt: dateOnly(todayStr()) };
    where.status = { notIn: finals };
  }
  if (req.query.sla === "overdue") {
    where.dueAt = { lt: new Date() };
    where.status = { notIn: finals };
  }
  if (req.query.tagId) where.tags = { some: { tagId: Number(req.query.tagId) } };
  if (PRIORITIES.includes(req.query.priority)) where.priority = req.query.priority;
  if (req.query.approval === "pending") where.approvalStatus = "PENDING";
  if (q) {
    const term = String(q).trim();
    where.OR = [
      { number: { contains: term } }, { requesterName: { contains: term } }, { typeName: { contains: term } },
      { requester: { department: { name: { contains: term } } } },
    ];
  }

  const rows = await prisma.sectorRequest.findMany({
    where, orderBy: { createdAt: "desc" }, take: 500,
    include: listInclude,
  });
  const hl = highlightFields(sector);
  // Tags e pendências são da equipe: quem só pediu não as vê
  res.json(rows.map((r) => (canSeeAll ? fmtRequest(r, hl) : { ...fmtRequest(r, hl), tags: [], openFlags: 0 })));
}

// GET /sectors/requests/mine — o que o usuário pediu a todos os módulos (o perfil junta com os
// chamados da GTI). Vale para qualquer função: o ADMIN e a equipe de um módulo também pedem aos outros.
export async function listMyRequestsAllSectors(req, res) {
  const rows = await prisma.sectorRequest.findMany({
    where: { requesterId: req.user.id }, orderBy: { createdAt: "desc" }, take: 300,
    include: { type: { select: { photo: true } }, sector: { select: { code: true, name: true, statuses: true, settings: true } } },
  });
  res.json(rows.map((r) => {
    const { icon, color } = sectorSettings(r.sector.settings);
    const st = statusByKey(r.sector.statuses, r.status);
    return {
      id: r.id, number: r.number, typeName: r.typeName, categoryName: r.categoryName, typePhoto: r.type?.photo ?? null,
      approvalStatus: r.approvalStatus, deliveryDate: dayStr(r.deliveryDate),
      createdAt: r.createdAt, completedAt: r.completedAt,
      sector: { code: r.sector.code, name: r.sector.name, icon, color },
      status: { key: r.status, label: st?.label ?? r.status, color: st?.color ?? null, final: !!st?.final, done: !!st?.done },
    };
  }));
}

async function loadRequestFor(req, res, sector, { forWrite = false } = {}) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) { res.status(400).json({ error: "ID inválido" }); return null; }
  const request = await prisma.sectorRequest.findFirst({ where: { id, sectorCode: sector.code } });
  if (!request) { res.status(404).json({ error: "Solicitação não encontrada" }); return null; }

  const { member: staff, canSeeAll, manager } = await sectorAccess(req.user, sector);
  const owner = request.requesterId === req.user.id;
  // Chefe que aprova (ou aprovou) também abre a solicitação, só para ler e decidir
  let approver = false;
  if (!canSeeAll && !owner && request.approvalStatus !== "NOT_REQUIRED") {
    const approvals = await prisma.sectorRequestApproval.findMany({ where: { requestId: request.id } });
    approver = approvals.some((a) => a.decidedById === req.user.id) || await canDecide(req.user, sector, currentApproval(approvals));
  }
  const viewable = canSeeAll || owner || (approver && !forWrite);
  // Supervisão (gestor/ADMIN GTI fora da equipe) lê, mas não age; quem é o próprio solicitante age como solicitante
  if (!viewable || (forWrite && !staff && !owner)) {
    res.status(404).json({ error: "Solicitação não encontrada" });
    return null;
  }
  return { request, staff, owner, canSeeAll, manager };
}

// GET /sectors/:code/requests/:id
export async function getRequest(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const access = await loadRequestFor(req, res, sector);
  if (!access) return;
  const { staff, owner, canSeeAll, manager } = access;

  const request = await prisma.sectorRequest.findUnique({
    where: { id: access.request.id },
    include: {
      assignedTo: userBrief, requester: { select: { id: true, name: true, photo: true, email: true, telefone: true, department: { select: { name: true } } } },
      type: { select: { photo: true, specs: true, gallery: true, fields: true } },
      history: { orderBy: { createdAt: "asc" }, include: { actor: userBrief } },
      files: { orderBy: { createdAt: "asc" } },
      tags: { include: { tag: true } },
      flags: { orderBy: { createdAt: "asc" }, include: { createdBy: userBrief, resolvedBy: userBrief } },
      approvals: { orderBy: { stage: "asc" }, include: { department: { select: { name: true } }, decidedBy: userBrief } },
    },
  });

  const viewerRole = staff ? "staff" : "requester";
  // Tags e pendências são da equipe: quem só pediu não as vê
  const internal = canSeeAll ? {
    flags: request.flags.map((f) => ({
      id: f.id, label: f.label, createdAt: f.createdAt, createdBy: fmtUser(f.createdBy),
      resolvedAt: f.resolvedAt, resolvedBy: fmtUser(f.resolvedBy),
    })),
  } : { tags: [], openFlags: 0, flags: [] };
  const transitions = allowedEdges(sector, request, { staff, owner: owner && !staff });
  const pendingApproval = currentApproval(request.approvals);

  res.json({
    ...fmtRequest(request, highlightFields(sector)),
    ...internal,
    formData: request.formData,
    cancelNote: request.cancelNote,
    type: request.type ? { specs: request.type.specs, gallery: request.type.gallery ?? [], fields: request.type.fields ?? [] } : null,
    requester: request.requester ? {
      id: request.requester.id, name: request.requester.name, photoUrl: avatarUrl(request.requester.id, request.requester.photo),
      ...(canSeeAll ? { email: request.requester.email, telefone: request.requester.telefone, department: request.requester.department?.name ?? null } : {}),
    } : null,
    history: request.history.map((h) => ({
      id: h.id, fromStatus: h.fromStatus, toStatus: h.toStatus, note: h.note, createdAt: h.createdAt, actor: fmtUser(h.actor),
    })),
    files: request.files.filter((f) => canSeeAll || f.kind !== COMMENT_KIND).map((f) => ({
      id: f.id, kind: f.kind, originalName: f.originalName, mime: f.mime, size: f.size, createdAt: f.createdAt,
      inline: serveInfo(f.filename).inline,
    })),
    transitions: transitions.map(({ to, label, requiresNote, danger }) => ({
      to, label: label ?? statusByKey(sector.statuses, to)?.label, requiresNote: !!requiresNote, danger: !!danger,
      done: !!statusByKey(sector.statuses, to)?.done, final: !!statusByKey(sector.statuses, to)?.final,
    })),
    can: {
      assign: staff,
      upload: (staff && hasFeature(sector, "deliveryFiles")) || (owner && !staff && !isFinalStatus(sector.statuses, request.status)),
      message: (staff || owner) && hasFeature(sector, "messages"), viewerRole,
      // Comentários internos: a equipe escreve; a supervisão só lê; quem pediu não vê
      comments: canSeeAll, comment: staff,
      // Excluir de vez: ADMIN e gestor do módulo
      delete: manager,
      // Prioridade, tags e pendências: só a equipe
      manage: staff,
      approve: await canDecide(req.user, sector, pendingApproval),
    },
    approvals: request.approvals.map((a) => ({
      id: a.id, stage: a.stage, label: approvalLabel(a, sector), status: a.status, note: a.note,
      decidedAt: a.decidedAt, decidedBy: fmtUser(a.decidedBy), current: a.id === pendingApproval?.id,
    })),
  });
}

// ── Aprovação ───────────────────────────────────────────────────────────────────

// POST /sectors/:code/requests/:id/approval { decision: "APPROVE" | "REJECT", note }
export async function decideApproval(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return;
  const request = await prisma.sectorRequest.findFirst({
    where: { id: Number(req.params.id), sectorCode: sector.code }, include: { approvals: { orderBy: { stage: "asc" } } },
  });
  if (!request) return res.status(404).json({ error: "Solicitação não encontrada" });
  const current = currentApproval(request.approvals);
  if (!current || request.approvalStatus !== "PENDING") return res.status(400).json({ error: "Nada aguardando aprovação nesta solicitação" });
  if (!(await canDecide(req.user, sector, current))) return res.status(403).json({ error: "Você não aprova esta etapa" });

  const decision = req.body?.decision;
  const note = String(req.body?.note || "").trim().slice(0, 2000) || null;
  if (!["APPROVE", "REJECT"].includes(decision)) return res.status(400).json({ error: "Decisão inválida" });
  if (decision === "REJECT" && !note) return res.status(400).json({ error: "Informe o motivo da reprovação" });

  const href = requestHref(sector, request.id);
  const decided = { decidedById: req.user.id, decidedAt: new Date(), note };
  let approvalStatus = "PENDING";

  if (decision === "APPROVE") {
    await prisma.sectorRequestApproval.update({ where: { id: current.id }, data: { status: "APPROVED", ...decided } });
    const next = currentApproval(request.approvals.filter((a) => a.id !== current.id));
    if (next) {
      fire(notifyApprovers(req, sector, request, next));
    } else {
      approvalStatus = "APPROVED";
      await prisma.sectorRequest.update({ where: { id: request.id }, data: { approvalStatus } });
      fire((async () => {
        if (request.requesterId) {
          await notifyUsers(io(req), [request.requesterId], { type: "status", title: `${request.number}: aprovada`, body: request.typeName, href, tag: `sector-${request.id}` });
        }
        await notifyNewRequest(req, sector, request);
      })());
    }
  } else {
    // Reprovada: as etapas seguintes não acontecem e a solicitação vai para o primeiro status de
    // encerramento sem entrega do fluxo (ex.: Recusado), com o motivo
    approvalStatus = "REJECTED";
    const closing = sector.statuses.find((s) => s.final && !s.done);
    await prisma.$transaction([
      prisma.sectorRequestApproval.update({ where: { id: current.id }, data: { status: "REJECTED", ...decided } }),
      prisma.sectorRequestApproval.updateMany({ where: { requestId: request.id, status: "PENDING", id: { not: current.id } }, data: { status: "SKIPPED", note: "Etapa anterior reprovou" } }),
      prisma.sectorRequest.update({
        where: { id: request.id },
        data: {
          approvalStatus, cancelNote: note,
          ...(closing && closing.key !== request.status ? {
            status: closing.key,
            history: { create: { fromStatus: request.status, toStatus: closing.key, actorId: req.user.id, note: `Reprovada na aprovação: ${note}` } },
          } : {}),
        },
      }),
    ]);
    if (request.requesterId && request.requesterId !== req.user.id) {
      fire(notifyUsers(io(req), [request.requesterId], { type: "status", title: `${request.number}: reprovada`, body: note.slice(0, 200), href, tag: `sector-${request.id}` }));
    }
  }

  await audit(req, "SECTOR_APPROVAL", "SectorRequest", request.id, `${request.number}: etapa ${current.stage} ${decision === "APPROVE" ? "aprovada" : "reprovada"}${note ? ` — ${note}` : ""}`);
  signal(req, sector.code, request.id);
  res.json({ ok: true, approvalStatus });
}

// GET /sectors/approvals/pending — o que espera a decisão de quem está logado, em todos os módulos
export async function pendingApprovals(req, res) {
  const rows = await prisma.sectorRequestApproval.findMany({
    where: { status: "PENDING", request: { approvalStatus: "PENDING", sector: { active: true } } },
    include: { department: { select: { name: true } }, request: { include: { sector: true, approvals: true } } },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  const out = [];
  for (const a of rows) {
    const { request } = a;
    if (currentApproval(request.approvals)?.id !== a.id) continue;
    if (!(await canDecide(req.user, request.sector, a))) continue;
    out.push({
      id: a.id, stage: a.stage, label: approvalLabel(a, request.sector),
      request: {
        id: request.id, number: request.number, sectorCode: request.sectorCode, sectorName: request.sector.name,
        typeName: request.typeName, categoryName: request.categoryName, requesterName: request.requesterName,
        createdAt: request.createdAt, summary: requestBody(request.sector, request),
      },
    });
  }
  res.json(out);
}

// Transições possíveis para quem vê. Aguardando aprovação, a equipe não move a solicitação (quem
// pediu ainda pode cancelá-la); reprovada, ninguém move.
function allowedEdges(sector, request, { staff, owner }) {
  if (request.approvalStatus === "REJECTED") return [];
  const pending = request.approvalStatus === "PENDING";
  const closesWithoutDelivery = (e) => { const s = statusByKey(sector.statuses, e.to); return s?.final && !s.done; };
  return [
    ...(staff && !pending ? availableTransitions(sector.statuses, request.status, "staff") : []),
    ...(owner ? availableTransitions(sector.statuses, request.status, "requester").filter((e) => !pending || closesWithoutDelivery(e)) : []),
  ];
}

// DELETE /sectors/:code/requests/:id { reason? } — gestor do módulo e ADMIN (rota `manage`). Apaga a
// solicitação de vez, com histórico, conversa, comentários, aprovações e anexos (inclusive do disco);
// fica registrada na auditoria com o número, o item, quem pediu e o motivo.
export async function deleteRequest(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: "ID inválido" });
  const request = await prisma.sectorRequest.findFirst({ where: { id, sectorCode: req.sectorCode } });
  if (!request) return res.status(404).json({ error: "Solicitação não encontrada" });
  const reason = String(req.body?.reason || "").trim().slice(0, 500);

  await prisma.sectorRequest.delete({ where: { id } });
  await deleteRequestFiles(id).catch((err) => console.error("Falha ao apagar anexos da solicitação excluída:", err));
  await audit(req, "SECTOR_REQUEST_DELETE", "SectorRequest", id,
    `${req.sectorCode}: solicitação ${request.number} (${request.typeName}, de ${request.requesterName}) excluída${reason ? ` — ${reason}` : ""}`);
  signal(req, req.sectorCode, id);
  res.json({ ok: true });
}

// ── Prioridade e tags da solicitação (equipe) ───────────────────────────────────
async function staffRequest(req, res) {
  const sector = await loadSector(req, res);
  if (!sector) return null;
  const access = await loadRequestFor(req, res, sector, { forWrite: true });
  if (!access) return null;
  if (!access.staff) { res.status(403).json({ error: "Acesso negado" }); return null; }
  return { sector, request: access.request };
}

// PATCH /sectors/:code/requests/:id/priority { priority }
export async function setPriority(req, res) {
  const found = await staffRequest(req, res);
  if (!found) return;
  const priority = String(req.body?.priority || "");
  if (!PRIORITIES.includes(priority)) return res.status(400).json({ error: "Prioridade inválida" });
  await prisma.sectorRequest.update({ where: { id: found.request.id }, data: { priority } });
  signal(req, found.sector.code, found.request.id);
  res.json({ ok: true, priority });
}

// PUT /sectors/:code/requests/:id/tags { tagIds } — substitui as tags da solicitação
export async function setRequestTags(req, res) {
  const found = await staffRequest(req, res);
  if (!found) return;
  const ids = Array.isArray(req.body?.tagIds) ? [...new Set(req.body.tagIds.map(Number).filter(Number.isInteger))] : null;
  if (!ids) return res.status(400).json({ error: "Lista de tags inválida" });
  const valid = await prisma.sectorTag.count({ where: { id: { in: ids }, sectorCode: found.sector.code } });
  if (valid !== ids.length) return res.status(400).json({ error: "Tag inválida para este módulo" });
  await prisma.$transaction([
    prisma.sectorRequestTag.deleteMany({ where: { requestId: found.request.id } }),
    prisma.sectorRequestTag.createMany({ data: ids.map((tagId) => ({ requestId: found.request.id, tagId })) }),
  ]);
  signal(req, found.sector.code, found.request.id);
  res.json({ ok: true });
}

// ── Tags do módulo (gestor) ─────────────────────────────────────────────────────
const tagSchema = z.object({
  label: z.string().trim().min(1, "Informe o nome da tag").max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida").optional(),
  active: z.boolean().optional(),
});

export async function createTag(req, res) {
  const parsed = tagSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Dados inválidos" });
  const last = await prisma.sectorTag.aggregate({ where: { sectorCode: req.sectorCode }, _max: { sortOrder: true } });
  const tag = await prisma.sectorTag.create({
    data: { sectorCode: req.sectorCode, ...parsed.data, sortOrder: (last._max.sortOrder ?? -1) + 1 },
  });
  await audit(req, "SECTOR_TAG_CREATE", "SectorTag", tag.id, `${req.sectorCode}: tag "${tag.label}" criada`);
  res.status(201).json(fmtTag(tag));
}

export async function updateTag(req, res) {
  const tag = await prisma.sectorTag.findFirst({ where: { id: Number(req.params.tagId), sectorCode: req.sectorCode } });
  if (!tag) return res.status(404).json({ error: "Tag não encontrada" });
  const parsed = tagSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Dados inválidos" });
  const updated = await prisma.sectorTag.update({ where: { id: tag.id }, data: parsed.data });
  signal(req, req.sectorCode, null);
  res.json({ ...fmtTag(updated), active: updated.active });
}

// Tag já aplicada em solicitações só é desativada (some das escolhas, mas segue nas solicitações)
export async function deleteTag(req, res) {
  const tag = await prisma.sectorTag.findFirst({ where: { id: Number(req.params.tagId), sectorCode: req.sectorCode }, include: { _count: { select: { requests: true } } } });
  if (!tag) return res.status(404).json({ error: "Tag não encontrada" });
  const used = tag._count.requests > 0;
  if (used) await prisma.sectorTag.update({ where: { id: tag.id }, data: { active: false } });
  else await prisma.sectorTag.delete({ where: { id: tag.id } });
  await audit(req, "SECTOR_TAG_DELETE", "SectorTag", tag.id, `${req.sectorCode}: tag "${tag.label}" ${used ? "desativada" : "excluída"}`);
  signal(req, req.sectorCode, null);
  res.json({ ok: true, deactivated: used });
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

  const edge = allowedEdges(sector, request, { staff, owner }).find((e) => e.to === to);
  if (!edge) {
    const why = request.approvalStatus === "PENDING" ? "A solicitação aguarda aprovação"
      : request.approvalStatus === "REJECTED" ? "A solicitação foi reprovada" : "Transição não permitida a partir do status atual";
    return res.status(400).json({ error: why });
  }
  if (edge.requiresNote && !note) return res.status(400).json({ error: "Informe o motivo/observação" });

  const target = statusByKey(sector.statuses, to);
  const data = { status: to };
  // Quem pediu cancelou antes da decisão: a aprovação pendente sai da caixa de quem aprova
  if (request.approvalStatus === "PENDING" && target.final) {
    data.approvalStatus = "CANCELED";
    await prisma.sectorRequestApproval.updateMany({
      where: { requestId: request.id, status: "PENDING" }, data: { status: "SKIPPED", note: "Solicitação cancelada antes da decisão" },
    });
  }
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
    const member = await prisma.user.findFirst({ where: { id: assignedToId, ...sectorMemberWhere(sector.code) }, select: { id: true } });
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
    where: { requestId: access.request.id }, orderBy: { createdAt: "asc" },
    include: { author: userBrief, files: { orderBy: { id: "asc" }, select: MESSAGE_FILE } },
  });
  res.json(rows.map(fmtMessage));
}

// Anexos de uma mensagem: imagens e documentos, vários de uma vez
const MAX_FILES_PER_MESSAGE = 10;
const MESSAGE_KIND = "CONVERSA";
const MESSAGE_FILE = { id: true, originalName: true, mime: true, size: true };
const fmtMessage = (m) => ({
  id: m.id, content: m.content, fromRequester: m.fromRequester, createdAt: m.createdAt, author: fmtUser(m.author),
  files: (m.files ?? []).map((f) => ({ id: f.id, originalName: f.originalName, mime: f.mime, size: f.size })),
});

// POST /sectors/:code/requests/:id/messages — JSON { content } ou multipart (content + "files")
export async function sendMessage(req, res) {
  const sector = await loadSector(req, res);
  if (!sector || featureOff(res, sector, "messages", "A conversa")) return;
  const access = await loadRequestFor(req, res, sector, { forWrite: true });
  if (!access) return;
  const content = String(req.body?.content || "").trim();
  const files = (req.files ?? []).map((f) => ({ ...f, fieldname: MESSAGE_KIND }));
  if (!content && files.length === 0) return res.status(400).json({ error: "Escreva a mensagem ou anexe um arquivo" });
  if (content.length > 4000) return res.status(400).json({ error: "Mensagem muito longa (máx. 4000 caracteres)" });
  if (files.length > MAX_FILES_PER_MESSAGE) return res.status(400).json({ error: `Envie até ${MAX_FILES_PER_MESSAGE} arquivos por mensagem` });

  const { request, staff } = access;
  let grouped = {};
  if (files.length) {
    const checked = groupFiles(files, { [MESSAGE_KIND]: { type: "files", label: "Anexos" } });
    if (checked.error) return res.status(400).json({ error: checked.error });
    grouped = checked.grouped;
    const existing = await prisma.sectorRequestFile.count({ where: { requestId: request.id } });
    if (existing + files.length > MAX_FILES_PER_REQUEST) return res.status(400).json({ error: "Limite de arquivos da solicitação atingido" });
  }

  const msg = await prisma.sectorRequestMessage.create({
    data: { requestId: request.id, authorId: req.user.id, fromRequester: !staff, content },
  });
  if (files.length) {
    try {
      await storeFiles(request.id, grouped, req.user.id, msg.id);
    } catch (err) {
      await prisma.sectorRequestMessage.delete({ where: { id: msg.id } });
      throw err;
    }
  }
  signal(req, sector.code, request.id);
  if (!staff) discordSectorMessage(sector.code, request.id, msg);

  const href = requestHref(sector, request.id);
  const recipients = staff
    ? (request.requesterId ? [request.requesterId] : [])
    : (request.assignedToId ? [request.assignedToId] : await staffIds(sector.code));
  const attached = files.length ? `📎 ${files.length} arquivo${files.length === 1 ? "" : "s"}` : "";
  fire(notifyUsers(io(req), recipients.filter((id) => id !== req.user.id), {
    type: "message", title: `Nova mensagem — ${request.number}`, body: (content || attached).slice(0, 200),
    href, dedupeKey: `sector-msg-${request.id}`, tag: `sector-msg-${request.id}`,
  }));

  const full = await prisma.sectorRequestMessage.findUnique({
    where: { id: msg.id }, include: { author: userBrief, files: { orderBy: { id: "asc" }, select: MESSAGE_FILE } },
  });
  res.status(201).json(fmtMessage(full));
}

// ── Comentários internos (equipe) ───────────────────────────────────────────────
// Igual aos comentários do chamado da GTI: anotações da equipe que quem pediu não vê, agora com
// imagens e documentos (vários de uma vez). Os anexos entram na lista de arquivos só para a equipe.
const COMMENT_KIND = "COMENTARIO";
const fmtComment = (c) => ({
  id: c.id, content: c.content, createdAt: c.createdAt, author: fmtUser(c.author),
  files: (c.files ?? []).map((f) => ({ id: f.id, originalName: f.originalName, mime: f.mime, size: f.size })),
});

async function commentAccess(req, res, { forWrite = false } = {}) {
  const sector = await loadSector(req, res);
  if (!sector) return null;
  const access = await loadRequestFor(req, res, sector);
  if (!access) return null;
  if (!access.canSeeAll || (forWrite && !access.staff)) {
    res.status(forWrite && access.canSeeAll ? 403 : 404).json({ error: forWrite && access.canSeeAll ? "Só a equipe do módulo comenta" : "Solicitação não encontrada" });
    return null;
  }
  return { sector, ...access };
}

// GET /sectors/:code/requests/:id/comments
export async function listComments(req, res) {
  const found = await commentAccess(req, res);
  if (!found) return;
  const rows = await prisma.sectorRequestComment.findMany({
    where: { requestId: found.request.id }, orderBy: { createdAt: "asc" },
    include: { author: userBrief, files: { orderBy: { id: "asc" }, select: MESSAGE_FILE } },
  });
  res.json(rows.map(fmtComment));
}

// POST /sectors/:code/requests/:id/comments — JSON { content } ou multipart (content + "files")
export async function addComment(req, res) {
  const found = await commentAccess(req, res, { forWrite: true });
  if (!found) return;
  const { sector, request } = found;
  const content = String(req.body?.content || "").trim();
  const files = (req.files ?? []).map((f) => ({ ...f, fieldname: COMMENT_KIND }));
  if (!content && files.length === 0) return res.status(400).json({ error: "Escreva o comentário ou anexe um arquivo" });
  if (content.length > 4000) return res.status(400).json({ error: "Comentário muito longo (máx. 4000 caracteres)" });
  if (files.length > MAX_FILES_PER_MESSAGE) return res.status(400).json({ error: `Envie até ${MAX_FILES_PER_MESSAGE} arquivos por comentário` });

  let grouped = {};
  if (files.length) {
    const checked = groupFiles(files, { [COMMENT_KIND]: { type: "files", label: "Anexos" } });
    if (checked.error) return res.status(400).json({ error: checked.error });
    grouped = checked.grouped;
    const existing = await prisma.sectorRequestFile.count({ where: { requestId: request.id } });
    if (existing + files.length > MAX_FILES_PER_REQUEST) return res.status(400).json({ error: "Limite de arquivos da solicitação atingido" });
  }

  const comment = await prisma.sectorRequestComment.create({ data: { requestId: request.id, authorId: req.user.id, content } });
  if (files.length) {
    try {
      await storeFiles(request.id, grouped, req.user.id, null, comment.id);
    } catch (err) {
      await prisma.sectorRequestComment.delete({ where: { id: comment.id } });
      throw err;
    }
  }
  signal(req, sector.code, request.id);

  const full = await prisma.sectorRequestComment.findUnique({
    where: { id: comment.id }, include: { author: userBrief, files: { orderBy: { id: "asc" }, select: MESSAGE_FILE } },
  });
  res.status(201).json(fmtComment(full));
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
  if (staff && featureOff(res, sector, "deliveryFiles", "O envio de arquivos do resultado")) return;
  const kind = staff ? "ENTREGA" : "COMPLEMENTO";
  const files = (req.files ?? []).map((f) => ({ ...f, fieldname: kind }));
  if (files.length === 0) return res.status(400).json({ error: "Nenhum arquivo enviado" });
  const { grouped, error } = groupFiles(files, { [kind]: { type: "files", label: "Arquivos" } });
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
  if (!file || (file.kind === COMMENT_KIND && !access.canSeeAll)) { res.status(404).json({ error: "Arquivo não encontrado" }); return null; }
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
  if (!sector || featureOff(res, sector, "calendar", "O calendário")) return;
  const { from, to } = req.query;
  if (!DATE_RE.test(from || "") || !DATE_RE.test(to || "")) return res.status(400).json({ error: "Parâmetros 'from' e 'to' (YYYY-MM-DD) são obrigatórios" });
  const range = { gte: dateOnly(from), lte: dateOnly(to) };

  const [requests, reminders] = await Promise.all([
    prisma.sectorRequest.findMany({
      where: { sectorCode: sector.code, OR: [{ deliveryDate: range }, { eventDate: range }] },
      include: listInclude,
      orderBy: { deliveryDate: "asc" },
    }),
    prisma.calendarReminder.findMany({
      where: { sectorCode: sector.code, date: range }, orderBy: { date: "asc" },
      include: { createdBy: { select: { id: true, name: true } } },
    }),
  ]);
  res.json({
    requests: requests.map((r) => fmtRequest(r, highlightFields(sector))),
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
  if (!sector || featureOff(res, sector, "calendar", "O calendário")) return;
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

// GET /sectors/:code/reports?from=&to=&q= — recorte pela data de abertura (createdAt). `q` filtra por
// nome (quem pediu ou responsável), número ou item pedido.
export async function sectorReports(req, res) {
  const sector = await loadSector(req, res);
  if (!sector || featureOff(res, sector, "reports", "Os relatórios")) return;
  const today = todayStr();
  const to = DATE_RE.test(req.query.to || "") ? req.query.to : today;
  const from = DATE_RE.test(req.query.from || "") ? req.query.from : ymd(new Date(Date.now() - 89 * 86400000));

  const all = await prisma.sectorRequest.findMany({
    where: { sectorCode: sector.code, createdAt: { gte: dayStart(from), lte: dayEnd(to) } },
    select: {
      id: true, number: true, status: true, typeName: true, categoryName: true, formData: true, quantity: true, priority: true, dueAt: true,
      tags: { select: { tag: { select: { label: true } } } },
      deliveryDate: true, eventDate: true, createdAt: true, startedAt: true, completedAt: true,
      assignedTo: { select: { id: true, name: true } },
      requesterName: true, requester: { select: { name: true, department: { select: { name: true } } } },
    },
  });
  const q = normalizeSearch(req.query.q);
  const searchable = (r) => [
    r.requesterName, r.requester?.name, r.requester?.department?.name, r.assignedTo?.name, r.number, r.typeName,
    ...highlightFields(sector).map((f) => answerText(f, r.formData?.[f.key])),
  ];
  const rows = q ? all.filter((r) => searchable(r).some((v) => normalizeSearch(v).includes(q))) : all;
  const deptOf = (r) => r.requester?.department?.name ?? "Sem setor";

  const finals = new Set(sector.statuses.filter((s) => s.final).map((s) => s.key));
  const doneKeys = new Set(sector.statuses.filter((s) => s.done).map((s) => s.key));
  const active = rows.filter((r) => !finals.has(r.status));
  const done = rows.filter((r) => doneKeys.has(r.status) && r.completedAt);
  const overdue = active.filter((r) => r.deliveryDate && dayStr(r.deliveryDate) < today);
  // SLA: concluídas dentro do limite (abertura + horas da subcategoria) e abertas já estouradas
  const withSla = done.filter((r) => r.dueAt);
  const slaMet = withSla.filter((r) => r.completedAt <= r.dueAt).length;
  const slaBreached = active.filter((r) => r.dueAt && r.dueAt < new Date()).length;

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
      quantityTotal: rows.reduce((sum, r) => sum + (r.quantity ?? 0), 0),
      slaRate: withSla.length ? Math.round((slaMet / withSla.length) * 100) : null,
      slaBreached,
    },
    byStatus: countBy(rows, (r) => r.status).map((s) => ({ ...s, label: labelOf(s.key), color: colorOf(s.key) })),
    byType: countBy(rows, (r) => r.typeName),
    byCategory: countBy(rows, (r) => r.categoryName),
    byPriority: PRIORITIES.map((p) => ({ key: p, label: PRIORITY_LABEL[p], count: rows.filter((r) => r.priority === p).length })),
    byTag: countBy(rows.flatMap((r) => r.tags.map((t) => ({ label: t.tag.label }))), (x) => x.label),
    // Um gráfico por campo destacado no painel (ex.: ASCOM → Secretaria, Setor)
    byField: highlightFields(sector).map((f) => ({ key: f.key, label: f.label, items: countBy(rows, (r) => answerText(f, r.formData?.[f.key])).slice(0, 10) })),
    byAssignee: countBy(rows, (r) => r.assignedTo?.name ?? "Sem responsável"),
    byDepartment: countBy(rows, deptOf).slice(0, 12),
    byRequester: countBy(rows, (r) => r.requester?.name ?? r.requesterName).slice(0, 12),
    byMonth: countBy(rows, (r) => ymd(r.createdAt).slice(0, 7)).sort((a, b) => a.key.localeCompare(b.key)),
    heatmap: openingHeatmap(rows),
    upcoming,
    // Com busca: as solicitações encontradas, para abrir direto
    matches: q ? rows.slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, 100).map((r) => ({
      id: r.id, number: r.number, typeName: r.typeName, status: r.status, createdAt: r.createdAt,
      requesterName: r.requester?.name ?? r.requesterName, department: deptOf(r), assignee: r.assignedTo?.name ?? null,
    })) : null,
  });
}

// Busca sem acento e sem diferença de maiúsculas ("joão" acha "Joao")
const normalizeSearch = (v) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

// Mapa de calor da abertura dos pedidos: dia da semana × hora, no horário de Manaus (igual ao da GTI)
const MANAUS_OFFSET_MS = 4 * 3600000;
function openingHeatmap(rows) {
  const grid = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const r of rows) {
    const d = new Date(r.createdAt.getTime() - MANAUS_OFFSET_MS);
    grid[d.getUTCDay()][d.getUTCHours()] += 1;
  }
  return grid;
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
