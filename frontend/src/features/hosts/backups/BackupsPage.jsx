import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Clock, DatabaseBackup, RefreshCw, ShieldOff } from "lucide-react";
import EmptyState from "../../../components/kit/EmptyState";
import SectionCard from "../../../components/kit/SectionCard";
import { Spinner } from "../../../components/ui";
import { useOnReconnect } from "../../../context/SocketContext";
import { useToast } from "../../../context/ToastContext";
import { api } from "../../../lib/api";
import { BulkDialog } from "../../selection/BulkUi";
import HostsTabs from "../HostsTabs";
import {
  REQUEST_RUNNING, RUN_FAILED, RUN_SUCCESS, activeRequest, expiredNotice, formatBytes, formatDuration,
  formatFinishedAt, formatTime, isBusy, relativeTime, requestLabel, sizeChange, trackRequests,
} from "./backupView";

const BACKUPS_URL = "/monitoring/backups";
const ALL_DATABASES = { target: null, label: "todos os bancos de dados" };
const REFRESH_MS = 5 * 60_000;
const ACTIVE_REFRESH_MS = 10_000;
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

function hostsDisabled(response) {
  return response?.status === 403 && response.data?.code === "HOSTS_DISABLED";
}

function backupError(response) {
  if (hostsDisabled(response)) return "Módulo Monitoramento desligado";
  if (response?.status === 403) return "Apenas administradores podem pedir backups.";
  if (response?.status === 400) return "Pedido de backup inválido.";
  return "Não foi possível pedir o backup. Tente novamente.";
}

function useBackups() {
  const addToast = useToast();
  const tracking = useRef([]);
  const [state, setState] = useState({ loading: true });
  const [request, setRequest] = useState(0);
  const [sending, setSending] = useState(false);
  const interval = state.data?.requests.length ? ACTIVE_REFRESH_MS : REFRESH_MS;
  const refresh = useCallback(() => {
    if (!document.hidden) setRequest((n) => n + 1);
  }, []);

  useOnReconnect(refresh);
  useEffect(() => {
    const timer = setInterval(refresh, interval);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refresh, interval]);

  useEffect(() => {
    if (!state.data) return;
    const next = trackRequests(tracking.current, state.data);
    tracking.current = next.tracking;
    next.results.forEach(addToast);
  }, [state.data, addToast]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setState((prev) => ({ loading: true, data: prev.data }));
    api.get(BACKUPS_URL, { signal })
      .then(({ data }) => {
        if (!signal.aborted) setState({ data, loading: false });
      })
      .catch(({ response }) => {
        if (signal.aborted) return;
        setState((prev) => ({
          loading: false, disabled: hostsDisabled(response), error: true,
          data: response?.status === 403 ? undefined : prev.data,
        }));
      });
    return () => controller.abort();
  }, [request]);

  async function runBackup(target) {
    setSending(true);
    try {
      const { data: { request: accepted, existing } } = await api.post(`${BACKUPS_URL}/run`, { target });
      addToast(existing
        ? { type: "info", message: "Já havia um pedido em andamento" }
        : { type: "success", message: "Backup pedido" });
      // O pedido pode terminar antes mesmo da primeira atualização.
      setState((prev) => {
        if (!prev.data || prev.data.requests.some(({ id }) => id === accepted.id)) return prev;
        return { ...prev, data: { ...prev.data, requests: [...prev.data.requests, accepted] } };
      });
      setRequest((n) => n + 1);
    } catch ({ response }) {
      addToast({ type: "error", message: backupError(response) });
      if (response?.status === 403) setRequest((n) => n + 1);
    } finally {
      setSending(false);
    }
  }

  return { ...state, refresh, sending, runBackup };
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

