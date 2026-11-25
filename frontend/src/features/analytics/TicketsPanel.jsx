import { useState } from "react";
import { Spinner } from "../../components/ui";
import Segmented from "../../components/kit/Segmented";
import { ChartCard, DailyChart, KpiCard, MonthlyChart, SlaStrip } from "./charts";
import { pctDelta } from "./dates";
import DetailTable from "./DetailTable";
import { rangeQuery } from "./format";
import { BacklogView, FlowView, ServiceView } from "./TicketsFlow";
import useRemote from "./useRemote";

const top = (rows) => (rows || []).slice(0, 10);

const VIEWS = [
  { key: "resumo", label: "Resumo" },
  { key: "atendimento", label: "Atendimento" },
  { key: "fluxo", label: "Fluxo e qualidade" },
  { key: "fila", label: "Fila atual" },
  { key: "detalhe", label: "Detalhamento" },
];

function Summary({ report }) {
  const { data, daily, monthly, others, loading, sla, totals, prevTotals } = report;
  const delta = (key) => (totals && prevTotals ? pctDelta(totals[key], prevTotals.data[key]) : null);

  return (
    <div className="space-y-5">
      <div className="motion-stagger grid grid-cols-2 gap-4 md:grid-cols-4">
        <KpiCard label="Chamados abertos" loading={loading} value={totals?.ticketsTotal ?? "—"} delta={delta("ticketsTotal")} />
        <KpiCard label="Chamados concluídos" loading={loading} value={totals?.ticketsCompleted ?? "—"} delta={delta("ticketsCompleted")} />
        <KpiCard label="Tempo médio de resolução" unit="min" loading={loading} value={totals?.avgResolutionMinutes ?? "—"} delta={delta("avgResolutionMinutes")} lowerIsBetter />
        <KpiCard label="Cumprimento de SLA" loading={loading} value={sla?.onTimePct != null ? `${sla.onTimePct}%` : "—"} delta={null} hint={sla?.goalPct != null && sla?.enabled ? `meta ${sla.goalPct}%` : "no período selecionado"} />
      </div>

      <SlaStrip sla={sla} loading={loading} />

      {(monthly.length > 1 || loading) && <MonthlyChart data={monthly} loading={loading} />}
      <DailyChart data={daily} loading={loading} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <ChartCard title="Chamados por núcleo (Top 10)" data={top(data.byUnit)} xKey="unit" loading={loading} />
        <ChartCard title="Tempo médio de resolução por núcleo, em minutos (Top 10)" data={top(data.avgByUnit)} xKey="unit" yKey="avgMinutes" loading={loading} onlyBar />
        <ChartCard title="Chamados por técnico (Top 10)" data={top(data.byTech)} xKey="technician" loading={loading} />
        <ChartCard title="Setores mais solicitantes (Top 10)" data={top(data.byDept)} xKey="department" loading={loading} />
        <ChartCard title="Categorias mais solicitadas (Top 10)" data={top(data.byCat)} xKey="category" loading={loading} />
        <ChartCard title="Subcategorias mais utilizadas (Top 10)" data={top(data.bySubcat)} xKey="subcategory" loading={loading} />
        <ChartCard title="Usuários mais solicitantes (Top 10)" data={top(data.topRequesters)} xKey="name" loading={loading} />
      </div>

      <section aria-label="Chamados Outro" className="card p-5">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300">Chamados &ldquo;Outro&rdquo; — para reclassificação</h2>
        <p className="mb-4 mt-1 text-xs text-slate-500 dark:text-gray-400">Chamados abertos com descrição livre, úteis para planejamento preventivo.</p>
        {loading ? (
          <div className="flex h-20 items-center justify-center"><Spinner /></div>
        ) : others.length === 0 ? (
          <div className="py-6 text-center text-sm text-slate-400 dark:text-gray-500">Nenhum chamado no período</div>
        ) : (
          <ul className="grid max-h-96 gap-2 overflow-y-auto md:grid-cols-2">
            {others.map((o) => (
              <li key={o.id} className="rounded-xl border border-slate-200 px-4 py-3 dark:border-gray-700">
                <div className="mb-1 flex items-center gap-2">
                  <span className="font-mono text-xs text-slate-500 dark:text-gray-400">{o.ticketNumber}</span>
                  <span className="text-xs text-slate-400 dark:text-gray-500">{o.category?.name}</span>
                </div>
                <p className="line-clamp-2 text-sm text-slate-700 dark:text-gray-300">{o.freeTextDescription}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// Aba Chamados: o resumo do período e, nas outras visões, o que está por trás dos números.
export default function TicketsPanel({ report, range }) {
  const [view, setView] = useState("resumo");
  // Atendimento e Fluxo leem o mesmo conjunto: busca uma vez enquanto qualquer das duas estiver aberta
  const insights = useRemote("/analytics/tickets/insights", { params: rangeQuery(range), enabled: view === "atendimento" || view === "fluxo" });

  return (
    <div className="space-y-5">
      <Segmented options={VIEWS} value={view} onChange={setView} className="max-w-full overflow-x-auto" />
      {view === "resumo" && <Summary report={report} />}
      {view === "atendimento" && <ServiceView insights={insights} />}
      {view === "fluxo" && <FlowView insights={insights} />}
      {view === "fila" && <BacklogView />}
      {view === "detalhe" && <DetailTable kind="tickets" range={range} />}
    </div>
  );
}
