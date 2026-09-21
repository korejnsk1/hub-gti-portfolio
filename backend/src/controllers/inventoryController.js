import { z } from "zod";
import { prisma } from "../config/prisma.js";

const fieldDefSchema = z.object({
  key:      z.string().min(1).max(100),
  label:    z.string().min(1).max(191),
  type:     z.enum(["text", "textarea", "number", "date", "select", "checkbox"]),
  required: z.boolean().optional(),
  options:  z.array(z.string()).optional(),
});

const itemSchema = z.object({
  name:        z.string().min(2, "Nome deve ter ao menos 2 caracteres").max(191),
  description: z.string().max(2000).nullable().optional(),
  unitMeasure: z.string().max(50).default("un"),
  quantity:    z.coerce.number().int().min(0).optional(),
  requestable: z.coerce.boolean().optional(),
  category:    z.string().max(191).nullable().optional(),
  nucleo:      z.enum(["NMT", "NIR", "NSS"]).nullable().optional(),
  trackingMode: z.enum(["QUANTITY", "UNITS"]).optional(),
  fields:      z.array(fieldDefSchema).optional(),
  defaultAssetSubcategoryId: z.number().int().positive().nullable().optional(),
});

const unitSchema = z.object({
  tombo:      z.string().max(191).nullable().optional(),
  status:     z.enum(["DISPONIVEL", "EM_USO", "INATIVO"]).optional(),
  note:       z.string().max(1000).nullable().optional(),
  attributes: z.record(z.string(), z.any()).optional(),
});

// Só guarda em `attributes` as chaves que o item realmente define em `fields` — evita
// lixo acumulando se o formulário mudar depois que a definição de campos for editada.
function sanitizeAttributes(attributes, fieldDefs) {
  if (!attributes) return undefined;
  const allowedKeys = new Set((fieldDefs || []).map((f) => f.key));
  const clean = {};
  for (const [k, v] of Object.entries(attributes)) {
    if (allowedKeys.has(k)) clean[k] = v;
  }
  return clean;
}

// GET /api/inventory
export async function listInventory(req, res) {
  const { search, category, status, nucleo, limit = "100", offset = "0", withUnits } = req.query;

  const where = {};
  if (status) where.status = status;
  if (category) where.category = category;
  if (nucleo) where.nucleo = nucleo === "NONE" ? null : nucleo;
  if (search) {
    where.OR = [
      { name:     { contains: search } },
      { category: { contains: search } },
      { units:    { some: { tombo: { contains: search } } } },
    ];
  }

  const [items, total] = await Promise.all([
    prisma.inventoryItem.findMany({
      where,
      orderBy: { name: "asc" },
      take:    parseInt(limit),
      skip:    parseInt(offset),
      include: {
        createdBy: { select: { id: true, name: true } },
        defaultAssetSubcategory: { select: { id: true, name: true } },
        units: withUnits === "true"
          ? { select: { id: true, tombo: true, status: true }, orderBy: { tombo: "asc" } }
          : { where: { status: { in: ["DISPONIVEL", "EM_USO"] } }, select: { status: true } },
      },
    }),
    prisma.inventoryItem.count({ where }),
  ]);

  const mapped = items.map((item) => {
    const disponivel = item.units.filter((u) => u.status === "DISPONIVEL").length;
    const emUso      = item.units.filter((u) => u.status === "EM_USO").length;
    const total      = disponivel + emUso + item.units.filter((u) => u.status === "INATIVO").length;
    return {
      ...item,
      units:      withUnits === "true" ? item.units : undefined,
      disponivel,
      emUso,
      totalUnits: total,
    };
  });

  res.json({ items: mapped, total });
}

// GET /api/inventory/search-lite — busca leve para o formulário de chamado (qualquer usuário autenticado)
export async function searchInventoryLite(req, res) {
  const q = (req.query.q || "").toString().trim();
  const limit = Math.min(Number(req.query.limit) || 10, 20);
  if (!q) return res.json([]);

  const items = await prisma.inventoryItem.findMany({
    where:   { status: "ATIVO", requestable: true, name: { contains: q } },
    select:  { id: true, name: true, quantity: true, unitMeasure: true, category: true },
    take:    limit,
    orderBy: { name: "asc" },
  });
  res.json(items);
}

