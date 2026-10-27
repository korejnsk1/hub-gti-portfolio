import { useMemo, useState } from "react";
import { Archive, Eye, History, LayoutGrid, MousePointerClick, Plus, RotateCcw, ShieldCheck, ShieldX, Trash2, X } from "lucide-react";
import DistributionBar from "../../../components/kit/DistributionBar";
import EmptyState from "../../../components/kit/EmptyState";
import KanbanBoard from "../../../components/kit/KanbanBoard";
import { SECTOR_COLUMN_TOOLS } from "../columnTools";
import Popover from "../../../components/kit/Popover";
import Segmented from "../../../components/kit/Segmented";
import SectorRequestCard, { TypeTile } from "../SectorRequestCard";
import { TransitionModal, iconOf } from "../RequestHeader";
import { StatusPill, boardColumns, groupByColumn } from "../sectorUtils";
import { availableEdges, statusByKey } from "./flowRules";
import { needsConfirm, sectorCanMove, sectorMove } from "../boardMoves";
import {
  MAX_MOCKS, applyMockApproval, applyMockTransition, buildMockCards, makeMockCard, mockContext, nextMockId, reconcileMocks,
} from "./previewMocks";

// Aba Preview do fluxo: o quadro do painel do módulo montado com o rascunho (salvo ou não) e cartões
// fictícios. Usa os mesmos componentes do painel (KanbanBoard, SectorRequestCard, boardColumns), então
// o que aparece aqui é o que a equipe vai ver. Clicar num cartão abre a simulação: as ações que a
// equipe ou quem pediu teriam naquele status, com as mesmas regras do servidor. Nada é gravado.

const VIEWERS = [{ key: "staff", label: "Equipe" }, { key: "requester", label: "Solicitante" }];
const WHO_LABEL = { staff: "equipe", requester: "solicitante", approver: "aprovador" };
const BTN = "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold transition";

function AddCardForm({ ctx, statuses, onAdd, close }) {
  const [statusKey, setStatusKey] = useState(statuses.find((s) => s.initial)?.key ?? statuses[0]?.key ?? "");
  const [typeId, setTypeId] = useState(ctx.types[0]?.id ?? 0);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => { e.preventDefault(); onAdd({ statusKey, typeId: Number(typeId) }); close(); }}
    >
      <h3 className="text-sm font-semibold text-slate-800 dark:text-gray-100">Cartão de exemplo</h3>
      <div>
        <label className="field-label" htmlFor="mock-status">Status</label>
        <select id="mock-status" className="field-input py-1.5 text-sm" value={statusKey} onChange={(e) => setStatusKey(e.target.value)}>
          {statuses.map((s) => <option key={s.key} value={s.key}>{s.label || "Sem nome"}{s.final && !s.done ? " (vai para o histórico)" : ""}</option>)}
        </select>
      </div>
      <div>
        <label className="field-label" htmlFor="mock-type">Item do catálogo</label>
        <select id="mock-type" className="field-input py-1.5 text-sm" value={typeId} onChange={(e) => setTypeId(e.target.value)}>
          {ctx.types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </div>
      <p className="text-[11px] text-slate-400 dark:text-gray-500">Só para visualizar: o cartão não é salvo e some ao recarregar a página.</p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={close} className="btn-secondary px-3 py-1.5 text-sm">Cancelar</button>
        <button type="submit" className="btn-primary px-3 py-1.5 text-sm"><Plus size={14} /> Adicionar</button>
      </div>
    </form>
  );
}

