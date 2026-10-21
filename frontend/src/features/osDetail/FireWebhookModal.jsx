import { useState } from "react";
import { Spinner } from "../../components/ui";
import { ExternalLink, Webhook, Send } from "lucide-react";
import backdropClose from "../../lib/backdropClose";

// Nova aba quando possível. Alguns navegadores barram o pop-up porque a chamada à API separa o
// window.open do clique; nesse caso segue na mesma aba em vez de falhar em silêncio.
export function openWebhookPage(url) {
  if (!/^https?:\/\//i.test(url)) return;
  const win = window.open(url, "_blank");
  if (win) win.opener = null;
  else window.location.assign(url);
}

export default function FireWebhookModal({ webhook, osNumber, onConfirm, onClose }) {
  const [sending, setSending] = useState(false);
  const [err, setErr]         = useState("");
  const opensPage = webhook.openInBrowser;

  async function confirm() {
    setSending(true);
    setErr("");
    try { await onConfirm(); }
    catch (e) { setErr(e.response?.data?.error || (opensPage ? "Não foi possível abrir a página" : "Não foi possível enviar os dados da OS")); }
    finally { setSending(false); }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      {...backdropClose(onClose, { disabled: sending })}
    >
      <div className="card w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600">
            {opensPage ? <ExternalLink size={20} /> : <Webhook size={20} />}
          </span>
          <div className="min-w-0">
            <h3 className="font-semibold text-slate-900 dark:text-gray-100 truncate">{webhook.label}</h3>
            <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">
              {opensPage ? (
                <>A página de destino será aberta em nova aba com os dados da <span className="font-mono font-medium">{osNumber}</span>.</>
              ) : (
                <>Os dados da <span className="font-mono font-medium">{osNumber}</span> serão enviados para a integração.</>
              )}
            </p>
          </div>
        </div>

        <p className="text-xs text-slate-500 dark:text-gray-400">
          Inclui técnicos, equipamentos (tombo), chamados vinculados e os campos preenchidos na OS.
        </p>

        {err && <p className="text-sm text-red-600 dark:text-red-400">{err}</p>}

        <div className="flex gap-2 justify-end">
          <button onClick={onClose} disabled={sending} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
          <button
            onClick={confirm} disabled={sending}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
          >
            {sending ? <Spinner className="h-4 w-4" /> : opensPage ? <ExternalLink size={14} /> : <Send size={14} />}
            {opensPage ? (sending ? "Abrindo…" : "Abrir página") : (sending ? "Enviando…" : "Enviar")}
          </button>
        </div>
      </div>
    </div>
  );
}
