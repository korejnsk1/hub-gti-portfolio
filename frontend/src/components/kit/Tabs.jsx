// Abas de visão (ex.: Quadro | Lista | Histórico | Pendências).
// `items` = [{ key, label, icon?, count? }]; `count` só chama atenção quando é > 0.

export default function Tabs({ items, value, onChange }) {
  return (
    <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-300 dark:border-gray-800" role="tablist">
      {items.map(({ key, label, icon: Icon, count }) => {
        const active = value === key;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(key)}
            className={`-mb-px flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 pb-2.5 pt-1 text-sm font-medium transition ${
              active
                ? "border-brand-600 text-brand-700 dark:border-brand-400 dark:text-brand-300"
                : "border-transparent text-slate-500 hover:text-slate-700 dark:text-gray-400 dark:hover:text-gray-200"
            }`}
          >
            {Icon && <Icon size={14} />}
            {label}
            {count > 0 && (
              <span className="min-w-[1.1rem] rounded-full bg-brand-600 px-1.5 text-center text-[10px] font-semibold leading-4 text-white">{count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
