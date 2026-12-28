import { Link } from "react-router-dom";
import { AlertTriangle, RefreshCw, Wrench } from "lucide-react";
import { ChartCard, KpiCard } from "./charts";
import useRemote from "./useRemote";
import { DataTable, LoadError, Loading, TableCard } from "./widgets";

const top = (rows) => (rows || []).slice(0, 10);

const assetName = (a) => a.tombo || a.hostname || `#${a.id}`;
const assetLink = (a) => (
  <Link to={`/painel/ativos/${a.id}`} className="font-medium text-brand-600 hover:underline dark:text-brand-400">
    {assetName(a)}{a.hostname && a.tombo ? <span className="ml-1.5 font-normal text-slate-400 dark:text-gray-500">{a.hostname}</span> : null}
  </Link>
);
const base = [
  { key: "asset", label: "Ativo", render: assetLink },
  { key: "subcategory", label: "Tipo" },
  { key: "setor", label: "Setor" },
];
const since = (label) => ({ key: "days", label, align: "right", render: (r) => (r.days === 0 ? "hoje" : `${r.days} dia${r.days === 1 ? "" : "s"}`) });

// Pontos de atenção do parque: o que está parado, sem destino, dando trabalho ou envelhecendo
function Attention() {
  const { data: d, loading, error, reload } = useRemote("/analytics/assets/insights");
  if (error) return <LoadError onRetry={reload} />;
  if (loading && !d) return <Loading height="h-48" />;
  if (!d) return null;
  return (
    <div className="space-y-5">
      <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300">Pontos de atenção</h2>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <TableCard title={`Em manutenção (${d.maintenance.total})`} icon={Wrench} note="Dias desde a última atualização do ativo, do mais antigo para o mais recente.">
          <DataTable columns={[...base, since("Há")]} rows={d.maintenance.items} empty="Nenhum ativo em manutenção" rowKey={(r) => r.id} />
        </TableCard>
        <TableCard title={`Ativos sem alocação (${d.unallocated.total})`} icon={AlertTriangle} note="Ativos em uso (status Ativo) sem setor/pessoa alocados e sem usuário vinculado.">
          <DataTable columns={[...base, since("Cadastrado há")]} rows={d.unallocated.items} empty="Todos os ativos estão alocados" rowKey={(r) => r.id} />
        </TableCard>
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <TableCard title="Ativos com mais OS">
          <DataTable columns={[...base, { key: "total", label: "OS", align: "right" }]} rows={d.mostOs} empty="Nenhum ativo vinculado a OS" rowKey={(r) => r.id} />
        </TableCard>
        <ChartCard title="Tempo no parque" data={d.age} xKey="label" onlyBar />
      </div>
      <p className="text-xs text-slate-400 dark:text-gray-500">O tempo no parque conta desde o cadastro do ativo no sistema (não há data de compra).</p>
    </div>
  );
}

// Aba Parqueamento: retrato do estado atual dos itens (não depende de período).
export default function AssetsPanel({ report }) {
  const { assetsData, assetsLoading, loadAssets } = report;
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-slate-500 dark:text-gray-400">Distribuição atual do parqueamento — não depende de período</p>
        <button type="button" onClick={loadAssets} disabled={assetsLoading} className="inline-flex items-center gap-1.5 text-xs text-slate-500 transition hover:text-brand-600 disabled:opacity-40 dark:text-gray-400 dark:hover:text-brand-400">
          <RefreshCw size={14} className={assetsLoading ? "animate-spin" : ""} /> Atualizar
        </button>
      </div>
      <div className="motion-stagger grid grid-cols-2 gap-4 md:grid-cols-4">
        <KpiCard label="Total de itens" loading={assetsLoading} value={assetsData.total ?? "—"} delta={null} hint="no parqueamento" />
        {(assetsData.byStatus || []).slice(0, 3).map((s) => (
          <KpiCard key={s.label} label={s.label} loading={assetsLoading} value={s.total} delta={null} hint="itens" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <ChartCard title="Itens por status (Top 10)" data={top(assetsData.byStatus)} xKey="label" loading={assetsLoading} />
        <ChartCard title="Itens por departamento (Top 10)" data={top(assetsData.byDepartment)} xKey="label" loading={assetsLoading} />
        <ChartCard title="Itens por categoria (Top 10)" data={top(assetsData.byCategory)} xKey="label" loading={assetsLoading} />
        <ChartCard title="Itens por subcategoria (Top 10)" data={top(assetsData.bySubcategory)} xKey="label" loading={assetsLoading} />
        <ChartCard title="Itens por setor (Top 10)" data={top(assetsData.bySetor)} xKey="label" loading={assetsLoading} onlyBar />
      </div>
      <Attention />
    </div>
  );
}
