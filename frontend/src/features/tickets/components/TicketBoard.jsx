import KanbanBoard from "../../../components/kit/KanbanBoard";
import { useSelection } from "../../selection/SelectionContext";
import { TICKET_BOARD_COLUMNS } from "../constants";
import TicketCard from "./TicketCard";

// Quadro de chamados por status. `columns` é { [chaveDaColuna]: chamados[] }. `dnd` (useTicketBoardMoves)
// liga o arrastar entre colunas; no modo de seleção em lote o clique marca cartões, então o arrastar sai.

export default function TicketBoard({ columns, unreadMsgs, onClearUnread, dnd = null }) {
  const sel = useSelection();
  return (
    <KanbanBoard
      columns={TICKET_BOARD_COLUMNS}
      itemsBy={columns}
      emptyLabel="Nenhum chamado"
      dnd={dnd && !sel.active ? dnd : null}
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
