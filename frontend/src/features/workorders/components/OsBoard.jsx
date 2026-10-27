import KanbanBoard from "../../../components/kit/KanbanBoard";
import { useSelection } from "../../selection/SelectionContext";
import { OS_COLUMNS } from "../constants";
import OsCard from "./OsCard";
import SwimlaneBoard from "./SwimlaneBoard";

// Quadro de OS (com ou sem raias). `dnd` (useOsBoardMoves) liga o arrastar entre colunas; no modo de
// seleção em lote o clique marca cartões, então o arrastar sai.

export const OS_COLUMN_TOOLS = {
  sortLabel: "criação",
  date: (o) => o.createdAt,
  text: (o) => [
    o.osNumber, o.tipo?.name, o.formData?.local, o.formData?.nomeEvento, o.unit?.name, o.recipient?.name,
    ...(o.tecnicos ?? []).map((t) => t.name),
    ...(o.tickets ?? []).flatMap((t) => [t.ticketNumber, t.requesterName, t.department]),
    ...(o.flags ?? []).map((f) => f.label),
  ],
};

export default function OsBoard({ orders, columns, groupBy, dnd = null }) {
  const sel = useSelection();
  const active = dnd && !sel.active ? dnd : null;
  const renderCard = (os) => <OsCard key={os.id} os={os} />;
  if (groupBy) return <SwimlaneBoard orders={orders} groupBy={groupBy} columns={OS_COLUMNS} renderCard={renderCard} dnd={active} columnTools={OS_COLUMN_TOOLS} />;
  return <KanbanBoard columns={OS_COLUMNS} itemsBy={columns} emptyLabel="Nenhuma OS" minColWidth="min-w-[260px]" renderCard={renderCard} dnd={active} columnTools={OS_COLUMN_TOOLS} />;
}
