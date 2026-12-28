import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Trash2, X } from "lucide-react";
import { api } from "../../lib/api";
import { Alert, Spinner } from "../../components/ui";
import backdropClose from "../../lib/backdropClose";

// Exclusão de vez de um módulo sem solicitações (ADMIN). Como não tem volta, pede o código digitado.
// Com solicitações o servidor recusa e o caminho é desativar.

export default function DeleteModuleDialog({ module: m, onClose, onDeleted }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef(null);
  const match = typed.trim().toUpperCase() === m.code;

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e) => { if (e.key === "Escape" && !busy) onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  async function confirm(e) {
    e.preventDefault();
    if (!match) return;
    setBusy(true); setError("");
    try {
      await api.delete(`/sectors/${m.code}`);
      onDeleted();
    } catch (err) {
      setError(err.response?.data?.error || "Não foi possível excluir o módulo.");
      setBusy(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="del-mod-title" className="motion-fade fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" {...backdropClose(onClose, { disabled: busy })}>
      <form onSubmit={confirm} className="card motion-pop w-full max-w-md space-y-4 p-6">
        <div className="flex items-start justify-between gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-400"><AlertTriangle size={20} /></span>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Fechar" className="text-slate-400 hover:text-slate-600 dark:hover:text-gray-200"><X size={16} /></button>
        </div>
        <div>
          <h2 id="del-mod-title" className="text-lg font-semibold text-slate-900 dark:text-gray-100">Excluir {m.name}?</h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-gray-400">
            O módulo some de vez, com catálogo, formulário, fluxo, tags, equipe e lembretes do calendário. <strong className="text-slate-700 dark:text-gray-200">Não dá para desfazer.</strong> O código e o prefixo ficam livres para outro módulo.
          </p>
        </div>
        <Alert message={error} />
        <div>
          <label htmlFor="del-mod-code" className="field-label">Para confirmar, digite <span className="font-mono font-semibold text-slate-700 dark:text-gray-200">{m.code}</span></label>
          <input id="del-mod-code" ref={inputRef} className="field-input font-mono uppercase" value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="submit" disabled={!match || busy} className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-40">
            {busy ? <Spinner className="h-4 w-4 !text-white" /> : <Trash2 size={16} />} Excluir módulo
          </button>
        </div>
      </form>
    </div>
  );
}
