import { AlertTriangle } from "lucide-react";
import { Spinner } from "../../components/ui";
import { ChartShell } from "./charts";

// Peças compartilhadas pelos painéis novos: tabela, mapa de calor, linha do tempo média e avisos.

export function DataTable({ columns, rows, empty = "Sem dados no período", rowKey }) {
  if (!rows.length) return <div className="py-6 text-center text-sm text-slate-400 dark:text-gray-500">{empty}</div>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-100 dark:border-gray-700">
            {columns.map((c) => (
              <th key={c.key} scope="col" className={`py-2 pr-3 text-xs font-semibold text-slate-500 dark:text-gray-400 ${c.align === "right" ? "text-right" : "text-left"} ${c.className || ""}`}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-50 dark:divide-gray-800">
          {rows.map((r, i) => (
            <tr key={rowKey ? rowKey(r) : i} className="transition hover:bg-slate-50 dark:hover:bg-gray-800/40">
              {columns.map((c) => (
                <td key={c.key} className={`py-2.5 pr-3 ${c.align === "right" ? "text-right tabular-nums" : ""} ${c.cellClass || "text-slate-600 dark:text-gray-300"}`}>
                  {c.render ? c.render(r) : r[c.key] ?? "—"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TableCard({ title, icon, right, children, note, className }) {
  return (
    <ChartShell title={title} icon={icon} right={right} className={className}>
      {children}
      {note && <p className="mt-3 text-xs text-slate-400 dark:text-gray-500">{note}</p>}
    </ChartShell>
  );
}

export function Loading({ height = "h-32" }) {
  return <div className={`flex ${height} items-center justify-center`}><Spinner /></div>;
}

export function LoadError({ onRetry }) {
  return (
    <div role="alert" className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-900/20 dark:text-red-300">
      <AlertTriangle size={16} className="shrink-0" />
      <span className="flex-1">Não foi possível carregar estes indicadores.</span>
      {onRetry && <button type="button" onClick={onRetry} className="font-medium underline">Tentar novamente</button>}
    </div>
  );
}

// Nota discreta sobre o que o indicador mede (ex.: "não depende do período")
export function Note({ children }) {
  return <p className="text-xs text-slate-500 dark:text-gray-400">{children}</p>;
}

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

// Chamados abertos por dia da semana e hora (horário de Manaus); quanto mais escuro, mais chamados
export function Heatmap({ matrix, noun = "chamado" }) {
  const max = Math.max(...matrix.flat(), 0);
  let peak = null;
  matrix.forEach((row, d) => row.forEach((n, h) => { if (n === max && max > 0 && !peak) peak = { d, h, n }; }));
  return (
    <div>
      <div className="overflow-x-auto">
        <div className="min-w-[640px]" role="table" aria-label={`${noun[0].toUpperCase()}${noun.slice(1)}s por dia da semana e hora`}>
          <div className="grid items-center gap-[3px]" style={{ gridTemplateColumns: "2.25rem repeat(24, minmax(0, 1fr))" }}>
            <span />
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className="text-center text-[10px] text-slate-400 dark:text-gray-500">{h % 3 === 0 ? String(h).padStart(2, "0") : ""}</span>
            ))}
            {matrix.map((row, d) => (
              <div key={d} className="contents" role="row">
                <span className="pr-1 text-xs text-slate-500 dark:text-gray-400">{WEEKDAYS[d]}</span>
                {row.map((n, h) => (
                  <div
                    key={h}
                    role="cell"
                    title={`${WEEKDAYS[d]}, ${String(h).padStart(2, "0")}h: ${n} ${noun}${n === 1 ? "" : "s"}`}
                    className={`aspect-square rounded-[3px] ${n === 0 ? "bg-slate-100 dark:bg-gray-800" : "bg-brand-600"}`}
                    style={n === 0 ? undefined : { opacity: 0.18 + 0.82 * (n / max) }}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      {peak && (
        <p className="mt-3 text-xs text-slate-500 dark:text-gray-400">
          Pico: <strong className="text-slate-700 dark:text-gray-200">{WEEKDAYS[peak.d]}, {String(peak.h).padStart(2, "0")}h</strong> ({peak.n} {noun}{peak.n === 1 ? "" : "s"}).
        </p>
      )}
    </div>
  );
}

// Linha do tempo média de um chamado: espera → preparo → deslocamento → execução, em escala
export function StageTimeline({ stages, format }) {
  const parts = [
    { key: "wait", label: "Espera até ser visto", tone: "bg-slate-300 dark:bg-gray-600" },
    { key: "prepare", label: "Preparo até iniciar", tone: "bg-brand-200 dark:bg-brand-900" },
    { key: "travel", label: "Deslocamento", tone: "bg-brand-400" },
    { key: "execution", label: "Execução", tone: "bg-brand-600" },
  ].map((p) => ({ ...p, value: stages[p.key]?.avgMinutes ?? 0 }));
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (total === 0) return <div className="py-6 text-center text-sm text-slate-400 dark:text-gray-500">Sem dados no período</div>;
  return (
    <div>
      <div className="flex h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-gray-800" role="img" aria-label="Distribuição do tempo médio de um chamado">
        {parts.filter((p) => p.value > 0).map((p) => (
          <div key={p.key} className={`${p.tone} transition-[width] duration-700`} style={{ width: `${(p.value / total) * 100}%` }} title={`${p.label}: ${format(p.value)}`} />
        ))}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-2 text-xs text-slate-500 dark:text-gray-400">
            <span className={`h-2 w-2 shrink-0 rounded-full ${p.tone}`} />
            <span className="truncate">{p.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
