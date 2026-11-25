import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, BarChart2, Download, Settings2, Timer, TrendingUp, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { useServerTick, serverNow } from "../../lib/serverTime";
import { STATUS_LABEL } from "../../lib/statuses";
import EmptyState from "../../components/kit/EmptyState";
import Segmented from "../../components/kit/Segmented";
import { SLA_REASONS, fmtBusinessMin } from "../sla/slaCore";
import { SlaPill } from "../sla/SlaChip";
import { fullDate, slaBadge } from "../sla/slaText";
import { useSla, viewFor } from "../sla/useSla";
import { ChartShell, ChartState, KpiCard, RankBars, useChartTheme } from "./charts";
import { fmtMonth, prevPeriod } from "./dates";
import { downloadCsv, rangeQuery } from "./format";
import useRemote from "./useRemote";
import { DataTable, LoadError, Loading, Note, TableCard } from "./widgets";

// Relatório de SLA: a fila de agora (por urgência), o cumprimento no período e os chamados fora do prazo.
// "Cumprimento" = encerrados no prazo ÷ (encerrados + abertos já estourados).

const VIEWS = [
  { key: "agora", label: "Agora" },
  { key: "periodo", label: "Período" },
  { key: "atrasos", label: "Fora do prazo" },
];
const NUCLEOS = ["", "NMT", "NIR", "NSS", "GTI"].map((k) => ({ key: k, label: k || "Todos" }));
const PRIORITIES = [["", "Todas"], ["URGENT", "Urgente"], ["HIGH", "Alta"], ["MEDIUM", "Média"], ["LOW", "Baixa"]];
const PRIORITY_LABEL = { LOW: "Baixa", MEDIUM: "Média", HIGH: "Alta", URGENT: "Urgente" };
const REASON = Object.fromEntries(SLA_REASONS.map((r) => [r.key, r.label]));

const pctText = (v) => (v == null ? "—" : `${String(v).replace(".", ",")}%`);

// Diferença em pontos percentuais contra o período anterior
function ppHint(now, before, goal) {
  const meta = goal != null ? `meta ${goal}%` : null;
  if (now == null || before == null) return meta ?? "sem período anterior para comparar";
  const d = Math.round((now - before) * 10) / 10;
  const diff = d === 0 ? "igual ao período anterior" : `${d > 0 ? "▲" : "▼"} ${String(Math.abs(d)).replace(".", ",")} p.p. vs. anterior`;
  return meta ? `${meta} · ${diff}` : diff;
}

function TicketLink({ t }) {
  return <Link to={`/painel/chamado/${t.id}`} className="whitespace-nowrap font-mono text-xs text-brand-600 hover:underline dark:text-brand-400">{t.ticketNumber}</Link>;
}

const subject = (t) => (
  <span className="block max-w-[18rem]">
    <span className="block truncate text-slate-800 dark:text-gray-100">{t.subcategory ?? t.category}</span>
    <span className="block truncate text-xs text-slate-400 dark:text-gray-500">{t.requester} · {t.department}</span>
  </span>
);

// ── Agora ─────────────────────────────────────────────────────────────────────

