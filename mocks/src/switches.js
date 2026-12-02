// Switches fictícios (grupo "Switches"), com a tabela MAC no item "hub.switch.fdb" no formato do walk[] do
// Zabbix. Topologia: o core liga os três switches da sede pelas portas Te1/1/x (que aprendem os MACs de tudo
// o que está atrás, mais os telefones IP) e tem a sub-rede 8 numa porta de acesso com um switch de mesa. Cada
// switch de andar tem os computadores dele nas portas de acesso e a ligação com o core na Gi1/0/48. O do
// PAC Leste não tem o template do HUB: aparece sem tabela, e os computadores de lá ficam no grupo do setor.
// O do térreo imita os Intelbras sem BRIDGE-MIB: a tabela vem pelo SSH (ssh.run, texto do show mac-address-table).

export const SWITCH_GROUP = { groupid: "24", name: "Switches" };
export const FDB_KEY = "hub.switch.fdb";
export const FDB_SSH_KEY = "ssh.run[hub.switch.fdb]";

const DEFS = [
  { host: "SW-SEDE-CORE", name: "Core da sede", ip: "10.20.0.2", subnets: [8], uplinks: { "Te1/1/1": "SW-SEDE-1ANDAR", "Te1/1/2": "SW-SEDE-2ANDAR", "Te1/1/3": "SW-SEDE-TERREO" } },
  { host: "SW-SEDE-1ANDAR", name: "1º andar", ip: "10.20.0.11", subnets: [1, 2, 3] },
  { host: "SW-SEDE-2ANDAR", name: "2º andar", ip: "10.20.0.12", subnets: [4, 5, 6] },
  { host: "SW-SEDE-TERREO", name: "Térreo e CPD", ip: "10.20.0.13", subnets: [7, 0], ssh: true },
  { host: "SW-PACLESTE", name: "PAC Leste", ip: "10.40.1.2", subnets: [40], noTemplate: true },
];

const hex = (n) => n.toString(16).padStart(2, "0").toUpperCase();
export const macFor = (hostid, nic = 0) => {
  const n = Number(hostid) * 4 + nic;
  return ["00", "50", "56", hex(nic ? 0x27 : 0xa3), hex((n >> 8) & 0xff), hex(n & 0xff)].join(":");
};
const phoneMac = (sw, i) => ["00", "04", "F2", hex(sw), hex(i), "01"].join(":");
const oidMac = (mac) => mac.split(":").map((h) => parseInt(h, 16)).join(".");
const VLAN = 10;

// subnet do computador: o terceiro número do IP (10.20.<n>.x), ou 40 no PAC Leste
const subnetOf = (h) => (h.ip.startsWith("10.40.") ? 40 : Number(h.ip.split(".")[2]));

export function buildSwitches(hosts) {
  const switches = DEFS.map((d, i) => ({
    hostid: String(10900 + i), host: d.host, name: d.name, status: "0", groupid: SWITCH_GROUP.groupid,
    ip: d.ip, snmpAvailable: d.noTemplate ? "2" : "1", def: d, fdb: [],
  }));
  const byHost = new Map(switches.map((s) => [s.host, s]));
  const pcs = hosts.filter((h) => h.status === "0");
  const localOf = (s) => pcs.filter((h) => s.def.subnets.includes(subnetOf(h)));

  for (const s of switches) {
    if (s.def.noTemplate) continue;
    const local = localOf(s);
    local.forEach((h, i) => {
      const port = s.def.host === "SW-SEDE-CORE" ? "Gi1/0/24" : `Gi1/0/${i + 1}`;
      s.fdb.push({ mac: macFor(h.hostid), port });
    });
    if (s.def.uplinks) {
      Object.entries(s.def.uplinks).forEach(([port, below], k) => {
        for (const h of localOf(byHost.get(below))) s.fdb.push({ mac: macFor(h.hostid), port });
        for (let i = 0; i < 15; i++) s.fdb.push({ mac: phoneMac(k + 1, i), port });
      });
    } else {
      // A ligação com o core aprende tudo o que não está neste switch
      for (const h of pcs) if (!local.includes(h) && subnetOf(h) !== 40) s.fdb.push({ mac: macFor(h.hostid), port: "Gi1/0/48" });
      for (let i = 0; i < 15; i++) s.fdb.push({ mac: phoneMac(9, i), port: "Gi1/0/48" });
    }
  }
  return switches;
}

// Texto como o walk[] do Zabbix devolve: Q-BRIDGE (porta da bridge), porta → ifIndex e ifName
export function walkText(s) {
  const ports = [...new Set(s.fdb.map((e) => e.port))];
  const bridgePort = new Map(ports.map((p, i) => [p, i + 1]));
  const lines = s.fdb.map((e) => `.1.3.6.1.2.1.17.7.1.2.2.1.2.${VLAN}.${oidMac(e.mac)} = INTEGER: ${bridgePort.get(e.port)}`);
  for (const [p, n] of bridgePort) {
    lines.push(`.1.3.6.1.2.1.17.1.4.1.2.${n} = INTEGER: ${10100 + n}`);
    lines.push(`.1.3.6.1.2.1.31.1.1.1.1.${10100 + n} = STRING: "${p}"`);
  }
  return lines.join("\n");
}

// Texto do "show mac-address-table" de um Intelbras/Ruijie pelo SSH
export function cliText(s) {
  const dotted = (mac) => mac.replace(/:/g, "").toLowerCase().match(/.{4}/g).join(".");
  const port = (p) => p.replace(/^Gi/, "GigabitEthernet ");
  return [
    "Vlan        MAC Address          Type     Interface                      Live Time",
    "---------- -------------------- -------- ------------------------------ -------------",
    ...s.fdb.map((e) => `${String(VLAN).padEnd(10)} ${dotted(e.mac).padEnd(20)} DYNAMIC  ${port(e.port).padEnd(30)} 0d 00:12:34`),
  ].join("\n");
}

export function switchItems(s, now) {
  if (s.def.noTemplate) return [];
  return [{
    itemid: String(Number(s.hostid) * 100), hostid: s.hostid, key_: s.def.ssh ? FDB_SSH_KEY : FDB_KEY, name: "Tabela MAC (FDB) para o HUB",
    status: "0", value_type: "4", lastvalue: s.def.ssh ? cliText(s) : walkText(s), lastclock: String(now - 240),
  }];
}
