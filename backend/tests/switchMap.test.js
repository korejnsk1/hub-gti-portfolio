import { describe, expect, it } from "vitest";
import { UPLINK_MIN_MACS, fdbOf, locateHosts, macsOf, normMac, parseMacTable, parseWalk } from "../src/utils/switchMap.js";
import { applyLastSeen, attachSwitches, mapSwitch, newestPerHost } from "../src/utils/zabbix.js";

const macOid = (mac) => mac.split(":").map((h) => parseInt(h, 16)).join(".");

describe("MAC dos computadores", () => {
  it("normaliza e acha os MACs em qualquer formato do item WMI", () => {
    expect(normMac("00-50-56-a3-5f-12")).toBe("00:50:56:A3:5F:12");
    expect(normMac("00:00:00:00:00:00")).toBeNull();
    expect(normMac("ff:ff:ff:ff:ff:ff")).toBeNull();
    expect(macsOf('[{"MACAddress":"00:50:56:A3:5F:12"},{"MACAddress":"0A:00:27:00:00:05"}]')).toEqual(["00:50:56:A3:5F:12", "0A:00:27:00:00:05"]);
    expect(macsOf("00-50-56-A3-5F-12, 00:50:56:a3:5f:12")).toEqual(["00:50:56:A3:5F:12"]);
    expect(macsOf("")).toEqual([]);
  });
});

describe("Tabela MAC do switch (walk[] do Zabbix)", () => {
  it("lê as linhas com e sem ponto inicial, com iso. e com aspas", () => {
    expect(parseWalk('.1.3.6.1.2.1.31.1.1.1.1.5 = STRING: "Gi1/0/5"\niso.3.6.1.2.1.17.1.4.1.2.5 = INTEGER: 10105\nlixo')).toEqual([
      { oid: "1.3.6.1.2.1.31.1.1.1.1.5", value: "Gi1/0/5" },
      { oid: "1.3.6.1.2.1.17.1.4.1.2.5", value: "10105" },
    ]);
  });

  it("Q-BRIDGE: MAC, nome da porta e VLAN; porta 0 (o próprio switch) fica de fora", () => {
    const text = [
      `.1.3.6.1.2.1.17.7.1.2.2.1.2.10.${macOid("00:50:56:A3:5F:12")} = INTEGER: 3`,
      `.1.3.6.1.2.1.17.7.1.2.2.1.2.20.${macOid("00:50:56:A3:5F:13")} = INTEGER: 0`,
      ".1.3.6.1.2.1.17.1.4.1.2.3 = INTEGER: 10103",
      '.1.3.6.1.2.1.31.1.1.1.1.10103 = STRING: "Gi1/0/3"',
    ].join("\n");
    expect(fdbOf(text)).toEqual([{ mac: "00:50:56:A3:5F:12", port: "Gi1/0/3", vlan: 10 }]);
  });

  it("sem Q-BRIDGE usa a BRIDGE-MIB; sem nome da interface, Porta N", () => {
    expect(fdbOf(`.1.3.6.1.2.1.17.4.3.1.2.${macOid("AA:BB:CC:00:11:22")} = INTEGER: 12`))
      .toEqual([{ mac: "AA:BB:CC:00:11:22", port: "Porta 12", vlan: null }]);
  });
});

