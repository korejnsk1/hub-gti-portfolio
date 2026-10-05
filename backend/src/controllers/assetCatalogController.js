import { z } from "zod";
import multer from "multer";
import { prisma } from "../config/prisma.js";
import { saveCatalogPhoto, catalogPhotoUrl, deleteCatalogPhoto } from "../utils/catalogPhoto.js";

const _multer = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    if (!file.mimetype.startsWith("image/")) return cb(new Error("Apenas imagens são permitidas"));
    cb(null, true);
  },
});
export const uploadPhotoMiddleware = _multer.single("photo");

const fieldSchema = z.object({
  key:      z.string().min(1).max(50).regex(/^[a-zA-Z][a-zA-Z0-9_]*$/),
  label:    z.string().min(1).max(100),
  type:     z.enum(["text", "textarea", "number", "date", "datetime", "select", "multiselect", "checkbox", "image"]),
  required: z.boolean().default(false),
  options:  z.array(z.string().min(1).max(200)).optional(),
});

function validateFieldKeys(fields) {
  const keys = fields.map((f) => f.key);
  if (new Set(keys).size !== keys.length) return "Chaves de campo duplicadas";
  const emptyOptionsField = fields.find(
    (f) => (f.type === "select" || f.type === "multiselect") && (f.options?.length ?? 0) === 0
  );
  if (emptyOptionsField) return `O campo "${emptyOptionsField.label || emptyOptionsField.key}" precisa de ao menos uma opção`;
  return null;
}

// ── Departamentos ───────────────────────────────────────────────────────────

function fmtDepartment(d) {
  return {
    id: d.id,
    name: d.name,
    photo: catalogPhotoUrl("department", d.id, d.photo),
    sortOrder: d.sortOrder,
    active: d.active,
    createdAt: d.createdAt,
    categoryCount: d._count?.categories ?? undefined,
  };
}

const departmentSchema = z.object({
  name:      z.string().min(2).max(100),
  sortOrder: z.number().int().default(0),
  active:    z.boolean().default(true),
});

export async function listDepartments(req, res) {
  const { includeInactive } = req.query;
  const where = includeInactive === "true" ? {} : { active: true };
  const rows = await prisma.assetDepartment.findMany({
    where,
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    include: { _count: { select: { categories: true } } },
  });
  res.json(rows.map(fmtDepartment));
}

export async function createDepartment(req, res) {
  const parsed = departmentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Dados inválidos", details: parsed.error.issues });
  const created = await prisma.assetDepartment.create({ data: parsed.data });
  res.status(201).json(fmtDepartment(created));
}

export async function updateDepartment(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
  const existing = await prisma.assetDepartment.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Departamento não encontrado" });

  const parsed = departmentSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Dados inválidos", details: parsed.error.issues });
  const updated = await prisma.assetDepartment.update({ where: { id }, data: parsed.data });
  res.json(fmtDepartment(updated));
}

export async function deleteDepartment(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
  const existing = await prisma.assetDepartment.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Departamento não encontrado" });

  const inUse = await prisma.assetCategory.count({ where: { departmentId: id } });
  if (inUse > 0) return res.status(400).json({ error: `Este departamento tem ${inUse} categoria(s). Remova-as antes de excluir.` });

  await prisma.assetDepartment.delete({ where: { id } });
  res.status(204).end();
}

export async function uploadDepartmentPhoto(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
  const existing = await prisma.assetDepartment.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Departamento não encontrado" });
  if (!req.file) return res.status(400).json({ error: "Nenhuma imagem enviada" });

  const filename = await saveCatalogPhoto(req.file.buffer, "department", id);
  const updated = await prisma.assetDepartment.update({ where: { id }, data: { photo: filename } });
  res.json(fmtDepartment(updated));
}

export async function deleteDepartmentPhoto(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
  const existing = await prisma.assetDepartment.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Departamento não encontrado" });

  await deleteCatalogPhoto("department", id);
  const updated = await prisma.assetDepartment.update({ where: { id }, data: { photo: null } });
  res.json(fmtDepartment(updated));
}

// ── Categorias ───────────────────────────────────────────────────────────────

function fmtCategory(c) {
  return {
    id: c.id,
    departmentId: c.departmentId,
    name: c.name,
    photo: catalogPhotoUrl("category", c.id, c.photo),
    sortOrder: c.sortOrder,
    active: c.active,
    createdAt: c.createdAt,
    subcategoryCount: c._count?.subcategories ?? undefined,
  };
}

const categorySchema = z.object({
  departmentId: z.number().int().positive(),
  name:         z.string().min(2).max(100),
  sortOrder:    z.number().int().default(0),
  active:       z.boolean().default(true),
});

export async function listCategories(req, res) {
  const { departmentId, includeInactive } = req.query;
  const where = includeInactive === "true" ? {} : { active: true };
  if (departmentId && !isNaN(Number(departmentId))) where.departmentId = Number(departmentId);
  const rows = await prisma.assetCategory.findMany({
    where,
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    include: { _count: { select: { subcategories: true } } },
  });
  res.json(rows.map(fmtCategory));
}

export async function createCategory(req, res) {
  const parsed = categorySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Dados inválidos", details: parsed.error.issues });

  const dept = await prisma.assetDepartment.findUnique({ where: { id: parsed.data.departmentId } });
  if (!dept) return res.status(400).json({ error: "Departamento não encontrado" });

  const created = await prisma.assetCategory.create({ data: parsed.data });
  res.status(201).json(fmtCategory(created));
}

