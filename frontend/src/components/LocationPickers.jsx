import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { Spinner } from "./ui";
import { X } from "lucide-react";

// Picker de "Setor" do ativo — busca entre os Departamentos já cadastrados (mesma lista usada
// em chamados/usuários), pra evitar texto livre divergente do cadastro real.
export function SetorPicker({ label = "Setor", value, onChange, placeholder = "Buscar setor..." }) {
  const [departments, setDepartments] = useState([]);
  const [query, setQuery]             = useState("");
  const [open, setOpen]               = useState(false);

  useEffect(() => { api.get("/departments").then((res) => setDepartments(res.data)).catch(() => {}); }, []);

  const filtered = query.trim()
    ? departments.filter((d) => d.name.toLowerCase().includes(query.trim().toLowerCase()))
    : departments;

  return (
    <div>
      <label className="field-label">{label}</label>
      {value ? (
        <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2">
          <span className="text-sm font-medium text-slate-800 dark:text-gray-100">{value}</span>
          <button type="button" onClick={() => onChange("")} className="text-slate-400 hover:text-red-500 transition">
            <X size={14} />
          </button>
        </div>
      ) : (
        <div className="relative">
          <input
            type="text"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            placeholder={placeholder}
            className="field-input text-sm"
          />
          {open && filtered.length > 0 && (
            <div className="absolute z-20 left-0 right-0 top-full mt-1 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg max-h-48 overflow-y-auto">
              {filtered.map((d) => (
                <button
                  type="button"
                  key={d.id}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => { onChange(d.name); setQuery(""); setOpen(false); }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 transition text-sm text-slate-700 dark:text-gray-300"
                >
                  {d.name}
                </button>
              ))}
            </div>
          )}
          {open && query.trim() && filtered.length === 0 && (
            <p className="mt-1.5 text-xs text-slate-400 dark:text-gray-500">Nenhum setor encontrado.</p>
          )}
        </div>
      )}
    </div>
  );
}

// Picker de "Responsável" do ativo — busca entre os usuários cadastrados (mesmo endpoint
// usado no destinatário/autorizador de OS), pra evitar nomes digitados divergentes do cadastro.
export function ResponsavelPicker({ label = "Responsável", value, onChange, placeholder = "Buscar usuário por nome..." }) {
  const [search, setSearch]   = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!search.trim()) { setResults([]); setLoading(false); return; }
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/users/search", { params: { q: search, limit: 10 } });
        setResults(res.data);
      } catch {} finally { setLoading(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  return (
    <div>
      <label className="field-label">{label}</label>
      {value ? (
        <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2">
          <span className="text-sm font-medium text-slate-800 dark:text-gray-100">{value}</span>
          <button type="button" onClick={() => onChange("")} className="text-slate-400 hover:text-red-500 transition">
            <X size={14} />
          </button>
        </div>
      ) : (
        <div className="relative">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={placeholder}
            className="field-input pr-8 text-sm"
          />
          {loading && (
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
              <Spinner className="h-4 w-4" />
            </div>
          )}
          {results.length > 0 && (
            <div className="absolute z-20 left-0 right-0 top-full mt-1 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg max-h-48 overflow-y-auto">
              {results.map((u) => (
                <button
                  type="button"
                  key={u.id}
                  onClick={() => { onChange(u.name); setSearch(""); setResults([]); }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 transition text-sm text-slate-700 dark:text-gray-300"
                >
                  {u.name}
                </button>
              ))}
            </div>
          )}
          {!loading && search.trim() && results.length === 0 && (
            <p className="mt-1.5 text-xs text-slate-400 dark:text-gray-500">Nenhum usuário encontrado.</p>
          )}
        </div>
      )}
    </div>
  );
}
