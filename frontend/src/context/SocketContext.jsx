import { createContext, useContext, useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { useAuth } from "./AuthContext";
import { useMessagePopups } from "./MessagePopupContext";
import { playNewTicket, playNewMessage, playApproval, setCustomSoundAvailable } from "../lib/sounds";
import { registerPushSubscription } from "../lib/pushSubscription";

const SocketContext = createContext(null);
const ConnectedCtx  = createContext(false);
const UnreadCtx     = createContext(0);

const NOTIFY_ROLES    = ["TECHNICIAN", "ADMIN"];
const APPROVAL_ROLES  = ["CHEFE_SETOR"];

// Preferências do usuário (Perfil → Receber notificações). Ausente = ligado, para que uma
// sessão com o /auth/me antigo em cache continue recebendo os avisos.
const allows = (user, key) => user?.notifications?.[key] !== false;

// Título base da aba (sem badge de não lidos)
const BASE_TITLE = document.title || "HelpDesk";

export function SocketProvider({ children }) {
  const { user, refreshUser } = useAuth();
  const messagePopups = useMessagePopups();
  const socketRef   = useRef(null);
  const userRef     = useRef(user);       // evita closure stale no handler do socket
  const [connected, setConnected] = useState(false);
  const [unread,    setUnread]    = useState(0);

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
    } else if (Notification.permission === "granted") {
      registerPushSubscription();
    }
  }, [user?.id, user?.mustChangePassword]);

  // Badge no título da aba
  useEffect(() => {
    document.title = unread > 0 ? `(${unread}) ${BASE_TITLE}` : BASE_TITLE;
  }, [unread]);

  // Zera badge quando o técnico foca na aba
  useEffect(() => {
    const handleFocus = () => setUnread(0);
    window.addEventListener("focus", handleFocus);
    return () => window.removeEventListener("focus", handleFocus);
  }, []);

  // Conexão WebSocket
  useEffect(() => {
    if (!user) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      setConnected(false);
      return;
    }

    const socket = io({
      path: "/socket.io",
      transports: ["websocket", "polling"],
      withCredentials: true,
    });
    socketRef.current = socket;

    socket.on("connect",    () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));

    socket.on("ticket:created", (data) => {
      const u = userRef.current;
      if (!u || !NOTIFY_ROLES.includes(u.role) || !allows(u, "newTickets")) return;

      // Não notifica quem abriu o chamado
      if (data.fromUserId != null && Number(data.fromUserId) === u.id) return;

      // Técnico com núcleo definido: filtra por núcleo
      if (
        u.role === "TECHNICIAN" &&
        u.nucleoResponsavel &&
        data.nucleoResponsavel &&
        data.nucleoResponsavel !== u.nucleoResponsavel
      ) return;

      playNewTicket();

      // Incrementa badge só se a aba não estiver em foco
      if (!document.hasFocus()) {
        setUnread((n) => n + 1);
      }

      // Notificação do sistema operacional
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        const body = [data.department, data.category, data.subcategory]
          .filter(Boolean)
          .join(" · ");

        const notif = new Notification(`🔔 Novo chamado — ${data.ticketNumber}`, {
          body,
          icon: "/favicon.ico",
          tag:  data.ticketNumber,   // evita duplicatas para o mesmo chamado
        });

        // Clicar na notificação traz o browser para o foco
        notif.onclick = () => {
          window.focus();
          notif.close();
        };
      }
    });

    socket.on("ticket:message", ({ ticketId, ticketNumber, fromUserId, openedById, nucleoResponsavel, assignedTechId, requesterName }) => {
      const u = userRef.current;
      if (!u || !allows(u, "ticketMessages")) return;

      // Técnico / Admin
      if (NOTIFY_ROLES.includes(u.role)) {
        // Mensagem enviada por outro técnico/admin ao solicitante não é dirigida à
        // equipe — só a resposta do PRÓPRIO solicitante deve notificar a equipe
        if (fromUserId != null) return;

        // Técnico com núcleo definido: filtra por núcleo, igual ticket:created
        if (
          u.role === "TECHNICIAN" &&
          u.nucleoResponsavel &&
          nucleoResponsavel &&
          nucleoResponsavel !== u.nucleoResponsavel
        ) return;

        // Só é notificado de chamados que a própria pessoa está atendendo (técnico OU
        // admin) — chamado ainda sem técnico atribuído (assignedTechId nulo) continua
        // avisando o núcleo inteiro, já que ninguém "puxou" ele ainda.
        if (assignedTechId != null && Number(assignedTechId) !== u.id) return;

        playNewMessage();
        if (!document.hasFocus()) setUnread((n) => n + 1);
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          const notif = new Notification(`💬 Nova mensagem — ${ticketNumber || ticketId}`, {
            body: "O solicitante respondeu no chamado. Clique para visualizar.",
            icon: "/favicon.ico",
            tag:  `msg-${ticketId}`,
          });
          notif.onclick = () => { window.focus(); notif.close(); };
        }
        messagePopups?.addPopup({
          ticketId,
          ticketNumber,
          title: `💬 Nova mensagem — ${ticketNumber || ticketId}`,
          body: requesterName ? `${requesterName} respondeu no chamado.` : "O solicitante respondeu no chamado.",
          href: `/painel/chamado/${ticketId}`,
        });
        return;
      }

      // Solicitante (USER): notifica quando o técnico responde no SEU chamado
      if (
        u.role === "USER" &&
        fromUserId != null &&          // veio de um técnico (não do próprio usuário)
        openedById != null &&
        Number(openedById) === u.id    // é o dono do chamado
      ) {
        playNewMessage();
        if (!document.hasFocus()) setUnread((n) => n + 1);
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          const notif = new Notification("Nova resposta no seu chamado", {
            body: "O técnico respondeu sua solicitação. Clique para visualizar.",
            icon: "/favicon.ico",
            tag:  `msg-${ticketId}`,
          });
          notif.onclick = () => { window.focus(); notif.close(); };
        }
        messagePopups?.addPopup({
          ticketId,
          ticketNumber,
          title: "Nova resposta no seu chamado",
          body: `O técnico respondeu sua solicitação — ${ticketNumber}.`,
          href: `/meus-chamados?q=${encodeURIComponent(ticketNumber || "")}`,
        });
      }
    });

    socket.on("ticket:updated", ({ ticketId, status, openedById }) => {
      const u = userRef.current;
      if (!u || u.role !== "USER" || !openedById || Number(openedById) !== u.id) return;
      if (!allows(u, "ticketStatus")) return;

      playNewMessage();
      if (!document.hasFocus()) setUnread((n) => n + 1);
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        const labels = {
          VIEWED:     "Visualizado pelo técnico",
          EN_ROUTE:   "Técnico a caminho",
          IN_SERVICE: "Em atendimento",
          COMPLETED:  "Concluído",
          CANCELADO:  "Cancelado",
        };
        const notif = new Notification("Atualização no seu chamado", {
          body: labels[status] || `Status: ${status}`,
          icon: "/favicon.ico",
          tag:  `status-${ticketId}`,
        });
        notif.onclick = () => { window.focus(); notif.close(); };
      }
    });

    socket.on("user:updated", (data) => {
      if (data.id === userRef.current?.id) {
        refreshUser();
      }
    });

    socket.on("ticket:approval-needed", (data) => {
      const u = userRef.current;
      if (!u || !APPROVAL_ROLES.includes(u.role) || !allows(u, "approvals")) return;

      // Filtra por departamento — chefe recebe notificação do próprio setor
      // OU de qualquer outro setor sob sua chefia (DepartmentChief)
      const chiefDeptIds = [
        u.department?.id,
        ...(u.chiefDepartments || []).map((d) => d.id),
      ].filter(Boolean);
      if (chiefDeptIds.length > 0 && data.departmentId && !chiefDeptIds.includes(data.departmentId)) return;

      playApproval();

      if (!document.hasFocus()) {
        setUnread((n) => n + 1);
      }

      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        const body = [data.department, data.category, data.subcategory].filter(Boolean).join(" · ");
        const notif = new Notification(`Aprovação necessária — ${data.ticketNumber}`, {
          body,
          icon: "/favicon.ico",
          tag: `approval-${data.ticketNumber}`,
        });
        notif.onclick = () => { window.focus(); notif.close(); };
      }
    });

    socket.on("ticket:gti-approval-needed", (data) => {
      const u = userRef.current;
      if (!u || !u.isGtiChief || !allows(u, "approvals")) return;

      playApproval();
      if (!document.hasFocus()) setUnread((n) => n + 1);

      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        const body = [data.department, data.category, data.subcategory].filter(Boolean).join(" · ");
        const notif = new Notification(`Aprovação GTI necessária — ${data.ticketNumber}`, {
          body,
          icon: "/favicon.ico",
          tag: `gti-approval-${data.ticketNumber}`,
        });
        notif.onclick = () => { window.focus(); notif.close(); };
      }
    });

    socket.on("password-reset:requested", ({ name }) => {
      const u = userRef.current;
      if (!u || u.role !== "ADMIN" || !allows(u, "passwordReset")) return;

      playApproval();
      if (!document.hasFocus()) setUnread((n) => n + 1);

      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        const notif = new Notification("Redefinição de senha solicitada", {
          body: name ? `Pedido de redefinição de senha para ${name}.` : "Nova solicitação na tela de Usuários.",
          icon: "/favicon.ico",
          tag:  `password-reset-${name || "nova"}`,
        });
        notif.onclick = () => { window.focus(); notif.close(); };
      }
    });

    socket.on("password-reset:resolved", ({ userId }) => {
      const u = userRef.current;
      if (!u || Number(userId) !== u.id || !allows(u, "passwordReset")) return;

      playNewMessage();
      if (!document.hasFocus()) setUnread((n) => n + 1);

      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        const notif = new Notification("Senha redefinida", {
          body: "Sua senha foi redefinida pela GTI. Entre com a senha provisória informada pela equipe.",
          icon: "/favicon.ico",
          tag:  `password-reset-done-${u.id}`,
        });
        notif.onclick = () => { window.focus(); notif.close(); };
      }
    });

    socket.on("workorder:authorization-needed", (data) => {
      const u = userRef.current;
      if (!u || Number(data.authorizerId) !== u.id) return;

      playApproval();
      if (!document.hasFocus()) setUnread((n) => n + 1);

      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        const notif = new Notification(`Autorização necessária — ${data.osNumber}`, {
          body: data.tipoName || "",
          icon: "/favicon.ico",
          tag: `os-authorization-${data.osNumber}`,
        });
        notif.onclick = () => { window.focus(); notif.close(); };
      }
    });

    socket.on("workorder:delivery-term-needed", (data) => {
      const u = userRef.current;
      if (!u || Number(data.recipientId) !== u.id) return;

      playApproval();
      if (!document.hasFocus()) setUnread((n) => n + 1);

      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        const notif = new Notification(`Termo de recebimento pendente — ${data.osNumber}`, {
          body: data.tipoName || "",
          icon: "/favicon.ico",
          tag: `os-delivery-term-${data.osNumber}`,
        });
        notif.onclick = () => { window.focus(); notif.close(); };
      }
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
        <UnreadCtx.Provider value={unread}>
          {children}
        </UnreadCtx.Provider>
      </ConnectedCtx.Provider>
    </SocketContext.Provider>
  );
}

export function useSocket()          { return useContext(SocketContext); }
export function useSocketConnected() { return useContext(ConnectedCtx);  }
export function useUnreadCount()     { return useContext(UnreadCtx);     }