function LiveView({ params }) {
  useServerTick(60000);
  const sla = useSla();
  const { data, loading, error, reload } = useRemote("/analytics/sla/live", { params });
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => {
    const id = setInterval(() => reloadRef.current(), 120000);
    return () => clearInterval(id);
  }, []);
  if (error) return <LoadError onRetry={reload} />;
  const now = serverNow();
  // A situação é refeita aqui a cada minuto; a lista é a do servidor
  const rows = (data?.tickets ?? []).map((t) => ({ ...t, badge: slaBadge(viewFor(sla, t, now), now) }));
  const c = data?.counts;
  return (
    <div className="space-y-5">
      <div className="motion-stagger grid grid-cols-2 gap-4 lg:grid-cols-5">
        <KpiCard label="Estourados" loading={loading} value={c?.late ?? 0} hint="1º atendimento ou solução" />
        <KpiCard label="Vencendo" loading={loading} value={c?.warn ?? 0} hint={`mais de ${sla.warnPct}% do prazo usado`} />
        <KpiCard label="No prazo" loading={loading} value={c?.ok ?? 0} hint="com folga" />
        <KpiCard label="Parados" loading={loading} value={c?.paused ?? 0} hint="pausados ou em manutenção" />
        <KpiCard label="Sem técnico" loading={loading} value={c?.unassigned ?? 0} hint="com SLA, ninguém assumiu" />
      </div>
      <TableCard
        title="Fila por urgência" icon={Timer}
        note={data?.untracked ? `${data.untracked} chamado(s) em aberto não têm SLA (abertos antes de ligar, ou isentos).` : undefined}
      >
        {loading && !data ? <Loading /> : (
          <DataTable
            rowKey={(r) => r.id} rows={rows} empty="Nenhum chamado em aberto com SLA"
            columns={[
              { key: "ticketNumber", label: "Chamado", render: (t) => <TicketLink t={t} /> },
              { key: "subject", label: "Assunto", render: subject },
              { key: "badge", label: "Situação", render: (t) => <SlaPill badge={t.badge} /> },
              { key: "deadline", label: "Prazo de solução", render: (t) => <span className="whitespace-nowrap text-xs">{fullDate(t.sla.deadline)}</span> },
              { key: "priority", label: "Prioridade", render: (t) => PRIORITY_LABEL[t.priority] },
              { key: "nucleo", label: "Núcleo" },
              { key: "technician", label: "Técnico", render: (t) => t.technician ?? <span className="text-amber-700 dark:text-amber-300">Sem técnico</span> },
              { key: "status", label: "Status", render: (t) => STATUS_LABEL[t.status] ?? t.status },
            ]}
          />
        )}
        {data && data.total > rows.length && <Note>Mostrando os {rows.length} mais urgentes de {data.total}.</Note>}
      </TableCard>
    </div>
  );
}

// ── Período ───────────────────────────────────────────────────────────────────

function useSeries() {
  const { dark } = useTheme();
  return dark ? { met: "#3b82f6", missed: "#ef4444", surface: "#151925" } : { met: "#2563eb", missed: "#dc2626", surface: "#ffffff" };
}

