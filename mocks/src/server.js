import { nowSec } from "./util.js";

export const SERVER_GROUP = { groupid: "25", name: "Infraestrutura HUB" };
export const SERVER = {
  hostid: "50001", groupid: SERVER_GROUP.groupid, status: "0", host: "SRV-COOLIFY",
  name: "Ubuntu · Coolify / HUB / Zabbix", ip: "10.0.4.98",
};
const boot = nowSec() - 18 * 86400;
export const SERVER_PROBLEM = {
  hostid: SERVER.hostid, eventid: "880001", objectid: "880002", clock: String(nowSec() - 1800),
  name: "Pouco espaço em /dados em " + SERVER.host, severity: "2", tags: [{ tag: "scope", value: "capacity" }],
};

const GB = 1024 ** 3;
const apps = [
  ["coolify", 2.1, 220], ["hub-backend", 4.3, 320], ["hub-frontend", 0.2, 40],
  ["hub-mysql", 6, 2300], ["zabbix-server", 5, 840], ["backup", 0, 0],
];
const disk = { temperature: 43, test: "PASSED", model: "NVMe SSD 1 TB", percentage_used: 7, hours: 10500, critical_warning: 0 };

export function serverItems(now) {
  const rows = [
    ["system.cpu.util", 23.5, "%"], ["system.cpu.util[,idle]", 76.5, "%"], ["system.cpu.num", 16],
    ["system.cpu.load[all,avg1]", 2.4], ["system.cpu.load[all,avg5]", 2.1], ["system.cpu.load[all,avg15]", 1.9],
    ["system.uptime", now - boot, "s"], ["vm.memory.size[total]", 64 * GB, "B"],
    ["vm.memory.size[available]", 24 * GB, "B"], ["vm.memory.utilization", 62.5, "%"],
    ["system.swap.size[,total]", 8 * GB, "B"], ["system.swap.size[,free]", 7 * GB, "B"],
    ...[["/", 256, 116], ["/dados", 640, 584], ["/snap/core/1", 1, 1]].flatMap(([mount, total, used]) => [
      [`vfs.fs.dependent.size["${mount}",total]`, total * GB, "B"],
      [`vfs.fs.dependent.size["${mount}",used]`, used * GB, "B"],
      [`vfs.fs.dependent.size["${mount}",pused]`, used * 100 / total, "%"],
    ]),
    ...[["eno1", 14200000, 5520000], ["eno2", 82000, 76000], ["docker0", 29000000, 25000000]].flatMap(([iface, rx, tx]) => [
      [`net.if.in["${iface}"]`, rx, "bps"], [`net.if.out["${iface}"]`, tx, "bps"],
    ]),
    ["sensor[coretemp,temp1]", 52, "°C", "CPU"], ["board.temperature", 37, "°C", "Placa-mãe"],
    ...Object.entries(disk).map(([key, value]) => [`smart.disk.${key}[nvme0n1]`, value, key === "temperature" ? "°C" : ""]),
    ["docker.containers.total", apps.length], ["docker.containers.running", apps.filter(([, , mem]) => mem).length],
    ...apps.flatMap(([name, cpu, mem]) => [
      [`docker.container_info.state.running["/${name}"]`, Number(!!mem)],
      [`docker.container_info.state.status["/${name}"]`, mem ? "running" : "exited"],
      [`docker.container_stats.cpu_pct_usage["/${name}"]`, cpu, "%"],
      [`docker.container_stats.memory.usage["/${name}"]`, mem * 1024 ** 2, "B"],
    ]),
  ];
  return rows.map(([key_, value, units = "", name = key_], i) => ({
    itemid: String(900000 + i), hostid: SERVER.hostid, status: "0", state: "0", key_, name, units,
    lastclock: String(now), lastvalue: String(value),
    value_type: typeof value === "string" ? "1" : units === "%" || !Number.isInteger(value) ? "0" : "3",
  }));
}

const HOUR = 3600;
export function serverSeries(params, ids, hourly) {
  const now = nowSec();
  const step = hourly ? HOUR : 60;
  const end = Math.floor(Math.min(now, params.time_till ?? now) / step) * step;
  const start = Math.max(params.time_from ?? 0, end - (hourly ? 7 * 24 : 1440) * step + step);
  const items = serverItems(now).filter(it => ids?.includes(it.itemid) && it.value_type !== "1" &&
    (hourly || Number(it.value_type) === params.history));
  const rows = [];
  for (let clock = end; clock >= start; clock -= step) {
    for (const it of items) {
      const phase = clock / HOUR + Number(it.itemid);
      const scale = it.units === "bps" ? 0.6 : it.key_ === "system.cpu.util" ? 0.42 : 0.05;
      const value = Number(it.lastvalue) * (1 + scale * (Math.sin(phase) + Math.cos(phase * 3.2)) / 2);
      rows.push({ itemid: it.itemid, clock: String(clock), [hourly ? "value_avg" : "value"]: value.toFixed(it.value_type === "3" ? 0 : 3) });
    }
  }
  return params.sortorder === "ASC" ? rows.reverse() : rows;
}
