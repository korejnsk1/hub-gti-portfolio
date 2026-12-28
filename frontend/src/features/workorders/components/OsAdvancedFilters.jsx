import { ArrowDown, ArrowUp } from "lucide-react";
import { SORT_FIELDS } from "../constants";

// Conteúdo do painel "Filtros" da página de OS: tipo, flag, núcleo, data de criação, técnico e ordenação.

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-micro font-medium uppercase tracking-wide text-slate-400 dark:text-gray-500">{label}</span>
      {children}
    </label>
  );
}

export default function OsAdvancedFilters({ options, filters, setters, onClear, canClear }) {
  const sel = "field-input field-sm text-sm";
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <Field label="Tipo de OS">
            <select className={sel} value={filters.tipoFilter} onChange={(e) => setters.setTipoFilter(e.target.value)}>
              <option value="">Todos</option>
              {options.types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
        </div>
        <div className="col-span-2">
          <Field label="Flag">
            <select className={sel} value={filters.flagFilter ?? ""} onChange={(e) => setters.setFlagFilter(e.target.value)} aria-label="Filtrar por flag">
              <option value="">Todas</option>
              <option value="any">Com alguma flag</option>
              <option value="none">Sem flag</option>
              {(options.flagTypes ?? []).map((t) => <option key={t.id} value={String(t.id)}>{t.label}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Núcleo">
          <select className={sel} value={filters.unitFilter} onChange={(e) => setters.setUnitFilter(e.target.value)}>
            <option value="">Todos</option>
            {options.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </Field>
        <Field label="Criada em">
          <input type="date" className={sel} value={filters.dateFilter} onChange={(e) => setters.setDateFilter(e.target.value)} />
        </Field>
        <div className="col-span-2">
          <Field label="Técnico">
            <select className={sel} value={filters.techFilter} onChange={(e) => setters.setTechFilter(e.target.value)}>
              <option value="">Todos</option>
              {options.technicians.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
        </div>
        <div className="col-span-2">
          <Field label="Ordenar por">
            <div className="flex gap-2">
              <select className={sel} value={filters.sortField} onChange={(e) => setters.setSortField(e.target.value)}>
                {SORT_FIELDS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
              </select>
              <button
                type="button"
                onClick={() => setters.setSortDir(filters.sortDir === "asc" ? "desc" : "asc")}
                title={filters.sortDir === "asc" ? "Crescente" : "Decrescente"}
                className="field-input field-sm w-auto px-3 text-slate-500 transition hover:text-brand-600 dark:text-gray-400"
              >
                {filters.sortDir === "asc" ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
              </button>
            </div>
          </Field>
        </div>
      </div>
      {canClear && (
        <button type="button" onClick={onClear} className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">
          Limpar todos os filtros
        </button>
      )}
    </div>
  );
}
