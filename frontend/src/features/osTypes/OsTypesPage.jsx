import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowDown, ArrowUp, CalendarDays, ClipboardList, Package, Plus, ShieldCheck } from "lucide-react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import { useToast } from "../../context/ToastContext";
import EmptyState from "../../components/kit/EmptyState";
import TypeEditor from "./TypeEditor";

// Tipos de Ordem de Serviço: a lista à esquerda (na ordem da criação de OS) e o editor do tipo
// escolhido à direita, na própria página. O tipo aberto fica na URL (?tipo=id, ou ?tipo=novo).

function TypeRow({ type: t, index, total, selected, onSelect, onMove }) {
  const n = t.fields?.length ?? 0;
  return (
    <div className="flex items-center gap-1">
      <div className="flex flex-col">
        <button type="button" aria-label={`Subir ${t.name}`} disabled={index === 0} onClick={() => onMove(index, -1)} className="rounded p-0.5 text-slate-300 hover:text-slate-600 disabled:opacity-20 dark:text-gray-600 dark:hover:text-gray-300"><ArrowUp size={12} /></button>
        <button type="button" aria-label={`Descer ${t.name}`} disabled={index === total - 1} onClick={() => onMove(index, 1)} className="rounded p-0.5 text-slate-300 hover:text-slate-600 disabled:opacity-20 dark:text-gray-600 dark:hover:text-gray-300"><ArrowDown size={12} /></button>
      </div>
      <button
        type="button" onClick={() => onSelect(t.id)} aria-current={selected ? "true" : undefined}
        className={`flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2.5 py-2 text-left transition ${selected ? "bg-brand-50 ring-1 ring-brand-200 dark:bg-brand-900/25 dark:ring-brand-800" : "hover:bg-slate-50 dark:hover:bg-gray-800/60"} ${t.active ? "" : "opacity-60"}`}
      >
        <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: t.color }} />
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-sm font-semibold ${selected ? "text-brand-700 dark:text-brand-300" : "text-slate-800 dark:text-gray-100"}`}>{t.name}</span>
          <span className="flex items-center gap-2 text-xs text-slate-400 dark:text-gray-500">
            {n} campo{n === 1 ? "" : "s"}
            {!t.active && <span className="rounded-full bg-slate-100 px-1.5 text-[10px] text-slate-500 dark:bg-gray-800 dark:text-gray-400">inativo</span>}
            {(t.requiresRecipientAuth || t.requiresDeliveryTerm) && <ShieldCheck size={11} title="Tem aceite" />}
            {t.calendarDateField && <CalendarDays size={11} title="Aparece no calendário" />}
            {(t.releasesAssetOnLink || t.assetStatusOnConclude) && <Package size={11} title="Mexe nos ativos" />}
          </span>
        </span>
      </button>
    </div>
  );
}

export default function OsTypesPage() {
  const addToast = useToast();
  const [params, setParams] = useSearchParams();
  const [types, setTypes] = useState([]);
  const [loading, setLoading] = useState(true);

  const wanted = params.get("tipo");
  const creating = wanted === "novo";
  const selected = creating ? null : types.find((t) => String(t.id) === wanted) ?? types[0] ?? null;
  const select = (id) => setParams(id ? { tipo: String(id) } : {}, { replace: true });

  const load = useCallback(async () => {
    try { setTypes((await api.get("/work-order-types?includeInactive=true")).data); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function move(index, dir) {
    const arr = [...types];
    const j = index + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[index], arr[j]] = [arr[j], arr[index]];
    setTypes(arr);
    try {
      await api.patch("/work-order-types/reorder", { order: arr.map((t, i) => ({ id: t.id, sortOrder: i })) });
    } catch {
      addToast({ message: "Não foi possível mudar a ordem.", type: "error" });
      load();
    }
  }

  function saved(t) {
    setTypes((prev) => (prev.some((x) => x.id === t.id) ? prev.map((x) => (x.id === t.id ? t : x)) : [...prev, t]));
    select(t.id);
    addToast({ message: creating ? `Tipo ${t.name} criado.` : "Tipo salvo.", type: "success" });
  }

  async function remove(t) {
    try {
      await api.delete(`/work-order-types/${t.id}`);
      setTypes((prev) => prev.filter((x) => x.id !== t.id));
      select(null);
      addToast({ message: `Tipo ${t.name} excluído.`, type: "success" });
    } catch (ex) {
      addToast({ message: ex.response?.data?.error || "Não foi possível excluir o tipo.", type: "error" });
    }
  }

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Tipos de OS</h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">Cada tipo define os campos da OS, os aceites e o que acontece com os ativos</p>
          </div>
          <button type="button" onClick={() => select("novo")} className="btn-primary px-4 py-2 text-sm"><Plus size={15} /> Novo tipo</button>
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
        ) : types.length === 0 && !creating ? (
          <EmptyState icon={ClipboardList} title="Nenhum tipo cadastrado" description="Crie o primeiro tipo de Ordem de Serviço." action={<button type="button" onClick={() => select("novo")} className="btn-primary px-4 py-2 text-sm"><Plus size={15} /> Novo tipo</button>} />
        ) : (
          <div className="flex flex-col items-start gap-4 lg:flex-row">
            <nav aria-label="Tipos de OS" className="card w-full shrink-0 space-y-0.5 p-2 lg:sticky lg:top-4 lg:w-80">
              {types.map((t, i) => (
                <TypeRow key={t.id} type={t} index={i} total={types.length} selected={!creating && selected?.id === t.id} onSelect={select} onMove={move} />
              ))}
              {creating && (
                <div className="flex items-center gap-3 rounded-xl bg-brand-50 px-2.5 py-2 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 dark:bg-brand-900/25 dark:text-brand-300 dark:ring-brand-800">
                  <Plus size={14} /> Novo tipo
                </div>
              )}
            </nav>
            {(creating || selected) && (
              <TypeEditor key={creating ? "novo" : selected.id} existing={creating ? null : selected} onSaved={saved} onCancel={() => select(null)} onDelete={remove} />
            )}
          </div>
        )}
      </main>
    </div>
  );
}
