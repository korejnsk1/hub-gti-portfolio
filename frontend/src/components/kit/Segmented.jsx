// Controle segmentado (escolha única entre poucas opções), ex.: núcleos NMT | NIR | NSS | GTI.

export default function Segmented({ options, value, onChange, className = "" }) {
  return (
    <div className={`inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-gray-800 ${className}`} role="tablist">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="tab"
          aria-selected={value === o.key}
          onClick={() => onChange(o.key)}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
            value === o.key
              ? "bg-white text-brand-700 shadow-sm dark:bg-gray-700 dark:text-brand-300"
              : "text-slate-500 hover:text-slate-700 dark:text-gray-400 dark:hover:text-gray-200"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
