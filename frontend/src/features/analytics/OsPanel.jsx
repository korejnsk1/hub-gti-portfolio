import { useState } from "react";
import { Boxes, ShieldCheck } from "lucide-react";
import Segmented from "../../components/kit/Segmented";
import { ChartCard, KpiCard, MonthlyChart } from "./charts";
import { pctDelta } from "./dates";
import DetailTable from "./DetailTable";
import { fmtMin, pctOf, rangeQuery } from "./format";
import useRemote from "./useRemote";
import { DataTable, LoadError, Loading, Note, TableCard } from "./widgets";

const top = (rows) => (rows || []).slice(0, 10);

const VIEWS = [
  { key: "resumo", label: "Resumo" },
  { key: "execucao", label: "Execução e fluxo" },
  { key: "detalhe", label: "Detalhamento" },
];

function Summary({ report }) {
  const { osData, osMonthly, osLoading, loading, totals, prevTotals } = report;
  const delta = (key) => (totals && prevTotals ? pctDelta(totals[key], prevTotals.data[key]) : null);
  return (
    <div className="space-y-5">
      <div className="motion-stagger grid grid-cols-2 gap-4 md:max-w-xl">
        <KpiCard label="OS abertas" loading={loading} value={totals?.osTotal ?? "—"} delta={delta("osTotal")} />
        <KpiCard label="OS concluídas" loading={loading} value={totals?.osConcluida ?? "—"} delta={delta("osConcluida")} />
      </div>
      {(osMonthly.length > 1 || osLoading) && <MonthlyChart data={osMonthly} loading={osLoading} title="Volume mensal de OS" />}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <ChartCard title="OS por status (Top 10)" data={top(osData.byStatus)} xKey="label" loading={osLoading} />
        <ChartCard title="OS por tipo (Top 10)" data={top(osData.byTipo)} xKey="label" loading={osLoading} />
        <ChartCard title="OS por núcleo (Top 10)" data={top(osData.byUnit)} xKey="unit" loading={osLoading} />
        <ChartCard title="OS por técnico (Top 10)" data={top(osData.byTecnico)} xKey="tecnico" loading={osLoading} />
      </div>
    </div>
  );
}

const approvalColumns = [
  { key: "label", label: "Etapa", cellClass: "font-medium text-slate-700 dark:text-gray-200" },
  { key: "total", label: "Exigidas", align: "right" },
  { key: "approved", label: "Aceitas", align: "right" },
  { key: "rejected", label: "Recusadas", align: "right" },
  { key: "pending", label: "Pendentes", align: "right" },
  { key: "avgMinutes", label: "Tempo médio de resposta", align: "right", render: (r) => fmtMin(r.avgMinutes) },
];

function Execution({ range }) {
  const { data: d, loading, error, reload } = useRemote("/analytics/os/insights", { params: rangeQuery(range) });
  if (error) return <LoadError onRetry={reload} />;
  if (loading && !d) return <Loading height="h-64" />;
  if (!d) return null;
  const { completion: c, linked: l, events: e } = d;
  const timed = (rows) => rows.filter((r) => r.avgMinutes != null).map((r) => ({ ...r, avgMinutes: r.avgMinutes }));
  return (
    <div className="space-y-5">
      <div className="motion-stagger grid grid-cols-2 gap-4 md:grid-cols-4">
        <KpiCard label="Tempo de execução" value={fmtMin(c.avgMinutes)} hint={`${c.samples} OS concluída${c.samples === 1 ? "" : "s"} (do início à conclusão)`} />
        <KpiCard label="Tempo até concluir" value={fmtMin(c.totalAvgMinutes)} hint="da criação à conclusão" />
        <KpiCard label="OS vindas de chamados" value={l.fromTickets} hint={`${pctOf(l.fromTickets, d.total) ?? 0}% das ${d.total} OS`} />
        <KpiCard label="Chamados com OS" value={l.tickets} hint={`${l.standalone} OS sem chamado`} />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <ChartCard title="Tempo médio de execução por tipo" data={timed(c.byTipo)} xKey="label" yKey="avgMinutes" format={fmtMin} onlyBar />
        <ChartCard title="Tempo médio de execução por técnico" data={timed(c.byTecnico).slice(0, 10)} xKey="label" yKey="avgMinutes" format={fmtMin} onlyBar />
      </div>

      <TableCard title="Autorização e termo de recebimento" icon={ShieldCheck} note="OS que exigem aceite do responsável (recolhimento) ou termo eletrônico de recebimento (entrega).">
        <DataTable
          columns={approvalColumns}
          rows={[{ label: "Autorização do responsável", ...d.authorization }, { label: "Termo de recebimento", ...d.deliveryTerm }].filter((r) => r.total > 0)}
          empty="Nenhuma OS exigiu autorização ou termo no período"
          rowKey={(r) => r.label}
        />
      </TableCard>

      <TableCard title="Itens emprestados em eventos" icon={Boxes}>
        {e.lines === 0 ? (
          <Note>Nenhum item de estoque foi vinculado a OS de Evento no período.</Note>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <KpiCard label="Emprestados" value={e.quantity} hint={`${e.lines} linha${e.lines === 1 ? "" : "s"}`} />
              <KpiCard label="Devolvidos" value={e.returned} hint={`${pctOf(e.returned, e.quantity) ?? 0}% do total`} />
              <KpiCard label="Não devolvidos" value={e.notReturned} hint="com justificativa" />
              <KpiCard label="Pendentes" value={e.pending} hint="aguardando devolução" />
            </div>
            <ChartCard title="Itens mais emprestados (Top 10)" data={e.topItems} xKey="label" onlyBar />
          </div>
        )}
      </TableCard>
    </div>
  );
}

// Aba Ordens de Serviço: totais do período, tempos e fluxo de aceite, e a lista completa.
export default function OsPanel({ report, range }) {
  const [view, setView] = useState("resumo");
  return (
    <div className="space-y-5">
      <Segmented options={VIEWS} value={view} onChange={setView} />
      {view === "resumo" && <Summary report={report} />}
      {view === "execucao" && <Execution range={range} />}
      {view === "detalhe" && <DetailTable kind="os" range={range} />}
    </div>
  );
}
