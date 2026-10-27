import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext, DragOverlay, MouseSensor, TouchSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors,
} from "@dnd-kit/core";
import { ArrowDownWideNarrow, ArrowUpDown, ArrowUpNarrowWide, Search, X } from "lucide-react";
import { applyColumnView, nextSort } from "./columnView";

// Quadro por colunas no estilo do Jira: cada coluna é um painel em tom mais fundo que a
// página, com ponto de cor, nome e contagem no cabeçalho.
//   columns:   [{ key, label, dot, hideWhenEmpty? }]
//   itemsBy:   { [chaveDaColuna]: itens[] }
//   renderCard(item, column) → nó do cartão
//
// Arrastar para mudar de coluna (opcional) — `dnd`:
//   canMove(item, fromKey, toKey) → true | false | "motivo" (texto mostrado na coluna que não aceita)
//   onMove(item, fromKey, toKey)  → Promise<boolean>: true = mudou (a tela já recarregou ou vai
//                                    recarregar), false = desistiu ou falhou (o cartão volta)
//   getId(item)                   → id estável (padrão: item.id)
// O cartão vai para a coluna nova assim que é solto e fica lá enquanto `onMove` decide. Mouse: arrastar
// a partir de 6px (clique continua sendo clique). Toque: segurar 250ms (deslizar continua rolando).
//
// Ordenar e buscar dentro de cada coluna (opcional) — `columnTools` (regras em columnView.js):
//   { sortLabel: "abertura", date(item) → data, text(item) → textos onde a lupa procura }
// `columnViews` + `onColumnViewsChange(updater)` deixam o estado com quem chama (ex.: raias que dividem as colunas).

const ANNOUNCEMENTS = {
  onDragStart: () => "Cartão pego. Leve até a coluna de destino.",
  onDragOver: ({ over }) => (over ? `Sobre a coluna ${over.data.current?.label ?? ""}.` : "Fora das colunas."),
  onDragEnd: ({ over }) => (over ? `Cartão solto na coluna ${over.data.current?.label ?? ""}.` : "Cartão solto fora das colunas."),
  onDragCancel: () => "Movimento cancelado.",
};
const SCREEN_READER = { draggable: "Para mover o cartão de coluna, arraste com o mouse ou toque e segure. As ações também ficam na página do item." };

function DroppableColumn(props) {
  const { setNodeRef, isOver } = useDroppable({ id: props.col.key, data: { label: props.col.label } });
  return <Column {...props} nodeRef={setNodeRef} isOver={isOver} />;
}

const EMPTY_VIEW = { dir: null, query: "" };

const SORT_UI = {
  null: { Icon: ArrowUpDown, title: (l) => `Ordenar por data de ${l}` },
  desc: { Icon: ArrowDownWideNarrow, title: (l) => `Mais recentes primeiro (data de ${l}). Clique para os mais antigos primeiro` },
  asc: { Icon: ArrowUpNarrowWide, title: (l) => `Mais antigos primeiro (data de ${l}). Clique para voltar à ordem padrão` },
};

const toolBtn = (active) => `rounded-md p-1 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
  active
    ? "bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300"
    : "text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:text-gray-500 dark:hover:bg-gray-800 dark:hover:text-gray-200"
}`;

// `focus`: aberto agora pela lupa desta coluna. O campo também aparece (sem roubar o foco) quando a busca já tem
// texto — por exemplo nas outras raias do quadro de OS, que dividem a mesma busca por coluna.
function ColumnSearch({ col, view, onView, focus, onClose, searchBtn }) {
  const close = () => { onView({ query: "" }); onClose(); searchBtn.current?.focus(); };
  return (
    <div className="mb-2 flex items-center gap-1 rounded-lg bg-white px-2 ring-1 ring-slate-200 focus-within:ring-2 focus-within:ring-brand-500 dark:bg-gray-800 dark:ring-gray-700">
      <Search size={13} className="shrink-0 text-slate-400" aria-hidden="true" />
      <input
        autoFocus={focus}
        value={view.query}
        onChange={(e) => onView({ query: e.target.value })}
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } }}
        onBlur={() => { if (!view.query.trim()) { onView({ query: "" }); onClose(); } }}
        placeholder="Buscar nesta coluna"
        aria-label={`Buscar na coluna ${col.label}`}
        className="min-w-0 flex-1 bg-transparent py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-gray-100"
      />
      {view.query && (
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={close} aria-label="Limpar busca da coluna" className="shrink-0 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-gray-200">
          <X size={13} />
        </button>
      )}
    </div>
  );
}

