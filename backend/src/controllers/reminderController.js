import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { GTI_SECTOR } from "../utils/sector.js";

const reminderInclude = { createdBy: { select: { id: true, name: true } } };

const FULL_STAFF_ROLES = ["TECHNICIAN", "ADMIN"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// GET /reminders?from=YYYY-MM-DD&to=YYYY-MM-DD
// Agenda compartilhada entre técnicos/admin (todos os lembretes) — demais usuários
// (CHEFE_SETOR, USER) só enxergam os lembretes marcados como isPublic.
export async function listReminders(req, res) {
  try {
    const { from, to } = req.query;
    if (!from || !to) return res.status(400).json({ error: "Parâmetros 'from' e 'to' são obrigatórios" });
    if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
      return res.status(400).json({ error: "Parâmetros 'from'/'to' devem estar no formato YYYY-MM-DD" });
    }

    const isFullStaff = FULL_STAFF_ROLES.includes(req.user.role);

    const reminders = await prisma.calendarReminder.findMany({
      where: {
        sectorCode: GTI_SECTOR,
        date: { gte: new Date(`${from}T00:00:00`), lte: new Date(`${to}T23:59:59.999`) },
        ...(isFullStaff ? {} : { isPublic: true }),
      },
      include: reminderInclude,
      orderBy: { date: "asc" },
    });

    res.json(reminders);
  } catch (e) {
    console.error("listReminders:", e);
    res.status(500).json({ error: "Erro ao listar lembretes" });
  }
}

const createSchema = z.object({
  title: z.string().trim().min(1, "Informe um título").max(120),
  note:  z.string().trim().max(1000).optional().nullable(),
  date:  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida"),
  color: z.string().trim().max(20).optional(),
  isPublic: z.boolean().optional(),
  isAnnouncement: z.boolean().optional(),
});

// POST /reminders
export async function createReminder(req, res) {
  try {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Dados inválidos" });
    }
    const { title, note, date, color, isPublic, isAnnouncement } = parsed.data;

    const reminder = await prisma.calendarReminder.create({
      data: {
        title,
        note: note || null,
        date: new Date(`${date}T00:00:00`),
        color: color || undefined,
        isPublic: isPublic ?? false,
        // Anúncio só faz sentido se o lembrete também for público — GET /announcements exige os dois
        isAnnouncement: (isPublic ?? false) && (isAnnouncement ?? false),
        sectorCode: GTI_SECTOR,
        createdById: req.user.id,
      },
      include: reminderInclude,
    });

    // Emite só um sinal de invalidação (sem título/nota/cor) — o socket é global,
    // sem salas por papel, então o payload completo vazaria o conteúdo de lembretes
    // não-públicos para todo mundo conectado (inclusive USER/CHEFE_SETOR). Quem
    // escuta deve reconsultar GET /reminders, que já aplica o filtro de isPublic.
    req.app.get("io")?.emit("reminder:created", { id: reminder.id });
    res.status(201).json(reminder);
  } catch (e) {
    console.error("createReminder:", e);
    res.status(500).json({ error: "Erro ao criar lembrete" });
  }
}

// GET /announcements
// Rota pública (sem autenticação) — retorna exclusivamente lembretes marcados como
// isPublic E isAnnouncement, e só no dia em que o evento acontece (data == hoje).
// Não aceita from/to: um anúncio não deve continuar aparecendo antes/depois do seu dia.
export async function listAnnouncements(req, res) {
  try {
    const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date());
    const dayStart = new Date(`${todayStr}T00:00:00`);
    const dayEnd   = new Date(`${todayStr}T23:59:59.999`);

    const announcements = await prisma.calendarReminder.findMany({
      where: { sectorCode: GTI_SECTOR, isPublic: true, isAnnouncement: true, date: { gte: dayStart, lte: dayEnd } },
      include: reminderInclude,
      orderBy: { date: "asc" },
    });

    res.json(announcements);
  } catch (e) {
    console.error("listAnnouncements:", e);
    res.status(500).json({ error: "Erro ao listar anúncios" });
  }
}

// DELETE /reminders/:id
export async function deleteReminder(req, res) {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });

    const reminder = await prisma.calendarReminder.findUnique({ where: { id } });
    if (!reminder || reminder.sectorCode !== GTI_SECTOR) return res.status(404).json({ error: "Lembrete não encontrado" });
    if (req.user.role !== "ADMIN" && reminder.createdById !== req.user.id) {
      return res.status(403).json({ error: "Apenas o autor ou um admin pode excluir este lembrete" });
    }

    await prisma.calendarReminder.delete({ where: { id } });
    req.app.get("io")?.emit("reminder:deleted", { id });
    res.json({ ok: true });
  } catch (e) {
    console.error("deleteReminder:", e);
    res.status(500).json({ error: "Erro ao excluir lembrete" });
  }
}
