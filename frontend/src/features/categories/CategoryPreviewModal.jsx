import { useState } from "react";
import { X, Lightbulb, ShieldCheck, AlignLeft, Eye, Layout } from "lucide-react";
import { FORM_TYPE_LABELS, getCatIcon, getCatColor } from "./constants";
import backdropClose from "../../lib/backdropClose";

// ── Dicas N1 simplificado (para preview) ─────────────────────────────────────
function N1TipsPreview({ tips, title }) {
  return (
    <div className="rounded-xl border border-amber-200 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-900/15 px-3 py-2.5 space-y-1.5 mb-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
        <Lightbulb size={12} /> Antes de continuar — {title}
      </div>
      <ul className="space-y-1">
        {tips.map((tip, i) => (
          <li key={i} className="flex items-start gap-1.5 text-xs text-amber-800 dark:text-amber-300">
            <span className="mt-0.5 shrink-0 w-4 h-4 rounded-full bg-amber-200 dark:bg-amber-800/60 text-amber-700 dark:text-amber-300 font-bold flex items-center justify-center text-[10px]">{i + 1}</span>
            {tip}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── Modal de preview ──────────────────────────────────────────────────────────
export default function CategoryPreviewModal({ cat, onClose }) {
  const [selectedSubId, setSelectedSubId] = useState(null);
  const selectedSub = cat.subcategories?.find(s => s.id === selectedSubId);
  const catN1Tips   = cat.n1Tips ? (() => { try { return JSON.parse(cat.n1Tips); } catch { return []; } })() : [];
  const subN1Tips   = selectedSub?.n1Tips ? (() => { try { return JSON.parse(selectedSub.n1Tips); } catch { return []; } })() : [];
  const subFormType = selectedSub?.formType || null;
  const customFields = (subFormType === "custom" && selectedSub?.customFields)
    ? (() => { try { return JSON.parse(selectedSub.customFields); } catch { return []; } })()
    : [];

  function renderFormPreview() {
    if (!selectedSub) return null;
    if (selectedSub.allowsFreeText && !subFormType) {
      return (
        <div className="rounded-xl border border-slate-200 dark:border-gray-700 p-3 mt-2 space-y-1">
          <label className="field-label text-xs">{selectedSub.freeTextLabel || "Descreva a solicitação"} *</label>
          <div className="field-input bg-slate-50 dark:bg-gray-800 text-slate-400 dark:text-gray-500 text-xs italic min-h-[60px] flex items-start pt-1.5">
            Descreva com o máximo de detalhes...
          </div>
        </div>
      );
    }
    if (subFormType === "freetext") {
      return (
        <div className="rounded-xl border border-slate-200 dark:border-gray-700 p-3 mt-2 space-y-1">
          <label className="field-label text-xs">Descreva a solicitação *</label>
          <div className="field-input bg-slate-50 dark:bg-gray-800 text-slate-400 dark:text-gray-500 text-xs italic min-h-[60px] flex items-start pt-1.5">
            Descreva com o máximo de detalhes...
          </div>
        </div>
      );
    }
    if (subFormType === "custom" && customFields.length > 0) {
      return (
        <div className="rounded-xl border border-slate-200 dark:border-gray-700 p-3 mt-2 space-y-2">
          {customFields.map(f => (
            <div key={f.key}>
              <label className="field-label text-xs">{f.label} {f.required && <span className="text-red-500">*</span>}</label>
              {f.type === "select" ? (
                <div className="field-input bg-slate-50 dark:bg-gray-800 text-slate-400 dark:text-gray-500 text-xs italic">
                  Selecione: {(f.options || []).join(", ") || "sem opções"}
                </div>
              ) : f.type === "textarea" ? (
                <div className="field-input bg-slate-50 dark:bg-gray-800 text-slate-400 dark:text-gray-500 text-xs italic min-h-[50px]">
                  Texto longo...
                </div>
              ) : (
                <div className="field-input bg-slate-50 dark:bg-gray-800 text-slate-400 dark:text-gray-500 text-xs italic">
                  {f.type === "number" ? "Ex: 123" : "Texto..."}
                </div>
              )}
            </div>
          ))}
        </div>
      );
    }
    if (subFormType && !["none"].includes(subFormType)) {
      return (
        <div className="rounded-xl border border-slate-100 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 p-3 mt-2">
          <p className="text-xs text-slate-500 dark:text-gray-400">
            Formulário: <span className="font-medium text-slate-700 dark:text-gray-200">{FORM_TYPE_LABELS[subFormType] || subFormType}</span>
          </p>
          <p className="text-[10px] text-slate-400 dark:text-gray-500 mt-1">Formulário predefinido do sistema</p>
        </div>
      );
    }
    return null;
  }

  const CatIcon = getCatIcon(cat);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" {...backdropClose(onClose)}>
      <div className="card w-full max-w-lg max-h-[85vh] overflow-y-auto">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-gray-700">
          <div className="flex items-center gap-2">
            <Eye size={15} className="text-brand-500 dark:text-brand-400" />
            <span className="font-semibold text-sm text-slate-800 dark:text-gray-100">Preview — visão do solicitante</span>
          </div>
          <button onClick={onClose} className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-gray-700 transition"><X size={14} /></button>
        </div>

        <div className="p-5 space-y-4">
          {/* Banner de contexto */}
          <div className="rounded-xl border border-brand-200 dark:border-brand-700/60 bg-brand-50 dark:bg-brand-900/10 px-3 py-2 flex items-center gap-2">
            <Layout size={13} className="text-brand-500 shrink-0" />
            <p className="text-xs text-brand-700 dark:text-brand-300">Simulação da tela "Detalhes" do formulário de chamado</p>
          </div>

          {/* Tela simulada */}
          <div className="rounded-xl border-2 border-dashed border-slate-200 dark:border-gray-700 p-4 space-y-3">
            {/* Dicas N1 da categoria (só para freeText) */}
            {cat.allowsFreeText && catN1Tips.length > 0 && (
              <N1TipsPreview tips={catN1Tips} title={cat.name} />
            )}

            {/* Header da tela */}
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${getCatColor(cat)}`}>
                  <CatIcon size={14} />
                </span>
                <h3 className="text-sm font-semibold text-slate-800 dark:text-gray-100">{cat.name}</h3>
              </div>
              <p className="text-xs text-slate-400 dark:text-gray-500">
                {cat.allowsFreeText ? "Descreva o problema com detalhes" : "Selecione a opção que mais se encaixa"}
              </p>
            </div>

            {/* Texto livre (categoria) */}
            {cat.allowsFreeText && (
              <div className="space-y-1">
                <label className="field-label text-xs">Descrição do problema</label>
                <div className="field-input bg-slate-50 dark:bg-gray-800 text-slate-400 dark:text-gray-500 text-xs italic min-h-[80px] flex items-start pt-1.5">
                  Descreva o problema com o máximo de detalhes possível...
                </div>
              </div>
            )}

            {/* Subcategorias */}
            {!cat.allowsFreeText && (
              <div className="space-y-1.5">
                {(cat.subcategories || []).length === 0 ? (
                  <p className="text-xs text-slate-400 italic text-center py-3">Nenhuma subcategoria cadastrada</p>
                ) : (cat.subcategories || []).map(sub => (
                  <button
                    key={sub.id}
                    onClick={() => setSelectedSubId(sub.id === selectedSubId ? null : sub.id)}
                    className={`w-full flex items-center gap-3 rounded-xl border cursor-pointer p-3 text-left transition ${
                      sub.id === selectedSubId
                        ? "border-brand-500 bg-brand-50 dark:bg-brand-900/20 ring-1 ring-brand-500/30"
                        : "border-slate-200 dark:border-gray-700 hover:border-slate-300 dark:hover:border-gray-600 hover:bg-slate-50 dark:hover:bg-gray-800"
                    }`}
                  >
                    <div className={`h-4 w-4 shrink-0 rounded-full border-2 flex items-center justify-center ${
                      sub.id === selectedSubId ? "border-brand-600 bg-brand-600" : "border-slate-300 dark:border-gray-600"
                    }`}>
                      {sub.id === selectedSubId && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <span className="text-sm text-slate-700 dark:text-gray-200">{sub.name}</span>
                      {sub.requiresApproval && (
                        <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-900/20 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-400 ring-1 ring-amber-200 dark:ring-amber-700">
                          <ShieldCheck size={9} /> Requer aprovação
                        </span>
                      )}
                    </div>
                    {/* Badges de info da sub */}
                    <div className="flex items-center gap-1 text-[10px] text-slate-400">
                      {sub.slaHours && <span>{sub.slaHours}h</span>}
                      {(sub.formType || sub.allowsFreeText) && <AlignLeft size={10} className="text-blue-400" />}
                    </div>
                  </button>
                ))}

                {/* Detalhe da subcategoria selecionada */}
                {selectedSub && (
                  <div className="space-y-1 pt-1">
                    {subN1Tips.length > 0 && <N1TipsPreview tips={subN1Tips} title={selectedSub.name} />}
                    {renderFormPreview()}
                    {selectedSub.allowsFreeText && (selectedSub.formType && selectedSub.formType !== "freetext") && (
                      <div className="rounded-xl border border-slate-200 dark:border-gray-700 p-3 mt-1 space-y-1">
                        <label className="field-label text-xs">{selectedSub.freeTextLabel || "Descreva a solicitação"} (complementar)</label>
                        <div className="field-input bg-slate-50 dark:bg-gray-800 text-slate-400 text-xs italic min-h-[50px]">
                          Textarea complementar...
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <p className="text-[10px] text-slate-400 dark:text-gray-500 text-center">
            Clique em uma subcategoria para ver o formulário que aparecerá ao solicitante
          </p>
        </div>
      </div>
    </div>
  );
}
