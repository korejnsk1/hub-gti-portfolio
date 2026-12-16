import { useState } from "react";
import { Ban, Check, X } from "lucide-react";
import { Spinner } from "../../components/ui";
import { useToast } from "../../context/ToastContext";
import backdropClose from "../../lib/backdropClose";
import BlockRulesEditor from "./BlockRulesEditor";
import { parseBlockRules, sanitizeBlockRules } from "../newTicket/textBlockRules";

// Bloqueios universais: valem para todas as subcategorias da categoria (e para a descrição livre,
// quando a categoria é de texto livre). Lidos depois das regras de cada subcategoria.
export default function CategoryBlockRulesModal({ cat, onSave, onClose }) {
  const addToast = useToast();
  const [rules, setRules] = useState(() => parseBlockRules(cat.blockRules));
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    const checked = sanitizeBlockRules(rules);
    if (checked.error) { addToast({ message: checked.error, type: "error" }); return; }
    setSaving(true);
    const ok = await onSave(checked.rules);
    setSaving(false);
    if (ok) onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" {...backdropClose(onClose, { keep: true })}>
      <div className="card w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-gray-100">
              <Ban size={15} className="text-red-500" /> Bloqueios universais
            </h3>
            <p className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">{cat.name}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-gray-700 transition"><X size={14} /></button>
        </div>

        <p className="text-xs text-slate-500 dark:text-gray-400 leading-relaxed">
          Estas regras valem para <strong className="font-medium text-slate-700 dark:text-gray-200">todas as subcategorias</strong> desta
          categoria{cat.allowsFreeText ? " (aqui, para a descrição livre)" : ""}. As regras próprias de cada subcategoria são lidas antes:
          uma exceção “Permitir” da subcategoria passa na frente de um bloqueio universal.
        </p>

        <BlockRulesEditor rules={rules} onChange={setRules} />

        <div className="flex gap-2 justify-end pt-1 border-t border-slate-100 dark:border-gray-700">
          <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
          <button type="button" onClick={handleSave} disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60">
            {saving ? <Spinner className="h-4 w-4" /> : <Check size={14} />} Salvar
          </button>
        </div>
      </div>
    </div>
  );
}
