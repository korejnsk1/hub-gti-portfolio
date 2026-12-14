import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle, Boxes, Clock, Cpu, HardDrive, MemoryStick, Network, RefreshCw, Server, ShieldOff, Thermometer,
} from "lucide-react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import EmptyState from "../../../components/kit/EmptyState";
import SectionCard, { KV } from "../../../components/kit/SectionCard";
import Segmented from "../../../components/kit/Segmented";
import { Spinner } from "../../../components/ui";
import { useOnReconnect } from "../../../context/SocketContext";
import { api } from "../../../lib/api";
import { useChartTheme } from "../../analytics/charts";
import HostsTabs from "../HostsTabs";
import { SEVERITY } from "../hostSignals";
import { relativeTime } from "../backups/backupView";
import {
  RANGES, agentLabel, axisTick, dateTime, formatBps, formatBytes, formatUptime, historyRows, measure,
  meterLevel, sortContainers, uptimeCoverage,
} from "./serverView";

const SERVER_URL = "/monitoring/server";
const REFRESH_MS = 60_000;
const SETTINGS = "/painel/sistema?tab=zabbix";
const METER_COLORS = { ok: "bg-brand-600", warn: "bg-amber-500", crit: "bg-red-500" };
const SMART = { PASSED: { ok: true, label: "Aprovado" }, FAILED: { ok: false, label: "Falhou" } };
const muted = "text-xs text-slate-500 dark:text-gray-400";
const percent = (value) => measure(value, "%");
const capacity = ({ usedBytes, totalBytes }) => `${formatBytes(usedBytes)} / ${formatBytes(totalBytes)}`;

function useServer() {
  const [query, setQuery] = useState({ range: RANGES[0].key });
  const [state, setState] = useState({ loading: true });
  const refresh = useCallback(() => {
    if (!document.hidden) setQuery(({ range }) => ({ range }));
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
    setState(({ data }) => ({ data, loading: true }));
    api.get(SERVER_URL, { params: query, signal })
      .then(({ data }) => {
        if (!signal.aborted) setState({ data, loading: false });
      })
      .catch(({ response }) => {
        if (!signal.aborted) setState({ error: { status: response?.status, code: response?.data?.code } });
      });
    return () => controller.abort();
  }, [query]);

  return {
    ...state, range: query.range, onRange: (range) => setQuery({ range }),
    onRefresh: () => setQuery({ range: query.range, refresh: 1 }),
  };
}

function ServerError({ error: { status, code }, onRefresh }) {
  const settings = <Link className="btn-secondary px-3 py-1.5 text-sm" to={SETTINGS}>Sistema › Zabbix / AD</Link>;
  if (status === 403 && code === "HOSTS_DISABLED") {
    return <EmptyState icon={ShieldOff} title="Módulo Monitoramento desligado" action={settings}
      description="Ligue o módulo em Configurações › Sistema › Zabbix / AD para acompanhar o servidor." />;
  }
  if (status === 409 && code === "SERVER_NOT_CONFIGURED") {
    return (
      <EmptyState icon={Server} title="Configure o host do servidor em Sistema › Zabbix / AD" action={settings}
        description={
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-left text-slate-600 dark:text-gray-300">
            <li>Instale o Zabbix Agent 2 no servidor.</li>
            <li>Cadastre o host no Zabbix com os templates Linux by Zabbix agent, Docker by Zabbix agent 2 e SMART by Zabbix agent 2.</li>
            <li>Informe o nome técnico no campo “Servidor (host no Zabbix)” e salve.</li>
          </ol>
        } />
    );
  }
  if (status === 409 && code === "ZABBIX_NOT_READY") {
    return <EmptyState icon={Server} title="Configure o Zabbix para acompanhar o servidor" action={settings} />;
  }
  if (status === 404 && code === "SERVER_HOST_NOT_FOUND") {
    return <EmptyState icon={AlertTriangle} tone="warning" title="Host não encontrado no Zabbix"
      description="Confira o nome técnico do servidor na configuração." action={settings} />;
  }
  return <EmptyState icon={AlertTriangle} tone="warning" title="Não foi possível carregar os dados do servidor"
    action={<button type="button" className="btn-secondary" onClick={onRefresh}>Tentar de novo</button>} />;
}

function Pill({ ok, children }) {
  const color = ok == null ? "bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-gray-300"
    : ok ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300"
      : "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${color}`}>{children}</span>;
}

function StatusBar({ data: { host, collectedAt, uptimeSec }, range, loading, onRefresh, onRange }) {
  return (
    <div className="card flex flex-wrap items-center gap-3 p-4">
      <div className="flex min-w-0 grow basis-full flex-wrap items-center gap-x-3 gap-y-2 text-xs md:basis-96">
        <span className="flex items-center gap-2 break-all text-sm font-semibold" title={host.technicalName}>
          <Server size={16} className="shrink-0 text-slate-400" /> {host.name || host.technicalName}
        </span>
        <Pill ok={host.available}>{agentLabel(host.available)}</Pill>
        <span title={dateTime(collectedAt)}>Última coleta {relativeTime(collectedAt)}</span>
        <span>{uptimeSec == null ? "Tempo ligado —" : `Ligado há ${formatUptime(uptimeSec)}`}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented options={RANGES} value={range} onChange={onRange} />
        <button type="button" onClick={onRefresh} disabled={loading} className="btn-secondary px-3 py-1.5 text-xs">
          {loading ? <Spinner className="h-4 w-4" /> : <RefreshCw size={14} />} Atualizar
        </button>
      </div>
    </div>
  );
}

