import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

// Escolha de setor com busca (a lista é grande). Fecha ao clicar fora ou com Esc.

export default function DeptSelect({ id, value, onChange, departments }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef(null);
  const selected = departments.find((d) => d.id === value);
  const filtered = departments.filter((d) => d.name.toLowerCase().includes(query.toLowerCase()));

  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", outside); document.removeEventListener("keydown", esc); };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="field-input flex items-center justify-between text-left"
      >
        <span className={selected ? "" : "text-slate-400 dark:text-gray-500"}>{selected ? selected.name : "Selecione seu setor"}</span>
        <ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-800">
          <div className="border-b border-slate-100 p-2 dark:border-gray-700">
            <input
              autoFocus
              type="text"
              placeholder="Filtrar setor..."
              aria-label="Filtrar setor"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:border-gray-700 dark:bg-gray-900"
            />
          </div>
          <ul role="listbox" className="max-h-48 overflow-y-auto">
            {filtered.length === 0 && <li className="px-4 py-3 text-sm text-slate-400">Nenhum setor encontrado</li>}
            {filtered.map((d) => (
              <li key={d.id} role="option" aria-selected={value === d.id}>
                <button
                  type="button"
                  onClick={() => { onChange(d.id); setOpen(false); setQuery(""); }}
                  className={`w-full px-4 py-2.5 text-left text-sm transition-colors ${
                    value === d.id
                      ? "bg-brand-50 font-medium text-brand-700 dark:bg-brand-900/20 dark:text-brand-400"
                      : "text-slate-700 hover:bg-slate-50 dark:text-gray-300 dark:hover:bg-gray-700"
                  }`}
                >
                  {d.name}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
