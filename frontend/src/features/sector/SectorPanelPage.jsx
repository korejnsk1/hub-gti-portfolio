import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { AlertTriangle, CalendarClock, Download, History, Inbox, LayoutGrid, RefreshCw, Search, User } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import ChipGroup from "../../components/kit/ChipGroup";
import DistributionBar from "../../components/kit/DistributionBar";
import EmptyState from "../../components/kit/EmptyState";
import FilterToolbar from "../../components/kit/FilterToolbar";
import KanbanBoard from "../../components/kit/KanbanBoard";
import Tabs from "../../components/kit/Tabs";
import { usePeekList } from "../peek/PeekContext";
import SectorRequestCard from "./SectorRequestCard";
import SectorRequestRow from "./SectorRequestRow";
import {
  SectorLoading, boardColumns, daysUntil, fmtDate, groupByColumn, isSectorStaff, useSectorConfig, useSectorLive,
} from "./sectorUtils";

// Painel do setor — mesmo desenho do painel de chamados da GTI: abas Quadro · Histórico · Pendências,
// barra de ferramentas única (busca, equipe em avatares, atalhos, filtros), barra de distribuição e quadro.
// Equipe do setor e ADMIN da GTI (supervisão, somente leitura) usam a mesma tela.

const TABS = ["board", "history", "pending"];
const HIST_RANGES = [
  { key: "7", label: "7 dias" }, { key: "30", label: "30 dias" }, { key: "90", label: "90 dias" }, { key: "0", label: "Tudo" },
];

function exportCsv(rows, config) {
  const head = ["Número", "Material", "Solicitante", "Secretaria", "Setor", "Situação", "Entrega da arte", "Evento", "Responsável", "Aberto em"];
  const label = (k) => config.statuses.find((s) => s.key === k)?.label ?? k;
  const body = rows.map((r) => [r.number, r.typeName, r.requesterName, r.secretaria, r.setor, label(r.status), fmtDate(r.deliveryDate), fmtDate(r.eventDate), r.assignedTo?.name, new Date(r.createdAt).toLocaleDateString("pt-BR")]);
  const esc = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const csv = [head, ...body].map((l) => l.map(esc).join(";")).join("\n");
  const url = URL.createObjectURL(new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `solicitacoes-${config.code.toLowerCase()}.csv` });
  a.click();
  URL.revokeObjectURL(url);
}

