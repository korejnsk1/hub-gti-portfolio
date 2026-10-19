import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, ArrowLeftRight, RefreshCw } from "lucide-react";
import { ChartShell, KpiCard, useChartTheme } from "./charts";
import { fmtMonth, fmtMonthLong } from "./dates";
import { rangeQuery } from "./format";
import useRemote from "./useRemote";
import { DataTable, LoadError, Loading, TableCard } from "./widgets";

const SERIES = { entrada: "Entradas", saida: "Saídas" };

function MovementsChart({ data }) {
  const { grid, tick, tooltip } = useChartTheme();
  return (
    <ChartShell title="Entradas e saídas por mês" icon={ArrowLeftRight}>
      {data.length === 0 ? (
        <div className="flex h-40 items-center justify-center text-sm text-slate-400 dark:text-gray-500">Sem movimentações no período</div>
      ) : (
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={grid} vertical={false} />
            <XAxis dataKey="month" tickFormatter={fmtMonth} tick={{ fontSize: 11, fill: tick }} tickLine={false} axisLine={false} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: tick }} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={tooltip} cursor={false} labelFormatter={fmtMonthLong} formatter={(v, n) => [v, SERIES[n] ?? n]} />
            <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} formatter={(v) => SERIES[v] ?? v} />
            <Bar dataKey="entrada" name="entrada" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={28} />
            <Bar dataKey="saida" name="saida" fill="#94a3b8" radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartShell>
  );
}

const rotation = [
  { key: "label", label: "Item", cellClass: "font-medium text-slate-700 dark:text-gray-200" },
  { key: "total", label: "Saídas no período", align: "right" },
  { key: "stock", label: "Em estoque", align: "right", render: (r) => r.stock ?? "—" },
  { key: "turn", label: "Giro", align: "right", render: (r) => (r.stock ? `${(r.total / r.stock).toFixed(1)}×` : "sem estoque") },
];

// Aba Estoque: movimentações do período e a situação atual dos itens
export default function InventoryPanel({ range }) {
  const { data: d, loading, error, reload } = useRemote("/analytics/inventory/insights", { params: rangeQuery(range) });
  if (error) return <LoadError onRetry={reload} />;
  if (loading && !d) return <Loading height="h-64" />;
  if (!d) return null;
  const low = [
    { key: "label", label: "Item", cellClass: "font-medium text-slate-700 dark:text-gray-200" },
    { key: "available", label: "Disponível", align: "right", render: (r) => <span className={r.available === 0 ? "font-semibold text-red-600 dark:text-red-400" : ""}>{r.available} {r.unitMeasure}</span> },
  ];
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-slate-500 dark:text-gray-400">Movimentações dentro do período; a posição de estoque é a de agora.</p>
        <button type="button" onClick={reload} disabled={loading} className="inline-flex items-center gap-1.5 text-xs text-slate-500 transition hover:text-brand-600 disabled:opacity-40 dark:text-gray-400 dark:hover:text-brand-400">
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Atualizar
        </button>
      </div>

      <div className="motion-stagger grid grid-cols-2 gap-4 md:grid-cols-4">
        <KpiCard label="Itens ativos" value={d.items} hint={d.units.total ? `${d.units.available} de ${d.units.total} unidades disponíveis` : "no catálogo de estoque"} />
        <KpiCard label="Entradas" value={d.movements.entradas} hint="unidades no período" />
        <KpiCard label="Saídas" value={d.movements.saidas} hint={`${d.movements.ajustes} ajuste${d.movements.ajustes === 1 ? "" : "s"} no período`} />
        <KpiCard label="Estoque baixo" value={d.low} hint={`${d.zeroed} zerado${d.zeroed === 1 ? "" : "s"} · limite: ${d.lowThreshold} un.`} />
      </div>

      <MovementsChart data={d.monthly} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <TableCard title="Giro por item (Top 10)" note="Saídas do período divididas pelo que há em estoque agora.">
          <DataTable columns={rotation} rows={d.turnover} empty="Nenhuma saída no período" rowKey={(r) => r.label} />
        </TableCard>
        <TableCard title="Estoque baixo ou zerado" icon={AlertTriangle} note={`Itens ativos com até ${d.lowThreshold} disponíveis, dos mais críticos para os menos.`}>
          <DataTable columns={low} rows={d.lowStock} empty="Nenhum item com estoque baixo" rowKey={(r) => r.label} />
        </TableCard>
      </div>
    </div>
  );
}
