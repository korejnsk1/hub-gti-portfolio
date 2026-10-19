import { useLocation } from "react-router-dom";
import useRetained from "../../lib/useRetained";
import OsPeek from "./OsPeek";
import { usePeek } from "./PeekContext";
import SectorPeek from "../sector/SectorPeek";
import TicketPeek from "./TicketPeek";

// Painel lateral rápido, à direita, por cima da página (no celular ocupa a tela toda).
// O conteúdo é remontado a cada item (key) para não misturar dados de um com os do próximo.

export default function PeekPanel() {
  const { current: live } = usePeek();
  // Ao fechar, o painel desliza para fora antes de sair da tela
  const { value: current, leaving } = useRetained(live, 200);
  const sectorCode = useLocation().pathname.match(/^\/setor\/([^/]+)/)?.[1];
  if (!current) return null;
  return (
    <aside
      aria-label="Resumo rápido"
      className={`fixed bottom-9 right-0 top-0 z-40 flex w-full flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-900 sm:w-[26rem] ${leaving ? "motion-slide-r-out pointer-events-none" : "motion-slide-r"}`}
    >
      {current.kind === "ticket" && <TicketPeek key={`t${current.id}`} id={current.id} />}
      {current.kind === "os" && <OsPeek key={`o${current.id}`} id={current.id} />}
      {current.kind === "sector" && sectorCode && <SectorPeek key={`s${current.id}`} code={sectorCode} id={current.id} />}
    </aside>
  );
}
