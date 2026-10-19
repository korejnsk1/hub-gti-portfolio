import { useState } from "react";
import { Ban, Star } from "lucide-react";
import { api } from "../../lib/api";

// ── Comentário de avaliação, com resposta do admin ────────────────────────────
export default function FeedbackCommentCard({ c, onResponded, onVoided }) {
  const [editing, setEditing] = useState(false);
  const [text,    setText]    = useState(c.adminResponse || "");
  const [saving,  setSaving]  = useState(false);
  const [error,   setError]   = useState("");
  const [confirmingVoid, setConfirmingVoid] = useState(false);
  const [voiding,        setVoiding]        = useState(false);
  const [voidError,      setVoidError]      = useState("");

  async function save() {
    setSaving(true); setError("");
    try {
      const { data } = await api.patch(`/analytics/feedback/${c.id}/response`, { response: text });
      onResponded(c.id, data);
      setEditing(false);
    } catch {
      setError("Não foi possível salvar a resposta.");
    } finally {
      setSaving(false);
    }
  }

  function cancel() {
    setText(c.adminResponse || "");
    setEditing(false);
    setError("");
  }

  async function confirmVoid() {
    setVoiding(true); setVoidError("");
    try {
      await api.delete(`/analytics/feedback/${c.id}`);
      onVoided(c.id);
    } catch {
      setVoidError("Não foi possível anular a avaliação.");
      setVoiding(false);
    }
  }

  return (
    <div className="rounded-xl border border-slate-100 dark:border-gray-800 bg-slate-50 dark:bg-gray-800/50 px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
            <div className="flex gap-0.5">
              {[1,2,3,4,5].map((n) => (
                <Star
                  key={n}
                  size={12}
                  className={n <= c.rating ? "fill-amber-400 text-amber-400" : "text-slate-200 dark:text-gray-600"}
                />
              ))}
            </div>
            <span className={`text-xs font-bold ${c.rating >= 4 ? "text-emerald-600 dark:text-emerald-400" : c.rating === 3 ? "text-amber-600 dark:text-amber-400" : "text-red-600 dark:text-red-400"}`}>
              {c.rating}/5
            </span>
            {c.ticketNumber && (
              <span className="font-mono text-[11px] text-slate-400 dark:text-gray-500">
                #{c.ticketNumber}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-700 dark:text-gray-200 italic">"{c.comment}"</p>
          <div className="mt-1.5 flex gap-2 flex-wrap text-xs text-slate-400 dark:text-gray-500">
            {c.requester && <span>{c.requester}</span>}
            {c.department && <span>· {c.department}</span>}
            {c.technician && <span>· Técnico: {c.technician}</span>}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <span className="text-xs text-slate-400 dark:text-gray-500 whitespace-nowrap">
            {new Date(c.createdAt).toLocaleDateString("pt-BR")}
          </span>
          {!confirmingVoid && (
            <button
              onClick={() => setConfirmingVoid(true)}
              title="Anular avaliação"
              className="flex items-center gap-1 text-[11px] text-slate-300 dark:text-gray-600 hover:text-red-500 dark:hover:text-red-400 transition"
            >
              <Ban size={11} /> Anular
            </button>
          )}
        </div>
      </div>

      {confirmingVoid && (
        <div className="mt-2.5 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-3 py-2.5 space-y-1.5">
          <p className="text-xs text-red-700 dark:text-red-400">
            Anular esta avaliação a remove definitivamente das médias e estatísticas, e libera o chamado para uma nova avaliação. Essa ação não pode ser desfeita.
          </p>
          {voidError && <p className="text-xs text-red-600 dark:text-red-400 font-medium">{voidError}</p>}
          <div className="flex items-center gap-3">
            <button
              onClick={confirmVoid}
              disabled={voiding}
              className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline disabled:opacity-50"
            >
              {voiding ? "Anulando..." : "Confirmar anulação"}
            </button>
            <button
              onClick={() => { setConfirmingVoid(false); setVoidError(""); }}
              disabled={voiding}
              className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-gray-300"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {!confirmingVoid && !editing && c.adminResponse && (
        <div className="mt-2.5 pl-3 border-l-2 border-brand-200 dark:border-brand-800">
          <p className="text-xs font-semibold text-brand-600 dark:text-brand-400">
            Resposta da equipe{c.adminResponseBy ? ` · ${c.adminResponseBy}` : ""}
          </p>
          <p className="text-sm text-slate-600 dark:text-gray-300 mt-0.5">{c.adminResponse}</p>
          <button onClick={() => setEditing(true)} className="text-xs text-slate-400 hover:text-brand-600 dark:hover:text-brand-400 mt-1 transition">
            Editar resposta
          </button>
        </div>
      )}

      {!confirmingVoid && !editing && !c.adminResponse && (
        <button onClick={() => setEditing(true)} className="text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline mt-2">
          + Responder
        </button>
      )}

      {editing && (
        <div className="mt-2.5 space-y-1.5">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={2}
            placeholder="Escreva uma resposta para o solicitante..."
            className="field-input text-xs w-full"
          />
          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
          <div className="flex items-center gap-3">
            <button onClick={save} disabled={saving} className="text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline disabled:opacity-50">
              {saving ? "Salvando..." : "Salvar"}
            </button>
            <button onClick={cancel} disabled={saving} className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-gray-300">
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
