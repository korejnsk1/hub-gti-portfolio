import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle, CheckCircle2, ChevronsUp, Download, History, Inbox, LayoutGrid, List,
  RefreshCw, Search, Ticket, User,
} from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useServerTick } from "../../lib/serverTime";
import { TicketSkeletonRow } from "../../components/ui";
import ChipGroup from "../../components/kit/ChipGroup";
import EmptyState from "../../components/kit/EmptyState";
import Segmented from "../../components/kit/Segmented";
import {
  ACTIVE_STATUSES, HIST_RANGES, LIST_FILTERS, NUCLEO_TABS, NUCLEO_TAB_KEY, PRIORITY_OPTIONS,
  STATUS_TO_COLUMN, TICKET_BOARD_COLUMNS, VIEW_MODE_KEY,
} from "./constants";
import { applyFilters, matchesNucleo, searchTickets, sortByPriority } from "./filterTickets";
import { exportCsv, fmtDateShort } from "./utils";
import useApprovalQueue from "./useApprovalQueue";
import useTicketFilters from "./useTicketFilters";
import useTicketsData from "./useTicketsData";
import AdvancedFilters from "./components/AdvancedFilters";
import FilterToolbar from "../../components/kit/FilterToolbar";
import Tabs from "../../components/kit/Tabs";
import AlertBalloon from "./components/AlertBalloon";
import PendingView from "./components/PendingView";
import StatusDistribution from "./components/StatusDistribution";
import TicketBoard from "./components/TicketBoard";
import TicketList from "./components/TicketList";

// Página de chamados da equipe (técnicos e administradores). Fica só com a "cola":
// estado de navegação, derivação das listas e composição dos componentes de features/tickets.
// O painel do chefe de setor é outra tela (ChefeDashboard).

const VALID_TABS = ["active", "completed", "cancelled", "all", "history", "pending"];