function SectorFilters({ types, secretarias, filters, setFilters, onClear, canClear }) {
  return (
    <div className="space-y-3">
      <div>
        <label className="field-label">Material</label>
        <select className="field-input py-1.5 text-sm" value={filters.typeId} onChange={(e) => setFilters({ ...filters, typeId: e.target.value })}>
          <option value="">Todos</option>
          {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </div>
      {secretarias.length > 0 && (
        <div>
          <label className="field-label">Secretaria</label>
          <select className="field-input py-1.5 text-sm" value={filters.secretaria} onChange={(e) => setFilters({ ...filters, secretaria: e.target.value })}>
            <option value="">Todas</option>
            {secretarias.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="field-label">Entrega de</label>
          <input type="date" className="field-input py-1.5 text-sm" value={filters.from} max={filters.to || undefined} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
        </div>
        <div>
          <label className="field-label">até</label>
          <input type="date" className="field-input py-1.5 text-sm" value={filters.to} min={filters.from || undefined} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
        </div>
      </div>
      {canClear && <button type="button" onClick={onClear} className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">Limpar filtros</button>}
    </div>
  );
}

const NO_FILTERS = { typeId: "", secretaria: "", from: "", to: "", assignee: "", mine: false, overdue: false, week: false };

export default function SectorPanelPage() {
  const { code } = useParams();
  const { user } = useAuth();
  const staff = isSectorStaff(user, code);
  const [params, setParams] = useSearchParams();
  const { config, error, statusOf } = useSectorConfig(code);

  const [items, setItems] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(new Date());
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(NO_FILTERS);
  const [histRange, setHistRange] = useState("30");

  const tab = TABS.includes(params.get("tab")) ? params.get("tab") : "board";
  const onTab = (key) => setParams(key === "board" ? {} : { tab: key }, { replace: true });

  const load = useCallback(async () => {
    const { data } = await api.get(`/sectors/${code}/requests`);
    setItems(data);
    setLastUpdated(new Date());
  }, [code]);

  useEffect(() => { load().catch(() => setItems([])); }, [load]);
  useSectorLive(code, () => load().catch(() => {}));

  const finals = useMemo(() => new Set((config?.statuses ?? []).filter((s) => s.final).map((s) => s.key)), [config]);
  const doneKeys = useMemo(() => new Set((config?.statuses ?? []).filter((s) => s.done).map((s) => s.key)), [config]);
  const initialKey = config?.statuses.find((s) => s.initial)?.key;
  const columns = useMemo(() => (config ? boardColumns(config) : []), [config]);
  const secretarias = useMemo(() => config?.formFields.find((f) => f.key === "secretaria")?.options ?? [], [config]);

  const meId = user?.id;
  const filtersCount = [filters.typeId, filters.secretaria, filters.from || filters.to].filter(Boolean).length;
  const hasFilters = filtersCount > 0 || filters.assignee || filters.mine || filters.overdue || filters.week;

  // Base da aba atual, antes de busca e filtros
  const scoped = useMemo(() => {
    if (!items || !config) return [];
    const byDeadline = (a, b) => (a.deliveryDate ?? "9999").localeCompare(b.deliveryDate ?? "9999") || a.id - b.id;
    if (tab === "history") {
      const days = Number(histRange);
      return items
        .filter((r) => finals.has(r.status) && (days === 0 || Date.now() - new Date(r.updatedAt).getTime() <= days * 86400000))
        .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    }
    if (tab === "pending") return items.filter((r) => r.status === initialKey).sort(byDeadline);
    return items.filter((r) => !finals.has(r.status) || doneKeys.has(r.status)).sort(byDeadline);
  }, [items, config, tab, histRange, finals, doneKeys, initialKey]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return scoped.filter((r) => {
      if (filters.typeId && r.typeId !== Number(filters.typeId)) return false;
      if (filters.secretaria && r.secretaria !== filters.secretaria) return false;
      if (filters.from && (!r.deliveryDate || r.deliveryDate < filters.from)) return false;
      if (filters.to && (!r.deliveryDate || r.deliveryDate > filters.to)) return false;
      if (filters.assignee && r.assignedTo?.id !== Number(filters.assignee)) return false;
      if (filters.mine && r.assignedTo?.id !== meId) return false;
      if (filters.overdue && !(!finals.has(r.status) && r.deliveryDate && daysUntil(r.deliveryDate) < 0)) return false;
      if (filters.week && !(!finals.has(r.status) && r.deliveryDate && daysUntil(r.deliveryDate) >= 0 && daysUntil(r.deliveryDate) <= 7)) return false;
      return !term || [r.number, r.typeName, r.requesterName, r.secretaria, r.setor].some((v) => v?.toLowerCase().includes(term));
    });
  }, [scoped, search, filters, meId, finals]);

  const byColumn = useMemo(() => groupByColumn(visible, columns), [visible, columns]);
  usePeekList("sector", useMemo(() => (tab === "board" ? columns.flatMap((c) => byColumn[c.key] ?? []) : visible).map((r) => r.id), [tab, columns, byColumn, visible]));

  // Equipe com solicitações em aberto, de quem mais atende ao que menos
  const avatars = useMemo(() => {
    const counts = new Map();
    for (const r of items ?? []) {
      if (!r.assignedTo || finals.has(r.status)) continue;
      const cur = counts.get(r.assignedTo.id) ?? { id: r.assignedTo.id, name: r.assignedTo.name, count: 0 };
      cur.count++;
      counts.set(r.assignedTo.id, cur);
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR"));
  }, [items, finals]);

  if (!config || !items) return <SectorLoading error={error} />;

  const pendingCount = items.filter((r) => r.status === initialKey).length;
  const activeCount = items.filter((r) => !finals.has(r.status)).length;
  const toggle = (key) => setFilters((f) => ({ ...f, [key]: !f[key] }));
  const quickChips = [
    ...(staff ? [{ key: "mine", label: "Minhas", icon: User, title: "Só as atribuídas a mim", active: filters.mine, onClick: () => toggle("mine") }] : []),
    { key: "overdue", label: "Atrasadas", icon: AlertTriangle, title: "Entrega da arte vencida", active: filters.overdue, onClick: () => toggle("overdue") },
    { key: "week", label: "Vencem em 7 dias", icon: CalendarClock, title: "Entrega da arte nos próximos 7 dias", active: filters.week, onClick: () => toggle("week") },
  ];

  const typeName = config.types.find((t) => String(t.id) === String(filters.typeId))?.name;
  const activeSummary = [
    filters.typeId && { key: "type", label: `Material: ${typeName ?? filters.typeId}`, onClear: () => setFilters({ ...filters, typeId: "" }) },
    filters.secretaria && { key: "sec", label: `Secretaria: ${filters.secretaria}`, onClear: () => setFilters({ ...filters, secretaria: "" }) },
    (filters.from || filters.to) && {
      key: "date", label: `Entrega ${filters.from ? `de ${fmtDate(filters.from).slice(0, 5)}` : ""} ${filters.to ? `até ${fmtDate(filters.to).slice(0, 5)}` : ""}`.trim(),
      onClear: () => setFilters({ ...filters, from: "", to: "" }),
    },
  ].filter(Boolean);

  const dateLabel = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  const tabItems = [
    { key: "board", label: "Quadro", icon: LayoutGrid },
    { key: "history", label: "Histórico", icon: History },
    { key: "pending", label: "Pendências", icon: Inbox, count: pendingCount },
  ];

  const toolbarRight = (
    <>
      <button type="button" onClick={() => load().catch(() => {})} title="Atualizar" aria-label="Atualizar" className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-brand-600 dark:text-gray-400 dark:hover:bg-gray-800">
        <RefreshCw size={15} />
      </button>
      <button type="button" onClick={() => exportCsv(visible, config)} disabled={visible.length === 0} title="Exportar a lista atual como CSV" aria-label="Exportar CSV" className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-brand-600 disabled:opacity-40 dark:text-gray-400 dark:hover:bg-gray-800">
        <Download size={15} />
      </button>
    </>
  );

  const clearAll = () => { setFilters(NO_FILTERS); setSearch(""); };
  const distribution = columns.map((c) => ({ key: c.key, label: c.label, dotColor: c.color, count: (byColumn[c.key] ?? []).length }));

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-4 p-4 md:p-6">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Solicitações · {config.name}</h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-500">
            {dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1)}
            {" · "}atualizado às {lastUpdated.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
            {` · ${activeCount} em aberto`}
            {!staff && " · supervisão (somente leitura)"}
          </p>
        </div>

        <Tabs items={tabItems} value={tab} onChange={onTab} />

        <FilterToolbar
          search={search} onSearch={setSearch} searchPlaceholder="Buscar solicitações"
          avatars={avatars} techFilter={filters.assignee} onTechFilter={(v) => setFilters({ ...filters, assignee: v })}
          quickChips={quickChips}
          filtersCount={filtersCount}
          filtersContent={<SectorFilters types={config.types} secretarias={secretarias} filters={filters} setFilters={setFilters} onClear={clearAll} canClear={!!hasFilters || !!search} />}
          activeSummary={activeSummary}
          right={toolbarRight}
        />

        {tab === "history" && <ChipGroup label="Período" options={HIST_RANGES} value={histRange} onChange={setHistRange} />}

        {visible.length === 0 && (
          hasFilters || search ? (
            <EmptyState
              icon={Search} title="Nenhuma solicitação com os filtros atuais" description="Tente remover algum filtro ou mudar a busca."
              action={<button onClick={clearAll} className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">Limpar filtros</button>}
            />
          ) : (
            <EmptyState
              icon={tab === "history" ? History : Inbox}
              title={tab === "history" ? "Nada no histórico neste período" : tab === "pending" ? "Nenhuma solicitação nova" : "Nenhuma solicitação em aberto"}
              description="As solicitações aparecerão aqui quando chegarem."
            />
          )
        )}

        {tab === "board" && (
          <>
            <DistributionBar items={distribution} noun="solicitação" nounPlural="solicitações" emptyText="Nenhuma solicitação em aberto" />
            {visible.length > 0 && (
              <KanbanBoard
                columns={columns} itemsBy={byColumn} emptyLabel="Nenhuma solicitação" fit={columns.length <= 6} minColWidth="min-w-[230px]"
                renderCard={(r, col) => (
                  <SectorRequestCard key={r.id} code={code} request={r} statusOf={statusOf} final={finals.has(r.status)} showStatus={r.status !== col.primaryStatus} />
                )}
              />
            )}
          </>
        )}

        {tab !== "board" && visible.length > 0 && (
          <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
            {visible.map((r) => <SectorRequestRow key={r.id} code={code} request={r} statusOf={statusOf} final={finals.has(r.status)} />)}
          </div>
        )}
      </main>
    </div>
  );
}
