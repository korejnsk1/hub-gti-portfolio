import { createContext, useCallback, useContext, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { MessageSquare } from "lucide-react";

const MessagePopupContext = createContext(null);

// Popup de mensagem nova — ao contrário do ToastContext (que some sozinho depois de
// alguns segundos), esse fica na tela até o usuário abrir o chamado/mensagem em
// questão (dismissByTicket/dismissByTicketNumber, chamado pela própria tela do
// chamado ao montar). Sem botão de fechar de propósito: a ideia é forçar a leitura,
// não deixar ignorar.
export function MessagePopupProvider({ children }) {
  const [popups, setPopups] = useState([]);
  const idRef = useRef(0);

  const addPopup = useCallback((popup) => {
    setPopups((prev) => {
      // Não empilha mais de um popup pro mesmo chamado — só atualiza o existente
      // (ex: o solicitante manda duas mensagens seguidas antes do técnico abrir).
      const existing = prev.find((p) => p.ticketId === popup.ticketId);
      if (existing) {
        return prev.map((p) => (p.ticketId === popup.ticketId ? { ...popup, id: p.id } : p));
      }
      return [...prev, { ...popup, id: ++idRef.current }];
    });
  }, []);

  const dismissByTicket = useCallback((ticketId) => {
    if (ticketId == null) return;
    setPopups((prev) => prev.filter((p) => p.ticketId !== ticketId));
  }, []);

  const dismissByTicketNumber = useCallback((ticketNumber) => {
    if (!ticketNumber) return;
    setPopups((prev) => prev.filter((p) => p.ticketNumber !== ticketNumber));
  }, []);

  return (
    <MessagePopupContext.Provider value={{ addPopup, dismissByTicket, dismissByTicketNumber }}>
      {children}
      <div className="fixed top-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none">
        {popups.map((p) => (
          <Link
            key={p.id}
            to={p.href}
            className="pointer-events-auto flex items-start gap-3 rounded-xl bg-white dark:bg-gray-800 border border-brand-200 dark:border-brand-800 shadow-lg px-4 py-3 hover:border-brand-400 dark:hover:border-brand-600 transition animate-slide-in"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 dark:bg-brand-900/40 text-brand-600 dark:text-brand-400">
              <MessageSquare size={15} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-gray-100 truncate">{p.title}</p>
              <p className="text-xs text-slate-500 dark:text-gray-400 truncate">{p.body}</p>
            </div>
          </Link>
        ))}
      </div>
    </MessagePopupContext.Provider>
  );
}

export function useMessagePopups() {
  return useContext(MessagePopupContext);
}
