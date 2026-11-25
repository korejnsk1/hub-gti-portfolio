// Regras puras do SLA dos chamados: expediente (tempo útil), metas e situação de cada prazo.
// ESPELHADO: backend/src/utils/slaCore.js e frontend/src/features/sla/slaCore.js são idênticos (slaCore.test.js confere).
// Sem dependências e sem APIs recentes: roda igual no servidor e nos navegadores antigos.

const MIN = 60000;
const DAY = 86400000;
const MANAUS_OFFSET_MS = 4 * 3600000; // UTC-4, sem horário de verão

export const SLA_PRIORITIES = ["URGENT", "HIGH", "MEDIUM", "LOW"];

// Por que o prazo estourou (justificativa registrada pela equipe)
export const SLA_REASONS = [
  { key: "PECA", label: "Aguardando peça ou compra" },
  { key: "TERCEIRO", label: "Dependência de terceiro ou fornecedor" },
  { key: "SOLICITANTE", label: "Falta de retorno do solicitante" },
  { key: "ACESSO", label: "Sem acesso ao local ou equipamento" },
  { key: "DEMANDA", label: "Alta demanda da equipe" },
  { key: "COMPLEXIDADE", label: "Complexidade técnica" },
  { key: "CLASSIFICACAO", label: "Chamado classificado errado" },
  { key: "OUTRO", label: "Outro" },
];

// Ponto de partida das metas (minutos úteis). Só vale depois que o ADMIN ligar o SLA.
export const DEFAULT_SLA_POLICY = {
  enabled: false,
  startsAt: null,
  calendar: {
    mode: "BUSINESS",
    week: {
      0: [], 1: [["08:00", "17:00"]], 2: [["08:00", "17:00"]], 3: [["08:00", "17:00"]],
      4: [["08:00", "17:00"]], 5: [["08:00", "17:00"]], 6: [],
    },
    holidays: [],
  },
  targets: {
    URGENT: { response: 30, resolve: 240 },
    HIGH: { response: 60, resolve: 540 },
    MEDIUM: { response: 240, resolve: 1620 },
    LOW: { response: 540, resolve: 2700 },
  },
  warnPct: 75,
  goalPct: 90,
  showToRequester: false,
  notify: { warn: true, breach: true, escalate: true },
};

// ── Expediente ────────────────────────────────────────────────────────────────

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = (hhmm) => (hhmm === "24:00" ? 1440 : Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)));

// Horário válido de um turno; "24:00" só como fim
export const isTime = (v, end = false) => typeof v === "string" && (TIME_RE.test(v) || (end && v === "24:00"));

// Prepara o expediente para as contas. Sem nenhum turno (ou modo 24x7) o relógio nunca para.
export function compileCalendar(calendar) {
  const cal = calendar || DEFAULT_SLA_POLICY.calendar;
  const week = [];
  let any = false;
  for (let d = 0; d < 7; d++) {
    const windows = ((cal.week && cal.week[d]) || [])
      .filter((w) => isTime(w[0]) && isTime(w[1], true) && toMin(w[0]) < toMin(w[1]))
      .map((w) => [toMin(w[0]) * MIN, toMin(w[1]) * MIN])
      .sort((a, b) => a[0] - b[0]);
    if (windows.length) any = true;
    week.push(windows);
  }
  const holidays = {};
  (cal.holidays || []).forEach((h) => { holidays[h.yearly ? h.date.slice(5) : h.date] = true; });
  return { always: cal.mode === "24X7" || !any, week, holidays };
}

// Turnos (em ms UTC) do dia local que contém `ms`
function dayWindows(cal, dayStartLocal) {
  const iso = new Date(dayStartLocal).toISOString().slice(0, 10);
  if (cal.holidays[iso] || cal.holidays[iso.slice(5)]) return [];
  return cal.week[new Date(dayStartLocal).getUTCDay()]
    .map((w) => [dayStartLocal + w[0] + MANAUS_OFFSET_MS, dayStartLocal + w[1] + MANAUS_OFFSET_MS]);
}

const localDayStart = (ms) => Math.floor((ms - MANAUS_OFFSET_MS) / DAY) * DAY;
const toMs = (v) => (v instanceof Date ? v.getTime() : typeof v === "number" ? v : new Date(v).getTime());

