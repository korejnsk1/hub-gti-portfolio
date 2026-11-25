import { useEffect, useState } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { BarChart2, PieChart as PieChartIcon, TrendingUp } from "lucide-react";
import { Spinner } from "../../components/ui";
import { useTheme } from "../../context/ThemeContext";
import useAnimatedNumber from "../../components/kit/useAnimatedNumber";
import { fmtMonth, fmtMonthLong } from "./dates";

// Peças visuais dos relatórios. Cor mínima: tudo na cor da marca; só o gráfico de pizza e as
// séries empilhadas (status) usam mais de um tom, porque aí a cor carrega significado.

const BRAND = "#2563eb";
const PIE_COLORS = ["#2563eb", "#3b82f6", "#60a5fa", "#93c5fd", "#475569", "#64748b", "#94a3b8", "#cbd5e1", "#1d4ed8", "#bfdbfe"];

export function useChartTheme() {
  const { dark } = useTheme();
  return {
    grid: dark ? "#1f2937" : "#f1f5f9",
    tick: dark ? "#6b7280" : "#94a3b8",
    tooltip: dark
      ? { background: "#1f2937", border: "none", borderRadius: "12px", boxShadow: "0 4px 12px rgb(0 0 0 / .4)", fontSize: "12px", color: "#f3f4f6" }
      : { background: "#ffffff", border: "none", borderRadius: "12px", boxShadow: "0 4px 12px rgb(0 0 0 / .08)", fontSize: "12px" },
  };
}

function storedType(key, fallback) {
  try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
}
function storeType(key, value) {
  try { localStorage.setItem(key, value); } catch { /* sem armazenamento: só não lembra a escolha */ }
}

// ── Indicadores ───────────────────────────────────────────────────────────────

