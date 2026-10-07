import OsPeek from "./OsPeek";
import { usePeek } from "./PeekContext";
import TicketPeek from "./TicketPeek";

// Painel lateral rápido, à direita, por cima da página (no celular ocupa a tela toda).
// O conteúdo é remontado a cada item (key) para não misturar dados de um com os do próximo.

export default function PeekPanel() {
  const { current } = usePeek();
  if (!current) return null;
  return (
    <aside
      aria-label="Resumo rápido"
      className="fixed bottom-9 right-0 top-0 z-40 flex w-full flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-900 sm:w-[26rem]"
    >
      {current.kind === "ticket"
        ? <TicketPeek key={`t${current.id}`} id={current.id} />
        : <OsPeek key={`o${current.id}`} id={current.id} />}
    </aside>
  );
}