// Limite das buscas dia a dia: só para nunca travar com um expediente sem dias úteis
const MAX_DAYS = 4000;

// Soma tempo útil a um instante (ms)
export function addBusinessMs(cal, from, amount) {
  const start = toMs(from);
  if (amount <= 0) return start;
  if (cal.always) return start + amount;
  let left = amount;
  let day = localDayStart(start);
  for (let i = 0; i < MAX_DAYS; i++, day += DAY) {
    const windows = dayWindows(cal, day);
    for (let j = 0; j < windows.length; j++) {
      const open = Math.max(windows[j][0], start);
      const size = windows[j][1] - open;
      if (size <= 0) continue;
      if (left <= size) return open + left;
      left -= size;
    }
  }
  return start + amount;
}

// Tempo útil (ms) entre dois instantes; 0 se `to` vier antes de `from`
export function businessMsBetween(cal, from, to) {
  const a = toMs(from);
  const b = toMs(to);
  if (b <= a) return 0;
  if (cal.always) return b - a;
  let total = 0;
  let day = localDayStart(a);
  for (let i = 0; i < MAX_DAYS && day + MANAUS_OFFSET_MS < b; i++, day += DAY) {
    const windows = dayWindows(cal, day);
    for (let j = 0; j < windows.length; j++) {
      const size = Math.min(windows[j][1], b) - Math.max(windows[j][0], a);
      if (size > 0) total += size;
    }
  }
  return total;
}

// Positivo enquanto falta tempo para o prazo, negativo depois dele (em ms úteis)
export function businessMsLeft(cal, at, deadline) {
  return toMs(at) <= toMs(deadline) ? businessMsBetween(cal, at, deadline) : -businessMsBetween(cal, deadline, at);
}

// Em expediente agora?
export function isOpenAt(cal, at) {
  if (cal.always) return true;
  const ms = toMs(at);
  return dayWindows(cal, localDayStart(ms)).some((w) => ms >= w[0] && ms < w[1]);
}

// Próxima abertura do expediente (ms); o próprio instante se já estiver aberto
export function nextOpenAt(cal, at) {
  const ms = toMs(at);
  if (isOpenAt(cal, ms)) return ms;
  let day = localDayStart(ms);
  for (let i = 0; i < MAX_DAYS; i++, day += DAY) {
    const next = dayWindows(cal, day).filter((w) => w[0] >= ms)[0];
    if (next) return next[0];
  }
  return ms;
}

// ── Metas ─────────────────────────────────────────────────────────────────────

// Metas (minutos úteis) de um chamado e de onde cada uma veio:
// subcategoria → categoria → prioridade. "Sem SLA" na subcategoria vale sempre; na categoria, só para as
// subcategorias que não têm prazo próprio.
export function resolveTargets(policy, { category, subcategory, priority }) {
  const none = { response: null, resolve: null, responseFrom: null, resolveFrom: null };
  const sub = subcategory || {};
  const cat = category || {};
  if (sub.slaExempt) return { ...none, exempt: true, exemptFrom: "subcategory" };
  if (cat.slaExempt && sub.slaHours == null && sub.slaResponseMinutes == null) {
    return { ...none, exempt: true, exemptFrom: "category" };
  }
  const base = (policy.targets && policy.targets[priority || "MEDIUM"]) || {};
  const out = { exempt: false, exemptFrom: null };
  if (sub.slaHours != null) { out.resolve = sub.slaHours * 60; out.resolveFrom = "subcategory"; }
  else if (cat.slaHours != null) { out.resolve = cat.slaHours * 60; out.resolveFrom = "category"; }
  else { out.resolve = base.resolve == null ? null : base.resolve; out.resolveFrom = base.resolve == null ? null : "priority"; }
  if (sub.slaResponseMinutes != null) { out.response = sub.slaResponseMinutes; out.responseFrom = "subcategory"; }
  else if (cat.slaResponseMinutes != null) { out.response = cat.slaResponseMinutes; out.responseFrom = "category"; }
  else { out.response = base.response == null ? null : base.response; out.responseFrom = base.response == null ? null : "priority"; }
  return out;
}

