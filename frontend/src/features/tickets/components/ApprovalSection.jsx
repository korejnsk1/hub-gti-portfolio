import { ShieldCheck, ThumbsDown } from "lucide-react";
import { Spinner } from "../../../components/ui";
import ApprovalCard from "./ApprovalCard";
import backdropClose from "../../../lib/backdropClose";

// Seção de aprovações pendentes: lista de cartões + modal de reprovação (motivo opcional).
// `queue` vem de useApprovalQueue.

export default function ApprovalSection({ title, queue, rejectTitle, hint, tone = "brand" }) {
  if (!queue.enabled || queue.items.length === 0) return null;
  return (
    <section className="space-y-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-gray-100">
        <ShieldCheck size={15} className={tone === "amber" ? "text-amber-500" : "text-brand-500"} />
        {title} ({queue.items.length})
      </h2>
      {hint && <p className="-mt-1 text-xs text-slate-500 dark:text-gray-400">{hint}</p>}

      {queue.rejectId !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
          {...backdropClose(queue.cancelReject)}
        >
          <div className="card w-full max-w-sm space-y-4 p-6">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-400">
                <ThumbsDown size={18} />
              </span>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-gray-100">{rejectTitle}</h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">Informe o motivo (opcional)</p>
              </div>
            </div>
            <textarea
              rows={3}
              className="field-input w-full resize-none"
              placeholder="Motivo da reprovação..."
              value={queue.note}
              onChange={(e) => queue.setNote(e.target.value)}
              autoFocus
            />
            {queue.err && <p className="text-sm text-red-600 dark:text-red-400">{queue.err}</p>}
            <div className="flex justify-end gap-2">
              <button onClick={queue.cancelReject} className="btn-secondary px-4 py-2 text-sm">Cancelar</button>
              <button
                onClick={queue.confirmReject}
                disabled={queue.acting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
              >
                {queue.acting ? <Spinner className="h-4 w-4" /> : <ThumbsDown size={14} />} Reprovar
              </button>
            </div>
          </div>
        </div>
      )}

      {queue.items.map((t) => (
        <ApprovalCard
          key={t.id}
          ticket={t}
          onApprove={() => queue.approve(t.id)}
          onReject={() => queue.startReject(t.id)}
          acting={queue.acting}
        />
      ))}
    </section>
  );
}
