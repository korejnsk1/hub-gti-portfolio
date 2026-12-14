import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Clock, DatabaseBackup, RefreshCw, ShieldOff } from "lucide-react";
import EmptyState from "../../../components/kit/EmptyState";
import SectionCard from "../../../components/kit/SectionCard";
import { Spinner } from "../../../components/ui";
import { useOnReconnect } from "../../../context/SocketContext";
import { api } from "../../../lib/api";
import HostsTabs from "../HostsTabs";
import { RUN_FAILED, RUN_SUCCESS, formatBytes, formatDuration, formatFinishedAt, relativeTime, sizeChange } from "./backupView";

const REFRESH_MS = 5 * 60_000;
const MESSAGE_LIMIT = 160;
const STATES = {
  ok:     { label: "Em dia", count: "em dia", dot: "bg-emerald-500", badge: "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300" },
  failed: { label: "Falhou", count: "com falha", dot: "bg-red-500", badge: "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300" },
  late:   { label: "Atrasado", count: "atrasados", dot: "bg-amber-500", badge: "bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300" },
  never:  { label: "Sem registro", count: "sem registro", dot: "bg-slate-400", badge: "bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-gray-300" },
};

const HISTORY = {
  [RUN_SUCCESS]: { label: "Sucesso", color: STATES.ok.dot },
  [RUN_FAILED]: { label: "Falha", color: STATES.failed.dot },
  null: { label: "Sem registro", color: "bg-slate-200 dark:bg-gray-700" },
};

function useBackups() {
  const [state, setState] = useState({ loading: true });
  const [request, setRequest] = useState(0);
  const refresh = useCallback(() => {
    if (!document.hidden) setRequest((n) => n + 1);
  }, []);

  useOnReconnect(refresh);
  useEffect(() => {
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refresh]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setState((prev) => ({ loading: true, data: prev.data }));
    api.get("/monitoring/backups", { signal })
      .then(({ data }) => {
        if (!signal.aborted) setState({ data, loading: false });
      })
      .catch(({ response }) => {
        if (signal.aborted) return;
        const disabled = response?.status === 403 && response.data?.code === "HOSTS_DISABLED";
        setState({ loading: false, disabled, error: true });
      });
    return () => controller.abort();
  }, [request]);

  return { ...state, refresh };
}

function History({ days }) {
  return (
    <div className="mt-auto pt-4">
      <div className="flex gap-0.5">
        {days.map(({ date, status, sizeBytes }) => {
          const { color, label } = HISTORY[status];
          const day = date.split("-").slice(1).reverse().join("/");
          const title = `${day} — ${label}${sizeBytes == null ? "" : ` · ${formatBytes(sizeBytes)}`}`;
          return <span key={date} role="img" aria-label={title} title={title} className={`aspect-square flex-1 rounded-sm ${color}`} />;
        })}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-slate-500 dark:text-gray-400">
        <span>{days.length} dias atrás</span><span>hoje</span>
      </div>
    </div>
  );
}

function Failure({ message }) {
  const [expanded, setExpanded] = useState(false);
  const long = message.length > MESSAGE_LIMIT;
  return (
    <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700 dark:bg-red-900/20 dark:text-red-300">
      <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{long && !expanded ? `${message.slice(0, MESSAGE_LIMIT)}…` : message}</p>
      {long && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)} className="mt-1 font-medium underline">
          {expanded ? "Mostrar menos" : "Mostrar mais"}
        </button>
      )}
    </div>
  );
}

