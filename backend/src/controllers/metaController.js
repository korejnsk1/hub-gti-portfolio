import { avatarUrl } from "../utils/avatarPhoto.js";
import { prisma } from "../config/prisma.js";
import { GTI_STAFF_WHERE } from "../utils/sector.js";
import { OS_REQUIRE_TEAM_FLAG, OS_WORK_TIME_FLAG } from "../utils/osRules.js";
import { HOSTS_ENABLED_FLAG } from "../utils/hostsModule.js";
import { SLA_POLICY_KEY, parsePolicy, publicSla } from "../utils/sla.js";
import { createAuditLog } from "./auditController.js";
import { sanitizeBlockRules } from "../utils/textBlockRules.js";

export async function listCategories(req, res) {
  const categories = await prisma.category.findMany({
    orderBy: { sortOrder: "asc" },
    include: { subcategories: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }] } },
  });
  res.setHeader("Cache-Control", "no-store");
  res.json(categories);
}

export async function listUnits(req, res) {
  const units = await prisma.unit.findMany({ orderBy: { name: "asc" } });
  res.json(units);
}

export async function listTechnicians(req, res) {
  const techs = await prisma.user.findMany({
    where: { active: true, ...GTI_STAFF_WHERE },
    select: { id: true, name: true, role: true, unitId: true, nucleoResponsavel: true, photo: true, unit: { select: { name: true } } },
    orderBy: { name: "asc" },
  });
  res.json(techs.map(({ photo, ...t }) => ({ ...t, photoUrl: avatarUrl(t.id, photo) })));
}

export async function getPublicConfig(req, res) {
  const keys = ["FEEDBACK_ENABLED", "HOME_ALERT_MESSAGE", "EMERGENCY_CONTACT", "MANUAL_TIPS", "WAHA_ENABLED", "WAHA_URL", "WAHA_API_KEY", OS_WORK_TIME_FLAG, OS_REQUIRE_TEAM_FLAG, HOSTS_ENABLED_FLAG, SLA_POLICY_KEY];
  const flags = await prisma.configFlag.findMany({ where: { key: { in: keys } } });
  const map = Object.fromEntries(flags.map((f) => [f.key, f.value]));

  res.json({
    feedbackEnabled:  map.FEEDBACK_ENABLED !== undefined
      ? map.FEEDBACK_ENABLED === "true"
      : process.env.FEEDBACK_ENABLED === "true",
    homeAlertMessage: map.HOME_ALERT_MESSAGE || "",
    emergencyContact: map.EMERGENCY_CONTACT  || "",
    manualTips:       map.MANUAL_TIPS        || "",
    whatsappEnabled:  map.WAHA_ENABLED === "true" && !!map.WAHA_URL && !!map.WAHA_API_KEY,
    osWorkTimeEnabled: map[OS_WORK_TIME_FLAG] === "true",
    osRequireTeam:     map[OS_REQUIRE_TEAM_FLAG] === "true",
    hostsEnabled:      map[HOSTS_ENABLED_FLAG] === "true",
    sla:               publicSla(parsePolicy(map[SLA_POLICY_KEY])),
  });
}

function slugify(name) {
  return name
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 30);
}

const VALID_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"];

// SLA próprio da categoria/subcategoria: horas úteis para resolver, minutos úteis para o 1º atendimento, ou "sem SLA".
// Preenche `data` e devolve a mensagem de erro, se houver.
function readSla(body, data) {
  const { slaHours, slaResponseMinutes, slaExempt } = body;
  for (const [key, value, max, label] of [["slaHours", slaHours, 8760, "O prazo de solução"], ["slaResponseMinutes", slaResponseMinutes, 525600, "O prazo do 1º atendimento"]]) {
    if (value === undefined) continue;
    const n = value === null || value === "" ? null : Number(value);
    if (n !== null && (!Number.isInteger(n) || n < 1 || n > max)) return `${label} precisa ser um número inteiro entre 1 e ${max}`;
    data[key] = n;
  }
  if (slaExempt !== undefined) data.slaExempt = Boolean(slaExempt);
  return null;
}

