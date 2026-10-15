import { ClipboardList, PackageCheck, ThumbsDown, ThumbsUp } from "lucide-react";
import { Spinner } from "../../components/ui";
import DeliveryTermModal from "../../components/DeliveryTermModal";
import RejectDialog from "./RejectDialog";

// "Aguardando você": OS que pedem a autorização do solicitante e termos de recebimento a aceitar,
// numa lista só (cada linha com a ação que cabe). Quando não há nada, não ocupa espaço.

function Row({ os, badge, children }) {
  const color = os.tipo?.color || "#6366f1";
  const local = os.formData?.local || os.formData?.nomeEvento || null;
  return (
    <li className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${color}22`, color }}><ClipboardList size={17} /></span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-slate-400 dark:text-gray-500">{os.osNumber}</span>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">{badge}</span>
          </div>
          <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-gray-100">{os.tipo?.name}</p>
          <p className="text-xs text-slate-500 dark:text-gray-400">Aberta por {os.createdBy?.name}{os.unit ? ` · ${os.unit.name}` : ""}{local ? ` · ${local}` : ""}</p>
        </div>
      </div>
      <div className="flex shrink-0 gap-2">{children}</div>
    </li>
  );
}

export default function PendingTasks({ tasks }) {
  const { authorizations, deliveries, acting, err, rejecting, termOs } = tasks;
  if (authorizations.length + deliveries.length === 0 && !rejecting && !termOs) return null;

  return (
    <section aria-label="Aguardando você" className="card motion-fade overflow-hidden">
      <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-gray-700/60">
        <span className="h-2 w-2 rounded-full bg-amber-500" />
        <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">Aguardando você</h2>
        <span className="rounded-full bg-amber-100 px-2 text-[11px] font-semibold leading-5 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">{authorizations.length + deliveries.length}</span>
      </header>
      <ul className="divide-y divide-slate-100 dark:divide-gray-700/60">
        {authorizations.map((os) => (
          <Row key={`a${os.id}`} os={os} badge={os.tipo?.authorizationLabel || "Aguardando autorização"}>
            <button type="button" onClick={() => tasks.authorize(os)} disabled={acting} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50">
              {acting ? <Spinner className="h-4 w-4 !text-white" /> : <ThumbsUp size={14} />} Autorizar
            </button>
            <button type="button" onClick={() => tasks.startReject(os)} disabled={acting} className="btn-secondary px-3.5 py-2 text-sm"><ThumbsDown size={14} /> Recusar</button>
          </Row>
        ))}
        {deliveries.map((os) => (
          <Row key={`d${os.id}`} os={os} badge="Aguardando aceite de recebimento">
            <button type="button" onClick={() => tasks.openTerm(os)} className="btn-primary px-3.5 py-2 text-sm"><PackageCheck size={14} /> Ver termo e confirmar</button>
          </Row>
        ))}
      </ul>

      {rejecting && (
        <RejectDialog
          title="Recusar autorização"
          placeholder="Motivo da recusa..."
          confirmLabel="Recusar"
          acting={acting}
          error={err}
          onConfirm={(note) => tasks.reject(rejecting, note)}
          onCancel={tasks.cancelReject}
        />
      )}
      {termOs && <DeliveryTermModal os={termOs} onClose={tasks.closeTerm} onConfirmed={tasks.termConfirmed} />}
    </section>
  );
}
