import { CheckCircle2, MinusCircle, X, XCircle } from "lucide-react";
import { Spinner } from "../../components/ui";
import { useSidebar } from "../../context/SidebarContext";
import { summarize } from "./runBulk";

// Peças visuais das ações em lote: a barra flutuante, a janela de confirmação e o resumo do que
// aconteceu com cada item.

export function BulkBar({ count, noun, onClear, children }) {
  const collapsed = useSidebar()?.collapsed;
  if (count === 0) return null;
  return (
    <div className={`pointer-events-none fixed inset-x-0 bottom-12 z-30 flex justify-center px-3 transition-[padding] duration-200 ${collapsed ? "md:pl-16" : "md:pl-64"}`}>
      <div role="toolbar" aria-label="Ações em lote" className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1.5 rounded-2xl bg-slate-900 px-3 py-2 text-white shadow-2xl ring-1 ring-black/10 dark:bg-gray-100 dark:text-gray-900">
        <span className="px-1.5 text-sm font-medium">{count} {count === 1 ? noun.one : noun.many}</span>
        <span className="mx-1 hidden h-5 w-px bg-white/20 dark:bg-gray-900/20 sm:block" />
        {children}
        <button type="button" onClick={onClear} title="Limpar seleção (Esc)" aria-label="Limpar seleção" className="ml-1 rounded-lg p-1.5 text-white/70 transition hover:bg-white/10 hover:text-white dark:text-gray-900/60 dark:hover:bg-gray-900/10 dark:hover:text-gray-900">
          <X size={15} />
        </button>
      </div>
    </div>
  );
}

export function BulkButton({ icon: Icon, onClick, disabled, title, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-gray-900/10"
    >
      {Icon && <Icon size={14} />} {children}
    </button>
  );
}

export function BulkDialog({ title, subtitle, onClose, onConfirm, confirmLabel, confirmDisabled, busy, danger, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="card w-full max-w-sm space-y-4 p-5">
        <div>
          <h3 className="font-semibold text-slate-900 dark:text-gray-100">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">{subtitle}</p>}
        </div>
        {children}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary px-4 py-2 text-sm">Cancelar</button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy || confirmDisabled}
            className={`${danger ? "inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700" : "btn-primary px-4 py-2 text-sm"} disabled:opacity-50`}
          >
            {busy && <Spinner className="h-4 w-4 !text-white" />} {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function Group({ icon: Icon, tone, title, rows, detail }) {
  if (rows.length === 0) return null;
  return (
    <div>
      <p className={`mb-1 flex items-center gap-1.5 text-xs font-semibold ${tone}`}><Icon size={13} /> {title}</p>
      <ul className="space-y-0.5 text-sm">
        {rows.map((r, i) => (
          <li key={i} className="flex gap-2 text-slate-700 dark:text-gray-200">
            <span className="shrink-0 font-mono text-xs text-slate-400 dark:text-gray-500">{r.label}</span>
            <span className="min-w-0 break-words">{detail(r)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// `labelOf(item)` → identificação curta do item (número do chamado/OS)
export function BulkResult({ title, results, labelOf, onClose }) {
  const { ok, skipped, failed } = summarize(results);
  const rows = (list) => list.map((r) => ({ ...r, label: labelOf(r.item) }));
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="card flex max-h-[85vh] w-full max-w-md flex-col space-y-4 p-5">
        <div>
          <h3 className="font-semibold text-slate-900 dark:text-gray-100">{title}</h3>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-gray-300">
            {ok.length} concluído{ok.length !== 1 ? "s" : ""}
            {failed.length > 0 && ` · ${failed.length} com erro`}
            {skipped.length > 0 && ` · ${skipped.length} ignorado${skipped.length !== 1 ? "s" : ""}`}
          </p>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
          <Group icon={XCircle} tone="text-red-600 dark:text-red-400" title="Com erro (continuam selecionados)" rows={rows(failed)} detail={(r) => r.error} />
          <Group icon={MinusCircle} tone="text-slate-500 dark:text-gray-400" title="Ignorados" rows={rows(skipped)} detail={(r) => r.reason} />
          {ok.length > 0 && failed.length === 0 && skipped.length === 0 && (
            <p className="flex items-center gap-1.5 text-sm text-slate-600 dark:text-gray-300"><CheckCircle2 size={15} className="text-emerald-500" /> Tudo certo.</p>
          )}
        </div>
        <div className="flex justify-end"><button type="button" onClick={onClose} className="btn-primary px-4 py-2 text-sm">Fechar</button></div>
      </div>
    </div>
  );
}
