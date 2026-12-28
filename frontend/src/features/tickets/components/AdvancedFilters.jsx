import { SLA_FILTERS } from "../../sla/slaText";
import { PRIORITY_OPTIONS } from "../constants";

// Conteúdo do painel "Filtros": os filtros que não cabem como atalho na barra.
// Recebe as opções (listas de referência) e o estado/atualizadores de cada filtro.

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-micro font-medium uppercase tracking-wide text-slate-400 dark:text-gray-500">{label}</span>
      {children}
    </label>
  );
}

export default function AdvancedFilters({ options, filters, setters, onClear, canClear }) {
  const sel = "field-input field-sm text-sm";
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Categoria">
          <select className={sel} value={filters.categoryFilter} onChange={(e) => setters.setCategoryFilter(e.target.value)}>
            <option value="">Todas</option>
            {options.categories.map((c) => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Prioridade">
          <select className={sel} value={filters.priorityFilter} onChange={(e) => setters.setPriorityFilter(e.target.value)}>
            <option value="">Todas</option>
            {PRIORITY_OPTIONS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </Field>
        <Field label="Setor">
          <select className={sel} value={filters.deptFilter} onChange={(e) => setters.setDeptFilter(e.target.value)}>
            <option value="">Todos</option>
            {options.departments.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
          </select>
        </Field>
        <Field label="Flag (pausa)">
          <select className={sel} value={filters.flagFilter} onChange={(e) => setters.setFlagFilter(e.target.value)} aria-label="Filtrar por flag">
            <option value="">Todas</option>
            <option value="any">Qualquer pausa</option>
            {(options.flags ?? []).map((o) => <option key={o.key} value={o.key}>{o.filterLabel ?? o.label}</option>)}
          </select>
        </Field>
        <Field label="Núcleo">
          <select className={sel} value={filters.unitFilter} onChange={(e) => setters.setUnitFilter(e.target.value)}>
            <option value="">Todos</option>
            {options.units.map((u) => <option key={u.id} value={String(u.id)}>{u.name}</option>)}
          </select>
        </Field>
        {options.sla && (
          <Field label="SLA">
            <select className={sel} value={filters.slaFilter} onChange={(e) => setters.setSlaFilter(e.target.value)} aria-label="Filtrar por SLA">
              <option value="">Todos</option>
              {SLA_FILTERS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select>
          </Field>
        )}
        <div className={options.sla ? "" : "col-span-2"}>
          <Field label="Técnico">
            <select className={sel} value={filters.techFilter} onChange={(e) => setters.setTechFilter(e.target.value)}>
              <option value="">Todos</option>
              {options.technicians.map((t) => <option key={t.id} value={String(t.id)}>{t.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Aberto a partir de">
          <input type="date" className={sel} value={filters.dateFrom} max={filters.dateTo || undefined} onChange={(e) => setters.setDateFrom(e.target.value)} />
        </Field>
        <Field label="Aberto até">
          <input type="date" className={sel} value={filters.dateTo} min={filters.dateFrom || undefined} onChange={(e) => setters.setDateTo(e.target.value)} />
        </Field>
      </div>
      {canClear && (
        <button type="button" onClick={onClear} className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">
          Limpar todos os filtros
        </button>
      )}
    </div>
  );
}