function Column({ col, items, total = items.length, renderCard, emptyLabel, minColWidth, maxHeight, fit, drag = null, nodeRef, isOver = false, tools = null, view = EMPTY_VIEW, onView }) {
  const searchBtn = useRef(null);
  const [open, setOpen] = useState(false);
  const searching = !!view.query.trim();
  const sortUi = SORT_UI[view.dir ?? "null"];
  const verdict = drag?.verdicts?.[col.key];
  const allowed = verdict === true;
  const isSource = drag && drag.fromKey === col.key;
  const tone = !drag || isSource
    ? "bg-canvas-deep dark:bg-gray-900"
    : allowed
      ? isOver
        ? "bg-brand-50 ring-2 ring-brand-500 dark:bg-brand-900/30"
        : "bg-canvas-deep ring-2 ring-brand-300/70 dark:bg-gray-900 dark:ring-brand-700/60"
      : "bg-canvas-deep dark:bg-gray-900";
  // Coluna que não aceita o cartão: o conteúdo apaga, o motivo (se houver) continua legível
  const dim = drag && !isSource && !allowed ? "opacity-40 transition-opacity" : "transition-opacity";
  return (
    <section
      ref={nodeRef}
      aria-label={col.label}
      className={`flex ${minColWidth} flex-1 flex-col rounded-xl p-2 transition-[box-shadow,background-color,opacity] duration-150 ${fit ? "md:min-w-0" : ""} ${tone}`}
    >
      <header className={`flex items-center justify-between gap-2 px-1 pb-2 pt-1 ${dim}`}>
        <h2 className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-gray-400">
          <span className={`h-2 w-2 shrink-0 rounded-full ${col.dot ?? ""}`} style={col.dotColor ? { backgroundColor: col.dotColor } : undefined} />
          <span className="truncate" title={col.label}>{col.label}</span>
        </h2>
        <div className="flex shrink-0 items-center gap-0.5">
          <span className="mr-0.5 text-[11px] font-medium text-slate-500 dark:text-gray-500" title={searching ? `${items.length} de ${total}` : undefined}>
            {searching ? `${items.length}/${total}` : total}
          </span>
          {tools && (
            <>
              <button
                type="button" onClick={() => onView({ dir: nextSort(view.dir) })}
                title={sortUi.title(tools.sortLabel)} aria-label={sortUi.title(tools.sortLabel)}
                className={toolBtn(!!view.dir)}
              >
                <sortUi.Icon size={13} />
              </button>
              <button
                ref={searchBtn} type="button"
                // Sem isso o campo perde o foco antes do clique, fecha sozinho e o clique o reabriria
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { if (open || searching) { setOpen(false); onView({ query: "" }); } else setOpen(true); }}
                title={open || searching ? "Fechar a busca da coluna" : "Buscar nesta coluna"}
                aria-label={open || searching ? `Fechar a busca da coluna ${col.label}` : `Buscar na coluna ${col.label}`}
                aria-expanded={open || searching}
                className={toolBtn(open || searching)}
              >
                <Search size={13} />
              </button>
            </>
          )}
        </div>
      </header>
      {tools && (open || searching) && (
        <ColumnSearch col={col} view={view} onView={onView} focus={open} onClose={() => setOpen(false)} searchBtn={searchBtn} />
      )}
      {drag && !isSource && !allowed && isOver && typeof verdict === "string" && (
        <p role="status" className="mb-2 rounded-lg bg-amber-50 px-2 py-1.5 text-[11px] font-medium text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">{verdict}</p>
      )}
      <div className={`${maxHeight} motion-stagger min-h-[60px] flex-1 space-y-2 overflow-y-auto ${dim}`}>
        {items.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-gray-500">{total > 0 && searching ? "Nenhum cartão com essa busca" : emptyLabel}</p>
        ) : (
          items.map((item) => renderCard(item, col))
        )}
      </div>
    </section>
  );
}

