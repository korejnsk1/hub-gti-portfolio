import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlarmClock, AlertTriangle, CheckCircle2, ChevronsUp, Download, History, Inbox, LayoutGrid,
  RefreshCw, Search, Ticket, User,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useServerTick } from "../../lib/serverTime";
import { Alert, TicketSkeletonRow } from "../../components/ui";
import BoardLoadError from "../boards/BoardLoadError";
import { HISTORY_PAGE_SIZE } from "../boards/useBoardRequest";
import ChipGroup from "../../components/kit/ChipGroup";
import EmptyState from "../../components/kit/EmptyState";
import Segmented from "../../components/kit/Segmented";
import {
  ACTIVE_STATUSES, HIST_RANGES, NUCLEO_TABS, NUCLEO_TAB_KEY, PRIORITY_OPTIONS,
  STATUS_TO_COLUMN, TICKET_BOARD_COLUMNS,
} from "./constants";
import { applyFilters, matchesNucleo, searchTickets, sortByPriority } from "./filterTickets";
import { exportCsv, fmtDateShort } from "./utils";
import { SLA_FILTERS, matchesSla, slaBadge } from "../sla/slaText";
import { useSlaViews } from "../sla/useSla";
import { usePeekList } from "../peek/PeekContext";
import SelectModeButton from "../selection/SelectModeButton";
import { SelectionScope } from "../selection/SelectionContext";
import TicketBulkBar from "./bulk/TicketBulkBar";
import useApprovalQueue from "./useApprovalQueue";
import useTicketFilters from "./useTicketFilters";
import useTicketsData from "./useTicketsData";
import useHistorySearch from "./useHistorySearch";
import useTicketBoardMoves from "./useTicketBoardMoves";
import AdvancedFilters from "./components/AdvancedFilters";
import { useTicketFlagOptions } from "../ticketFlags/flags";
import FilterToolbar from "../../components/kit/FilterToolbar";
import MyWorkChip from "../workorders/MyWorkChip";
import Tabs from "../../components/kit/Tabs";
import AlertBalloon from "./components/AlertBalloon";
import PendingView from "./components/PendingView";
import StatusDistribution from "./components/StatusDistribution";
import TicketBoard from "./components/TicketBoard";
import TicketList from "./components/TicketList";

// Página de chamados da equipe (técnicos e administradores). Fica só com a "cola":
// estado de navegação, derivação das listas e composição dos componentes de features/tickets.
// O painel do chefe de setor é outra tela (ChefeDashboard).

const VALID_TABS = ["active", "history", "pending"];

