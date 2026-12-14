import { prisma } from "../config/prisma.js";
import { STAFF_ROOM } from "../utils/socketRooms.js";
import { getSlaPolicy, formatSla } from "../utils/sla.js";
import { compileCalendar, slaView } from "../utils/slaCore.js";
import { notifyUsers } from "../utils/notifications.js";
import { discordSla } from "../utils/discord.js";
import { adminRecipients, staffRecipients } from "../utils/notificationRecipients.js";

// Vigia os prazos dos chamados em aberto: marca o alerta ("vencendo"), o estouro do 1º atendimento e o da solução, e
// avisa quem atende. Cada marca é gravada uma vez (updateMany com a coluna ainda nula), então ninguém é avisado duas
// vezes pelo mesmo prazo — mesmo que o servidor reinicie no meio.

const CHECK_INTERVAL_MS = 2 * 60 * 1000;

const when = (d) => new Date(d).toLocaleString("pt-BR", { timeZone: "America/Manaus", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

async function gtiChiefs() {
  const users = await prisma.user.findMany({ where: { isGtiChief: true, active: true }, select: { id: true } });
  return users.map((u) => u.id);
}

// Quem atende; sem técnico, a equipe do núcleo. No estouro, também a gestão (ADMIN e chefe da GTI).
async function recipients(ticket, escalate) {
  const team = ticket.assignedTechId ? [ticket.assignedTechId] : await staffRecipients({ nucleoResponsavel: ticket.nucleoResponsavel });
  return escalate ? [...team, ...(await adminRecipients()), ...(await gtiChiefs())] : team;
}

// A reserva evita alertas concorrentes e só é confirmada se o evento for gravado.
async function claim(ticket, column, value, type, deadline, now) {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.ticket.updateMany({
      where: { id: ticket.id, [column]: null, status: ticket.status },
      data: { [column]: value },
    });
    if (count === 0) return false;
    await tx.ticketSlaEvent.create({ data: { ticketId: ticket.id, type, deadline, createdAt: value > now ? now : value } });
    return true;
  });
}

export async function checkSla(io, now = new Date()) {
  const alerts = [];
  try {
    return await checkDeadlines(io, now, alerts);
  } finally {
    // As marcas já gravadas não voltam: o que foi encontrado vai para o Discord mesmo se a passada falhar no meio
    await discordSla(alerts);
  }
}

async function checkDeadlines(io, now, alerts) {
  const policy = await getSlaPolicy();
  const done = { warned: 0, breached: 0, responseBreached: 0 };
  if (!policy.enabled) return done;
  const cal = compileCalendar(policy.calendar);

  const tickets = await prisma.ticket.findMany({
    where: {
      slaStartAt: { not: null },
      status: { in: ["OPEN", "VIEWED", "EN_ROUTE", "IN_SERVICE"] },
      OR: [{ slaBreachedAt: null }, { slaRespondedAt: null, slaResponseBreachedAt: null }],
    },
    include: { category: { select: { name: true } }, subcategory: { select: { name: true } } },
  });

  for (const t of tickets) {
    const view = slaView({ status: t.status, pausedAt: t.pausedAt, completedAt: t.completedAt, sla: formatSla(t) }, now, cal, policy.warnPct);
    if (!view) continue;
    const brief = [t.subcategory?.name ?? t.category?.name, t.department].filter(Boolean).join(" · ");
    const notice = { type: "sla", href: `/painel/chamado/${t.id}`, dedupeKey: `sla-${t.id}`, tag: `sla-${t.id}` };

    if (view.resolve?.status === "late" && !t.slaBreachedAt && await claim(t, "slaBreachedAt", t.slaDeadline, "BREACH", t.slaDeadline, now)) {
      done.breached++;
      alerts.push({ kind: "breach", ticketId: t.id });
      if (policy.notify.breach) {
        await notifyUsers(io, await recipients(t, policy.notify.escalate), { ...notice, title: `SLA estourado — ${t.ticketNumber}`, body: `${brief} · prazo era ${when(t.slaDeadline)}` });
      }
      io?.to(STAFF_ROOM).emit("ticket:sla", { ticketId: t.id, ticketNumber: t.ticketNumber });
      continue; // o aviso do estouro da solução já diz tudo
    }
    if (view.response?.status === "late" && !t.slaResponseBreachedAt && await claim(t, "slaResponseBreachedAt", t.slaResponseDeadline, "RESPONSE_BREACH", t.slaResponseDeadline, now)) {
      done.responseBreached++;
      alerts.push({ kind: "responseBreach", ticketId: t.id });
      if (policy.notify.breach) {
        await notifyUsers(io, await recipients(t, policy.notify.escalate), { ...notice, title: `1º atendimento atrasado — ${t.ticketNumber}`, body: `${brief} · ninguém assumiu até ${when(t.slaResponseDeadline)}` });
      }
      io?.to(STAFF_ROOM).emit("ticket:sla", { ticketId: t.id, ticketNumber: t.ticketNumber });
    }
    if (view.resolve?.status === "warn" && !t.slaWarnedAt && await claim(t, "slaWarnedAt", now, "WARN", t.slaDeadline, now)) {
      done.warned++;
      alerts.push({ kind: "warn", ticketId: t.id });
      if (policy.notify.warn) {
        await notifyUsers(io, await recipients(t, false), { ...notice, title: `SLA vencendo — ${t.ticketNumber}`, body: `${brief} · vence ${when(t.slaDeadline)}` });
      }
    }
  }
  return done;
}

let running = false;

export function startSlaJob(io) {
  const run = async () => {
    if (running) return;
    running = true;
    try { await checkSla(io); } catch (err) { console.error("Erro ao verificar SLA:", err); } finally { running = false; }
  };
  run();
  setInterval(run, CHECK_INTERVAL_MS);
}
