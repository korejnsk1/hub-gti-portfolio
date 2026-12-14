import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useNotifications } from "../../context/NotificationsContext";
import { useSocket, useOnReconnect } from "../../context/SocketContext";
import { useToast } from "../../context/ToastContext";

// Barra de chamados fixados (estilo chat do LinkedIn): o técnico fixa os chamados que atende
// e conversa com o solicitante em janelas na parte inferior da tela, de qualquer página.
//
//  - Os fixados ficam salvos por usuário (localStorage) e são conferidos no servidor: chamado
//    concluído, cancelado ou passado a outro técnico sai sozinho da barra.
//  - Mensagem nova do solicitante num chamado fixado vira contador de não lidas (e atualiza a
//    conversa se a janela estiver aberta). O som, o aviso do navegador e o popup que o sistema
//    já mostra continuam funcionando (ver SocketContext); abrir a janela encerra esse popup.

const DockContext = createContext(null);
const MAX_PINNED = 10;
const MAX_OPEN = 3;
const DONE = ["COMPLETED", "CANCELADO"];
const storageKey = (uid) => `hd_dock_${uid}`;

function readPinned(uid) {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(uid)) || "[]");
    return Array.isArray(raw) ? raw.filter((p) => p && p.id) : [];
  } catch { return []; }
}