function RequestStatus({ request, timeZone }) {
  return (
    <div role="status" className="space-y-1 text-xs">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 font-medium text-brand-700 dark:bg-brand-900/30 dark:text-brand-300">
        {request.status === REQUEST_RUNNING && <Spinner className="h-3.5 w-3.5" />}
        {requestLabel(request.status)}
      </span>
      <p className="text-slate-500 dark:text-gray-400">pedido por {request.requestedBy.name} às {formatTime(request.requestedAt, timeZone)}</p>
    </div>
  );
}

function BackupCard({ target, timeZone, generatedAt, request, onAsk }) {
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
      {lastRun?.forced && (
        <p className="text-xs text-slate-500 dark:text-gray-400">
          Última execução: <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium dark:bg-gray-800">manual</span>
        </p>
      )}
      {lastRun?.status === RUN_FAILED && <Failure key={lastRun.finishedAt} message={lastRun.message || "A última tentativa de backup falhou."} />}
      <History days={days} />
      {request ? <RequestStatus request={request} timeZone={timeZone} /> : (
        <button type="button" className="btn-secondary self-start px-3 py-1.5 text-xs" onClick={() => onAsk(target)}>
          <DatabaseBackup size={14} /> Fazer backup agora
        </button>
      )}
    </SectionCard>
  );
}

function Backups({ data, loading, refresh, disabled, error, onAsk }) {
  if (disabled) return <EmptyState icon={ShieldOff} title="Módulo Monitoramento desligado" description="Ligue o módulo em Configurações › Sistema › Zabbix / AD para acompanhar os backups." />;
  if (error) return (
    <EmptyState icon={AlertTriangle} tone="warning" title="Não foi possível carregar os backups"
      action={<button type="button" className="btn-secondary" onClick={refresh}>Tentar de novo</button>} />
  );
  if (!data) return <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>;

  const { schedule, targets, generatedAt, requests, lastExpired } = data;
  const notice = expiredNotice(lastExpired, targets, schedule.timezone);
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
      {notice && (
        <div role="status" className="flex items-start gap-2 rounded-xl bg-amber-50 p-4 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" /> {notice}
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {targets.map((target) => (
          <BackupCard key={target.target} target={target} timeZone={schedule.timezone} generatedAt={generatedAt}
            request={activeRequest(target.target, requests)} onAsk={onAsk} />
        ))}
      </div>
      {!requests.length && !targets.some((target) => target.lastRun) && (
        <EmptyState icon={DatabaseBackup} title="Nenhum backup registrado"
          description={<>Instale o script <code>ops/backup</code> no servidor. Ele enviará os resultados após a próxima execução das {schedule.time} ({city}).</>} />
      )}
    </>
  );
}

export default function BackupsPage() {
  const { runBackup, sending, ...state } = useBackups();
  const [choice, setChoice] = useState(null);
  const available = state.data && !state.error;
  const title = "Fazer backup de todos";

  async function confirm() {
    await runBackup(choice.target);
    setChoice(null);
  }

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="mx-auto max-w-[1500px] space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Monitoramento</h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">Backups dos bancos de dados nos últimos 30 dias.</p>
          </div>
          {available && (
            <button type="button" className="btn-primary px-4 py-2 text-sm" onClick={() => setChoice(ALL_DATABASES)}
              disabled={isBusy(null, state.data.requests)}>
              <DatabaseBackup size={16} /> {title}
            </button>
          )}
        </div>
        <HostsTabs />
        <Backups {...state} onAsk={setChoice} />
      </main>
      {choice && (
        <BulkDialog title={choice.target === null ? title : "Fazer backup agora"} confirmLabel="Confirmar"
          busy={sending} onClose={() => setChoice(null)} onConfirm={confirm}
          confirmDisabled={!available || isBusy(choice.target, state.data.requests)}>
          <p className="text-sm text-slate-700 dark:text-gray-200">
            O backup de {choice.label} roda no servidor agora e substitui o backup de hoje. Pode levar alguns minutos.
          </p>
        </BulkDialog>
      )}
    </div>
  );
}
