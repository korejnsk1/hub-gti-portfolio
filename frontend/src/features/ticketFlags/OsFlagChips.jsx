// Flags abertas de uma OS, coloridas, ao lado do título (quadro, lista, cabeçalho e prévia).
// `max` limita quantas aparecem; o resto vira "+N" com os nomes no título.

export function FlagChip({ flag, size = "sm", children }) {
  const pad = size === "sm" ? "px-1.5 py-px text-[10.5px]" : "px-2.5 py-0.5 text-xs";
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1 rounded-full font-medium ${pad}`}
      style={{ backgroundColor: `${flag.color}1f`, color: flag.color, boxShadow: `inset 0 0 0 1px ${flag.color}55` }}
      title={flag.label}
    >
      <span className="truncate">{flag.label}</span>
      {children}
    </span>
  );
}

export default function OsFlagChips({ flags, max = 3, size = "sm", className = "" }) {
  if (!flags?.length) return null;
  const shown = flags.slice(0, max);
  const rest = flags.slice(max);
  return (
    <span className={`inline-flex min-w-0 flex-wrap items-center gap-1 ${className}`} aria-label="Flags da OS">
      {shown.map((f) => <FlagChip key={f.id} flag={f} size={size} />)}
      {rest.length > 0 && (
        <span className="rounded-full bg-slate-100 px-1.5 py-px text-[10.5px] font-medium text-slate-500 dark:bg-gray-700/60 dark:text-gray-300" title={rest.map((f) => f.label).join(", ")}>+{rest.length}</span>
      )}
    </span>
  );
}
