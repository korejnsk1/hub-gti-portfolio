import { FileText, Layers } from "lucide-react";
import DateInput from "../../components/DateInput";
import { Spinner } from "../../components/ui";
import Chip from "../../components/kit/Chip";
import Popover from "../../components/kit/Popover";
import { localDateStr } from "./dates";

// Barra de período: atalhos (7/30/90 dias, mês, ano) + intervalo livre + exportação em PDF.

function presets() {
  const today = localDateStr();
  const ago = (days) => localDateStr(Date.now() - days * 86400000);
  const [y, m] = today.split("-").map(Number);
  const pad = (n) => String(n).padStart(2, "0");
  const lastMonthStart = new Date(y, m - 2, 1);
  const lastMonthEnd = new Date(y, m - 1, 0);
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return [
    { key: "7", label: "7 dias", from: ago(7), to: today },
    { key: "30", label: "30 dias", from: ago(30), to: today },
    { key: "90", label: "90 dias", from: ago(90), to: today },
    { key: "month", label: "Este mês", from: `${y}-${pad(m)}-01`, to: today },
    { key: "lastMonth", label: "Mês passado", from: iso(lastMonthStart), to: iso(lastMonthEnd) },
    { key: "year", label: "Este ano", from: `${y}-01-01`, to: today },
  ];
}

export default function PeriodBar({ range, onChange, busy, disabled, error, onExportTab, onExportAll, tabLabel, exportable = true }) {
  const list = presets();
  const active = list.find((p) => p.from === range.from && p.to === range.to)?.key;

  return (
    <div className="card flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
      <div role="group" aria-label="Atalhos de período" className="flex flex-wrap items-center gap-1.5">
        {list.map((p) => (
          <Chip key={p.key} active={active === p.key} onClick={() => onChange({ from: p.from, to: p.to })}>{p.label}</Chip>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <DateInput value={range.from} max={range.to} onChange={(v) => v && onChange({ ...range, from: v })} className="w-36" />
        <span className="text-xs text-slate-400 dark:text-gray-500">até</span>
        <DateInput value={range.to} min={range.from} onChange={(v) => v && onChange({ ...range, to: v })} className="w-36" />
      </div>

      <div className="ml-auto flex items-center gap-2">
        {error && <span role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</span>}
        {exportable && <Popover
          align="right"
          width="w-64"
          className="shrink-0"
          trigger={({ toggle }) => (
            <button type="button" onClick={toggle} disabled={busy || disabled} className="btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-sm disabled:opacity-40">
              {busy ? <Spinner className="h-3.5 w-3.5" /> : <FileText size={14} />}
              {busy ? "Gerando…" : "Exportar PDF"}
            </button>
          )}
        >
          {({ close }) => (
            <div className="-m-2 space-y-0.5">
              <button type="button" onClick={() => { close(); onExportTab(); }} className="flex w-full items-start gap-2.5 rounded-lg p-2 text-left hover:bg-slate-50 dark:hover:bg-gray-700/50">
                <FileText size={15} className="mt-0.5 shrink-0 text-slate-400" />
                <span>
                  <span className="block text-sm font-medium text-slate-700 dark:text-gray-200">Só esta aba</span>
                  <span className="block text-xs text-slate-400 dark:text-gray-500">{tabLabel} no período selecionado</span>
                </span>
              </button>
              <button type="button" onClick={() => { close(); onExportAll(); }} className="flex w-full items-start gap-2.5 rounded-lg p-2 text-left hover:bg-slate-50 dark:hover:bg-gray-700/50">
                <Layers size={15} className="mt-0.5 shrink-0 text-slate-400" />
                <span>
                  <span className="block text-sm font-medium text-slate-700 dark:text-gray-200">Relatório completo</span>
                  <span className="block text-xs text-slate-400 dark:text-gray-500">Chamados, OS e avaliações em um só arquivo</span>
                </span>
              </button>
            </div>
          )}
        </Popover>}
      </div>
    </div>
  );
}