// GET /api/inventory/categories
export async function listInventoryCategories(req, res) {
  const cats = await prisma.inventoryItem.findMany({
    where:   { category: { not: null } },
    select:  { category: true },
    distinct: ["category"],
    orderBy: { category: "asc" },
  });
  res.json(cats.map((c) => c.category));
}

// GET /api/inventory/:id
export async function getInventoryItem(req, res) {
  const id = Number(req.params.id);
  const item = await prisma.inventoryItem.findUnique({
    where:   { id },
    include: {
      createdBy: { select: { id: true, name: true } },
      defaultAssetSubcategory: { select: { id: true, name: true } },
      units: {
        orderBy: [{ status: "asc" }, { tombo: "asc" }],
        include: { createdBy: { select: { id: true, name: true } } },
      },
    },
  });
  if (!item) return res.status(404).json({ error: "Item não encontrado" });
  res.json(item);
}

// POST /api/inventory
export async function createInventoryItem(req, res) {
  const parsed = itemSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }

  const { name, description, unitMeasure, quantity, requestable, category, nucleo, trackingMode, fields, defaultAssetSubcategoryId } = parsed.data;

  if (defaultAssetSubcategoryId) {
    const sub = await prisma.assetSubcategory.findUnique({ where: { id: defaultAssetSubcategoryId } });
    if (!sub) return res.status(400).json({ error: "Subcategoria do Parqueamento não encontrada" });
  }

  const item = await prisma.inventoryItem.create({
    data: {
      name,
      description: description || null,
      unitMeasure,
      quantity:    quantity ?? 0,
      requestable: requestable ?? true,
      category:    category || null,
      nucleo:      nucleo || null,
      trackingMode: trackingMode || "QUANTITY",
      fields:      fields || [],
      defaultAssetSubcategoryId: defaultAssetSubcategoryId || null,
      createdById: req.user.id,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId:    req.user.id,
      actorName:  req.user.name,
      action:     "INVENTORY_CREATE",
      targetType: "InventoryItem",
      targetId:   String(item.id),
      details:    JSON.stringify({ name }),
    },
  });

  res.status(201).json(item);
}

// PATCH /api/inventory/:id
export async function updateInventoryItem(req, res) {
  const id = Number(req.params.id);
  const item = await prisma.inventoryItem.findUnique({ where: { id } });
  if (!item) return res.status(404).json({ error: "Item não encontrado" });

  const partial = itemSchema.partial().extend({
    status: z.enum(["ATIVO", "INATIVO"]).optional(),
    nucleo: z.enum(["NMT", "NIR", "NSS"]).nullable().optional(),
  });
  const parsed = partial.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }

  if (parsed.data.defaultAssetSubcategoryId) {
    const sub = await prisma.assetSubcategory.findUnique({ where: { id: parsed.data.defaultAssetSubcategoryId } });
    if (!sub) return res.status(400).json({ error: "Subcategoria do Parqueamento não encontrada" });
  }

  const updated = await prisma.inventoryItem.update({
    where: { id },
    data:  parsed.data,
  });

  await prisma.auditLog.create({
    data: {
      actorId:    req.user.id,
      actorName:  req.user.name,
      action:     "INVENTORY_UPDATE",
      targetType: "InventoryItem",
      targetId:   String(id),
      details:    JSON.stringify(parsed.data),
    },
  });

  res.json(updated);
}

// DELETE /api/inventory/:id
export async function deleteInventoryItem(req, res) {
  const id = Number(req.params.id);
  const item = await prisma.inventoryItem.findUnique({ where: { id } });
  if (!item) return res.status(404).json({ error: "Item não encontrado" });

  await prisma.inventoryItem.delete({ where: { id } });

  await prisma.auditLog.create({
    data: {
      actorId:    req.user.id,
      actorName:  req.user.name,
      action:     "INVENTORY_DELETE",
      targetType: "InventoryItem",
      targetId:   String(id),
      details:    JSON.stringify({ name: item.name }),
    },
  });

  res.json({ ok: true });
}

// GET /api/inventory/:id/units
export async function listUnits(req, res) {
  const itemId = Number(req.params.id);
  const item = await prisma.inventoryItem.findUnique({ where: { id: itemId } });
  if (!item) return res.status(404).json({ error: "Item não encontrado" });

  const units = await prisma.inventoryUnit.findMany({
    where:   { itemId },
    orderBy: [{ status: "asc" }, { tombo: "asc" }],
    include: { createdBy: { select: { id: true, name: true } } },
  });
  res.json(units);
}

