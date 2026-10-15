import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import { SetorPicker, ResponsavelPicker } from "../../components/LocationPickers";
import { Check, Image as ImageIcon, Package, X } from "lucide-react";

// Formulário de cadastro de item do Parqueamento (campos universais + campos dinâmicos da
// subcategoria). Usado pela página do Parqueamento e pelo cadastro rápido dentro da OS.

// ── Campo dinâmico do formulário do item (conforme fields da subcategoria) ──────
function DynamicField({ field, value, onChange }) {
  const cls = "field-input text-sm";
  const val = value ?? "";
  const [imgErr, setImgErr] = useState("");
  // Sugestões de autopreenchimento: valores já digitados nesse mesmo campo (por chave,
  // ex: "marca") em QUALQUER subcategoria — evita redigitar "DELL" toda vez.
  const [suggestions, setSuggestions] = useState([]);
  useEffect(() => {
    if (field.type !== "text") return;
    api.get("/assets/attribute-suggestions", { params: { key: field.key } })
      .then((res) => setSuggestions(res.data))
      .catch(() => {});
  }, [field.key, field.type]);

  function handleImageFile(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setImgErr("Imagem muito grande. Máximo 2 MB."); return; }
    setImgErr("");
    const reader = new FileReader();
    reader.onload = (ev) => onChange(ev.target.result);
    reader.readAsDataURL(file);
  }

  if (field.type === "image") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        {val ? (
          <div className="relative inline-block">
            <img src={val} alt={field.label} className="max-h-40 rounded-lg border border-slate-200 dark:border-gray-700 object-contain" />
            <button type="button" onClick={() => onChange("")}
              className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition">
              <X size={12} />
            </button>
          </div>
        ) : (
          <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 dark:border-gray-700 py-4 cursor-pointer hover:border-brand-400 dark:hover:border-brand-600 transition text-slate-400 dark:text-gray-500">
            <ImageIcon size={18} />
            <span className="text-xs">Selecionar imagem</span>
            <input type="file" accept="image/*" className="sr-only" onChange={handleImageFile} />
          </label>
        )}
        {imgErr && <p className="text-xs text-red-500 dark:text-red-400 mt-1">{imgErr}</p>}
      </div>
    );
  }

  if (field.type === "textarea") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <textarea rows={2} value={val} onChange={(e) => onChange(e.target.value)} required={field.required} className={`${cls} resize-none`} />
      </div>
    );
  }

  if (field.type === "checkbox") {
    return (
      <div className="flex items-center gap-2">
        <input type="checkbox" checked={!!val} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 rounded" />
        <label className="text-sm text-slate-700 dark:text-gray-300">{field.label}{field.required && " *"}</label>
      </div>
    );
  }

  if (field.type === "select") {
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <select value={val} onChange={(e) => onChange(e.target.value)} required={field.required} className={cls}>
          <option value="">Selecione...</option>
          {(field.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      </div>
    );
  }

  if (field.type === "multiselect") {
    const arr = Array.isArray(val) ? val : [];
    function toggle(o) {
      onChange(arr.includes(o) ? arr.filter((x) => x !== o) : [...arr, o]);
    }
    return (
      <div>
        <label className="field-label">{field.label}{field.required && " *"}</label>
        <div className="flex flex-wrap gap-1.5">
          {(field.options || []).map((o) => (
            <button key={o} type="button" onClick={() => toggle(o)}
              className={`text-xs rounded-full px-2.5 py-1 font-medium transition border ${
                arr.includes(o)
                  ? "bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 border-brand-300 dark:border-brand-700"
                  : "bg-white dark:bg-gray-900 text-slate-500 dark:text-gray-400 border-slate-200 dark:border-gray-700"
              }`}>
              {o}
            </button>
          ))}
        </div>
      </div>
    );
  }

  const inputType = field.type === "number" ? "number" : field.type === "date" ? "date" : field.type === "datetime" ? "datetime-local" : "text";
  const listId = field.type === "text" ? `dyn-suggest-${field.key}` : undefined;
  return (
    <div>
      <label className="field-label">{field.label}{field.required && " *"}</label>
      <input
        type={inputType} value={val} onChange={(e) => onChange(e.target.value)}
        required={field.required} className={cls}
        list={suggestions.length > 0 ? listId : undefined}
      />
      {listId && suggestions.length > 0 && (
        <datalist id={listId}>
          {suggestions.map((s) => <option key={s} value={s} />)}
        </datalist>
      )}
    </div>
  );
}

// ── Campo de texto simples (campos universais) ──────────────────────────────────
function Field({ label, value, onChange, required, placeholder, disabled }) {
  return (
    <div>
      <label className="field-label">{label}{required && " *"}</label>
      <input
        type="text" value={value} onChange={(e) => onChange(e.target.value)}
        required={required} placeholder={placeholder} disabled={disabled}
        className="field-input text-sm disabled:opacity-50 disabled:cursor-not-allowed"
      />
    </div>
  );
}

