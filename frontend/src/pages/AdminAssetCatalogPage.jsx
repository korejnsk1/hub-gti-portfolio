import { useEffect, useState, useCallback } from "react";
import { api } from "../lib/api";
import { Spinner } from "../components/ui";
import {
  Store, Plus, Edit2, Trash2, ChevronRight, Check, X, AlertTriangle,
  GripVertical, ChevronUp, ChevronDown, Image as ImageIcon, Boxes, Layers, Package, ArrowLeft,
  LayoutGrid, List,
} from "lucide-react";

const VIEW_MODE_KEY = "hd_asset_catalog_admin_view_mode";

const FIELD_TYPES = [
  { value: "text",        label: "Texto curto"     },
  { value: "textarea",    label: "Texto longo"     },
  { value: "number",      label: "Número"          },
  { value: "date",        label: "Data"            },
  { value: "datetime",    label: "Data e hora"     },
  { value: "select",      label: "Lista de opções" },
  { value: "multiselect", label: "Múltipla escolha"},
  { value: "checkbox",    label: "Sim / Não"       },
  { value: "image",       label: "Imagem"          },
];

function labelToKey(label) {
  return label
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "_")
    .replace(/_{2,}/g, "_")
    .replace(/^_|_$/g, "")
    || "campo";
}

// ── Upload de foto padrão (usado nos 3 níveis) ──────────────────────────────────
// Foto pendente (arquivo escolhido mas ainda não salvo) some com um clique só, sem
// chamada à API. Foto já salva exige confirmar a remoção via DELETE, refletida de
// volta na lista da página (onRemoved) sem precisar fechar o modal.
function PhotoField({ existingId, existingPhotoUrl, endpointBase, onSelect, onRemoved }) {
  const [preview, setPreview]           = useState(null);
  const [removedLocally, setRemoved]    = useState(false);
  const [removing, setRemoving]         = useState(false);
  const [err, setErr]                   = useState("");

  const shown = preview || (!removedLocally ? existingPhotoUrl : null);

  function handleSelect(file) {
    setPreview(file ? URL.createObjectURL(file) : null);
    setRemoved(false);
    onSelect(file);
  }

  async function handleRemove() {
    if (preview) { setPreview(null); onSelect(null); return; }
    if (!existingId || !existingPhotoUrl) return;
    setRemoving(true); setErr("");
    try {
      const res = await api.delete(`${endpointBase}/${existingId}/photo`);
      setRemoved(true);
      onRemoved?.(res.data);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao remover foto");
    } finally { setRemoving(false); }
  }

  return (
    <div>
      <label className="field-label">Foto padrão</label>
      <div className="flex items-center gap-3">
        {shown ? (
          <div className="relative">
            <img src={shown} alt="" className="h-16 w-16 rounded-lg object-cover border border-slate-200 dark:border-gray-700" />
            <button type="button" onClick={handleRemove} disabled={removing} title="Remover foto"
              className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition disabled:opacity-50">
              {removing ? <Spinner className="h-3 w-3" /> : <X size={11} />}
            </button>
          </div>
        ) : (
          <div className="h-16 w-16 rounded-lg border-2 border-dashed border-slate-200 dark:border-gray-700 flex items-center justify-center text-slate-300 dark:text-gray-600">
            <ImageIcon size={20} />
          </div>
        )}
        <label className="cursor-pointer text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline">
          Selecionar imagem
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => handleSelect(e.target.files[0] || null)} />
        </label>
      </div>
      {err && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{err}</p>}
    </div>
  );
}

