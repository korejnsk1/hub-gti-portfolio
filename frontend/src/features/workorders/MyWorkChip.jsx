import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useSocket, useOnReconnect } from "../../context/SocketContext";
import { shortOsNumber } from "../../lib/osConstants";
import { serverNow, useServerTick } from "../../lib/serverTime";
import { formatClock } from "../osDetail/workTime";
import { useOsRules } from "./osRules";

// Atalho "Em trabalho: OS …" na barra de filtros dos quadros: a OS de manutenção que eu assumi, com o tempo
// da sessão correndo. Some quando não há trabalho aberto; assumir/pausar em qualquer tela chega pelo socket.

function Running({ work }) {
  useServerTick(1000);
  return (
    <Link
      to={`/painel/os/${work.osId}`}
      title={`Você está trabalhando na ${work.osNumber}. Abrir a OS`}
      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200 dark:hover:bg-emerald-900/50"
    >
      <span className="relative inline-flex h-2 w-2" aria-hidden="true">
        <span className="absolute inset-0 rounded-full bg-emerald-400 opacity-75 motion-safe:animate-ping" />
        <span className="relative h-2 w-2 rounded-full bg-emerald-500" />
      </span>
      Em trabalho:
      <span className="font-semibold underline decoration-emerald-400/60 underline-offset-2">OS {shortOsNumber(work.osNumber)}</span>
      <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-300">{formatClock(serverNow() - new Date(work.startedAt).getTime())}</span>
    </Link>
  );
}

export default function MyWorkChip() {
  const { user } = useAuth();
  const socket = useSocket();
  const { workTime } = useOsRules();
  const staff = workTime && ["TECHNICIAN", "ADMIN"].includes(user?.role);
  const [work, setWork] = useState(null);

  const load = useCallback(() => {
    api.get("/work-orders/my-work").then((r) => setWork(r.data.active)).catch(() => {});
  }, []);

  useEffect(() => { if (staff) load(); }, [staff, load]);
  useOnReconnect(() => { if (staff) load(); });

  useEffect(() => {
    const s = socket?.current;
    if (!s || !staff) return undefined;
    let timer;
    const onUpdated = () => { clearTimeout(timer); timer = setTimeout(load, 300); };
    s.on("workorder:updated", onUpdated);
    return () => { clearTimeout(timer); s.off("workorder:updated", onUpdated); };
  }, [socket, staff, load]);

  return staff && work ? <Running work={work} /> : null;
}
