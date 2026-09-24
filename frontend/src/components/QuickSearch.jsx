import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { STATUS_LABEL } from "../lib/statuses";
import UserInfoModal, { ROLE_LABEL } from "./UserInfoModal";
import { Search, X, User as UserIcon } from "lucide-react";

// Filtros digitados no próprio campo (ex: "cpf:11144477735"). Com algum filtro ativo a busca
// deixa de procurar chamados e passa a procurar pessoas.
const FILTERS = [
  { key: "cpf",       label: "CPF",       param: "cpf",       min: 3, unit: "dígitos",    clean: (v) => v.replace(/\D/g, "") },
  { key: "numero",    label: "Telefone",  param: "telefone",  min: 4, unit: "dígitos",    clean: (v) => v.replace(/\D/g, "") },
  { key: "matricula", label: "Matrícula", param: "matricula", min: 2, unit: "caracteres", clean: (v) => v.replace(/[^0-9A-Za-z]/g, "") },
];
const FILTER_BY_KEY = Object.fromEntries(FILTERS.map((f) => [f.key, f]));

// Separa o texto em filtros reconhecidos ("chave:valor") e palavras livres, guardando onde cada
// filtro começa e termina. Telefone costuma ser digitado com espaços ("92 99111 2233"), então o
// valor de numero: absorve os pedaços seguintes que parecem telefone.
function parse(text) {
  const words = [...text.matchAll(/\S+/g)];
  const filters = [];
  const free = [];
  for (let i = 0; i < words.length; i++) {
    const m = /^([a-z]+):(.*)$/i.exec(words[i][0]);
    const filter = m && FILTER_BY_KEY[m[1].toLowerCase()];
    if (!filter) { free.push(words[i][0]); continue; }
    const start = words[i].index;
    let value = m[2];
    if (filter.key === "numero") {
      while (i + 1 < words.length && /^[\d()+\-.]+$/.test(words[i + 1][0])) value += ` ${words[++i][0]}`;
    }
    filters.push({ key: filter.key, value, start, end: words[i].index + words[i][0].length });
  }
  return { filters, free: free.join(" ") };
}

// Último filtro do texto, quando ele fecha o texto (com no máximo um espaço depois)
function trailingFilter(text) {
  const { filters } = parse(text);
  const last = filters[filters.length - 1];
  if (!last?.value) return null;
  const tail = text.slice(last.end);
  return /^\s?$/.test(tail) ? { ...last, spaced: tail.length === 1 } : null;
}

