import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { createAuditLog } from "./auditController.js";

// Catálogo de flags criado pelo ADMIN (nome, cor, quando usar, ativa, ordem). Usado pelas flags de
// pausa dos chamados (TicketFlag) e pelas flags das OS (WorkOrderFlagType). Cada uso informa a
// tabela, os nomes reservados, como contar o uso e o rótulo da auditoria.

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const schema = z.object({
  label: z.string().trim().min(2, "Informe o nome (mín. 2 caracteres)").max(40, "Nome com até 40 caracteres"),
  color: z.string().regex(COLOR_RE, "Cor inválida"),
  description: z.string().trim().max(200, "Descrição com até 200 caracteres").optional().nullable(),
  active: z.boolean().optional(),
});

const invalid = (res, err) => res.status(400).json({ error: err.issues?.[0]?.message ?? "Dados inválidos" });

const fmt = (f, usage) => ({
  id: f.id, label: f.label, color: f.color, description: f.description ?? null, active: f.active, sortOrder: f.sortOrder,
  ...(usage ? { tickets: usage.total[f.id] ?? 0, pausedNow: usage.now[f.id] ?? 0, uses: usage.total[f.id] ?? 0, activeNow: usage.now[f.id] ?? 0 } : {}),
});

// model: delegate do Prisma · reserved: nomes que não podem ser usados (minúsculas) · usage(): { total, now }
// por id · used(id): quantos registros usam a flag · audit: prefixo da ação e nome no texto
export function flagCatalog({ model, reserved = [], usage, used, audit }) {
  async function labelTaken(label, exceptId = null) {
    if (reserved.includes(label.toLowerCase())) return "Já existe uma flag padrão com esse nome";
    const same = await model().findFirst({ where: { label, ...(exceptId ? { id: { not: exceptId } } : {}) } });
    return same ? "Já existe uma flag com esse nome" : null;
  }
  const log = (req, action, id, details) => createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: `${audit.action}_${action}`, targetType: audit.target, targetId: String(id), details,
  });

  return {
    // GET — ativas, na ordem; ?all=1 (ADMIN): também as desativadas, com o uso
    async list(req, res) {
      const all = req.query.all === "1" && req.user.role === "ADMIN";
      const flags = await model().findMany({ where: all ? {} : { active: true }, orderBy: [{ sortOrder: "asc" }, { label: "asc" }] });
      if (!all) return res.json(flags.map((f) => fmt(f)));
      const counts = await usage();
      res.json(flags.map((f) => fmt(f, counts)));
    },
    async create(req, res) {
      const parsed = schema.safeParse(req.body ?? {});
      if (!parsed.success) return invalid(res, parsed.error);
      const { label, color, description } = parsed.data;
      const taken = await labelTaken(label);
      if (taken) return res.status(409).json({ error: taken });
      const last = await model().aggregate({ _max: { sortOrder: true } });
      const flag = await model().create({ data: { label, color, description: description || null, sortOrder: (last._max.sortOrder ?? -1) + 1 } });
      await log(req, "CREATE", flag.id, `${audit.noun} "${label}" criada`);
      res.status(201).json(fmt(flag));
    },
    async update(req, res) {
      const id = Number(req.params.id);
      const flag = await model().findUnique({ where: { id } });
      if (!flag) return res.status(404).json({ error: "Flag não encontrada" });
      const parsed = schema.partial().safeParse(req.body ?? {});
      if (!parsed.success) return invalid(res, parsed.error);
      const data = parsed.data;
      if (data.label && data.label !== flag.label) {
        const taken = await labelTaken(data.label, id);
        if (taken) return res.status(409).json({ error: taken });
      }
      if ("description" in data) data.description = data.description || null;
      const updated = await model().update({ where: { id }, data });
      const what = data.active === false ? "desativada" : data.active === true ? "reativada" : "alterada";
      await log(req, "UPDATE", id, `${audit.noun} "${updated.label}" ${what}`);
      res.json(fmt(updated));
    },
    // Só a que nunca foi usada some; usada vira desativada (o histórico continua com o nome)
    async remove(req, res) {
      const id = Number(req.params.id);
      const flag = await model().findUnique({ where: { id } });
      if (!flag) return res.status(404).json({ error: "Flag não encontrada" });
      const count = await used(id);
      if (count > 0) {
        await model().update({ where: { id }, data: { active: false } });
        await log(req, "UPDATE", id, `${audit.noun} "${flag.label}" desativada (já usada ${count} vez(es))`);
        return res.json({ ok: true, deactivated: true, tickets: count, uses: count });
      }
      await model().delete({ where: { id } });
      await log(req, "DELETE", id, `${audit.noun} "${flag.label}" excluída`);
      res.json({ ok: true, deleted: true });
    },
    async reorder(req, res) {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isInteger) : null;
      if (!ids?.length) return res.status(400).json({ error: "Lista de flags inválida" });
      if ((await model().count({ where: { id: { in: ids } } })) !== ids.length) return res.status(400).json({ error: "Flags inválidas" });
      await prisma.$transaction(ids.map((id, i) => model().update({ where: { id }, data: { sortOrder: i } })));
      res.json({ ok: true });
    },
  };
}
