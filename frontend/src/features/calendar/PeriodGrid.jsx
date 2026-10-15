import { Bell, Plus } from "lucide-react";
import { WEEKDAY_LABELS, ymd } from "./dates";
import { layoutWeekBars } from "./layout";

// Grade do período (mês ou semana). Cada semana é uma linha com as barras dos eventos por cima;
// clicar num dia o seleciona (o painel ao lado mostra o dia), clicar numa barra abre o evento
// e o “+” que aparece ao passar o mouse no dia (equipe) cria um lembrete naquela data.

const BAR_HEIGHT = 18;
const BAR_ROW_STEP = 22;
const BARS_TOP_OFFSET = 28;

export default function PeriodGrid({ weeks, view, cursor, today, selected, events, onSelectDay, onAddAt, onOpenEvent }) {
  return (
    <div className="card overflow-hidden">
      <div className="grid grid-cols-7 border-b border-slate-100 dark:border-gray-700/60">
        {WEEKDAY_LABELS.map((w) => (
          <div key={w} className="px-2 py-2 text-center text-xs font-medium text-slate-400 dark:text-gray-500">{w}</div>
        ))}
      </div>
      <div className="divide-y divide-slate-100 dark:divide-gray-700/60">
        {weeks.map((week, wi) => {
          const bars = layoutWeekBars(week, events);
          const maxRow = bars.length ? Math.max(...bars.map((b) => b.row)) : -1;
          const minHeight = Math.max(view === "week" ? 360 : 92, BARS_TOP_OFFSET + (maxRow + 1) * BAR_ROW_STEP + 8);

          return (
            <div key={wi} className="relative grid grid-cols-7" style={{ minHeight }}>
              {week.map((day) => {
                const str = ymd(day);
                const inPeriod = view === "week" || day.getMonth() === cursor.getMonth();
                const isToday = str === today;
                const isSelected = str === selected;
                return (
                  <div
                    key={str}
                    className={`group relative transition [&:not(:nth-child(7n))]:border-r border-slate-100 dark:border-gray-700/60 ${
                      isSelected ? "bg-brand-50/70 dark:bg-brand-900/15" : inPeriod ? "hover:bg-slate-50 dark:hover:bg-gray-800/40" : "bg-slate-50/60 hover:bg-slate-100/60 dark:bg-gray-900/40 dark:hover:bg-gray-800/40"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectDay(str)}
                      aria-label={day.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}
                      aria-pressed={isSelected}
                      data-day={str}
                      className="absolute inset-0 flex items-start justify-start p-1.5 text-left"
                    >
                      <span className={`text-xs font-medium ${
                        isToday
                          ? "inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-white"
                          : inPeriod ? "text-slate-600 dark:text-gray-300" : "text-slate-300 dark:text-gray-700"
                      }`}>{day.getDate()}</span>
                    </button>
                    {onAddAt && (
                      <button
                        type="button"
                        onClick={() => onAddAt(str)}
                        title="Novo lembrete neste dia"
                        aria-label={`Novo lembrete em ${day.toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}`}
                        data-add-at={str}
                        className="absolute right-1 top-1 z-10 rounded p-0.5 text-slate-400 opacity-0 transition hover:bg-slate-100 hover:text-brand-600 focus:opacity-100 group-hover:opacity-100 dark:hover:bg-gray-800"
                      >
                        <Plus size={12} />
                      </button>
                    )}
                  </div>
                );
              })}

              <div className="pointer-events-none absolute left-0 right-0" style={{ top: BARS_TOP_OFFSET }}>
                {bars.map(({ ev, startCol, endCol, row, clippedStart, clippedEnd }) => (
                  <button
                    key={`${ev.key}-${wi}`}
                    type="button"
                    onClick={() => onOpenEvent(ev)}
                    title={ev.title}
                    className={`pointer-events-auto absolute flex items-center gap-1 truncate px-1.5 text-left text-[11px] font-medium transition hover:opacity-80 ${clippedStart ? "" : "rounded-l"} ${clippedEnd ? "" : "rounded-r"}`}
                    style={{
                      left: `calc(${(startCol / 7) * 100}% + ${clippedStart ? 0 : 2}px)`,
                      width: `calc(${((endCol - startCol + 1) / 7) * 100}% - ${(clippedStart ? 0 : 2) + (clippedEnd ? 0 : 2)}px)`,
                      top: row * BAR_ROW_STEP,
                      height: BAR_HEIGHT,
                      backgroundColor: `${ev.color}22`,
                      color: ev.color,
                    }}
                  >
                    {ev.kind === "reminder" && <Bell size={9} className="shrink-0" />}
                    <span className="truncate">{ev.title}</span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