export default function TicketsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const isAdmin = user?.role === "ADMIN";
  const isTechnician = user?.role === "TECHNICIAN";
  useServerTick(60000); // reavalia tempos relativos a cada minuto

  // ── Navegação: visão (quadro/lista), aba (filter) e núcleo ──
  const [viewMode, setViewMode] = useState(() => localStorage.getItem(VIEW_MODE_KEY) || "board");
  useEffect(() => { localStorage.setItem(VIEW_MODE_KEY, viewMode); }, [viewMode]);

  const [nucleoTab, setNucleoTab] = useState(() => localStorage.getItem(NUCLEO_TAB_KEY) || "NMT");
  useEffect(() => { localStorage.setItem(NUCLEO_TAB_KEY, nucleoTab); }, [nucleoTab]);

  // Técnico: sempre escopado ao próprio núcleo (nunca cai no quadro geral se for nulo).
  // Admin: escopado pela aba selecionada.
  const effectiveNucleo = isTechnician ? (user?.nucleoResponsavel || null) : (isAdmin ? nucleoTab : null);

  const [filter, setFilter] = useState(() => {
    const tab = searchParams.get("tab");
    return VALID_TABS.includes(tab) ? tab : "active";
  });
  const [histRange, setHistRange] = useState("30");

  // A aba fica na URL (permite voltar com o botão do navegador)
  function changeFilter(next) {
    setFilter(next);
    setSearchParams(next === "active" ? {} : { tab: next }, { replace: true });
  }
  useEffect(() => {
    const urlTab = searchParams.get("tab");
    const resolved = VALID_TABS.includes(urlTab) ? urlTab : "active";
    if (resolved !== filter) setFilter(resolved);
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  const isHistory = filter === "history";
  const isPending = filter === "pending";
  const inBoard = viewMode === "board" && !isHistory && !isPending;
  const boardBlocked = inBoard && isTechnician && !effectiveNucleo;

  // ── Filtros e dados ──
  const f = useTicketFilters();
  const { filters } = f;
  const data = useTicketsData({
    categoryFilter: filters.categoryFilter,
    historyActive: isHistory,
    history: { ...filters, histRange },
  });

  const [options, setOptions] = useState({ departments: [], categories: [], units: [], technicians: [] });
  useEffect(() => {
    Promise.all([api.get("/departments"), api.get("/categories"), api.get("/units"), api.get("/technicians")])
      .then(([departments, categories, units, technicians]) => setOptions({
        departments: departments.data, categories: categories.data, units: units.data, technicians: technicians.data,
      }))
      .catch(() => {});
  }, []);

  // ── Aprovações (só para quem é chefe) ──
  const adminDeptId = isAdmin ? (user?.department?.id ?? null) : null;
  const deptQueue = useApprovalQueue(adminDeptId ? { pendingForDept: adminDeptId } : null);
  const gtiQueue = useApprovalQueue(user?.isGtiChief ? { pendingGti: "true" } : null);
  const pendingCount = data.reopenedTickets.length + deptQueue.items.length + gtiQueue.items.length;

  // ── Listas derivadas ──
  const visible = useMemo(() => {
    let result;
    if (isHistory) result = data.history;
    else if (inBoard || filter === "all") result = data.tickets;
    else if (filter === "active") result = data.tickets.filter((t) => ACTIVE_STATUSES.includes(t.status));
    else if (filter === "completed") result = data.tickets.filter((t) => t.status === "COMPLETED");
    else result = data.tickets.filter((t) => t.status === "CANCELADO");

    // Núcleo escopa só o Quadro (a Lista mostra tudo que o papel do usuário já permite)
    if (inBoard && effectiveNucleo) result = result.filter((t) => matchesNucleo(t, effectiveNucleo));
    result = applyFilters(result, filters, { serverFiltered: isHistory });
    result = searchTickets(result, f.searchQuery);
    return isHistory ? result : sortByPriority(result);
  }, [isHistory, inBoard, filter, data.history, data.tickets, effectiveNucleo, filters, f.searchQuery]);

  const columns = useMemo(() => TICKET_BOARD_COLUMNS.reduce((acc, col) => {
    acc[col.key] = visible.filter((t) => STATUS_TO_COLUMN[t.status] === col.key);
    return acc;
  }, {}), [visible]);

  // Técnicos com chamados ativos no escopo atual, do que mais atende ao que menos
  const avatars = useMemo(() => {
    const scope = inBoard && effectiveNucleo ? data.tickets.filter((t) => matchesNucleo(t, effectiveNucleo)) : data.tickets;
    const counts = new Map();
    for (const t of scope) {
      if (!t.technician || !ACTIVE_STATUSES.includes(t.status)) continue;
      const cur = counts.get(t.technician.id) ?? { id: t.technician.id, name: t.technician.name, count: 0 };
      cur.count++;
      counts.set(t.technician.id, cur);
    }
    // Um técnico escolhido pelo painel de filtros aparece mesmo sem chamados ativos
    const picked = Number(filters.techFilter);
    if (picked && !counts.has(picked)) {
      const tech = options.technicians.find((t) => t.id === picked);
      if (tech) counts.set(picked, { id: tech.id, name: tech.name, count: 0 });
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR"));
  }, [data.tickets, inBoard, effectiveNucleo, filters.techFilter, options.technicians]);

  // ── Barra de ferramentas ──
  const meId = user?.id ? String(user.id) : "";
  const quickChips = [
    ...((isTechnician || isAdmin) && meId ? [{
      key: "mine", label: "Meus chamados", icon: User, title: "Só os chamados atribuídos a mim",
      active: filters.techFilter === meId,
      onClick: () => f.setTechFilter(filters.techFilter === meId ? "" : meId),
    }] : []),
    {
      key: "urgent", label: "Urgentes", icon: ChevronsUp, title: "Só os de prioridade urgente",
      active: filters.priorityFilter === "URGENT",
      onClick: () => f.setPriorityFilter(filters.priorityFilter === "URGENT" ? "" : "URGENT"),
    },
  ];

  // Filtros do painel que ficam ligados e precisam estar visíveis fora dele
  const nameOf = (list, id) => list.find((x) => String(x.id) === String(id))?.name ?? id;
  const activeSummary = [
    filters.categoryFilter && { key: "cat", label: `Categoria: ${nameOf(options.categories, filters.categoryFilter)}`, onClear: () => f.setCategoryFilter("") },
    filters.deptFilter && { key: "dept", label: `Setor: ${filters.deptFilter}`, onClear: () => f.setDeptFilter("") },
    filters.unitFilter && { key: "unit", label: `Núcleo: ${nameOf(options.units, filters.unitFilter)}`, onClear: () => f.setUnitFilter("") },
    filters.priorityFilter && filters.priorityFilter !== "URGENT" && {
      key: "prio", label: `Prioridade: ${PRIORITY_OPTIONS.find((p) => p.value === filters.priorityFilter)?.label}`, onClear: () => f.setPriorityFilter(""),
    },
    (filters.dateFrom || filters.dateTo) && {
      key: "date",
      label: `Aberto ${filters.dateFrom ? `de ${fmtDateShort(`${filters.dateFrom}T00:00:00`)}` : ""} ${filters.dateTo ? `até ${fmtDateShort(`${filters.dateTo}T00:00:00`)}` : ""}`.trim(),
      onClear: () => { f.setDateFrom(""); f.setDateTo(""); },
    },
  ].filter(Boolean);
  const filtersCount = activeSummary.length;

  const toolbarRight = (
    <>
      {isAdmin && inBoard && !boardBlocked && <Segmented options={NUCLEO_TABS} value={nucleoTab} onChange={setNucleoTab} />}
      <button type="button" onClick={data.reload} title="Atualizar" aria-label="Atualizar" className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-brand-600 dark:text-gray-400 dark:hover:bg-gray-800">
        <RefreshCw size={15} />
      </button>
      <button
        type="button"
        onClick={() => exportCsv(visible)}
        disabled={visible.length === 0}
        title="Exportar a lista atual como CSV"
        aria-label="Exportar CSV"
        className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-brand-600 disabled:opacity-40 dark:text-gray-400 dark:hover:bg-gray-800"
      >
        <Download size={15} />
      </button>
    </>
  );

  // ── Abas ──
  const tabItems = [
    { key: "board", label: "Quadro", icon: LayoutGrid },
    { key: "list", label: "Lista", icon: List },
    ...((isAdmin || isTechnician) ? [{ key: "history", label: "Histórico", icon: History }] : []),
    { key: "pending", label: "Pendências", icon: Inbox, count: pendingCount },
  ];
  const activeTab = isHistory ? "history" : isPending ? "pending" : viewMode;
  function onTab(key) {
    if (key === "board") { setViewMode("board"); if (filter !== "active") changeFilter("active"); }
    else if (key === "list") { setViewMode("list"); if (isHistory || isPending) changeFilter("active"); }
    else changeFilter(key);
  }

  // ── Renderização ──
  const loading = data.loading || (isHistory && data.histLoading);
  const now = new Date();
  const dateLabel = now.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });

  function renderEmpty() {
    if (f.hasFilters || f.searchQuery) {
      return (
        <EmptyState
          icon={Search}
          title="Nenhum chamado com os filtros atuais"
          description="Tente remover algum filtro ou mudar a busca."
          action={<button onClick={f.clearAll} className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">Limpar filtros</button>}
        />
      );
    }
    const text = {
      completed: "Nenhum chamado concluído ainda",
      active: "Nenhum chamado ativo no momento",
      history: "Nenhum chamado no histórico",
    }[filter] ?? "Nenhum chamado hoje";
    return (
      <EmptyState
        icon={filter === "completed" ? CheckCircle2 : filter === "history" ? History : Ticket}
        title={text}
        description={filter === "active" ? "Todos os chamados estão concluídos." : "Os chamados aparecerão aqui quando chegarem."}
      />
    );
  }

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <AlertBalloon />

      <main className={`mx-auto space-y-4 p-4 md:p-6 ${inBoard ? "max-w-[1800px]" : "max-w-6xl"}`}>
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Chamados</h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-500">
            {dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1)}
            {" · "}atualizado às {data.lastUpdated.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
            {!isPending && ` · ${visible.length} chamado${visible.length !== 1 ? "s" : ""}`}
          </p>
        </div>

        <Tabs items={tabItems} value={activeTab} onChange={onTab} />

        {isPending ? (
          <PendingView
            reopened={data.reopenedTickets}
            unreadMsgs={data.unreadMsgs}
            onClearUnread={data.clearUnread}
            gtiQueue={gtiQueue}
            deptQueue={deptQueue}
            showEvents={isTechnician || isAdmin}
          />
        ) : (
          <>
            <FilterToolbar
              search={f.searchQuery}
              onSearch={f.setSearchQuery}
              searchPlaceholder="Buscar chamados"
              avatars={avatars}
              techFilter={filters.techFilter}
              onTechFilter={f.setTechFilter}
              quickChips={quickChips}
              filtersCount={filtersCount}
              filtersContent={
                <AdvancedFilters
                  options={options}
                  filters={filters}
                  setters={f}
                  onClear={f.clearAll}
                  canClear={f.hasFilters || !!f.searchQuery}
                />
              }
              activeSummary={activeSummary}
              right={toolbarRight}
            />

            {isHistory && <ChipGroup label="Período" options={HIST_RANGES} value={histRange} onChange={setHistRange} />}
            {viewMode === "list" && !isHistory && <ChipGroup options={LIST_FILTERS} value={filter} onChange={changeFilter} />}

            {loading && (
              <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
                {[...Array(6)].map((_, i) => <TicketSkeletonRow key={i} />)}
              </div>
            )}

            {!loading && boardBlocked && (
              <EmptyState
                tone="warning"
                icon={AlertCircle}
                title="Seu usuário não tem núcleo definido"
                description="Peça a um administrador para configurar seu núcleo em Usuários, ou alterne para a visualização em lista."
              />
            )}

            {!loading && !boardBlocked && visible.length === 0 && renderEmpty()}

            {/* A barra fica montada mesmo sem chamados, para animar até zero ao trocar de núcleo */}
            {!loading && !boardBlocked && inBoard && <StatusDistribution columns={columns} />}

            {!loading && !boardBlocked && visible.length > 0 && inBoard && (
              <TicketBoard columns={columns} unreadMsgs={data.unreadMsgs} onClearUnread={data.clearUnread} />
            )}

            {!loading && !boardBlocked && visible.length > 0 && !inBoard && (
              <TicketList tickets={visible} unreadMsgs={data.unreadMsgs} onClearUnread={data.clearUnread} />
            )}

            {isHistory && !data.histLoading && data.histHasMore && (
              <div className="flex flex-col items-center gap-1 pt-2">
                <p className="text-xs text-slate-400 dark:text-gray-500">{data.history.length} carregados · mais disponíveis</p>
                <button onClick={data.loadMoreHistory} className="flex items-center gap-1.5 text-sm font-medium text-brand-600 transition hover:text-brand-700 dark:text-brand-400">
                  <RefreshCw size={13} /> Carregar mais 50
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
