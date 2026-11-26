import { prisma } from "../config/prisma.js";
import { getSlaPolicy, formatSla, SLA_SELECT } from "./sla.js";
import { businessMsBetween, compileCalendar, fmtBusinessMin, slaBreached, slaView } from "./slaCore.js";
import {
  COLOR, DISCORD_NUCLEOS, cut, discordBaseUrl, discordReady, escapeMd, getDiscordConfig, queueDiscord, ticketUrl, unix,
} from "./discord.js";

// Resumo do dia no canal de cada núcleo (Sistema → Discord): a fila agora (estourados, vencendo hoje, sem
// responsável, pausados) e o balanço do dia útil anterior. Sai uma vez por dia no horário escolhido (Manaus);
// se o servidor estiver fora nessa hora, sai quando voltar, até LATE_LIMIT_MIN depois — nunca à tarde.

const OFFSET_MS = 4 * 3600 * 1000; // Manaus: UTC-4, sem horário de verão
const DAY_MS = 24 * 3600 * 1000;
const LATE_LIMIT_MIN = 4 * 60;
const LAST_KEY = "DISCORD_DIGEST_LAST";
const LIST_MAX = 8;
const OPEN_STATUSES = ["OPEN", "VIEWED", "EN_ROUTE", "IN_SERVICE", "PAUSADO", "MANUTENCAO"];
const PAUSED = ["PAUSADO", "MANUTENCAO"];
const WEEKDAY = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

// Dia de Manaus: "AAAA-MM-DD", minutos desde a meia-noite e dia da semana
export function manausDay(now) {
  const local = new Date(new Date(now).getTime() - OFFSET_MS);
  return { date: local.toISOString().slice(0, 10), minutes: local.getUTCHours() * 60 + local.getUTCMinutes(), weekday: local.getUTCDay() };
}
const dayStart = (date) => new Date(`${date}T00:00:00-04:00`);
const addDays = (date, n) => new Date(dayStart(date).getTime() + n * DAY_MS - OFFSET_MS).toISOString().slice(0, 10);
const weekdayOf = (date) => new Date(`${date}T12:00:00Z`).getUTCDay();
const ddmm = (date) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
const toMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

// Dia útil pelo expediente do SLA (dias com turno, fora os feriados). Em 24x7 ou sem turnos, segunda a sexta.
export function isWorkday(calendar, date) {
  const holidays = calendar?.holidays ?? [];
  if (holidays.some((h) => (h.yearly ? h.date.slice(5) === date.slice(5) : h.date === date))) return false;
  const week = calendar?.week ?? {};
  const anyShift = Object.values(week).some((w) => Array.isArray(w) && w.length);
  const wd = weekdayOf(date);
  if (calendar?.mode === "24X7" || !anyShift) return wd >= 1 && wd <= 5;
  return Array.isArray(week[wd]) && week[wd].length > 0;
}

// Período do balanço: o dia útil anterior até hoje (segunda cobre desde sexta, com o fim de semana)
export function digestPeriod(today, calendar, skipOffDays) {
  let from = addDays(today, -1);
  if (skipOffDays) {
    for (let i = 0; i < 10 && !isWorkday(calendar, from); i++) from = addDays(from, -1);
  }
  return { from, to: today, fromAt: dayStart(from), toAt: dayStart(today) };
}

const TICKET_FIELDS = {
  id: true, ticketNumber: true, status: true, priority: true, department: true, openedAt: true, assignedTechId: true,
  pausedAt: true, completedAt: true, nucleoResponsavel: true, ...SLA_SELECT,
  category: { select: { name: true } }, subcategory: { select: { name: true } }, assignedTech: { select: { name: true } },
  pauseFlag: { select: { label: true } },
};

const ago = (date) => `<t:${unix(date)}:R>`;
const subject = (t) => escapeMd(cut(t.subcategory?.name ?? t.category?.name ?? "Chamado", 40));
const where = (t) => escapeMd(cut(t.department || "—", 30));
const ref = (t, base) => {
  const url = ticketUrl(t, base);
  return url ? `[${t.ticketNumber}](${url})` : t.ticketNumber;
};
const pauseName = (t) => (t.status === "MANUTENCAO" ? "Em manutenção" : t.pauseFlag?.label ?? "Pausado");

function listSection(title, rows, line) {
  if (rows.length === 0) return [];
  const out = [title, ...rows.slice(0, LIST_MAX).map(line)];
  if (rows.length > LIST_MAX) out.push(`… e mais ${rows.length - LIST_MAX}`);
  return [...out, ""];
}

