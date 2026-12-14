import { requireZabbix, serverCache, toProblems, zabbixCall } from "./zabbix.js";

export const SERVER_RANGES = ["24h", "7d"];
const DAY_SEC = 86400;
const HISTORY_LIMIT = 3000;
const MAX_POINTS = 288;
const NUMERIC_TYPES = [0, 3];
const SEVERITIES = [2, 3, 4, 5];
const VIRTUAL_FS = /(?:^|[^\w])(?:snap|loop\d*|squashfs|tmpfs|overlay2?|efivarfs|efivars)(?:$|[^\w])/i;
const VIRTUAL_IFACE = /^(?:lo$|docker0$|veth|br-)/;
const asNumber = value => String(value ?? "").trim() && Number.isFinite(Number(value)) ? Number(value) : null;
const valueOf = item => Number(item?.lastclock) > 0 ? String(item.lastvalue ?? "").trim() || null : null;
const numberOf = item => asNumber(valueOf(item));
const invert = value => value == null ? null : 100 - value;
const percent = (used, total) => used != null && total > 0 ? used * 100 / total : null;
const bool = value => {
  if (/^(true|yes)$/i.test(value)) return true;
  if (/^(false|no)$/i.test(value)) return false;
  const n = asNumber(value);
  return n == null ? null : n !== 0;
};

function availability(host) {
  const agents = (host.interfaces ?? []).filter(i => i.type == null || Number(i.type) === 1);
  const iface = agents.find(i => Number(i.main) === 1) ?? agents[0];
  return ({ 1: true, 2: false })[iface?.available] ?? null;
}

function group(map, name) {
  if (!map.has(name)) map.set(name, {});
  return map.get(name);
}

