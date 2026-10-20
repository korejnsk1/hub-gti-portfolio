import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Building2, CalendarClock, Layers, PieChart as PieIcon, TrendingUp, Users } from "lucide-react";
import { api } from "../../lib/api";
import { ChartShell, ChartState, KpiCard, RankBars, useChartTheme } from "../analytics/charts";
import { fmtMonth, localDateStr } from "../analytics/dates";
import PeriodBar from "../analytics/PeriodBar";
import { DeadlineTag, FeatureOff, SectorLoading, StatusPill, sectorPath, useSectorConfig } from "./sectorUtils";
import { semanticField } from "./formUtils";

// Relatórios do setor — só dados do módulo (solicitações do próprio setor), nunca da GTI.
// O recorte é pela data de abertura do pedido.

const addDays = (str, n) => localDateStr(new Date(`${str}T12:00:00`).getTime() + n * 86400000);

function hoursLabel(h) {
  if (h === null || h === undefined) return "—";
  if (h < 48) return { value: Math.round(h), unit: "h" };
  return { value: Math.round((h / 24) * 10) / 10, unit: "dias" };
}

export default function SectorReportsPage() {
  const { code } = useParams();
  const { config, error, statusOf } = useSectorConfig(code);
  const theme = useChartTheme();
  const today = localDateStr();
  const [range, setRange] = useState({ from: addDays(today, -30), to: today });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData((await api.get(`/sectors/${code}/reports`, { params: range })).data);
      setFailed("");
    } catch {
      setFailed("Não foi possível carregar os relatórios.");
    } finally {
      setLoading(false);
    }
  }, [code, range]);

  useEffect(() => { load(); }, [load]);

  if (!config) return <SectorLoading error={error} />;
  if (config.settings.features?.reports === false) return <FeatureOff config={config} feature="reports" />;

  const t = data?.totals;
  const lead = hoursLabel(t?.avgLeadHours);
  // Indicadores de prazo e de quantidade só existem se o formulário tiver esses campos especiais
  const deadline = semanticField(config, "deliveryDate");
  const quantity = semanticField(config, "quantity");
  const hasSla = config.types.some((x) => x.slaHours);

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-5 p-4 md:p-6">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Relatórios · {config.name}</h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-500">Indicadores das solicitações do setor, pelo período de abertura.</p>
        </div>

        <PeriodBar range={range} onChange={setRange} exportable={false} />

      {failed && <div className="text-sm text-red-600 dark:text-red-400">{failed}</div>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="Pedidos no período" value={t?.requested ?? 0} loading={loading && !data} hint={`${t?.active ?? 0} em aberto`} />
        <KpiCard label="Concluídos" value={t?.done ?? 0} loading={loading && !data} hint={`${t?.closedWithoutDelivery ?? 0} recusados/cancelados`} />
        {deadline && <KpiCard label="Atrasados agora" value={t?.overdue ?? 0} loading={loading && !data} hint={`Em aberto com ${deadline.label.toLowerCase()} vencido`} />}
        {deadline && <KpiCard label="Concluídos no prazo" value={t?.onTimeRate ?? "—"} unit={t?.onTimeRate != null ? "%" : undefined} loading={loading && !data} hint={`Concluído até ${deadline.label.toLowerCase()}`} />}
        <KpiCard label="Tempo médio até concluir" value={lead === "—" ? "—" : lead.value} unit={lead === "—" ? undefined : lead.unit} loading={loading && !data} hint="Da abertura à conclusão" />
        {quantity && <KpiCard label={`${quantity.label} (soma)`} value={t?.quantityTotal ?? 0} loading={loading && !data} hint="Soma das quantidades pedidas" />}
        {hasSla && <KpiCard label="Concluídos dentro do SLA" value={t?.slaRate ?? "—"} unit={t?.slaRate != null ? "%" : undefined} loading={loading && !data} hint="Concluídos antes do limite do SLA" />}
        {hasSla && <KpiCard label="SLA estourado agora" value={t?.slaBreached ?? 0} loading={loading && !data} hint="Em aberto além do limite" />}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <ChartShell title="Pedidos por mês" icon={TrendingUp} className="lg:col-span-2">
          <ChartState loading={loading && !data} empty={!data?.byMonth.length} height="h-56">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={(data?.byMonth ?? []).map((m) => ({ ...m, label: fmtMonth(m.key) }))}>
                  <CartesianGrid vertical={false} stroke={theme.grid} />
                  <XAxis dataKey="label" tick={{ fill: theme.tick, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: theme.tick, fontSize: 11 }} axisLine={false} tickLine={false} width={28} />
                  <Tooltip contentStyle={theme.tooltip} cursor={{ fill: "rgb(148 163 184 / .12)" }} formatter={(v) => [v, "Pedidos"]} />
                  <Bar dataKey="count" fill="#2563eb" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartState>
        </ChartShell>

        <ChartShell title="Situação dos pedidos" icon={PieIcon}>
          <ChartState loading={loading && !data} empty={!data?.byStatus.length} height="h-56">
            <div className="flex items-center gap-3">
              <div className="h-40 w-40 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={data?.byStatus ?? []} dataKey="count" nameKey="label" innerRadius={38} outerRadius={68} paddingAngle={2} stroke="none">
                      {(data?.byStatus ?? []).map((s) => <Cell key={s.key} fill={s.color} />)}
                    </Pie>
                    <Tooltip contentStyle={theme.tooltip} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="min-w-0 flex-1 space-y-1 text-xs">
                {(data?.byStatus ?? []).map((s) => (
                  <li key={s.key} className="flex items-center gap-2">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
                    <span className="min-w-0 flex-1 truncate text-slate-600 dark:text-gray-300">{s.label}</span>
                    <span className="font-semibold tabular-nums text-slate-800 dark:text-gray-100">{s.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          </ChartState>
        </ChartShell>
      </div>

      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        <ChartShell title="Mais pedidos" icon={Layers}>
          <ChartState loading={loading && !data} empty={!data?.byType.length}><RankBars data={data?.byType ?? []} xKey="key" yKey="count" /></ChartState>
        </ChartShell>
        {config.categories.length > 1 && (
          <ChartShell title="Por categoria" icon={Layers}>
            <ChartState loading={loading && !data} empty={!data?.byCategory?.length}><RankBars data={data?.byCategory ?? []} xKey="key" yKey="count" /></ChartState>
          </ChartShell>
        )}
        <ChartShell title="Por prioridade" icon={Layers}>
          <ChartState loading={loading && !data} empty={!data?.byPriority?.some((p) => p.count)}><RankBars data={(data?.byPriority ?? []).filter((p) => p.count).map((p) => ({ key: p.label, count: p.count }))} xKey="key" yKey="count" /></ChartState>
        </ChartShell>
        {config.tags.length > 0 && (
          <ChartShell title="Por tag" icon={Layers}>
            <ChartState loading={loading && !data} empty={!data?.byTag?.length}><RankBars data={data?.byTag ?? []} xKey="key" yKey="count" /></ChartState>
          </ChartShell>
        )}
        {/* Um gráfico por campo destacado no painel (Configurações › Formulário) */}
        {(data?.byField ?? []).map((f) => (
          <ChartShell key={f.key} title={`Por ${f.label.toLowerCase()}`} icon={Building2}>
            <ChartState loading={loading && !data} empty={!f.items.length}><RankBars data={f.items} xKey="key" yKey="count" /></ChartState>
          </ChartShell>
        ))}
        <ChartShell title="Pedidos por responsável" icon={Users}>
          <ChartState loading={loading && !data} empty={!data?.byAssignee.length}><RankBars data={data?.byAssignee ?? []} xKey="key" yKey="count" /></ChartState>
        </ChartShell>

        {deadline && <ChartShell title="Próximos prazos" icon={CalendarClock} className="md:col-span-2">
          <ChartState loading={loading && !data} empty={!data?.upcoming.length}>
            <ul className="divide-y divide-slate-100 dark:divide-gray-800">
              {(data?.upcoming ?? []).map((u) => (
                <li key={u.id}>
                  <Link to={sectorPath(code, `/solicitacao/${u.id}`)} className="flex items-center gap-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-white/5">
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-700 dark:text-gray-200">{u.typeName} <span className="font-mono text-[11px] font-normal text-slate-400">{u.number}</span></span>
                    <StatusPill status={u.status} statusOf={statusOf} />
                    <span className="w-32 text-right text-xs"><DeadlineTag date={u.deliveryDate} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          </ChartState>
        </ChartShell>}
      </div>
      </main>
    </div>
  );
}