// Tudo o que o resumo de um núcleo mostra, já calculado (separado do texto para os testes)
export async function digestData(nucleo, now, policy, period) {
  const cal = compileCalendar(policy.calendar);
  const tomorrow = dayStart(addDays(manausDay(now).date, 1));
  const approved = { approvalStatus: { in: ["NOT_REQUIRED", "APPROVED"] } };

  const [open, opened, completed, reopened, responded, osOpen, osDone] = await Promise.all([
    prisma.ticket.findMany({ where: { nucleoResponsavel: nucleo, status: { in: OPEN_STATUSES }, ...approved }, select: TICKET_FIELDS, orderBy: { openedAt: "asc" } }),
    prisma.ticket.findMany({ where: { nucleoResponsavel: nucleo, openedAt: { gte: period.fromAt, lt: period.toAt } }, select: { category: { select: { name: true } } } }),
    prisma.ticket.findMany({ where: { nucleoResponsavel: nucleo, status: "COMPLETED", completedAt: { gte: period.fromAt, lt: period.toAt } }, select: { status: true, completedAt: true, pausedAt: true, slaStartAt: true, slaDeadline: true } }),
    prisma.ticket.count({ where: { nucleoResponsavel: nucleo, reopenedAt: { gte: period.fromAt, lt: period.toAt } } }),
    prisma.ticket.findMany({ where: { nucleoResponsavel: nucleo, slaStartAt: { not: null }, slaRespondedAt: { gte: period.fromAt, lt: period.toAt } }, select: { slaStartAt: true, slaRespondedAt: true } }),
    workOrdersOf(nucleo, { status: { in: ["ABERTA", "EM_ANDAMENTO"] } }),
    workOrdersOf(nucleo, { status: "CONCLUIDA", concludedAt: { gte: period.fromAt, lt: period.toAt } }),
  ]);

  const late = [];
  const dueToday = [];
  for (const t of open) {
    if (!policy.enabled || PAUSED.includes(t.status)) continue;
    const view = slaView({ status: t.status, pausedAt: t.pausedAt, completedAt: t.completedAt, sla: formatSla(t) }, now, cal, policy.warnPct);
    if (!view) continue;
    if (view.resolve?.status === "late" || view.response?.status === "late") late.push(t);
    else if (t.slaDeadline && t.slaDeadline < tomorrow) dueToday.push(t);
  }
  late.sort((a, b) => (a.slaDeadline ?? 0) - (b.slaDeadline ?? 0));
  dueToday.sort((a, b) => a.slaDeadline - b.slaDeadline);

  const tracked = completed.filter((t) => t.slaStartAt && t.slaDeadline);
  const counts = new Map();
  for (const t of opened) counts.set(t.category?.name ?? "Outros", (counts.get(t.category?.name ?? "Outros") ?? 0) + 1);
  const avgResponse = responded.length
    ? Math.round(responded.reduce((s, t) => s + businessMsBetween(cal, t.slaStartAt, t.slaRespondedAt), 0) / responded.length / 60000)
    : null;

  return {
    open: open.length,
    late, dueToday,
    unassigned: open.filter((t) => !t.assignedTechId && !PAUSED.includes(t.status)),
    paused: open.filter((t) => PAUSED.includes(t.status)).sort((a, b) => (a.pausedAt ?? 0) - (b.pausedAt ?? 0)),
    yesterday: {
      opened: opened.length, completed: completed.length, reopened,
      slaTracked: tracked.length, slaMet: tracked.filter((t) => !slaBreached(t)).length,
      avgResponseMin: avgResponse,
      topCategories: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3),
    },
    os: { open: osOpen.length, inProgress: osOpen.filter((o) => o.status === "EM_ANDAMENTO").length, done: osDone.length },
  };
}

// OS do núcleo: o tipo diz para quais núcleos é; tipo sem núcleo vale pelo núcleo dos chamados ligados
async function workOrdersOf(nucleo, filter) {
  const rows = await prisma.workOrder.findMany({
    where: filter,
    select: { status: true, tipo: { select: { nucleos: true } }, tickets: { select: { ticket: { select: { nucleoResponsavel: true } } } } },
  });
  return rows.filter((o) => osNucleos(o).includes(nucleo));
}

export function osNucleos(os) {
  const fromType = Array.isArray(os.tipo?.nucleos) ? os.tipo.nucleos.filter((n) => DISCORD_NUCLEOS.includes(n)) : [];
  if (fromType.length) return fromType;
  return [...new Set((os.tickets ?? []).map((l) => l.ticket?.nucleoResponsavel).filter(Boolean))];
}

