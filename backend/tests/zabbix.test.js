import { describe, expect, it } from "vitest";
import { commonNetwork, formatUptime, itemsByHost, kindOf, loginOf, mapHost, osFromUname, pickIp, splitProblems, toProblems, parseNotify, ZABBIX_NOTIFY_DEFAULT } from "../src/utils/zabbix.js";

const NOW = 1_800_000_000;
const item = (hostid, key_, lastvalue, ago = 30) => ({ hostid, key_, lastvalue, lastclock: String(ago == null ? 0 : NOW - ago) });

describe("conversão dos dados do Zabbix", () => {
  it("lê o nome do Windows, limpa edições personalizadas e guarda o build", () => {
    expect(osFromUname("Windows NSS-MAIN 10.0.26300 Microsoft Windows 11 Pro x64")).toBe("Windows 11 Pro (build 26300)");
    expect(osFromUname("Windows PC1 6.1.7601 Microsoft Windows 7 Ultra lite Pro     -    Fulano  Service Pack 1 x64")).toBe("Windows 7 Ultra lite Pro SP1 (build 7601)");
    expect(osFromUname("Linux server-H510 7.0.0-44-generic #44 SMP x86_64")).toBe("Linux 7.0.0-44-generic");
    expect(osFromUname("")).toBeNull();
  });

  it("tipo, login, prefixo e tempo ligado", () => {
    expect(kindOf({ chassis: "Notebook", os: "Windows 11 Pro", groups: ["PCs"] })).toBe("NOTEBOOK");
    expect(kindOf({ chassis: "Desktop", os: "Linux 6.1", groups: ["PCs"] })).toBe("SERVER");
    expect(kindOf({ chassis: "Mini Tower", os: "Windows 10 Pro", groups: ["Servidores críticos"] })).toBe("SERVER");
    expect(kindOf({ chassis: null, os: null, groups: [] })).toBe("DESKTOP");
    expect(loginOf("ORG\\maria.souza")).toBe("maria.souza");
    expect(loginOf("")).toBeNull();
    expect(formatUptime(3 * 86400 + 4 * 3600 + 59)).toBe("3d 4h");
    expect(formatUptime(5400)).toBe("1h");
    expect(formatUptime(90)).toBe("1min");
    expect(formatUptime(0)).toBeNull();
  });

  it("escolhe o IP da rede do cadastro e a faixa da maioria", () => {
    expect(pickIp("192.168.56.1, 10.0.4.84", "10.0.4.76")).toBe("10.0.4.84");
    expect(pickIp("169.254.1.5", "10.0.4.76")).toBe("10.0.4.76");
    expect(pickIp("", null)).toBeNull();
    expect(commonNetwork(["10.0.4.1", "10.0.8.3", "10.0.0.5"])).toBe("10.0.0.0/16");
    expect(commonNetwork(["10.0.4.1", "10.0.0.5"])).toBeNull();
  });

  it("ignora valores sem coleta nas últimas 24h e itens que não são da ficha", () => {
    const data = itemsByHost([
      item("1", "agent.ping", "1"),
      item("1", "vm.memory.size[total]", "17179869184"),
      item("1", 'wmi.getall[root\\cimv2,"SELECT Name,ProcessId FROM Win32_Process"]', "[...]"),
      item("2", "agent.ping", "0", null),
    ]);
    expect(Object.keys(data)).toEqual(["1"]);
    expect(Object.keys(data[1])).toEqual(["ping", "ram"]);
  });

  it("separa avisos de segurança (com MITRE) dos demais problemas", () => {
    const { security, other } = splitProblems([
      { eventid: "10", name: "Chave Run alterada em PC1", severity: "2", clock: String(NOW), tags: [{ tag: "scope", value: "security" }, { tag: "mitre_tactic", value: "TA0003 Persistence" }, { tag: "mitre_technique", value: "T1547.001" }] },
      { eventid: "11", name: "Chave RunOnce alterada em PC1", severity: "1", clock: String(NOW), tags: [{ tag: "scope", value: "security" }] },
      { eventid: "12", name: "Windows: FS [C:]: Space is low", severity: "2", clock: String(NOW), tags: [] },
      { eventid: "13", name: "Velocidade de rede caiu", severity: "1", clock: String(NOW), tags: [] },
    ], "PC1");
    expect(security).toHaveLength(1);
    expect(security[0]).toMatchObject({ eventId: 10, name: "Chave Run alterada", tactic: { id: "TA0003", name: "Persistência" }, technique: { id: "T1547.001" } });
    expect(other.map((o) => o.name)).toEqual(["Windows: FS [C:]: Space is low"]);
  });

  it("monta a ficha do computador no formato da tela", () => {
    const data = itemsByHost([
      item("7", "agent.ping", "1", 60),
      item("7", "system.uname", "Windows PC7 10.0.19045 Microsoft Windows 10 Pro x64"),
      item("7", "system.uptime", "7200"),
      item("7", "vm.memory.size[total]", String(8 * 1024 ** 3)),
      item("7", "vfs.fs.dependent.size[C:,total]", String(256 * 1024 ** 3)),
      item("7", "vfs.fs.dependent.size[C:,used]", String(100 * 1024 ** 3)),
      item("7", 'wmi.get[root\\cimv2,"Select UserName from Win32_ComputerSystem"]', "ORG\\ana"),
      item("7", 'wmi.getall[root\\cimv2,"Select ChassisTypes from Win32_SystemEnclosure"]', "Notebook"),
    ]);
    const { host, alerts } = mapHost(
      { hostid: "7", host: "GTI-007", interfaces: [{ ip: "10.0.4.7" }] }, data[7],
      { now: NOW, groupNames: ["PCs"], asset: { id: 3, tombo: "014522", setor: "GTI" }, problems: [{ eventid: "1", name: "Proteção em tempo real do antivírus está desligada", severity: "4", clock: String(NOW), tags: [] }] },
    );
    expect(host).toMatchObject({
      id: 7, hostname: "GTI-007", ip: "10.0.4.7", kind: "NOTEBOOK", status: "warning", user: "ana", os: "Windows 10 Pro (build 19045)",
      ram: 8, disk: { total: 256, used: 100 }, tombo: "014522", assetId: 3, department: "GTI", uptime: "2h", accessories: null,
      alert: "Proteção em tempo real do antivírus está desligada",
    });
    expect(alerts).toEqual([]);

    const off = mapHost({ hostid: "8", host: "ORG-ADM001", interfaces: [{ ip: "10.0.2.8" }] }, undefined, { now: NOW, groupNames: ["PCs"] }).host;
    expect(off).toMatchObject({ status: "offline", stale: true, lastSeen: null, uptime: null, department: "ADM", disk: null, ram: null });
    expect(host.stale).toBe(false);

    const ping = (age) => mapHost({ hostid: "9", host: "GTI-009", interfaces: [] }, itemsByHost([item("9", "agent.ping", "1", age)])[9], { now: NOW, groupNames: [] }).host;
    expect(ping(5 * 3600)).toMatchObject({ status: "offline", stale: false });
    expect(ping(25 * 3600)).toMatchObject({ status: "offline", stale: true });
  });
});

