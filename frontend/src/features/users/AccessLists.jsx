import { Bell, Lock, LockOpen, KeyRound, Phone, RefreshCw } from "lucide-react";
import { Spinner } from "../../components/ui";
import EmptyState from "../../components/kit/EmptyState";
import { BLOCK_ORIGIN } from "./constants";

// Telas de acesso, alcançadas pela barra lateral: pedidos de redefinição de senha e IPs bloqueados.

const hhmm = (d) => new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

function BackLink({ onBack }) {
  return (
    <button type="button" onClick={onBack} className="flex items-center gap-1 text-sm text-brand-600 hover:underline dark:text-brand-400">
      ← Voltar para usuários
    </button>
  );
}

export function ResetRequestsList({ requests, resolvingId, onResolve, onBack }) {
  return (
    <div className="space-y-3">
      <BackLink onBack={onBack} />
      {requests.length === 0 ? (
        <EmptyState icon={Bell} title="Nenhuma solicitação pendente" description="Quando alguém pedir a redefinição da senha, o pedido aparece aqui." />
      ) : requests.map((r) => (
        <div key={r.id} className="card flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400"><Bell size={18} /></span>
            <div className="min-w-0">
              <p className="truncate font-semibold text-slate-800 dark:text-gray-100">{r.name}</p>
              <p className="text-xs text-slate-500 dark:text-gray-400">{r.cpf}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 text-sm text-slate-600 dark:text-gray-300">
            <Phone size={14} className="text-slate-400" /><span className="font-medium">{r.phone}</span>
          </div>
          <div className="shrink-0 text-xs text-slate-400 dark:text-gray-500">{new Date(r.createdAt).toLocaleString("pt-BR")}</div>
          <button type="button" onClick={() => onResolve(r.id)} disabled={resolvingId === r.id} className="btn-primary flex shrink-0 items-center gap-1.5 px-4 py-2 text-sm">
            {resolvingId === r.id ? <Spinner className="h-4 w-4" /> : <KeyRound size={14} />} Resetar senha
          </button>
        </div>
      ))}
    </div>
  );
}

export function LoginBlocksList({ blocks, releasingId, onRelease, onRefresh, onOpenUser, onBack }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackLink onBack={onBack} />
        <button type="button" onClick={onRefresh} className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-sm text-slate-600 transition hover:bg-slate-100 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800">
          <RefreshCw size={13} /> Atualizar
        </button>
      </div>
      <p className="text-xs text-slate-500 dark:text-gray-400">
        O bloqueio é por endereço IP: enquanto durar, ninguém consegue entrar a partir daquele IP, em nenhuma conta.
        Ele termina sozinho no horário indicado — desbloquear libera na hora e fica registrado na auditoria.
      </p>
      {blocks.length === 0 ? (
        <EmptyState icon={Lock} title="Nenhum IP bloqueado no momento" />
      ) : blocks.map((b) => {
        const contas = b.contas ?? [];
        const barrada = b.tentativaBloqueada;
        return (
          <div key={b.id} className="card flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-center">
            <div className="flex min-w-0 shrink-0 items-center gap-3 lg:w-64">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-500 dark:bg-red-900/30 dark:text-red-400"><Lock size={18} /></span>
              <div className="min-w-0">
                <p className="truncate font-mono font-semibold text-slate-800 dark:text-gray-100">{b.ip}</p>
                <p className="text-xs text-slate-500 dark:text-gray-400">{BLOCK_ORIGIN[b.origem] ?? b.origem} · bloqueado às {hhmm(b.bloqueadoEm)}</p>
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-1 text-xs">
              {contas.length === 0 ? (
                <p className="text-slate-400 dark:text-gray-500">
                  Nenhuma senha errada registrada — {b.origem === "esqueci-senha" ? "excesso de pedidos de redefinição" : "excesso de acessos"}.
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-slate-400 dark:text-gray-500">Tentou:</span>
                  {contas.map((c) => (
                    <span key={c.cpf} className="inline-flex items-center gap-1.5">
                      {c.id ? (
                        <button type="button" onClick={() => onOpenUser(c.id)} className="font-medium text-brand-600 hover:underline dark:text-brand-400">{c.nome}</button>
                      ) : <span className="text-slate-500 dark:text-gray-400">sem conta</span>}
                      <span className="font-mono text-slate-400 dark:text-gray-500">{c.cpf}</span>
                      <span className="text-slate-400 dark:text-gray-500">({c.tentativas}×)</span>
                    </span>
                  ))}
                </div>
              )}
              {barrada && (
                <p className="text-slate-400 dark:text-gray-500">
                  Barrado ao tentar{" "}
                  {barrada.id ? (
                    <button type="button" onClick={() => onOpenUser(barrada.id)} className="font-medium text-brand-600 hover:underline dark:text-brand-400">{barrada.nome}</button>
                  ) : "um CPF sem conta"}{" "}
                  <span className="font-mono">{barrada.cpf}</span>
                </p>
              )}
            </div>

            <div className="shrink-0 text-xs text-slate-400 dark:text-gray-500">Libera sozinho às {hhmm(b.bloqueadoAte)}</div>
            <button type="button" onClick={() => onRelease(b)} disabled={releasingId === b.id} className="btn-primary flex shrink-0 items-center gap-1.5 px-4 py-2 text-sm">
              {releasingId === b.id ? <Spinner className="h-4 w-4" /> : <LockOpen size={14} />} Desbloquear
            </button>
          </div>
        );
      })}
    </div>
  );
}
