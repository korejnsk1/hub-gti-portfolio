import { useState } from "react";
import { Star, X } from "lucide-react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";

// Janela de avaliação do atendimento (abre sozinha quando o chamado concluído ainda não foi avaliado).

const LABELS = ["", "Muito ruim", "Ruim", "Regular", "Bom", "Excelente"];

export default function FeedbackForm({ ticketNumber, token, onSaved, onClose }) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  async function submit() {
    setErr("");
    setSaving(true);
    try {
      await api.post(`/tickets/track/${ticketNumber}/${token}/feedback`, { rating, comment });
      onSaved();
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao enviar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card w-full max-w-sm space-y-4 p-5" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-gray-100">Avalie o atendimento</h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">Sua opinião ajuda a melhorar o serviço</p>
        </div>
        {onClose && (
          <button onClick={onClose} aria-label="Fechar" className="shrink-0 text-slate-400 transition hover:text-slate-600 dark:hover:text-gray-300"><X size={16} /></button>
        )}
      </div>

      <div>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" aria-label={`${n} estrela${n > 1 ? "s" : ""}`} onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(0)} onClick={() => setRating(n)} className="transition-transform hover:scale-110">
              <Star size={28} className={`transition ${n <= (hover || rating) ? "fill-yellow-400 text-yellow-400" : "text-slate-200 dark:text-gray-700"}`} />
            </button>
          ))}
        </div>
        {(hover || rating) > 0 && <p className="mt-1 text-xs text-slate-500 dark:text-gray-400">{LABELS[hover || rating]}</p>}
      </div>

      <div>
        <label className="field-label">Comentário (opcional)</label>
        <textarea rows={3} placeholder="Conte como foi o atendimento..." className="field-input resize-none" value={comment} onChange={(e) => setComment(e.target.value)} />
      </div>

      {err && <p className="text-sm text-red-600 dark:text-red-400">{err}</p>}

      <button disabled={!rating || saving} onClick={submit} className="btn-primary">
        {saving ? <Spinner className="h-4 w-4 !text-white" /> : <Star size={15} />}
        {saving ? "Enviando..." : "Enviar avaliação"}
      </button>
    </div>
  );
}
