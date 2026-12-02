import { assignPeople } from "./people.js";
import { nowSec, seeded } from "./util.js";
import { SWITCH_GROUP, buildSwitches, macFor } from "./switches.js";

// Frota fictícia da ORGAO. Os hostnames seguem o padrão da sede (ORG-<SETOR><nº>) e batem com setores
// reais do HUB (GTI, ASCOM, GERH…), inclusive as variantes que o HUB traduz (ASCOMM → ASCOM, GTRANS → GTRAN).

export const GROUPS = [
  { groupid: "21", name: "PCs" },
  { groupid: "22", name: "Servidores" },
  { groupid: "23", name: "Impressoras" },
  SWITCH_GROUP,
];

const GB = 1024 ** 3;

const MODELS = {
  DESKTOP: [
    { vendor: "Dell Inc.", model: "OptiPlex 7010", chassis: "Mini Tower" },
    { vendor: "HP", model: "HP ProDesk 400 G7 Small Form Factor PC", chassis: "Desktop" },
    { vendor: "LENOVO", model: "ThinkCentre M70s", chassis: "Desktop" },
    { vendor: "Positivo Tecnologia SA", model: "POS-PIQ57BQ", chassis: "Desktop" },
  ],
  NOTEBOOK: [
    { vendor: "Dell Inc.", model: "Latitude 3420", chassis: "Notebook" },
    { vendor: "LENOVO", model: "ThinkPad E14 Gen 4", chassis: "Notebook" },
  ],
  SERVER: [
    { vendor: "Dell Inc.", model: "PowerEdge R450", chassis: "Rack Mount Chassis" },
  ],
};
const CPUS = ["Intel(R) Core(TM) i5-10400 CPU @ 2.90GHz", "Intel(R) Core(TM) i7-12700 CPU @ 2.10GHz", "Intel(R) Core(TM) i3-10100 CPU @ 3.60GHz", "AMD Ryzen 5 5600G with Radeon Graphics"];
const DISKS = ["Samsung SSD 870 EVO 500GB", "KINGSTON SA400S37240G", "WDC WD10EZEX-08WN4A0", "NVMe SAMSUNG MZVL2256HCHQ-00B00"];
const WIN = [
  { uname: "10.0.22631 Microsoft Windows 11 Pro x64" },
  { uname: "10.0.19045 Microsoft Windows 10 Pro x64" },
  { uname: "10.0.22631 Microsoft Windows 11 Pro - Imagem GTI 2025 x64" },
];