function SimulationPanel({ card, statuses, statusOf, viewer, onAction, onApproval, onRemove, onClose }) {
  const status = statusByKey(statuses, card.status);
  const edges = availableEdges(statuses, card, viewer);
  const fromFinal = !!status?.final;
  const normal = edges.filter((e) => !e.danger);
  const danger = edges.filter((e) => e.danger);
  const pending = card.approvalStatus === "PENDING";
  const who = viewer === "staff" ? "a equipe" : "quem pediu";

  return (
    <aside id="flow-simulation" aria-label="Simulação do cartão" className="card space-y-4 p-4 xl:sticky xl:top-4">
      <div className="flex items-start gap-2.5">
        <TypeTile photo={card.typePhoto} name={card.typeName} className="h-10 w-12" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-800 dark:text-gray-100">{card.typeName}</p>
          <p className="font-mono text-[11px] text-slate-400 dark:text-gray-500">{card.number}</p>
          <div className="mt-1"><StatusPill status={card.status} statusOf={statusOf} /></div>
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar simulação" className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-gray-800"><X size={15} /></button>
      </div>

      {viewer === "requester" && status?.requesterNotice && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-200">
          <span className="font-semibold">Aviso que quem pediu vê:</span> {status.requesterNotice}
        </div>
      )}

      {pending && (
        <div className="space-y-2 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2.5 text-xs text-violet-800 dark:border-violet-700/50 dark:bg-violet-900/20 dark:text-violet-200">
          <p>Aguardando aprovação: a equipe só move depois da decisão; quem pediu ainda pode cancelar.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onApproval(true)} className={`${BTN} bg-emerald-600 px-2.5 py-1 text-xs text-white hover:bg-emerald-700`}><ShieldCheck size={13} /> Simular aprovação</button>
            <button type="button" onClick={() => onApproval(false)} className={`${BTN} border border-red-200 bg-white px-2.5 py-1 text-xs text-red-600 hover:bg-red-50 dark:border-red-800 dark:bg-gray-800 dark:text-red-400`}><ShieldX size={13} /> Reprovar</button>
          </div>
        </div>
      )}
      {card.approvalStatus === "REJECTED" && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-900/20 dark:text-red-300">Reprovada na aprovação: a solicitação não sai mais do lugar.</p>
      )}

      <div className="space-y-2">
        <p className="field-label">Ações {viewer === "staff" ? "da equipe" : "de quem pediu"} neste status</p>
        {edges.length === 0 && (
          <p className="text-xs italic text-slate-400 dark:text-gray-500">
            {!status ? "Status removido do fluxo." : fromFinal && !status.next?.length ? "Status final: o pedido termina aqui." : `Nenhuma ação para ${who} aqui.`}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {normal.map((e) => {
            const Icon = iconOf(e, fromFinal);
            return (
              <button key={e.to} type="button" onClick={() => onAction(e)} className={`${BTN} ${e.done ? "bg-emerald-600 text-white hover:bg-emerald-700" : "bg-blue-600 text-white hover:bg-blue-700"}`}>
                <Icon size={14} /> {e.label}
              </button>
            );
          })}
          {danger.map((e) => {
            const Icon = iconOf(e, false);
            return (
              <button key={e.to} type="button" onClick={() => onAction(e)} title="No pedido real fica no menu ⋯" className={`${BTN} border border-red-200 bg-white text-red-600 hover:bg-red-50 dark:border-red-800 dark:bg-gray-800 dark:text-red-400 dark:hover:bg-red-900/20`}>
                <Icon size={14} /> {e.label}
              </button>
            );
          })}
        </div>
      </div>

      {card.history.length > 0 && (
        <div>
          <p className="field-label flex items-center gap-1.5"><History size={12} /> Nesta simulação</p>
          <ol className="space-y-1.5 text-xs text-slate-600 dark:text-gray-300">
            {card.history.map((h, i) => (
              <li key={`${h.at}-${i}`} className="rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-gray-800/60">
                {h.from ? <>{h.from} → <b className="font-medium">{h.to}</b></> : <b className="font-medium">{h.to}</b>}
                <span className="text-slate-400"> · {WHO_LABEL[h.by]}</span>
                {h.note && <p className="mt-0.5 text-slate-500 dark:text-gray-400">“{h.note}”</p>}
              </li>
            ))}
          </ol>
        </div>
      )}

      <button type="button" onClick={onRemove} className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition hover:text-red-600 dark:text-gray-400 dark:hover:text-red-400">
        <Trash2 size={13} /> Remover este cartão de exemplo
      </button>
    </aside>
  );
}

