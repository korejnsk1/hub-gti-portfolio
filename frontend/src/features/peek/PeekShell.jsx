import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Check, ChevronDown, ChevronUp, Link2, X } from "lucide-react";
import { Spinner } from "../../components/ui";
import { copyText } from "../../lib/clipboard";
import { usePeek } from "./PeekContext";

// Moldura comum do painel: cabeçalho com navegação (anterior/próximo), fechar, e o rodapé de
// ações. O conteúdo de cada tipo (chamado, OS) entra como filhos.

export function PeekSection({ title, children }) {
  return (
    <section className="space-y-1.5 border-t border-slate-100 pt-3 dark:border-gray-800">
      <h3 className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-gray-500">{title}</h3>
      {children}
    </section>
  );
}

function CopyLink({ href }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => { await copyText(new URL(href, window.location.origin).toString()); setDone(true); setTimeout(() => setDone(false), 1500); }}
      title="Copiar link da página completa"
      aria-label="Copiar link"
      className="btn-secondary px-2.5 py-1.5"
    >
      {done ? <Check size={14} className="text-emerald-500" /> : <Link2 size={14} />}
    </button>
  );
}

export default function PeekShell({ eyebrow, title, subtitle, fullHref, loading, error, actions, children }) {
  const { close, step } = usePeek();

  // Esc fecha; ↑/↓ ou k/j vão ao item vizinho (ignorado enquanto se digita)
  useEffect(() => {
    const onKey = (e) => {
      const el = e.target;
      const typing = el?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el?.tagName);
      if (e.key === "Escape") { close(); return; }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowDown" || e.key === "j") { e.preventDefault(); step(1); }
      if (e.key === "ArrowUp" || e.key === "k") { e.preventDefault(); step(-1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, step]);

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-start gap-2 border-b border-slate-200 p-4 dark:border-gray-800">
        <div className="min-w-0 flex-1">
          {eyebrow && <p className="font-mono text-[11px] text-slate-400 dark:text-gray-500">{eyebrow}</p>}
          <h2 className="mt-0.5 text-base font-semibold leading-snug text-slate-900 dark:text-gray-100">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button type="button" onClick={() => step(-1)} title="Anterior (↑ ou k)" aria-label="Item anterior" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-gray-800"><ChevronUp size={16} /></button>
          <button type="button" onClick={() => step(1)} title="Próximo (↓ ou j)" aria-label="Próximo item" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-gray-800"><ChevronDown size={16} /></button>
          <button type="button" onClick={close} title="Fechar (Esc)" aria-label="Fechar painel" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-gray-800"><X size={16} /></button>
        </div>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {loading && <div className="flex justify-center py-10"><Spinner /></div>}
        {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300">{error}</p>}
        {!loading && !error && children}
      </div>

      <footer className="space-y-2 border-t border-slate-200 p-3 dark:border-gray-800">
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          <span className="ml-auto"><CopyLink href={fullHref} /></span>
        </div>
        <Link
          to={fullHref}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-700 dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-white"
        >
          Abrir completo <ArrowUpRight size={16} />
        </Link>
      </footer>
    </div>
  );
}