function BackupCard({ target, timeZone, generatedAt }) {
  const { label, state, lastRun, lastSuccess, days } = target;
  const status = STATES[state];
  const change = sizeChange(days);
  const fileName = lastSuccess?.fileName || lastRun?.fileName;
  return (
    <SectionCard title={label} className="flex min-w-0 flex-col [overflow-wrap:anywhere]"
      action={<span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${status.badge}`}>{status.label}</span>}>
      <div className="space-y-1.5 text-sm text-slate-700 dark:text-gray-200">
        <div className="flex flex-wrap justify-between gap-x-2 text-xs text-slate-500 dark:text-gray-400">
          <span>Último backup bom:</span>
          {lastSuccess && <span>{relativeTime(lastSuccess.finishedAt, generatedAt)}</span>}
        </div>
        {lastSuccess ? (
          <p className="font-medium tabular-nums">
            {formatFinishedAt(lastSuccess.finishedAt, timeZone)} · {formatBytes(lastSuccess.sizeBytes)} · {formatDuration(lastSuccess.durationSec)}
          </p>
        ) : <p>Nenhum backup bem-sucedido</p>}
        {fileName && <p className="font-mono text-xs text-slate-500 dark:text-gray-400">{fileName}</p>}
        {change && (
          <p className={`flex items-center gap-1 text-xs ${change.alarming ? "font-medium text-amber-700 dark:text-amber-300" : "text-slate-500 dark:text-gray-400"}`}>
            {change.alarming && <AlertTriangle size={14} />}
            {change.pct < 0 ? "−" : change.pct > 0 ? "+" : ""}{Math.abs(change.pct)}% em relação ao anterior
          </p>
        )}
      </div>
      {lastRun?.status === RUN_FAILED && <Failure key={lastRun.finishedAt} message={lastRun.message || "A última tentativa de backup falhou."} />}
      <History days={days} />
    </SectionCard>
  );
}

function Backups({ data, loading, refresh, disabled, error }) {
  if (disabled) return <EmptyState icon={ShieldOff} title="Módulo Monitoramento desligado" description="Ligue o módulo em Configurações › Sistema › Zabbix / AD para acompanhar os backups." />;
  if (error) return (
    <EmptyState icon={AlertTriangle} tone="warning" title="Não foi possível carregar os backups"
      action={<button type="button" className="btn-secondary" onClick={refresh}>Tentar de novo</button>} />
  );
  if (!data) return <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>;

  const { schedule, targets, generatedAt } = data;
  const city = schedule.timezone.split("/").pop().replaceAll("_", " ");
  return (
    <>
      <div className="card flex flex-wrap items-center gap-4 p-4 text-sm">
        <p className="flex items-center gap-2 font-medium text-slate-800 dark:text-gray-100">
          <Clock size={16} className="text-slate-400" /> Backup diário às {schedule.time} ({city})
        </p>
        <div className="flex flex-1 flex-wrap gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-gray-300">
          {Object.entries(STATES).map(([key, status]) => {
            const count = targets.filter((t) => t.state === key).length;
            return (
              <span key={key} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className={`h-2 w-2 rounded-full ${status.dot}`} />
                {count} {key === "late" && count === 1 ? "atrasado" : status.count}
              </span>
            );
          })}
        </div>
        <button type="button" onClick={refresh} disabled={loading} className="btn-secondary px-3 py-1.5 text-xs">
          {loading ? <Spinner className="h-4 w-4" /> : <RefreshCw size={14} />} Atualizar
        </button>
      </div>
      {targets.some((target) => target.lastRun) ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {targets.map((target) => <BackupCard key={target.target} target={target} timeZone={schedule.timezone} generatedAt={generatedAt} />)}
        </div>
      ) : (
        <EmptyState icon={DatabaseBackup} title="Nenhum backup registrado"
          description={<>Instale o script <code>ops/backup</code> no servidor. Ele enviará os resultados após a próxima execução das {schedule.time} ({city}).</>} />
      )}
    </>
  );
}

export default function BackupsPage() {
  const state = useBackups();
  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="mx-auto max-w-[1500px] space-y-4 p-4 md:p-6">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Monitoramento</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">Backups dos bancos de dados nos últimos 30 dias.</p>
        </div>
        <HostsTabs />
        <Backups {...state} />
      </main>
    </div>
  );
}
