// Quadro por colunas no estilo do Jira: cada coluna é um painel em tom mais fundo que a
// página, com ponto de cor, nome e contagem no cabeçalho.
//   columns:   [{ key, label, dot, hideWhenEmpty? }]
//   itemsBy:   { [chaveDaColuna]: itens[] }
//   renderCard(item, column) → nó do cartão

export default function KanbanBoard({ columns, itemsBy, renderCard, emptyLabel = "Nenhum item", minColWidth = "min-w-[220px]", maxHeight = "max-h-[68vh]", fit = true }) {
  const shown = columns.filter((c) => !(c.hideWhenEmpty && itemsBy[c.key].length === 0));
  return (
    <div className="motion-stagger flex gap-3 overflow-x-auto pb-2">
      {shown.map((col) => (
        <section
          key={col.key}
          aria-label={col.label}
          className={`flex ${minColWidth} flex-1 flex-col rounded-xl bg-canvas-deep p-2 ${fit ? "md:min-w-0" : ""} dark:bg-gray-900`}
        >
          <header className="flex items-center justify-between px-1 pb-2 pt-1">
            <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-gray-400">
              <span className={`h-2 w-2 rounded-full ${col.dot ?? ""}`} style={col.dotColor ? { backgroundColor: col.dotColor } : undefined} />
              {col.label}
            </h2>
            <span className="text-[11px] font-medium text-slate-500 dark:text-gray-500">{itemsBy[col.key].length}</span>
          </header>
          <div className={`${maxHeight} motion-stagger min-h-[60px] flex-1 space-y-2 overflow-y-auto`}>
            {itemsBy[col.key].length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500 dark:text-gray-500">{emptyLabel}</p>
            ) : (
              itemsBy[col.key].map((item) => renderCard(item, col))
            )}
          </div>
        </section>
      ))}
    </div>
  );
}
