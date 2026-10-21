import { useState } from "react";
import { AlertTriangle, Edit2, Hash, Plus, Save, Trash2, X } from "lucide-react";
import { api } from "../../../lib/api";
import { Spinner } from "../../../components/ui";
import { InventoryAttributesForm, InventoryFieldsEditor } from "../../../components/inventoryFields";
import { NUCLEO_OPTIONS, UNIT_OPTIONS } from "../constants";
import backdropClose from "../../../lib/backdropClose";

// Janelas da página do item: adicionar tombo, editar o item e confirmar uma exclusão.

function Dialog({ label, icon: Icon, title, onClose, children, narrow }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm" {...backdropClose(onClose, { keep: true })}>
      <div className={`card max-h-[92vh] w-full overflow-y-auto ${narrow ? "max-w-sm" : "max-w-md"}`}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-6 py-4 dark:border-gray-700/60 dark:bg-[#151925]">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800 dark:text-gray-100"><Icon size={15} className="text-slate-400" /> {title}</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="text-slate-400 transition hover:text-slate-600 dark:hover:text-gray-200"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

const Err = ({ msg }) => (msg ? <p role="alert" className="flex items-center gap-1.5 text-sm text-red-600 dark:text-red-400"><AlertTriangle size={14} /> {msg}</p> : null);

export function AddUnitModal({ itemId, fields, onClose, onAdded }) {
  const [tombo, setTombo] = useState("");
  const [note, setNote] = useState("");
  const [attributes, setAttributes] = useState({});
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e) {
    e.preventDefault();
    setErr("");
    setSaving(true);
    try {
      onAdded((await api.post(`/inventory/${itemId}/units`, { tombo: tombo.trim() || null, note: note.trim() || null, attributes })).data);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao adicionar unidade.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog label="Adicionar unidade" icon={Hash} title="Adicionar unidade / tombo" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4 p-6">
        <div>
          <label htmlFor="au-tombo" className="field-label">Tombo / SN <span className="font-normal text-slate-400">(opcional)</span></label>
          <input id="au-tombo" className="field-input text-sm" value={tombo} onChange={(e) => setTombo(e.target.value)} placeholder="Ex: 3071, SN-ABC123..." autoFocus />
        </div>
        {fields?.length > 0 && <InventoryAttributesForm fields={fields} values={attributes} onChange={setAttributes} />}
        <div>
          <label htmlFor="au-note" className="field-label">Observação <span className="font-normal text-slate-400">(opcional)</span></label>
          <textarea id="au-note" className="field-input resize-none text-sm" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Informações adicionais..." />
        </div>
        <Err msg={err} />
        <div className="flex gap-3 pt-1">
          <button type="button" onClick={onClose} className="btn-secondary flex-1 py-2 text-sm">Cancelar</button>
          <button type="submit" disabled={saving} className="btn-primary flex-1 py-2 text-sm">{saving ? <Spinner className="h-4 w-4 !text-white" /> : <Plus size={14} />} Adicionar</button>
        </div>
      </form>
    </Dialog>
  );
}

const MODES = [{ key: "QUANTITY", title: "Quantidade" }, { key: "UNITS", title: "Tombos / SN" }];

export function EditItemModal({ item, onClose, onSaved, categories, assetSubcategories }) {
  const [form, setForm] = useState({
    name: item.name, description: item.description || "", unitMeasure: item.unitMeasure, quantity: String(item.quantity ?? 0),
    requestable: item.requestable ?? true, category: item.category || "", nucleo: item.nucleo || "", status: item.status,
    trackingMode: item.trackingMode || "QUANTITY", defaultAssetSubcategoryId: item.defaultAssetSubcategoryId ?? "",
  });
  const [fields, setFields] = useState(() => (item.fields || []).map((f) => ({ ...f, _keyEdited: true })));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e) {
    e.preventDefault();
    setErr("");
    if (!form.name.trim()) return setErr("Informe o nome do item.");
    setSaving(true);
    try {
      const res = await api.patch(`/inventory/${item.id}`, {
        name: form.name.trim(), description: form.description.trim() || null, unitMeasure: form.unitMeasure, quantity: Number(form.quantity) || 0,
        requestable: form.requestable, category: form.category.trim() || null, nucleo: form.nucleo || null, status: form.status,
        trackingMode: form.trackingMode, fields: form.trackingMode === "UNITS" ? fields.map(({ _keyEdited, ...f }) => f) : [],
        defaultAssetSubcategoryId: form.defaultAssetSubcategoryId ? Number(form.defaultAssetSubcategoryId) : null,
      });
      onSaved(res.data);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog label="Editar item" icon={Edit2} title="Editar item" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4 p-6">
        <div>
          <label htmlFor="ei-name" className="field-label">Nome *</label>
          <input id="ei-name" className="field-input text-sm" value={form.name} onChange={(e) => set("name", e.target.value)} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="ei-cat" className="field-label">Categoria</label>
            <input id="ei-cat" className="field-input text-sm" value={form.category} onChange={(e) => set("category", e.target.value)} list="edit-cat-suggestions" placeholder="Opcional" />
            <datalist id="edit-cat-suggestions">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          </div>
          <div>
            <label htmlFor="ei-nuc" className="field-label">Núcleo</label>
            <select id="ei-nuc" className="field-input text-sm" value={form.nucleo} onChange={(e) => set("nucleo", e.target.value)}>
              <option value="">Sem núcleo</option>
              {NUCLEO_OPTIONS.map((n) => <option key={n.value} value={n.value}>{n.value}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="ei-status" className="field-label">Status</label>
          <select id="ei-status" className="field-input text-sm" value={form.status} onChange={(e) => set("status", e.target.value)}>
            <option value="ATIVO">Ativo</option>
            <option value="INATIVO">Inativo</option>
          </select>
        </div>
        <div role="radiogroup" aria-label="Como esse item é controlado?">
          <span className="field-label">Como esse item é controlado?</span>
          <div className="grid grid-cols-2 gap-2">
            {MODES.map((m) => (
              <button key={m.key} type="button" role="radio" aria-checked={form.trackingMode === m.key} onClick={() => set("trackingMode", m.key)} className={`rounded-xl border px-3 py-2.5 text-left text-sm font-medium text-slate-800 transition dark:text-gray-100 ${form.trackingMode === m.key ? "border-brand-500 bg-brand-50 ring-1 ring-brand-500 dark:bg-brand-900/20" : "border-slate-200 hover:border-brand-300 dark:border-gray-700"}`}>{m.title}</button>
            ))}
          </div>
        </div>
        {form.trackingMode === "UNITS" ? (
          <InventoryFieldsEditor fields={fields} onChange={setFields} />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="ei-qty" className="field-label">Quantidade em estoque</label>
              <input id="ei-qty" type="number" min="0" className="field-input text-sm" value={form.quantity} onChange={(e) => set("quantity", e.target.value)} />
            </div>
            <div>
              <label htmlFor="ei-unit" className="field-label">Unidade de medida</label>
              <select id="ei-unit" className="field-input text-sm" value={form.unitMeasure} onChange={(e) => set("unitMeasure", e.target.value)}>
                {UNIT_OPTIONS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
          </div>
        )}
        <div>
          <label htmlFor="ei-sub" className="field-label">Subcategoria do Parqueamento</label>
          <select id="ei-sub" className="field-input text-sm" value={form.defaultAssetSubcategoryId} onChange={(e) => set("defaultAssetSubcategoryId", e.target.value)}>
            <option value="">Não registrar no Parqueamento automaticamente</option>
            {assetSubcategories.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">Quando esse item sair do estoque — por um chamado ou por uma OS de entrega — o ativo criado no Parqueamento cai automaticamente nessa subcategoria.</p>
        </div>
        <div>
          <label htmlFor="ei-desc" className="field-label">Descrição</label>
          <textarea id="ei-desc" className="field-input resize-none text-sm" rows={2} value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="Informações adicionais..." />
        </div>
        <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-200 px-3 py-2 dark:border-gray-700">
          <input type="checkbox" className="mt-0.5" checked={form.requestable} onChange={(e) => set("requestable", e.target.checked)} />
          <span className="text-sm text-slate-700 dark:text-gray-300">Pode ser solicitado em chamados<span className="block text-xs font-normal text-slate-400 dark:text-gray-500">Aparece na busca do campo "Item de inventário" ao abrir um chamado</span></span>
        </label>
        <Err msg={err} />
        <div className="flex gap-3 pt-1">
          <button type="button" onClick={onClose} className="btn-secondary flex-1 py-2 text-sm">Cancelar</button>
          <button type="submit" disabled={saving} className="btn-primary flex-1 py-2 text-sm">{saving ? <Spinner className="h-4 w-4 !text-white" /> : <Save size={14} />} Salvar</button>
        </div>
      </form>
    </Dialog>
  );
}

// Pergunta antes de apagar (substitui o confirm do navegador)
export function ConfirmDelete({ title, message, confirmLabel = "Excluir", onConfirm, onClose }) {
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    const ok = await onConfirm();
    setBusy(false);
    if (ok !== false) onClose();
  }
  return (
    <Dialog label={title} icon={Trash2} title={title} onClose={onClose} narrow>
      <div className="space-y-4 p-6">
        <p className="text-sm text-slate-700 dark:text-gray-300">{message}</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-secondary px-4 py-2 text-sm">Cancelar</button>
          <button type="button" onClick={go} disabled={busy} className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-60">
            {busy ? <Spinner className="h-4 w-4 !text-white" /> : <Trash2 size={14} />} {confirmLabel}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
