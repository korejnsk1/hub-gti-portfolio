import { useState } from "react";
import { AlertTriangle, Check, Copy, Crown, KeyRound, MessageCircle, Phone, Trash2 } from "lucide-react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import { useToast } from "../../context/ToastContext";
import backdropClose from "../../lib/backdropClose";

// Janelas de confirmação da página de Usuários.

function Dialog({ tone, icon: Icon, title, subtitle, onClose, children }) {
  const tones = {
    green: "bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-400",
    amber: "bg-amber-100 text-amber-600 dark:bg-amber-900/40 dark:text-amber-400",
    red: "bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-400",
  };
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm" {...backdropClose(onClose)}>
      <div className="card w-full max-w-sm space-y-4 p-6">
        <div className="flex items-center gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}><Icon size={20} /></span>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">{title}</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">{subtitle}</p>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

const phoneDigits = (v) => String(v || "").replace(/\D/g, "");

// Senha redefinida. A senha provisória só existe nesta janela (o servidor guarda o hash): fechou sem
// entregar, é preciso redefinir de novo. Com o WhatsApp ligado, as instruções de acesso podem ser enviadas ao telefone do
// CADASTRO — nunca ao informado no pedido público, que é avisado aqui quando for outro número.
export function ResetResultDialog({ result, whatsappEnabled, onClose }) {
  const addToast = useToast();
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);

  async function copyPassword() {
    try {
      await navigator.clipboard.writeText(result.tempPassword);
      setCopied(true);
    } catch {
      addToast({ type: "error", message: "Não foi possível copiar. Selecione a senha e copie manualmente." });
    }
  }
  const expiresLabel = result.expiresAt
    ? new Date(result.expiresAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : null;

  // Só os 8 últimos dígitos: o mesmo número pode estar salvo com ou sem DDD/nono dígito
  const requestPhoneDiffers = result.requestPhone && result.telefone
    && phoneDigits(result.requestPhone).slice(-8) !== phoneDigits(result.telefone).slice(-8);

  async function sendWhatsapp() {
    setSending(true);
    try {
      await api.post(`/users/${result.userId}/notify-reset`, { password: result.tempPassword });
      setSent(true);
      addToast({ type: "success", message: `Instruções de acesso enviadas a ${result.name} pelo WhatsApp.` });
    } catch (e) {
      addToast({ type: "error", message: e.response?.data?.error || "Não foi possível enviar pelo WhatsApp" });
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog tone="green" icon={KeyRound} title="Senha redefinida" subtitle="Comunique ao usuário" onClose={onClose}>
      <p className="text-sm text-slate-600 dark:text-gray-300">A senha de <strong>{result.name}</strong> foi redefinida e as sessões abertas da conta foram encerradas.</p>
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-gray-700 dark:bg-gray-800">
        <p className="mb-1 text-xs text-slate-500 dark:text-gray-400">Senha provisória{expiresLabel ? ` · vale até ${expiresLabel}` : ""}</p>
        <div className="flex items-center justify-between gap-2">
          <span className="select-all font-mono text-xl font-bold tracking-wider text-slate-800 dark:text-gray-100">{result.tempPassword}</span>
          <button type="button" onClick={copyPassword} className="btn-secondary shrink-0 gap-1.5 px-2.5 py-1.5 text-xs" aria-label="Copiar senha provisória">
            {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copiada" : "Copiar"}
          </button>
        </div>
      </div>
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-300">
        Esta senha não aparece de novo depois que esta janela fechar. O usuário será obrigado a criar uma nova senha ao entrar.
      </div>

      {whatsappEnabled && result.userId && (
        <div className="space-y-2">
          {result.telefone ? (
            <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-gray-400">
              <Phone size={12} className="shrink-0" /> Será enviado ao telefone do cadastro: <strong className="text-slate-700 dark:text-gray-200">{result.telefone}</strong>
            </p>
          ) : (
            <p className="text-xs text-slate-500 dark:text-gray-400">O usuário não tem telefone cadastrado — não dá para enviar pelo WhatsApp.</p>
          )}
          {requestPhoneDiffers && (
            <p className="flex items-start gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-900/20 dark:text-red-300">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              <span>O pedido informou outro número (<strong>{result.requestPhone}</strong>). A mensagem vai só para o do cadastro; confirme com o usuário antes se o pedido parecer suspeito.</span>
            </p>
          )}
          <button type="button" onClick={sendWhatsapp} disabled={sending || sent || !result.telefone} className="btn-secondary w-full gap-2 disabled:opacity-50">
            {sending ? <Spinner className="h-4 w-4" /> : sent ? <Check size={15} /> : <MessageCircle size={15} />}
            {sent ? "Enviado pelo WhatsApp" : "Enviar pelo WhatsApp"}
          </button>
        </div>
      )}

      <button type="button" onClick={onClose} className="btn-primary w-full">Entendido</button>
    </Dialog>
  );
}

export function AdminDialog({ user, action, onConfirm, onClose }) {
  const grant = action === "grant";
  return (
    <Dialog tone="amber" icon={Crown} title={grant ? "Conceder permissão de Admin" : "Revogar permissão de Admin"} subtitle="Esta ação pode ser revertida" onClose={onClose}>
      <p className="text-sm text-slate-700 dark:text-gray-300">
        <strong>{user.name}</strong> {grant ? "terá acesso total ao sistema." : "perderá o acesso de administrador."}
      </p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="btn-secondary px-4 py-2 text-sm">Cancelar</button>
        <button type="button" onClick={onConfirm} className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-amber-600">
          <Crown size={14} /> {grant ? "Conceder Admin" : "Revogar Admin"}
        </button>
      </div>
    </Dialog>
  );
}

export function DeleteDialog({ user, onConfirm, onClose }) {
  return (
    <Dialog tone="red" icon={AlertTriangle} title="Excluir usuário" subtitle="Esta ação não pode ser desfeita" onClose={onClose}>
      <p className="text-sm text-slate-700 dark:text-gray-300">Excluir <strong>{user.name}</strong>? O CPF ficará disponível para novo cadastro.</p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="btn-secondary px-4 py-2 text-sm">Cancelar</button>
        <button type="button" onClick={onConfirm} className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700">
          <Trash2 size={14} /> Excluir
        </button>
      </div>
    </Dialog>
  );
}