// Prazos a partir do início do relógio: meta + tempo útil parado
export function computeDeadline(cal, startAt, minutes, pausedSec) {
  if (!startAt || minutes == null) return null;
  return new Date(addBusinessMs(cal, startAt, minutes * MIN + (pausedSec || 0) * 1000));
}

// ── Situação ──────────────────────────────────────────────────────────────────

const PAUSED = ["PAUSADO", "MANUTENCAO"];

function target(cal, warnPct, { kind, minutes, deadline, doneAt, pausedSince, now }) {
  if (minutes == null || !deadline) return null;
  const end = doneAt || pausedSince || now;
  const leftMs = businessMsLeft(cal, end, deadline);
  const late = toMs(end) > toMs(deadline);
  const used = minutes > 0 ? Math.max(0, ((minutes * MIN - leftMs) / (minutes * MIN)) * 100) : 100;
  let status;
  if (doneAt) status = late ? "missed" : "met";
  else if (late) status = "late";
  else if (pausedSince) status = "paused";
  else status = used >= warnPct ? "warn" : "ok";
  const round = leftMs >= 0 ? Math.floor : Math.ceil;
  const leftMin = round(leftMs / MIN);
  return { kind, status, minutes, deadline, doneAt: doneAt || null, leftMin, elapsedMin: Math.max(0, minutes - leftMin), pct: Math.floor(used), paused: !!pausedSince && !doneAt };
}

// Situação do SLA de um chamado. `t` = { status, pausedAt, completedAt, sla: { startAt, responseMinutes,
// resolveMinutes, responseDeadline, deadline, respondedAt } }. Devolve null sem SLA (ou cancelado):
//   { response, resolve, main } — `main` é o prazo que interessa agora (1º atendimento enquanto ninguém
//   atendeu; depois, a solução). status: ok | warn | late | paused (correndo) · met | missed (encerrado)
export function slaView(t, now, cal, warnPct) {
  const s = t && t.sla;
  if (!s || !s.startAt || t.status === "CANCELADO") return null;
  const at = toMs(now);
  const done = t.status === "COMPLETED" && t.completedAt ? t.completedAt : null;
  // O relógio de quem já estava pausado quando o SLA começou fica parado no início
  const pausedSince = !done && PAUSED.indexOf(t.status) >= 0 && t.pausedAt
    ? new Date(Math.max(toMs(t.pausedAt), toMs(s.startAt))) : null;
  const response = target(cal, warnPct, {
    kind: "response", minutes: s.responseMinutes, deadline: s.responseDeadline, doneAt: s.respondedAt || done, pausedSince, now: at,
  });
  const resolve = target(cal, warnPct, {
    kind: "resolve", minutes: s.resolveMinutes, deadline: s.deadline, doneAt: done, pausedSince, now: at,
  });
  if (!response && !resolve) return null;
  const waitingResponse = response && !response.doneAt;
  // Com a solução já estourada, é ela que manda mesmo sem 1º atendimento
  const main = waitingResponse && !(resolve && resolve.status === "late") ? response : (resolve || response);
  return { response, resolve, main };
}

// Solução fora do prazo, direto da linha do banco; null = sem SLA. Pausado/cancelado só conta se estourou antes.
export function slaBreached(t, now) {
  if (!t.slaStartAt || !t.slaDeadline || t.status === "CANCELADO") return null;
  const end = t.status === "COMPLETED" && t.completedAt ? t.completedAt
    : PAUSED.indexOf(t.status) >= 0 && t.pausedAt ? t.pausedAt : (now || Date.now());
  return toMs(end) > toMs(t.slaDeadline);
}

// Ordem de urgência para listas: estourados (os mais atrasados primeiro), depois quem vence antes
export function slaSortKey(view) {
  if (!view || !view.main || view.main.doneAt) return Infinity;
  const m = view.main;
  if (m.status === "paused") return 1e12 + toMs(m.deadline);
  return m.status === "late" ? m.leftMin - 1e9 : m.leftMin;
}

// ── Texto ─────────────────────────────────────────────────────────────────────

// Minutos úteis em texto curto: 45 min · 2h 10min · 27h (dia útil não tem 24h, então nunca vira "dias")
export function fmtBusinessMin(min) {
  if (min == null) return "—";
  const m = Math.abs(Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r && h < 24 ? `${h}h ${r}min` : `${h}h`;
}
