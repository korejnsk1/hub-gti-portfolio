import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, CheckCircle2, MoreHorizontal, Play, RotateCcw, Trash2, XCircle } from "lucide-react";
import { Spinner } from "../../components/ui";
import Popover from "../../components/kit/Popover";
import { StatusPill } from "./sectorUtils";
import backdropClose from "../../lib/backdropClose";

// Cabeçalho do pedido, fixo ao rolar (mesmo desenho do cabeçalho da OS): voltar, número, material e
// situação à esquerda; à direita as ações do momento e, no menu "⋯", as destrutivas (cancelar, recusar
// e, para o ADMIN e o gestor do módulo, excluir a solicitação).

const BTN = "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition";
const PRIMARY = `${BTN} bg-blue-600 text-white hover:bg-blue-700`;
const GREEN = `${BTN} bg-emerald-600 text-white hover:bg-emerald-700`;
const OUTLINE = `${BTN} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700`;

// Ícone da ação a partir do que ela faz no fluxo (o fluxo é editável, então nada aqui depende do nome do status):
// entrega = check, encerramento/destrutiva = X, volta de um status final = reabrir, o resto = avançar
export const iconOf = (t, fromFinal) => (t.danger || (t.final && !t.done) ? XCircle : t.done ? CheckCircle2 : fromFinal ? RotateCcw : Play);

export function TransitionModal({ action, onClose, onConfirm, busy }) {
  const [note, setNote] = useState("");
  const Icon = iconOf(action, false);
  return (
    <div role="dialog" aria-modal="true" aria-label={action.label} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" {...backdropClose(onClose)}>
      <div className="card w-full max-w-sm space-y-4 p-6">
        <div className="flex items-center gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${action.danger ? "bg-red-100 text-red-600 dark:bg-red-900/40" : "bg-brand-100 text-brand-600 dark:bg-brand-900/40"}`}><Icon size={20} /></span>
          <h3 className="font-semibold text-slate-900 dark:text-gray-100">{action.label}</h3>
        </div>
        <div>
          <label className="field-label">{action.requiresNote ? "Motivo / observação *" : "Observação (opcional)"}</label>
          <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} autoFocus placeholder="Observação para o histórico..." className="field-input resize-none text-sm" />
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-secondary px-4 py-2 text-sm">Cancelar</button>
          <button
            type="button" onClick={() => onConfirm(note.trim())} disabled={busy || (action.requiresNote && !note.trim())}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold text-white transition disabled:opacity-60 ${action.danger ? "bg-red-600 hover:bg-red-700" : "bg-blue-600 hover:bg-blue-700"}`}
          >
            {busy ? <Spinner className="h-4 w-4 !text-white" /> : <Icon size={14} />} {action.label}
          </button>
        </div>
      </div>
    </div>
  );
}

function MenuItem({ icon: Icon, danger, onClick, close, children }) {
  return (
    <button type="button" onClick={() => { close(); onClick(); }} className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition hover:bg-slate-100 dark:hover:bg-gray-700 ${danger ? "text-red-600 dark:text-red-400" : "text-slate-700 dark:text-gray-200"}`}>
      <Icon size={14} className="shrink-0" /> {children}
    </button>
  );
}

// Exclusão definitiva (ADMIN e gestor do módulo): pede confirmação e aceita um motivo, que vai para a auditoria
export function DeleteRequestModal({ req, busy, onClose, onConfirm }) {
  const [reason, setReason] = useState("");
  return (
    <div role="dialog" aria-modal="true" aria-label="Excluir solicitação" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" {...backdropClose(onClose, { disabled: busy })}>
      <div className="card w-full max-w-sm space-y-4 p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-600 dark:bg-red-900/40"><Trash2 size={20} /></span>
          <h3 className="font-semibold text-slate-900 dark:text-gray-100">Excluir solicitação</h3>
        </div>
        <p className="text-sm text-slate-600 dark:text-gray-300">
          A solicitação <strong className="font-mono">{req.number}</strong> ({req.typeName}) será apagada de vez, com o histórico, a conversa, os comentários e os anexos. Não dá para desfazer.
        </p>
        <div>
          <label htmlFor="delete-reason" className="field-label">Motivo (opcional, fica na auditoria)</label>
          <textarea id="delete-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="Ex.: pedido duplicado, aberto por engano…" className="field-input resize-none text-sm" />
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary px-4 py-2 text-sm">Cancelar</button>
          <button type="button" onClick={() => onConfirm(reason.trim())} disabled={busy} className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-60">
            {busy ? <Spinner className="h-4 w-4 !text-white" /> : <Trash2 size={14} />} Excluir
          </button>
        </div>
      </div>
    </div>
  );
}

export default function RequestHeader({ req, backTo, backLabel, statusOf, onAction, onDelete }) {
  const fromFinal = !!statusOf(req.status).final;
  // Saindo de um status final (reabrir) é ação secundária; nos demais, a primeira é a principal
  const reopen = fromFinal ? req.transitions.filter((t) => !t.danger) : [];
  const normal = fromFinal ? [] : req.transitions.filter((t) => !t.danger);
  const danger = req.transitions.filter((t) => t.danger);
  const primary = normal[0];

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-gray-800 dark:bg-gray-900/95">
      <div className="mx-auto flex max-w-[81.25rem] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 md:px-6">
        <Link to={backTo} className="flex items-center gap-1.5 text-sm text-slate-500 transition hover:text-slate-800 dark:text-gray-400 dark:hover:text-gray-100"><ArrowLeft size={14} /> {backLabel}</Link>
        <span className="font-mono text-base font-semibold text-slate-900 dark:text-gray-100">{req.number}</span>
        <span className="rounded bg-brand-50 px-1.5 py-0.5 text-xs font-medium text-brand-700 dark:bg-brand-900/30 dark:text-brand-300">{req.typeName}</span>
        <StatusPill status={req.status} statusOf={statusOf} />

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {normal.map((t) => (
            <button key={t.to} type="button" onClick={() => onAction(t)} className={t === primary ? (t.done ? GREEN : PRIMARY) : OUTLINE}>
              {(() => { const Icon = iconOf(t, false); return <Icon size={14} />; })()} {t.label}
            </button>
          ))}
          {reopen.map((t) => <button key={t.to} type="button" onClick={() => onAction(t)} className={OUTLINE}><RotateCcw size={14} /> {t.label}</button>)}

          {(danger.length > 0 || (req.can.delete && onDelete)) && (
            <Popover align="right" width="w-56" className="shrink-0" trigger={({ toggle }) => (
              <button type="button" onClick={toggle} aria-label="Mais ações" title="Mais ações" className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"><MoreHorizontal size={16} /></button>
            )}>
              {({ close }) => (
                <div className="-m-2 space-y-0.5">
                  {danger.map((t) => <MenuItem key={t.to} icon={iconOf(t, false)} danger onClick={() => onAction(t)} close={close}>{t.label}</MenuItem>)}
                  {req.can.delete && onDelete && (
                    <>
                      {danger.length > 0 && <div className="my-1 border-t border-slate-100 dark:border-gray-700" />}
                      <MenuItem icon={Trash2} danger onClick={onDelete} close={close}>Excluir solicitação</MenuItem>
                    </>
                  )}
                </div>
              )}
            </Popover>
          )}
        </div>
      </div>
    </header>
  );
}