export default function FlowPreviewTab({ config, statuses, dirty, mocks, setMocks }) {
  const [selectedId, setSelectedId] = useState(null);
  const [viewer, setViewer] = useState("staff");
  const [pendingAction, setPendingAction] = useState(null);

  const ctx = useMemo(() => mockContext(config), [config]);
  const previewConfig = useMemo(() => ({ ...config, statuses }), [config, statuses]);
  const columns = useMemo(() => boardColumns(previewConfig), [previewConfig]);
  // Gerados na primeira visita, a partir do fluxo daquele momento; depois só acompanham o rascunho
  const base = useMemo(() => mocks ?? buildMockCards(config, statuses), [mocks, config, statuses]);
  const cards = useMemo(() => reconcileMocks(base, statuses), [base, statuses]);
  const byColumn = useMemo(() => groupByColumn(cards, columns), [cards, columns]);
  const closed = statuses.filter((s) => s.final && !s.done);

  const statusOf = (key) => statusByKey(statuses, key) ?? { key, label: "Status removido", color: "#94a3b8" };
  const selected = cards.find((c) => c.id === selectedId) ?? null;
  // Em tela estreita a simulação fica abaixo do quadro: rola até ela
  const select = (id) => {
    setSelectedId(id);
    if (id !== null && window.innerWidth < 1280) requestAnimationFrame(() => document.getElementById("flow-simulation")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const commit = (fn) => setMocks(fn(cards));
  const update = (id, fn) => commit((list) => list.map((c) => (c.id === id ? fn(c) : c)));

  function add({ statusKey, typeId }) {
    const id = nextMockId(cards);
    const card = makeMockCard(ctx, statuses, { id, n: cards.length, statusKey, typeId });
    commit((list) => [...list, card]);
    select(id);
  }
  function restore() {
    setMocks(buildMockCards(config, statuses));
    setSelectedId(null);
  }
  function confirmAction(note) {
    const { card, edge, approval, resolve } = pendingAction;
    if (approval === false) update(card.id, (c) => applyMockApproval(c, false, statuses));
    else update(card.id, (c) => applyMockTransition(c, edge, statuses, { viewer, note }));
    setPendingAction(null);
    resolve?.(true);
  }

  // Arrastar: mesmas regras do painel real (sectorMove), como quem está em "Simular como"
  const dnd = {
    canMove: (card, from, to) => sectorCanMove(statuses, card, from, to, viewer),
    onMove: (card, from, to) => {
      const { edge } = sectorMove(statuses, card, from, to, viewer);
      if (!edge) return Promise.resolve(false);
      if (needsConfirm(edge)) return new Promise((resolve) => setPendingAction({ card, edge, resolve }));
      update(card.id, (c) => applyMockTransition(c, edge, statuses, { viewer }));
      return Promise.resolve(true);
    },
  };

  const distribution = columns.map((c) => ({ key: c.key, label: c.label || "Sem nome", dotColor: c.color, count: (byColumn[c.key] ?? []).length }));
  const boardCols = columns.map((c) => ({ ...c, label: c.label || "Sem nome" }));

  return (
    <div className="space-y-4">
      <div role="note" className="flex items-start gap-2 rounded-xl border border-dashed border-slate-300 bg-white/60 px-4 py-3 text-sm text-slate-600 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-300">
        <Eye size={15} className="mt-0.5 shrink-0 text-slate-400" />
        <span>
          Prévia do painel com <b className="font-medium">dados fictícios</b> e o fluxo {dirty ? <b className="font-medium text-brand-700 dark:text-brand-300">do rascunho (ainda não salvo)</b> : "salvo"}.
          {" "}Arraste os cartões entre as colunas ou clique num deles para simular as ações da equipe e de quem pediu. Nada aqui é gravado.
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-gray-400">Simular como</span>
            <Segmented options={VIEWERS} value={viewer} onChange={setViewer} />
          </span>
          <p className="text-xs text-slate-500 dark:text-gray-400">{cards.length} {cards.length === 1 ? "cartão" : "cartões"} de exemplo</p>
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={restore} className="btn-secondary px-3 py-1.5 text-sm" title="Volta aos cartões gerados a partir do fluxo atual"><RotateCcw size={14} /> Restaurar exemplos</button>
          <Popover
            align="right" width="w-72" keepOnEdit
            trigger={({ toggle, open }) => (
              <button type="button" onClick={toggle} aria-expanded={open} disabled={statuses.length === 0 || cards.length >= MAX_MOCKS} title={cards.length >= MAX_MOCKS ? `No máximo ${MAX_MOCKS} cartões de exemplo` : undefined} className="btn-primary px-3 py-1.5 text-sm">
                <Plus size={14} /> Cartão de exemplo
              </button>
            )}
          >
            {({ close }) => <AddCardForm ctx={ctx} statuses={statuses} onAdd={add} close={close} />}
          </Popover>
        </div>
      </div>

      <div className={`grid items-start gap-4 ${selected ? "xl:grid-cols-[minmax(0,1fr)_20rem]" : ""}`}>
        <div className="min-w-0">
          {columns.length === 0 ? (
            <EmptyState icon={LayoutGrid} title="O quadro não tem colunas" description="O quadro mostra os status em andamento e os concluídos. Adicione ou ajuste os status na aba Configurações." />
          ) : (
            <>
              <DistributionBar items={distribution} noun="solicitação" nounPlural="solicitações" emptyText="Nenhum cartão no quadro" />
              <KanbanBoard
                columns={boardCols} itemsBy={byColumn} emptyLabel="Nenhuma solicitação" fit={columns.length <= 6} minColWidth="min-w-[230px]" dnd={dnd}
                columnTools={SECTOR_COLUMN_TOOLS}
                renderCard={(r, col) => (
                  <SectorRequestCard
                    key={r.id} code={config.code} request={r} statusOf={statusOf} final={!!statusByKey(statuses, r.status)?.final}
                    showStatus={r.status !== col.primaryStatus} onSelect={(c) => select(c.id === selectedId ? null : c.id)} selected={r.id === selectedId}
                  />
                )}
              />
              {!selected && cards.length > 0 && (
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400 dark:text-gray-500"><MousePointerClick size={13} /> Arraste um cartão para outra coluna ou clique nele para ver as ações.</p>
              )}
            </>
          )}
        </div>
        {selected && (
          <SimulationPanel
            card={selected} statuses={statuses} statusOf={statusOf} viewer={viewer}
            onAction={(edge) => setPendingAction({ card: selected, edge })}
            onApproval={(approved) => (approved ? update(selected.id, (c) => applyMockApproval(c, true, statuses)) : setPendingAction({ card: selected, approval: false }))}
            onRemove={() => { commit((list) => list.filter((c) => c.id !== selected.id)); setSelectedId(null); }}
            onClose={() => setSelectedId(null)}
          />
        )}
      </div>

      {closed.length > 0 && (
        <section aria-label="Encerrados sem atender" className="card space-y-2 p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-300"><Archive size={14} className="text-slate-400" /> Vão para o Histórico</h2>
          <p className="text-xs text-slate-500 dark:text-gray-400">Encerrados sem atender não aparecem no quadro do painel, só na aba Histórico.</p>
          <ul className="flex flex-wrap gap-2">
            {closed.map((s) => {
              const here = cards.filter((c) => c.status === s.key);
              return (
                <li key={s.key} className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-50 px-2.5 py-1.5 dark:bg-gray-800/60">
                  <StatusPill status={s.key} statusOf={statusOf} />
                  {here.length === 0 && <span className="text-[11px] text-slate-400">nenhum</span>}
                  {here.map((c) => (
                    <button key={c.id} type="button" onClick={() => select(c.id)} aria-pressed={c.id === selectedId} aria-label={`${c.typeName} · ${c.number}`} title={c.typeName} className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] transition ${c.id === selectedId ? "bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300" : "text-slate-500 hover:bg-slate-200 dark:text-gray-400 dark:hover:bg-gray-700"}`}>
                      {c.number.slice(-4)}
                    </button>
                  ))}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {pendingAction && (
        <TransitionModal
          busy={false}
          action={pendingAction.approval === false
            ? { label: "Reprovar (simulação)", requiresNote: true, danger: true }
            : { ...pendingAction.edge, label: `${pendingAction.edge.label} (simulação)` }}
          onClose={() => { pendingAction.resolve?.(false); setPendingAction(null); }}
          onConfirm={confirmAction}
        />
      )}
    </div>
  );
}
