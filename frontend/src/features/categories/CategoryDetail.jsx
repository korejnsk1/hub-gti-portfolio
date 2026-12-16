import { useEffect, useState } from "react";
import {
  AlignLeft, Ban, Check, Clock, Eye, GripVertical, Lightbulb, ListTree, Pencil, Plus, ShieldCheck, Trash2, Type, X,
} from "lucide-react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import { useToast } from "../../context/ToastContext";
import Popover from "../../components/kit/Popover";
import Segmented from "../../components/kit/Segmented";
import SlaSummary from "../sla/SlaSummary";
import CategoryBlockRulesModal from "./CategoryBlockRulesModal";
import CategoryPreviewModal from "./CategoryPreviewModal";
import { parseBlockRules } from "../newTicket/textBlockRules";
import SubEditModal from "./SubEditModal";
import { CAT_ICONS, COLOR_PALETTE, FORM_TYPE_LABELS, ICON_PALETTE, PRIORITY_OPTIONS, getCatColor, getCatIcon } from "./constants";
import useDragReorder from "./useDragReorder";
import { DropLine, ToggleRow } from "./widgets";

// Detalhe de uma categoria: identidade (ícone, cor, nome), modo (subcategorias ou texto livre), SLA (só leitura),
// prioridade, "para outra pessoa" e as subcategorias — arrastáveis, com as características sempre à
// vista e o editor completo ao clicar.

const parseTips = (raw) => { try { return raw ? JSON.parse(raw) : []; } catch { return []; } };