// Coluna escondida quando vazia (ex.: Cancelado) que aceita o cartão: durante o arrasto ela aparece como uma
// faixa fixa no pé da tela em vez de entrar no quadro — se entrasse, as colunas encolheriam e a que estava
// debaixo do cursor mudaria de lugar no meio do arrasto
function FloatingDropZone({ col, zones }) {
  const { setNodeRef, isOver } = useDroppable({ id: col.key, data: { label: col.label } });
  const ref = useCallback((node) => {
    setNodeRef(node);
    if (node) zones.current.set(col.key, node); else zones.current.delete(col.key);
  }, [setNodeRef, zones, col.key]);
  return (
    <div
      ref={ref}
      role="region"
      aria-label={`Soltar em ${col.label}`}
      className={`fixed bottom-4 left-1/2 z-50 flex h-14 w-[min(420px,calc(100vw-2rem))] -translate-x-1/2 items-center justify-center gap-2 rounded-xl border-2 border-dashed text-sm font-semibold shadow-card-md transition-colors duration-150 ${
        isOver
          ? "border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-900/60 dark:text-brand-200"
          : "border-slate-300 bg-white/95 text-slate-600 dark:border-gray-600 dark:bg-gray-900/95 dark:text-gray-300"
      }`}
    >
      <span className={`h-2 w-2 rounded-full ${col.dot ?? ""}`} style={col.dotColor ? { backgroundColor: col.dotColor } : undefined} />
      Solte aqui: {col.label}
    </div>
  );
}

function DraggableCard({ id, fromKey, pending, disabled, children }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id, data: { fromKey }, disabled: disabled || pending });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      // Sem os `attributes` do dnd-kit: o cartão já é um link focável, um segundo foco por cartão só atrapalharia
      onDragStart={(e) => e.preventDefault()}
      className={`relative touch-manipulation select-none [-webkit-touch-callout:none] ${disabled ? "" : "cursor-grab active:cursor-grabbing"} ${isDragging ? "opacity-40" : ""} ${pending ? "pointer-events-none opacity-60" : ""}`}
    >
      {children}
      {pending && (
        <span className="absolute right-2 top-2 h-3.5 w-3.5 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" aria-label="Salvando" />
      )}
    </div>
  );
}

function StaticBoard({ columns, itemsBy, renderCard, emptyLabel, minColWidth, maxHeight, fit, tools, views, setView }) {
  const shown = columns.filter((c) => !(c.hideWhenEmpty && itemsBy[c.key].length === 0));
  return (
    <div className="motion-stagger flex gap-3 overflow-x-auto pb-2">
      {shown.map((col) => (
        <Column
          key={col.key} col={col} items={applyColumnView(itemsBy[col.key], views[col.key], tools)} total={itemsBy[col.key].length}
          renderCard={renderCard} emptyLabel={emptyLabel} minColWidth={minColWidth} maxHeight={maxHeight} fit={fit}
          tools={tools} view={views[col.key]} onView={(patch) => setView(col.key, patch)}
        />
      ))}
    </div>
  );
}

