import KanbanBoard from "../../../components/kit/KanbanBoard";
import { TICKET_BOARD_COLUMNS } from "../constants";
import TicketCard from "./TicketCard";

// Quadro de chamados por status. `columns` é { [chaveDaColuna]: chamados[] }.

export default function TicketBoard({ columns, unreadMsgs, onClearUnread }) {
  return (
    <KanbanBoard
      columns={TICKET_BOARD_COLUMNS}
      itemsBy={columns}
      emptyLabel="Nenhum chamado"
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