// sector: o setor que o hostname representa (para escolher alguém do mesmo setor como usuário logado)
// offlineHours: desligado há tanto tempo (mais de 24h = o Zabbix já não devolve os últimos valores)
// problems: presets abertos no começo
const HOSTS = [
  { host: "ORG-GTI015", sector: "GTI", kind: "DESKTOP", subnet: 1, problems: [] },
  { host: "ORG-GTI016", sector: "GTI", kind: "DESKTOP", subnet: 1, problems: [] },
  { host: "ORG-GTI021", sector: "GTI", kind: "NOTEBOOK", subnet: 1, problems: ["cpu-high"], virtualbox: true },
  { host: "GTI-211", sector: "GTI", kind: "DESKTOP", subnet: 1, problems: [] },
  { host: "ORG-GTI022", sector: "GTI", kind: "DESKTOP", subnet: 1, problems: [], disabled: true },
  { host: "ORG-ASCOM009", sector: "ASCOM", kind: "DESKTOP", subnet: 2, problems: ["phishing"] },
  { host: "ORG-ASCOM010", sector: "ASCOM", kind: "DESKTOP", subnet: 2, problems: [] },
  { host: "ORG-ASCOMM002", sector: "ASCOM", kind: "NOTEBOOK", subnet: 2, problems: [] },
  { host: "ORG-GERH001", sector: "GERH", kind: "DESKTOP", subnet: 3, problems: ["disk-full"] },
  { host: "ORG-GERH002", sector: "GERH", kind: "DESKTOP", subnet: 3, problems: ["defender-off"] },
  { host: "ORG-GERH003", sector: "GERH", kind: "DESKTOP", subnet: 3, problems: [], offlineHours: 5 },
  { host: "ORG-GLOG001", sector: "GLOG", kind: "DESKTOP", subnet: 4, problems: ["cpu-high"] },
  { host: "ORG-GLOG002", sector: "GLOG", kind: "DESKTOP", subnet: 4, problems: [] },
  { host: "ORG-GTRANS001", sector: "GTRAN", kind: "NOTEBOOK", subnet: 4, problems: [] },
  { host: "ORG-ASJUR001", sector: "ASJUR", kind: "DESKTOP", subnet: 5, problems: [] },
  { host: "ORG-ASJUR002", sector: "ASJUR", kind: "DESKTOP", subnet: 5, problems: ["mem-low"] },
  { host: "ORG-DEADM001", sector: "DEADM", kind: "DESKTOP", subnet: 5, problems: [] },
  { host: "ORG-DEPLAN001", sector: "DEPLAN", kind: "NOTEBOOK", subnet: 5, problems: [], offlineHours: 50 },
  { host: "ORG-GABSEC001", sector: "GABSEC", kind: "DESKTOP", subnet: 6, problems: [] },
  { host: "ORG-GABSEC002", sector: "GABSEC", kind: "NOTEBOOK", subnet: 6, problems: [] },
  { host: "ORG-CEDH001", sector: "CEDH", kind: "DESKTOP", subnet: 6, problems: [] },
  { host: "ORG-PROT001", sector: "Protocolo", kind: "DESKTOP", subnet: 7, problems: ["mimikatz"] },
  { host: "ORG-RCP001", sector: "Recepção ORGAO", kind: "DESKTOP", subnet: 7, problems: [] },
  { host: "ORG-RCP002", sector: "Recepção ORGAO", kind: "DESKTOP", subnet: 7, problems: [], nobody: true },
  { host: "PACLESTE-01", sector: "PAC Leste", kind: "DESKTOP", subnet: 40, problems: ["disk-full"] },
  { host: "PACLESTE-02", sector: "PAC Leste", kind: "DESKTOP", subnet: 40, problems: [], offlineHours: 9 },
  { host: "DESKTOP-7Q2K9LM", sector: "GTI", kind: "DESKTOP", subnet: 8, problems: ["ransomware"] },
  { host: "LAPTOP-PL4N3T", sector: "ASJUR", kind: "NOTEBOOK", subnet: 8, problems: [], offlineHours: 80 },
  { host: "SRV-AD01", sector: "GTI", kind: "SERVER", subnet: 0, problems: ["brute-force"], group: "22", os: "10.0.20348 Microsoft Windows Server 2022 Standard x64", admin: true },
  { host: "SRV-FS01", sector: "GTI", kind: "SERVER", subnet: 0, problems: ["disk-full"], group: "22", os: "10.0.17763 Microsoft Windows Server 2019 Standard x64", admin: true },
  { host: "SRV-ZBX01", sector: "GTI", kind: "SERVER", subnet: 0, problems: [], group: "22", linux: true },
];

// Presets de problema. Os de segurança levam scope=security e as tags do MITRE ATT&CK, como os
// triggers da ORGAO; os demais não têm scope e viram o texto de alerta da ficha.
export const PRESETS = {
  "brute-force": { severity: 4, name: "Muitas falhas de login (evento 4625) em 5 min", tactic: "TA0006 Credential Access", technique: "T1110.001 Brute Force: Password Guessing" },
  mimikatz: { severity: 5, name: "Ferramenta de extração de credenciais detectada (mimikatz)", tactic: "TA0006 Credential Access", technique: "T1003.001 OS Credential Dumping: LSASS Memory" },
  ransomware: { severity: 5, name: "Muitos arquivos renomeados com extensão nova em pouco tempo", tactic: "TA0040 Impact", technique: "T1486 Data Encrypted for Impact" },
  phishing: { severity: 4, name: "Anexo do Office abriu um processo filho (cmd.exe)", tactic: "TA0001 Initial Access", technique: "T1566.001 Phishing: Spearphishing Attachment" },
  "defender-off": { severity: 3, name: "Proteção em tempo real do Defender desativada", tactic: "TA0005 Defense Evasion", technique: "T1562.001 Impair Defenses: Disable or Modify Tools" },
  "disk-full": { severity: 2, name: "Pouco espaço livre no disco C: (menos de 10%)" },
  "cpu-high": { severity: 3, name: "Uso de CPU acima de 90% por 15 min" },
  "mem-low": { severity: 4, name: "Pouca memória disponível (menos de 5%)" },
  "agent-down": { severity: 3, name: "Zabbix agent sem dados há 30 min" },
};

