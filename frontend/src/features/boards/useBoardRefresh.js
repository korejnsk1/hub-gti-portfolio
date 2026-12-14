import { useEffect, useRef } from "react";
import { useSocket } from "../../context/SocketContext";

const DEBOUNCE_MS = 1500;

export default function useBoardRefresh(refresh, { tickets = false } = {}) {
  const socket = useSocket();
  const latest = useRef(refresh);
  // O timer usa os filtros atuais sem reiniciar a cada renderização.
  useEffect(() => { latest.current = refresh; }, [refresh]);

  useEffect(() => {
    const s = socket?.current;
    if (!s) return;
    let timer, pendingId;
    let dirty = false;

    const flush = () => {
      clearTimeout(timer);
      if (!dirty || document.visibilityState === "hidden") return;
      dirty = false;
      const id = pendingId;
      pendingId = undefined;
      return latest.current(id);
    };
    const schedule = ({ id } = {}) => {
      clearTimeout(timer);
      // Vários IDs ou evento sem ID exigem uma única atualização completa.
      pendingId = !dirty || pendingId === id ? id : undefined;
      dirty = true;
      if (document.visibilityState !== "hidden") timer = setTimeout(flush, DEBOUNCE_MS);
    };

    // Uma OS pode mudar as etapas de vários chamados, inclusive ao trocar de vínculo.
    const events = ["workorder:created", "workorder:updated", "workorder:deleted"];
    if (tickets) events.push("ticket:created", "ticket:updated");
    events.forEach((event) => s.on(event, schedule));
    document.addEventListener("visibilitychange", flush);
    return () => {
      clearTimeout(timer);
      events.forEach((event) => s.off(event, schedule));
      document.removeEventListener("visibilitychange", flush);
    };
  }, [socket, tickets]);
}
