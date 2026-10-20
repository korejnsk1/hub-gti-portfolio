import { Flag, ShieldQuestion, ShieldX, Timer } from "lucide-react";

// Selos das solicitações: prioridade, SLA, tags e pendências abertas (cartões, linhas, resumo e detalhe)

export const PRIORITIES = [
  { key: "LOW", label: "Baixa", cls: "bg-slate-100 text-slate-600 dark:bg-gray-700/50 dark:text-gray-300", rank: 3 },
  { key: "MEDIUM", label: "Média", cls: "bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300", rank: 2 },
  { key: "HIGH", label: "Alta", cls: "bg-orange-50 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300", rank: 1 },
  { key: "URGENT", label: "Urgente", cls: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300", rank: 0 },
];
export const priorityOf = (key) => PRIORITIES.find((p) => p.key === key) ?? PRIORITIES[1];
export const priorityRank = (key) => priorityOf(key).rank;

const pill = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium leading-4";

// `quiet`: nas listas só chama atenção quando é Alta ou Urgente
export function PriorityBadge({ priority, quiet = false }) {
  if (quiet && (priority === "LOW" || priority === "MEDIUM" || !priority)) return null;
  const p = priorityOf(priority);
  return <span className={`${pill} ${p.cls}`} title={`Prioridade ${p.label.toLowerCase()}`}>{p.label}</span>;
}

// Situação do SLA: estourado, vencendo (até 2h) ou o horário limite. Encerrada não mostra.
export function slaState(dueAt, final) {
  if (!dueAt || final) return null;
  const hours = (new Date(dueAt).getTime() - Date.now()) / 3600000;
  const when = new Date(dueAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  if (hours < 0) return { tone: "late", label: `SLA estourado há ${fmtHours(-hours)}`, when };
  if (hours <= 2) return { tone: "soon", label: `SLA vence em ${fmtHours(hours)}`, when };
  return { tone: "ok", label: `SLA até ${when}`, when };
}
const fmtHours = (h) => (h < 1 ? `${Math.max(1, Math.round(h * 60))}min` : h < 48 ? `${Math.round(h)}h` : `${Math.round(h / 24)}d`);

// `quiet`: nas listas só aparece quando estourado ou perto de estourar
export function SlaChip({ dueAt, final, quiet = false }) {
  const s = slaState(dueAt, final);
  if (!s || (quiet && s.tone === "ok")) return null;
  const tone = s.tone === "late" ? "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300"
    : s.tone === "soon" ? "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
      : "bg-slate-100 text-slate-600 dark:bg-gray-700/50 dark:text-gray-300";
  return <span className={`${pill} ${tone}`} title={`Limite do SLA: ${s.when}`}><Timer size={10} /> {s.label}</span>;
}

export function TagChip({ tag, onClick, active = true }) {
  const style = active
    ? { backgroundColor: `${tag.color}1f`, color: tag.color, boxShadow: `inset 0 0 0 1px ${tag.color}40` }
    : undefined;
  const cls = `${pill} ${active ? "" : "bg-white text-slate-400 ring-1 ring-inset ring-slate-200 dark:bg-gray-900 dark:ring-gray-700"}`;
  return onClick
    ? <button type="button" onClick={onClick} aria-pressed={active} className={`${cls} transition hover:opacity-80`} style={style}>{tag.label}</button>
    : <span className={cls} style={style}>{tag.label}</span>;
}

// Até `max` tags e "+N" para o resto
export function TagList({ tags, max = 2 }) {
  if (!tags?.length) return null;
  return (
    <>
      {tags.slice(0, max).map((t) => <TagChip key={t.id} tag={t} />)}
      {tags.length > max && <span className={`${pill} bg-slate-100 text-slate-500 dark:bg-gray-700/50 dark:text-gray-400`} title={tags.slice(max).map((t) => t.label).join(", ")}>+{tags.length - max}</span>}
    </>
  );
}

export function FlagCount({ count }) {
  if (!count) return null;
  return <span className={`${pill} bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300`} title={`${count} pendência(s) em aberto`}><Flag size={10} /> {count}</span>;
}

// Situação da aprovação do chefe: só aparece enquanto espera ou quando reprovou
export function ApprovalBadge({ status }) {
  if (status === "PENDING") return <span className={`${pill} bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300`} title="Aguardando aprovação"><ShieldQuestion size={10} /> Aguardando aprovação</span>;
  if (status === "REJECTED") return <span className={`${pill} bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300`}><ShieldX size={10} /> Reprovada</span>;
  return null;
}
