import { createContext, useContext, useEffect, useRef, useState } from "react";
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
  const socketRef = useRef(null);
  const userRef   = useRef(user);       // evita closure stale no handler do socket
  const [connected, setConnected] = useState(false);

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
      socketRef.current?.disconnect();
      socketRef.current = null;
      setConnected(false);
      return undefined;
    }

    const socket = io({
      path: "/socket.io",
      transports: ["websocket", "polling"],
      withCredentials: true,
    });
    socketRef.current = socket;

    socket.on("connect",    () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));

    socket.on("user:updated", (data) => {
      if (data.id === userRef.current?.id) refreshUser();
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [user?.id]);

  return (
    <SocketContext.Provider value={socketRef}>
      <ConnectedCtx.Provider value={connected}>
        {children}
      </ConnectedCtx.Provider>
    </SocketContext.Provider>
  );
}

export function useSocket()          { return useContext(SocketContext); }
export function useSocketConnected() { return useContext(ConnectedCtx);  }
