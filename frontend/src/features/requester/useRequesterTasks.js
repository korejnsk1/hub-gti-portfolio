import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { useSocket, useSocketConnected, useOnReconnect } from "../../context/SocketContext";

// Pendências de OS de quem pede (usuário comum ou chefe de setor): autorizar ou recusar uma OS aberta
// em nome dele e aceitar o termo de recebimento do equipamento. Fica em tempo real pelos eventos das
// OS. As duas telas (Meus chamados e o painel do chefe) usam este mesmo hook.

export default function useRequesterTasks() {
  const socket = useSocket();
  const connected = useSocketConnected();
  const [authorizations, setAuthorizations] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [err, setErr] = useState("");
  const [rejecting, setRejecting] = useState(null); // OS cuja recusa está sendo escrita
  const [termOs, setTermOs] = useState(null);       // OS cujo termo está aberto

  const loadAuthorizations = useCallback(async () => {
    try { setAuthorizations((await api.get("/users/me/authorizations")).data ?? []); } catch { /* mantém */ }
  }, []);
  const loadDeliveries = useCallback(async () => {
    try { setDeliveries((await api.get("/users/me/delivery-confirmations")).data ?? []); } catch { /* mantém */ }
  }, []);
  const reload = useCallback(() => Promise.all([loadAuthorizations(), loadDeliveries()]), [loadAuthorizations, loadDeliveries]);

  useEffect(() => { reload().finally(() => setLoading(false)); }, [reload]);
  useOnReconnect(reload);

  useEffect(() => {
    const s = socket?.current;
    if (!s) return undefined;
    s.on("workorder:authorization-needed", loadAuthorizations);
    s.on("workorder:updated", reload);
    s.on("workorder:delivery-term-needed", loadDeliveries);
    return () => {
      s.off("workorder:authorization-needed", loadAuthorizations);
      s.off("workorder:updated", reload);
      s.off("workorder:delivery-term-needed", loadDeliveries);
    };
  }, [socket, connected, loadAuthorizations, loadDeliveries, reload]);

  const decide = useCallback(async (os, status, note) => {
    setActing(true);
    setErr("");
    try {
      await api.post(`/work-orders/${os.id}/authorize`, { status, note: note || undefined });
      setRejecting(null);
      await loadAuthorizations();
      return true;
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao processar autorização");
      return false;
    } finally {
      setActing(false);
    }
  }, [loadAuthorizations]);

  return {
    authorizations, deliveries, loading, acting, err, setErr,
    count: authorizations.length + deliveries.length,
    authorize: (os) => decide(os, "APPROVED"),
    reject: (os, note) => decide(os, "REJECTED", note),
    rejecting, startReject: (os) => { setErr(""); setRejecting(os); }, cancelReject: () => { setErr(""); setRejecting(null); },
    termOs, openTerm: setTermOs, closeTerm: () => setTermOs(null),
    termConfirmed: () => { setTermOs(null); loadDeliveries(); },
    reload,
  };
}
