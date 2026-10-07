import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";

// Respostas prontas do usuário (pessoais + compartilhadas pela equipe). Só técnico/admin.
export default function useCannedReplies(enabled) {
  const [replies, setReplies] = useState([]);

  const reload = useCallback(async () => {
    try { setReplies((await api.get("/canned-replies")).data); } catch { setReplies([]); }
  }, []);

  useEffect(() => { if (enabled) reload(); }, [enabled, reload]);

  const save = useCallback(async (reply, { id, shared } = {}) => {
    if (id) await api.patch(`/canned-replies/${id}`, reply);
    else await api.post("/canned-replies", { ...reply, shared: !!shared });
    await reload();
  }, [reload]);

  const remove = useCallback(async (id) => {
    await api.delete(`/canned-replies/${id}`);
    await reload();
  }, [reload]);

  return { replies, save, remove };
}

// {{solicitante}} e {{tecnico}} viram o primeiro nome de cada um
export function fillReply(text, { requester, technician }) {
  const first = (n) => (n ? n.trim().split(/\s+/)[0] : "");
  return text.replace(/\{\{\s*solicitante\s*\}\}/gi, first(requester)).replace(/\{\{\s*tecnico\s*\}\}/gi, first(technician));
}
