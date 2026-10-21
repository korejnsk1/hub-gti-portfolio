import { useState } from "react";
import { ThumbsDown } from "lucide-react";
import { Spinner } from "../../components/ui";
import backdropClose from "../../lib/backdropClose";

// Janela para recusar/reprovar com um motivo opcional (OS, chamado ou evento da GTI).

export default function RejectDialog({ title, placeholder = "Motivo (opcional)...", confirmLabel = "Recusar", acting, error, onConfirm, onCancel }) {
  const [note, setNote] = useState("");
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm" {...backdropClose(onCancel)}>
      <div className="card w-full max-w-sm space-y-4 p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-400"><ThumbsDown size={18} /></span>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">{title}</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">Informe o motivo (opcional)</p>
          </div>
        </div>
        <textarea rows={3} className="field-input w-full resize-none" aria-label="Motivo" placeholder={placeholder} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="btn-secondary px-4 py-2 text-sm">Cancelar</button>
          <button type="button" onClick={() => onConfirm(note)} disabled={acting} className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50">
            {acting ? <Spinner className="h-4 w-4 !text-white" /> : <ThumbsDown size={14} />} {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