// POST /api/inventory/:id/units
export async function createUnit(req, res) {
  const itemId = Number(req.params.id);
  const item = await prisma.inventoryItem.findUnique({ where: { id: itemId } });
  if (!item) return res.status(404).json({ error: "Item não encontrado" });

  const parsed = unitSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }

  const { tombo, note, attributes } = parsed.data;

  if (tombo) {
    const exists = await prisma.inventoryUnit.findFirst({
      where: { itemId, tombo },
    });
    if (exists) return res.status(409).json({ error: "Já existe uma unidade com esse tombo/SN neste item" });
  }

  const unit = await prisma.inventoryUnit.create({
    data: {
      itemId,
      tombo:       tombo || null,
      note:        note || null,
      status:      "DISPONIVEL",
      attributes:  sanitizeAttributes(attributes, item.fields) || {},
      createdById: req.user.id,
    },
    include: { createdBy: { select: { id: true, name: true } } },
  });

  await prisma.auditLog.create({
    data: {
      actorId:    req.user.id,
      actorName:  req.user.name,
      action:     "INVENTORY_UNIT_CREATE",
      targetType: "InventoryUnit",
      targetId:   String(unit.id),
      details:    JSON.stringify({ itemId, itemName: item.name, tombo }),
    },
  });

  res.status(201).json(unit);
}

// PATCH /api/inventory/units/:unitId
export async function updateUnit(req, res) {
  const unitId = Number(req.params.unitId);
  const unit = await prisma.inventoryUnit.findUnique({
    where:   { id: unitId },
    include: { item: true },
  });
  if (!unit) return res.status(404).json({ error: "Unidade não encontrada" });

  const parsed = unitSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }

  const { tombo, status, note, attributes } = parsed.data;

  if (tombo !== undefined && tombo !== null && tombo !== unit.tombo) {
    const exists = await prisma.inventoryUnit.findFirst({
      where: { itemId: unit.itemId, tombo, NOT: { id: unitId } },
    });
    if (exists) return res.status(409).json({ error: "Já existe uma unidade com esse tombo/SN neste item" });
  }

  const data = {};
  if (tombo      !== undefined) data.tombo      = tombo || null;
  if (status     !== undefined) data.status     = status;
  if (note       !== undefined) data.note       = note || null;
  if (attributes !== undefined) data.attributes = sanitizeAttributes(attributes, unit.item.fields) || {};

  const updated = await prisma.inventoryUnit.update({
    where:   { id: unitId },
    data,
    include: { createdBy: { select: { id: true, name: true } } },
  });

  res.json(updated);
}

// DELETE /api/inventory/units/:unitId
export async function deleteUnit(req, res) {
  const unitId = Number(req.params.unitId);
  const unit = await prisma.inventoryUnit.findUnique({
    where:   { id: unitId },
    include: { item: true },
  });
  if (!unit) return res.status(404).json({ error: "Unidade não encontrada" });

  await prisma.inventoryUnit.delete({ where: { id: unitId } });

  await prisma.auditLog.create({
    data: {
      actorId:    req.user.id,
      actorName:  req.user.name,
      action:     "INVENTORY_UNIT_DELETE",
      targetType: "InventoryUnit",
      targetId:   String(unitId),
      details:    JSON.stringify({ itemId: unit.itemId, itemName: unit.item.name, tombo: unit.tombo }),
    },
  });

  res.json({ ok: true });
}

// GET /api/inventory/:id/movements
export async function listMovements(req, res) {
  const itemId = Number(req.params.id);
  const item = await prisma.inventoryItem.findUnique({ where: { id: itemId } });
  if (!item) return res.status(404).json({ error: "Item não encontrado" });

  const limit = Math.min(Number(req.query.limit) || 50, 200);

  const movements = await prisma.inventoryMovement.findMany({
    where:   { itemId },
    orderBy: { createdAt: "desc" },
    take:    limit,
    include: {
      createdBy:   { select: { id: true, name: true } },
      deliveredTo: { select: { id: true, name: true } },
      ticket:      { select: { id: true, ticketNumber: true } },
      workOrder:   { select: { id: true, osNumber: true } },
    },
  });

  res.json(movements);
}
