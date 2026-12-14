import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, ClipboardList, History, Inbox, LayoutGrid, Plus, RefreshCw, Search, User } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { Alert, TicketSkeletonRow } from "../../components/ui";
import BoardLoadError from "../boards/BoardLoadError";
import { HISTORY_PAGE_SIZE } from "../boards/useBoardRequest";
import ChipGroup from "../../components/kit/ChipGroup";
import DistributionBar from "../../components/kit/DistributionBar";
import EmptyState from "../../components/kit/EmptyState";
import FilterToolbar from "../../components/kit/FilterToolbar";
import Tabs from "../../components/kit/Tabs";
import {
  ACTIVE_OS_STATUSES, GROUP_BY_KEY, GROUP_OPTIONS, HISTORY_RANGES,
  OS_COLUMNS,
} from "./constants";
import { osBlockers } from "./blockers";
import { useOsRules } from "./osRules";
import { filterOrders, sortOrders } from "./filterOrders";
import { usePeekList } from "../peek/PeekContext";
import SelectModeButton from "../selection/SelectModeButton";
import { SelectionScope } from "../selection/SelectionContext";
import OsBulkBar from "./bulk/OsBulkBar";
import useWorkOrderFilters from "./useWorkOrderFilters";
import useWorkOrdersData from "./useWorkOrdersData";
import useHistorySearch from "./useHistorySearch";
import { fmtDate, osCardMeta } from "./utils";
import CreateOsModal from "./CreateOsModal";
import OsAdvancedFilters from "./components/OsAdvancedFilters";
import { useOsFlagTypes } from "../ticketFlags/flags";
import OsPendingView from "./components/OsPendingView";
import OsRow from "./components/OsRow";
import OsBoard from "./components/OsBoard";
import useOsBoardMoves from "./useOsBoardMoves";
import MyWorkChip from "./MyWorkChip";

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
  // A página sempre abre no quadro; "history" e "pending" não são lembrados entre visitas
  const [view, setView] = useState("board");
  const [groupBy, setGroupBy] = useState(() => readStored(GROUP_BY_KEY, ["", "tipo", "tecnico"], ""));
  useEffect(() => { localStorage.setItem(GROUP_BY_KEY, groupBy); }, [groupBy]);
  const [histRange, setHistRange] = useState("90");

  const isBoard = view === "board";
  const isHistory = view === "history";
  const isPending = view === "pending";

  const f = useWorkOrderFilters();
  const { filters } = f;
  const data = useWorkOrdersData({ ...filters, historyActive: isHistory, histRange });
  // Com termo digitado, o histórico vem da busca no servidor (e não só do que já foi carregado)
  const searching = isHistory && !!filters.searchQuery.trim();
  const found = useHistorySearch({ ...filters, active: searching, term: filters.searchQuery, histRange });
  const historyRows = searching ? found.rows : data.history;
  const reload = () => { if (searching) found.reload(); return data.reload(); };
  const flagTypes = useOsFlagTypes();
  const boardMoves = useOsBoardMoves({ reload: data.reload });

  // Abre o formulário quando vindo de outra tela (?newOs=1), com os dados de origem preenchidos
  const [showCreate, setShowCreate] = useState(false);
  const query = new URLSearchParams(location.search);
  useEffect(() => {
    if (new URLSearchParams(location.search).get("newOs")) setShowCreate(true);
  }, [location.search]);

  // ── Listas derivadas ──
  const preFiltered = useMemo(() => filterOrders(data.orders, filters), [data.orders, filters]);
  const visible = useMemo(
    () => sortOrders(preFiltered, filters.sortField, filters.sortDir),
    [preFiltered, filters.sortField, filters.sortDir],
  );

  const columns = useMemo(() => OS_COLUMNS.reduce((acc, c) => {
    acc[c.key] = visible.filter((o) => o.status === c.key);
    return acc;
  }, {}), [visible]);

  usePeekList("os", useMemo(
    () => (isBoard ? OS_COLUMNS.flatMap((c) => columns[c.key] ?? []) : visible).map((o) => o.id),
    [isBoard, columns, visible],
  ));

  // O histórico já vem do servidor na ordem certa (fechadas mais recentemente primeiro)
  // O termo já foi aplicado pelo servidor: aqui ficam só os demais filtros
  const historyVisible = useMemo(
    () => filterOrders(historyRows, { ...filters, searchQuery: "", onlyOverdue: false }),
    [historyRows, filters],
  );

  const osRules = useOsRules();
  // OS travadas esperando alguém, das mais antigas para as mais novas
  const pendingItems = useMemo(() => preFiltered
    .map((os) => ({ os, blockers: osBlockers(os, osRules) }))
    .filter((x) => x.blockers.length > 0)
    .sort((a, b) => new Date(a.os.createdAt) - new Date(b.os.createdAt)), [preFiltered, osRules]);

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
    filters.flagFilter && {
      key: "flag",
      label: `Flag: ${filters.flagFilter === "any" ? "alguma" : filters.flagFilter === "none" ? "sem flag" : flagTypes.find((t) => String(t.id) === filters.flagFilter)?.label ?? "removida"}`,
      onClear: () => f.setFlagFilter(""),
    },
  ].filter(Boolean);

  const refreshing = isHistory ? data.histLoading : data.refreshing;
  const toolbarRight = (
    <>
      {isBoard && <SelectModeButton />}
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
      <button type="button" onClick={reload} title="Atualizar" aria-label="Atualizar" className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-brand-600 dark:text-gray-400 dark:hover:bg-gray-800">
        <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />
      </button>
    </>
  );

  const tabItems = [
    { key: "board", label: "Quadro", icon: LayoutGrid },
    { key: "history", label: "Histórico", icon: History },
    { key: "pending", label: "Pendências", icon: Inbox, count: pendingItems.length },
  ];

  const distributionItems = OS_COLUMNS.map((c) => ({ key: c.key, label: c.label, dot: c.dot, count: columns[c.key].length }));
  const filtered = f.hasFilters;
  const shownCount = isHistory ? historyVisible.length : isPending ? pendingItems.length : visible.length;
  // Com busca no histórico, a lista vem do servidor (found) e o erro dela tem aviso próprio
  const loading = isHistory ? (searching ? found.loading : data.histLoading && data.history.length === 0) : data.loading;
  const error = isHistory ? (searching ? null : data.histError) : data.error;
  const hasData = (searching ? found.rows : isHistory ? data.history : data.orders).length > 0;
  const showContent = !loading && (!error || shownCount > 0);

  const emptyFilters = (
    <button onClick={f.clearAll} className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">Limpar filtros</button>
  );

  return (
    <SelectionScope enabled resetKey={isBoard ? "board" : "other"}>
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Ordens de Serviço</h1>
            {showContent && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-500">
                {shownCount} OS{refreshing ? " · atualizando…" : ""}
              </p>
            )}
          </div>
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-brand-700"
          >
            <Plus size={15} /> Nova OS
          </button>
        </div>

        <Tabs items={tabItems} value={view} onChange={setView} />

        <BoardLoadError error={error} stale={hasData} onRetry={data.reload} loading={loading || refreshing} options={data.options} />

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
            <OsAdvancedFilters options={{ ...data, flagTypes }} filters={filters} setters={f} onClear={f.clearAll} canClear={f.hasFilters} />
          }
          activeSummary={activeSummary}
          afterFilters={<MyWorkChip />}
          right={toolbarRight}
        />

        {isHistory && <ChipGroup label="Fechadas nos últimos" options={HISTORY_RANGES} value={histRange} onChange={setHistRange} />}

        {loading && (
          <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
            {[...Array(6)].map((_, i) => <TicketSkeletonRow key={i} />)}
          </div>
        )}

        {/* Quadro */}
        {showContent && isBoard && (
          <>
            {/* A barra fica montada mesmo sem OS, para animar até zero ao mudar o filtro */}
            <DistributionBar items={distributionItems} noun="OS" nounPlural="OS" emptyText="Nenhuma OS com os filtros atuais" />

            {visible.length === 0 && (
              <EmptyState
                icon={filtered ? Search : ClipboardList}
                title={filtered ? "Nenhuma OS com os filtros atuais" : "Nenhuma OS encontrada"}
                description={filtered ? "Tente remover algum filtro ou mudar a busca." : "As ordens de serviço aparecerão aqui quando forem criadas."}
                action={filtered && emptyFilters}
              />
            )}

            {visible.length > 0 && isBoard && <OsBoard orders={visible} columns={columns} groupBy={groupBy} dnd={boardMoves.dnd} />}

          </>
        )}

        {/* Histórico */}
        {isHistory && showContent && (
          <>
            {searching && found.error && <Alert message="Não foi possível buscar no histórico. Tente atualizar." />}
            {searching && found.error && historyVisible.length === 0 ? null : historyVisible.length === 0 ? (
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
            {(searching ? found.hasMore : !error && data.histHasMore) && (
              <div className="flex flex-col items-center gap-1 pt-2">
                <p className="text-xs text-slate-500 dark:text-gray-500">{searching ? `${found.rows.length} de ${found.total} encontradas` : `${data.history.length} carregadas · há mais`}</p>
                <button
                  onClick={searching ? found.loadMore : data.loadMoreHistory}
                  disabled={searching ? found.loadingMore : data.histLoading}
                  className="flex items-center gap-1.5 text-sm font-medium text-brand-600 transition hover:text-brand-700 disabled:opacity-50 dark:text-brand-400"
                >
                  <RefreshCw size={13} className={(searching ? found.loadingMore : data.histLoading) ? "animate-spin" : ""} /> Carregar mais{searching ? "" : ` ${HISTORY_PAGE_SIZE}`}
                </button>
              </div>
            )}
          </>
        )}

        {/* Pendências */}
        {isPending && showContent && <OsPendingView items={pendingItems} />}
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

      {isBoard && <OsBulkBar orders={visible} onReload={data.reload} />}
      {boardMoves.dialog}
    </div>
    </SelectionScope>
  );
}
