import { Star, Users } from "lucide-react";
import { ChartCard, KpiCard } from "./charts";
import { fmtMin, rangeQuery } from "./format";
import useRemote from "./useRemote";
import { DataTable, LoadError, Loading, TableCard } from "./widgets";

const top = (rows, key) => rows.filter((r) => r[key] > 0).sort((a, b) => b[key] - a[key]).slice(0, 10);

// Aba Equipe: carga de cada técnico (fila de agora, produção no período, OS e, para administradores, a nota)
export default function TeamPanel({ range }) {
  const { data: d, loading, error, reload } = useRemote("/analytics/team/workload", { params: rangeQuery(range) });
  if (error) return <LoadError onRetry={reload} />;
  if (loading && !d) return <Loading height="h-64" />;
  if (!d) return null;
  const rows = d.technicians;
  const sum = (key) => rows.reduce((s, r) => s + r[key], 0);

  const columns = [
    { key: "technician", label: "Técnico", cellClass: "font-medium text-slate-700 dark:text-gray-200" },
    { key: "openNow", label: "Em aberto agora", align: "right" },
    { key: "assigned", label: "Atribuídos", align: "right" },
    { key: "completed", label: "Concluídos", align: "right" },
    { key: "avgResolutionMinutes", label: "Tempo médio", align: "right", render: (r) => fmtMin(r.avgResolutionMinutes) },
    { key: "os", label: "OS (concluídas/total)", align: "right", render: (r) => `${r.osDone}/${r.osTotal}` },
    ...(d.csatIncluded ? [{
      key: "csat", label: "Avaliação", align: "right",
      render: (r) => (r.csatAvg == null ? "—" : (
        <span className="inline-flex items-center gap-1">
          <span className="font-semibold">{r.csatAvg.toFixed(1)}</span><Star size={12} className="fill-amber-400 text-amber-400" />
          <span className="text-xs text-slate-400 dark:text-gray-500">({r.csatTotal})</span>
        </span>
      )),
    }] : []),
  ];

  return (
    <div className="space-y-5">
      <div className="motion-stagger grid grid-cols-2 gap-4 md:grid-cols-4">
        <KpiCard label="Técnicos com atividade" value={rows.length} hint="no período ou com fila" />
        <KpiCard label="Em aberto agora" value={sum("openNow")} hint="chamados na fila da equipe" />
        <KpiCard label="Concluídos" value={sum("completed")} hint="no período" />
        <KpiCard label="OS atendidas" value={sum("osTotal")} hint={`${sum("osDone")} concluídas`} />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <ChartCard title="Concluídos por técnico (Top 10)" data={top(rows, "completed")} xKey="technician" yKey="completed" onlyBar />
        <ChartCard title="Fila atual por técnico (Top 10)" data={top(rows, "openNow")} xKey="technician" yKey="openNow" onlyBar />
      </div>

      <TableCard title="Carga por técnico" icon={Users} note={d.csatIncluded ? "A avaliação considera as notas recebidas no período." : undefined}>
        <DataTable columns={columns} rows={rows} empty="Nenhum técnico com atividade no período" rowKey={(r) => r.technicianId} />
      </TableCard>
    </div>
  );
}
