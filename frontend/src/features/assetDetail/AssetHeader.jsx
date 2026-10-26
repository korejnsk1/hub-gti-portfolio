import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ChevronRight, ClipboardList, Edit2, Flag, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import Popover from "../../components/kit/Popover";
import { NAV_STORAGE_KEY, STATUS_LABEL, STATUS_STYLE } from "./constants";

// Cabeçalho do ativo, fixo ao rolar: onde ele fica no catálogo (cada nível leva de volta ao
// Parqueamento já naquela posição), tombo, nome, situação, flags das OS em andamento e as ações.

export default function AssetHeader({ asset, canCreateOs, editing, isAdmin, on }) {
  const nav = useNavigate();
  const sub = asset.subcategory;
  const cat = sub?.category ?? null;
  const dept = cat?.department ?? null;

  function goTo(d, c, s) {
    sessionStorage.setItem(NAV_STORAGE_KEY, JSON.stringify({ dept: d, cat: c, sub: s }));
    nav("/painel/ativos");
  }
  const crumb = "transition hover:text-brand-600 hover:underline dark:hover:text-brand-400";

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-gray-800 dark:bg-gray-900/95">
      <div className="mx-auto max-w-[81.25rem] space-y-1.5 px-4 py-3 md:px-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Link to="/painel/ativos" className="flex items-center gap-1.5 text-sm text-slate-500 transition hover:text-slate-800 dark:text-gray-400 dark:hover:text-gray-100"><ArrowLeft size={14} /> Parqueamento</Link>
          <span className="font-mono text-sm text-slate-500 dark:text-gray-400">{asset.tombo ?? "—"}</span>
          <h1 className="min-w-0 truncate text-base font-semibold text-slate-900 dark:text-gray-100">{asset.hostname}</h1>
          <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[asset.status]}`}>{STATUS_LABEL[asset.status]}</span>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <button type="button" onClick={on.allocate} className="btn-primary px-3.5 py-2 text-sm"><Plus size={14} /> Registrar Movimentação</button>
            {canCreateOs && <button type="button" onClick={on.createOs} className="btn-secondary px-3.5 py-2 text-sm"><ClipboardList size={14} /> Nova OS</button>}
            {!editing && <button type="button" onClick={on.edit} className="btn-secondary px-3.5 py-2 text-sm"><Edit2 size={14} /> Editar</button>}
            {isAdmin && (
              <Popover align="right" width="w-48" trigger={({ toggle }) => (
                <button type="button" onClick={toggle} aria-label="Mais ações" title="Mais ações" className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"><MoreHorizontal size={16} /></button>
              )}>
                {({ close }) => (
                  <div className="-m-2">
                    <button type="button" onClick={() => { close(); on.remove(); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-red-600 transition hover:bg-slate-100 dark:text-red-400 dark:hover:bg-gray-700"><Trash2 size={14} /> Excluir ativo</button>
                  </div>
                )}
              </Popover>
            )}
          </div>
        </div>

        {sub && (
          <nav aria-label="Caminho no catálogo" className="flex items-center gap-0.5 text-xs text-slate-400 dark:text-gray-500">
            {dept && <button type="button" onClick={() => goTo(dept, null, null)} className={crumb}>{dept.name}</button>}
            {dept && cat && <ChevronRight size={10} className="shrink-0" />}
            {cat && <button type="button" onClick={() => goTo(dept, cat, null)} className={crumb}>{cat.name}</button>}
            {cat && <ChevronRight size={10} className="shrink-0" />}
            <button type="button" onClick={() => goTo(dept, cat, sub)} className={crumb}>{sub.name}</button>
          </nav>
        )}

        {asset.flags?.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {asset.flags.map((f) => (
              <Link key={f.id} to={`/painel/os/${f.workOrderId}`} title={`Flag da OS ${f.osNumber}`} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition hover:brightness-95" style={{ backgroundColor: `${f.color ?? "#f59e0b"}1f`, color: f.color ?? "#f59e0b", boxShadow: `inset 0 0 0 1px ${f.color ?? "#f59e0b"}55` }}>
                <Flag size={10} className="shrink-0" /> {f.label}
              </Link>
            ))}
          </div>
        )}
      </div>
    </header>
  );
}
