import { fmtBusinessMin, resolveTargets } from "./slaCore";

// Textos e cores do SLA (funções puras): selo do cartão, prazo por extenso, filtro do quadro e linha do tempo.

const TZ = "America/Manaus";
const DAY = 86400000;
const dayOf = (v) => new Date(v).toLocaleDateString("sv-SE", { timeZone: TZ });
const hour = (v) => new Date(v).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

// "hoje 16:30" · "amanhã 10:00" · "24/12 10:00"
export function deadlineLabel(deadline, now) {
  const day = dayOf(deadline);
  const ms = new Date(now).getTime();
  if (day === dayOf(ms)) return `hoje ${hour(deadline)}`;
  if (day === dayOf(ms + DAY)) return `amanhã ${hour(deadline)}`;
  if (day === dayOf(ms - DAY)) return `ontem ${hour(deadline)}`;
  return `${day.slice(8)}/${day.slice(5, 7)} ${hour(deadline)}`;
}

export const fullDate = (v) => (v
  ? new Date(v).toLocaleString("pt-BR", { timeZone: TZ, weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
  : "—");

export const TARGET_LABEL = { response: "1º atendimento", resolve: "Solução" };

export const STATUS_TEXT = {
  ok: "No prazo", warn: "Vencendo", late: "Estourado", paused: "Parado", met: "Cumprido", missed: "Fora do prazo",
};

// Selo curto do prazo que interessa agora. tone: ok | warn | late | met | missed | paused
export function slaBadge(view, now) {
  const m = view && view.main;
  if (!m) return null;
  const first = m.kind === "response";
  const title = `${TARGET_LABEL[m.kind]} — meta ${fmtBusinessMin(m.minutes)} úteis · prazo ${fullDate(m.deadline)}`;
  switch (m.status) {
    case "late": return { tone: "late", label: `${first ? "1º atend. atrasado" : "Atrasado"} ${fmtBusinessMin(m.leftMin)}`, title };
    case "warn": return { tone: "warn", label: `${first ? "Assumir em" : "Vence em"} ${fmtBusinessMin(m.leftMin)}`, title };
    case "ok": return { tone: "ok", label: `${first ? "Assumir até" : "Vence"} ${deadlineLabel(m.deadline, now)}`, title };
    case "paused": return { tone: "paused", label: `SLA parado · restam ${fmtBusinessMin(m.leftMin)}`, title };
    case "missed": return { tone: "missed", label: "Fora do prazo", title };
    default: return { tone: "met", label: "No prazo", title };
  }
}

export const SLA_FILTERS = [
  { key: "late", label: "Estourado" },
  { key: "warn", label: "Vencendo" },
  { key: "ok", label: "No prazo" },
  { key: "paused", label: "Parado (pausa)" },
  { key: "none", label: "Sem SLA" },
];

// `filter` vazio = tudo
export function matchesSla(view, filter) {
  if (!filter) return true;
  if (filter === "none") return !view;
  return !!view && view.main.status === filter;
}

// Prazo perdido (aberto ou encerrado), no 1º atendimento ou na solução
const bad = (t) => !!t && (t.status === "late" || t.status === "missed");
export const isBreached = (view) => !!view && (bad(view.response) || bad(view.resolve));

export const EVENT_LABEL = {
  START: "SLA começou a contar", PAUSE: "Relógio parado", RESUME: "Relógio retomado", REOPEN: "Reaberto: relógio voltou a contar",
  RESPONSE: "1º atendimento no prazo", RESPONSE_LATE: "1º atendimento fora do prazo", RESPONSE_BREACH: "Prazo do 1º atendimento estourou",
  WARN: "Alerta: prazo perto do fim", BREACH: "Prazo de solução estourou", RECALC: "Prazo recalculado",
  DONE: "Concluído no prazo", DONE_LATE: "Concluído fora do prazo", JUSTIFY: "Atraso justificado", CLEAR: "SLA retirado",
};
export const EVENT_TONE = {
  RESPONSE: "good", DONE: "good", WARN: "warn", RESPONSE_LATE: "bad", RESPONSE_BREACH: "bad", BREACH: "bad", DONE_LATE: "bad",
};

// Classes de cada situação; o texto sempre acompanha a cor
export const TONE_PILL = {
  ok: "bg-slate-100 text-slate-600 dark:bg-gray-700/50 dark:text-gray-300",
  paused: "bg-slate-100 text-slate-500 dark:bg-gray-700/50 dark:text-gray-400",
  warn: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  late: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
  missed: "bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-300",
  met: "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300",
};
export const TONE_BAR = {
  ok: "bg-brand-600 dark:bg-brand-500", paused: "bg-slate-400 dark:bg-gray-500", warn: "bg-amber-500", late: "bg-red-600", missed: "bg-red-600", met: "bg-emerald-600",
};

const FROM = { subcategory: "próprio desta subcategoria", category: "da categoria", priority: "pela prioridade" };

// SLA de uma categoria/subcategoria em uma frase. `perSub`: categoria com subcategorias — a meta que ela não define
// depende da prioridade de cada subcategoria, então não há um número para mostrar.
export function slaSummary(policy, { category, subcategory = null, priority, perSub = false }) {
  const t = resolveTargets(policy, { category, subcategory, priority });
  if (t.exempt) return t.exemptFrom === "category" && subcategory ? "Sem SLA (definido na categoria)" : "Sem SLA";
  const part = (min, from, verb) => {
    if (perSub && from !== "category") return { text: `${verb} pela prioridade de cada subcategoria`, from: null };
    return min == null ? { text: `sem meta para ${verb}`, from: null } : { text: `${fmtBusinessMin(min)} para ${verb}`, from };
  };
  const a = part(t.response, t.responseFrom, "assumir");
  const b = part(t.resolve, t.resolveFrom, "resolver");
  if (perSub && !a.from && !b.from) return "Pela prioridade de cada subcategoria";
  if (a.from && a.from === b.from) return `${a.text}, ${b.text} — ${FROM[a.from]}`;
  const tag = (x) => (x.from ? `${x.text} (${FROM[x.from]})` : x.text);
  return `${tag(a)}, ${tag(b)}`;
}
