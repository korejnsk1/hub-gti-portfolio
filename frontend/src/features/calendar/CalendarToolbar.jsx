import { ChevronLeft, ChevronRight, Plus, SlidersHorizontal } from "lucide-react";
import Chip from "../../components/kit/Chip";
import Popover from "../../components/kit/Popover";
import Segmented from "../../components/kit/Segmented";
import CalendarFilters from "./CalendarFilters";

// Barra do calendário: período (anterior/próximo/hoje), modo mês/semana, filtros e novo lembrete.

const VIEWS = [{ key: "month", label: "Mês" }, { key: "week", label: "Semana" }];
const iconBtn = "rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-200/60 dark:text-gray-400 dark:hover:bg-gray-800";

export default function CalendarToolbar({ cal, isFullStaff, technicians, onNewReminder }) {
  const { filters } = cal;
  const filtersCount = (filters.showReminders ? 0 : 1) + filters.hiddenTypes.length + (filters.techId ? 1 : 0);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1">
        <button type="button" onClick={() => cal.step(-1)} title="Anterior (←)" aria-label="Período anterior" className={iconBtn}><ChevronLeft size={17} /></button>
        <button type="button" onClick={() => cal.step(1)} title="Próximo (→)" aria-label="Próximo período" className={iconBtn}><ChevronRight size={17} /></button>
        <button type="button" onClick={cal.goToday} title="Voltar para hoje (T)" className="ml-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700">Hoje</button>
      </div>
      <h2 className="min-w-[10rem] text-sm font-semibold capitalize text-slate-800 dark:text-gray-100" aria-live="polite">{cal.label}</h2>

      <div className="ml-auto flex flex-wrap items-center gap-2">
        <Segmented options={VIEWS} value={cal.view} onChange={cal.setView} />
        <Popover
          width="w-80"
          align="right"
          trigger={({ open, toggle }) => (
            <Chip active={open || filtersCount > 0} onClick={toggle} icon={SlidersHorizontal} count={filtersCount}>Filtros</Chip>
          )}
        >
          <CalendarFilters cal={cal} isFullStaff={isFullStaff} technicians={technicians} />
        </Popover>
        {isFullStaff && (
          <button type="button" onClick={onNewReminder} className="btn-primary gap-1.5 py-1.5 text-sm"><Plus size={15} /> Novo lembrete</button>
        )}
      </div>
    </div>
  );
}

