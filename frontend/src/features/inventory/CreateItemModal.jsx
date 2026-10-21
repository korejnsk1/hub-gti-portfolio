import { useState } from "react";
import { AlertTriangle, Package, Plus, X } from "lucide-react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import { InventoryFieldsEditor } from "../../components/inventoryFields";
import { NUCLEO_OPTIONS, UNIT_OPTIONS } from "./constants";
import backdropClose from "../../lib/backdropClose";

// Cadastro de um item do estoque. Dois jeitos de controlar: só a quantidade (30 canetas) ou unidades
// individuais com tombo/SN (3 notebooks) — nesse caso os campos de cada unidade são definidos aqui e
// os tombos entram depois, na página do item.

const MODES = [
  { key: "QUANTITY", title: "Quantidade", desc: "Só um número (ex: 30 canetas)" },
  { key: "UNITS", title: "Tombos / SN", desc: "Unidades individuais (ex: 3 notebooks)" },
];

export default function CreateItemModal({ onClose, onCreate, categories, assetSubcategories }) {
  const [form, setForm] = useState({
    name: "", description: "", unitMeasure: "un", quantity: "0", category: "", nucleo: "", requestable: true,
    defaultAssetSubcategoryId: "", trackingMode: "QUANTITY",
  });
  const [fields, setFields] = useState([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e) {
    e.preventDefault();
    setErr("");
    if (!form.name.trim()) return setErr("Informe o nome do item.");
    setSaving(true);
    try {
      const res = await api.post("/inventory", {
        name: form.name.trim(),
        description: form.description.trim() || null,
        unitMeasure: form.unitMeasure,
        quantity: Number(form.quantity) || 0,
        requestable: form.requestable,
        category: form.category.trim() || null,
        nucleo: form.nucleo || null,
        trackingMode: form.trackingMode,
        fields: form.trackingMode === "UNITS" ? fields.map(({ _keyEdited, ...f }) => f) : [],
        defaultAssetSubcategoryId: form.defaultAssetSubcategoryId ? Number(form.defaultAssetSubcategoryId) : null,
      });
      onCreate(res.data);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao criar item.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Novo item" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm" {...backdropClose(onClose, { keep: true })}>
      <div className="card max-h-[92vh] w-full max-w-lg overflow-y-auto">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-6 py-4 dark:border-gray-700/60 dark:bg-[#151925]">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800 dark:text-gray-100"><Package size={16} className="text-slate-400" /> Novo item</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="text-slate-400 transition hover:text-slate-600 dark:hover:text-gray-200"><X size={18} /></button>
        </div>

        <form onSubmit={submit} className="space-y-4 p-6">
          <div>
            <label htmlFor="ci-name" className="field-label">Nome *</label>
            <input id="ci-name" className="field-input text-sm" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Ex: Cabo HDMI, Mouse Logitech..." autoFocus />
          </div>

          <div>
            <label htmlFor="ci-cat" className="field-label">Categoria <span className="font-normal text-slate-400">(opcional)</span></label>
            {categories.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {categories.map((c) => (
                  <button key={c} type="button" aria-pressed={form.category === c} onClick={() => set("category", form.category === c ? "" : c)} className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${form.category === c ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 text-slate-600 hover:border-brand-400 hover:text-brand-600 dark:border-gray-700 dark:text-gray-400 dark:hover:text-brand-400"}`}>{c}</button>
                ))}
              </div>
            )}
            <input id="ci-cat" className="field-input text-sm" value={form.category} onChange={(e) => set("category", e.target.value)} placeholder={categories.length > 0 ? "Ou digite uma nova categoria..." : "Ex: Periférico, Cabo..."} />
          </div>

          <div>
            <label htmlFor="ci-nuc" className="field-label">Núcleo <span className="font-normal text-slate-400">(opcional)</span></label>
            <select id="ci-nuc" className="field-input text-sm" value={form.nucleo} onChange={(e) => set("nucleo", e.target.value)}>
              <option value="">Sem núcleo</option>
              {NUCLEO_OPTIONS.map((n) => <option key={n.value} value={n.value}>{n.label}</option>)}
            </select>
          </div>

          <div>
            <label htmlFor="ci-sub" className="field-label">Subcategoria do Parqueamento <span className="font-normal text-slate-400">(opcional)</span></label>
            <select id="ci-sub" className="field-input text-sm" value={form.defaultAssetSubcategoryId} onChange={(e) => set("defaultAssetSubcategoryId", e.target.value)}>
              <option value="">Não registrar no Parqueamento automaticamente</option>
              {assetSubcategories.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">Quando esse item sair do estoque — por um chamado ou por uma OS de entrega — o ativo criado no Parqueamento cai automaticamente nessa subcategoria.</p>
          </div>

          <div role="radiogroup" aria-label="Como esse item é controlado?">
            <span className="field-label">Como esse item é controlado?</span>
            <div className="grid grid-cols-2 gap-2">
              {MODES.map((m) => (
                <button key={m.key} type="button" role="radio" aria-checked={form.trackingMode === m.key} onClick={() => set("trackingMode", m.key)} className={`rounded-xl border px-3 py-2.5 text-left transition ${form.trackingMode === m.key ? "border-brand-500 bg-brand-50 ring-1 ring-brand-500 dark:bg-brand-900/20" : "border-slate-200 hover:border-brand-300 dark:border-gray-700"}`}>
                  <span className="block text-sm font-medium text-slate-800 dark:text-gray-100">{m.title}</span>
                  <span className="mt-0.5 block text-xs text-slate-500 dark:text-gray-400">{m.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {form.trackingMode === "UNITS" ? (
            <>
              <InventoryFieldsEditor fields={fields} onChange={setFields} />
              <p className="text-xs text-slate-400 dark:text-gray-500">Tombos/SNs são adicionados individualmente após criar o item.</p>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ci-unit" className="field-label">Unidade de medida</label>
                <select id="ci-unit" className="field-input text-sm" value={form.unitMeasure} onChange={(e) => set("unitMeasure", e.target.value)}>
                  {UNIT_OPTIONS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="ci-qty" className="field-label">Quantidade em estoque</label>
                <input id="ci-qty" type="number" min="0" className="field-input text-sm" value={form.quantity} onChange={(e) => set("quantity", e.target.value)} />
              </div>
            </div>
          )}

          <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-200 px-3 py-2 dark:border-gray-700">
            <input type="checkbox" className="mt-0.5" checked={form.requestable} onChange={(e) => set("requestable", e.target.checked)} />
            <span className="text-sm text-slate-700 dark:text-gray-300">
              Pode ser solicitado em chamados
              <span className="block text-xs font-normal text-slate-400 dark:text-gray-500">Aparece na busca do campo "Item de inventário" ao abrir um chamado</span>
            </span>
          </label>

          <div>
            <label htmlFor="ci-desc" className="field-label">Descrição <span className="font-normal text-slate-400">(opcional)</span></label>
            <textarea id="ci-desc" className="field-input resize-none text-sm" rows={2} value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="Informações adicionais..." />
          </div>

          {err && <p role="alert" className="flex items-center gap-1.5 text-sm text-red-600 dark:text-red-400"><AlertTriangle size={14} /> {err}</p>}

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="btn-secondary flex-1 py-2 text-sm">Cancelar</button>
            <button type="submit" disabled={saving} className="btn-primary flex-1 py-2 text-sm">
              {saving ? <Spinner className="h-4 w-4 !text-white" /> : <Plus size={14} />} Criar item
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