export async function updateCategory(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
  const existing = await prisma.assetCategory.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Categoria não encontrada" });

  const parsed = categorySchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Dados inválidos", details: parsed.error.issues });

  if (parsed.data.departmentId) {
    const dept = await prisma.assetDepartment.findUnique({ where: { id: parsed.data.departmentId } });
    if (!dept) return res.status(400).json({ error: "Departamento não encontrado" });
  }

  const updated = await prisma.assetCategory.update({ where: { id }, data: parsed.data });
  res.json(fmtCategory(updated));
}

export async function deleteCategory(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
  const existing = await prisma.assetCategory.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Categoria não encontrada" });

  const inUse = await prisma.assetSubcategory.count({ where: { categoryId: id } });
  if (inUse > 0) return res.status(400).json({ error: `Esta categoria tem ${inUse} subcategoria(s). Remova-as antes de excluir.` });

  await prisma.assetCategory.delete({ where: { id } });
  res.status(204).end();
}

export async function uploadCategoryPhoto(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
  const existing = await prisma.assetCategory.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Categoria não encontrada" });
  if (!req.file) return res.status(400).json({ error: "Nenhuma imagem enviada" });

  const filename = await saveCatalogPhoto(req.file.buffer, "category", id);
  const updated = await prisma.assetCategory.update({ where: { id }, data: { photo: filename } });
  res.json(fmtCategory(updated));
}

export async function deleteCategoryPhoto(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
  const existing = await prisma.assetCategory.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Categoria não encontrada" });

  await deleteCatalogPhoto("category", id);
  const updated = await prisma.assetCategory.update({ where: { id }, data: { photo: null } });
  res.json(fmtCategory(updated));
}

// ── Subcategorias ──────────────────────────────────────────────────────────────

function fmtSubcategory(s) {
  return {
    id: s.id,
    categoryId: s.categoryId,
    name: s.name,
    photo: catalogPhotoUrl("subcategory", s.id, s.photo),
    fields: s.fields ?? [],
    sortOrder: s.sortOrder,
    active: s.active,
    createdAt: s.createdAt,
    assetCount: s._count?.assets ?? undefined,
  };
}

const subcategorySchema = z.object({
  categoryId: z.number().int().positive(),
  name:       z.string().min(2).max(100),
  fields:     z.array(fieldSchema).default([]),
  sortOrder:  z.number().int().default(0),
  active:     z.boolean().default(true),
});

export async function listSubcategories(req, res) {
  const { categoryId, departmentId, includeInactive } = req.query;
  const where = includeInactive === "true" ? {} : { active: true };
  if (categoryId && !isNaN(Number(categoryId))) where.categoryId = Number(categoryId);
  else if (departmentId && !isNaN(Number(departmentId))) where.category = { departmentId: Number(departmentId) };
  const rows = await prisma.assetSubcategory.findMany({
    where,
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    include: { _count: { select: { assets: true } } },
  });
  res.json(rows.map(fmtSubcategory));
}

export async function createSubcategory(req, res) {
  const parsed = subcategorySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Dados inválidos", details: parsed.error.issues });

  const fieldError = validateFieldKeys(parsed.data.fields);
  if (fieldError) return res.status(400).json({ error: fieldError });

  const category = await prisma.assetCategory.findUnique({ where: { id: parsed.data.categoryId } });
  if (!category) return res.status(400).json({ error: "Categoria não encontrada" });

  const created = await prisma.assetSubcategory.create({ data: parsed.data });
  res.status(201).json(fmtSubcategory(created));
}

export async function updateSubcategory(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
  const existing = await prisma.assetSubcategory.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Subcategoria não encontrada" });

  const parsed = subcategorySchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Dados inválidos", details: parsed.error.issues });

  if (parsed.data.fields) {
    const fieldError = validateFieldKeys(parsed.data.fields);
    if (fieldError) return res.status(400).json({ error: fieldError });
  }
  if (parsed.data.categoryId) {
    const category = await prisma.assetCategory.findUnique({ where: { id: parsed.data.categoryId } });
    if (!category) return res.status(400).json({ error: "Categoria não encontrada" });
  }

  const updated = await prisma.assetSubcategory.update({ where: { id }, data: parsed.data });
  res.json(fmtSubcategory(updated));
}

export async function deleteSubcategory(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
  const existing = await prisma.assetSubcategory.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Subcategoria não encontrada" });

  const inUse = await prisma.asset.count({ where: { subcategoryId: id } });
  if (inUse > 0) return res.status(400).json({ error: `Esta subcategoria tem ${inUse} item(ns). Mova-os para outra subcategoria antes de excluir.` });

  await prisma.assetSubcategory.delete({ where: { id } });
  res.status(204).end();
}

export async function uploadSubcategoryPhoto(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
  const existing = await prisma.assetSubcategory.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Subcategoria não encontrada" });
  if (!req.file) return res.status(400).json({ error: "Nenhuma imagem enviada" });

  const filename = await saveCatalogPhoto(req.file.buffer, "subcategory", id);
  const updated = await prisma.assetSubcategory.update({ where: { id }, data: { photo: filename } });
  res.json(fmtSubcategory(updated));
}

export async function deleteSubcategoryPhoto(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
  const existing = await prisma.assetSubcategory.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Subcategoria não encontrada" });

  await deleteCatalogPhoto("subcategory", id);
  const updated = await prisma.assetSubcategory.update({ where: { id }, data: { photo: null } });
  res.json(fmtSubcategory(updated));
}
