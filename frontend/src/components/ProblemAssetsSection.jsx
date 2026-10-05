import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ExternalLink, AlertTriangle } from "lucide-react";
import { api } from "../lib/api";
import { Spinner } from "./ui";

// Bloco "Equipamentos com mais ocorrências" do relatório por setor. Usa os setores
// escolhidos no painel; a janela de dias e o mínimo de ocorrências são próprios daqui
// (não seguem os meses A/B). Regras de contagem: backend/src/controllers/problemAssetsController.js

const WINDOWS = [30, 60, 90, 180, 365];
const MINIMUMS = [2, 3, 5, 10];

const fmtDate = (v) => (v ? new Date(v).toLocaleDateString("pt-BR") : "—");

function GroupTable({ title, hint, rows, emptyText }) {
  return (
    <div className="card p-5">
      <h3 className="text-sm font-semibold text-slate-800 dark:text-gray-100">{title}</h3>
      <p className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">{hint}</p>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-slate-400 dark:text-gray-500">{emptyText}</p>
      ) : (
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-slate-400 dark:text-gray-500">
              <th className="text-left font-medium pb-1">Nome</th>
              <th className="text-right font-medium pb-1">Ocorrências</th>
              <th className="text-right font-medium pb-1">Equipamentos</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-t border-slate-100 dark:border-gray-800">
                <td className="py-1.5 pr-2 text-slate-700 dark:text-gray-200 truncate max-w-[240px]" title={r.label}>{r.label}</td>
                <td className="py-1.5 text-right tabular-nums font-medium text-slate-800 dark:text-gray-100">{r.occurrences}</td>
                <td className="py-1.5 text-right tabular-nums text-slate-500 dark:text-gray-400">{r.assets}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function AssetRow({ asset }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <tr className="border-t border-slate-100 dark:border-gray-800 hover:bg-slate-50 dark:hover:bg-gray-800/50 cursor-pointer" onClick={() => setOpen((v) => !v)}>
        <td className="py-2 pr-2 w-6 text-slate-400"><ChevronDown size={14} className={`transition ${open ? "rotate-180" : ""}`} /></td>
        <td className="py-2 pr-3">
          <Link to={`/painel/ativos/${asset.assetId}`} onClick={(e) => e.stopPropagation()} className="font-mono text-xs text-brand-600 dark:text-brand-400 hover:underline">
            {asset.tombo || `#${asset.assetId}`}
          </Link>
          {asset.hostname && <div className="text-xs text-slate-500 dark:text-gray-400 truncate max-w-[180px]">{asset.hostname}</div>}
        </td>
        <td className="py-2 pr-3 text-xs text-slate-600 dark:text-gray-300">{asset.type ?? "—"}</td>
        <td className="py-2 pr-3 text-xs text-slate-600 dark:text-gray-300">{asset.setor ?? "—"}</td>
        <td className="py-2 pr-3 text-xs text-slate-600 dark:text-gray-300">{asset.responsavel ?? "—"}</td>
        <td className="py-2 pr-3 text-right">
          <span className="inline-flex min-w-[1.75rem] justify-center rounded-full bg-red-100 dark:bg-red-900/30 px-2 py-0.5 text-xs font-semibold text-red-700 dark:text-red-300">{asset.count}</span>
        </td>
        <td className="py-2 text-right text-xs text-slate-500 dark:text-gray-400 whitespace-nowrap">{fmtDate(asset.lastAt)}</td>
      </tr>
      {open && (
        <tr className="bg-slate-50/60 dark:bg-gray-800/30">
          <td />
          <td colSpan={6} className="py-2 pr-3">
            <ul className="space-y-1">
              {asset.occurrences.map((o) => (
                <li key={`${o.kind}${o.id}`} className="flex items-center gap-2 text-xs">
                  <Link
                    to={o.kind === "ticket" ? `/painel/chamado/${o.id}` : `/painel/os/${o.id}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 font-mono text-brand-600 dark:text-brand-400 hover:underline"
                  >
                    {o.kind === "ticket" ? "Chamado" : "OS"} {o.number} <ExternalLink size={10} />
                  </Link>
                  <span className="text-slate-500 dark:text-gray-400">{fmtDate(o.date)} · via OS {o.via}</span>
                </li>
              ))}
              {asset.count > asset.occurrences.length && (
                <li className="text-[11px] text-slate-400 dark:text-gray-500">+ {asset.count - asset.occurrences.length} mais antigas</li>
              )}
            </ul>
          </td>
        </tr>
      )}
    </>
  );
}

export default function ProblemAssetsSection({ departmentIds }) {
  const [days, setDays] = useState(90);
  const [min, setMin] = useState(3);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    setLoading(true); setError("");
    api.get("/analytics/problem-assets", { params: { days, min, departmentIds: departmentIds || undefined } })
      .then((r) => alive && setData(r.data))
      .catch((e) => alive && setError(e.response?.data?.error || "Erro ao carregar os equipamentos"))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [days, min, departmentIds]);

  return (
    <div className="space-y-4">
      <div className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100 flex items-center gap-2">
              <AlertTriangle size={15} className="text-amber-500" /> Equipamentos com mais ocorrências
            </h2>
            <p className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">
              Patrimônios com vários chamados/OS no período — base para decidir troca ou compra. Vale para os setores escolhidos acima, independente dos meses A/B.
            </p>
          </div>
          <div className="flex items-end gap-3">
            {loading && <Spinner className="h-4 w-4 mb-2" />}
            <div>
              <label className="field-label text-xs">Período</label>
              <select className="field-input py-1.5 text-sm" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                {WINDOWS.map((d) => <option key={d} value={d}>Últimos {d} dias</option>)}
              </select>
            </div>
            <div>
              <label className="field-label text-xs">Mínimo</label>
              <select className="field-input py-1.5 text-sm" value={min} onChange={(e) => setMin(Number(e.target.value))}>
                {MINIMUMS.map((m) => <option key={m} value={m}>{m}+ ocorrências</option>)}
              </select>
            </div>
          </div>
        </div>

        {error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}

        {data && (
          <div className={`mt-4 ${loading ? "opacity-50" : ""}`}>
            <p className="text-xs text-slate-500 dark:text-gray-400 mb-2">
              <strong className="text-slate-700 dark:text-gray-200">{data.flaggedAssets}</strong> equipamento{data.flaggedAssets === 1 ? "" : "s"} com {data.min}+ ocorrências
              {" "}de {data.assetsWithOccurrences} que tiveram alguma nos últimos {data.days} dias.
            </p>
            {data.assets.length === 0 ? (
              <p className="text-sm text-slate-400 dark:text-gray-500 py-4">Nenhum equipamento atinge {data.min} ocorrências neste período.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-[11px] uppercase tracking-wide text-slate-400 dark:text-gray-500 text-left">
                      <th className="w-6" />
                      <th className="font-medium pb-1">Patrimônio</th>
                      <th className="font-medium pb-1">Tipo</th>
                      <th className="font-medium pb-1">Setor</th>
                      <th className="font-medium pb-1">Responsável</th>
                      <th className="font-medium pb-1 text-right">Ocorrências</th>
                      <th className="font-medium pb-1 text-right">Última</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.assets.map((a) => <AssetRow key={a.assetId} asset={a} />)}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-3 text-[10px] text-slate-300 dark:text-gray-600">
              Ocorrência = chamado distinto ligado ao equipamento por uma OS (o mesmo chamado em várias OS conta uma vez). Não entram OS canceladas, chamados cancelados nem OS de Entrega. OS sem chamado contam como uma ocorrência.
            </p>
          </div>
        )}
      </div>

      {data && (data.byType.length > 0 || data.byModel.length > 0) && (
        <div className={`grid grid-cols-1 xl:grid-cols-2 gap-5 ${loading ? "opacity-50" : ""}`}>
          <GroupTable title="Tipos de equipamento com mais ocorrências" hint="Por subcategoria do patrimônio." rows={data.byType} emptyText="Sem dados no período." />
          <GroupTable title="Modelos com mais ocorrências" hint='Usa o campo "modelo" do patrimônio, quando preenchido.' rows={data.byModel} emptyText='Nenhum patrimônio com o campo "modelo" preenchido.' />
        </div>
      )}
    </div>
  );
}