// ── Modal de criação de item ────────────────────────────────────────────────────
export function CreateAssetModal({ subcategory, onClose, onCreate, bulkEnabled = true }) {
  const [tombo, setTombo]           = useState("");
  const [hostname, setHostname]     = useState("");
  const [setor, setSetor]           = useState("");
  const [responsavel, setResp]      = useState("");
  const [notes, setNotes]           = useState("");
  const [attributes, setAttributes] = useState({});
  const [photoFile, setPhotoFile]   = useState(null);
  const [preview, setPreview]       = useState(null);
  const [quantity, setQuantity]     = useState("1");
  const [availableInStock, setAvailableInStock] = useState(false);
  const [saving, setSaving]         = useState(false);
  const [err, setErr]               = useState("");

  const qtyNum = Math.max(1, Number(quantity) || 1);
  const isBulk = bulkEnabled && qtyNum > 1;

  function setAttr(key, val) { setAttributes((p) => ({ ...p, [key]: val })); }
  function handlePhoto(file) {
    setPhotoFile(file);
    setPreview(file ? URL.createObjectURL(file) : null);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true); setErr("");
    try {
      const res = await api.post("/assets", {
        tombo: isBulk ? null : (tombo || null), hostname: isBulk ? null : (hostname || null),
        setor: setor || null, responsavel: responsavel || null,
        notes: notes || null, subcategoryId: subcategory.id, attributes,
        quantity: qtyNum, availableInStock,
      });
      let saved = res.data;
      if (photoFile && !isBulk) {
        const form = new FormData();
        form.append("photo", photoFile);
        const photoRes = await api.post(`/assets/${saved.id}/photo`, form, { headers: { "Content-Type": "multipart/form-data" } });
        saved = photoRes.data;
      }
      onCreate(saved);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao cadastrar item");
    } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="card w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600 dark:text-brand-400">
            <Package size={20} />
          </span>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Novo item — {subcategory.name}</h3>
            <p className="text-xs text-slate-500 dark:text-gray-400">Campos com * são obrigatórios</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {bulkEnabled && (
            <div>
              <label className="field-label">Quantidade</label>
              <input
                type="number" min="1" max="500" value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="field-input text-sm w-28"
              />
              {isBulk && (
                <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">
                  Serão criadas {qtyNum} unidades sem Tombo/Hostname (identificadores únicos por unidade).
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Tombo"    value={isBulk ? "" : tombo}    onChange={setTombo}    placeholder="Ex: 00123456" disabled={isBulk} />
            <Field label="Hostname / Nome" value={isBulk ? "" : hostname} onChange={setHostname} placeholder="Ex: PC-RH-01" disabled={isBulk} />
          </div>

          {subcategory.fields?.length > 0 && (
            <div className="border-t border-slate-100 dark:border-gray-700 pt-3 space-y-3">
              {subcategory.fields.map((field) => (
                <DynamicField key={field.key} field={field} value={attributes[field.key]} onChange={(v) => setAttr(field.key, v)} />
              ))}
            </div>
          )}

          {!isBulk && (
            <div>
              <label className="field-label">Foto do item <span className="text-slate-400 font-normal">(opcional — usa a foto padrão da subcategoria se não enviar)</span></label>
              <div className="flex items-center gap-3">
                {preview ? (
                  <div className="relative">
                    <img src={preview} alt="" className="h-14 w-14 rounded-lg object-cover border border-slate-200 dark:border-gray-700" />
                    <button type="button" onClick={() => handlePhoto(null)} title="Remover foto"
                      className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition">
                      <X size={11} />
                    </button>
                  </div>
                ) : (
                  <div className="h-14 w-14 rounded-lg border-2 border-dashed border-slate-200 dark:border-gray-700 flex items-center justify-center text-slate-300 dark:text-gray-600">
                    <ImageIcon size={18} />
                  </div>
                )}
                <label className="cursor-pointer text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline">
                  Selecionar imagem
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => handlePhoto(e.target.files[0] || null)} />
                </label>
              </div>
            </div>
          )}

          <div className="border-t border-slate-100 dark:border-gray-700 pt-3">
            <p className="text-xs font-medium text-slate-500 dark:text-gray-400 mb-2">Localização atual (opcional)</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SetorPicker value={setor} onChange={setSetor} />
              <ResponsavelPicker value={responsavel} onChange={setResp} />
            </div>
          </div>

          {bulkEnabled && (
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-gray-300 border-t border-slate-100 dark:border-gray-700 pt-3">
              <input type="checkbox" checked={availableInStock} onChange={(e) => setAvailableInStock(e.target.checked)}
                className="rounded border-slate-300 dark:border-gray-600 text-brand-600 focus:ring-brand-500" />
              Disponibilizar {qtyNum > 1 ? `${qtyNum} unidades` : "1 unidade"} no Estoque
            </label>
          )}

          <div>
            <label className="field-label">Observações</label>
            <textarea
              rows={2} value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="field-input text-sm resize-none"
              placeholder="Informações adicionais..."
            />
          </div>

          {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}

          <div className="flex gap-2 justify-end pt-1">
            <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
            <button
              type="submit" disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
            >
              {saving ? <Spinner className="h-4 w-4" /> : <Check size={14} />}
              Cadastrar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default CreateAssetModal;
