// Setor do chamado, em trilho à esquerda das categorias: a GTI (suporte de TI) ou um módulo de setor
// com catálogo próprio (ex: ASCOM). Ao escolher, ao lado abrem as categorias/materiais daquele setor.
// Setores ainda sem módulo aparecem desabilitados ("em breve").
export default function SectorRail({ options, value, onChange }) {
  return (
    <nav aria-label="Setor do chamado" className="card p-3 lg:sticky lg:top-8">
      <h2 className="mb-2 hidden px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-gray-500 lg:block">Setor</h2>
      <ul className="flex gap-2 overflow-x-auto lg:flex-col lg:gap-1.5 lg:overflow-visible">
        {options.map((o) => {
          const active = o.key === value && !o.soon;
          const Icon = o.icon;
          return (
            <li key={o.key} className="shrink-0 lg:shrink">
              <button
                type="button" onClick={() => !o.soon && onChange(o.key)} disabled={o.soon} aria-pressed={active} aria-current={active ? "true" : undefined}
                title={o.soon ? `${o.label} — em breve` : o.hint}
                className={`flex w-full items-center gap-3 rounded-xl border-2 p-2.5 text-left transition ${o.soon
                  ? "cursor-not-allowed border-dashed border-slate-200 opacity-60 dark:border-gray-700"
                  : active
                    ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/20 dark:border-brand-400 dark:bg-brand-900/25"
                    : "border-transparent hover:bg-slate-50 dark:hover:bg-gray-800"}`}
              >
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${active ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400"}`}><Icon size={17} /></span>
                <span className="min-w-0">
                  <span className={`block text-sm font-semibold ${active ? "text-brand-700 dark:text-brand-300" : "text-slate-800 dark:text-gray-100"}`}>{o.label}</span>
                  <span className="hidden text-[11px] text-slate-400 dark:text-gray-500 lg:block">{o.soon ? "Em breve" : o.short}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
