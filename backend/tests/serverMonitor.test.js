import { describe, expect, it } from "vitest";
import { downsample, mapServer, serverHistory } from "../src/utils/serverMonitor.js";

const host = { hostid: "101", host: "SRV-COOLIFY", name: "Ubuntu", interfaces: [{ type: "1", available: "1" }] };
const now = 1800000000;
const item = (key_, value, extra = {}) => ({
  key_, name: key_, itemid: "10", lastvalue: String(value), lastclock: String(now), units: "", value_type: "3", state: "0", ...extra,
});

describe("Servidor do Monitoramento", () => {
  it("lê o Linux, prioriza CPU geral e calcula a memória e a swap", () => {
    const data = mapServer(host, [
      item("system.cpu.util[,idle]", 91), item("system.cpu.util[,user]", 5), item("system.cpu.util", 12.5),
      item("system.cpu.load[all,avg1]", 1), item("system.cpu.load[all,avg5]", 2), item("system.cpu.load[all,avg15]", 3),
      item("system.cpu.num", 16), item("vm.memory.size[total]", 8192), item("vm.memory.size[available]", 2048),
      item("system.swap.size[,total]", 1024), item("system.swap.size[,pfree]", 75),
      item("system.uptime", 3600, { lastclock: String(now + 1) }),
    ]);
    expect(data.host).toEqual({ name: "Ubuntu", technicalName: host.host, available: true });
    expect(data.collectedAt).toBe(new Date((now + 1) * 1000).toISOString());
    expect(data.uptimeSec).toBe(3600);
    expect(data.cpu).toEqual({ util: 12.5, load1: 1, load5: 2, load15: 3, cores: 16 });
    expect(data.memory).toEqual({ totalBytes: 8192, usedBytes: 6144, pct: 75 });
    expect(data.swap).toEqual({ totalBytes: 1024, usedBytes: 256, pct: 25 });
  });

  it("agrupa montagens antigas e dependentes, descartando volumes virtuais e placas internas", () => {
    const data = mapServer(host, [
      item('vfs.fs.dependent.size["/",total]', 2000), item("vfs.fs.dependent.size[/,used]", 800),
      item("vfs.fs.dependent.size[/,pused]", 41), item("vfs.fs.size[/dados,total]", 500),
      ...["/snap/core/1", "/dev/loop2", "/run/user/1000", "/dev/shm", "/sys/firmware/efi/efivars",
        "/var/lib/docker/overlay2/id/merged", "tmpfs", "squashfs"].map(m => item(`vfs.fs.size[${m},total]`, 1)),
      item("vfs.fs.dependent.size[/cache,pused]", 15, { name: "FS [/cache(tmpfs)]: Space utilization" }),
      ...["lo", "docker0", "br-a5", "veth123", "enp2s0"].map(i => item(`net.if.in["${i}"]`, 100)),
      item("net.if.out[enp2s0,bytes]", 55), item("net.if.in[eth1]", 0),
    ]);
    expect(data.filesystems).toEqual([
      { mount: "/", totalBytes: 2000, usedBytes: 800, pct: 41 },
      { mount: "/dados", totalBytes: 500, usedBytes: null, pct: null },
    ]);
    expect(data.network).toEqual([{ iface: "enp2s0", inBps: 100, outBps: 55 }, { iface: "eth1", inBps: 0, outBps: null }]);
  });

  it("separa SMART NVMe de sensores e agrupa o Docker por nome", () => {
    const data = mapServer(host, [
      ...Object.entries({ temperature: 45, model: "SSD", test: "PASSED", hours: 3456, error: 0, percentage_used: 4 })
        .map(([k, v]) => item(`smart.disk.${k}["/dev/nvme0"]`, v)),
      item("smart.disk.test[sda]", "FAILED"), item("smart.disk.error[sda]", 1),
      item("sensor[coretemp,temp1]", 49, { name: "CPU" }), item("board.temperature", 37),
      item("docker.containers[,running]", 1), item("docker.containers.total", 2),
      item('docker.container_info.state.running["/hub"]', 1), item('docker.container_info.state.status["/hub"]', "running"),
      item('docker.container_stats.cpu_pct_usage["/hub"]', 1.5), item('docker.container_stats.memory.usage["/hub"]', 524288),
      item('docker.container_info.state.running["/job"]', 0),
    ]);
    expect(data.disks[0]).toEqual({ name: "/dev/nvme0", model: "SSD", temperatureC: 45, selfTest: "PASSED", powerOnHours: 3456, criticalWarning: false, percentUsed: 4 });
    expect(data.disks[1]).toMatchObject({ name: "sda", selfTest: "FAILED", criticalWarning: true, temperatureC: null });
    expect(data.temperatures).toEqual([{ label: "CPU", celsius: 49 }, { label: "board.temperature", celsius: 37 }]);
    expect(data.containers).toEqual({ total: 2, running: 1, list: [
      { name: "hub", running: true, status: "running", cpuPct: 1.5, memBytes: 524288 },
      { name: "job", running: false, status: null, cpuPct: null, memBytes: null },
    ] });
  });

  it("não inventa zeros para itens ausentes, sem coleta, inválidos ou não suportados", () => {
    expect(mapServer({ host: "X" }, [])).toEqual({
      host: { name: "X", technicalName: "X", available: null }, collectedAt: null, uptimeSec: null,
      cpu: { util: null, load1: null, load5: null, load15: null, cores: null },
      memory: { totalBytes: null, usedBytes: null, pct: null }, swap: { totalBytes: null, usedBytes: null, pct: null },
      filesystems: [], network: [], disks: [], temperatures: [], containers: { total: null, running: null, list: [] },
    });
    const data = mapServer(host, [item("system.cpu.util", 0, { lastclock: "0" }), item("system.cpu.util[,idle]", 78),
      item("system.cpu.num", ""), item("system.uptime", 100, { state: "1" }), item("vm.memory.utilization", "abc")]);
    expect(data).toMatchObject({ cpu: { util: 22, cores: null }, uptimeSec: null, memory: { pct: null } });
  });

  it("reduz o histórico a 288 pontos ordenados preservando os extremos", () => {
    const points = Array.from({ length: 3000 }, (_, i) => [i * 1000, i]);
    const result = downsample(points);
    expect(result).toHaveLength(288);
    expect(result[0]).toEqual(points[0]);
    expect(result.at(-1)).toEqual(points.at(-1));
    expect(downsample([])).toEqual([]);
  });

  it("prioriza o alerta NVMe e a interface principal do agente e aceita swap livre em bytes", () => {
    const data = mapServer({ ...host, interfaces: [
      { type: "2", available: "1" }, { type: "1", available: "0" }, { type: "1", available: "2", main: "1" },
    ] }, [
      item("smart.disk.test[nvme0]", 2), item("smart.disk.error[nvme0]", 0), item("smart.disk.critical_warning[nvme0]", 4),
      item("system.swap.size[,total]", 1024), item("system.swap.size[,free]", 768),
      item("vm.memory.utilization", 48.5), item("docker.containers.running", 0),
    ]);
    expect(data.host.available).toBe(false);
    expect(data.swap).toEqual({ totalBytes: 1024, usedBytes: 256, pct: 25 });
    expect(data.disks[0]).toMatchObject({ selfTest: "FAILED", criticalWarning: true });
    expect(data.memory.pct).toBe(48.5);
    expect(data.containers.running).toBe(0);
  });

  it("deriva séries de idle e memória disponível e usa a placa com maior tráfego", async () => {
    const items = [item("system.cpu.util", 0, { lastclock: "0" }), item("vm.memory.utilization", 0, { lastclock: "0" }),
      item("system.cpu.util[,idle]", 80, { itemid: "1", value_type: "0" }),
      item("vm.memory.size[total]", 1000), item("vm.memory.size[available]", 400, { itemid: "2" }),
      item("net.if.in[eth0]", 100), item("net.if.out[eth1]", 200, { itemid: "3" })];
    const call = async (cfg, method, params) => {
      expect(method).toBe("history.get");
      expect(params.history).toBe(params.itemids[0] === "1" ? 0 : 3);
      return [{ clock: "20", value: "50" }, { clock: "10", value: "0" }];
    };
    expect(await serverHistory({}, items, "24h", call)).toEqual({
      cpu: [[10000, 100], [20000, 50]], memory: [[10000, 100], [20000, 95]],
      rootfs: [], netIn: [], netOut: [[10000, 0], [20000, 50]], netIface: "eth1",
    });
  });
});

describe("self-test SMART", () => {
  it.each([["1", "PASSED"], ["0", "FAILED"], ["true", "PASSED"], ["false", "FAILED"], ["", null]])("valor %s vira %s", (value, expected) => {
    const data = mapServer(host, [item("smart.disk.test[nvme0]", value), item("smart.disk.model[nvme0]", "SSD")]);
    expect(data.disks[0].selfTest).toBe(expected);
  });
});
