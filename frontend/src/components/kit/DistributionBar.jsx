import { useEffect, useState } from "react";
import useAnimatedNumber from "./useAnimatedNumber";

// Barra fina com a proporção por categoria (status, tipo…) e legenda com as contagens.
// `items` = [{ key, label, dot, count }], onde `dot` é a classe de cor (ex.: "bg-violet-500").
//
// Animada: os segmentos ficam sempre montados e só mudam de tamanho (flex-grow com
// transição), então mudar o filtro (ex.: trocar de núcleo) faz a barra "escorregar" para as
// novas proporções, e ao abrir a tela ela cresce a partir do zero. Os números da legenda
// contam até o novo valor. Quem pede menos movimento no sistema vê a mudança direta.

function LegendItem({ label, dot, dotColor, count }) {
  const shown = useAnimatedNumber(count, 500, 0);
  return (
    <span className="inline-flex animate-slide-in items-center gap-1.5">
      <span className={`h-2 w-2 rounded-full ${dot ?? ""}`} style={dotColor ? { backgroundColor: dotColor } : undefined} />
      {label} <b className="min-w-[1ch] font-medium tabular-nums text-slate-800 dark:text-gray-200">{shown}</b>
    </span>
  );
}

export default function DistributionBar({ items, noun = "chamado", nounPlural, emptyText = "Nenhum item" }) {
  // Começa em 0 e vai para os valores reais no quadro seguinte: dispara a animação de entrada
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const total = items.reduce((s, c) => s + c.count, 0);
  const firstWithCount = items.findIndex((c) => c.count > 0);

  return (
    <div className="mb-3">
      <div
        className="flex h-2 overflow-hidden rounded-full bg-slate-300/60 dark:bg-gray-800"
        role="img"
        aria-label={`Distribuição de ${total} ${total === 1 ? noun : (nounPlural ?? `${noun}s`)} por status`}
      >
        {items.map((c, i) => (
          <span
            key={c.key}
            title={`${c.label}: ${c.count}`}
            className={`block h-full min-w-0 transition-[flex-grow,margin] duration-700 ease-out motion-reduce:transition-none ${c.dot ?? ""}`}
            style={{
              ...(c.dotColor ? { backgroundColor: c.dotColor } : {}),
              flexBasis: 0,
              flexGrow: ready ? c.count : 0,
              // fio entre segmentos visíveis (margem em vez de gap, que sobraria nos segmentos zerados)
              marginLeft: c.count > 0 && i > firstWithCount ? 2 : 0,
            }}
          />
        ))}
      </div>
      <div className="mt-1.5 flex min-h-[1rem] flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-gray-400">
        {total === 0 ? (
          <span className="text-slate-500 dark:text-gray-500">{emptyText}</span>
        ) : (
          items.filter((c) => c.count > 0).map((c) => <LegendItem key={c.key} label={c.label} dot={c.dot} dotColor={c.dotColor} count={c.count} />)
        )}
      </div>
    </div>
  );
}