// Prazos mudam o que é cobrado da equipe: toda alteração vai para a auditoria
async function auditSla(req, kind, before, after) {
  const show = (x) => (x.slaExempt ? "sem SLA" : `1º atendimento ${x.slaResponseMinutes ?? "padrão"}${x.slaResponseMinutes ? " min" : ""}, solução ${x.slaHours ?? "padrão"}${x.slaHours ? "h" : ""}`);
  if (show(before) === show(after)) return;
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "SLA_TARGET", targetType: kind, targetId: String(after.id),
    details: `${after.name}: ${show(before)} → ${show(after)}`,
  });
}

export async function updateCategory(req, res) {
  const id = Number(req.params.id);
  const { n1Tips, name, allowsFreeText, allowsBeneficiary, defaultPriority, icon, color, blockRules } = req.body;
  const cat = await prisma.category.findUnique({ where: { id } });
  if (!cat) return res.status(404).json({ error: "Categoria não encontrada" });
  const data = {};
  if (n1Tips !== undefined)           data.n1Tips           = n1Tips || null;
  if (allowsFreeText !== undefined)   data.allowsFreeText   = Boolean(allowsFreeText);
  if (allowsBeneficiary !== undefined) data.allowsBeneficiary = Boolean(allowsBeneficiary);
  const slaError = readSla(req.body, data);
  if (slaError) return res.status(400).json({ error: slaError });
  if (icon  !== undefined)            data.icon             = icon  || null;
  if (color !== undefined)            data.color            = color || null;
  if (blockRules !== undefined) {
    const { rules, error } = sanitizeBlockRules(blockRules);
    if (error) return res.status(400).json({ error });
    data.blockRules = rules.length ? JSON.stringify(rules) : null;
  }
  if (defaultPriority !== undefined) {
    if (!VALID_PRIORITIES.includes(defaultPriority))
      return res.status(400).json({ error: "Prioridade inválida" });
    data.defaultPriority = defaultPriority;
  }
  if (name !== undefined) {
    const trimmed = name.trim();
    if (!trimmed) return res.status(400).json({ error: "Nome obrigatório" });
    data.name = trimmed;
  }
  const updated = await prisma.category.update({ where: { id }, data,
    include: { subcategories: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }] } },
  });
  await auditSla(req, "Category", cat, updated);
  res.json(updated);
}

export async function createCategory(req, res) {
  const { name, allowsFreeText } = req.body || {};
  const trimmed = name?.trim();
  if (!trimmed) return res.status(400).json({ error: "Nome obrigatório" });

  let code = slugify(trimmed);
  let attempt = 0;
  while (await prisma.category.findUnique({ where: { code } })) {
    attempt++;
    code = `${slugify(trimmed)}_${attempt}`;
  }

  const max = await prisma.category.aggregate({ _max: { sortOrder: true } });
  const sortOrder = (max._max.sortOrder ?? -1) + 1;

  const cat = await prisma.category.create({
    data: { name: trimmed, code, sortOrder, allowsFreeText: Boolean(allowsFreeText) },
    include: { subcategories: true },
  });
  res.status(201).json(cat);
}

export async function deleteCategory(req, res) {
  const id = Number(req.params.id);
  const count = await prisma.ticket.count({ where: { categoryId: id } });
  if (count > 0) {
    return res.status(409).json({ error: `Esta categoria possui ${count} chamado(s) e não pode ser excluída` });
  }
  await prisma.category.delete({ where: { id } });
  res.json({ ok: true });
}

export async function reorderCategories(req, res) {
  const { ids } = req.body || {};
  if (!Array.isArray(ids)) return res.status(400).json({ error: "ids deve ser um array" });
  await prisma.$transaction(
    ids.map((id, idx) => prisma.category.update({ where: { id: Number(id) }, data: { sortOrder: idx } }))
  );
  res.json({ ok: true });
}

// ── Subcategorias ─────────────────────────────────────────────────────────────

