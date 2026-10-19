import { MonitorSmartphone } from "lucide-react";

// ── AnyDesk step ─────────────────────────────────────────────────────────────
export default function AnyDeskStep({ value, onChange, description, onDescriptionChange }) {
  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-cyan-50 dark:bg-cyan-900/20 border border-cyan-200 dark:border-cyan-700 p-4 space-y-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-cyan-800 dark:text-cyan-300">
          <MonitorSmartphone size={16} />
          Como encontrar seu código AnyDesk
        </div>
        <ol className="text-xs text-cyan-700 dark:text-cyan-400 space-y-1 pl-1">
          <li>1. Abra o aplicativo <strong>AnyDesk</strong> no seu computador</li>
          <li>2. O código aparece no campo <strong>"Esta estação de trabalho"</strong></li>
          <li>3. Copie e cole o número no campo abaixo:</li>
        </ol>
      </div>
      <div>
        <label className="field-label">Seu código AnyDesk</label>
        <input
          className="field-input text-center text-lg font-mono tracking-widest"
          placeholder="Ex: 123 456 789"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^\d\s]/g, ""))}
          autoFocus maxLength={20} inputMode="numeric"
        />
        <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">Apenas números, como exibido no AnyDesk</p>
      </div>
      <div>
        <label className="field-label">Descreva o problema</label>
        <textarea
          rows={3}
          className="field-input resize-none"
          placeholder="Ex: Chrome não abre, preciso instalar um programa."
          value={description}
          onChange={(e) => onDescriptionChange(e.target.value)}
          required
        />
        {description.length > 0 && (
          <p className={`mt-1 text-xs ${description.length < 5 ? "text-amber-600 dark:text-amber-400" : "text-slate-400 dark:text-gray-500"}`}>
            {description.length < 5
              ? `${description.length} / 5 mínimo`
              : `${description.length} caracteres`}
          </p>
        )}
      </div>
      <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 px-4 py-3 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
        <span className="text-base shrink-0 mt-0.5">⚠️</span>
        <span>Ao abrir este chamado, deixe o AnyDesk aberto e aceite a solicitação de conexão assim que o técnico listar o chamado como em andamento.</span>
      </div>
    </div>
  );
}
