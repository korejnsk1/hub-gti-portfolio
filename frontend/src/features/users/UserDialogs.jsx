import { AlertTriangle, Crown, KeyRound, Trash2 } from "lucide-react";

// Janelas de confirmação da página de Usuários.

function Dialog({ tone, icon: Icon, title, subtitle, onClose, children }) {
  const tones = {
    green: "bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-400",
    amber: "bg-amber-100 text-amber-600 dark:bg-amber-900/40 dark:text-amber-400",
    red: "bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-400",
  };
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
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

export function ResetResultDialog({ name, onClose }) {
  return (
    <Dialog tone="green" icon={KeyRound} title="Senha redefinida" subtitle="Comunique ao usuário" onClose={onClose}>
      <p className="text-sm text-slate-600 dark:text-gray-300">A senha de <strong>{name}</strong> foi redefinida para a senha padrão.</p>
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-gray-700 dark:bg-gray-800">
        <p className="mb-1 text-xs text-slate-500 dark:text-gray-400">Nova senha (padrão)</p>
        <span className="font-mono text-xl font-bold tracking-widest text-slate-800 dark:text-gray-100">Troque@123</span>
      </div>
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-300">
        O usuário será obrigado a criar uma nova senha ao fazer login.
      </div>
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