function Problems({ problems }) {
  if (!problems.length) return null;
  return (
    <SectionCard icon={AlertTriangle} title="Problemas" count={problems.length}>
      <ul className="divide-y divide-slate-100 dark:divide-gray-800">
        {problems.map(({ eventId, name, severity, since, acknowledged }) => {
          const level = SEVERITY[severity];
          return (
            <li key={eventId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-xs">
              <span className="flex w-28 items-center gap-2 font-medium">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: (level ?? SEVERITY[0]).color }} />
                {level?.label ?? "—"}
              </span>
              <span className="min-w-[40%] flex-1 break-words text-sm">{name}</span>
              {acknowledged && <span className={muted}>Reconhecido</span>}
              <span className={muted}>Desde {dateTime(since)}</span>
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}

function Meter({ pct, neutral = false }) {
  return (
    <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-gray-800">
      {Number.isFinite(pct) && <div className={`h-full rounded-full ${neutral ? METER_COLORS.ok : METER_COLORS[meterLevel(pct)]}`}
        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />}
    </div>
  );
}

function Metric({ title, icon, pct, value, children, neutral }) {
  return (
    <SectionCard compact title={title} icon={icon} className="flex flex-col">
      <p className="text-xl font-semibold tabular-nums text-slate-900 dark:text-gray-100">{value ?? percent(pct)}</p>
      <div className={`flex-1 ${muted}`}>{children}</div>
      <Meter pct={pct} neutral={neutral} />
    </SectionCard>
  );
}

function Metrics({ data: { cpu, memory, swap, uptimeSec, range } }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Metric title="CPU" icon={Cpu} pct={cpu.util}>
        {measure(cpu.cores)} {cpu.cores === 1 ? "núcleo" : "núcleos"} · Carga (1/5/15 min) {[cpu.load1, cpu.load5, cpu.load15].map((n) => measure(n)).join(" / ")}
      </Metric>
      <Metric title="Memória" icon={MemoryStick} pct={memory.pct}>{capacity(memory)}</Metric>
      <Metric title="Swap" icon={HardDrive} pct={swap.pct}>{capacity(swap)}</Metric>
      <Metric title="Uptime" icon={Clock} value={formatUptime(uptimeSec)} pct={uptimeCoverage(uptimeSec, range)} neutral>
        Tempo ligado no período selecionado
      </Metric>
    </div>
  );
}

function Disks({ filesystems, disks }) {
  return (
    <SectionCard icon={HardDrive} title="Discos">
      {!filesystems.length && !disks.length && <p className={muted}>Sem dados de discos.</p>}
      {filesystems.map((fs) => (
        <div key={fs.mount} className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[1fr_2fr_auto]">
          <span className="break-all font-mono text-xs">{fs.mount}</span>
          <Meter pct={fs.pct} />
          <span className="flex justify-between gap-3 text-xs tabular-nums sm:w-64">
            {capacity(fs)} <strong>{percent(fs.pct)}</strong>
          </span>
        </div>
      ))}
      {!!disks.length && (
        <div className="grid gap-3 pt-1 sm:grid-cols-2 xl:grid-cols-3">
          {disks.map((disk) => (
            <div key={disk.name} className={`space-y-2 rounded-xl border p-3 ${disk.criticalWarning
              ? "border-red-400 bg-red-50 dark:bg-red-950/30" : "border-slate-200 dark:border-gray-800"}`}>
              <p className="break-words text-xs font-semibold">{disk.name} <span className={muted}>{disk.model}</span></p>
              {disk.criticalWarning && <p className="text-xs font-semibold text-red-600 dark:text-red-400">Alerta crítico</p>}
              <KV label="Saúde SMART"><Pill ok={SMART[disk.selfTest]?.ok}>{SMART[disk.selfTest]?.label ?? "—"}</Pill></KV>
              <KV label="Temperatura">{measure(disk.temperatureC, " °C")}</KV>
              <KV label="Desgaste">{percent(disk.percentUsed)}</KV>
              <KV label="Tempo ligado">{measure(disk.powerOnHours, " h")}</KV>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

function Sensors({ temperatures, network }) {
  return (
    <div className={`grid gap-4 ${temperatures.length ? "lg:grid-cols-2" : ""}`}>
      {!!temperatures.length && (
        <SectionCard icon={Thermometer} title="Temperaturas">
          {temperatures.map(({ label, celsius }) => (
            <div key={label} className="flex justify-between gap-3 text-xs">
              <span className="break-all">{label}</span>
              <span className="shrink-0 font-medium tabular-nums">{measure(celsius, " °C")}</span>
            </div>
          ))}
        </SectionCard>
      )}
      <SectionCard icon={Network} title="Rede">
        {!network.length && <p className={muted}>Sem dados de rede.</p>}
        {network.map(({ iface, inBps, outBps }) => (
          <div key={iface} className="flex flex-wrap justify-between gap-2 text-xs tabular-nums">
            <span className="flex-1 break-all font-mono">{iface}</span>
            <span>Entrada {formatBps(inBps)}</span>
            <span>Saída {formatBps(outBps)}</span>
          </div>
        ))}
      </SectionCard>
    </div>
  );
}

const CHARTS = [
  { title: "CPU", series: { cpu: "Uso da CPU" } },
  { title: "Memória", series: { memory: "Uso da memória" } },
  { title: "Disco /", series: { rootfs: "Uso do disco" } },
  { title: "Rede", series: { netIn: "Entrada", netOut: "Saída" }, traffic: true },
];
const LINE_COLORS = ["#2563eb", "#0d9488"];

function HistoryChart({ chart: { title, series, traffic }, history, range }) {
  const { grid, tick, tooltip } = useChartTheme();
  const axis = { fontSize: 11, fill: tick };
  const keys = Object.keys(series);
  const rows = historyRows(Object.fromEntries(keys.map((key) => [key, history[key]])));
  const hasData = rows.some((row) => keys.some((key) => Number.isFinite(row[key])));
  const format = traffic ? formatBps : percent;
  return (
    <SectionCard title={traffic && history.netIface ? `${title} · ${history.netIface}` : title} className="min-w-0">
      <div className="h-48 text-xs">
        {!hasData ? <div className={`grid h-full place-items-center ${muted}`}>Sem dados no período</div> : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 6, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={grid} />
              <XAxis dataKey="ms" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(ms) => axisTick(ms, range)}
                tick={axis} tickLine={false} axisLine={false} minTickGap={25} />
              <YAxis domain={traffic ? [0, "auto"] : [0, 100]} allowDataOverflow width={traffic ? 82 : 44}
                tickFormatter={format} tick={axis} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltip} cursor={{ stroke: tick }} labelFormatter={dateTime} formatter={format} />
              <Legend iconType="plainline" />
              {keys.map((key, i) => (
                <Line key={key} type="linear" dataKey={key} name={series[key]} stroke={LINE_COLORS[i]}
                  strokeWidth={2} dot={history[key].length === 1} connectNulls={traffic} isAnimationActive={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </SectionCard>
  );
}

function Containers({ containers: { running, total, list } }) {
  const [filter, setFilter] = useState("");
  const search = filter.trim().toLowerCase();
  const rows = sortContainers(list.filter(({ name }) => name.toLowerCase().includes(search)));
  return (
    <SectionCard title="Contêineres" icon={Boxes}
      action={<span className={muted}>{measure(running)} / {measure(total)} em execução</span>}>
      <input type="search" className="field-input max-w-sm py-1.5 text-sm" placeholder="Filtrar por nome"
        aria-label="Filtrar contêineres por nome" value={filter} onChange={(event) => setFilter(event.target.value)} />
      <div className="overflow-x-auto">
        <table className="w-full whitespace-nowrap text-left text-xs tabular-nums">
          <thead className={muted}>
            <tr>
              <th className="py-2 pr-4">Nome</th>
              <th className="pr-4">Status</th>
              <th className="pr-4 text-right">CPU</th>
              <th className="text-right">Memória</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-gray-800">
            {rows.map((item) => (
              <tr key={item.name}>
                <td className="py-2 pr-4 font-medium">{item.name}</td>
                <td className="pr-4"><Pill ok={item.running}>{item.status || (item.running ? "Em execução" : "Parado")}</Pill></td>
                <td className="pr-4 text-right">{percent(item.cpuPct)}</td>
                <td className="text-right">{formatBytes(item.memBytes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className={`py-4 text-center ${muted}`}>{search ? "Nenhum resultado para este filtro." : "Sem dados de contêineres."}</p>}
      </div>
    </SectionCard>
  );
}

function Dashboard({ data, error, ...controls }) {
  if (error) return <ServerError error={error} onRefresh={controls.onRefresh} />;
  if (!data) return <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>;
  return (
    <>
      <StatusBar data={data} {...controls} />
      <Problems problems={data.problems} />
      <Metrics data={data} />
      <Disks filesystems={data.filesystems} disks={data.disks} />
      <Sensors temperatures={data.temperatures} network={data.network} />
      <section aria-label="Gráficos" className="grid gap-4 lg:grid-cols-2">
        {CHARTS.map((chart) => <HistoryChart key={chart.title} chart={chart} history={data.history} range={data.range} />)}
      </section>
      <Containers containers={data.containers} />
    </>
  );
}

export default function ServerPage() {
  const state = useServer();
  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="mx-auto max-w-[1500px] space-y-4 p-4 text-slate-700 dark:text-gray-200 md:p-6">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Monitoramento</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">Hardware do servidor 10.0.4.98</p>
        </div>
        <HostsTabs />
        <Dashboard {...state} />
      </main>
    </div>
  );
}
