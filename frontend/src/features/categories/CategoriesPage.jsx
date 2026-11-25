import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Clock, GripVertical, Plus, Tag } from "lucide-react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import { useToast } from "../../context/ToastContext";
import EmptyState from "../../components/kit/EmptyState";
import Popover from "../../components/kit/Popover";
import CategoryDetail from "./CategoryDetail";
import { getCatColor, getCatIcon } from "./constants";
import useDragReorder from "./useDragReorder";
import { DropLine } from "./widgets";

// Categorias de chamado da GTI: a lista à esquerda (na ordem em que aparecem em "Abrir chamado",
// arrastável) e o detalhe da categoria escolhida à direita. A categoria aberta fica na URL (?categoria=).

function NewCategory({ onCreate }) {
  const [name, setName] = useState("");
  const [free, setFree] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Popover
      align="right" width="w-80" keepOnEdit
      trigger={({ toggle }) => <button type="button" onClick={toggle} className="btn-primary px-4 py-2 text-sm"><Plus size={15} /> Nova categoria</button>}
    >
      {({ close }) => (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!name.trim()) return;
            setBusy(true);
            const ok = await onCreate(name.trim(), free);
            setBusy(false);
            if (ok) { setName(""); setFree(false); close(); }
          }}
        >
          <div>
            <label htmlFor="new-cat" className="field-label">Nome da categoria</label>
            <input id="new-cat" autoFocus className="field-input" maxLength={60} placeholder="Ex.: Periféricos" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <label className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-700 dark:text-gray-200">
            <input type="checkbox" className="mt-0.5 h-4 w-4 rounded accent-brand-600" checked={free} onChange={(e) => setFree(e.target.checked)} />
            <span>Texto livre<span className="block text-xs text-slate-400 dark:text-gray-500">Quem pede descreve, sem escolher subcategoria</span></span>
          </label>
          <div className="flex justify-end">
            <button type="submit" disabled={busy || !name.trim()} className="btn-primary px-3.5 py-1.5 text-sm">{busy ? <Spinner className="h-4 w-4 !text-white" /> : <Plus size={14} />} Criar</button>
          </div>
        </form>
      )}
    </Popover>
  );
}

function CategoryRow({ cat, selected, onSelect, onGripPointerDown, isDragging }) {
  const Icon = getCatIcon(cat);
  const subs = cat.subcategories?.length ?? 0;
  return (
    <div className="flex items-center" style={isDragging ? { opacity: 0.3 } : undefined}>
      <GripVertical size={14} className="mx-1 shrink-0 cursor-grab select-none text-slate-300 active:cursor-grabbing dark:text-gray-600" onPointerDown={onGripPointerDown} style={{ touchAction: "none" }} aria-hidden />
      <button
        type="button" onClick={() => onSelect(cat.id)} aria-current={selected ? "true" : undefined}
        className={`flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2.5 py-2 text-left transition ${selected ? "bg-brand-50 ring-1 ring-brand-200 dark:bg-brand-900/25 dark:ring-brand-800" : "hover:bg-slate-50 dark:hover:bg-gray-800/60"}`}
      >
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${getCatColor(cat)}`}><Icon size={17} /></span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-sm font-semibold ${selected ? "text-brand-700 dark:text-brand-300" : "text-slate-800 dark:text-gray-100"}`}>{cat.name}</span>
          <span className="block truncate text-xs text-slate-400 dark:text-gray-500">{cat.allowsFreeText ? "Texto livre" : `${subs} subcategoria${subs === 1 ? "" : "s"}`}</span>
        </span>
        {(cat.slaExempt || cat.slaHours) && <span className="flex shrink-0 items-center gap-0.5 text-[11px] text-slate-400" title={cat.slaExempt ? "Categoria sem SLA" : "SLA de solução, em horas úteis"}><Clock size={11} /> {cat.slaExempt ? "Sem SLA" : `${cat.slaHours}h`}</span>}
      </button>
    </div>
  );
}

export default function CategoriesPage() {
  const addToast = useToast();
  const [params, setParams] = useSearchParams();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  const wanted = Number(params.get("categoria")) || null;
  const selected = categories.find((c) => c.id === wanted) ?? categories[0] ?? null;
  const select = (id) => setParams(id ? { categoria: String(id) } : {}, { replace: true });

  const { listRef, startDrag, fromIdx, overIdx } = useDragReorder(categories, (next) => {
    setCategories(next);
    api.patch("/categories/reorder", { ids: next.map((c) => c.id) }).catch(() => addToast({ message: "Erro ao salvar a ordem", type: "error" }));
  });

  const load = useCallback(async () => {
    try { setCategories((await api.get("/categories")).data); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const update = (updated) => setCategories((prev) => prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)));
  const deleted = (id) => {
    setCategories((prev) => prev.filter((c) => c.id !== id));
    select(null);
    addToast({ message: "Categoria excluída", type: "success" });
  };
  async function create(name, allowsFreeText) {
    try {
      const { data } = await api.post("/categories", { name, allowsFreeText });
      setCategories((prev) => [...prev, { ...data, subcategories: data.subcategories || [] }]);
      select(data.id);
      addToast({ message: "Categoria criada", type: "success" });
      return true;
    } catch (e) {
      addToast({ message: e.response?.data?.error || "Não foi possível criar a categoria.", type: "error" });
      return false;
    }
  }

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Categorias de chamado</h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">O que quem pede escolhe em "Abrir chamado", na ordem desta lista</p>
          </div>
          <NewCategory onCreate={create} />
        </div>

        {loading ? (
          <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>
        ) : categories.length === 0 ? (
          <EmptyState icon={Tag} title="Nenhuma categoria cadastrada" description="Crie a primeira categoria pelo botão Nova categoria." />
        ) : (
          <div className="flex flex-col items-start gap-4 lg:flex-row">
            <nav aria-label="Categorias" className="card w-full shrink-0 p-2 lg:sticky lg:top-4 lg:w-80">
              <p className="px-2 pb-1.5 pt-1 text-[11px] text-slate-400 dark:text-gray-500">Arraste para mudar a ordem</p>
              <div ref={listRef} className="space-y-0.5">
                {categories.map((c, idx) => (
                  <div key={c.id}>
                    <DropLine show={fromIdx !== null && overIdx === idx && fromIdx > idx} />
                    <CategoryRow cat={c} selected={selected?.id === c.id} onSelect={select} isDragging={fromIdx === idx} onGripPointerDown={(e) => startDrag(e, idx)} />
                    <DropLine show={fromIdx !== null && overIdx === idx && fromIdx < idx} />
                  </div>
                ))}
              </div>
            </nav>
            {selected && <CategoryDetail key={selected.id} cat={selected} onUpdate={update} onDeleted={deleted} />}
          </div>
        )}
      </main>
    </div>
  );
}
