import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import { useAuth } from "./AuthContext";
import { setCustomSoundAvailable } from "../lib/sounds";
import { registerPushSubscription } from "../lib/pushSubscription";

// Conexão em tempo real (Socket.io). Os eventos de dados (ticket:updated, workorder:updated…) são
// ouvidos por quem precisa deles. Os AVISOS ao usuário não passam mais por aqui: o servidor decide
// quem avisar e entrega pela central de notificações (ver NotificationsContext).

const SocketContext = createContext(null);
const ConnectedCtx  = createContext(false);

export function SocketProvider({ children }) {
  const { user, refreshUser } = useAuth();
  const [socket, setSocket] = useState(null);
  const userRef   = useRef(user);       // evita closure stale no handler do socket
  const [connected, setConnected] = useState(false);
  // Quem consome lê `socket.current` dentro de efeitos com [socket] nas dependências. O objeto muda quando o
  // socket nasce: os efeitos das telas rodam antes deste (filhos primeiro) e, ao recarregar a página já logado,
  // encontrariam `current` vazio e nunca se inscreveriam nos eventos
  const value = useMemo(() => ({ current: socket }), [socket]);

  // Mantém userRef sempre atualizado sem recriar o socket
  useEffect(() => { userRef.current = user; }, [user]);

  // Reflete disponibilidade do áudio customizado no módulo de sons
  useEffect(() => { setCustomSoundAvailable(user?.hasCustomNotificationSound); }, [user?.hasCustomNotificationSound]);

  // Pede permissão de notificação (todos os usuários logados) e registra push subscription
  useEffect(() => {
    // /push/subscribe é bloqueado até a troca de senha obrigatória
    if (!user || user.mustChangePassword) return;
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      Notification.requestPermission().then((perm) => {
        if (perm === "granted") registerPushSubscription();
      });
    } else if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      registerPushSubscription();
    }
  }, [user?.id, user?.mustChangePassword]);

  // Conexão WebSocket
  useEffect(() => {
    if (!user) {
      setSocket(null);
      setConnected(false);
      return undefined;
    }

    const s = io({
      path: "/socket.io",
      transports: ["websocket", "polling"],
      withCredentials: true,
    });
    setSocket(s);

    s.on("connect",    () => setConnected(true));
    s.on("disconnect", () => setConnected(false));

    s.on("user:updated", (data) => {
      if (data.id === userRef.current?.id) refreshUser();
    });

    return () => {
      s.disconnect();
      setSocket(null);
      setConnected(false);
    };
  }, [user?.id]);

  return (
    <SocketContext.Provider value={value}>
      <ConnectedCtx.Provider value={connected}>
        {children}
      </ConnectedCtx.Provider>
    </SocketContext.Provider>
  );
}

export function useSocket()          { return useContext(SocketContext); }
export function useSocketConnected() { return useContext(ConnectedCtx);  }