// Chave de cada item como no template "Windows by Zabbix agent" + os itens WMI da ORGAO
const WMI = (what) => `wmi.get[root\\cimv2,"select ${what}"]`;
export const ITEM_KEYS = {
  ping: "agent.ping",
  agentVersion: "agent.version",
  uname: "system.uname",
  uptime: "system.uptime",
  ram: "vm.memory.size[total]",
  diskTotal: "vfs.fs.dependent.size[C:,total]",
  diskUsed: "vfs.fs.dependent.size[C:,used]",
  cpu: WMI("Name from Win32_Processor"),
  vendor: WMI("Manufacturer from Win32_ComputerSystem"),
  model: WMI("Model from Win32_ComputerSystem"),
  user: WMI("UserName from Win32_ComputerSystem"),
  serial: WMI("SerialNumber from Win32_BIOS"),
  chassis: WMI("ChassisTypes from Win32_SystemEnclosure"),
  ip: 'wmi.getall[root\\cimv2,"select IPAddress from Win32_NetworkAdapterConfiguration where IPEnabled=True"]',
  // Item do template "HUB - Windows MAC" (docs/zabbix): liga o computador à porta do switch
  mac: 'wmi.getall[root\\cimv2,"select MACAddress from Win32_NetworkAdapterConfiguration where IPEnabled=True"]',
  diskModel: WMI("Model from Win32_DiskDrive where Index=0"),
  // Fora dos padrões que o HUB pede: provam que o filtro de busca funciona
  cpuUtil: "system.cpu.util",
  procs: 'proc.num[,,run]',
  services: "service.discovery",
};

let state = null;

export const getState = () => state;

function build(people, now) {
  const rand = seeded(20261130);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const hosts = HOSTS.map((d, i) => {
    const hostid = String(10600 + i);
    const ipLast = 10 + Math.floor(rand() * 200);
    const ip = d.subnet === 40 ? `10.40.1.${ipLast}` : `10.20.${d.subnet}.${ipLast}`;
    const m = pick(MODELS[d.kind]);
    const ramGb = d.kind === "SERVER" ? 32 : pick([8, 8, 16, 16, 32]);
    const diskGb = d.kind === "SERVER" ? 2000 : pick([240, 256, 500, 512, 1000]);
    return {
      hostid,
      host: d.host,
      name: d.host,
      status: d.disabled ? "1" : "0",
      groupid: d.group ?? "21",
      sector: d.sector,
      kind: d.kind,
      ip,
      ips: [ip, ...(d.virtualbox ? ["fe80::1c2a:5bff:fe10:2a1", "192.168.56.1"] : ["fe80::a00:27ff:fe4e:66a1"])],
      macs: [macFor(hostid), ...(d.virtualbox ? [macFor(hostid, 1)] : [])],
      uname: d.linux
        ? `Linux srv-zbx01 5.15.0-118-generic #128-Ubuntu SMP x86_64`
        : `Windows ${d.host} ${d.os ?? pick(WIN).uname}`,
      cpu: d.kind === "SERVER" ? "Intel(R) Xeon(R) Silver 4310 CPU @ 2.10GHz" : pick(CPUS),
      vendor: m.vendor,
      model: m.model,
      chassis: m.chassis,
      serial: `${m.vendor.slice(0, 2).toUpperCase()}${Math.floor(rand() * 1e7).toString().padStart(7, "0")}`,
      diskModel: d.kind === "SERVER" ? "PERC H755 Virtual Disk" : pick(DISKS),
      ramBytes: ramGb * GB,
      diskTotal: diskGb * GB,
      diskUsed: Math.round(diskGb * GB * (0.25 + rand() * 0.5)),
      agentVersion: d.linux ? "7.0.5" : pick(["7.0.5", "7.0.5", "6.4.15"]),
      bootAt: now - Math.floor((2 + rand() * 300) * 3600),
      offlineSince: d.offlineHours ? now - d.offlineHours * 3600 : null,
      loggedIn: !d.nobody && !d.linux,
      admin: !!d.admin,
      login: null,
      person: null,
    };
  });

  const persons = assignPeople(hosts.filter((h) => !h.admin), people, rand);
  for (const h of hosts) {
    if (h.admin) h.login = "ORGAO\\adm.gti";
    const p = persons.get(h.host);
    if (p) {
      h.login = `ORGAO\\${p.cpf}`;
      h.person = p;
    }
  }

  state = { hosts, switches: buildSwitches(hosts), problems: [], nextEventId: 905000, nextTriggerId: 41000, peopleSource: people[0]?.source ?? "gerado" };
  HOSTS.forEach((d, i) => {
    const h = hosts[i];
    for (const preset of d.problems) addProblem(h.host, preset, now - Math.floor((10 + rand() * 600) * 60));
    if (h.offlineSince) addProblem(h.host, "agent-down", h.offlineSince + 1800);
  });
}