describe("problemas abertos e regra de aviso no mapa", () => {
  it("lista todos os problemas, do mais grave e mais novo para o mais leve", () => {
    const list = toProblems([
      { eventid: "11", name: "Velocidade de rede caiu em PC1", severity: "1", clock: String(NOW - 50), tags: [{ tag: "scope", value: "capacity" }] },
      { eventid: "12", name: "Antivírus desligado", severity: "4", clock: String(NOW - 100), acknowledged: "1", tags: [] },
      { eventid: "13", name: "Chave Run alterada", severity: "2", clock: String(NOW), tags: [{ tag: "scope", value: "security" }, { tag: "mitre_technique", value: "T1547.001" }] },
    ], "PC1");
    expect(list.map((p) => p.eventId)).toEqual(["12", "13", "11"]);
    expect(list[0]).toMatchObject({ severity: 4, acknowledged: true, security: false, scopes: [] });
    expect(list[1]).toMatchObject({ security: true, scopes: ["security"], technique: { id: "T1547.001" } });
    expect(list[2].name).toBe("Velocidade de rede caiu");
  });

  it("lê a configuração do aviso com padrões seguros", () => {
    expect(parseNotify("")).toEqual(ZABBIX_NOTIFY_DEFAULT);
    expect(parseNotify("{quebrado")).toEqual(ZABBIX_NOTIFY_DEFAULT);
    expect(parseNotify('{"blink":false,"minSeverity":3,"securityMinSeverity":9}')).toEqual({ blink: false, minSeverity: 3, securityMinSeverity: 3 });
  });
});
