import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import { playNotification } from "../lib/sounds";
import { useAuth } from "./AuthContext";
import { useSocket, useSocketConnected } from "./SocketContext";

// Central de notificações: o histórico do usuário (o sino). O servidor decide quem avisar e grava
// cada aviso; aqui chega em tempo real (evento "notification:new"), soma no contador, toca o som e,
// com a aba em segundo plano, mostra o aviso do sistema operacional. Ao reconectar, recarrega o
// histórico para não perder o que chegou enquanto estava offline.

const NotificationsContext = createContext(null);
const BASE_TITLE = document.title || "HelpDesk";

function announce(n) {
  playNotification();
  if (typeof Notification !== "undefined" && Notification.permission === "granted" && !document.hasFocus()) {
    const notif = new Notification(n.title, { body: n.body || "", icon: "/favicon.ico", tag: n.tag || `notification-${n.id}` });
    notif.onclick = () => { window.focus(); notif.close(); };
  }
}

export function NotificationsProvider({ children }) {
  const { user } = useAuth();
  const socket = useSocket();
  const connected = useSocketConnected();
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const { data } = await api.get("/notifications");
      setItems(data.items ?? []);
      setUnread(data.unread ?? 0);
      setHasMore(!!data.hasMore);
    } catch { /* o sino fica como estava */ } finally { setLoading(false); }
  }, [user?.id]);

  useEffect(() => {
    if (!user) { setItems([]); setUnread(0); setHasMore(false); setOpen(false); return; }
    load();
  }, [user?.id]);

  // Tempo real. `connected` na lista de dependências religa o ouvinte quando o socket (criado pelo
  // SocketProvider depois deste efeito) passa a existir, e recarrega o que chegou durante uma queda.
  useEffect(() => {
    const s = socket?.current;
    if (!s || !user || !connected) return undefined;
    const onNew = (n) => {
      setItems((prev) => [n, ...prev.filter((x) => x.id !== n.id)]);
      if (n.fresh) setUnread((u) => u + 1);
      announce(n);
    };
    s.on("notification:new", onNew);
    load();
    return () => s.off("notification:new", onNew);
  }, [socket, user?.id, connected]);

  // Contador no título da aba
  useEffect(() => { document.title = unread > 0 ? `(${unread}) ${BASE_TITLE}` : BASE_TITLE; }, [unread]);

  const markRead = useCallback(async (id) => {
    const target = itemsRef.current.find((n) => n.id === id);
    if (!target || target.readAt) return;
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)));
    setUnread((u) => Math.max(0, u - 1));
    try { await api.post("/notifications/read", { ids: [id] }); } catch { load(); }
  }, [load]);

  // Marcar como lido tudo que aponta para uma tela (ex.: abriu o chamado)
  const markReadByHref = useCallback(async (href) => {
    const pending = itemsRef.current.filter((n) => !n.readAt && n.href === href);
    if (pending.length === 0) return;
    const now = new Date().toISOString();
    setItems((prev) => prev.map((n) => (!n.readAt && n.href === href ? { ...n, readAt: now } : n)));
    setUnread((u) => Math.max(0, u - pending.length));
    try { await api.post("/notifications/read", { href }); } catch { load(); }
  }, [load]);

  const markAllRead = useCallback(async () => {
    const now = new Date().toISOString();
    setItems((prev) => prev.map((n) => (n.readAt ? n : { ...n, readAt: now })));
    setUnread(0);
    try { await api.post("/notifications/read", { all: true }); } catch { load(); }
  }, [load]);

  const remove = useCallback(async (id) => {
    const target = itemsRef.current.find((n) => n.id === id);
    setItems((prev) => prev.filter((n) => n.id !== id));
    if (target && !target.readAt) setUnread((u) => Math.max(0, u - 1));
    try { await api.delete(`/notifications/${id}`); } catch { load(); }
  }, [load]);

  const clearRead = useCallback(async () => {
    setItems((prev) => prev.filter((n) => !n.readAt));
    try { await api.delete("/notifications"); } catch { load(); }
  }, [load]);

  const loadMore = useCallback(async () => {
    const last = itemsRef.current[itemsRef.current.length - 1];
    if (!last) return;
    try {
      const { data } = await api.get("/notifications", { params: { before: last.id } });
      setItems((prev) => [...prev, ...(data.items ?? []).filter((n) => !prev.some((p) => p.id === n.id))]);
      setHasMore(!!data.hasMore);
    } catch { /* tenta de novo no próximo clique */ }
  }, []);

  const value = useMemo(() => ({
    items, unread, hasMore, loading, open, setOpen, markRead, markReadByHref, markAllRead, remove, clearRead, loadMore,
  }), [items, unread, hasMore, loading, open, markRead, markReadByHref, markAllRead, remove, clearRead, loadMore]);

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

// Enquanto a tela de um chamado está aberta, os avisos dele (os que já existiam e os que chegarem
// agora) ficam como lidos: quem está olhando para o chamado não precisa do aviso no sino.
export function useReadWhileViewing(href) {
  const { markReadByHref, unread } = useNotifications();
  useEffect(() => { if (href) markReadByHref(href); }, [href, unread, markReadByHref]);
}

const NONE = {
  items: [], unread: 0, hasMore: false, loading: false, open: false, setOpen() {},
  markRead() {}, markReadByHref() {}, markAllRead() {}, remove() {}, clearRead() {}, loadMore() {},
};

export function useNotifications() {
  return useContext(NotificationsContext) ?? NONE;
}