export function resetFleet(people) {
  build(people, nowSec());
}

export const findHost = (hostname) => state.hosts.find((h) => h.host.toUpperCase() === String(hostname).toUpperCase()) ?? null;

export function addProblem(hostname, preset, clock = nowSec()) {
  const h = findHost(hostname);
  const p = PRESETS[preset];
  if (!h || !p) return null;
  if (preset === "disk-full") h.diskUsed = Math.round(h.diskTotal * 0.94);
  const tags = [{ tag: "class", value: "os" }, { tag: "target", value: "windows" }];
  if (p.tactic) tags.push({ tag: "scope", value: "security" }, { tag: "mitre_tactic", value: p.tactic }, { tag: "mitre_technique", value: p.technique });
  const problem = {
    eventid: String(state.nextEventId++),
    objectid: String(state.nextTriggerId++),
    hostid: h.hostid,
    preset,
    name: `${p.name} em ${h.host}`,
    severity: String(p.severity),
    clock: String(clock),
    tags,
  };
  state.problems.push(problem);
  return problem;
}

export function resolveProblem(eventid) {
  const i = state.problems.findIndex((p) => p.eventid === String(eventid));
  if (i < 0) return null;
  return state.problems.splice(i, 1)[0];
}

export function setOnline(hostname, online) {
  const h = findHost(hostname);
  if (!h) return null;
  const now = nowSec();
  if (online && h.offlineSince) {
    h.offlineSince = null;
    h.bootAt = now;
    state.problems = state.problems.filter((p) => !(p.hostid === h.hostid && p.preset === "agent-down"));
  } else if (!online && !h.offlineSince) {
    h.offlineSince = now;
    addProblem(h.host, "agent-down", now);
  }
  return h;
}

// Valores de item como o Zabbix devolve (tudo string). lastclock: recente nos ligados; no desligado, a
// hora em que parou; desligado há mais de 24h, o Zabbix já não traz o último valor (lastclock "0").
export function itemsOf(h, now = nowSec()) {
  const online = !h.offlineSince;
  const stale = !online && now - h.offlineSince > 24 * 3600;
  const jitter = (Number(h.hostid) * 7 + Math.floor(now / 60)) % 50;
  const clock = online ? now - 5 - jitter : h.offlineSince;
  const values = {
    ping: "1",
    agentVersion: h.agentVersion,
    uname: h.uname,
    uptime: String(Math.max(0, (online ? now : h.offlineSince) - h.bootAt)),
    ram: String(h.ramBytes),
    diskTotal: String(h.diskTotal),
    diskUsed: String(h.diskUsed),
    cpu: h.cpu,
    vendor: h.vendor,
    model: h.model,
    user: h.login ?? "",
    serial: h.serial,
    chassis: h.chassis,
    ip: h.ips.join(", "),
    mac: JSON.stringify(h.macs.map((m) => ({ MACAddress: m }))),
    diskModel: h.diskModel,
    cpuUtil: String((5 + ((Number(h.hostid) * 13 + now) % 40)).toFixed(4)),
    procs: String(80 + (Number(h.hostid) % 60)),
    services: "[]",
  };
  return Object.entries(ITEM_KEYS).map(([field, key], i) => ({
    itemid: String(Number(h.hostid) * 100 + i),
    hostid: h.hostid,
    key_: key,
    name: field,
    status: "0",
    value_type: ["ping", "uptime", "ram", "diskTotal", "diskUsed", "procs"].includes(field) ? "3" : "4",
    lastvalue: stale ? "" : values[field],
    lastclock: stale ? "0" : String(clock),
  }));
}
