import { useMemo, useState } from "react";
import { Download, Search, Table2 } from "lucide-react";
import { STATUS_LABEL } from "../../components/ui";
import { fmtDate, downloadCsv, rangeQuery } from "./format";
import useRemote from "./useRemote";
import { DataTable, LoadError, Loading, TableCard } from "./widgets";

// Detalhamento linha a linha do período (o que está por trás dos gráficos), com busca, filtro por
// situação e exportação em planilha. O servidor devolve no máximo 5.000 registros.

const PAGE = 100;
const PRIORITY = { LOW: "Baixa", MEDIUM: "Média", HIGH: "Alta", URGENT: "Urgente" };

const KINDS = {
  tickets: {
    title: "Chamados do período",
    path: "/analytics/tickets-detail",
    file: "chamados",
    statusOf: (r) => r.status,
    statusLabel: (s) => STATUS_LABEL[s] ?? s,
    columns: [
      { key: "ticketNumber", label: "Chamado", cellClass: "font-mono text-xs text-slate-700 dark:text-gray-200" },
      { key: "status", label: "Situação", render: (r) => STATUS_LABEL[r.status] ?? r.status, csv: (r) => STATUS_LABEL[r.status] ?? r.status },
      { key: "priority", label: "Prioridade", render: (r) => PRIORITY[r.priority] ?? r.priority, csv: (r) => PRIORITY[r.priority] ?? r.priority },
      { key: "department", label: "Setor" },
      { key: "unit", label: "Núcleo" },
      { key: "category", label: "Categoria" },
      { key: "subcategory", label: "Subcategoria" },
      { key: "technician", label: "Técnico" },
      { key: "openedAt", label: "Abertura", render: (r) => fmtDate(r.openedAt), csv: (r) => fmtDate(r.openedAt) },
      { key: "completedAt", label: "Conclusão", render: (r) => fmtDate(r.completedAt), csv: (r) => fmtDate(r.completedAt) },
    ],
  },
  os: {
    title: "Ordens de Serviço do período",
    path: "/analytics/os/detail",
    file: "ordens-de-servico",
    statusOf: (r) => r.label,
    statusLabel: (s) => s,
    columns: [
      { key: "osNumber", label: "OS", cellClass: "font-mono text-xs text-slate-700 dark:text-gray-200" },
      { key: "label", label: "Situação" },
      { key: "tipo", label: "Tipo" },
      { key: "unit", label: "Núcleo" },
      { key: "createdAt", label: "Criada em", render: (r) => fmtDate(r.createdAt), csv: (r) => fmtDate(r.createdAt) },
      { key: "concludedAt", label: "Concluída em", render: (r) => fmtDate(r.concludedAt), csv: (r) => fmtDate(r.concludedAt) },
    ],
  },
};

export default function DetailTable({ kind, range }) {
  const cfg = KINDS[kind];
  const { data, loading, error, reload } = useRemote(cfg.path, { params: rangeQuery(range) });
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [shown, setShown] = useState(PAGE);

  const statuses = useMemo(() => [...new Set((data || []).map(cfg.statusOf))], [data, cfg]);
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data || []).filter((r) => (!status || cfg.statusOf(r) === status)
      && (!q || cfg.columns.some((c) => String(c.csv ? c.csv(r) : r[c.key] ?? "").toLowerCase().includes(q))));
  }, [data, search, status, cfg]);

  const exportCsv = () => downloadCsv(`${cfg.file}-${range.from}-a-${range.to}.csv`, cfg.columns, rows);

  return (
    <TableCard
      title={cfg.title}
      icon={Table2}
      right={(
        <button type="button" onClick={exportCsv} disabled={!rows.length} className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-40">
          <Download size={13} /> Exportar planilha (CSV)
        </button>
      )}
      note={data ? `${rows.length} de ${data.length} registro${data.length === 1 ? "" : "s"}${data.length >= 5000 ? " — o servidor devolve no máximo 5.000" : ""}.` : undefined}
    >
      {error ? <LoadError onRetry={reload} /> : loading && !data ? <Loading /> : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setShown(PAGE); }}
                placeholder="Buscar na tabela..."
                aria-label="Buscar na tabela"
                className="field-input w-56 py-1.5 pl-8 text-xs"
              />
            </div>
            <select aria-label="Filtrar por situação" value={status} onChange={(e) => { setStatus(e.target.value); setShown(PAGE); }} className="field-input w-44 py-1.5 text-xs">
              <option value="">Todas as situações</option>
              {statuses.map((s) => <option key={s} value={s}>{cfg.statusLabel(s)}</option>)}
            </select>
          </div>
          <DataTable columns={cfg.columns} rows={rows.slice(0, shown)} empty="Nenhum registro encontrado" />
          {rows.length > shown && (
            <div className="mt-3 flex justify-center">
              <button type="button" onClick={() => setShown((n) => n + PAGE)} className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">
                Mostrar mais ({shown}/{rows.length})
              </button>
            </div>
          )}
        </>
      )}
    </TableCard>
  );
}
