import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, ClipboardList, History, Inbox, LayoutGrid, List, Plus, RefreshCw, Search, User } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { TicketSkeletonRow } from "../../components/ui";
import ChipGroup from "../../components/kit/ChipGroup";
import DistributionBar from "../../components/kit/DistributionBar";
import EmptyState from "../../components/kit/EmptyState";
import FilterToolbar from "../../components/kit/FilterToolbar";
import KanbanBoard from "../../components/kit/KanbanBoard";
import Tabs from "../../components/kit/Tabs";
import {
  ACTIVE_OS_STATUSES, CLOSED_WINDOW_DAYS, GROUP_BY_KEY, GROUP_OPTIONS, HISTORY_RANGES,
  OS_COLUMNS, STATUS_TABS, VIEW_MODE_KEY,
} from "./constants";
import { osBlockers } from "./blockers";
import { filterOrders, sortOrders } from "./filterOrders";
import useWorkOrderFilters from "./useWorkOrderFilters";
import useWorkOrdersData from "./useWorkOrdersData";
import { fmtDate, osCardMeta } from "./utils";
import CreateOsModal from "./CreateOsModal";
import OsAdvancedFilters from "./components/OsAdvancedFilters";
import OsCard from "./components/OsCard";
import OsPendingView from "./components/OsPendingView";
import OsRow from "./components/OsRow";
import SwimlaneBoard from "./components/SwimlaneBoard";

// Página de Ordens de Serviço: quadro (opcionalmente em raias), lista, histórico e pendências.
// Fica só com a "cola" — estado de navegação, derivação das listas e composição dos
// componentes de features/workorders e do kit.

const MAX_TYPE_CHIPS = 4;

function readStored(key, valid, fallback) {
  const v = localStorage.getItem(key);
  return valid.includes(v) ? v : fallback;
}

