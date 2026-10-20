import { Link } from "react-router-dom";
import { CheckCircle2, ChevronRight, Circle, Eye, Rocket, Undo2 } from "lucide-react";
import { Spinner } from "../../components/ui";
import { sectorPath } from "./sectorUtils";

// Estado do módulo no topo da configuração. Rascunho: a lista de pendências (cada item leva à aba que o
// resolve), a pré-visualização e o botão de publicar, que só libera com os obrigatórios em dia.
// Publicado: uma linha com o estado e, enquanto não houver pedido, a volta para rascunho.

export function ModuleStateChip({ active, published }) {
  const [label, cls] = !active
    ? ["Desativado", "bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400"]
    : published
      ? ["Publicado", "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300"]
      : ["Rascunho", "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"];
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{label}</span>;
}

export default function ReadinessPanel({ server, code, onTab, onPublish, onUnpublish, busy }) {
  const { readiness } = server;
  const preview = (
    <Link to={sectorPath(code, "/previa")} className="btn-secondary px-3.5 py-2 text-sm"><Eye size={14} /> Pré-visualizar</Link>
  );

  if (!server.active) return null;

  if (server.published) {
    return (
      <div className="card flex flex-wrap items-center gap-3 px-4 py-3">
        <ModuleStateChip active published />
        <p className="min-w-0 flex-1 text-sm text-slate-600 dark:text-gray-300">Aparece para quem pede em <strong className="font-medium">Abrir chamado</strong>.</p>
        {preview}
        {server.totalRequests === 0 && (
          <button type="button" onClick={onUnpublish} disabled={busy} className="btn-secondary px-3.5 py-2 text-sm" title="Ainda não há pedidos: dá para esconder o módulo e continuar montando">
            {busy ? <Spinner className="h-4 w-4" /> : <Undo2 size={14} />} Voltar a rascunho
          </button>
        )}
      </div>
    );
  }

  const missing = readiness.items.filter((i) => i.required && !i.done);
  const pct = Math.round((readiness.done / readiness.total) * 100);
  return (
    <section aria-label="Pendências para publicar" className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-4 dark:border-gray-700/60">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <ModuleStateChip active published={false} />
            <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">Ainda não aparece para quem pede</h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-gray-400">
            {readiness.ready ? "Os itens obrigatórios estão prontos: confira a pré-visualização e publique." : "Resolva os itens obrigatórios e publique quando estiver pronto."}
          </p>
        </div>
        {preview}
        <button
          type="button" onClick={onPublish} disabled={!readiness.ready || busy} className="btn-primary px-4 py-2 text-sm"
          title={readiness.ready ? "Publicar o módulo" : `Falta: ${missing.map((i) => i.label).join("; ")}`}
        >
          {busy ? <Spinner className="h-4 w-4 !text-white" /> : <Rocket size={14} />} Publicar
        </button>
      </div>

      <div className="px-5 pt-3">
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-gray-400">
          <span>{readiness.done} de {readiness.total} itens</span>
          <span>{pct}%</span>
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-gray-800">
          <div className="h-full rounded-full bg-brand-600 transition-[width] duration-500" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <ul className="grid gap-1 p-3 sm:grid-cols-2">
        {readiness.items.map((item) => (
          <li key={item.key}>
            <button type="button" onClick={() => onTab(item.tab)} className="group flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-slate-50 dark:hover:bg-gray-800/60">
              {item.done
                ? <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-500" aria-label="Pronto" />
                : <Circle size={17} className={`mt-0.5 shrink-0 ${item.required ? "text-amber-500" : "text-slate-300 dark:text-gray-600"}`} aria-label="Pendente" />}
              <span className="min-w-0 flex-1">
                <span className={`block text-sm ${item.done ? "text-slate-500 dark:text-gray-400" : "font-medium text-slate-800 dark:text-gray-100"}`}>
                  {item.label}
                  {!item.done && <span className={`ml-1.5 text-[10.5px] font-semibold uppercase tracking-wide ${item.required ? "text-amber-600 dark:text-amber-400" : "text-slate-400 dark:text-gray-500"}`}>{item.required ? "obrigatório" : "recomendado"}</span>}
                </span>
                <span className="block text-xs text-slate-400 dark:text-gray-500">{item.detail}</span>
              </span>
              <ChevronRight size={14} className="mt-1 shrink-0 text-slate-300 transition group-hover:text-brand-500" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