// ── Editor de um único campo (formulário dinâmico da subcategoria) ──────────────
function FieldEditor({ field, index, total, onChange, onRemove, onMoveUp, onMoveDown,
                       onDragStart, onDragOver, onDrop, onDragEnd, isDragging, isDropTarget }) {
  const [expanded, setExpanded] = useState(false);
  const [newOpt,   setNewOpt]   = useState("");

  function set(k, v) { onChange({ ...field, [k]: v }); }

  function addOption() {
    const t = newOpt.trim();
    if (!t) return;
    set("options", [...(field.options || []), t]);
    setNewOpt("");
  }

  function removeOption(i) {
    set("options", field.options.filter((_, idx) => idx !== i));
  }

  return (
    <div
      className={`border rounded-xl overflow-hidden transition-all ${
        isDragging    ? "opacity-40 scale-[0.98] border-slate-200 dark:border-gray-700" :
        isDropTarget  ? "border-brand-400 dark:border-brand-500 ring-2 ring-brand-300 dark:ring-brand-700 ring-offset-1 dark:ring-offset-gray-900" :
                        "border-slate-200 dark:border-gray-700"
      }`}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <div
        className="flex items-center gap-2 px-3 py-2.5 bg-white dark:bg-gray-900 cursor-grab active:cursor-grabbing"
        draggable
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
      >
        <GripVertical size={14} className="text-slate-400 dark:text-gray-500 shrink-0" />
        <div className="flex-1 min-w-0">
          <span className="text-sm font-medium text-slate-700 dark:text-gray-300">{field.label || <span className="text-slate-400 italic">sem label</span>}</span>
          <span className="ml-2 text-xs text-slate-400 dark:text-gray-500">{FIELD_TYPES.find(t => t.value === field.type)?.label}</span>
          {field.required && <span className="ml-2 text-[10px] font-medium bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 rounded px-1 py-0.5">obrigatório</span>}
          {(field.type === "select" || field.type === "multiselect") && (field.options?.length ?? 0) === 0 && (
            <span className="ml-2 text-[10px] font-medium bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 rounded px-1 py-0.5">sem opções</span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0" onDragStart={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => onMoveUp(index)}   disabled={index === 0}          className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-gray-200 disabled:opacity-30 transition cursor-default"><ChevronUp   size={14} /></button>
          <button type="button" onClick={() => onMoveDown(index)} disabled={index === total - 1}  className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-gray-200 disabled:opacity-30 transition cursor-default"><ChevronDown size={14} /></button>
          <button type="button" onClick={() => setExpanded(e => !e)} className="p-1 rounded text-slate-400 hover:text-brand-600 dark:hover:text-brand-400 transition cursor-default"><Edit2 size={13} /></button>
          <button type="button" onClick={() => onRemove(index)}   className="p-1 rounded text-slate-400 hover:text-red-500 transition cursor-default"><Trash2 size={13} /></button>
        </div>
      </div>

      {expanded && (
        <div className="px-3 pb-3 pt-1 bg-slate-50 dark:bg-gray-800/60 space-y-2.5 border-t border-slate-100 dark:border-gray-700/60">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="field-label">Label *</label>
              <input type="text" value={field.label} onChange={(e) => {
                const lbl = e.target.value;
                onChange({ ...field, label: lbl, key: field._keyEdited ? field.key : labelToKey(lbl) });
              }} className="field-input text-sm" />
            </div>
            <div>
              <label className="field-label">Chave (key)</label>
              <input type="text" value={field.key}
                onChange={(e) => onChange({ ...field, key: e.target.value.replace(/[^a-zA-Z0-9_]/g, ""), _keyEdited: true })}
                className="field-input text-sm font-mono" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="field-label">Tipo</label>
              <select value={field.type} onChange={(e) => set("type", e.target.value)} className="field-input text-sm">
                {FIELD_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-2 pt-5">
              <input type="checkbox" id={`req-${index}`} checked={!!field.required} onChange={(e) => set("required", e.target.checked)} className="h-4 w-4 rounded" />
              <label htmlFor={`req-${index}`} className="text-sm text-slate-700 dark:text-gray-300">Obrigatório</label>
            </div>
          </div>
          {(field.type === "select" || field.type === "multiselect") && (
            <div>
              <label className="field-label">Opções</label>
              <div className="space-y-1 mb-2">
                {(field.options || []).map((opt, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="flex-1 text-sm text-slate-700 dark:text-gray-300 bg-white dark:bg-gray-900 rounded-lg px-2 py-1 border border-slate-200 dark:border-gray-700">{opt}</span>
                    <button type="button" onClick={() => removeOption(i)} className="text-slate-400 hover:text-red-500 transition"><X size={13} /></button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input type="text" value={newOpt} onChange={(e) => setNewOpt(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addOption(); } }}
                  placeholder="Nova opção..." className="field-input text-sm flex-1" />
                <button onClick={addOption} type="button"
                  className="inline-flex items-center gap-1 rounded-xl border border-brand-300 dark:border-brand-700 bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300 px-3 py-1.5 text-xs font-semibold transition">
                  <Plus size={12} /> Add
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Modal: Departamento ──────────────────────────────────────────────────────
function DepartmentModal({ existing, onClose, onSaved, onPhotoRemoved }) {
  const isEdit = !!existing;
  const [name, setName]     = useState(existing?.name ?? "");
  const [active, setActive] = useState(existing?.active ?? true);
  const [photoFile, setPhotoFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr]       = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true); setErr("");
    try {
      const payload = { name: name.trim(), active };
      const res = isEdit
        ? await api.patch(`/asset-departments/${existing.id}`, payload)
        : await api.post("/asset-departments", payload);
      let saved = res.data;
      if (photoFile) {
        const form = new FormData();
        form.append("photo", photoFile);
        const photoRes = await api.post(`/asset-departments/${saved.id}/photo`, form, { headers: { "Content-Type": "multipart/form-data" } });
        saved = photoRes.data;
      }
      onSaved(saved);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao salvar");
    } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="card w-full max-w-md p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600 dark:text-brand-400">
            <Store size={20} />
          </span>
          <h3 className="font-semibold text-slate-900 dark:text-gray-100">{isEdit ? "Editar departamento" : "Novo departamento"}</h3>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="field-label">Nome *</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)}
              required placeholder="Ex: Informática" className="field-input" />
          </div>
          <PhotoField existingId={existing?.id} existingPhotoUrl={existing?.photo} endpointBase="/asset-departments" onSelect={setPhotoFile} onRemoved={onPhotoRemoved} />
          <div className="flex items-center gap-2">
            <input type="checkbox" id="dept-active" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4 rounded" />
            <label htmlFor="dept-active" className="text-sm text-slate-700 dark:text-gray-300">Departamento ativo</label>
          </div>
          {err && <div className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400"><AlertTriangle size={14} /> {err}</div>}
          <div className="flex gap-2 justify-end pt-1">
            <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
            <button type="submit" disabled={saving || !name.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60">
              {saving ? <Spinner className="h-4 w-4" /> : <Check size={14} />}
              {isEdit ? "Salvar alterações" : "Criar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Modal: Categoria ─────────────────────────────────────────────────────────
function CategoryModal({ existing, departmentId, onClose, onSaved, onPhotoRemoved }) {
  const isEdit = !!existing;
  const [name, setName]     = useState(existing?.name ?? "");
  const [active, setActive] = useState(existing?.active ?? true);
  const [photoFile, setPhotoFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr]       = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true); setErr("");
    try {
      const payload = { name: name.trim(), active, departmentId };
      const res = isEdit
        ? await api.patch(`/asset-categories/${existing.id}`, payload)
        : await api.post("/asset-categories", payload);
      let saved = res.data;
      if (photoFile) {
        const form = new FormData();
        form.append("photo", photoFile);
        const photoRes = await api.post(`/asset-categories/${saved.id}/photo`, form, { headers: { "Content-Type": "multipart/form-data" } });
        saved = photoRes.data;
      }
      onSaved(saved);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao salvar");
    } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="card w-full max-w-md p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600 dark:text-brand-400">
            <Boxes size={20} />
          </span>
          <h3 className="font-semibold text-slate-900 dark:text-gray-100">{isEdit ? "Editar categoria" : "Nova categoria"}</h3>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="field-label">Nome *</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)}
              required placeholder="Ex: Computadores" className="field-input" />
          </div>
          <PhotoField existingId={existing?.id} existingPhotoUrl={existing?.photo} endpointBase="/asset-categories" onSelect={setPhotoFile} onRemoved={onPhotoRemoved} />
          <div className="flex items-center gap-2">
            <input type="checkbox" id="cat-active" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4 rounded" />
            <label htmlFor="cat-active" className="text-sm text-slate-700 dark:text-gray-300">Categoria ativa</label>
          </div>
          {err && <div className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400"><AlertTriangle size={14} /> {err}</div>}
          <div className="flex gap-2 justify-end pt-1">
            <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
            <button type="submit" disabled={saving || !name.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60">
              {saving ? <Spinner className="h-4 w-4" /> : <Check size={14} />}
              {isEdit ? "Salvar alterações" : "Criar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Modal: Subcategoria (com construtor de campos dinâmicos) ────────────────────
function SubcategoryModal({ existing, categoryId, onClose, onSaved, onPhotoRemoved }) {
  const isEdit = !!existing;
  const [name, setName]     = useState(existing?.name ?? "");
  const [active, setActive] = useState(existing?.active ?? true);
  const [fields, setFields] = useState(() => (existing?.fields ?? []).map((f, i) => ({ ...f, _keyEdited: true, _uid: String(i) })));
  const [photoFile, setPhotoFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr]       = useState("");
  const [dragIdx, setDragIdx] = useState(null);
  const [dropIdx, setDropIdx] = useState(null);

  function handleDrop(dropIndex) {
    if (dragIdx === null || dragIdx === dropIndex) { setDragIdx(null); setDropIdx(null); return; }
    setFields(f => {
      const arr = [...f];
      const [removed] = arr.splice(dragIdx, 1);
      arr.splice(dropIndex, 0, removed);
      return arr;
    });
    setDragIdx(null);
    setDropIdx(null);
  }

  function addField() {
    setFields(f => [...f, { key: `campo_${f.length + 1}`, label: "", type: "text", required: false, _keyEdited: false, _uid: Math.random().toString(36).slice(2) }]);
  }
  function updateField(i, val)  { setFields(f => f.map((x, idx) => idx === i ? val : x)); }
  function removeField(i)       { setFields(f => f.filter((_, idx) => idx !== i)); }
  function moveField(i, dir)    {
    setFields(f => {
      const arr = [...f];
      const j = i + dir;
      if (j < 0 || j >= arr.length) return arr;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      return arr;
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true); setErr("");
    const cleanFields = fields.map(({ _keyEdited, _uid, ...f }) => f);
    const keys = cleanFields.map(f => f.key);
    if (new Set(keys).size !== keys.length) { setErr("Chaves de campo duplicadas"); setSaving(false); return; }
    const emptyOptionsField = cleanFields.find(
      f => (f.type === "select" || f.type === "multiselect") && (f.options?.length ?? 0) === 0
    );
    if (emptyOptionsField) {
      setErr(`O campo "${emptyOptionsField.label || emptyOptionsField.key}" precisa de ao menos uma opção`);
      setSaving(false);
      return;
    }
    try {
      const payload = { name: name.trim(), active, fields: cleanFields, categoryId };
      const res = isEdit
        ? await api.patch(`/asset-subcategories/${existing.id}`, payload)
        : await api.post("/asset-subcategories", payload);
      let saved = res.data;
      if (photoFile) {
        const form = new FormData();
        form.append("photo", photoFile);
        const photoRes = await api.post(`/asset-subcategories/${saved.id}/photo`, form, { headers: { "Content-Type": "multipart/form-data" } });
        saved = photoRes.data;
      }
      onSaved(saved);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao salvar");
    } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="card w-full max-w-2xl p-6 space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600 dark:text-brand-400">
            <Layers size={20} />
          </span>
          <h3 className="font-semibold text-slate-900 dark:text-gray-100">{isEdit ? "Editar subcategoria" : "Nova subcategoria"}</h3>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="field-label">Nome *</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)}
              required placeholder="Ex: Notebook" className="field-input" />
          </div>
          <PhotoField existingId={existing?.id} existingPhotoUrl={existing?.photo} endpointBase="/asset-subcategories" onSelect={setPhotoFile} onRemoved={onPhotoRemoved} />
          <div className="flex items-center gap-2">
            <input type="checkbox" id="sub-active" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4 rounded" />
            <label htmlFor="sub-active" className="text-sm text-slate-700 dark:text-gray-300">Subcategoria ativa</label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="field-label mb-0">Campos do formulário do item</label>
              <button type="button" onClick={addField}
                className="flex items-center gap-1 text-xs text-brand-600 dark:text-brand-400 hover:underline font-medium">
                <Plus size={12} /> Adicionar campo
              </button>
            </div>

            {fields.length === 0 && (
              <p className="text-sm text-slate-400 dark:text-gray-500 italic py-2">
                Nenhum campo. Clique em "Adicionar campo" para definir as especificações que os itens desta subcategoria terão (ex: CPU, voltagem, comprimento).
              </p>
            )}

            <div className="space-y-2">
              {fields.map((field, i) => (
                <FieldEditor
                  key={field._uid}
                  field={field}
                  index={i}
                  total={fields.length}
                  onChange={(val) => updateField(i, val)}
                  onRemove={removeField}
                  onMoveUp={(idx)   => moveField(idx, -1)}
                  onMoveDown={(idx) => moveField(idx, +1)}
                  onDragStart={() => setDragIdx(i)}
                  onDragOver={(e) => { e.preventDefault(); setDropIdx(i); }}
                  onDrop={() => handleDrop(i)}
                  onDragEnd={() => { setDragIdx(null); setDropIdx(null); }}
                  isDragging={dragIdx === i}
                  isDropTarget={dropIdx === i && dragIdx !== i}
                />
              ))}
            </div>
          </div>

          {err && <div className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400"><AlertTriangle size={14} /> {err}</div>}
          <div className="flex gap-2 justify-end pt-1">
            <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
            <button type="submit" disabled={saving || !name.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60">
              {saving ? <Spinner className="h-4 w-4" /> : <Check size={14} />}
              {isEdit ? "Salvar alterações" : "Criar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Cartão genérico de item de lista (departamento/categoria/subcategoria) ──────
function CatalogRow({ icon: Icon, item, countLabel, onOpen, onEdit, onDelete, deleting, deleteConfirm, onAskDelete, onCancelDelete }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <button onClick={onOpen} className="flex items-center gap-3 flex-1 min-w-0 text-left group">
        {item.photo ? (
          <img src={item.photo} alt="" className="h-11 w-11 rounded-lg object-cover border border-slate-200 dark:border-gray-700 shrink-0" />
        ) : (
          <div className="h-11 w-11 rounded-lg bg-slate-100 dark:bg-gray-800 flex items-center justify-center text-slate-400 dark:text-gray-500 shrink-0">
            <Icon size={18} />
          </div>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-800 dark:text-gray-100 group-hover:text-brand-600 dark:group-hover:text-brand-400 transition">{item.name}</span>
            {!item.active && (
              <span className="text-[10px] font-medium bg-slate-100 dark:bg-gray-800 text-slate-500 dark:text-gray-400 rounded px-1.5 py-0.5">inativo</span>
            )}
          </div>
          <div className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">{countLabel}</div>
        </div>
      </button>
      <div className="flex items-center gap-2 shrink-0">
        <button onClick={onEdit}
          className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-slate-600 dark:text-gray-400 hover:bg-slate-50 dark:hover:bg-gray-800 px-2.5 py-1.5 text-xs font-medium transition">
          <Edit2 size={12} /> Editar
        </button>
        {deleteConfirm ? (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 dark:text-gray-400">Confirmar?</span>
            <button onClick={onDelete} disabled={deleting} className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline disabled:opacity-60">
              {deleting ? <Spinner className="h-3 w-3 inline" /> : "Sim"}
            </button>
            <button onClick={onCancelDelete} className="text-xs text-slate-400 dark:text-gray-500 hover:underline">Não</button>
          </div>
        ) : (
          <button onClick={onAskDelete}
            className="flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 px-2.5 py-1.5 text-xs font-medium transition">
            <Trash2 size={12} /> Excluir
          </button>
        )}
        <ChevronRight size={16} className="text-slate-300 dark:text-gray-600" onClick={onOpen} />
      </div>
    </div>
  );
}

// ── Cartão genérico de item em quadrados (departamento/categoria/subcategoria) ──
function CatalogGridCard({ icon: Icon, item, countLabel, onOpen, onEdit, onDelete, deleting, deleteConfirm, onAskDelete, onCancelDelete }) {
  return (
    <div className="card p-4 flex flex-col gap-3 hover:border-brand-300 dark:hover:border-brand-700 hover:shadow-sm transition">
      <button onClick={onOpen} className="flex flex-col items-center gap-2 text-center group">
        {item.photo ? (
          <img src={item.photo} alt="" className="h-16 w-16 rounded-lg object-cover border border-slate-200 dark:border-gray-700" />
        ) : (
          <div className="h-16 w-16 rounded-lg bg-slate-100 dark:bg-gray-800 flex items-center justify-center text-slate-400 dark:text-gray-500">
            <Icon size={24} />
          </div>
        )}
        <div className="min-w-0 w-full">
          <div className="flex items-center justify-center gap-1.5 flex-wrap">
            <span className="text-sm font-semibold text-slate-800 dark:text-gray-100 group-hover:text-brand-600 dark:group-hover:text-brand-400 transition truncate">{item.name}</span>
            {!item.active && (
              <span className="text-[10px] font-medium bg-slate-100 dark:bg-gray-800 text-slate-500 dark:text-gray-400 rounded px-1.5 py-0.5">inativo</span>
            )}
          </div>
          <div className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">{countLabel}</div>
        </div>
      </button>
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-gray-700">
        <button onClick={onEdit}
          className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-slate-600 dark:text-gray-400 hover:bg-slate-50 dark:hover:bg-gray-800 px-2.5 py-1.5 text-xs font-medium transition">
          <Edit2 size={12} /> Editar
        </button>
        {deleteConfirm ? (
          <div className="flex items-center gap-1.5">
            <button onClick={onDelete} disabled={deleting} className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline disabled:opacity-60">
              {deleting ? <Spinner className="h-3 w-3 inline" /> : "Sim?"}
            </button>
            <button onClick={onCancelDelete} className="text-xs text-slate-400 dark:text-gray-500 hover:underline">Não</button>
          </div>
        ) : (
          <button onClick={onAskDelete}
            className="flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 px-2.5 py-1.5 text-xs font-medium transition">
            <Trash2 size={12} />
          </button>
        )}
      </div>
    </div>
  );
}

// ── Página ────────────────────────────────────────────────────────────────────
export default function AdminAssetCatalogPage() {
  const [departments, setDepartments]     = useState([]);
  const [categories, setCategories]       = useState([]);
  const [subcategories, setSubcategories] = useState([]);
  const [selectedDept, setSelectedDept]   = useState(null);
  const [selectedCat, setSelectedCat]     = useState(null);
  const [loading, setLoading]   = useState(true);
  const [modal, setModal]       = useState(null); // { level, existing }
  const [deleting, setDeleting] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [err, setErr] = useState("");
  const [viewMode, setViewMode] = useState(() => localStorage.getItem(VIEW_MODE_KEY) || "list");

  useEffect(() => { localStorage.setItem(VIEW_MODE_KEY, viewMode); }, [viewMode]);

  const loadDepartments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/asset-departments?includeInactive=true");
      setDepartments(res.data);
    } finally { setLoading(false); }
  }, []);

  const loadCategories = useCallback(async (deptId) => {
    setLoading(true);
    try {
      const res = await api.get(`/asset-categories?departmentId=${deptId}&includeInactive=true`);
      setCategories(res.data);
    } finally { setLoading(false); }
  }, []);

  const loadSubcategories = useCallback(async (catId) => {
    setLoading(true);
    try {
      const res = await api.get(`/asset-subcategories?categoryId=${catId}&includeInactive=true`);
      setSubcategories(res.data);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { loadDepartments(); }, [loadDepartments]);

  function openDepartment(dept) {
    setSelectedDept(dept);
    setSelectedCat(null);
    loadCategories(dept.id);
  }
  function openCategory(cat) {
    setSelectedCat(cat);
    loadSubcategories(cat.id);
  }
  function backToDepartments() { setSelectedDept(null); setSelectedCat(null); }
  function backToCategories()  { setSelectedCat(null); }
  function goBack() {
    if (selectedCat) backToCategories();
    else if (selectedDept) backToDepartments();
  }

  function updateInList(level, saved) {
    if (level === "department") {
      setDepartments(prev => prev.find(d => d.id === saved.id) ? prev.map(d => d.id === saved.id ? saved : d) : [...prev, saved]);
    } else if (level === "category") {
      setCategories(prev => prev.find(c => c.id === saved.id) ? prev.map(c => c.id === saved.id ? saved : c) : [...prev, saved]);
    } else {
      setSubcategories(prev => prev.find(s => s.id === saved.id) ? prev.map(s => s.id === saved.id ? saved : s) : [...prev, saved]);
    }
  }

  function handleSaved(level, saved) {
    updateInList(level, saved);
    setModal(null);
  }

  async function handleDelete(level, item) {
    setDeleting(item.id);
    try {
      const url = level === "department" ? `/asset-departments/${item.id}`
                : level === "category"   ? `/asset-categories/${item.id}`
                :                          `/asset-subcategories/${item.id}`;
      await api.delete(url);
      if (level === "department") setDepartments(prev => prev.filter(d => d.id !== item.id));
      else if (level === "category") setCategories(prev => prev.filter(c => c.id !== item.id));
      else setSubcategories(prev => prev.filter(s => s.id !== item.id));
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao excluir");
    } finally {
      setDeleting(null);
      setDeleteConfirm(null);
    }
  }

  const level = selectedCat ? "subcategory" : selectedDept ? "category" : "department";
  const rows  = selectedCat ? subcategories : selectedDept ? categories : departments;
  const icon  = selectedCat ? Package : selectedDept ? Layers : Boxes;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950">
      <main className="max-w-4xl mx-auto p-4 md:p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {selectedDept && (
              <button onClick={goBack} title="Voltar"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-gray-400 hover:bg-slate-100 dark:hover:bg-gray-800 hover:text-slate-800 dark:hover:text-gray-100 transition">
                <ArrowLeft size={16} />
              </button>
            )}
            <Store size={20} className="text-brand-600" />
            <div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Catálogo de Ativos</h1>
              <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-gray-400">
                <button onClick={backToDepartments} className={!selectedDept ? "font-semibold text-slate-700 dark:text-gray-200" : "hover:underline"}>Departamentos</button>
                {selectedDept && (
                  <>
                    <ChevronRight size={12} />
                    <button onClick={backToCategories} className={!selectedCat ? "font-semibold text-slate-700 dark:text-gray-200" : "hover:underline"}>{selectedDept.name}</button>
                  </>
                )}
                {selectedCat && (
                  <>
                    <ChevronRight size={12} />
                    <span className="font-semibold text-slate-700 dark:text-gray-200">{selectedCat.name}</span>
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-lg border border-slate-200 dark:border-gray-700 overflow-hidden shrink-0">
              <button
                onClick={() => setViewMode("grid")}
                title="Visualização em quadrados"
                className={`flex items-center justify-center h-9 w-9 transition ${
                  viewMode === "grid"
                    ? "bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400"
                    : "text-slate-400 dark:text-gray-500 hover:bg-slate-50 dark:hover:bg-gray-800"
                }`}
              >
                <LayoutGrid size={16} />
              </button>
              <button
                onClick={() => setViewMode("list")}
                title="Visualização em lista"
                className={`flex items-center justify-center h-9 w-9 transition border-l border-slate-200 dark:border-gray-700 ${
                  viewMode === "list"
                    ? "bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400"
                    : "text-slate-400 dark:text-gray-500 hover:bg-slate-50 dark:hover:bg-gray-800"
                }`}
              >
                <List size={16} />
              </button>
            </div>
            <button
              onClick={() => setModal({ level, existing: null })}
              className="flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-3.5 py-2 text-sm font-semibold transition"
            >
              <Plus size={15} />
              {level === "department" ? "Novo departamento" : level === "category" ? "Nova categoria" : "Nova subcategoria"}
            </button>
          </div>
        </div>

        {err && (
          <div className="flex items-center gap-2 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            <AlertTriangle size={15} /> {err}
            <button onClick={() => setErr("")} className="ml-auto"><X size={14} /></button>
          </div>
        )}

        {loading && <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>}

        {!loading && rows.length === 0 && (
          <div className="card p-14 text-center">
            <Store size={44} className="mx-auto text-slate-300 dark:text-gray-700 mb-4" />
            <div className="font-semibold text-slate-700 dark:text-gray-300">
              {level === "department" ? "Nenhum departamento cadastrado" : level === "category" ? "Nenhuma categoria cadastrada" : "Nenhuma subcategoria cadastrada"}
            </div>
            <button onClick={() => setModal({ level, existing: null })} className="mt-3 text-brand-600 dark:text-brand-400 hover:underline text-sm font-medium">
              Criar primeiro{level === "category" ? "a" : ""}
            </button>
          </div>
        )}

        {!loading && rows.length > 0 && viewMode === "list" && (
          <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
            {rows.map((item) => (
              <CatalogRow
                key={item.id}
                icon={icon}
                item={item}
                countLabel={
                  level === "department" ? `${item.categoryCount ?? 0} categoria(s)` :
                  level === "category"   ? `${item.subcategoryCount ?? 0} subcategoria(s)` :
                                            `${item.assetCount ?? 0} item(ns) · ${item.fields?.length ?? 0} campo(s)`
                }
                onOpen={() => level === "department" ? openDepartment(item) : level === "category" ? openCategory(item) : null}
                onEdit={() => setModal({ level, existing: item })}
                onAskDelete={() => setDeleteConfirm(item.id)}
                onCancelDelete={() => setDeleteConfirm(null)}
                onDelete={() => handleDelete(level, item)}
                deleting={deleting === item.id}
                deleteConfirm={deleteConfirm === item.id}
              />
            ))}
          </div>
        )}

        {!loading && rows.length > 0 && viewMode === "grid" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {rows.map((item) => (
              <CatalogGridCard
                key={item.id}
                icon={icon}
                item={item}
                countLabel={
                  level === "department" ? `${item.categoryCount ?? 0} categoria(s)` :
                  level === "category"   ? `${item.subcategoryCount ?? 0} subcategoria(s)` :
                                            `${item.assetCount ?? 0} item(ns) · ${item.fields?.length ?? 0} campo(s)`
                }
                onOpen={() => level === "department" ? openDepartment(item) : level === "category" ? openCategory(item) : null}
                onEdit={() => setModal({ level, existing: item })}
                onAskDelete={() => setDeleteConfirm(item.id)}
                onCancelDelete={() => setDeleteConfirm(null)}
                onDelete={() => handleDelete(level, item)}
                deleting={deleting === item.id}
                deleteConfirm={deleteConfirm === item.id}
              />
            ))}
          </div>
        )}
      </main>

      {modal?.level === "department" && (
        <DepartmentModal existing={modal.existing} onClose={() => setModal(null)} onSaved={(s) => handleSaved("department", s)} onPhotoRemoved={(s) => updateInList("department", s)} />
      )}
      {modal?.level === "category" && (
        <CategoryModal existing={modal.existing} departmentId={selectedDept.id} onClose={() => setModal(null)} onSaved={(s) => handleSaved("category", s)} onPhotoRemoved={(s) => updateInList("category", s)} />
      )}
      {modal?.level === "subcategory" && (
        <SubcategoryModal existing={modal.existing} categoryId={selectedCat.id} onClose={() => setModal(null)} onSaved={(s) => handleSaved("subcategory", s)} onPhotoRemoved={(s) => updateInList("subcategory", s)} />
      )}
    </div>
  );
}
