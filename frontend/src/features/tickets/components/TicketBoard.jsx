import KanbanBoard from "../../../components/kit/KanbanBoard";
import { useSelection } from "../../selection/SelectionContext";
import { TICKET_BOARD_COLUMNS } from "../constants";
import TicketCard from "./TicketCard";

// Quadro de chamados por status. `columns` é { [chaveDaColuna]: chamados[] }. `dnd` (useTicketBoardMoves)
// liga o arrastar entre colunas; no modo de seleção em lote o clique marca cartões, então o arrastar sai.

const COLUMN_TOOLS = {
  sortLabel: "abertura",
  date: (t) => t.openedAt,
  text: (t) => [
    t.ticketNumber, t.requesterName, t.beneficiaryName, t.department, t.category?.name, t.subcategory?.name,
    t.technician?.name, t.unit?.name, t.pauseFlag?.label, t.activeWorkOrder?.osNumber,
  ],
};

export default function TicketBoard({ columns, unreadMsgs, onClearUnread, dnd = null }) {
  const sel = useSelection();
  return (
    <KanbanBoard
      columns={TICKET_BOARD_COLUMNS}
      itemsBy={columns}
      emptyLabel="Nenhum chamado"
      dnd={dnd && !sel.active ? dnd : null}
      columnTools={COLUMN_TOOLS}
      renderCard={(t, col) => (
        <TicketCard
          key={t.id}
          ticket={t}
          showStatus={t.status !== col.primaryStatus}
          unreadMsgCount={unreadMsgs[t.id] || 0}
          onClearUnread={() => onClearUnread(t.id)}
        />
      )}
    />
  );
}
