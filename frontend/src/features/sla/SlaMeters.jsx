import { fmtBusinessMin } from "./slaCore";
import { STATUS_TEXT, TARGET_LABEL, TONE_BAR, TONE_PILL, fullDate } from "./slaText";

// Barras de consumo do prazo (1º atendimento e solução) — tela do chamado e visualização rápida.

function detail(t) {
  switch (t.status) {
    case "met": return `em ${fmtBusinessMin(t.elapsedMin)} · sobrou ${fmtBusinessMin(t.leftMin)}`;
    case "missed": return `em ${fmtBusinessMin(t.elapsedMin)} · ${fmtBusinessMin(t.leftMin)} além do prazo`;
    case "late": return `${fmtBusinessMin(t.leftMin)} além do prazo`;
    default: return `restam ${fmtBusinessMin(t.leftMin)}`;
  }
}

function Meter({ target: t }) {
  if (!t) return null;
  const width = Math.min(100, Math.max(t.pct, t.doneAt || t.pct > 0 ? 2 : 0));
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <span className="text-sm font-medium text-slate-800 dark:text-gray-100">{TARGET_LABEL[t.kind]}</span>
        <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium leading-4 ${TONE_PILL[t.status]}`}>{STATUS_TEXT[t.status]}</span>
      </div>
      <div
        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-gray-800"
        role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, t.pct)}
        aria-label={`${TARGET_LABEL[t.kind]}: ${t.pct}% do prazo usado`}
      >
        <div className={`h-full rounded-full transition-[width] duration-500 ${TONE_BAR[t.status]}`} style={{ width: `${width}%` }} />
      </div>
      <div className="mt-1 flex flex-wrap justify-between gap-x-3 text-xs text-slate-500 dark:text-gray-400">
        <span className="tabular-nums">{detail(t)}</span>
        <span>meta {fmtBusinessMin(t.minutes)} · prazo {fullDate(t.deadline)}</span>
      </div>
    </div>
  );
}

export default function SlaMeters({ view }) {
  return (
    <div className="space-y-3">
      <Meter target={view.response} />
      <Meter target={view.resolve} />
    </div>
  );
}
