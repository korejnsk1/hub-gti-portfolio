import { UserPlus } from "lucide-react";
import DeptSelect from "./DeptSelect";

// "Este chamado é para outra pessoa?": quem abre fica como responsável pela abertura e informa os
// dados de quem tem o problema (nome e setor são obrigatórios).

export default function BeneficiaryBox({ open, onToggle, value, onChange, departments }) {
  return (
    <section aria-label="Chamado para outra pessoa" className="rounded-xl border border-slate-200 dark:border-gray-700">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={`flex w-full items-center justify-between bg-slate-50 px-4 py-3 text-left transition hover:bg-slate-100 dark:bg-gray-800/50 dark:hover:bg-gray-800 ${open ? "rounded-t-xl" : "rounded-xl"}`}
      >
        <span className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-gray-200">
          <UserPlus size={15} className={open ? "text-brand-600 dark:text-brand-400" : "text-slate-400"} />
          Este chamado é para outra pessoa?
        </span>
        <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${open ? "bg-brand-600" : "bg-slate-200 dark:bg-gray-600"}`}>
          <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${open ? "translate-x-4" : "translate-x-0.5"}`} />
        </span>
      </button>

      {open && (
        <div className="motion-rise space-y-3 border-t border-slate-100 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
          <p className="text-xs text-slate-500 dark:text-gray-400">Preencha os dados de quem tem o problema. Você será registrado como responsável pela abertura.</p>
          <div>
            <label htmlFor="bn-name" className="field-label">Nome do solicitante *</label>
            <input id="bn-name" className="field-input" placeholder="Nome completo" value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} autoFocus />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="bn-tel" className="field-label">Telefone</label>
              <input id="bn-tel" className="field-input" placeholder="Ex: 123456" value={value.telefone} onChange={(e) => onChange({ ...value, telefone: e.target.value })} />
            </div>
            <div>
              <label htmlFor="bn-mail" className="field-label">E-mail</label>
              <input id="bn-mail" className="field-input" type="email" placeholder="email@orgao.gov.br" value={value.email} onChange={(e) => onChange({ ...value, email: e.target.value })} />
            </div>
          </div>
          <div>
            <span className="field-label">Setor *</span>
            <DeptSelect
              value={value.deptId}
              onChange={(id) => onChange({ ...value, deptId: id, dept: departments.find((d) => d.id === id)?.name || "" })}
              departments={departments}
              placeholder="Selecione o setor..."
            />
          </div>
        </div>
      )}
    </section>
  );
}