export function DockProvider({ children }) {
  const { user } = useAuth();
  const socket = useSocket();
  const addToast = useToast();
  const { markReadByHref } = useNotifications();
  const enabled = !!user && ["TECHNICIAN", "ADMIN"].includes(user.role);
  const uid = user?.id;

  const [pinned, setPinned] = useState([]);
  const [openIds, setOpenIds] = useState([]);
  const [trayOpen, setTrayOpen] = useState(false);
  const [unread, setUnread] = useState({});
  const [refreshTick, setRefreshTick] = useState({}); // ticketId -> contador; muda quando chega mensagem nova

  // Referências para o socket ler o estado atual sem religar o listener a cada mudança
  const pinnedRef = useRef(pinned);
  const openRef = useRef(openIds);
  useEffect(() => { pinnedRef.current = pinned; }, [pinned]);
  useEffect(() => { openRef.current = openIds; }, [openIds]);

  // Carrega os fixados do usuário (e limpa tudo ao trocar de usuário)
  useEffect(() => {
    setOpenIds([]); setUnread({}); setTrayOpen(false);
    setPinned(enabled ? readPinned(uid) : []);
  }, [enabled, uid]);

  useEffect(() => {
    if (!enabled) return;
    try { localStorage.setItem(storageKey(uid), JSON.stringify(pinned)); } catch { /* sem storage: só não lembra */ }
  }, [pinned, enabled, uid]);

  const removePin = useCallback((id) => {
    setPinned((prev) => prev.filter((p) => p.id !== id));
    setOpenIds((prev) => prev.filter((x) => x !== id));
    setUnread((prev) => { const n = { ...prev }; delete n[id]; return n; });
  }, []);

  // Confere um fixado no servidor: tem que continuar em andamento e comigo
  const validate = useCallback(async (id) => {
    try {
      const { data: t } = await api.get(`/tickets/${id}`);
      const gone = DONE.includes(t.status) || t.technician?.id !== uid;
      if (gone) {
        removePin(id);
        addToast({ message: `Chamado ${t.ticketNumber} saiu da barra: ${DONE.includes(t.status) ? "foi encerrado" : "passou para outro técnico"}`, type: "info" });
      }
    } catch (e) {
      if (e.response?.status === 404) removePin(id);
    }
  }, [uid, removePin, addToast]);

  // Ao entrar, confere todos os fixados uma vez
  useEffect(() => {
    if (!enabled) return;
    pinnedRef.current.forEach((p) => validate(p.id));
  }, [enabled, uid, validate]);

  // Tempo real: mensagem do solicitante e mudanças nos chamados fixados
  useEffect(() => {
    const s = socket?.current;
    if (!s || !enabled) return undefined;

    const onMessage = ({ ticketId, fromUserId }) => {
      if (fromUserId != null) return;                       // só a resposta do solicitante conta
      if (!pinnedRef.current.some((p) => p.id === ticketId)) return;
      setRefreshTick((prev) => ({ ...prev, [ticketId]: (prev[ticketId] ?? 0) + 1 }));
      const watching = openRef.current.includes(ticketId) && document.hasFocus();
      if (!watching) setUnread((prev) => ({ ...prev, [ticketId]: (prev[ticketId] ?? 0) + 1 }));
    };
    const onUpdated = (payload) => {
      const id = payload?.ticketId ?? payload?.id;
      const target = pinnedRef.current.find((p) => p.id === id || (payload?.ticketNumber && p.ticketNumber === payload.ticketNumber));
      if (target) validate(target.id);
    };

    s.on("ticket:message", onMessage);
    s.on("ticket:updated", onUpdated);
    return () => { s.off("ticket:message", onMessage); s.off("ticket:updated", onUpdated); };
  }, [socket, enabled, validate]);

  useOnReconnect(() => {
    if (!enabled) return;
    pinnedRef.current.forEach((p) => validate(p.id));
    setRefreshTick((prev) => Object.fromEntries(pinnedRef.current.map((p) => [p.id, (prev[p.id] ?? 0) + 1])));
  });

  const openWindow = useCallback((id) => {
    setOpenIds((prev) => [...prev.filter((x) => x !== id), id].slice(-MAX_OPEN));
    setUnread((prev) => { if (!prev[id]) return prev; const n = { ...prev }; delete n[id]; return n; });
    markReadByHref(`/painel/chamado/${id}`);
  }, [markReadByHref]);

  const closeWindow = useCallback((id) => setOpenIds((prev) => prev.filter((x) => x !== id)), []);

  // `ticket` = chamado como vem da API (id, ticketNumber, requesterName, category/subcategory)
  // `open`: abre a janela de conversa junto (o botão Fixar abre; o fixar automático ao assumir não)
  const pin = useCallback((ticket, { open = true } = {}) => {
    if (!ticket?.id) return false;
    const exists = pinnedRef.current.some((p) => p.id === ticket.id);
    if (!exists) {
      if (pinnedRef.current.length >= MAX_PINNED) {
        addToast({ message: `Limite de ${MAX_PINNED} chamados fixados. Desafixe algum antes.`, type: "error" });
        return false;
      }
      setPinned((prev) => [...prev, {
        id: ticket.id,
        ticketNumber: ticket.ticketNumber,
        requesterName: ticket.requesterName,
        label: ticket.subcategory?.name ?? ticket.category?.name ?? "Chamado",
      }]);
    }
    if (open) openWindow(ticket.id);
    return true;
  }, [addToast, openWindow]);

  const totalUnread = useMemo(() => Object.values(unread).reduce((s, n) => s + n, 0), [unread]);

  const value = useMemo(() => ({
    enabled, pinned, openIds, unread, totalUnread, refreshTick, trayOpen, setTrayOpen,
    isPinned: (id) => pinned.some((p) => p.id === id),
    pin, unpin: removePin, openWindow, closeWindow, maxPinned: MAX_PINNED,
  }), [enabled, pinned, openIds, unread, totalUnread, refreshTick, trayOpen, pin, removePin, openWindow, closeWindow]);

  return <DockContext.Provider value={value}>{children}</DockContext.Provider>;
}

const OFF = {
  enabled: false, pinned: [], openIds: [], unread: {}, totalUnread: 0, refreshTick: {}, trayOpen: false,
  setTrayOpen() {}, isPinned: () => false, pin: () => false, unpin() {}, openWindow() {}, closeWindow() {}, maxPinned: 0,
};

export function useDock() {
  return useContext(DockContext) ?? OFF;
}