export function buildDigestMessage(nucleo, data, { today, period, base }) {
  const y = data.yesterday;
  const severe = data.late.length > 0;
  const head = [
    `**📋 Fila agora: ${data.open} em aberto**`,
    [
      data.late.length && `🔴 ${data.late.length} com SLA estourado`,
      data.dueToday.length && `🟡 ${data.dueToday.length} vencem hoje`,
      data.unassigned.length && `👤 ${data.unassigned.length} sem responsável`,
      data.paused.length && `⏸️ ${data.paused.length} pausados`,
    ].filter(Boolean).join(" · ") || (data.open ? "Tudo dentro do prazo e com responsável." : "Nenhum chamado em aberto 🎉"),
    "",
  ];

  const sections = [
    ...listSection("**🔴 Estourados / 🟡 vencendo hoje**", [...data.late, ...data.dueToday], (t) => {
      const lateNow = data.late.includes(t);
      const deadline = lateNow && t.slaResponseDeadline && !t.slaRespondedAt && t.slaResponseDeadline < (t.slaDeadline ?? Infinity) ? t.slaResponseDeadline : t.slaDeadline;
      return `${lateNow ? "🔴" : "🟡"} ${ref(t, base)} · ${subject(t)} · ${where(t)} · ${lateNow ? "venceu" : "vence"} ${ago(deadline)}`;
    }),
    ...listSection("**👤 Sem responsável** (mais antigos primeiro)", data.unassigned, (t) => `${ref(t, base)} · ${subject(t)} · ${where(t)} · aberto ${ago(t.openedAt)}`),
    ...listSection("**⏸️ Pausados**", data.paused, (t) => `${ref(t, base)} · *${escapeMd(cut(pauseName(t), 40))}* · ${subject(t)} · ${t.pausedAt ? `pausado ${ago(t.pausedAt)}` : "pausado"}`),
  ];

  const days = Math.round((period.toAt - period.fromAt) / DAY_MS);
  const label = days <= 1 ? `Ontem (${ddmm(period.from)})` : `Desde ${WEEKDAY[weekdayOf(period.from)]} (${ddmm(period.from)}–${ddmm(addDays(period.to, -1))})`;
  const balance = [
    `**📊 ${label}**`,
    `${y.opened} abertos · ${y.completed} concluídos${y.reopened ? ` · ${y.reopened} reabertos` : ""}`,
    ...(y.slaTracked ? [`SLA: ${y.slaMet} de ${y.slaTracked} no prazo (${Math.round((y.slaMet / y.slaTracked) * 100)}%)`] : []),
    ...(y.avgResponseMin != null ? [`1º atendimento médio: ${fmtBusinessMin(y.avgResponseMin)} (tempo útil)`] : []),
    ...(y.topCategories.length ? [`Mais pedidos: ${y.topCategories.map(([n, c]) => `${escapeMd(cut(n, 30))} (${c})`).join(", ")}`] : []),
    ...(data.os.open || data.os.done ? [`🛠️ OS: ${data.os.open} em aberto (${data.os.inProgress} em andamento) · ${data.os.done} concluídas`] : []),
  ];

  return {
    content: `☀️ **Resumo do dia — ${nucleo}** · ${WEEKDAY[weekdayOf(today)]}, ${ddmm(today)}`,
    embeds: [{
      description: cut([...head, ...sections, ...balance].join("\n"), 4096),
      color: severe ? COLOR.breach : data.dueToday.length ? COLOR.warn : COLOR.ok,
      footer: { text: `HubGTI · ${nucleo}` },
      timestamp: new Date().toISOString(),
    }],
    components: [],
    // O resumo é diário e previsível: nunca marca ninguém
    allowed_mentions: { parse: [] },
  };
}

// Monta e põe na fila o resumo de cada núcleo com canal. only = lista de núcleos (botão "Enviar agora").
export async function sendDiscordDigest(now = new Date(), { cfg, only } = {}) {
  const config = cfg ?? (await getDiscordConfig());
  const policy = await getSlaPolicy();
  const today = manausDay(now).date;
  const period = digestPeriod(today, policy.calendar, config.digest.skipOffDays);
  const base = await discordBaseUrl();
  const sent = [];
  for (const nucleo of DISCORD_NUCLEOS) {
    const channelId = config.channels[nucleo];
    if (!channelId || (only && !only.includes(nucleo))) continue;
    const data = await digestData(nucleo, now, policy, period);
    await queueDiscord({ channelId, kind: "digest", body: buildDigestMessage(nucleo, data, { today, period, base }) });
    sent.push(nucleo);
  }
  return sent;
}

// Chamado a cada minuto pelo job. Grava o dia antes de enviar (só um processo ganha), então um reinício
// não repete o resumo.
export async function maybeSendDigest(now = new Date()) {
  const cfg = await getDiscordConfig();
  if (!discordReady(cfg, "digest")) return false;
  const { date, minutes } = manausDay(now);
  const at = toMin(cfg.digest.time);
  if (minutes < at || minutes >= at + LATE_LIMIT_MIN) return false;
  if (cfg.digest.skipOffDays && !isWorkday((await getSlaPolicy()).calendar, date)) return false;

  await prisma.configFlag.upsert({ where: { key: LAST_KEY }, update: {}, create: { key: LAST_KEY, value: "" } });
  const { count } = await prisma.configFlag.updateMany({ where: { key: LAST_KEY, NOT: { value: date } }, data: { value: date } });
  if (count === 0) return false;
  await sendDiscordDigest(now, { cfg });
  return true;
}