// O primeiro argumento da descoberta pode ter aspas, espaços e vírgulas.
function indexItems(items) {
  const mounts = new Map(), interfaces = new Map(), disks = new Map(), containers = new Map();
  const temperatures = [], metrics = {};
  let clock = 0;
  for (const it of items) {
    if (Number(it.state ?? 0) || Number(it.status ?? 0)) continue;
    clock = Math.max(clock, Number(it.lastclock) || 0);
    const [, key, quoted, plain, second] = /^([^\[]+)(?:\[\s*(?:"([^"]*)"|([^,\]]*))(?:,\s*"?([^,"\]]*)"?)?.*\])?$/.exec(it.key_) ?? [];
    if (!key) continue;
    const arg = quoted ?? plain?.trim() ?? "";
    const mode = second?.trim();
    if (key === "system.cpu.util" && (!arg || arg === "all")) {
      if (!mode) metrics.cpu = it;
      if (mode === "idle") metrics.idle = it;
    }
    if (key === "system.cpu.load" && (!arg || arg === "all") && /^avg(1|5|15)$/.test(mode)) metrics[mode] = it;
    if (key === "system.cpu.num") metrics.cores = it;
    if (key === "system.uptime") metrics.uptime = it;
    if (key === "vm.memory.utilization") metrics.memory = it;
    if (key === "vm.memory.size" && ["total", "available"].includes(arg)) metrics[arg] = it;
    if (key === "system.swap.size" && (!arg || arg === "all") && ["total", "free", "pfree"].includes(mode)) metrics["swap_" + mode] = it;

    if (/^vfs\.fs\.(dependent\.)?size$/.test(key) && arg && ["total", "used", "pused"].includes(mode)) {
      if (VIRTUAL_FS.test(arg) || VIRTUAL_FS.test(it.name) || /^\/(run|dev\/shm)(\/|$)/.test(arg)) continue;
      group(mounts, arg)[mode] = it;
    }
    if (/^net\.if\.(in|out)$/.test(key) && arg && !VIRTUAL_IFACE.test(arg)) {
      group(interfaces, arg)[key.split(".").at(-1)] = it;
    }
    const smart = /^smart\.disk\.(temperature|test|model|percentage_used|hours|error|critical_warning)$/.exec(key);
    if (smart && arg) group(disks, arg)[smart[1]] = it;
    if (!/^smart\./i.test(key) && (key === "sensor" || /temperature/i.test(key) || /temperature/i.test(it.name))) {
      const celsius = numberOf(it);
      if (celsius != null) temperatures.push({ label: it.name || it.key_, celsius });
    }
    const count = /^docker\.containers(?:\.(running|total))?$/.exec(key);
    if (count && ["running", "total"].includes(count[1] ?? mode)) metrics["docker_" + (count[1] ?? mode)] = it;
    const docker = /^docker\.(?:container_info\.state\.(running|status)|container_stats\.(cpu_pct_usage|memory\.usage))$/.exec(key);
    if (docker && arg) group(containers, arg.replace(/^\//, ""))[docker[1] ?? docker[2]] = it;
  }
  return { metrics, mounts, interfaces, disks, containers, temperatures, clock };
}

function memoryUsage(m) {
  const totalBytes = numberOf(m.total);
  const available = numberOf(m.available);
  const usedBytes = totalBytes != null && available != null ? totalBytes - available : null;
  return { totalBytes, usedBytes, pct: numberOf(m.memory) ?? percent(usedBytes, totalBytes) };
}

function swapUsage(m) {
  const totalBytes = numberOf(m.swap_total);
  const free = numberOf(m.swap_free);
  const pct = invert(numberOf(m.swap_pfree));
  const usedBytes = totalBytes == null ? null : free != null ? totalBytes - free : pct != null ? totalBytes * pct / 100 : null;
  return { totalBytes, usedBytes, pct: percent(usedBytes, totalBytes) ?? pct };
}

function diskInfo([name, d]) {
  const test = valueOf(d.test)?.toUpperCase();
  // O template SMART do Zabbix 7 grava o self_test_passed do smartctl como 1/0 (BOOL_TO_DECIMAL); sem o pré-processamento vem "true"/"false".
  const selfTest = { PASSED: "PASSED", TRUE: "PASSED", 1: "PASSED", FAILED: "FAILED", FALSE: "FAILED", 0: "FAILED", 2: "FAILED" }[test] ?? null;
  return {
    name, model: valueOf(d.model), selfTest, temperatureC: numberOf(d.temperature),
    percentUsed: numberOf(d.percentage_used), powerOnHours: numberOf(d.hours),
    criticalWarning: bool(valueOf(d.critical_warning) ?? valueOf(d.error)),
  };
}

function snapshot(host, { metrics: m, mounts, interfaces, disks, containers, temperatures, clock }) {
  return {
    host: { name: host.name || host.host, technicalName: host.host, available: availability(host) },
    collectedAt: clock ? new Date(clock * 1000).toISOString() : null,
    cpu: {
      util: numberOf(m.cpu) ?? invert(numberOf(m.idle)), load1: numberOf(m.avg1), load5: numberOf(m.avg5),
      load15: numberOf(m.avg15), cores: numberOf(m.cores),
    },
    memory: memoryUsage(m), swap: swapUsage(m),
    filesystems: [...mounts].map(([mount, fs]) => {
      const totalBytes = numberOf(fs.total), usedBytes = numberOf(fs.used);
      return { mount, totalBytes, usedBytes, pct: numberOf(fs.pused) ?? percent(usedBytes, totalBytes) };
    }),
    network: [...interfaces].map(([iface, net]) => ({ iface, inBps: numberOf(net.in), outBps: numberOf(net.out) })),
    uptimeSec: numberOf(m.uptime), temperatures, disks: [...disks].map(diskInfo),
    containers: {
      total: numberOf(m.docker_total), running: numberOf(m.docker_running),
      list: [...containers].map(([name, c]) => ({
        name, running: bool(valueOf(c.running)), status: valueOf(c.status),
        cpuPct: numberOf(c.cpu_pct_usage), memBytes: numberOf(c["memory.usage"]),
      })),
    },
  };
}

export const mapServer = (host, items = []) => snapshot(host, indexItems(items));

export function downsample(points) {
  if (points.length <= MAX_POINTS) return points;
  const step = (points.length - 1) / (MAX_POINTS - 1);
  return Array.from({ length: MAX_POINTS }, (_, i) => points[Math.round(i * step)]);
}

async function historyOf(cfg, { metrics: m, mounts, interfaces }, range, call) {
  const hourly = range === SERVER_RANGES[1];
  const time_from = Math.floor(Date.now() / 1000) - (hourly ? 7 : 1) * DAY_SEC;
  const traffic = net => (numberOf(net.in) ?? 0) + (numberOf(net.out) ?? 0);
  const [netIface = null, net = {}] = [...interfaces].sort((a, b) => traffic(b[1]) - traffic(a[1]))[0] ?? [];
  async function series(item, convert = v => v) {
    if (!item?.itemid || !NUMERIC_TYPES.includes(Number(item.value_type))) return [];
    const params = { itemids: [item.itemid], time_from };
    const rows = hourly
      ? await call(cfg, "trend.get", { ...params, output: ["clock", "value_avg"] })
      : await call(cfg, "history.get", {
        ...params, history: Number(item.value_type), output: ["clock", "value"],
        sortfield: "clock", sortorder: "DESC", limit: HISTORY_LIMIT,
      });
    const points = [];
    for (const row of rows) {
      const value = asNumber(hourly ? row.value_avg : row.value);
      if (value != null && Number(row.clock) > 0) points.push([Number(row.clock) * 1000, convert(value)]);
    }
    return downsample(points.sort((a, b) => a[0] - b[0]));
  }
  const total = numberOf(m.total);
  const [cpu, memory, rootfs, netIn, netOut] = await Promise.all([
    numberOf(m.cpu) == null && m.idle ? series(m.idle, invert) : series(m.cpu),
    numberOf(m.memory) == null && total > 0 && m.available ? series(m.available, available => percent(total - available, total)) : series(m.memory),
    series(mounts.get("/")?.pused), series(net.in), series(net.out),
  ]);
  return { cpu, memory, rootfs, netIn, netOut, netIface };
}

export const serverHistory = (cfg, items, range, call = zabbixCall) => historyOf(cfg, indexItems(items), range, call);

async function findServer(cfg) {
  const [host] = await zabbixCall(cfg, "host.get", {
    filter: { host: [cfg.serverHost] }, output: ["hostid", "name", "host"], selectInterfaces: ["type", "main", "available"],
  });
  return host;
}

function fetchItems(cfg, hostid) {
  return zabbixCall(cfg, "item.get", {
    hostids: [hostid], monitored: true, filter: { status: 0, state: 0 },
    output: ["itemid", "key_", "name", "lastvalue", "lastclock", "units", "value_type", "state"],
  });
}

export async function probeServer(cfg) {
  const host = await findServer(cfg);
  if (!host) return { found: false, available: null, itemCount: 0 };
  const items = await fetchItems(cfg, host.hostid);
  return { found: true, available: availability(host), itemCount: items.filter(it => Number(it.lastclock) > 0).length };
}

async function fetchProblems(cfg, host) {
  const rows = await zabbixCall(cfg, "problem.get", {
    hostids: [host.hostid], recent: true, severities: SEVERITIES,
    output: ["eventid", "objectid", "name", "severity", "clock", "acknowledged"],
  });
  if (!rows.length) return [];
  const triggers = await zabbixCall(cfg, "trigger.get", {
    triggerids: [...new Set(rows.map(p => p.objectid))], output: ["triggerid", "description"], expandDescription: true,
  });
  const names = new Map(triggers.map(t => [t.triggerid, t.description]));
  const problems = rows.map(p => ({ ...p, name: p.name || names.get(p.objectid) }));
  return toProblems(problems, host.host).map(({ eventId, name, severity, at, acknowledged }) =>
    ({ eventId, name, severity, since: at, acknowledged }));
}

async function collect(cfg, range) {
  const host = await findServer(cfg);
  if (!host) return null;
  const [items, problems] = await Promise.all([fetchItems(cfg, host.hostid), fetchProblems(cfg, host)]);
  const index = indexItems(items);
  return { ...snapshot(host, index), range, problems, history: await historyOf(cfg, index, range, zabbixCall) };
}

export async function getServerMonitor(cfg, range, refresh) {
  requireZabbix(cfg);
  const key = JSON.stringify([cfg.url, cfg.serverHost, range]);
  const cur = serverCache.get(key);
  if (cur?.pending) return cur.pending;
  if (cur?.data && !refresh && Date.now() - cur.at < cfg.interval * 60000) return cur.data;

  const pending = collect(cfg, range);
  const entry = { pending };
  serverCache.set(key, entry);
  let next = cur;
  try {
    const data = await pending;
    next = data && { data, at: Date.now() };
    return data;
  } finally {
    // Salvar outra configuração durante a coleta invalida inclusive a resposta em trânsito.
    if (serverCache.get(key) === entry) {
      if (next) serverCache.set(key, next);
      else serverCache.delete(key);
    }
  }
}