export default function QuickSearch({ onClose }) {
  const [chips, setChips]       = useState([]); // [{ key, value }]
  const [text, setText]         = useState("");
  const [tickets, setTickets]   = useState([]);
  const [people, setPeople]     = useState([]);
  const [loading, setLoading]   = useState(false);
  const [hint, setHint]         = useState("");
  const [userModalId, setUserModalId] = useState(null);
  const inputRef = useRef(null);

  const parsed = parse(text);
  const active = {};
  for (const f of [...chips, ...parsed.filters]) if (f.value) active[f.key] = f.value;
  const activeKey  = JSON.stringify(active);
  const hasFilters = Object.keys(active).length > 0;
  const freeText   = parsed.free.trim();

  const currentWord = /\S*$/.exec(text)[0].toLowerCase();
  const suggestions = currentWord && !currentWord.includes(":")
    ? FILTERS.filter((f) => f.key.startsWith(currentWord))
    : [];

  useEffect(() => {
    setHint("");
    if (hasFilters) {
      const params = {};
      for (const [key, value] of Object.entries(active)) {
        const filter = FILTER_BY_KEY[key];
        const clean = filter.clean(value);
        if (clean.length < filter.min) {
          setPeople([]);
          setLoading(false);
          setHint(`Digite pelo menos ${filter.min} ${filter.unit} em ${filter.key}:`);
          return;
        }
        params[filter.param] = clean;
      }
      if (freeText) params.q = freeText;
      setLoading(true);
      const t = setTimeout(async () => {
        try {
          const r = await api.get("/users/lookup", { params });
          setPeople(r.data);
        } catch (e) {
          setPeople([]);
          setHint(e.response?.data?.error || "Erro ao buscar pessoas");
        } finally {
          setLoading(false);
        }
      }, 300);
      return () => clearTimeout(t);
    }

    if (freeText.length < 2) { setTickets([]); setLoading(false); return; }
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const r = await api.get("/tickets", { params: { search: freeText, limit: 8 } });
        setTickets(r.data.tickets || []);
      } catch {
        setTickets([]);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [activeKey, freeText, hasFilters]);

  // Um valor por filtro: repetir "cpf:" substitui a etiqueta anterior
  function addChip(key, value) {
    setChips((prev) => [...prev.filter((c) => c.key !== key.toLowerCase()), { key: key.toLowerCase(), value }]);
  }

  // Espaço depois de um filtro completo vira etiqueta — exceto numero:, em que o espaço pode
  // ser parte do telefone; ele vira etiqueta com Enter
  function handleChange(value) {
    const t = trailingFilter(value);
    if (t?.spaced && t.key !== "numero") {
      addChip(t.key, t.value);
      setText(value.slice(0, t.start));
      return;
    }
    setText(value);
  }

  function applySuggestion(filter) {
    setText(`${text.slice(0, text.length - currentWord.length)}${filter.key}:`);
    inputRef.current?.focus();
  }

  function insertFilter(filter) {
    const base = text && !/\s$/.test(text) ? `${text} ` : text;
    setText(`${base}${filter.key}:`);
    inputRef.current?.focus();
  }

  function handleKeyDown(e) {
    if (e.key === "Escape") { onClose(); return; }
    if ((e.key === "Tab" || e.key === "Enter") && suggestions.length > 0) {
      e.preventDefault();
      applySuggestion(suggestions[0]);
      return;
    }
    if (e.key === "Enter") {
      const t = trailingFilter(text);
      if (t) {
        e.preventDefault();
        addChip(t.key, t.value.trim());
        setText(text.slice(0, t.start));
      }
      return;
    }
    if (e.key === "Backspace" && text === "" && chips.length > 0) {
      e.preventDefault();
      setChips((prev) => prev.slice(0, -1));
    }
  }

  function clearAll() {
    setChips([]);
    setText("");
    inputRef.current?.focus();
  }

  const filterHelp = (
    <div className="rounded-xl bg-slate-50 dark:bg-gray-800/60 px-3 py-2.5">
      <p className="mb-2 text-xs font-medium text-slate-500 dark:text-gray-400">Buscar pessoas por</p>
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => insertFilter(f)}
            className="rounded-md bg-white dark:bg-gray-900 px-2 py-1 text-xs ring-1 ring-slate-200 dark:ring-gray-700 hover:ring-brand-300 dark:hover:ring-brand-700 transition"
          >
            <span className="font-mono font-semibold text-brand-600 dark:text-brand-400">{f.key}:</span>{" "}
            <span className="text-slate-500 dark:text-gray-400">{f.label}</span>
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-24 px-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-xl bg-white dark:bg-gray-900 rounded-2xl border border-slate-200 dark:border-gray-700 shadow-2xl overflow-hidden">
        <div className="flex items-start gap-3 px-4 py-3 border-b border-slate-100 dark:border-gray-800" onClick={() => inputRef.current?.focus()}>
          <Search size={18} className="mt-0.5 text-slate-400 dark:text-gray-500 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {chips.map((c) => (
              <span
                key={c.key}
                className="inline-flex items-center gap-1 rounded-md bg-brand-50 dark:bg-brand-900/30 px-1.5 py-0.5 text-xs text-brand-700 dark:text-brand-300 ring-1 ring-brand-200 dark:ring-brand-800"
              >
                <span className="font-semibold">{c.key}:</span>
                <span className="font-mono">{c.value}</span>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setChips((prev) => prev.filter((x) => x.key !== c.key)); inputRef.current?.focus(); }}
                  aria-label={`Remover filtro ${c.key}`}
                  className="text-brand-400 hover:text-brand-700 dark:hover:text-brand-200"
                >
                  <X size={11} />
                </button>
              </span>
            ))}
            <input
              ref={inputRef}
              autoFocus
              value={text}
              onChange={(e) => handleChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={chips.length ? "Outro filtro ou parte do nome..." : "Número, solicitante, setor — ou cpf:, numero:, matricula:"}
              className="min-w-[10rem] flex-1 bg-transparent text-sm text-slate-700 dark:text-gray-200 placeholder-slate-400 dark:placeholder-gray-500 outline-none"
            />
          </div>
          {text || chips.length ? (
            <button type="button" onClick={clearAll} aria-label="Limpar busca" className="mt-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-gray-300"><X size={15} /></button>
          ) : (
            <kbd className="hidden sm:inline text-[10px] text-slate-400 dark:text-gray-500 border border-slate-200 dark:border-gray-700 rounded px-1.5 py-0.5 font-mono">Esc</kbd>
          )}
        </div>

        {suggestions.length > 0 && (
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-gray-800 px-4 py-2 text-xs">
            <span className="text-slate-400 dark:text-gray-500">Filtrar por</span>
            {suggestions.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => applySuggestion(f)}
                className="rounded-md bg-slate-100 dark:bg-gray-800 px-1.5 py-0.5 font-mono text-slate-600 dark:text-gray-300 hover:bg-brand-50 dark:hover:bg-brand-900/30"
              >
                {f.key}:
              </button>
            ))}
            <span className="ml-auto text-slate-400 dark:text-gray-500">
              <kbd className="rounded border border-slate-200 dark:border-gray-700 px-1 font-mono">Tab</kbd> completa
            </span>
          </div>
        )}

        <div className="max-h-80 overflow-y-auto">
          {hasFilters ? (
            hint ? (
              <div className="px-4 py-4 text-sm text-slate-400 dark:text-gray-500 text-center">{hint}</div>
            ) : loading ? (
              <div className="px-4 py-4 text-sm text-slate-400 dark:text-gray-500 text-center">Buscando pessoas...</div>
            ) : people.length === 0 ? (
              <div className="px-4 py-4 text-sm text-slate-400 dark:text-gray-500 text-center">Nenhuma pessoa encontrada</div>
            ) : (
              <ul className="py-1">
                <li className="px-4 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-gray-500">Pessoas</li>
                {people.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => setUserModalId(p.id)}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-gray-800 transition"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-100 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400">
                        <UserIcon size={15} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 text-sm text-slate-700 dark:text-gray-200">
                          <span className="truncate font-medium">{p.name}</span>
                          {!p.active && (
                            <span className="shrink-0 rounded-full bg-red-100 dark:bg-red-900/30 px-1.5 py-0.5 text-[10px] font-semibold text-red-600 dark:text-red-400">Inativo</span>
                          )}
                        </span>
                        <span className="block truncate font-mono text-[11px] text-slate-400 dark:text-gray-500">
                          CPF {p.cpf}{p.telefone ? ` · ${p.telefone}` : ""}{p.matricula ? ` · Mat. ${p.matricula}` : ""}
                        </span>
                      </span>
                      <span className="max-w-[40%] shrink-0 truncate text-right text-[11px] text-slate-400 dark:text-gray-500">
                        {ROLE_LABEL[p.role] || p.role}{p.department ? ` · ${p.department.name}` : ""}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : freeText.length >= 2 ? (
            loading ? (
              <div className="px-4 py-4 text-sm text-slate-400 dark:text-gray-500 text-center">Buscando...</div>
            ) : tickets.length === 0 ? (
              <div className="px-4 py-4 text-sm text-slate-400 dark:text-gray-500 text-center">Nenhum chamado encontrado</div>
            ) : (
              <ul className="py-1">
                {tickets.map((t) => (
                  <li key={t.id}>
                    <Link to={`/painel/chamado/${t.id}`} onClick={onClose}
                      className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-gray-800 transition">
                      <span className="font-mono text-[11px] text-slate-400 dark:text-gray-500 shrink-0 w-28">#{t.ticketNumber}</span>
                      <span className="flex-1 text-sm text-slate-700 dark:text-gray-200 truncate">
                        {t.requesterName || "—"}
                        {t.department && <span className="text-slate-400 dark:text-gray-500"> · {t.department}</span>}
                      </span>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                        t.status === "COMPLETED" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400" :
                        t.status === "CANCELADO" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" :
                        "bg-brand-100 text-brand-700 dark:bg-brand-900/30 dark:text-brand-400"
                      }`}>{STATUS_LABEL[t.status] || t.status}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <div className="space-y-3 px-4 py-4">
              <p className="text-center text-xs text-slate-400 dark:text-gray-500">Digite pelo menos 2 caracteres para buscar chamados</p>
              {filterHelp}
            </div>
          )}
        </div>
      </div>

      {userModalId && <UserInfoModal userId={userModalId} onClose={() => setUserModalId(null)} />}
    </div>
  );
}
