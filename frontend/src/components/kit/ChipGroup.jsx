import Chip from "./Chip";

// Grupo de chips de escolha única (ex.: período do histórico, subfiltros da lista).

export default function ChipGroup({ label, options, value, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {label && <span className="mr-1 text-xs text-slate-500 dark:text-gray-500">{label}</span>}
      {options.map((o) => (
        <Chip key={o.key} active={value === o.key} count={o.count} onClick={() => onChange(o.key)}>{o.label}</Chip>
      ))}
    </div>
  );
}
