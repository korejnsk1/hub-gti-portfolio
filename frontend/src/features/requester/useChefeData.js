import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useSocket, useSocketConnected, useOnReconnect } from "../../context/SocketContext";

// Dados do painel do chefe de setor: chamados do setor que esperam a aprovação dele, os eventos que
// esperam a aprovação da chefia da GTI (quando ele também é chefe da GTI) e o acompanhamento dos
// chamados abertos do setor. Atualiza em tempo real e a cada minuto.

export default function useChefeData() {
  const { user } = useAuth();
  const socket = useSocket();
  const connected = useSocketConnected();
  const isGtiChief = !!user?.isGtiChief;

  const [approvals, setApprovals] = useState([]);
  const [gti, setGti] = useState([]);
  const [open, setOpen] = useState([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [err, setErr] = useState("");
  const [rejecting, setRejecting] = useState(null); // { ticket, gti }

  const loadApprovals = useCallback(async () => {
    try { const { data } = await api.get("/tickets"); setApprovals(data.tickets ?? data ?? []); } catch { /* mantém */ }
  }, []);
  const loadGti = useCallback(async () => {
    if (!isGtiChief) return;
    try { const { data } = await api.get("/tickets", { params: { pendingGti: "true", limit: 100 } }); setGti(data.tickets ?? []); } catch { /* mantém */ }
  }, [isGtiChief]);
  const loadOpen = useCallback(async () => {
    try { const { data } = await api.get("/tickets", { params: { openDept: "true", limit: 100 } }); setOpen(data.tickets ?? []); } catch { /* mantém */ }
  }, []);
  const reload = useCallback(() => Promise.all([loadApprovals(), loadGti(), loadOpen()]), [loadApprovals, loadGti, loadOpen]);

  useEffect(() => {
    reload().finally(() => setLoading(false));
    const t = setInterval(reload, 60_000);
    return () => clearInterval(t);
  }, [reload]);

  useEffect(() => {
    const s = socket?.current;
    if (!s) return undefined;
    s.on("ticket:approval-needed", loadApprovals);
    s.on("ticket:gti-approval-needed", loadGti);
    s.on("ticket:created", loadOpen);
    s.on("ticket:updated", loadOpen);
    return () => {
      s.off("ticket:approval-needed", loadApprovals);
      s.off("ticket:gti-approval-needed", loadGti);
      s.off("ticket:created", loadOpen);
      s.off("ticket:updated", loadOpen);
    };
  }, [socket, connected, loadApprovals, loadGti, loadOpen]);

  useOnReconnect(reload);

  const decide = useCallback(async (ticket, status, note, isGti) => {
    setActing(true);
    setErr("");
    try {
      await api.post(`/tickets/${ticket.id}/approve`, { status, note: note || undefined });
      setRejecting(null);
      await (isGti ? loadGti() : loadApprovals());
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao processar aprovação");
    } finally {
      setActing(false);
    }
  }, [loadGti, loadApprovals]);

  return {
    isGtiChief, approvals, gti, open, loading, acting, err, reload,
    approve: (t, isGti = false) => decide(t, "APPROVED", undefined, isGti),
    startReject: (ticket, isGti = false) => { setErr(""); setRejecting({ ticket, gti: isGti }); },
    rejecting, cancelReject: () => { setErr(""); setRejecting(null); },
    confirmReject: (note) => decide(rejecting.ticket, "REJECTED", note, rejecting.gti),
  };
}
