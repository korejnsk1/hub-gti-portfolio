import { useEffect, useState } from "react";
import { Plus, Check, X, Lightbulb, Ban } from "lucide-react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import { useToast } from "../../context/ToastContext";
import { NUCLEO_OPTIONS, PRIORITY_OPTIONS, FORM_TYPE_OPTIONS } from "./constants";
import SlaSummary from "../sla/SlaSummary";
import { DropLine, ToggleRow } from "./widgets";
import useDragReorder from "./useDragReorder";
import { CustomFieldRow } from "./CustomFields";
import backdropClose from "../../lib/backdropClose";
import BlockRulesEditor from "./BlockRulesEditor";
import { parseBlockRules, sanitizeBlockRules } from "../newTicket/textBlockRules";

export default function SubEditModal({ sub, cat, onClose, onUpdate }) {
  const addToast = useToast();
  const [name,                  setName]                  = useState(sub.name);
  const [priority,              setPriority]              = useState(sub.defaultPriority ?? "MEDIUM");
  const [nucleo,                setNucleo]                = useState(sub.nucleoResponsavel ?? "");
  const [requiresApproval,      setRequiresApproval]      = useState(sub.requiresApproval ?? false);
  const [dualApproval,          setDualApproval]          = useState(sub.dualApproval ?? false);
  const [requiresPresential,    setRequiresPresential]    = useState(sub.requiresPresential ?? true);
  const [requiresCauseSolution, setRequiresCauseSolution] = useState(sub.requiresCauseSolution ?? true);
  const [allowsFreeText,        setAllowsFreeText]        = useState(sub.allowsFreeText ?? false);
  const [freeTextLabel,         setFreeTextLabel]         = useState(sub.freeTextLabel ?? "");
  const [formTypeVal,           setFormTypeVal]           = useState(sub.formType ?? "");
  const [customFieldsList,      setCustomFieldsList]      = useState(() => {
    try {
      const parsed = sub.customFields ? JSON.parse(sub.customFields) : [];
      // garante id estável para cada campo (evita remount ao digitar label)
      return parsed.map((f, i) => ({ id: f.id || `cf_${Date.now()}_${i}`, ...f }));
    } catch { return []; }
  });
  const [linkedOsTypeId, setLinkedOsTypeId] = useState(sub.linkedOsTypeId ? String(sub.linkedOsTypeId) : "");
  const [osTypes,        setOsTypes]        = useState([]);
  const [blockRules, setBlockRules] = useState(() => parseBlockRules(sub.blockRules));
  const [n1Tips,   setN1Tips]   = useState(sub.n1Tips ? JSON.parse(sub.n1Tips).join("\n") : "");
  const [saving,   setSaving]   = useState(false);

  useEffect(() => {
    api.get("/work-order-types").then((r) => setOsTypes(r.data ?? [])).catch(() => {});
  }, []);

  const { listRef: fieldListRef, startDrag: startFieldDrag, fromIdx: fieldFromIdx, overIdx: fieldOverIdx } =
    useDragReorder(customFieldsList, setCustomFieldsList);

  function addCustomField() {
    const ts = Date.now();
    setCustomFieldsList(prev => [...prev, { id: `cf_${ts}`, key: `campo_${ts}`, label: "", type: "text", required: false, options: [] }]);
  }

  async function handleSave() {
    const trimmedName = name.trim();
    if (!trimmedName) { addToast({ message: "Nome obrigatório", type: "error" }); return; }
    if (formTypeVal === "custom" && customFieldsList.some(f => !f.label.trim())) {
      addToast({ message: "Todos os campos personalizados precisam de um label", type: "error" }); return;
    }
    const checkedRules = sanitizeBlockRules(blockRules);
    if (checkedRules.error) { addToast({ message: checkedRules.error, type: "error" }); return; }
    setSaving(true);
    try {
      const lines   = n1Tips.split("\n").map((s) => s.trim()).filter(Boolean);
      const n1Json  = lines.length > 0 ? JSON.stringify(lines) : null;
      const cfJson  = (formTypeVal === "custom" && customFieldsList.length > 0)
        ? JSON.stringify(customFieldsList) : null;

      const res = await api.patch(`/categories/${cat.id}/subcategories/${sub.id}`, {
        name: trimmedName, defaultPriority: priority,
        nucleoResponsavel: nucleo || null,
        requiresApproval, dualApproval, requiresPresential, requiresCauseSolution,
        allowsFreeText,
        freeTextLabel: formTypeVal === "whatsapp_print"
          ? (freeTextLabel.replace(/\D/g, "") || null)
          : (allowsFreeText ? freeTextLabel.trim() || null : null),
        formType: formTypeVal || null, customFields: cfJson,
        n1Tips: n1Json,
        blockRules: checkedRules.rules,
        linkedOsTypeId: linkedOsTypeId ? Number(linkedOsTypeId) : null,
      });
      onUpdate(res.data);
      addToast({ message: "Subcategoria salva", type: "success" });
      onClose();
    } catch (e) {
      addToast({ message: e.response?.data?.error || "Erro ao salvar", type: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" {...backdropClose(onClose, { keep: true })}>
      <div className="card w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5">

        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Editar subcategoria</h3>
            <p className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">{sub.name}</p>
          </div>
          <button onClick={onClose} className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-gray-700 transition"><X size={14} /></button>
        </div>

        {/* Nome */}
        <div>
          <label className="field-label">Nome *</label>
          <input autoFocus className="field-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} onKeyDown={(e) => e.key === "Enter" && handleSave()} />
        </div>

        {/* Prioridade + Núcleo + SLA */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="field-label">Prioridade padrão</label>
            <div className="flex flex-wrap gap-1 mt-1">
              {PRIORITY_OPTIONS.map((opt) => (
                <button key={opt.value} type="button" onClick={() => setPriority(opt.value)}
                  className={`rounded-full border text-[11px] font-semibold transition px-2 py-0.5 ${priority === opt.value ? `${opt.active} border-transparent` : `${opt.cls} border-transparent hover:opacity-80`}`}>
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-3">
            <div>
              <label className="field-label">Núcleo responsável</label>
              <select className="field-input" value={nucleo} onChange={(e) => setNucleo(e.target.value)}>
                <option value="">Sem núcleo definido</option>
                {NUCLEO_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <SlaSummary category={cat} subcategory={sub} priority={priority} newTab />
          </div>
        </div>

        {/* Comportamento */}
        <div>
          <p className="text-[11px] font-semibold text-slate-400 dark:text-gray-500 uppercase tracking-wide mb-2">Comportamento</p>
          <div className="space-y-2">
            <ToggleRow label="Requer aprovação do Chefe de Setor" description="Chamado fica em PENDENTE até aprovação antes de avançar" checked={requiresApproval} onChange={(v) => { setRequiresApproval(v); if (!v) { setDualApproval(false); setLinkedOsTypeId(""); } }} />
            {requiresApproval && <ToggleRow label="Aprovação dupla (remanejamento)" description="Exige dois chefes de setor diferentes — para movimentação entre setores" checked={dualApproval} onChange={setDualApproval} indent />}
            {requiresApproval && (
              <div className="ml-6 space-y-1">
                <label className="field-label text-[11px]">OS vinculada <span className="font-normal text-slate-400">(Solicitação de Evento)</span></label>
                <p className="text-[11px] text-slate-400 dark:text-gray-500 -mt-0.5 mb-1">Ao definir uma OS, a aprovação passa a ser dupla (Setor + GTI) e a OS é criada automaticamente na aprovação total.</p>
                <select
                  value={linkedOsTypeId}
                  onChange={(e) => setLinkedOsTypeId(e.target.value)}
                  className="field-input text-sm py-1.5"
                >
                  <option value="">Nenhuma (aprovação simples)</option>
                  {osTypes.filter((t) => t.active).map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
            )}
            <ToggleRow label="Atendimento presencial" description="Habilita transição EN_ROUTE (técnico se desloca ao local)" checked={requiresPresential} onChange={setRequiresPresential} />
            <ToggleRow label="Obrigar Causa e Solução ao concluir" description="Técnico precisa preencher Causa e Solução antes de fechar" checked={requiresCauseSolution} onChange={setRequiresCauseSolution} />
            {formTypeVal !== "whatsapp_print" && (
              <>
                <ToggleRow label="Campo de texto livre complementar" description="Textarea extra no formulário, abaixo do formulário principal" checked={allowsFreeText} onChange={setAllowsFreeText} />
                {allowsFreeText && (
                  <div className="ml-6 space-y-1">
                    <label className="field-label text-[11px]">Label do campo <span className="font-normal text-slate-400">(opcional)</span></label>
                    <input className="field-input text-sm py-1.5" placeholder='Ex: "Descreva o equipamento com defeito"' value={freeTextLabel} onChange={(e) => setFreeTextLabel(e.target.value)} maxLength={100} />
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Formulário extra */}
        <div>
          <p className="text-[11px] font-semibold text-slate-400 dark:text-gray-500 uppercase tracking-wide mb-2">Formulário extra</p>
          <div className="space-y-3">
            <div>
              <label className="field-label">Tipo de formulário</label>
              <select className="field-input" value={formTypeVal} onChange={(e) => { setFormTypeVal(e.target.value); if (e.target.value !== "custom") setCustomFieldsList([]); }}>
                {FORM_TYPE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <p className="text-[10px] text-slate-400 dark:text-gray-500 mt-1">
                Define os campos exibidos no formulário de chamado ao selecionar esta subcategoria.
              </p>
            </div>

            {formTypeVal === "whatsapp_print" && (
              <div>
                <label className="field-label">Número WhatsApp da GTI *</label>
                <input
                  className="field-input"
                  placeholder="Ex: 559281234567 (DDI+DDD+número, sem espaços)"
                  value={freeTextLabel}
                  onChange={(e) => setFreeTextLabel(e.target.value.replace(/\D/g, ""))}
                  inputMode="numeric"
                />
                <p className="text-[10px] text-slate-400 dark:text-gray-500 mt-1">
                  Formato internacional sem "+" — ex: <strong>559281234567</strong>. O solicitante verá um botão para abrir direto no WhatsApp.
                </p>
              </div>
            )}

            {formTypeVal === "custom" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-slate-600 dark:text-gray-300">Campos personalizados</p>
                  <button onClick={addCustomField}
                    className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-brand-50 dark:bg-brand-900/20 text-brand-700 dark:text-brand-400 hover:bg-brand-100 dark:hover:bg-brand-900/40 transition font-medium">
                    <Plus size={11} /> Adicionar campo
                  </button>
                </div>
                {customFieldsList.length === 0 ? (
                  <p className="text-xs text-slate-400 dark:text-gray-500 italic text-center py-3 border border-dashed border-slate-200 dark:border-gray-700 rounded-xl">
                    Nenhum campo. Clique em "Adicionar campo".
                  </p>
                ) : (
                  <div ref={fieldListRef} className="space-y-2">
                    {customFieldsList.map((field, idx) => (
                      <div key={field.id}>
                        <DropLine show={fieldFromIdx !== null && fieldOverIdx === idx && fieldFromIdx > idx} />
                        <CustomFieldRow
                          field={field}
                          isDragging={fieldFromIdx === idx}
                          onGripPointerDown={(e) => startFieldDrag(e, idx)}
                          onChange={(updated) => setCustomFieldsList(prev => prev.map((f, i) => i === idx ? updated : f))}
                          onRemove={() => setCustomFieldsList(prev => prev.filter((_, i) => i !== idx))}
                        />
                        <DropLine show={fieldFromIdx !== null && fieldOverIdx === idx && fieldFromIdx < idx} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Bloqueio por texto */}
        <div>
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400 dark:text-gray-500 uppercase tracking-wide mb-1">
            <Ban size={11} className="text-red-500" /> Bloqueio por texto
          </p>
          <p className="text-[11px] text-slate-400 dark:text-gray-500 mb-2">
            Impede a abertura do chamado quando a descrição casar com uma regex, mostrando a mensagem da regra.
            Estas são lidas antes dos bloqueios universais da categoria (botão “Bloqueios” ao lado de Pré-visualizar).
          </p>
          <BlockRulesEditor rules={blockRules} onChange={setBlockRules} />
        </div>

        {/* Dicas N1 */}
        <div>
          <label className="field-label flex items-center gap-1.5">
            <Lightbulb size={12} className="text-amber-500" />
            Dicas N1 <span className="font-normal text-slate-400 dark:text-gray-500">(uma por linha)</span>
          </label>
          <textarea rows={3} className="field-input resize-none text-sm"
            placeholder={"Ex:\nReinicie o computador e tente novamente\nVerifique se o cabo está conectado"}
            value={n1Tips} onChange={(e) => setN1Tips(e.target.value)} />
          <p className="text-[10px] text-slate-400 dark:text-gray-500 mt-1">
            Cada linha vira uma dica numerada exibida ao solicitante antes de abrir o chamado.
          </p>
        </div>

        <div className="flex gap-2 justify-end pt-1 border-t border-slate-100 dark:border-gray-700">
          <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
          <button type="button" onClick={handleSave} disabled={saving || !name.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60">
            {saving ? <Spinner className="h-4 w-4" /> : <Check size={14} />} Salvar
          </button>
        </div>
      </div>
    </div>
  );
}