describe("Tabela MAC pelo SSH (show mac-address-table)", () => {
  it("formato Ruijie/Intelbras: VLAN, MAC com pontos, tipo, interface com espaço e tempo", () => {
    const text = [
      "SW-2-2#show mac-address-table",
      "Vlan        MAC Address          Type     Interface                      Live Time",
      "---------- -------------------- -------- ------------------------------ -------------",
      "1          0017.c86b.f1b9       DYNAMIC  GigabitEthernet 0/9            0d 00:01:23",
      "1          00d7.6d7d.98f3       DYNAMIC  GigabitEthernet 0/27           0d 02:10:00",
      "20         00e0.4c16.a11e       STATIC   AggregatePort 1                0d 00:00:10",
      " --More-- ",
    ].join("\r\n");
    expect(parseMacTable(text)).toEqual([
      { mac: "00:17:C8:6B:F1:B9", port: "GigabitEthernet0/9", vlan: 1 },
      { mac: "00:D7:6D:7D:98:F3", port: "GigabitEthernet0/27", vlan: 1 },
      { mac: "00:E0:4C:16:A1:1E", port: "AggregatePort1", vlan: 20 },
    ]);
  });

  it("formato da tela web (MAC com pontos a cada 2) e Cisco (porta antes, sem tempo)", () => {
    expect(fdbOf("00.17.C8.6B.F1.B9   0/9   Dinâmico   1\n  10    0050.56a3.5f12    DYNAMIC     Gi1/0/3"))
      .toEqual([
        { mac: "00:17:C8:6B:F1:B9", port: "0/9", vlan: 1 },
        { mac: "00:50:56:A3:5F:12", port: "Gi1/0/3", vlan: 10 },
      ]);
  });

  it("Intelbras SG 2404 MR (show mac-address all): colunas com | e porta gi0/9", () => {
    const text = [
      " VID  |    MAC Address    |       Type        |   Interface    ",
      "------+-------------------+-------------------+----------------",
      "    1 |    443B.324B.C88A |       MANAGEMENT  | CPU",
      "    1 |    0017.C86B.F1B9 |       DYNAMIC     | gi0/9 ",
      "    1 |    00D7.6D86.EB88 |       DYNAMIC     | gi0/27 ",
      "@@@@@@",
    ].join("\n");
    expect(fdbOf(text)).toEqual([
      { mac: "00:17:C8:6B:F1:B9", port: "gi0/9", vlan: 1 },
      { mac: "00:D7:6D:86:EB:88", port: "gi0/27", vlan: 1 },
    ]);
  });

  it("linha sem porta (CPU) fica de fora; texto vazio = tabela vazia", () => {
    expect(parseMacTable("1  0017.c86b.f1b9  STATIC  CPU")).toEqual([]);
    expect(fdbOf("")).toEqual([]);
  });

  it("switch com item SNMP vazio e item SSH com dados: vale o SSH", () => {
    const items = [
      { hostid: "1", key_: "hub.switch.fdb", lastvalue: "", lastclock: "200" },
      { hostid: "1", key_: "ssh.run[hub.switch.fdb]", lastvalue: "1 0017.c86b.f1b9 DYNAMIC Gi0/9", lastclock: "100" },
      { hostid: "2", key_: "hub.switch.fdb", lastvalue: "x", lastclock: "50" },
    ];
    expect(newestPerHost(items).map((i) => i.key_)).toEqual(["ssh.run[hub.switch.fdb]", "hub.switch.fdb"]);
  });
});

