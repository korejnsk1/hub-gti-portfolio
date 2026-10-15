import { Bell, Check } from "lucide-react";

// Conteúdo do painel "Filtros" do calendário: o que aparece (lembretes e cada tipo de OS, com a
// cor usada nas barras — a própria legenda) e, para a equipe, as OS de um técnico específico.

function Toggle({ checked, onChange, children }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm text-slate-700 transition hover:bg-slate-100 dark:text-gray-200 dark:hover:bg-gray-700"
    >
      <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded ${checked ? "bg-brand-600 text-white" : "border border-slate-300 dark:border-gray-600"}`}>
        {checked && <Check size={12} strokeWidth={3} />}
      </span>
      {children}
    </button>
  );
}

export default function CalendarFilters({ cal, isFullStaff, technicians }) {
  const { filters, setFilters, legend } = cal;
  const toggleType = (id, on) => setFilters((f) => ({ ...f, hiddenTypes: on ? f.hiddenTypes.filter((x) => x !== id) : [...f.hiddenTypes, id] }));
  const dirty = !filters.showReminders || filters.hiddenTypes.length > 0 || !!filters.techId;

  return (
    <div className="-m-2 space-y-3">
      <div>
        <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-gray-500">Mostrar</p>
        <Toggle checked={filters.showReminders} onChange={(v) => setFilters((f) => ({ ...f, showReminders: v }))}>
          <Bell size={13} className="shrink-0 text-slate-400" /> Lembretes
        </Toggle>
        {isFullStaff && legend.map((t) => (
          <Toggle key={t.id} checked={!filters.hiddenTypes.includes(t.id)} onChange={(v) => toggleType(t.id, v)}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: t.color }} /> <span className="truncate">{t.name}</span>
          </Toggle>
        ))}
        {isFullStaff && legend.length === 0 && <p className="px-2 py-1 text-xs text-slate-400 dark:text-gray-500">Nenhuma OS com data neste período.</p>}
      </div>

      {isFullStaff && (
        <div className="px-2">
          <label className="field-label" htmlFor="cal-tech">Técnico da OS</label>
          <select id="cal-tech" className="field-input py-1.5 text-sm" value={filters.techId} onChange={(e) => setFilters((f) => ({ ...f, techId: e.target.value }))}>
            <option value="">Todos</option>
            {technicians.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
      )}

      {dirty && (
        <div className="px-2">
          <button type="button" onClick={() => setFilters({ showReminders: true, hiddenTypes: [], techId: "" })} className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">Mostrar tudo</button>
        </div>
      )}
    </div>
  );
}