export async function createSubcategory(req, res) {
  const catId = Number(req.params.catId);
  const { name } = req.body || {};
  const trimmed = name?.trim();
  if (!trimmed) return res.status(400).json({ error: "Nome obrigatório" });
  const cat = await prisma.category.findUnique({ where: { id: catId } });
  if (!cat) return res.status(404).json({ error: "Categoria não encontrada" });
  const max = await prisma.subcategory.aggregate({ where: { categoryId: catId }, _max: { sortOrder: true } });
  const sortOrder = (max._max.sortOrder ?? -1) + 1;
  const sub = await prisma.subcategory.create({ data: { name: trimmed, categoryId: catId, sortOrder } });
  res.status(201).json(sub);
}

const VALID_NUCLEOS = ["NMT", "NIR", "NSS"];

export async function updateSubcategory(req, res) {
  const subId = Number(req.params.subId);
  const {
    name, defaultPriority, n1Tips, nucleoResponsavel,
    requiresApproval, dualApproval, requiresPresential, requiresCauseSolution,
    allowsFreeText, freeTextLabel, formType, customFields, linkedOsTypeId, blockRules,
  } = req.body || {};
  const sub = await prisma.subcategory.findUnique({ where: { id: subId } });
  if (!sub) return res.status(404).json({ error: "Subcategoria não encontrada" });
  const data = {};
  if (name !== undefined) {
    const trimmed = name.trim();
    if (!trimmed) return res.status(400).json({ error: "Nome obrigatório" });
    data.name = trimmed;
  }
  const slaError = readSla(req.body || {}, data);
  if (slaError) return res.status(400).json({ error: slaError });
  if (n1Tips !== undefined)              data.n1Tips              = n1Tips || null;
  if (requiresApproval !== undefined)    data.requiresApproval    = Boolean(requiresApproval);
  if (dualApproval !== undefined)        data.dualApproval        = Boolean(dualApproval);
  if (requiresPresential !== undefined)  data.requiresPresential  = Boolean(requiresPresential);
  if (requiresCauseSolution !== undefined) data.requiresCauseSolution = Boolean(requiresCauseSolution);
  if (allowsFreeText !== undefined)      data.allowsFreeText      = Boolean(allowsFreeText);
  if (freeTextLabel !== undefined)       data.freeTextLabel       = freeTextLabel?.trim() || null;
  if (formType !== undefined)            data.formType            = formType || null;
  if (customFields !== undefined)        data.customFields        = customFields || null;
  if (linkedOsTypeId !== undefined)      data.linkedOsTypeId      = linkedOsTypeId ? Number(linkedOsTypeId) : null;
  if (blockRules !== undefined) {
    const { rules, error } = sanitizeBlockRules(blockRules);
    if (error) return res.status(400).json({ error });
    data.blockRules = rules.length ? JSON.stringify(rules) : null;
  }
  if (defaultPriority !== undefined) {
    if (!VALID_PRIORITIES.includes(defaultPriority))
      return res.status(400).json({ error: "Prioridade inválida" });
    data.defaultPriority = defaultPriority;
  }
  if (nucleoResponsavel !== undefined) {
    if (nucleoResponsavel && !VALID_NUCLEOS.includes(nucleoResponsavel))
      return res.status(400).json({ error: "Núcleo inválido" });
    data.nucleoResponsavel = nucleoResponsavel || null;
  }
  const updated = await prisma.subcategory.update({ where: { id: subId }, data });
  await auditSla(req, "Subcategory", sub, updated);
  res.json(updated);
}

export async function deleteSubcategory(req, res) {
  const subId = Number(req.params.subId);
  const count = await prisma.ticket.count({ where: { subcategoryId: subId } });
  if (count > 0) {
    return res.status(409).json({ error: `Esta subcategoria possui ${count} chamado(s) e não pode ser excluída` });
  }
  await prisma.subcategory.delete({ where: { id: subId } });
  res.json({ ok: true });
}

export async function reorderSubcategories(req, res) {
  const { ids } = req.body || {};
  if (!Array.isArray(ids)) return res.status(400).json({ error: "ids deve ser um array" });
  await prisma.$transaction(
    ids.map((id, idx) => prisma.subcategory.update({ where: { id: Number(id) }, data: { sortOrder: idx } }))
  );
  res.json({ ok: true });
}
