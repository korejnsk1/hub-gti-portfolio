// Chip de filtro (liga/desliga). É o elemento básico das barras de filtro: discreto quando
// desligado, com a cor da marca quando ligado. `count` mostra um contador pequeno.

export default function Chip({ active = false, onClick, icon: Icon, count, title, children, className = "" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition ${
        active
          ? "border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-700 dark:bg-brand-900/30 dark:text-brand-300"
          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
      } ${className}`}
    >
      {Icon && <Icon size={13} />}
      {children}
      {count != null && count > 0 && (
        <span className={`min-w-[1.1rem] rounded-full px-1.5 text-[10px] leading-4 ${
          active ? "bg-brand-600 text-white" : "bg-slate-200 text-slate-600 dark:bg-gray-700 dark:text-gray-300"
        }`}>
          {count}
        </span>
      )}
    </button>
  );
}
