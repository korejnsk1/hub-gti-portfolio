import { useState } from "react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import { Trash2 } from "lucide-react";
import backdropClose from "../../lib/backdropClose";

// ── Modal de exclusão ─────────────────────────────────────────────────────────
export default function DeleteModal({ asset, onClose, onDeleted }) {
  const [deleting, setDeleting] = useState(false);
  async function confirm() {
    setDeleting(true);
    try { await api.delete(`/assets/${asset.id}`); onDeleted(); }
    catch { setDeleting(false); }
  }
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      {...backdropClose(onClose)}
    >
      <div className="card w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 dark:bg-red-900/40 text-red-600"><Trash2 size={20} /></span>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Excluir Ativo</h3>
            <p className="text-xs text-slate-500 dark:text-gray-400">Esta ação não pode ser desfeita.</p>
          </div>
        </div>
        <p className="text-sm text-slate-700 dark:text-gray-300">
          Excluir <span className="font-mono font-medium">{asset.tombo ?? asset.hostname}</span>? Todo o histórico será removido.
        </p>
        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
          <button
            onClick={confirm} disabled={deleting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
          >
            {deleting ? <Spinner className="h-4 w-4" /> : <Trash2 size={14} />}
            Excluir
          </button>
        </div>
      </div>
    </div>
  );
}