const SERIES_LABEL = { met: "No prazo", missed: "Fora do prazo", pct: "Solução", responsePct: "1º atendimento" };
const bucketLabel = (unit) => (v) => (unit === "month" ? fmtMonth(v) : `${v.slice(8)}/${v.slice(5, 7)}`);
const bucketFull = (unit) => (v) => (unit === "month" ? fmtMonth(v) : unit === "week" ? `Semana de ${v.slice(8)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : `${v.slice(8)}/${v.slice(5, 7)}/${v.slice(0, 4)}`);

function TrendCharts({ report, loading }) {
  const { grid, tick, tooltip } = useChartTheme();
  const s = useSeries();
  const rows = report?.trend ?? [];
  const unit = report?.trendUnit;
  const per = { day: "por dia", week: "por semana", month: "por mês" }[unit] ?? "";
  const axis = { fontSize: 11, fill: tick };
  const margin = { top: 8, right: 20, left: -16, bottom: 0 };
  const interval = rows.length > 16 ? Math.floor(rows.length / 10) : 0;
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <ChartShell title={`Cumprimento ${per}`} icon={TrendingUp}>
        <ChartState loading={loading} empty={!rows.some((r) => r.pct != null || r.responsePct != null)} height="h-48">
          <ResponsiveContainer width="100%" height={230}>
            <LineChart data={rows} margin={margin}>
              <CartesianGrid strokeDasharray="3 3" stroke={grid} vertical={false} />
              <XAxis dataKey="bucket" tickFormatter={bucketLabel(unit)} tick={axis} tickLine={false} axisLine={false} interval={interval} />
              <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v) => `${v}%`} tick={axis} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltip} labelFormatter={bucketFull(unit)} formatter={(v, n) => [pctText(v), SERIES_LABEL[n]]} />
              <Legend iconType="plainline" iconSize={14} wrapperStyle={{ fontSize: 11 }} formatter={(v) => <span className="text-slate-600 dark:text-gray-300">{SERIES_LABEL[v]}</span>} />
              <ReferenceLine y={report?.policy.goalPct} stroke={tick} strokeDasharray="4 4" label={{ value: `Meta ${report?.policy.goalPct}%`, position: "insideBottomRight", fontSize: 11, fill: tick }} />
              <Line type="linear" dataKey="pct" stroke={s.met} strokeWidth={2} connectNulls dot={rows.length <= 16 ? { r: 4, fill: s.met, stroke: s.surface, strokeWidth: 2 } : false} activeDot={{ r: 5 }} isAnimationActive={false} />
              <Line type="linear" dataKey="responsePct" stroke={tick} strokeWidth={2} strokeDasharray="5 3" connectNulls dot={false} activeDot={{ r: 5 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </ChartState>
      </ChartShell>
      <ChartShell title={`Chamados no prazo e fora ${per}`} icon={BarChart2}>
        <ChartState loading={loading} empty={rows.length === 0} height="h-48">
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={rows} margin={margin}>
              <CartesianGrid strokeDasharray="3 3" stroke={grid} vertical={false} />
              <XAxis dataKey="bucket" tickFormatter={bucketLabel(unit)} tick={axis} tickLine={false} axisLine={false} interval={interval} />
              <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltip} cursor={false} labelFormatter={bucketFull(unit)} formatter={(v, n) => [v, SERIES_LABEL[n]]} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} formatter={(v) => <span className="text-slate-600 dark:text-gray-300">{SERIES_LABEL[v]}</span>} />
              <Bar dataKey="met" stackId="a" fill={s.met} stroke={s.surface} strokeWidth={1} maxBarSize={28} isAnimationActive={false} />
              <Bar dataKey="missed" stackId="a" fill={s.missed} stroke={s.surface} strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </ChartState>
      </ChartShell>
    </div>
  );
}

const DIMENSIONS = [
  { key: "byNucleo", label: "Núcleo" }, { key: "byTechnician", label: "Técnico" }, { key: "byCategory", label: "Categoria" },
  { key: "bySubcategory", label: "Subcategoria" }, { key: "byDepartment", label: "Setor" }, { key: "byPriority", label: "Prioridade" },
];

// Cumprimento em barra com o traço da meta; abaixo da meta o texto diz (não só a cor)
function Compliance({ pct, goal }) {
  if (pct == null) return <span className="text-slate-400">—</span>;
  const under = pct < goal;
  return (
    <span className="flex items-center justify-end gap-2">
      <span className="relative hidden h-1.5 w-24 overflow-hidden rounded-full bg-slate-100 dark:bg-gray-800 sm:block" aria-hidden>
        <span className={`absolute inset-y-0 left-0 rounded-full ${under ? "bg-red-600 dark:bg-red-500" : "bg-brand-600 dark:bg-brand-500"}`} style={{ width: `${pct}%` }} />
        <span className="absolute inset-y-0 w-0.5 bg-slate-500 dark:bg-gray-300" style={{ left: `${goal}%` }} />
      </span>
      <span className="w-16 text-right font-semibold text-slate-800 dark:text-gray-100" title={under ? "Abaixo da meta" : "Dentro da meta"}>{under ? "▼ " : ""}{pctText(pct)}</span>
    </span>
  );
}

function Breakdown({ report, range }) {
  const [dim, setDim] = useState("byNucleo");
  const meta = DIMENSIONS.find((d) => d.key === dim);
  const goal = report.policy.goalPct;
  const rows = report[dim];
  const columns = [
    { key: "label", label: meta.label, render: (r) => (r.category ? <span>{r.label} <span className="text-xs text-slate-400">· {r.category}</span></span> : r.label), csv: (r) => (r.category ? `${r.category} › ${r.label}` : r.label) },
    { key: "tracked", label: "Com SLA", align: "right" },
    { key: "met", label: "No prazo", align: "right" },
    { key: "missed", label: "Fora", align: "right" },
    { key: "openLate", label: "Abertos vencidos", align: "right" },
    { key: "pct", label: "Cumprimento", align: "right", render: (r) => <Compliance pct={r.pct} goal={goal} />, csv: (r) => pctText(r.pct) },
    { key: "responsePct", label: "1º atend.", align: "right", render: (r) => pctText(r.responsePct), csv: (r) => pctText(r.responsePct) },
    { key: "avgResponseMin", label: "Tempo p/ assumir", align: "right", render: (r) => fmtBusinessMin(r.avgResponseMin) },
    { key: "avgResolveMin", label: "Tempo p/ resolver", align: "right", render: (r) => fmtBusinessMin(r.avgResolveMin) },
    { key: "avgOverrunMin", label: "Atraso médio", align: "right", render: (r) => fmtBusinessMin(r.avgOverrunMin) },
  ];
  return (
    <TableCard
      title={`Cumprimento por ${meta.label.toLowerCase()}`} icon={Users}
      right={
        <button type="button" onClick={() => downloadCsv(`sla-${meta.label.toLowerCase()}-${range.from}-${range.to}.csv`, columns.map((c) => (c.key.startsWith("avg") ? { ...c, label: `${c.label} (min úteis)` } : c)), rows)} disabled={!rows.length} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-40">
          <Download size={13} /> CSV
        </button>
      }
      note="Tempos em horas úteis, sem as pausas. O traço na barra é a meta."
    >
      <Segmented options={DIMENSIONS} value={dim} onChange={setDim} className="mb-3 max-w-full overflow-x-auto" />
      <DataTable rowKey={(r) => r.key} rows={rows} columns={columns} empty="Nenhum chamado com SLA no período" />
    </TableCard>
  );
}

function PeriodView({ remote, prev, range }) {
  const { data: r, loading, error, reload } = remote;
  if (error) return <LoadError onRetry={reload} />;
  const t = r?.totals;
  const p = prev.data?.totals;
  return (
    <div className="space-y-5">
      <div className="motion-stagger grid grid-cols-2 gap-4 lg:grid-cols-6">
        <KpiCard label="Cumprimento da solução" loading={loading && !r} value={pctText(t?.pct)} hint={ppHint(t?.pct, p?.pct, r?.policy.goalPct)} />
        <KpiCard label="Cumprimento do 1º atendimento" loading={loading && !r} value={pctText(t?.responsePct)} hint={ppHint(t?.responsePct, p?.responsePct)} />
        <KpiCard label="Fora do prazo" loading={loading && !r} value={(t?.missed ?? 0) + (t?.openLate ?? 0)} hint={`${t?.openLate ?? 0} ainda em aberto`} />
        <KpiCard label="Tempo para assumir" loading={loading && !r} value={fmtBusinessMin(t?.avgResponseMin)} hint="média, em tempo útil" />
        <KpiCard label="Tempo para resolver" loading={loading && !r} value={fmtBusinessMin(t?.avgResolveMin)} hint="média, sem as pausas" />
        <KpiCard label="Atraso médio" loading={loading && !r} value={fmtBusinessMin(t?.avgOverrunMin)} hint="de quem passou do prazo" />
      </div>
      <TrendCharts report={r} loading={loading && !r} />
      {r && <Breakdown report={r} range={range} />}
      {t && (
        <Note>
          {t.tracked} chamado(s) abertos no período com SLA{t.untracked ? `, ${t.untracked} sem SLA` : ""}{t.cancelled ? ` e ${t.cancelled} cancelado(s) fora da conta` : ""}.
          {" "}Abertos já vencidos contam como fora do prazo. Pausas somaram em média {fmtBusinessMin(t.avgPausedMin)} úteis por chamado.
        </Note>
      )}
    </div>
  );
}

// ── Fora do prazo ─────────────────────────────────────────────────────────────

function ViolationsView({ remote, range }) {
  const [only, setOnly] = useState("todos");
  const { data: r, loading, error, reload } = remote;
  const rows = useMemo(() => (r?.violations ?? []).filter((v) => only === "todos" || (only === "abertos" ? !v.completedAt : !v.sla.reason)), [r, only]);
  if (error) return <LoadError onRetry={reload} />;
  if (loading && !r) return <Loading />;
  const missing = r.totals.unjustified;
  const columns = [
    { key: "ticketNumber", label: "Chamado", render: (t) => <TicketLink t={t} /> },
    { key: "subject", label: "Assunto", render: subject, csv: (t) => [t.category, t.subcategory].filter(Boolean).join(" › ") },
    { key: "overdueMin", label: "Atraso da solução", align: "right", render: (t) => (t.overdueMin == null ? "—" : fmtBusinessMin(t.overdueMin)) },
    { key: "responseOverdueMin", label: "Atraso do 1º atend.", align: "right", render: (t) => (t.responseOverdueMin == null ? "—" : fmtBusinessMin(t.responseOverdueMin)) },
    { key: "status", label: "Status", render: (t) => STATUS_LABEL[t.status] ?? t.status, csv: (t) => STATUS_LABEL[t.status] ?? t.status },
    { key: "nucleo", label: "Núcleo" },
    { key: "technician", label: "Técnico", render: (t) => t.technician ?? "—" },
    { key: "reason", label: "Motivo", render: (t) => (t.sla.reason ? <span title={t.sla.reasonNote ?? undefined}>{REASON[t.sla.reason] ?? t.sla.reason}</span> : <span className="text-amber-700 dark:text-amber-300">Sem justificativa</span>), csv: (t) => REASON[t.sla.reason] ?? "" },
  ];
  const csvColumns = [
    ...columns.map((c) => (/Overdue|overdue/.test(c.key) ? { ...c, label: `${c.label} (min úteis)` } : c)),
    { key: "reasonNote", label: "Detalhes do motivo", csv: (t) => t.sla.reasonNote ?? "" },
    { key: "requester", label: "Solicitante" }, { key: "department", label: "Setor" },
    { key: "priority", label: "Prioridade", csv: (t) => PRIORITY_LABEL[t.priority] },
    { key: "deadline", label: "Prazo", csv: (t) => fullDate(t.sla.deadline) },
  ];
  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <ChartShell title="Motivos informados" icon={AlertTriangle}>
          <ChartState empty={!r.reasons.length}><RankBars data={r.reasons} xKey="label" yKey="total" /></ChartState>
          {missing > 0 && <p className="mt-3 text-xs text-slate-500 dark:text-gray-400">{missing} de {r.totals.violations} ainda sem justificativa (registre na tela do chamado).</p>}
        </ChartShell>
        <ChartShell title="Tamanho do atraso da solução" icon={Timer}>
          <ChartState empty={!r.overruns.some((o) => o.total)}><RankBars data={r.overruns} xKey="label" yKey="total" /></ChartState>
        </ChartShell>
      </div>
      <TableCard
        title={`Chamados fora do prazo (${rows.length})`} icon={AlertTriangle}
        right={
          <div className="flex flex-wrap items-center gap-2">
            <Segmented options={[{ key: "todos", label: "Todos" }, { key: "abertos", label: "Em aberto" }, { key: "sem", label: "Sem justificativa" }]} value={only} onChange={setOnly} />
            <button type="button" onClick={() => downloadCsv(`sla-fora-do-prazo-${range.from}-${range.to}.csv`, csvColumns, rows)} disabled={!rows.length} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-40"><Download size={13} /> CSV</button>
          </div>
        }
        note={r.totals.violations > r.violations.length ? `Lista limitada aos ${r.violations.length} maiores atrasos de ${r.totals.violations}.` : undefined}
      >
        <DataTable rowKey={(t) => t.id} rows={rows} columns={columns} empty="Nenhum chamado fora do prazo" />
      </TableCard>
    </div>
  );
}

// `report`/`prev` ficam aqui para as três visões e os filtros não refazerem a busca ao trocar de aba interna
export default function SlaPanel({ range }) {
  const { user } = useAuth();
  const sla = useSla();
  const [view, setView] = useState("agora");
  const [nucleo, setNucleo] = useState("");
  const [priority, setPriority] = useState("");
  const extra = `${nucleo ? `&nucleo=${nucleo}` : ""}${priority ? `&priority=${priority}` : ""}`;
  const needsReport = view !== "agora";
  const remote = useRemote("/analytics/sla/report", { params: `${rangeQuery(range)}${extra}`, enabled: needsReport });
  const prev = useRemote("/analytics/sla/report", { params: `${rangeQuery(prevPeriod(range))}${extra}`, enabled: view === "periodo" });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented options={VIEWS} value={view} onChange={setView} className="max-w-full overflow-x-auto" />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {user?.role === "ADMIN" && <Segmented options={NUCLEOS} value={nucleo} onChange={setNucleo} />}
          <select aria-label="Prioridade" className="field-input w-auto py-1.5 text-sm" value={priority} onChange={(e) => setPriority(e.target.value)}>
            {PRIORITIES.map(([k, label]) => <option key={k} value={k}>{k ? label : "Todas as prioridades"}</option>)}
          </select>
        </div>
      </div>

      {!sla.enabled && (
        <EmptyState
          icon={Timer} title="O SLA está desligado"
          description="Defina as metas, o expediente e os feriados e ligue o SLA. A partir daí os chamados novos passam a ter prazo e este relatório começa a contar."
          action={user?.role === "ADMIN" && <Link to="/painel/sla" className="btn-primary inline-flex px-4 py-2 text-sm"><Settings2 size={14} /> Configurar SLA</Link>}
        />
      )}
      {sla.enabled && view === "agora" && <LiveView params={extra ? `?${extra.slice(1)}` : ""} />}
      {view === "periodo" && <PeriodView remote={remote} prev={prev} range={range} />}
      {view === "atrasos" && <ViolationsView remote={remote} range={range} />}
    </div>
  );
}
