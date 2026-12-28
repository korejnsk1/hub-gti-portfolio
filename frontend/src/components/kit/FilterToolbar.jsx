import { Search, X, SlidersHorizontal } from "lucide-react";
import Chip from "./Chip";
import Popover from "./Popover";
import AvatarFilter from "./AvatarFilter";

// Barra de ferramentas única das telas de quadro/lista (chamados, OS) (no lugar do painel de filtros em
// várias linhas): busca, técnicos em avatares, atalhos, "Filtros" e um espaço à direita
// para ações. Filtros ativos que não aparecem na barra viram chips removíveis abaixo.

export default function FilterToolbar({
  search, onSearch, searchPlaceholder = "Buscar",
  avatars, techFilter, onTechFilter,
  quickChips,            // [{ key, label, icon, active, onClick, title, count? }]
  filtersContent,        // conteúdo do painel "Filtros" (ReactNode ou função com { close })
  filtersCount,          // quantos filtros do painel estão ligados
  activeSummary,         // [{ key, label, onClear }]
  afterFilters,          // ReactNode logo depois de "Filtros" (ex.: atalho "Em trabalho")
  right,                 // ReactNode: núcleo, atualizar, exportar…
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full min-w-[200px] sm:w-64">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="field-input field-sm rounded-full pl-8 pr-8 text-sm"
          />
          {search && (
            <button type="button" onClick={() => onSearch("")} aria-label="Limpar busca" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500">
              <X size={14} />
            </button>
          )}
        </div>

        <AvatarFilter avatars={avatars} value={techFilter} onChange={onTechFilter} label="Filtrar por técnico" />

        {quickChips.map((c) => (
          <Chip key={c.key} active={c.active} onClick={c.onClick} icon={c.icon} count={c.count} title={c.title}>{c.label}</Chip>
        ))}

        <Popover
          width="w-[22rem]"
          trigger={({ open, toggle }) => (
            <Chip active={open || filtersCount > 0} onClick={toggle} icon={SlidersHorizontal} count={filtersCount}>Filtros</Chip>
          )}
        >
          {filtersContent}
        </Popover>

        {afterFilters}

        {/* Filtros ligados ficam na mesma linha, logo após "Filtros": não empurram a página para baixo */}
        {activeSummary.map((a) => (
          <span key={a.key} className="inline-flex items-center gap-1 rounded-full bg-slate-200/70 py-1 pl-2.5 pr-1.5 text-xs text-slate-700 dark:bg-gray-800 dark:text-gray-300">
            {a.label}
            <button type="button" onClick={a.onClear} aria-label={`Remover filtro ${a.label}`} className="rounded-full p-0.5 hover:bg-slate-300 dark:hover:bg-gray-700">
              <X size={12} />
            </button>
          </span>
        ))}

        {right && <div className="ml-auto flex flex-wrap items-center gap-2">{right}</div>}
      </div>
    </div>
  );
}
