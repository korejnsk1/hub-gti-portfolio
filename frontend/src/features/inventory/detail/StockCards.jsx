import { Layers, Tag, User } from "lucide-react";
import { TRACKING_MODE_STYLE } from "../constants";

// Lateral do item: a situação do estoque (com a proporção disponível/em uso) e os dados de cadastro.

const MODE_LABEL = { QUANTITY: "Controlado por quantidade", UNITS: "Controlado por tombos/SN" };

function Tile({ label, value, tone }) {
  return (
    <div>
      <p className="mb-0.5 text-xs text-slate-500 dark:text-gray-400">{label}</p>
      <p className={`text-2xl font-bold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

export function StockCard({ item, counts }) {
  const units = item.trackingMode === "UNITS";
  const total = counts.disponivel + counts.emUso;
  const share = total > 0 ? Math.round((counts.disponivel / total) * 100) : 0;
  return (
    <section aria-label="Estoque" className="card space-y-4 p-5">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-gray-400">Estoque</h2>
      {units ? (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Tile label="Disponíveis" value={counts.disponivel} tone={counts.disponivel === 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"} />
            <Tile label="Em uso" value={counts.emUso} tone="text-amber-600 dark:text-amber-400" />
            <Tile label="Inativos" value={counts.inativo} tone="text-slate-400 dark:text-gray-500" />
          </div>
          {total > 0 && (
            <div className="h-1.5 overflow-hidden rounded-full bg-amber-100 dark:bg-amber-900/30" role="img" aria-label={`${share}% disponível`}>
              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${share}%` }} />
            </div>
          )}
          {item.units?.length === 0 && <p className="text-xs text-slate-400 dark:text-gray-500">Nenhum tombo cadastrado</p>}
        </>
      ) : (
        <div>
          <p className="mb-0.5 text-xs text-slate-500 dark:text-gray-400">Quantidade em estoque</p>
          <p className={`text-3xl font-bold tabular-nums ${(item.quantity ?? 0) === 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>
            {item.quantity ?? 0}<span className="ml-1 text-sm font-normal text-slate-400">{item.unitMeasure}</span>
          </p>
          {(item.quantity ?? 0) === 0 && <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">Sem estoque</p>}
        </div>
      )}
    </section>
  );
}

export function InfoCard({ item }) {
  const mode = TRACKING_MODE_STYLE[item.trackingMode] || TRACKING_MODE_STYLE.QUANTITY;
  return (
    <section aria-label="Cadastro" className="card space-y-3 p-5">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-gray-400">Cadastro</h2>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${mode.cls}`}>{MODE_LABEL[item.trackingMode] || MODE_LABEL.QUANTITY}</span>
        {item.category && <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-gray-800 dark:text-gray-300"><Tag size={10} /> {item.category}</span>}
        {item.nucleo && <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-gray-800 dark:text-gray-300"><Layers size={10} /> {item.nucleo}</span>}
      </div>
      {item.requestable === false && <p className="text-xs font-medium text-slate-400 dark:text-gray-500">Não aparece na busca de chamados</p>}
      {item.description && <p className="whitespace-pre-wrap text-sm text-slate-600 dark:text-gray-300">{item.description}</p>}
      <p className="flex items-center gap-1.5 border-t border-slate-100 pt-3 text-xs text-slate-400 dark:border-gray-800 dark:text-gray-500">
        <User size={12} /> Cadastrado por {item.createdBy?.name || "—"} em {new Date(item.createdAt).toLocaleDateString("pt-BR")}
      </p>
    </section>
  );
}
