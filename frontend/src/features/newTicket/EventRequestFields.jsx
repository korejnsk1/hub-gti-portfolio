import { ShieldCheck } from "lucide-react";
import OsImageField from "./OsImageField";

// Solicitação de evento: o chamado carrega os dados da OS que será criada depois da aprovação do
// chefe de setor e da GTI. Os campos vêm do tipo de OS ligado à subcategoria.

function Field({ field, val, setVal }) {
  if (field.type === "image") return <OsImageField label={field.label} required={field.required} value={val} onChange={setVal} />;
  if (field.type === "checkbox") {
    return (
      <div className="flex items-center gap-2 pt-1">
        <input type="checkbox" id={`field-${field.key}`} checked={!!val} onChange={(e) => setVal(e.target.checked)} className="h-4 w-4 rounded" />
        <label htmlFor={`field-${field.key}`} className="text-sm text-slate-700 dark:text-gray-300">{field.label} {field.required && <span className="text-red-500">*</span>}</label>
      </div>
    );
  }
  return (
    <div>
      <label className="field-label">{field.label} {field.required && <span className="text-red-500">*</span>}</label>
      {field.type === "select" ? (
        <select value={val} onChange={(e) => setVal(e.target.value)} className="field-input">
          <option value="">Selecione...</option>
          {(field.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : field.type === "multiselect" ? (
        !field.options || field.options.length === 0 ? (
          <p className="text-xs italic text-slate-400 dark:text-gray-500">Nenhuma opção configurada para este campo.</p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {field.options.map((opt) => {
              const arr = Array.isArray(val) ? val : [];
              const checked = arr.includes(opt);
              return (
                <label key={opt} className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm transition ${checked ? "border-brand-400 bg-brand-50 text-brand-700 dark:border-brand-600 dark:bg-brand-900/20 dark:text-brand-300" : "border-slate-200 text-slate-600 dark:border-gray-700 dark:text-gray-300"}`}>
                  <input type="checkbox" checked={checked} onChange={() => setVal(checked ? arr.filter((o) => o !== opt) : [...arr, opt])} className="h-3.5 w-3.5 rounded" />
                  {opt}
                </label>
              );
            })}
          </div>
        )
      ) : field.type === "date" ? (
        <input type="date" value={val} onChange={(e) => setVal(e.target.value)} className="field-input" />
      ) : field.type === "datetime" ? (
        <input type="datetime-local" value={val} onChange={(e) => setVal(e.target.value)} className="field-input" />
      ) : field.type === "textarea" ? (
        <textarea rows={3} value={val} onChange={(e) => setVal(e.target.value)} className="field-input resize-none" />
      ) : (
        <input type={field.type === "number" ? "number" : "text"} value={val} onChange={(e) => setVal(e.target.value)} className="field-input" />
      )}
    </div>
  );
}

export default function EventRequestFields({ osPreFill, setOsPreFill, linkedOsType }) {
  return (
    <div className="space-y-4 rounded-xl border border-violet-200 bg-violet-50/60 p-4 dark:border-violet-700 dark:bg-violet-900/10">
      <div className="flex items-start gap-3">
        <ShieldCheck size={16} className="mt-0.5 shrink-0 text-violet-500" />
        <div>
          <p className="text-sm font-semibold text-violet-800 dark:text-violet-300">Solicitação de Evento</p>
          <p className="mt-0.5 text-xs text-violet-600 dark:text-violet-400">Preencha os dados abaixo. Após aprovação do Chefe de Setor e da GTI, a OS será criada automaticamente com essas informações.</p>
        </div>
      </div>
      <div>
        <label className="field-label">Descrição do evento / problema <span className="text-red-500">*</span></label>
        <textarea rows={3} className="field-input resize-none" placeholder="Descreva o evento, o local, a data e o que é necessário..." value={osPreFill.problema} onChange={(e) => setOsPreFill((p) => ({ ...p, problema: e.target.value }))} />
      </div>
      {(linkedOsType?.fields ?? []).map((field) => (
        <Field key={field.key} field={field} val={osPreFill.formData[field.key] ?? ""} setVal={(v) => setOsPreFill((p) => ({ ...p, formData: { ...p.formData, [field.key]: v } }))} />
      ))}
    </div>
  );
}
