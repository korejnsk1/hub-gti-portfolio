import { Link } from "react-router-dom";
import { CheckSquare, Clock, Flame, Layers } from "lucide-react";
import { ChartCard, KpiCard } from "./charts";
import { fmtMin, pctOf } from "./format";
import useRemote from "./useRemote";
import { DataTable, Heatmap, LoadError, Loading, Note, StageTimeline, TableCard } from "./widgets";

// Visões de chamados além do resumo: como o atendimento acontece, onde o fluxo trava e a fila atual.

const stageHint = (s) => (s?.samples ? `${s.samples} chamado${s.samples === 1 ? "" : "s"}` : "sem dados");

// Atendimento: tempo em cada etapa, prioridade, modalidade e horários de pico
export function ServiceView({ insights }) {
  const { data: d, loading, error, reload } = insights;
  if (error) return <LoadError onRetry={reload} />;
  if (loading && !d) return <Loading height="h-64" />;
  if (!d) return null;
  const { stages } = d;
  return (
    <div className="space-y-5">
      <div className="motion-stagger grid grid-cols-2 gap-4 md:grid-cols-4">
        <KpiCard label="Espera até ser visto" value={fmtMin(stages.wait.avgMinutes)} hint={stageHint(stages.wait)} />
        <KpiCard label="Preparo até iniciar" value={fmtMin(stages.prepare.avgMinutes)} hint={stageHint(stages.prepare)} />
        <KpiCard label="Deslocamento" value={fmtMin(stages.travel.avgMinutes)} hint={stageHint(stages.travel)} />
        <KpiCard label="Execução" value={fmtMin(stages.execution.avgMinutes)} hint={stageHint(stages.execution)} />
      </div>

      <TableCard title="Onde o tempo é gasto" icon={Clock} note="Média de cada etapa, em escala. Chamados sem deslocamento registrado não entram nessa etapa.">
        <StageTimeline stages={stages} format={fmtMin} />
      </TableCard>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <ChartCard title="Chamados por prioridade" data={d.byPriority.filter((p) => p.total > 0)} xKey="label" />
        <ChartCard
          title="Presencial × remoto"
          data={[{ label: "Presencial", total: d.modality.presential }, { label: "Remoto", total: d.modality.remote }].filter((p) => p.total > 0)}
          xKey="label"
        />
      </div>
      <Note>{d.modality.anyDesk} chamado{d.modality.anyDesk === 1 ? "" : "s"} com código do AnyDesk informado no período.</Note>

      <TableCard title="Quando os chamados chegam" icon={Flame} note="Dia da semana e hora de abertura, no horário de Manaus.">
        <Heatmap matrix={d.heatmap} />
      </TableCard>
    </div>
  );
}

// Fluxo e qualidade: reaberturas, cancelamentos, pausas, aprovações e causas
export function FlowView({ insights }) {
  const { data: d, loading, error, reload } = insights;
  if (error) return <LoadError onRetry={reload} />;
  if (loading && !d) return <Loading height="h-64" />;
  if (!d) return null;
  const { statusMix: s, approvals: a } = d;
  const approvers = [
    { key: "name", label: "Aprovador", cellClass: "font-medium text-slate-700 dark:text-gray-200" },
    { key: "total", label: "Pedidos", align: "right" },
    { key: "approved", label: "Aprovados", align: "right" },
    { key: "rejected", label: "Rejeitados", align: "right" },
    { key: "pending", label: "Pendentes", align: "right" },
    { key: "avgMinutes", label: "Tempo médio", align: "right", render: (r) => fmtMin(r.avgMinutes) },
  ];
  return (
    <div className="space-y-5">
      <div className="motion-stagger grid grid-cols-2 gap-4 md:grid-cols-4">
        <KpiCard label="Reabertos" value={d.reopened} hint={`${pctOf(d.reopened, d.total) ?? 0}% dos chamados`} />
        <KpiCard label="Cancelados" value={s.cancelled} hint={`${pctOf(s.cancelled, d.total) ?? 0}% dos chamados`} />
        <KpiCard label="Pausados agora" value={s.pausedNow} hint={`${s.maintenanceNow} em manutenção`} />
        <KpiCard label="Pausa média" value={fmtMin(s.avgPausedMinutes)} hint={`${s.everPaused} chamado${s.everPaused === 1 ? "" : "s"} já pausado${s.everPaused === 1 ? "" : "s"}`} />
      </div>

      <TableCard title="Aprovações" icon={CheckSquare} note="Pedidos de aprovação feitos aos chefes de setor e ao GTI nos chamados abertos no período.">
        <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
          <KpiCard label="Pedidos" value={a.total} hint={`${a.tickets} chamado${a.tickets === 1 ? "" : "s"}`} />
          <KpiCard label="Aprovados" value={a.approved} hint={`${pctOf(a.approved, a.total) ?? 0}% dos pedidos`} />
          <KpiCard label="Rejeitados" value={a.rejected} hint={`${pctOf(a.rejected, a.total) ?? 0}% de rejeição`} />
          <KpiCard label="Tempo de decisão" value={fmtMin(a.avgMinutes)} hint={`${a.pending} pendente${a.pending === 1 ? "" : "s"}`} />
        </div>
        <DataTable columns={approvers} rows={a.byApprover} empty="Nenhum chamado com aprovação no período" rowKey={(r) => r.name} />
      </TableCard>

      <ChartCard title="Causas mais recorrentes (Top 10)" data={d.causes} xKey="cause" onlyBar />
    </div>
  );
}

// Fila atual: tudo que ainda não foi concluído nem cancelado, independente do período
export function BacklogView() {
  const { data: d, loading, error, reload } = useRemote("/analytics/tickets/backlog");
  if (error) return <LoadError onRetry={reload} />;
  if (loading && !d) return <Loading height="h-64" />;
  if (!d) return null;
  const oldest = [
    { key: "ticketNumber", label: "Chamado", render: (r) => <Link to={`/painel/chamado/${r.id}`} className="font-mono text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">{r.ticketNumber}</Link> },
    { key: "department", label: "Setor" },
    { key: "status", label: "Situação" },
    { key: "priority", label: "Prioridade" },
    { key: "technician", label: "Técnico", render: (r) => r.technician ?? "Não atribuído" },
    { key: "days", label: "Aberto há", align: "right", render: (r) => (r.days === 0 ? "hoje" : `${r.days} dia${r.days === 1 ? "" : "s"}`) },
  ];
  return (
    <div className="space-y-5">
      <Note>Retrato de agora: não depende do período selecionado.</Note>
      <div className="motion-stagger grid grid-cols-2 gap-4 md:grid-cols-3">
        <KpiCard label="Em aberto agora" value={d.total} hint="ainda não concluídos" />
        <KpiCard label="Sem técnico" value={d.unassigned} hint="aguardando atribuição" />
        <KpiCard label="Aguardando aprovação" value={d.pendingApproval} hint="chefia ou GTI" />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <ChartCard title="Fila por situação" data={d.byStatus} xKey="label" />
        <ChartCard title="Há quanto tempo estão abertos" data={d.aging} xKey="label" onlyBar />
      </div>
      <TableCard title="Os 10 chamados mais antigos em aberto" icon={Layers}>
        <DataTable columns={oldest} rows={d.oldest} empty="Nenhum chamado em aberto" rowKey={(r) => r.id} />
      </TableCard>
    </div>
  );
}
