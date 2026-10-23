import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { createAuditLog } from "./auditController.js";

// Flags de pausa personalizadas dos chamados da GTI (ex.: "Aguardando peça", "Aguardando usuário").
// "Pausado" e "Em manutenção" continuam como status próprios; estas flags pausam o chamado em PAUSADO
// e só mudam o nome e a cor que aparecem nele. Quem atende escolhe; só o ADMIN cria e edita.

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
// Nomes das pausas que já existem: uma flag com o mesmo nome confundiria quem lê o quadro
const BUILT_IN = ["pausado", "em manutenção", "em manutencao", "manutenção", "manutencao"];

const flagSchema = z.object({
  label: z.string().trim().min(2, "Informe o nome (mín. 2 caracteres)").max(40, "Nome com até 40 caracteres"),
  color: z.string().regex(COLOR_RE, "Cor inválida"),
  description: z.string().trim().max(200, "Descrição com até 200 caracteres").optional().nullable(),
  active: z.boolean().optional(),
});

const fmt = (f, usage) => ({
  id: f.id, label: f.label, color: f.color, description: f.description ?? null, active: f.active, sortOrder: f.sortOrder,
  ...(usage ? { tickets: usage[f.id] ?? 0, pausedNow: usage.now?.[f.id] ?? 0 } : {}),
});

function invalid(res, err) {
  return res.status(400).json({ error: err.issues?.[0]?.message ?? "Dados inválidos" });
}

async function labelTaken(label, exceptId = null) {
  if (BUILT_IN.includes(label.toLowerCase())) return "Já existe uma pausa padrão com esse nome";
  const same = await prisma.ticketFlag.findFirst({ where: { label, ...(exceptId ? { id: { not: exceptId } } : {}) } });
  return same ? "Já existe uma flag com esse nome" : null;
}

// GET /ticket-flags — ativas, na ordem (quem pausa escolhe entre elas). ?all=1 (ADMIN): também as
// desativadas, com quantos chamados usaram e quantos estão pausados nela agora.
export async function listTicketFlags(req, res) {
  const all = req.query.all === "1" && req.user.role === "ADMIN";
  const flags = await prisma.ticketFlag.findMany({
    where: all ? {} : { active: true },
    orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
  });
  if (!all) return res.json(flags.map((f) => fmt(f)));
  const [used, now] = await Promise.all([
    prisma.ticket.groupBy({ by: ["pauseFlagId"], where: { pauseFlagId: { not: null } }, _count: { _all: true } }),
    prisma.ticket.groupBy({ by: ["pauseFlagId"], where: { pauseFlagId: { not: null }, status: "PAUSADO" }, _count: { _all: true } }),
  ]);
  const usage = Object.fromEntries(used.map((g) => [g.pauseFlagId, g._count._all]));
  usage.now = Object.fromEntries(now.map((g) => [g.pauseFlagId, g._count._all]));
  res.json(flags.map((f) => fmt(f, usage)));
}

// POST /ticket-flags (ADMIN)
export async function createTicketFlag(req, res) {
  const parsed = flagSchema.safeParse(req.body ?? {});
  if (!parsed.success) return invalid(res, parsed.error);
  const { label, color, description } = parsed.data;
  const taken = await labelTaken(label);
  if (taken) return res.status(409).json({ error: taken });
  const last = await prisma.ticketFlag.aggregate({ _max: { sortOrder: true } });
  const flag = await prisma.ticketFlag.create({
    data: { label, color, description: description || null, sortOrder: (last._max.sortOrder ?? -1) + 1 },
  });
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "TICKET_FLAG_CREATE", targetType: "TicketFlag", targetId: String(flag.id),
    details: `Flag de pausa "${label}" criada`,
  });
  res.status(201).json(fmt(flag));
}

// PATCH /ticket-flags/:id (ADMIN) — nome, cor, descrição e ativa/desativada
export async function updateTicketFlag(req, res) {
  const id = Number(req.params.id);
  const flag = await prisma.ticketFlag.findUnique({ where: { id } });
  if (!flag) return res.status(404).json({ error: "Flag não encontrada" });
  const parsed = flagSchema.partial().safeParse(req.body ?? {});
  if (!parsed.success) return invalid(res, parsed.error);
  const data = parsed.data;
  if (data.label && data.label !== flag.label) {
    const taken = await labelTaken(data.label, id);
    if (taken) return res.status(409).json({ error: taken });
  }
  if ("description" in data) data.description = data.description || null;
  const updated = await prisma.ticketFlag.update({ where: { id }, data });
  const what = data.active === false ? "desativada" : data.active === true ? "reativada" : "alterada";
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "TICKET_FLAG_UPDATE", targetType: "TicketFlag", targetId: String(id),
    details: `Flag de pausa "${updated.label}" ${what}`,
  });
  req.app.get("io")?.emit("ticket:updated", { id: null });
  res.json(fmt(updated));
}

// DELETE /ticket-flags/:id (ADMIN) — só a que nunca foi usada; usada vira desativada (o histórico dos
// chamados continua mostrando o nome)
export async function deleteTicketFlag(req, res) {
  const id = Number(req.params.id);
  const flag = await prisma.ticketFlag.findUnique({ where: { id } });
  if (!flag) return res.status(404).json({ error: "Flag não encontrada" });
  const used = await prisma.ticket.count({ where: { pauseFlagId: id } });
  if (used > 0) {
    await prisma.ticketFlag.update({ where: { id }, data: { active: false } });
    await createAuditLog(prisma, {
      actorId: req.user.id, actorName: req.user.name, action: "TICKET_FLAG_UPDATE", targetType: "TicketFlag", targetId: String(id),
      details: `Flag de pausa "${flag.label}" desativada (já usada em ${used} chamado(s))`,
    });
    return res.json({ ok: true, deactivated: true, tickets: used });
  }
  await prisma.ticketFlag.delete({ where: { id } });
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name, action: "TICKET_FLAG_DELETE", targetType: "TicketFlag", targetId: String(id),
    details: `Flag de pausa "${flag.label}" excluída`,
  });
  res.json({ ok: true, deleted: true });
}

// PATCH /ticket-flags/reorder { ids } (ADMIN)
export async function reorderTicketFlags(req, res) {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isInteger) : null;
  if (!ids?.length) return res.status(400).json({ error: "Lista de flags inválida" });
  const count = await prisma.ticketFlag.count({ where: { id: { in: ids } } });
  if (count !== ids.length) return res.status(400).json({ error: "Flags inválidas" });
  await prisma.$transaction(ids.map((id, i) => prisma.ticketFlag.update({ where: { id }, data: { sortOrder: i } })));
  res.json({ ok: true });
}