function Chip({ children, tone = "neutral", title }) {
  const cls = {
    neutral: "bg-slate-100 text-slate-600 dark:bg-gray-700/60 dark:text-gray-300",
    brand: "bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300",
    amber: "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  }[tone];
  return <span title={title} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${cls}`}>{children}</span>;
}

function SubRow({ sub, onEdit, onDelete, onGripPointerDown, isDragging }) {
  const priority = PRIORITY_OPTIONS.find((p) => p.value === (sub.defaultPriority ?? "MEDIUM"));
  const tips = parseTips(sub.n1Tips).length;
  const form = sub.formType ? FORM_TYPE_LABELS[sub.formType] || sub.formType : sub.allowsFreeText ? "Texto livre complementar" : null;
  return (
    <div className="group flex items-center gap-2 rounded-xl border border-transparent bg-slate-50 px-2.5 py-2 transition hover:border-slate-200 hover:bg-white dark:bg-gray-800/50 dark:hover:border-gray-700 dark:hover:bg-gray-800" style={isDragging ? { opacity: 0.3 } : undefined}>
      <GripVertical size={14} className="shrink-0 cursor-grab select-none text-slate-300 active:cursor-grabbing dark:text-gray-600" onPointerDown={onGripPointerDown} style={{ touchAction: "none" }} aria-hidden />
      <button type="button" onClick={onEdit} className="flex min-w-0 flex-1 flex-col items-start text-left" aria-label={`Editar ${sub.name}`}>
        <span className="truncate text-sm font-medium text-slate-800 dark:text-gray-100">{sub.name}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-1">
          {priority && priority.value !== "MEDIUM" && <Chip>{priority.label}</Chip>}
          {sub.slaExempt ? <Chip title="Esta subcategoria não é cobrada por SLA"><Clock size={10} /> Sem SLA</Chip>
            : sub.slaHours && <Chip title="SLA de solução, em horas úteis"><Clock size={10} /> {sub.slaHours}h</Chip>}
          {sub.nucleoResponsavel && <Chip tone="brand" title="Núcleo responsável">{sub.nucleoResponsavel}</Chip>}
          {sub.requiresApproval && <Chip tone="amber" title={sub.dualApproval ? "Aprovação dupla" : "Requer aprovação do chefe"}><ShieldCheck size={10} /> {sub.dualApproval ? "Aprovação dupla" : "Aprovação"}</Chip>}
          {form && <Chip title="Formulário extra"><AlignLeft size={10} /> {form}</Chip>}
          {tips > 0 && <Chip title="Dicas N1 mostradas antes de abrir"><Lightbulb size={10} /> {tips} dica{tips === 1 ? "" : "s"}</Chip>}
          {sub.requiresPresential === false && <Chip title="Sem deslocamento do técnico">Remoto</Chip>}
        </span>
      </button>
      <button type="button" onClick={onEdit} aria-label={`Editar ${sub.name}`} title="Editar" className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-brand-600 dark:hover:bg-gray-700"><Pencil size={13} /></button>
      <button type="button" onClick={onDelete} aria-label={`Excluir ${sub.name}`} title="Excluir" className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20"><Trash2 size={13} /></button>
    </div>
  );
}

function IdentityPicker({ cat, onIcon, onColor }) {
  const Icon = getCatIcon(cat);
  return (
    <Popover
      width="w-64"
      trigger={({ toggle }) => (
        <button type="button" onClick={toggle} title="Alterar ícone e cor" aria-label="Alterar ícone e cor" className={`group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition ${getCatColor(cat)}`}>
          <Icon size={22} />
          <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/25 opacity-0 transition group-hover:opacity-100"><Pencil size={12} className="text-white" /></span>
        </button>
      )}
    >
      <div className="space-y-3">
        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-slate-400 dark:text-gray-500">Ícone</p>
          <div className="grid grid-cols-5 gap-1">
            {ICON_PALETTE.map(({ name, label, Component }) => {
              const active = cat.icon === name || (!cat.icon && CAT_ICONS[cat.code] === Component);
              return (
                <button key={name} type="button" onClick={() => onIcon(name)} title={label} aria-label={label} aria-pressed={active}
                  className={`flex h-9 items-center justify-center rounded-lg transition ${active ? "bg-brand-100 text-brand-600 ring-1 ring-brand-400/40 dark:bg-brand-900/30 dark:text-brand-400" : "text-slate-500 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-gray-700"}`}>
                  <Component size={16} />
                </button>
              );
            })}
          </div>
        </div>
        <div className="border-t border-slate-100 pt-3 dark:border-gray-700">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-slate-400 dark:text-gray-500">Cor</p>
          <div className="flex flex-wrap gap-2">
            {COLOR_PALETTE.map(({ name, dot }) => (
              <button key={name} type="button" onClick={() => onColor(name)} title={name} aria-label={`Cor ${name}`} aria-pressed={cat.color === name}
                className={`h-6 w-6 rounded-full ring-offset-2 ring-offset-white transition dark:ring-offset-gray-800 ${dot} ${cat.color === name ? "ring-2 ring-brand-500" : "hover:ring-2 hover:ring-slate-300 dark:hover:ring-gray-500"}`} />
            ))}
          </div>
        </div>
      </div>
    </Popover>
  );
}

export default function CategoryDetail({ cat, onUpdate, onDeleted }) {
  const addToast = useToast();
  const [subcats, setSubcats] = useState(cat.subcategories || []);
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState(cat.name);
  const [newSub, setNewSub] = useState("");
  const [adding, setAdding] = useState(false);
  const [editingSub, setEditingSub] = useState(null);
  const [preview, setPreview] = useState(false);
  const [editingBlocks, setEditingBlocks] = useState(false);
  const activeBlocks = parseBlockRules(cat.blockRules).filter((r) => r.enabled).length;
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => { setSubcats(cat.subcategories || []); }, [cat.subcategories]);

  const { listRef, startDrag, fromIdx, overIdx } = useDragReorder(subcats, (next) => {
    setSubcats(next);
    onUpdate({ ...cat, subcategories: next });
    api.patch(`/categories/${cat.id}/subcategories/reorder`, { ids: next.map((s) => s.id) })
      .catch(() => addToast({ message: "Erro ao salvar a ordem", type: "error" }));
  });

  async function patch(data, ok) {
    try {
      const { data: res } = await api.patch(`/categories/${cat.id}`, data);
      onUpdate({ ...cat, ...Object.fromEntries(Object.keys(data).map((k) => [k, res[k]])) });
      if (ok) addToast({ message: ok, type: "success" });
      return true;
    } catch (e) {
      addToast({ message: e.response?.data?.error || "Não foi possível salvar.", type: "error" });
      return false;
    }
  }

  async function saveName() {
    const next = name.trim();
    if (!next || next === cat.name) { setEditingName(false); setName(cat.name); return; }
    if (await patch({ name: next }, "Categoria renomeada")) setEditingName(false);
  }

  async function addSub(e) {
    e.preventDefault();
    const n = newSub.trim();
    if (!n) return;
    setAdding(true);
    try {
      const { data } = await api.post(`/categories/${cat.id}/subcategories`, { name: n });
      const next = [...subcats, data];
      setSubcats(next);
      onUpdate({ ...cat, subcategories: next });
      setNewSub("");
    } catch (err) {
      addToast({ message: err.response?.data?.error || "Não foi possível adicionar.", type: "error" });
    } finally {
      setAdding(false);
    }
  }

  async function deleteSub(sub) {
    if (!window.confirm(`Excluir a subcategoria "${sub.name}"?`)) return;
    try {
      await api.delete(`/categories/${cat.id}/subcategories/${sub.id}`);
      const next = subcats.filter((s) => s.id !== sub.id);
      setSubcats(next);
      onUpdate({ ...cat, subcategories: next });
    } catch (err) {
      addToast({ message: err.response?.data?.error || "Não foi possível excluir.", type: "error" });
    }
  }

  async function deleteCategory() {
    try {
      await api.delete(`/categories/${cat.id}`);
      onDeleted(cat.id);
    } catch (err) {
      addToast({ message: err.response?.data?.error || "Não foi possível excluir a categoria.", type: "error" });
      setConfirmDelete(false);
    }
  }

  const updateSub = (updated) => {
    const next = subcats.map((s) => (s.id === updated.id ? updated : s));
    setSubcats(next);
    onUpdate({ ...cat, subcategories: next });
  };

  return (
    <section aria-label={`Categoria ${cat.name}`} className="min-w-0 flex-1 space-y-4">
      <div className="card space-y-4 p-5">
        <div className="flex flex-wrap items-start gap-4">
          <IdentityPicker cat={cat} onIcon={(icon) => patch({ icon })} onColor={(color) => patch({ color })} />
          <div className="min-w-0 flex-1">
            {editingName ? (
              <form onSubmit={(e) => { e.preventDefault(); saveName(); }} className="flex items-center gap-1.5">
                <input autoFocus aria-label="Nome da categoria" className="field-input py-1.5 text-base font-semibold" maxLength={60} value={name}
                  onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { setEditingName(false); setName(cat.name); } }} />
                <button type="submit" aria-label="Salvar nome" className="flex h-8 w-8 items-center justify-center rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/30"><Check size={16} /></button>
                <button type="button" aria-label="Cancelar" onClick={() => { setEditingName(false); setName(cat.name); }} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-gray-800"><X size={16} /></button>
              </form>
            ) : (
              <button type="button" onClick={() => setEditingName(true)} className="group flex items-center gap-2 text-left" title="Renomear">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-gray-100">{cat.name}</h2>
                <Pencil size={13} className="text-slate-400 opacity-0 transition group-hover:opacity-100" />
              </button>
            )}
            <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">
              {cat.allowsFreeText ? "Quem pede descreve o problema com as próprias palavras." : `${subcats.length} subcategoria${subcats.length === 1 ? "" : "s"} para quem pede escolher.`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setPreview(true)} className="btn-secondary px-3.5 py-2 text-sm"><Eye size={14} /> Pré-visualizar</button>
            <button type="button" onClick={() => setEditingBlocks(true)} className="btn-secondary px-3.5 py-2 text-sm"
              title="Bloqueios por texto que valem para todas as subcategorias desta categoria">
              <Ban size={14} className={activeBlocks ? "text-red-500" : ""} /> Bloqueios
              {activeBlocks > 0 && <span className="rounded-full bg-red-100 px-1.5 text-[11px] font-semibold text-red-700 dark:bg-red-900/40 dark:text-red-300">{activeBlocks}</span>}
            </button>
            <button type="button" onClick={() => setConfirmDelete(true)} aria-label="Excluir categoria" title="Excluir categoria" className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20"><Trash2 size={16} /></button>
          </div>
        </div>

        {confirmDelete && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-900/20 dark:text-red-300">
            <span className="flex-1">Excluir a categoria <strong>{cat.name}</strong>{subcats.length ? ` e as ${subcats.length} subcategorias` : ""}? Categorias com chamados não podem ser excluídas.</span>
            <button type="button" onClick={() => setConfirmDelete(false)} className="btn-secondary px-3 py-1.5 text-xs">Cancelar</button>
            <button type="button" onClick={deleteCategory} className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"><Trash2 size={12} /> Excluir</button>
          </div>
        )}

        <div className="grid gap-4 border-t border-slate-100 pt-4 dark:border-gray-700/60 md:grid-cols-2">
          <div className="space-y-1.5">
            <p className="field-label">Como quem pede descreve</p>
            <Segmented
              options={[{ key: "sub", label: "Escolhe uma subcategoria" }, { key: "free", label: "Texto livre" }]}
              value={cat.allowsFreeText ? "free" : "sub"}
              onChange={(v) => { if ((v === "free") !== !!cat.allowsFreeText) patch({ allowsFreeText: v === "free" }); }}
            />
          </div>
          <SlaSummary category={cat} priority={cat.defaultPriority} perSub={!cat.allowsFreeText && subcats.length > 0} />
          {cat.allowsFreeText && (
            <div className="space-y-1.5">
              <p className="field-label">Prioridade padrão</p>
              <Segmented options={PRIORITY_OPTIONS.map((p) => ({ key: p.value, label: p.label }))} value={cat.defaultPriority ?? "MEDIUM"} onChange={(v) => patch({ defaultPriority: v }, "Prioridade padrão atualizada")} />
            </div>
          )}
          <div className={cat.allowsFreeText ? "" : "md:col-span-2"}>
            <ToggleRow
              label='Permitir "este chamado é para outra pessoa"'
              description="Mostra a opção de abrir o chamado em nome de outra pessoa nesta categoria"
              checked={cat.allowsBeneficiary ?? true}
              onChange={(v) => patch({ allowsBeneficiary: v })}
            />
          </div>
        </div>
      </div>

      {cat.allowsFreeText ? (
        <div className="card flex items-start gap-3 p-5 text-sm text-slate-500 dark:text-gray-400">
          <Type size={18} className="mt-0.5 shrink-0 text-slate-400" />
          <p>Nesta categoria não há subcategorias: quem pede escreve uma descrição livre. Para oferecer opções prontas, troque para <strong className="font-medium text-slate-700 dark:text-gray-200">Escolhe uma subcategoria</strong>.</p>
        </div>
      ) : (
        <div className="card space-y-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-300"><ListTree size={14} className="text-slate-400" /> Subcategorias <span className="font-normal text-slate-400">({subcats.length})</span></h3>
            <p className="hidden text-xs text-slate-400 sm:block">Arraste para mudar a ordem · clique para editar</p>
          </div>
          {subcats.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-sm text-slate-400 dark:border-gray-700">Nenhuma subcategoria. Adicione a primeira abaixo.</p>
          ) : (
            <div ref={listRef} className="space-y-1.5">
              {subcats.map((sub, idx) => (
                <div key={sub.id}>
                  <DropLine show={fromIdx !== null && overIdx === idx && fromIdx > idx} />
                  <SubRow sub={sub} isDragging={fromIdx === idx} onGripPointerDown={(e) => startDrag(e, idx)} onEdit={() => setEditingSub(sub)} onDelete={() => deleteSub(sub)} />
                  <DropLine show={fromIdx !== null && overIdx === idx && fromIdx < idx} />
                </div>
              ))}
            </div>
          )}
          <form onSubmit={addSub} className="flex gap-2 pt-1">
            <input className="field-input flex-1 text-sm" placeholder="Nova subcategoria..." aria-label="Nova subcategoria" value={newSub} maxLength={80} onChange={(e) => setNewSub(e.target.value)} />
            <button type="submit" disabled={!newSub.trim() || adding} className="btn-secondary shrink-0 px-3.5 py-2 text-sm">{adding ? <Spinner className="h-4 w-4" /> : <Plus size={14} />} Adicionar</button>
          </form>
        </div>
      )}

      {editingSub && <SubEditModal sub={editingSub} cat={cat} onClose={() => setEditingSub(null)} onUpdate={(u) => { updateSub(u); setEditingSub(null); }} />}
      {editingBlocks && (
        <CategoryBlockRulesModal cat={cat} onClose={() => setEditingBlocks(false)}
          onSave={(rules) => patch({ blockRules: rules }, "Bloqueios universais salvos")} />
      )}
      {preview && <CategoryPreviewModal cat={{ ...cat, subcategories: subcats }} onClose={() => setPreview(false)} />}
    </section>
  );
}