describe("Em que switch e porta cada computador está", () => {
  const uplink = Array.from({ length: UPLINK_MIN_MACS }, (_, i) => ({ mac: `02:00:00:00:00:${String(i + 10).padStart(2, "0")}`, port: "Te1/1/1", vlan: 1 }));

  it("fica na porta de acesso, não na ligação entre switches", () => {
    const core = { id: 1, fdb: [...uplink, { mac: "02:00:00:00:00:10", port: "Te1/1/1", vlan: 1 }] };
    const andar = { id: 2, fdb: [{ mac: "02:00:00:00:00:10", port: "Gi1/0/4", vlan: 1 }] };
    const where = locateHosts([{ id: 7, macs: ["02:00:00:00:00:10"] }], [core, andar]);
    expect(where.get(7)).toEqual({ switchId: 2, port: "Gi1/0/4", vlan: 1, mac: "02:00:00:00:00:10" });
  });

  it("visto só numa ligação entre switches = switch que o Zabbix não lê: fica sem switch", () => {
    expect(locateHosts([{ id: 7, macs: ["02:00:00:00:00:11"] }], [{ id: 1, fdb: uplink }]).has(7)).toBe(false);
  });

  it("com várias placas, vale a que o switch conhece", () => {
    const sw = { id: 3, fdb: [{ mac: "AA:AA:AA:AA:AA:02", port: "Gi1/0/9", vlan: null }] };
    expect(locateHosts([{ id: 1, macs: ["0A:00:27:00:00:05", "AA:AA:AA:AA:AA:02"] }], [sw]).get(1).port).toBe("Gi1/0/9");
  });

  it("mapSwitch e attachSwitches: status pela interface SNMP e contagem de computadores", () => {
    const sw = mapSwitch(
      { hostid: "50", host: "SW-1", name: "Switch 1", interfaces: [{ ip: "10.0.0.2", type: "2", available: "2" }] },
      { lastclock: "1700000000", lastvalue: `.1.3.6.1.2.1.17.4.3.1.2.${macOid("AA:AA:AA:AA:AA:01")} = INTEGER: 1` },
    );
    expect(sw).toMatchObject({ id: 50, status: "offline", ip: "10.0.0.2", collectedAt: "2023-11-14T22:13:20.000Z" });
    const noItem = mapSwitch({ hostid: "51", host: "SW-2", interfaces: [] }, undefined);
    expect(noItem).toMatchObject({ name: "SW-2", fdb: null, collectedAt: null });

    const hosts = [{ id: 1, mac: null }, { id: 2, mac: null }];
    const list = attachSwitches(hosts, new Map([[1, ["AA:AA:AA:AA:AA:01"]]]), [sw, noItem]);
    expect(hosts[0]).toMatchObject({ mac: "AA:AA:AA:AA:AA:01", switchPort: { switchId: 50, switchName: "Switch 1", port: "Porta 1", vlan: null } });
    expect(hosts[1].switchPort).toBeNull();
    expect(list).toEqual([
      expect.objectContaining({ id: 50, hosts: 1, macs: 1 }),
      expect.objectContaining({ id: 51, hosts: 0, macs: 0, collectedAt: null }),
    ]);
    expect(list[0].fdb).toBeUndefined();
  });

  it("desligado (fora da tabela agora) fica na última porta vista, por até 30 dias e se o switch ainda existe", () => {
    const now = Date.parse("2026-12-02T12:00:00Z");
    const switches = [{ id: 50, name: "Switch 1", hosts: 0 }];
    const hosts = [
      { id: 1, hostname: "org-gti001", mac: null, switchPort: null },
      { id: 2, hostname: "ORG-GTI002", mac: null, switchPort: null },
      { id: 3, hostname: "ORG-GTI003", mac: null, switchPort: null },
      { id: 4, hostname: "ORG-GTI004", mac: "AA:AA:AA:AA:AA:04", switchPort: { switchId: 50, switchName: "Switch 1", port: "Gi1/0/9", vlan: null } },
    ];
    const rows = [
      { hostname: "ORG-GTI001", switchId: 50, port: "Gi1/0/2", vlan: 10, mac: "AA:AA:AA:AA:AA:01", seenAt: new Date("2026-12-01T22:00:00Z") },
      { hostname: "ORG-GTI002", switchId: 50, port: "Gi1/0/3", vlan: 10, mac: "AA:AA:AA:AA:AA:02", seenAt: new Date("2026-10-01T22:00:00Z") },
      { hostname: "ORG-GTI003", switchId: 99, port: "Gi1/0/4", vlan: 10, mac: "AA:AA:AA:AA:AA:03", seenAt: new Date("2026-12-01T22:00:00Z") },
      { hostname: "ORG-GTI004", switchId: 50, port: "Gi1/0/1", vlan: 10, mac: "AA:AA:AA:AA:AA:04", seenAt: new Date("2026-12-01T22:00:00Z") },
    ];
    applyLastSeen(hosts, rows, switches, now);
    expect(hosts[0]).toMatchObject({ mac: "AA:AA:AA:AA:AA:01", switchPort: { switchId: 50, port: "Gi1/0/2", lastSeenAt: "2026-12-01T22:00:00.000Z" } });
    expect(hosts[1].switchPort).toBeNull();
    expect(hosts[2].switchPort).toBeNull();
    expect(hosts[3].switchPort.port).toBe("Gi1/0/9");
    expect(switches[0].hosts).toBe(2);
  });
});