// `delta` é a variação % contra o período anterior; `lowerIsBetter` inverte a cor (ex.: tempo de resolução)
export function KpiCard({ label, value, unit, delta, lowerIsBetter = false, loading, hint }) {
  const numeric = typeof value === "number";
  const shown = useAnimatedNumber(numeric ? value : 0, 600, 0);
  const hasDelta = delta !== null && delta !== undefined;
  const good = hasDelta && delta !== 0 && (lowerIsBetter ? delta < 0 : delta > 0);
  const bad = hasDelta && delta !== 0 && !good;
  return (
    <div className="card p-4">
      <div className="text-xs text-slate-500 dark:text-gray-400">{label}</div>
      {loading ? (
        <div className="mt-2 flex h-8 items-center"><Spinner className="h-4 w-4" /></div>
      ) : (
        <>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-gray-100">{numeric ? shown : value}</span>
            {unit && <span className="text-xs text-slate-400 dark:text-gray-500">{unit}</span>}
          </div>
          {hint ? (
            <div className="mt-1 text-xs text-slate-400 dark:text-gray-500">{hint}</div>
          ) : (
            <div className={`mt-1 inline-flex items-center gap-1 text-xs ${
              good ? "text-emerald-600 dark:text-emerald-400" : bad ? "text-red-600 dark:text-red-400" : "text-slate-400 dark:text-gray-500"
            }`}>
              {hasDelta ? <>{delta > 0 ? "▲" : delta < 0 ? "▼" : "—"} {Math.abs(delta)}% vs. período anterior</> : "sem período anterior para comparar"}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// Cumprimento de prazo (SLA): resumo em cinco números; o detalhe fica na aba SLA
export function SlaStrip({ sla, loading }) {
  const items = sla && sla.withSla > 0 ? [
    ["Cumprimento da solução", sla.onTimePct != null ? `${sla.onTimePct}%` : "—", ""],
    ["1º atendimento no prazo", sla.responsePct != null ? `${sla.responsePct}%` : "—", ""],
    ["Concluídos no prazo", sla.completedOnTime, "text-emerald-600 dark:text-emerald-400"],
    ["Concluídos fora do prazo", sla.completedLate, "text-red-600 dark:text-red-400"],
    ["Em aberto vencidos", sla.openBreached, "text-amber-600 dark:text-amber-400"],
  ] : null;
  return (
    <section aria-label="Cumprimento de prazo (SLA)" className="card p-5">
      <h2 className="mb-4 text-sm font-semibold text-slate-700 dark:text-gray-300">SLA — cumprimento de prazo</h2>
      {loading ? (
        <div className="flex h-16 items-center justify-center"><Spinner /></div>
      ) : !items ? (
        <div className="flex h-16 items-center justify-center text-sm text-slate-400 dark:text-gray-500">{sla && sla.enabled === false ? "O SLA ainda não foi ligado" : "Nenhum chamado com SLA no período"}</div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          {items.map(([label, value, cls]) => (
            <div key={label}>
              <div className="text-xs text-slate-500 dark:text-gray-400">{label}</div>
              <div className={`mt-0.5 text-xl font-semibold tabular-nums ${cls || "text-slate-900 dark:text-gray-100"}`}>{value}</div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ── Cartões de gráfico ────────────────────────────────────────────────────────

function IconToggle({ options, value, onChange }) {
  return (
    <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-gray-800">
      {options.map(([v, Icon, label]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          title={label}
          aria-label={label}
          aria-pressed={value === v}
          className={`rounded-md p-1.5 transition ${value === v ? "bg-white text-brand-600 shadow-sm dark:bg-gray-700 dark:text-brand-400" : "text-slate-400 hover:text-slate-600 dark:hover:text-gray-300"}`}
        ><Icon size={13} /></button>
      ))}
    </div>
  );
}

export function ChartShell({ title, icon: Icon, right, children, className = "" }) {
  return (
    <section aria-label={title} className={`card p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-300">
          {Icon && <Icon size={14} className="text-slate-400 dark:text-gray-500" />}
          {title}
        </h2>
        {right}
      </div>
      {children}
    </section>
  );
}

export function ChartState({ loading, empty, height = "h-40", children }) {
  if (loading) return <div className={`flex ${height} items-center justify-center`}><Spinner /></div>;
  if (empty) return <div className={`flex ${height} items-center justify-center text-sm text-slate-400 dark:text-gray-500`}>Sem dados no período</div>;
  return children;
}

// Ranking em barras horizontais: lê bem nomes longos (técnicos, setores) sem girar rótulos
export function RankBars({ data, xKey, yKey, format = (v) => v }) {
  const [ready, setReady] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setReady(true)); return () => cancelAnimationFrame(id); }, []);
  const max = Math.max(...data.map((d) => Number(d[yKey]) || 0), 1);
  return (
    <ul className="space-y-2.5">
      {data.map((d, i) => {
        const value = Number(d[yKey]) || 0;
        return (
          <li key={`${d[xKey]}-${i}`}>
            <div className="flex items-baseline justify-between gap-3 text-xs">
              <span className="min-w-0 truncate text-slate-700 dark:text-gray-300" title={String(d[xKey] ?? "")}>{String(d[xKey] ?? "—")}</span>
              <span className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-gray-100">{format(value)}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-gray-800">
              <div
                className="h-full rounded-full bg-brand-600 transition-[width] duration-700 ease-out dark:bg-brand-500"
                style={{ width: ready ? `${(value / max) * 100}%` : "0%", transitionDelay: `${Math.min(i, 12) * 30}ms` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// Ranking com alternância barras/pizza (a escolha fica salva por gráfico)
export function ChartCard({ title, data, xKey, yKey = "total", loading, onlyBar = false, format }) {
  const storageKey = `chart-type-${title.replace(/\s+/g, "-").toLowerCase()}`;
  const [type, setType] = useState(() => storedType(storageKey, "bar"));
  const { tooltip } = useChartTheme();
  const change = (v) => { setType(v); storeType(storageKey, v); };

  return (
    <ChartShell
      title={title}
      right={!onlyBar && <IconToggle options={[["bar", BarChart2, "Barras"], ["pie", PieChartIcon, "Pizza"]]} value={type} onChange={change} />}
    >
      <ChartState loading={loading} empty={data.length === 0}>
        {type === "bar" || onlyBar ? (
          <RankBars data={data} xKey={xKey} yKey={yKey} format={format} />
        ) : (
          <ResponsiveContainer width="100%" height={300}>
            <PieChart>
              <Pie data={data} dataKey={yKey} nameKey={xKey} cx="50%" cy="44%" innerRadius={55} outerRadius={90} paddingAngle={2} stroke="none">
                {data.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
              </Pie>
              <Tooltip contentStyle={tooltip} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, paddingTop: 8, width: "100%" }} />
            </PieChart>
          </ResponsiveContainer>
        )}
      </ChartState>
    </ChartShell>
  );
}

const dayLabel = (d) => { const [, m, day] = d.split("-"); return `${day}/${m}`; };
const dayLabelFull = (d) => { const [y, m, day] = d.split("-"); return `${day}/${m}/${y}`; };
const axisTick = (tick) => ({ fontSize: 11, fill: tick });

export function DailyChart({ data, loading, title = "Volume diário de chamados", label = "Chamados" }) {
  const [type, setType] = useState("area");
  const { grid, tick, tooltip } = useChartTheme();
  const tickInterval = data.length > 20 ? Math.floor(data.length / 10) : 0;
  const margin = { top: 4, right: 4, left: -16, bottom: 0 };
  const axes = (
    <>
      <CartesianGrid strokeDasharray="3 3" stroke={grid} vertical={false} />
      <XAxis dataKey="date" tickFormatter={dayLabel} tick={axisTick(tick)} tickLine={false} axisLine={false} interval={tickInterval} />
      <YAxis allowDecimals={false} tick={axisTick(tick)} tickLine={false} axisLine={false} />
    </>
  );

  return (
    <ChartShell
      title={title}
      icon={TrendingUp}
      right={<IconToggle options={[["area", TrendingUp, "Área"], ["bar", BarChart2, "Barras"]]} value={type} onChange={setType} />}
    >
      <ChartState loading={loading} empty={data.length === 0} height="h-48">
        <ResponsiveContainer width="100%" height={220}>
          {type === "area" ? (
            <AreaChart data={data} margin={margin}>
              <defs>
                <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={BRAND} stopOpacity={0.18} />
                  <stop offset="95%" stopColor={BRAND} stopOpacity={0} />
                </linearGradient>
              </defs>
              {axes}
              <Tooltip contentStyle={tooltip} labelFormatter={dayLabelFull} formatter={(v) => [v, label]} />
              <Area type="monotone" dataKey="total" stroke={BRAND} strokeWidth={2} fill="url(#areaGrad)"
                dot={data.length <= 14 ? { r: 3, fill: BRAND } : false} activeDot={{ r: 5 }} />
            </AreaChart>
          ) : (
            <BarChart data={data} margin={margin}>
              {axes}
              <Tooltip contentStyle={tooltip} cursor={false} labelFormatter={dayLabelFull} formatter={(v) => [v, label]} />
              <Bar dataKey="total" radius={[4, 4, 0, 0]} maxBarSize={32} fill={BRAND} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </ChartState>
    </ChartShell>
  );
}

const SERIES_LABEL = {
  completed: "Concluídos", inProgress: "Em atendimento", open: "Abertos", cancelled: "Cancelados",
  concluida: "Concluídas", emAndamento: "Em andamento", aberta: "Abertas", cancelada: "Canceladas",
};
// Chamados e OS usam chaves diferentes para os mesmos estados
const SERIES = [
  ["completed", "#059669"], ["inProgress", "#d97706"], ["open", BRAND], ["cancelled", "#94a3b8"],
  ["concluida", "#059669"], ["emAndamento", "#d97706"], ["aberta", BRAND], ["cancelada", "#94a3b8"],
];

export function MonthlyChart({ data, loading, title = "Volume mensal de chamados" }) {
  const { grid, tick, tooltip } = useChartTheme();
  const present = SERIES.filter(([key]) => data[0]?.[key] !== undefined);

  return (
    <ChartShell title={title} icon={BarChart2}>
      <ChartState loading={loading} empty={data.length === 0} height="h-48">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={grid} vertical={false} />
            <XAxis dataKey="month" tickFormatter={fmtMonth} tick={axisTick(tick)} tickLine={false} axisLine={false} />
            <YAxis allowDecimals={false} tick={axisTick(tick)} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={tooltip} cursor={false} labelFormatter={fmtMonthLong} formatter={(v, name) => [v, SERIES_LABEL[name] ?? name]} />
            <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} formatter={(v) => SERIES_LABEL[v] ?? v} />
            {present.map(([key, fill], i) => (
              <Bar key={key} dataKey={key} name={key} stackId="a" fill={fill} radius={i === present.length - 1 ? [4, 4, 0, 0] : 0} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </ChartState>
    </ChartShell>
  );
}
