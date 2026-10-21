import { useState } from "react";
import { Trash2, X } from "lucide-react";
import { Spinner } from "../../components/ui";
import backdropClose from "../../lib/backdropClose";

// Imagem em tela cheia e confirmação para excluir uma imagem da OS.

export function Lightbox({ image, onClose }) {
  return (
    <div role="dialog" aria-modal="true" aria-label="Imagem ampliada" className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm" onClick={onClose}>
      <button type="button" onClick={onClose} aria-label="Fechar imagem" className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"><X size={18} /></button>
      <img src={image.url} alt={image.originalName} onClick={(e) => e.stopPropagation()} className="max-h-[90vh] max-w-[95vw] rounded-xl object-contain shadow-2xl" />
      <div className="absolute bottom-4 left-1/2 max-w-xs -translate-x-1/2 truncate text-center text-xs text-white/60">
        {image.originalName}{image.size ? ` · ${(image.size / 1024).toFixed(0)} KB` : ""}
      </div>
    </div>
  );
}

export function ConfirmDeleteImage({ image, onConfirm, onClose }) {
  const [deleting, setDeleting] = useState(false);
  async function confirm() {
    setDeleting(true);
    const ok = await onConfirm(image.id);
    setDeleting(false);
    if (ok) onClose();
  }
  return (
    <div role="dialog" aria-modal="true" aria-label="Excluir imagem" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" {...backdropClose(onClose)}>
      <div className="card w-full max-w-sm space-y-4 p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-600 dark:bg-red-900/40"><Trash2 size={20} /></span>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Excluir imagem</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">Esta ação não pode ser desfeita.</p>
          </div>
        </div>
        <p className="text-sm text-slate-700 dark:text-gray-300">Confirmar exclusão de <span className="font-medium">{image.originalName}</span>?</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-secondary px-4 py-2 text-sm">Cancelar</button>
          <button type="button" onClick={confirm} disabled={deleting} className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-60">
            {deleting ? <Spinner className="h-4 w-4 !text-white" /> : <Trash2 size={14} />} Excluir
          </button>
        </div>
      </div>
    </div>
  );
}
