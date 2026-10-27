import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Building2, Plus, Search, Trash2, X } from "lucide-react";
import { Alert, Spinner } from "../../components/ui";
import ChipGroup from "../../components/kit/ChipGroup";
import EmptyState from "../../components/kit/EmptyState";
import GroupSection from "../../components/kit/GroupSection";
import Popover from "../../components/kit/Popover";
import DepartmentPanel from "./DepartmentPanel";
import DepartmentRow from "./DepartmentRow";
import useDepartments, { FILTERS } from "./useDepartments";

// Setores (departamentos) do órgão: lista agrupada pela situação (com chefe, sem chefe, inativos) em
// que cada linha abre chefia, pessoas, chamados e ações ali mesmo — o mesmo desenho de Usuários.

const GROUPS = [
  { key: "comChefe", title: "Com chefe", hint: "aprovam os chamados do setor" },
  { key: "semChefe", title: "Sem chefe", hint: "chamados que exigem aprovação ficam parados até um chefe ser validado" },
  { key: "inativos", title: "Inativos" },
];
const groupOf = (d) => (!d.active ? "inativos" : d.chiefs.length ? "comChefe" : "semChefe");

function NewDepartment({ onCreate }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Popover
      align="right" width="w-80" keepOnEdit
      trigger={({ toggle }) => <button type="button" onClick={toggle} className="btn-primary px-4 py-2 text-sm"><Plus size={15} /> Novo setor</button>}
    >
      {({ close }) => (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (name.trim().length < 2) return;
            setBusy(true);
            const created = await onCreate(name.trim());
            setBusy(false);
            if (created) { setName(""); close(); }
          }}
        >
          <label htmlFor="new-dept" className="field-label">Nome do setor</label>
          <input id="new-dept" autoFocus className="field-input" maxLength={100} placeholder="Ex.: Gerência de Compras" value={name} onChange={(e) => setName(e.target.value)} />
          <div className="flex justify-end">
            <button type="submit" disabled={busy || name.trim().length < 2} className="btn-primary px-3.5 py-1.5 text-sm">{busy ? <Spinner className="h-4 w-4 !text-white" /> : <Plus size={14} />} Criar</button>
          </div>
        </form>
      )}
    </Popover>
  );
}

function DeleteDialog({ dept, onCancel, onConfirm }) {
  const [busy, setBusy] = useState(false);
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="del-dept-title" className="motion-fade fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="card motion-pop w-full max-w-sm space-y-4 p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-400"><AlertTriangle size={20} /></span>
          <div>
            <h3 id="del-dept-title" className="font-semibold text-slate-900 dark:text-gray-100">Excluir {dept.name}?</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">Não dá para desfazer.</p>
          </div>
        </div>
        {dept.people.length > 0 && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
            {dept.people.length} pessoa{dept.people.length === 1 ? "" : "s"} ficará{dept.people.length === 1 ? "" : "ão"} sem setor no cadastro.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} disabled={busy} className="btn-secondary px-4 py-2 text-sm">Cancelar</button>
          <button
            type="button" disabled={busy}
            onClick={async () => { setBusy(true); await onConfirm(); setBusy(false); }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-60"
          >
            {busy ? <Spinner className="h-4 w-4 !text-white" /> : <Trash2 size={14} />} Excluir
          </button>
        </div>
      </div>
    </div>
  );
}

export default function DepartmentsPage() {
  const d = useDepartments();
  const [deleting, setDeleting] = useState(null);
  const [collapsed, setCollapsed] = useState(() => new Set());
  const groups = useMemo(() => GROUPS.map((g) => ({ ...g, items: d.list.filter((x) => groupOf(x) === g.key) })).filter((g) => g.items.length), [d.list]);
  const isCollapsed = (key) => !d.search.trim() && collapsed.has(key);
  const toggleGroup = (key) => setCollapsed((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  // Aberto pela URL (?setor=): a linha vem para a vista
  useEffect(() => {
    if (!d.selected) return;
    document.querySelector(`[data-dept-id="${d.selected.id}"]`)?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [d.selected?.id]);

  // Esc fecha o painel (fora de campos de texto)
  useEffect(() => {
    if (!d.selected || deleting) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape" && !["INPUT", "TEXTAREA", "SELECT"].includes(e.target?.tagName)) d.select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [d.selected, deleting, d.select]);

  const options = FILTERS.map((f) => ({ ...f, count: d.counts[f.key] }));

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Setores</h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">Departamentos do órgão, quem os chefia e quem está em cada um</p>
          </div>
          <NewDepartment onCreate={d.create} />
        </div>

        <Alert message={d.err} />

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full min-w-[200px] sm:w-72">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500" />
            <input
              type="text" value={d.search} onChange={(e) => d.setSearch(e.target.value)}
              placeholder="Buscar setor ou chefe" aria-label="Buscar setores"
              className="field-input rounded-full py-1.5 pl-8 pr-8 text-sm"
            />
            {d.search && <button type="button" onClick={() => d.setSearch("")} aria-label="Limpar busca" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500"><X size={14} /></button>}
          </div>
          <ChipGroup options={options} value={d.filter} onChange={d.setFilter} />
          <span className="ml-auto text-xs text-slate-400 dark:text-gray-500" aria-live="polite">{d.list.length} de {d.total} setores</span>
        </div>

        {d.loading ? (
          <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
        ) : (
          d.list.length === 0 ? (
            <EmptyState
              icon={Building2}
              title={d.total === 0 ? "Nenhum setor cadastrado" : "Nenhum setor encontrado"}
              description={d.total === 0 ? "Crie o primeiro setor pelo botão Novo setor." : "Nada com a busca e o filtro atuais."}
            />
          ) : (
            <div className="space-y-4">
              {groups.map((g) => (
                <GroupSection key={g.key} title={g.title} count={g.items.length} hint={g.hint} collapsed={isCollapsed(g.key)} onToggle={() => toggleGroup(g.key)}>
                  {g.items.map((dept) => (
                    <DepartmentRow key={dept.id} dept={dept} expanded={d.selected?.id === dept.id} onToggle={(id) => d.select(d.selected?.id === id ? null : id)}>
                      <DepartmentPanel inline dept={dept} onRename={d.rename} onToggle={d.toggle} onDelete={setDeleting} onClose={() => d.select(null)} />
                    </DepartmentRow>
                  ))}
                </GroupSection>
              ))}
            </div>
          )
        )}
      </main>

      {deleting && <DeleteDialog dept={deleting} onCancel={() => setDeleting(null)} onConfirm={async () => { if (await d.remove(deleting)) setDeleting(null); }} />}
    </div>
  );
}
