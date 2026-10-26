import { useState } from "react";
import { Settings2 } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { BulkDialog } from "../selection/BulkUi";
import { useTicketFlagOptions } from "./flags";

// Pausar um ou vários chamados escolhendo a flag (Nenhuma flag — a pausa comum, marcada por padrão —,
// Em manutenção ou uma personalizada) e o motivo, que o solicitante vê. Usado na tela do chamado, no quadro (arrastar para "Pausado") e no lote.

export function FlagPicker({ options, value, onChange }) {
  return (
    <div role="radiogroup" aria-label="Flag de pausa" className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const active = value === o.key;
        return (
          <button
            key={o.key} type="button" role="radio" aria-checked={active} onClick={() => onChange(o.key)} title={o.description || undefined}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset transition ${active ? "" : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50 dark:bg-gray-800 dark:text-gray-300 dark:ring-gray-700 dark:hover:bg-gray-700"}`}
            style={active ? { backgroundColor: `${o.color}1f`, color: o.color, boxShadow: `inset 0 0 0 1.5px ${o.color}` } : undefined}
          >
            {o.none
              ? <span className="h-2 w-2 shrink-0 rounded-full border-[1.5px]" style={{ borderColor: o.color }} />
              : <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: o.color }} />} {o.label}
          </button>
        );
      })}
    </div>
  );
}

// `change`: o chamado já está pausado e só troca a flag (vem com a atual e o motivo atual preenchidos)
export default function PauseFlagDialog({ title, subtitle, initial = "pause", initialReason = "", change = false, busy, onClose, onConfirm }) {
  const { user } = useAuth();
  const options = useTicketFlagOptions();
  const [key, setKey] = useState(initial);
  const [reason, setReason] = useState(initialReason ?? "");
  const option = options.find((o) => o.key === key) ?? options[0];
  return (
    <BulkDialog
      title={title ?? (change ? "Trocar flag" : "Pausar chamado")} subtitle={subtitle} onClose={onClose} onConfirm={() => onConfirm(option, reason.trim())} busy={busy}
      confirmLabel={change ? "Trocar flag" : option.key === "maintenance" ? "Colocar em manutenção" : "Pausar"}
      confirmDisabled={change && option.key === initial && reason.trim() === (initialReason ?? "").trim()}
    >
      {change && <p className="-mt-1 mb-3 text-xs text-slate-500 dark:text-gray-400">O chamado continua pausado: o tempo de pausa segue contando e “Retomar” volta para onde estava.</p>}
      <div className="space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="field-label !mb-0">Flag</span>
            {user?.role === "ADMIN" && <Link to="/painel/flags" className="inline-flex items-center gap-1 text-[11px] text-brand-600 hover:underline dark:text-brand-400"><Settings2 size={11} /> Gerenciar flags</Link>}
          </div>
          <FlagPicker options={options} value={option.key} onChange={setKey} />
          {option.description && <p className="text-xs text-slate-500 dark:text-gray-400">{option.description}</p>}
        </div>
        <div>
          <label className="field-label" htmlFor="pause-reason">Motivo (opcional, o solicitante vê)</label>
          <textarea id="pause-reason" rows={3} autoFocus className="field-input resize-none" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: aguardando peça" />
        </div>
      </div>
    </BulkDialog>
  );
}
