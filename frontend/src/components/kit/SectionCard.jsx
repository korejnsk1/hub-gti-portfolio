// Cartão de uma seção da OS: título com ícone (e contagem), uma ação à direita e o conteúdo.
// O mesmo cabeçalho serve para a coluna principal e para a lateral (`compact`).

export default function SectionCard({ icon: Icon, title, count, action, compact = false, label, children, className = "" }) {
  return (
    <section aria-label={label ?? title} className={`card ${compact ? "space-y-2.5 p-4" : "space-y-3 p-5"} ${className}`}>
      <header className="flex items-center justify-between gap-2">
        <h2 className={`flex items-center gap-2 font-semibold ${compact ? "text-xs uppercase tracking-wide text-slate-500 dark:text-gray-400" : "text-sm text-slate-700 dark:text-gray-300"}`}>
          {Icon && <Icon size={compact ? 12 : 14} className={compact ? "" : "text-slate-400 dark:text-gray-500"} />}
          {title}
          {count > 0 && <span className="text-xs font-normal normal-case tracking-normal text-slate-400">({count})</span>}
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}

export function LinkAction({ onClick, children, disabled }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline disabled:opacity-50 dark:text-brand-400">
      {children}
    </button>
  );
}

// Linha "rótulo ......... valor" das listas compactas da lateral
export function KV({ label, children }) {
  if (children == null || children === "") return null;
  return (
    <div className="flex justify-between gap-3 text-xs">
      <span className="shrink-0 text-slate-400 dark:text-gray-500">{label}</span>
      <span className="min-w-0 break-words text-right font-medium text-slate-700 dark:text-gray-300">{children}</span>
    </div>
  );
}
