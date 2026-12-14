import { useEffect, useRef } from "react";
import { Ban, ChevronDown, ShieldCheck } from "lucide-react";
import CustomFields from "./CustomFields";
import EventRequestFields from "./EventRequestFields";
import ExtraFields from "./ExtraFields";
import { N1TipsBox } from "./Notices";
import { PERSONAL_DATA_FORMS } from "./forms";

// As opções (subcategorias) da categoria escolhida, em lista de seleção única. A opção marcada se
// expande ali mesmo com o que ela pede: dicas, campo livre, campos personalizados, formulário do
// tipo ou os dados da solicitação de evento.

export default function SubcategoryOptions({ t }) {
  const { category, subcategory, formType, subTips, subcatHasFreeText, form, blockMessage } = t;
  const extraRef = useRef(null);

  // Ao escolher uma opção, rola até o que ela pede
  useEffect(() => {
    if (!form.subcategoryId) return undefined;
    const id = setTimeout(() => extraRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    return () => clearTimeout(id);
  }, [form.subcategoryId]);

  return (
    <div className="space-y-2" role="radiogroup" aria-label="Opções">
      {category.subcategories.filter((s) => s.code !== "SIGED_SECTOR_CREATE").map((s) => {
        const selected = form.subcategoryId === s.id;
         const hasExtra = selected && !!(blockMessage || subcategory?.linkedOsTypeId || subTips.length > 0 || subcatHasFreeText || (formType && formType !== "none"));        return (
          <div key={s.id}>
            <label className={`flex cursor-pointer items-center gap-3 border p-3.5 transition ${
              selected
                ? `border-brand-500 bg-brand-50 ring-1 ring-brand-500/30 dark:bg-brand-900/20 ${hasExtra ? "rounded-t-xl" : "rounded-xl"}`
                : "rounded-xl border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:border-gray-700 dark:hover:border-gray-600 dark:hover:bg-gray-800"
            }`}>
              <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 transition ${selected ? "border-brand-600 bg-brand-600" : "border-slate-300 dark:border-gray-600"}`}>
                {selected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
              </span>
              <input type="radio" name="sub" className="sr-only" checked={selected} onChange={() => t.selectSub(s.id)} />
              <div className="min-w-0 flex-1">
                <span className="text-sm text-slate-700 dark:text-gray-200">{s.name}</span>
                {s.requiresApproval && !s.linkedOsTypeId && (
                  <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-700 ring-1 ring-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:ring-amber-700"><ShieldCheck size={9} /> Requer aprovação</span>
                )}
                {s.linkedOsTypeId && (
                  <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-xs text-violet-700 ring-1 ring-violet-200 dark:bg-violet-900/20 dark:text-violet-400 dark:ring-violet-700"><ShieldCheck size={9} /> Evento · Aprovação Setor + GTI</span>
                )}
              </div>
              {hasExtra && <ChevronDown size={16} className="shrink-0 text-brand-500 dark:text-brand-400" />}
            </label>

            {hasExtra && (
              <div ref={extraRef}  className="animate-slide-in -mt-px space-y-4 rounded-b-xl border border-t-0 border-brand-500 bg-brand-50/50 p-4 dark:border-brand-500/60 dark:bg-brand-900/10">
                {blockMessage && (
                  <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
                    <Ban size={16} className="mt-0.5 shrink-0" />
                    <p className="whitespace-pre-line">{blockMessage}</p>
                  </div>
                )}
                {subcategory?.linkedOsTypeId && <EventRequestFields osPreFill={t.osPreFill} setOsPreFill={t.setOsPreFill} linkedOsType={t.linkedOsType} />}
                {subTips.length > 0 && <N1TipsBox tips={subTips} title={subcategory.name} />}

                {subcatHasFreeText && (
                  <div className="space-y-1">
                    <label className="field-label">{subcategory.freeTextLabel || "Descreva a solicitação"} *</label>
                    <textarea rows={4} autoFocus className="field-input resize-none" placeholder="Descreva com o máximo de detalhes..." value={t.extraFields.subcatFreetext || ""} onChange={(e) => t.setExtraFields((prev) => ({ ...prev, subcatFreetext: e.target.value }))} />
                    <p className={`text-xs ${(t.extraFields.subcatFreetext?.length || 0) < 5 ? "text-amber-600 dark:text-amber-400" : "text-slate-400 dark:text-gray-500"}`}>{t.extraFields.subcatFreetext?.length || 0} / mínimo 5 caracteres</p>
                  </div>
                )}

                {formType === "custom" && <CustomFields fields={t.customFields} extraFields={t.extraFields} setExtraFields={t.setExtraFields} />}

                {formType === "whatsapp_print" && <ExtraFields formType="whatsapp_print" fields={t.extraFields} setFields={t.setExtraFields} departments={t.departments} wppPhone="" />}

                {!subcatHasFreeText && formType && formType !== "none" && formType !== "custom" && formType !== "whatsapp_print" && (
                  <div className="space-y-1">
                    <ExtraFields formType={formType} fields={t.extraFields} setFields={t.setExtraFields} departments={t.departments} wppPhone="" />
                    {PERSONAL_DATA_FORMS.has(formType) && (
                      <label className="mt-2 flex cursor-pointer items-start gap-2.5 border-t border-slate-100 pt-3 dark:border-gray-700">
                        <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded accent-brand-600" checked={t.dataConfirmed} onChange={(e) => t.setDataConfirmed(e.target.checked)} />
                        <span className="select-none text-xs text-slate-600 dark:text-gray-400">Confirmo que os dados acima são corretos para esta solicitação.</span>
                      </label>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