export default function WorkOrdersPage() {
  const nav = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  // ── Navegação ──
  // "history" e "pending" não são lembrados entre visitas: a página sempre abre em quadro/lista
  const [view, setView] = useState(() => readStored(VIEW_MODE_KEY, ["board", "list"], "board"));
  useEffect(() => { if (view === "board" || view === "list") localStorage.setItem(VIEW_MODE_KEY, view); }, [view]);
  const [groupBy, setGroupBy] = useState(() => readStored(GROUP_BY_KEY, ["", "tipo", "tecnico"], ""));
  useEffect(() => { localStorage.setItem(GROUP_BY_KEY, groupBy); }, [groupBy]);
  const [histRange, setHistRange] = useState("90");

  const isBoard = view === "board";
  const isList = view === "list";
  const isHistory = view === "history";
  const isPending = view === "pending";

  const f = useWorkOrderFilters();
  const { filters } = f;
  const data = useWorkOrdersData({ ...filters, historyActive: isHistory, histRange });

  // Abre o formulário quando vindo de outra tela (?newOs=1), com os dados de origem preenchidos
  const [showCreate, setShowCreate] = useState(false);
  const query = new URLSearchParams(location.search);
  useEffect(() => {
    if (new URLSearchParams(location.search).get("newOs")) setShowCreate(true);
  }, [location.search]);

  // ── Listas derivadas ──
  const preFiltered = useMemo(() => filterOrders(data.orders, filters), [data.orders, filters]);
  // No quadro as colunas JÁ são o agrupamento por status, então o subfiltro só vale na lista
  const visible = useMemo(() => {
    const byStatus = isList && filters.statusFilter ? preFiltered.filter((o) => o.status === filters.statusFilter) : preFiltered;
    return sortOrders(byStatus, filters.sortField, filters.sortDir);
  }, [preFiltered, isList, filters.statusFilter, filters.sortField, filters.sortDir]);

  const columns = useMemo(() => OS_COLUMNS.reduce((acc, c) => {
    acc[c.key] = visible.filter((o) => o.status === c.key);
    return acc;
  }, {}), [visible]);

  // O histórico já vem do servidor na ordem certa (fechadas mais recentemente primeiro)
  const historyVisible = useMemo(() => filterOrders(data.history, { ...filters, onlyOverdue: false }), [data.history, filters]);

  // OS travadas esperando alguém, das mais antigas para as mais novas
  const pendingItems = useMemo(() => preFiltered
    .map((os) => ({ os, blockers: osBlockers(os) }))
    .filter((x) => x.blockers.length > 0)
    .sort((a, b) => new Date(a.os.createdAt) - new Date(b.os.createdAt)), [preFiltered]);

  const statusOptions = STATUS_TABS.map((t) => ({
    ...t,
    label: t.key === "CONCLUIDA" ? `${t.label} · ${CLOSED_WINDOW_DAYS} dias` : t.label,
    count: t.key ? preFiltered.filter((o) => o.status === t.key).length : preFiltered.length,
  }));

  // Técnicos com OS em aberto, do que mais atende ao que menos
  const avatars = useMemo(() => {
    const counts = new Map();
    for (const o of data.orders) {
      if (!ACTIVE_OS_STATUSES.includes(o.status)) continue;
      for (const t of o.tecnicos ?? []) {
        const cur = counts.get(t.id) ?? { id: t.id, name: t.name, count: 0 };
        cur.count++;
        counts.set(t.id, cur);
      }
    }
    const picked = Number(filters.techFilter);
    if (picked && !counts.has(picked)) {
      const tech = data.technicians.find((t) => t.id === picked);
      if (tech) counts.set(picked, { id: tech.id, name: tech.name, count: 0 });
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR"));
  }, [data.orders, data.technicians, filters.techFilter]);

  // Chips de tipo: na ordem definida pelo administrador (fixa) e só depois da carga, para a
  // barra não mudar de lugar enquanto se filtra. Os demais tipos continuam no painel Filtros.
  const topTypes = useMemo(
    () => (data.loading ? [] : data.types.slice(0, MAX_TYPE_CHIPS)),
    [data.types, data.loading],
  );

  const overdueCount = useMemo(
    () => data.orders.filter((o) => osCardMeta(o).overdue).length,
    [data.orders],
  );

  // ── Barra de ferramentas ──
  const meId = user?.id ? String(user.id) : "";
  const quickChips = [
    ...(meId ? [{
      key: "mine", label: "Minhas OS", icon: User, title: "Só as OS em que sou técnico",
      active: filters.techFilter === meId,
      onClick: () => f.setTechFilter(filters.techFilter === meId ? "" : meId),
    }] : []),
    {
      key: "overdue", label: "Vencidas", icon: AlertCircle, title: "Só as OS com prazo vencido", count: overdueCount,
      active: filters.onlyOverdue,
      onClick: () => f.setOnlyOverdue(!filters.onlyOverdue),
    },
    ...topTypes.map((t) => ({
      key: `tipo-${t.id}`, label: t.name, title: `Só OS do tipo ${t.name}`,
      active: filters.tipoFilter === String(t.id),
      onClick: () => f.setTipoFilter(filters.tipoFilter === String(t.id) ? "" : String(t.id)),
    })),
  ];

  const nameOf = (list, id) => list.find((x) => String(x.id) === String(id))?.name ?? id;
  const activeSummary = [
    filters.tipoFilter && !topTypes.some((t) => String(t.id) === filters.tipoFilter) && { key: "tipo", label: `Tipo: ${nameOf(data.types, filters.tipoFilter)}`, onClear: () => f.setTipoFilter("") },
    filters.unitFilter && { key: "unit", label: `Núcleo: ${nameOf(data.units, filters.unitFilter)}`, onClear: () => f.setUnitFilter("") },
    filters.dateFilter && { key: "date", label: `Criada em ${fmtDate(`${filters.dateFilter}T00:00:00`)}`, onClear: () => f.setDateFilter("") },
  ].filter(Boolean);

  const toolbarRight = (
    <>
      {isBoard && (
        <select
          value={groupBy}
          onChange={(e) => setGroupBy(e.target.value)}
          aria-label="Agrupar quadro"
          title="Agrupar o quadro em raias"
          className="field-input w-auto rounded-full py-1.5 text-xs"
        >
          {GROUP_OPTIONS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
        </select>
      )}
      <button type="button" onClick={data.reload} title="Atualizar" aria-label="Atualizar" className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-brand-600 dark:text-gray-400 dark:hover:bg-gray-800">
        <RefreshCw size={15} className={data.refreshing ? "animate-spin" : ""} />
      </button>
    </>
  );

  const tabItems = [
    { key: "board", label: "Quadro", icon: LayoutGrid },
    { key: "list", label: "Lista", icon: List },
    { key: "history", label: "Histórico", icon: History },
    { key: "pending", label: "Pendências", icon: Inbox, count: pendingItems.length },
  ];

  const distributionItems = OS_COLUMNS.map((c) => ({ key: c.key, label: c.label, dot: c.dot, count: columns[c.key].length }));
  const filtered = f.hasFilters || (isList && !!filters.statusFilter);
  const shownCount = isHistory ? historyVisible.length : isPending ? pendingItems.length : visible.length;
  const loading = isHistory ? data.histLoading && data.history.length === 0 : data.loading;


  const emptyFilters = (
    <button onClick={f.clearAll} className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">Limpar filtros</button>
  );

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className={`mx-auto space-y-4 p-4 md:p-6 ${isBoard ? "max-w-[1800px]" : "max-w-6xl"}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Ordens de Serviço</h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-500">
              {shownCount} OS{data.refreshing ? " · atualizando…" : ""}
            </p>
          </div>
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-brand-700"
          >
            <Plus size={15} /> Nova OS
          </button>
        </div>

        <Tabs items={tabItems} value={view} onChange={setView} />

        <FilterToolbar
          search={filters.searchQuery}
          onSearch={f.setSearchQuery}
          searchPlaceholder="Buscar por número ou local"
          avatars={avatars}
          techFilter={filters.techFilter}
          onTechFilter={f.setTechFilter}
          quickChips={quickChips}
          filtersCount={activeSummary.length}
          filtersContent={
            <OsAdvancedFilters options={data} filters={filters} setters={f} onClear={f.clearAll} canClear={f.hasFilters} />
          }
          activeSummary={activeSummary}
          right={toolbarRight}
        />

        {isList && <ChipGroup options={statusOptions} value={filters.statusFilter} onChange={f.setStatusFilter} />}
        {isHistory && <ChipGroup label="Fechadas nos últimos" options={HISTORY_RANGES} value={histRange} onChange={setHistRange} />}

        {loading && (
          <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
            {[...Array(6)].map((_, i) => <TicketSkeletonRow key={i} />)}
          </div>
        )}

        {/* Quadro e lista */}
        {!loading && (isBoard || isList) && (
          <>
            {/* A barra fica montada mesmo sem OS, para animar até zero ao mudar o filtro */}
            {isBoard && <DistributionBar items={distributionItems} noun="OS" nounPlural="OS" emptyText="Nenhuma OS com os filtros atuais" />}

            {visible.length === 0 && (
              <EmptyState
                icon={filtered ? Search : ClipboardList}
                title={filtered ? "Nenhuma OS com os filtros atuais" : "Nenhuma OS encontrada"}
                description={filtered ? "Tente remover algum filtro ou mudar a busca." : "As ordens de serviço aparecerão aqui quando forem criadas."}
                action={filtered && emptyFilters}
              />
            )}

            {visible.length > 0 && isBoard && (groupBy ? (
              <SwimlaneBoard orders={visible} groupBy={groupBy} columns={OS_COLUMNS} renderCard={(os) => <OsCard key={os.id} os={os} />} />
            ) : (
              <KanbanBoard
                columns={OS_COLUMNS}
                itemsBy={columns}
                emptyLabel="Nenhuma OS"
                minColWidth="min-w-[260px]"
                renderCard={(os) => <OsCard key={os.id} os={os} />}
              />
            ))}

            {visible.length > 0 && isList && (
              <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
                {visible.map((os) => <OsRow key={os.id} os={os} />)}
              </div>
            )}
          </>
        )}

        {/* Histórico */}
        {isHistory && !loading && (
          <>
            {historyVisible.length === 0 ? (
              <EmptyState
                icon={f.hasFilters ? Search : History}
                title={f.hasFilters ? "Nenhuma OS com os filtros atuais" : "Nenhuma OS fechada neste período"}
                description={f.hasFilters ? "Tente remover algum filtro ou mudar a busca." : "Escolha um período maior para ver OS mais antigas."}
                action={f.hasFilters && emptyFilters}
              />
            ) : (
              <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
                {historyVisible.map((os) => <OsRow key={os.id} os={os} />)}
              </div>
            )}
            {data.histHasMore && (
              <div className="flex flex-col items-center gap-1 pt-2">
                <p className="text-xs text-slate-500 dark:text-gray-500">{data.history.length} carregadas · há mais</p>
                <button
                  onClick={data.loadMoreHistory}
                  disabled={data.histLoading}
                  className="flex items-center gap-1.5 text-sm font-medium text-brand-600 transition hover:text-brand-700 disabled:opacity-50 dark:text-brand-400"
                >
                  <RefreshCw size={13} className={data.histLoading ? "animate-spin" : ""} /> Carregar mais 50
                </button>
              </div>
            )}
          </>
        )}

        {/* Pendências */}
        {isPending && !data.loading && <OsPendingView items={pendingItems} />}
      </main>

      {showCreate && data.types.length > 0 && (
        <CreateOsModal
          units={data.units}
          types={data.types}
          onClose={() => setShowCreate(false)}
          onCreate={(os) => { setShowCreate(false); nav(`/painel/os/${os.id}`); }}
          preTicketId={query.get("ticketId")}
          preTipoId={query.get("tipoId")}
          preAssetId={query.get("assetId")}
          preAssetIds={query.get("assetIds")}
        />
      )}
    </div>
  );
}