export default function TicketsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const isAdmin = user?.role === "ADMIN";
  const isTechnician = user?.role === "TECHNICIAN";
  const minute = useServerTick(60000); // reavalia tempos relativos a cada minuto

  // ── Navegação: aba (filter: active = quadro) e núcleo ──
  const [nucleoTab, setNucleoTab] = useState(() => localStorage.getItem(NUCLEO_TAB_KEY) || "NMT");
  useEffect(() => { localStorage.setItem(NUCLEO_TAB_KEY, nucleoTab); }, [nucleoTab]);

  // Técnico: escopado ao próprio núcleo (sem núcleo definido, vê tudo o que o servidor permitir).
  // Admin: escopado pela aba selecionada.
  const effectiveNucleo = isTechnician ? (user?.nucleoResponsavel || null) : (isAdmin ? nucleoTab : null);
  // O técnico também vê no quadro o que está com ele em outro núcleo (assumir não muda o chamado de núcleo)
  const inBoardScope = (t) => matchesNucleo(t, effectiveNucleo) || (isTechnician && t.technician?.id === user?.id);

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
  const inBoard = !isHistory && !isPending;

  // ── Filtros e dados ──
  const f = useTicketFilters();
  const { filters } = f;
  const data = useTicketsData({
    categoryFilter: filters.categoryFilter,
    historyActive: isHistory,
    history: { ...filters, histRange },
  });
  // Com termo digitado, o histórico vem da busca no servidor (e não só do que já foi carregado)
  const searching = isHistory && !!f.searchQuery.trim();
  const found = useHistorySearch({ active: searching, term: f.searchQuery, history: { ...filters, histRange } });
  const historyRows = searching ? found.rows : data.history;
  const boardMoves = useTicketBoardMoves({ reload: data.reload });
  const flagOptions = useTicketFlagOptions();

  const options = data.options.data;

  // ── Aprovações (só para quem é chefe) ──
  const adminDeptId = isAdmin ? (user?.department?.id ?? null) : null;
  const deptQueue = useApprovalQueue(adminDeptId ? { pendingForDept: adminDeptId } : null);
  const gtiQueue = useApprovalQueue(user?.isGtiChief ? { pendingGti: "true" } : null);
  // Aprovações que nenhum chefe consegue ver (setor sem chefe validado): só o ADMIN decide
  const orphanQueue = useApprovalQueue(isAdmin ? { pendingOrphan: "true" } : null);
  const pendingCount = data.reopenedTickets.length + deptQueue.items.length + gtiQueue.items.length + orphanQueue.items.length;

  // ── SLA: situação de cada chamado agora (null com o SLA desligado) ──
  const slaViews = useSlaViews(isHistory ? historyRows : data.tickets, minute);
  const slaFilter = slaViews ? filters.slaFilter : "";
  const slaCounts = useMemo(() => {
    const counts = { late: 0, warn: 0 };
    if (!slaViews || isHistory) return counts;
    const scope = inBoard && effectiveNucleo ? data.tickets.filter(inBoardScope) : data.tickets;
    for (const t of scope) {
      const status = slaViews.get(t.id)?.main.status;
      if (status in counts) counts[status]++;
    }
    return counts;
  }, [slaViews, isHistory, inBoard, data.tickets, effectiveNucleo, isTechnician, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Listas derivadas ──
  const visible = useMemo(() => {
    let result;
    result = isHistory ? historyRows : data.tickets;

    // Núcleo escopa só o Quadro
    if (inBoard && effectiveNucleo) result = result.filter(inBoardScope);
    result = applyFilters(result, filters, { serverFiltered: isHistory });
    if (slaFilter) result = result.filter((t) => matchesSla(slaViews.get(t.id), slaFilter));
    // No histórico o termo já foi aplicado pelo servidor
    if (!isHistory) result = searchTickets(result, f.searchQuery);
    return isHistory ? result : sortByPriority(result);
  }, [isHistory, inBoard, historyRows, data.tickets, effectiveNucleo, isTechnician, user?.id, filters, f.searchQuery, slaFilter, slaViews]);

  const columns = useMemo(() => TICKET_BOARD_COLUMNS.reduce((acc, col) => {
    acc[col.key] = visible.filter((t) => STATUS_TO_COLUMN[t.status] === col.key);
    return acc;
  }, {}), [visible]);

  // Ordem em que as setas do painel lateral percorrem os chamados (colunas, da esquerda p/ direita)
  usePeekList("ticket", useMemo(
    () => (inBoard ? TICKET_BOARD_COLUMNS.flatMap((c) => columns[c.key] ?? []) : visible).map((t) => t.id),
    [inBoard, columns, visible],
  ));

  // Técnicos com chamados ativos no escopo atual, do que mais atende ao que menos
  const avatars = useMemo(() => {
    const scope = inBoard && effectiveNucleo ? data.tickets.filter(inBoardScope) : data.tickets;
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
  }, [data.tickets, inBoard, effectiveNucleo, isTechnician, user?.id, filters.techFilter, options.technicians]);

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
    ...(slaViews && !isHistory ? [
      { key: "sla-late", label: "SLA estourado", icon: AlertTriangle, title: "Só os chamados com o prazo estourado", count: slaCounts.late },
      { key: "sla-warn", label: "Vencendo", icon: AlarmClock, title: "Só os chamados perto do fim do prazo", count: slaCounts.warn },
    ].map((c) => {
      const value = c.key.slice(4);
      return { ...c, active: slaFilter === value, onClick: () => f.setSlaFilter(slaFilter === value ? "" : value) };
    }) : []),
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
    filters.flagFilter && {
      key: "flag",
      label: `Flag: ${filters.flagFilter === "any" ? "qualquer pausa" : flagOptions.find((o) => o.key === filters.flagFilter)?.label ?? "removida"}`,
      onClear: () => f.setFlagFilter(""),
    },
    slaFilter && (isHistory || !["late", "warn"].includes(slaFilter)) && {
      key: "sla", label: `SLA: ${SLA_FILTERS.find((o) => o.key === slaFilter)?.label ?? slaFilter}`, onClear: () => f.setSlaFilter(""),
    },
    (filters.dateFrom || filters.dateTo) && {
      key: "date",
      label: `Aberto ${filters.dateFrom ? `de ${fmtDateShort(`${filters.dateFrom}T00:00:00`)}` : ""} ${filters.dateTo ? `até ${fmtDateShort(`${filters.dateTo}T00:00:00`)}` : ""}`.trim(),
      onClear: () => { f.setDateFrom(""); f.setDateTo(""); },
    },
  ].filter(Boolean);
  const filtersCount = activeSummary.length;

  const refreshing = isHistory ? data.histLoading : data.refreshing;
  const toolbarRight = (
    <>
      {isAdmin && inBoard && <Segmented options={NUCLEO_TABS} value={nucleoTab} onChange={setNucleoTab} />}
      {inBoard && <SelectModeButton />}
      <button type="button" onClick={() => { data.reload(); if (searching) found.reload(); }} title="Atualizar" aria-label="Atualizar" className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-brand-600 dark:text-gray-400 dark:hover:bg-gray-800">
        <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />
      </button>
      <button
        type="button"
        onClick={() => exportCsv(visible, slaViews && ((t) => slaBadge(slaViews.get(t.id), Date.now())?.label ?? "Sem SLA"))}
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
    ...((isAdmin || isTechnician) ? [{ key: "history", label: "Histórico", icon: History }] : []),
    { key: "pending", label: "Pendências", icon: Inbox, count: pendingCount },
  ];
  const activeTab = isHistory ? "history" : isPending ? "pending" : "board";
  function onTab(key) {
    changeFilter(key === "board" ? "active" : key);
  }

  // ── Renderização ──
  // Com busca no histórico, a lista vem do servidor (found) e o erro dela tem aviso próprio
  const loading = searching ? found.loading : isHistory ? data.histLoading && !data.history.length : data.loading;
  const error = isHistory ? (searching ? null : data.histError) : data.error;
  const hasData = (searching ? found.rows : isHistory ? data.history : data.tickets).length > 0;
  const showContent = !loading && (!error || visible.length > 0);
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
    <SelectionScope enabled={isAdmin || isTechnician} resetKey={inBoard ? "board" : "other"}>
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <AlertBalloon />

      <main className="space-y-4 p-4 md:p-6">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Chamados</h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-500">
            {dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1)}
            {!isHistory && data.lastUpdated && ` · atualizado às ${data.lastUpdated.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`}
            {!isPending && showContent && ` · ${visible.length} chamado${visible.length !== 1 ? "s" : ""}`}
          </p>
        </div>

        <Tabs items={tabItems} value={activeTab} onChange={onTab} />

        <BoardLoadError error={error} stale={hasData} onRetry={data.reload} loading={loading || refreshing} options={data.options} />

        {isPending ? (
          <PendingView
            reopened={data.reopenedTickets}
            showEmpty={!loading && !error}
            unreadMsgs={data.unreadMsgs}
            onClearUnread={data.clearUnread}
            gtiQueue={gtiQueue}
            deptQueue={deptQueue}
            orphanQueue={isAdmin ? orphanQueue : null}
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
                  options={{ ...options, flags: flagOptions, sla: !!slaViews }}
                  filters={filters}
                  setters={f}
                  onClear={f.clearAll}
                  canClear={f.hasFilters || !!f.searchQuery}
                />
              }
              activeSummary={activeSummary}
              afterFilters={<MyWorkChip />}
              right={toolbarRight}
            />

            {isHistory && <ChipGroup label="Período" options={HIST_RANGES} value={histRange} onChange={setHistRange} />}

            {loading && (
              <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
                {[...Array(6)].map((_, i) => <TicketSkeletonRow key={i} />)}
              </div>
            )}

            {searching && found.error && <Alert message="Não foi possível buscar no histórico. Tente atualizar." />}

            {showContent && visible.length === 0 && !(searching && found.error) && renderEmpty()}

            {/* A barra fica montada mesmo sem chamados, para animar até zero ao trocar de núcleo */}
            {showContent && inBoard && <StatusDistribution columns={columns} />}

            {!loading && visible.length > 0 && inBoard && (
              <TicketBoard columns={columns} unreadMsgs={data.unreadMsgs} onClearUnread={data.clearUnread} dnd={boardMoves.dnd} />
            )}

            {!loading && visible.length > 0 && !inBoard && (
              <TicketList tickets={visible} unreadMsgs={data.unreadMsgs} onClearUnread={data.clearUnread} />
            )}

            {isHistory && !searching && !error && !data.histLoading && data.histHasMore && (
              <div className="flex flex-col items-center gap-1 pt-2">
                <p className="text-xs text-slate-400 dark:text-gray-500">{data.history.length} carregados · mais disponíveis</p>
                <button onClick={data.loadMoreHistory} className="flex items-center gap-1.5 text-sm font-medium text-brand-600 transition hover:text-brand-700 dark:text-brand-400">
                  <RefreshCw size={13} /> Carregar mais {HISTORY_PAGE_SIZE}
                </button>
              </div>
            )}

            {searching && found.hasMore && (
              <div className="flex flex-col items-center gap-1 pt-2">
                <p className="text-xs text-slate-400 dark:text-gray-500">{found.rows.length} de {found.total} encontrados</p>
                <button onClick={found.loadMore} disabled={found.loadingMore} className="flex items-center gap-1.5 text-sm font-medium text-brand-600 transition hover:text-brand-700 disabled:opacity-50 dark:text-brand-400">
                  <RefreshCw size={13} className={found.loadingMore ? "animate-spin" : ""} /> Carregar mais
                </button>
              </div>
            )}
          </>
        )}
      </main>

      {inBoard && <TicketBulkBar tickets={visible} onReload={data.reload} />}
      {boardMoves.dialog}
    </div>
    </SelectionScope>
  );
}