function DndBoard({ columns, itemsBy, renderCard, emptyLabel, minColWidth, maxHeight, fit, dnd, tools, views, setView }) {
  const getId = dnd.getId ?? ((item) => item.id);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
  );
  // { item, fromKey, verdicts: { colKey: true | false | "motivo" } } enquanto um cartão está no ar
  const [drag, setDrag] = useState(null);
  // Lido pelo DragOverlay no instante em que o cartão é solto: aceito = sem animação de volta (a origem
  // já saiu do lugar, o cartão foi para a coluna nova); recusado/cancelado = volta animando
  const [dropAccepted, setDropAccepted] = useState(false);
  // Movimentos aguardando `onMove`: { [id]: { item, fromKey, toKey, settled } }. `settled` = deu certo
  // e só espera a tela trazer os dados novos (evita o cartão piscar de volta antes do recarregamento).
  const [pending, setPending] = useState({});
  const suppressClick = useRef(false);
  const itemsRef = useRef(itemsBy);
  itemsRef.current = itemsBy;

  // Dados novos da tela: o que já foi confirmado deixa de precisar do ajuste otimista
  useEffect(() => {
    setPending((p) => {
      const entries = Object.entries(p).filter(([, v]) => !v.settled);
      return entries.length === Object.keys(p).length ? p : Object.fromEntries(entries);
    });
  }, [itemsBy]);

  // Onde cada item aparece agora: a posição real, com os movimentos pendentes aplicados por cima
  const placed = useMemo(() => {
    const out = Object.fromEntries(columns.map((c) => [c.key, []]));
    const moved = new Set(Object.keys(pending));
    for (const c of columns) for (const item of itemsBy[c.key] ?? []) if (!moved.has(String(getId(item)))) out[c.key].push(item);
    for (const [, m] of Object.entries(pending)) (out[m.toKey] ??= []).unshift(m.item);
    return out;
  }, [columns, itemsBy, pending, getId]);

  const colOf = useCallback((id) => {
    for (const c of columns) if ((placed[c.key] ?? []).some((i) => String(getId(i)) === String(id))) return c.key;
    return null;
  }, [columns, placed, getId]);

  function onDragStart({ active }) {
    const fromKey = active.data.current?.fromKey ?? colOf(active.id);
    const item = (placed[fromKey] ?? []).find((i) => String(getId(i)) === String(active.id));
    if (!item) return;
    const verdicts = {};
    for (const c of columns) if (c.key !== fromKey) verdicts[c.key] = dnd.canMove(item, fromKey, c.key) ?? false;
    setDrag({ item, fromKey, verdicts });
  }

  function finish(accepted = false) {
    setDropAccepted(accepted);
    setDrag(null);
    // O clique que o navegador dispara ao soltar não pode abrir o cartão
    suppressClick.current = true;
    setTimeout(() => { suppressClick.current = false; }, 0);
  }

  async function onDragEnd({ over }) {
    const current = drag;
    const accepted = !!current && !!over && over.id !== current.fromKey && current.verdicts[over.id] === true;
    finish(accepted);
    if (!accepted) return;
    const id = String(getId(current.item));
    const toKey = String(over.id);
    setPending((p) => ({ ...p, [id]: { item: current.item, fromKey: current.fromKey, toKey, settled: false } }));
    const before = itemsRef.current;
    let ok = false;
    try { ok = await dnd.onMove(current.item, current.fromKey, toKey); } catch { ok = false; }
    // Deu certo e a tela já trouxe os dados novos (o normal: as telas recarregam antes de responder):
    // sai do ajuste otimista agora. Senão, espera os dados chegarem.
    const refreshed = itemsRef.current !== before;
    setPending((p) => {
      if (!p[id]) return p;
      if (!ok || refreshed) { const { [id]: _drop, ...rest } = p; return rest; }
      return { ...p, [id]: { ...p[id], settled: true } };
    });
    // Se a tela não recarregar, não deixa o cartão preso na coluna otimista
    if (ok) setTimeout(() => setPending((p) => { if (!p[id]?.settled) return p; const { [id]: _drop, ...rest } = p; return rest; }), 6000);
  }

  const hiddenEmpty = (c) => c.hideWhenEmpty && (placed[c.key] ?? []).length === 0;
  const shown = columns.filter((c) => !hiddenEmpty(c));
  const floating = drag ? columns.filter((c) => hiddenEmpty(c) && drag.verdicts[c.key] === true) : [];
  const floatingZones = useRef(new Map());
  const pointer = useRef(null);
  const dragging = !!drag;

  useEffect(() => {
    if (!dragging) return undefined;
    const track = (e) => {
      const p = e.touches?.[0] ?? e;
      pointer.current = { x: p.clientX, y: p.clientY };
    };
    window.addEventListener("mousemove", track, true);
    window.addEventListener("touchmove", track, { capture: true, passive: true });
    return () => {
      window.removeEventListener("mousemove", track, true);
      window.removeEventListener("touchmove", track, { capture: true });
      pointer.current = null;
    };
  }, [dragging]);

  // A faixa é `fixed` e nasce depois do começo do arrasto: o retângulo que o dnd-kit mede para ela não acompanha
  // a rolagem da página. Por isso ela é testada contra a posição real do ponteiro na tela, e vale por cima
  // do pé de uma coluna que estiver embaixo dela.
  const collisionDetection = useCallback((args) => {
    const p = pointer.current;
    if (p) {
      for (const [key, node] of floatingZones.current) {
        const r = node.getBoundingClientRect();
        if (p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom) return [{ id: key }];
      }
    }
    return pointerWithin(args).filter((h) => !floatingZones.current.has(h.id));
  }, []);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => finish(false)}
      accessibility={{ announcements: ANNOUNCEMENTS, screenReaderInstructions: SCREEN_READER }}
    >
      <div
        className="motion-stagger flex gap-3 overflow-x-auto pb-2"
        onClickCapture={(e) => { if (suppressClick.current) { e.preventDefault(); e.stopPropagation(); } }}
      >
        {shown.map((col) => (
          <DroppableColumn
            key={col.key} col={col} emptyLabel={emptyLabel} minColWidth={minColWidth} maxHeight={maxHeight} fit={fit} drag={drag}
            // Cartão recém-solto aparece mesmo fora da busca da coluna, senão ele "some" ao cair nela
            items={applyColumnView(placed[col.key] ?? [], views[col.key], tools, (i) => !!pending[String(getId(i))])}
            total={(placed[col.key] ?? []).length}
            tools={tools} view={views[col.key]} onView={(patch) => setView(col.key, patch)}
            renderCard={(item, c) => {
              const id = String(getId(item));
              const blocked = !columns.some((other) => other.key !== c.key && dnd.canMove(item, c.key, other.key) === true);
              return (
                <DraggableCard key={id} id={id} fromKey={c.key} pending={!!pending[id]} disabled={blocked}>
                  {renderCard(item, c)}
                </DraggableCard>
              );
            }}
          />
        ))}
      </div>
      {floating.map((col) => <FloatingDropZone key={col.key} col={col} zones={floatingZones} />)}
      <DragOverlay dropAnimation={dropAccepted ? null : undefined}>
        {drag && (
          <div className="pointer-events-none rotate-[1.5deg] scale-[1.02] cursor-grabbing rounded-lg shadow-card-md ring-1 ring-brand-300 dark:ring-brand-700">
            {renderCard(drag.item, columns.find((c) => c.key === drag.fromKey))}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

export default function KanbanBoard({
  columns, itemsBy, renderCard, emptyLabel = "Nenhum item", minColWidth = "min-w-[220px]", maxHeight = "max-h-[68vh]", fit = true, dnd = null,
  columnTools = null, columnViews, onColumnViewsChange,
}) {
  // Fica aqui (e não no quadro com/sem arrastar) para a busca e a ordem sobreviverem ao liga/desliga do modo de seleção
  const [ownViews, setOwnViews] = useState({});
  const views = columnViews ?? ownViews;
  const setViews = onColumnViewsChange ?? setOwnViews;
  const setView = useCallback((key, patch) => {
    setViews((prev) => ({ ...prev, [key]: { ...EMPTY_VIEW, ...prev[key], ...patch } }));
  }, [setViews]);
  const withDefaults = useMemo(
    () => Object.fromEntries(columns.map((c) => [c.key, { ...EMPTY_VIEW, ...views[c.key] }])),
    [columns, views],
  );
  const props = { columns, itemsBy, renderCard, emptyLabel, minColWidth, maxHeight, fit, tools: columnTools, views: withDefaults, setView };
  return dnd && !dnd.disabled ? <DndBoard {...props} dnd={dnd} /> : <StaticBoard {...props} />;
}
