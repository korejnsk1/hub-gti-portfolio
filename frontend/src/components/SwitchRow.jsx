export default function SwitchRow({ title, description, checked, onChange, warning }) {
  return (
    <div className="space-y-2">
      <label className="flex items-center justify-between gap-4 cursor-pointer">
        <div>
          <p className="text-sm font-medium text-slate-700 dark:text-gray-200">{title}</p>
          <p className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">{description}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={title}
          onClick={() => onChange(!checked)}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
            checked ? "bg-brand-600" : "bg-slate-200 dark:bg-gray-700"
          }`}
        >
          <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-6" : "translate-x-1"
          }`} />
        </button>
      </label>
      {warning && (
        <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
          {warning}
        </p>
      )}
    </div>
  );
}
