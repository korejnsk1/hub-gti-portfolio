import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";

// Fila de chamados aguardando aprovação do usuário (chefe do setor ou Chefe da GTI).
// `params` são os filtros da listagem (ex.: { pendingForDept: 3 }); null desliga a fila.

export default function useApprovalQueue(params) {
  const enabled = !!params;
  const paramsKey = JSON.stringify(params);

  const [items, setItems] = useState([]);
  const [rejectId, setRejectId] = useState(null);
  const [note, setNote] = useState("");
  const [acting, setActing] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    if (!enabled) return;
    try {
      const { data } = await api.get("/tickets", { params: { ...JSON.parse(paramsKey), limit: 100 } });
      setItems(data.tickets ?? []);
    } catch { /* a fila só não aparece; o painel continua funcionando */ }
  }, [enabled, paramsKey]);

  useEffect(() => { load(); }, [load]);

  async function decide(ticketId, status, reason) {
    setActing(true);
    setErr("");
    try {
      await api.post(`/tickets/${ticketId}/approve`, { status, note: reason || undefined });
      setRejectId(null);
      setNote("");
      load();
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao processar aprovação");
    } finally {
      setActing(false);
    }
  }

  return {
    enabled, items,
    rejectId, note, setNote, acting, err,
    approve: (id) => decide(id, "APPROVED"),
    startReject: (id) => { setRejectId(id); setNote(""); setErr(""); },
    cancelReject: () => { setRejectId(null); setErr(""); },
    confirmReject: () => decide(rejectId, "REJECTED", note),
  };
}
