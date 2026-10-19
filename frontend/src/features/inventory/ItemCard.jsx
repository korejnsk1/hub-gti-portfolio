import { Link } from "react-router-dom";
import { Package } from "lucide-react";
import { TRACKING_MODE_STYLE, availableOf, stockLevel } from "./constants";

// Cartão de um item do estoque: o que há disponível em destaque (vermelho quando acaba, âmbar quando
// está quase no fim), quanto está em uso e uma barra com a proporção entre os dois.

const NUMBER_TONE = { ok: "text-emerald-600 dark:text-emerald-400", low: "text-amber-600 dark:text-amber-400", empty: "text-red-600 dark:text-red-400" };
const BAR_TONE = { ok: "bg-emerald-500", low: "bg-amber-500", empty: "bg-red-500" };

export default function ItemCard({ item }) {
  const quantity = item.trackingMode !== "UNITS";
  const available = availableOf(item);
  const inUse = item.emUso ?? 0;
  const level = stockLevel(item);
  const mode = TRACKING_MODE_STYLE[item.trackingMode] || TRACKING_MODE_STYLE.QUANTITY;
  const share = available + inUse > 0 ? Math.round((available / (available + inUse)) * 100) : 0;
  const active = item.status !== "INATIVO";

  return (
    <Link to={`/painel/inventario/${item.id}`} data-item={item.id} className={`card group flex flex-col gap-3 p-4 ${active ? "" : "opacity-60"}`}>
      <div className="flex items-start justify-between gap-2">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400"><Package size={20} /></span>
        <span className="flex max-w-[60%] flex-col items-end gap-1">
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${mode.cls}`}>{mode.label}</span>
          {item.category && <span className="max-w-full truncate rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-gray-800 dark:text-gray-400">{item.category}</span>}
        </span>
      </div>

      <p className="line-clamp-2 min-h-[2.5em] text-sm font-semibold text-slate-800 transition group-hover:text-brand-600 dark:text-gray-100 dark:group-hover:text-brand-400">{item.name}</p>

      <div className="border-t border-slate-100 pt-2 dark:border-gray-800">
        <div className="flex items-end justify-between">
          <div>
            <p className={`text-2xl font-bold leading-none tabular-nums ${NUMBER_TONE[level]}`}>{available}</p>
            <p className="mt-1 text-[11px] text-slate-400 dark:text-gray-500">disponível{quantity ? ` · ${item.unitMeasure}` : ""}</p>
          </div>
          {inUse > 0 && (
            <div className="text-right">
              <p className="text-base font-semibold leading-none tabular-nums text-slate-500 dark:text-gray-400">{inUse}</p>
              <p className="mt-1 text-[11px] text-slate-400 dark:text-gray-500">em uso</p>
            </div>
          )}
        </div>
        {inUse > 0 && (
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100 dark:bg-gray-800" role="img" aria-label={`${share}% disponível`}>
            <div className={`h-full rounded-full ${BAR_TONE[level]}`} style={{ width: `${share}%` }} />
          </div>
        )}
        {level === "empty" && active && <p className="mt-2 text-[11px] font-medium text-red-600 dark:text-red-400">Sem estoque</p>}
        {level === "low" && <p className="mt-2 text-[11px] font-medium text-amber-600 dark:text-amber-400">Estoque baixo</p>}
      </div>
    </Link>
  );
}
