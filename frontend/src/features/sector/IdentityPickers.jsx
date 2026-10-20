import { Check } from "lucide-react";
import { SECTOR_COLORS, SECTOR_ICONS, sectorIcon } from "./sectorIcons";

// Escolha de ícone e cor do módulo (criação em Configurações > Módulos e aba Geral do módulo)

export function IconPicker({ value, color, onChange, disabled }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Ícone do módulo">
      {Object.entries(SECTOR_ICONS).map(([name, Icon]) => {
        const on = value === name;
        return (
          <button
            key={name} type="button" role="radio" aria-checked={on} aria-label={name} title={name} disabled={disabled}
            onClick={() => onChange(name)}
            className={`flex h-9 w-9 items-center justify-center rounded-lg border transition disabled:opacity-50 ${
              on ? "border-transparent text-white" : "border-slate-200 text-slate-500 hover:border-slate-300 dark:border-gray-700 dark:text-gray-400"
            }`}
            style={on ? { backgroundColor: color } : undefined}
          >
            <Icon size={16} />
          </button>
        );
      })}
    </div>
  );
}

export function ColorPicker({ value, onChange, disabled }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Cor do módulo">
      {SECTOR_COLORS.map((c) => (
        <button
          key={c} type="button" role="radio" aria-checked={value === c} aria-label={c} disabled={disabled}
          onClick={() => onChange(c)}
          className="flex h-7 w-7 items-center justify-center rounded-full ring-offset-2 transition disabled:opacity-50 dark:ring-offset-gray-900"
          style={{ backgroundColor: c, boxShadow: value === c ? `0 0 0 2px ${c}` : undefined }}
        >
          {value === c && <Check size={13} className="text-white" />}
        </button>
      ))}
    </div>
  );
}

// Selo do módulo: ícone sobre a cor dele
export function SectorBadge({ icon, color, size = 40 }) {
  const Icon = sectorIcon(icon);
  return (
    <span className="flex shrink-0 items-center justify-center rounded-xl text-white" style={{ backgroundColor: color, width: size, height: size }}>
      <Icon size={Math.round(size * 0.48)} />
    </span>
  );
}
