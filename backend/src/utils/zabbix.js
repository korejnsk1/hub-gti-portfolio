import { prisma } from "../config/prisma.js";
import { isValidCpf, stripCpf } from "./cpf.js";
import { hubDepartmentIndex, sectorOfHostname } from "./hostGroups.js";
import { FDB_ITEM_KEY, fdbOf, locateHosts, macsOf } from "./switchMap.js";
import { switchWebSnapshot, switchWebVersion } from "./switchWeb.js";

// Integração com o Zabbix (Configurações › Sistema › Zabbix / AD). Só leitura: o usuário da API precisa
// de hostgroup.get, host.get, item.get, problem.get e trigger.get. Servidor usa também history.get e trend.get.

const KEYS = {
  url: "ZABBIX_URL", token: "ZABBIX_TOKEN", groups: "ZABBIX_GROUPS", interval: "ZABBIX_INTERVAL", notify: "ZABBIX_NOTIFY",
  switchGroups: "ZABBIX_SWITCH_GROUPS", serverHost: "ZABBIX_SERVER_HOST",
};
export const ZABBIX_DEFAULT_GROUPS = ["PCs"];
export const ZABBIX_DEFAULT_SWITCH_GROUPS = ["Switches"];
export const ZABBIX_INTERVALS = [1, 2, 5, 10, 15, 30, 60];
const ONLINE_SEC = 10 * 60;
// Sem ping há tanto tempo não é "desligado agora": PC fora da rede, formatado, renomeado ou abandonado
const STALE_SEC = 24 * 60 * 60;
const TIMEOUT_MS = 20000;

export class ZabbixError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

// Quais problemas fazem o computador piscar no mapa até alguém abrir (severidade do Zabbix: 1 Informação ·
// 2 Atenção · 3 Média · 4 Alta · 5 Desastre). Segurança tem limite próprio: costuma importar antes.
export const ZABBIX_NOTIFY_DEFAULT = { blink: true, minSeverity: 4, securityMinSeverity: 3 };

export function parseNotify(raw) {
  let v = {};
  try { v = JSON.parse(raw || "{}") ?? {}; } catch { v = {}; }
  const sev = (x, d) => (Number.isInteger(x) && x >= 1 && x <= 5 ? x : d);
  return {
    blink: typeof v.blink === "boolean" ? v.blink : ZABBIX_NOTIFY_DEFAULT.blink,
    minSeverity: sev(v.minSeverity, ZABBIX_NOTIFY_DEFAULT.minSeverity),
    securityMinSeverity: sev(v.securityMinSeverity, ZABBIX_NOTIFY_DEFAULT.securityMinSeverity),
  };
}

export async function getZabbixConfig() {
  const rows = await prisma.configFlag.findMany({ where: { key: { in: Object.values(KEYS) } } });
  const db = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const list = (v) => String(v ?? "").split(",").map((g) => g.trim()).filter(Boolean);
  const groups = list(db[KEYS.groups]);
  const interval = Number(db[KEYS.interval]);
  return {
    url: db[KEYS.url] || "",
    token: db[KEYS.token] || "",
    serverHost: db[KEYS.serverHost]?.trim() ?? "",
    groups: groups.length ? groups : ZABBIX_DEFAULT_GROUPS,
    interval: ZABBIX_INTERVALS.includes(interval) ? interval : 5,
    notify: parseNotify(db[KEYS.notify]),
    // Sem linha = padrão; linha vazia = não ler switches
    switchGroups: db[KEYS.switchGroups] === undefined ? ZABBIX_DEFAULT_SWITCH_GROUPS : list(db[KEYS.switchGroups]),
  };
}

export async function saveZabbixConfig(patch) {
  const data = {};
  if (patch.url !== undefined) data[KEYS.url] = patch.url;
  if (patch.token) data[KEYS.token] = patch.token;
  if (patch.serverHost !== undefined) data[KEYS.serverHost] = patch.serverHost;
  if (patch.groups) data[KEYS.groups] = patch.groups.join(",");
  if (patch.interval !== undefined) data[KEYS.interval] = String(patch.interval);
  if (patch.notify) data[KEYS.notify] = JSON.stringify(patch.notify);
  if (patch.switchGroups) data[KEYS.switchGroups] = patch.switchGroups.join(",");
  await prisma.$transaction(
    Object.entries(data).map(([key, value]) => prisma.configFlag.upsert({ where: { key }, update: { value }, create: { key, value } }))
  );
  hostsCache.clear();
  serverCache.clear();
}

export const zabbixReady = (cfg) => !!cfg.url && !!cfg.token;

export function requireZabbix(cfg) {
  if (!zabbixReady(cfg)) throw new ZabbixError("Configure a URL e o token do Zabbix em Configurações › Sistema › Zabbix / AD", 409);
}

export async function zabbixCall(cfg, method, params = {}) {
  // apiinfo.version recusa o cabeçalho de autorização (Zabbix 7.x)
  const headers = { "Content-Type": "application/json-rpc" };
  if (method !== "apiinfo.version") headers.Authorization = `Bearer ${cfg.token}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(cfg.url, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", method, params, id: 1 }), signal: ctrl.signal });
  } catch (err) {
    throw new ZabbixError(err.name === "AbortError" ? "O Zabbix não respondeu a tempo" : `Não foi possível falar com o Zabbix (${err.cause?.code ?? err.message})`);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new ZabbixError(`O Zabbix respondeu HTTP ${res.status}`);
  let body;
  try {
    body = await res.json();
  } catch {
    throw new ZabbixError("A URL não é a API do Zabbix (resposta não é JSON)");
  }
  if (body.error) {
    const text = `${body.error.message ?? ""} ${body.error.data ?? ""}`.trim();
    if (/not authori[sz]ed|session terminated|re-login/i.test(text)) throw new ZabbixError("Token recusado pelo Zabbix (inválido ou vencido)");
    if (/no permissions to call/i.test(text)) throw new ZabbixError(`O usuário do token não pode chamar ${method}: libere o método na função dele`);
    throw new ZabbixError(`Zabbix: ${text}`);
  }
  return body.result;
}

// ── Conversão para o formato da tela Hosts ──────────────────────────────────────────────────────────

// Só as chaves usadas; a lista de processos do template é enorme e fica de fora
export const ITEM_PATTERNS = [
  "agent.ping", "agent.version", "system.uname", "system.uptime", "vm.memory.size[total]",
  "vfs.fs.dependent.size[C:,total]", "vfs.fs.dependent.size[C:,used]",
  "*from Win32_Processor*", "*from Win32_ComputerSystem*", "*from Win32_BIOS*", "*ChassisTypes*",
  "*Win32_NetworkAdapterConfiguration*", "*from Win32_DiskDrive*",
];

const ITEM_FIELD = [
  ["ping", (k) => k === "agent.ping"],
  ["agentVersion", (k) => k === "agent.version"],
  ["uname", (k) => k === "system.uname"],
  ["uptime", (k) => k === "system.uptime"],
  ["ram", (k) => k === "vm.memory.size[total]"],
  ["diskTotal", (k) => k === "vfs.fs.dependent.size[C:,total]"],
  ["diskUsed", (k) => k === "vfs.fs.dependent.size[C:,used]"],
  ["cpu", (k) => /Name from Win32_Processor/i.test(k)],
  ["vendor", (k) => /Manufacturer from Win32_ComputerSystem/i.test(k)],
  ["model", (k) => /Model from Win32_ComputerSystem/i.test(k)],
  ["user", (k) => /UserName from Win32_ComputerSystem/i.test(k)],
  ["serial", (k) => /SerialNumber from Win32_BIOS/i.test(k)],
  ["chassis", (k) => /ChassisTypes/i.test(k)],
  ["mac", (k) => /select MACAddress from Win32_NetworkAdapterConfiguration/i.test(k)],
  ["ip", (k) => /Win32_NetworkAdapterConfiguration/i.test(k)],
  ["diskModel", (k) => /Model from Win32_DiskDrive/i.test(k)],
];

// itens do item.get → { hostid: { campo: { value, clock } } }
export function itemsByHost(items) {
  const out = {};
  for (const it of items) {
    const field = ITEM_FIELD.find(([, match]) => match(it.key_))?.[0];
    if (!field) continue;
    const clock = Number(it.lastclock) || 0;
    // Sem coleta nas últimas 24h o Zabbix devolve lastvalue "0" ou vazio: não é um valor de verdade
    if (!clock) continue;
    (out[it.hostid] ??= {})[field] = { value: String(it.lastvalue ?? "").trim(), clock };
  }
  return out;
}

const GB = 1024 ** 3;
const toGb = (bytes) => (Number(bytes) > 0 ? Math.round(Number(bytes) / GB) : null);

export function formatUptime(sec) {
  const s = Number(sec);
  if (!(s > 0)) return null;
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  if (d) return h ? `${d}d ${h}h` : `${d}d`;
  if (h) return `${h}h`;
  return `${Math.max(1, Math.floor(s / 60))}min`;
}

// "Windows PC 10.0.26300 Microsoft Windows 11 Pro x64" → "Windows 11 Pro (build 26300)"
export function osFromUname(uname) {
  if (!uname) return null;
  const win = /Microsoft (Windows .+?)(?:\s+(?:x64|x86|i386|amd64))?\s*$/i.exec(uname);
  if (win) {
    // Imagens personalizadas trazem "- nome de quem montou" na edição
    const name = win[1].replace(/\s+-\s+.*?(?=\s+Service Pack|$)/i, "").replace(/\s*Service Pack (\d+)/i, " SP$1").replace(/\s+/g, " ").trim();
    const build = /\b\d+\.\d+\.(\d{4,5})\b/.exec(uname)?.[1];
    return build ? `${name} (build ${build})` : name;
  }
  const linux = /^Linux \S+ (\S+)/.exec(uname);
  return linux ? `Linux ${linux[1]}` : uname.slice(0, 80);
}

export function kindOf({ chassis, os, groups }) {
  if (/server|linux/i.test(os ?? "") || groups.some((g) => /servidor/i.test(g))) return "SERVER";
  if (/notebook|laptop|portable|tablet|convertible|detachable|hand ?held/i.test(chassis ?? "")) return "NOTEBOOK";
  return "DESKTOP";
}

// "ORG\maria.souza" → "maria.souza"
export const loginOf = (v) => (v ? v.split("\\").pop().trim() || null : null);


const TACTIC_PT = {
  TA0001: "Acesso inicial", TA0002: "Execução", TA0003: "Persistência", TA0004: "Escalada de privilégio",
  TA0005: "Evasão de defesa", TA0006: "Acesso a credenciais", TA0007: "Descoberta", TA0008: "Movimento lateral",
  TA0009: "Coleta", TA0010: "Exfiltração", TA0011: "Comando e controle", TA0040: "Impacto",
};
const tagValue = (tags, name) => tags?.find((t) => t.tag === name)?.value ?? null;
const cleanName = (name, hostname) => String(name ?? "").replace(new RegExp(`\\s+em\\s+${hostname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"), "").trim();

// Problemas com a tag scope=security viram os avisos de segurança (com MITRE, quando o trigger tem as
// tags); os demais, de Atenção para cima, viram o texto de alerta do computador
// Todos os problemas abertos do computador, para a aba Problemas e o aviso no mapa (scopes = tags scope
// do template: security, availability, capacity, performance, notice)
export function toProblems(problems, hostname) {
  return (problems ?? [])
    .map((p) => {
      const tacticTag = tagValue(p.tags, "mitre_tactic");
      const tacticId = /^TA\d{4}/.exec(tacticTag ?? "")?.[0] ?? null;
      const techniqueId = /^T\d{4}(?:\.\d{3})?/.exec(tagValue(p.tags, "mitre_technique") ?? "")?.[0] ?? null;
      const scopes = [...new Set((p.tags ?? []).filter((t) => t.tag === "scope").map((t) => t.value))];
      return {
        eventId: String(p.eventid), severity: Number(p.severity) || 0, name: cleanName(p.name, hostname),
        at: new Date(Number(p.clock) * 1000).toISOString(), scopes, security: scopes.includes("security"),
        acknowledged: String(p.acknowledged ?? "0") === "1",
        tactic: tacticId ? { id: tacticId, name: TACTIC_PT[tacticId] ?? tacticTag.replace(/^TA\d{4}\s*/, "") } : null,
        technique: techniqueId ? { id: techniqueId, name: "" } : null,
      };
    })
    .sort((a, b) => b.severity - a.severity || b.at.localeCompare(a.at));
}

export function splitProblems(problems, hostname) {
  const security = [];
  const other = [];
  for (const p of problems) {
    const severity = Number(p.severity) || 0;
    const name = cleanName(p.name, hostname);
    if (tagValue(p.tags, "scope") === "security") {
      if (severity < 2) continue;
      const tacticTag = tagValue(p.tags, "mitre_tactic");
      const tacticId = /^TA\d{4}/.exec(tacticTag ?? "")?.[0] ?? null;
      const techniqueId = /^T\d{4}(?:\.\d{3})?/.exec(tagValue(p.tags, "mitre_technique") ?? "")?.[0] ?? null;
      security.push({
        eventId: Number(p.eventid), severity, name, status: "PROBLEM",
        at: new Date(Number(p.clock) * 1000).toISOString(),
        tactic: tacticId ? { id: tacticId, name: TACTIC_PT[tacticId] ?? tacticTag.replace(/^TA\d{4}\s*/, "") } : null,
        technique: techniqueId ? { id: techniqueId, name: "" } : null,
      });
    } else if (severity >= 2) {
      other.push({ name, severity });
    }
  }
  other.sort((a, b) => b.severity - a.severity);
  return { security, other };
}

// O Windows lista todas as placas (inclusive VirtualBox e APIPA): fica a da mesma rede do cadastro
export function pickIp(wmiValue, interfaceIp) {
  const all = String(wmiValue ?? "").split(/[,\s]+/).filter((x) => /^\d+\.\d+\.\d+\.\d+$/.test(x) && !x.startsWith("169.254."));
  const net = (ip) => ip?.split(".").slice(0, 2).join(".");
  return all.find((x) => net(x) === net(interfaceIp)) ?? all[0] ?? interfaceIp ?? null;
}

export function mapHost(h, data, { now, groupNames, asset, maintenance, problems, deptIndex = null }) {
  const d = data ?? {};
  const val = (f) => d[f]?.value || null;
  const pingClock = d.ping?.clock ?? 0;
  const online = pingClock > 0 && now - pingClock < ONLINE_SEC;
  const os = osFromUname(val("uname"));
  const { security, other } = splitProblems(problems ?? [], h.host);
  const totalGb = toGb(val("diskTotal"));
  const usedGb = toGb(val("diskUsed"));
  const alertText = [...new Set(other.map((o) => o.name))].slice(0, 3).join(" · ") || null;
  const ip = pickIp(val("ip"), h.interfaces?.[0]?.ip);

  return {
    host: {
      id: Number(h.hostid),
      hostname: h.host,
      ip,
      mac: macsOf(val("mac"))[0] ?? null,
      kind: kindOf({ chassis: val("chassis"), os, groups: groupNames }),
      status: online ? (other.some((o) => o.severity >= 4) ? "warning" : "online") : "offline",
      lastSeen: pingClock ? new Date(pingClock * 1000).toISOString() : null,
      stale: !online && (!pingClock || now - pingClock >= STALE_SEC),
      department: asset?.setor || sectorOfHostname(h.host, deptIndex) || "Sem setor",
      nucleo: null,
      user: loginOf(val("user")),
      os,
      cpu: val("cpu"),
      ram: toGb(val("ram")),
      disk: totalGb ? { total: totalGb, used: usedGb ?? 0, type: val("diskModel") } : null,
      tombo: asset?.tombo ?? null,
      assetId: asset?.id ?? null,
      uptime: online ? formatUptime(val("uptime")) : null,
      vendor: val("vendor"),
      model: val("model"),
      serial: val("serial"),
      agentVersion: val("agentVersion"),
      alert: alertText,
      maintenanceOs: maintenance ?? null,
      // null = ainda não coletado (diferente de "nenhum acessório")
      accessories: null,
    },
    alerts: security,
    problems: toProblems(problems, h.host),
  };
}

// Faixa /16 da maioria dos IPs (10.0.4.10, 10.0.8.3 → 10.0.0.0/16); IPs soltos de outras redes
// (VirtualBox, rede doméstica de notebook) não mudam a faixa
export function commonNetwork(ips) {
  const valid = ips.filter((ip) => /^\d+\.\d+\.\d+\.\d+$/.test(ip ?? ""));
  if (!valid.length) return null;
  const count = new Map();
  for (const ip of valid) {
    const key = ip.split(".").slice(0, 2).join(".");
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  const [top, n] = [...count].sort((a, b) => b[1] - a[1])[0];
  return n * 2 > valid.length ? `${top}.0.0/16` : null;
}

// ── Coleta (com cache em memória pelo intervalo configurado) ────────────────────────────────────────

const hostsCache = new Map();
export const serverCache = new Map();

async function fetchHosts(cfg) {
  const groups = await zabbixCall(cfg, "hostgroup.get", { output: ["groupid", "name"], filter: { name: cfg.groups } });
  if (!groups.length) throw new ZabbixError(`Nenhum grupo encontrado no Zabbix: ${cfg.groups.join(", ")}`, 409);

  const hosts = await zabbixCall(cfg, "host.get", {
    groupids: groups.map((g) => g.groupid), output: ["hostid", "host", "name", "status"],
    filter: { status: 0 }, selectInterfaces: ["ip"], selectHostGroups: ["name"],
  });
  const hostids = hosts.map((h) => h.hostid);
  if (!hostids.length) return { hosts, items: [], problems: [], triggerHost: {} };

  const [items, problems] = await Promise.all([
    zabbixCall(cfg, "item.get", {
      hostids, output: ["hostid", "key_", "lastvalue", "lastclock"], monitored: true,
      search: { key_: ITEM_PATTERNS }, searchByAny: true, searchWildcardsEnabled: true,
    }),
    zabbixCall(cfg, "problem.get", { hostids, output: ["eventid", "objectid", "name", "severity", "clock", "acknowledged"], selectTags: "extend" }),
  ]);
  const triggerIds = [...new Set(problems.map((p) => p.objectid))];
  const triggers = triggerIds.length
    ? await zabbixCall(cfg, "trigger.get", { triggerids: triggerIds, output: ["triggerid"], selectHosts: ["hostid"] })
    : [];
  const triggerHost = Object.fromEntries(triggers.map((t) => [t.triggerid, t.hosts?.[0]?.hostid]));
  return { hosts, items, problems, triggerHost };
}

// Switches dos grupos configurados, com a tabela MAC do item do template do HUB. Falha aqui não derruba o
// mapa: os computadores aparecem sem switch e a tela mostra o motivo.
async function fetchSwitches(cfg) {
  if (!cfg.switchGroups?.length) return { switches: [], items: [] };
  const groups = await zabbixCall(cfg, "hostgroup.get", { output: ["groupid"], filter: { name: cfg.switchGroups } });
  if (!groups.length) return { switches: [], items: [], error: `Grupo de switches não encontrado no Zabbix: ${cfg.switchGroups.join(", ")}` };
  const switches = await zabbixCall(cfg, "host.get", {
    groupids: groups.map((g) => g.groupid), output: ["hostid", "host", "name"], filter: { status: 0 },
    selectInterfaces: ["ip", "type", "available"],
  });
  if (!switches.length) return { switches, items: [] };
  const items = await zabbixCall(cfg, "item.get", {
    hostids: switches.map((s) => s.hostid), output: ["hostid", "key_", "lastvalue", "lastclock"], monitored: true, search: { key_: FDB_ITEM_KEY },
  });
  return { switches, items: newestPerHost(items.filter((it) => isFdbKey(it.key_))) };
}

const isFdbKey = (key) => key === FDB_ITEM_KEY || /^ssh\.run\[\s*"?hub\.switch\.fdb"?\s*[,\]]/.test(key ?? "");

// Switch com os dois itens (SNMP e SSH): vale o coletado por último que tenha conteúdo
export function newestPerHost(items) {
  const best = new Map();
  for (const it of items) {
    const cur = best.get(it.hostid);
    const score = (x) => (String(x.lastvalue ?? "").trim() ? Number(x.lastclock) || 0 : -1);
    if (!cur || score(it) > score(cur)) best.set(it.hostid, it);
  }
  return [...best.values()];
}

// SNMP = interface tipo 2; available 1 = respondendo, 2 = sem resposta (0 = ainda não testado)
export function mapSwitch(h, item) {
  const snmp = (h.interfaces ?? []).find((i) => String(i.type) === "2") ?? h.interfaces?.[0];
  const clock = Number(item?.lastclock) || 0;
  return {
    id: Number(h.hostid),
    hostname: h.host,
    name: h.name || h.host,
    ip: snmp?.ip ?? null,
    status: String(snmp?.available) === "2" ? "offline" : "online",
    // Sem o item do template não há como saber quem está ligado nele
    collectedAt: clock ? new Date(clock * 1000).toISOString() : null,
    fdb: clock ? fdbOf(item.lastvalue) : null,
    source: clock ? "zabbix" : null,
    webError: null,
  };
}

// Switch lido pelo site (utils/switchWeb.js): vale quando o Zabbix não trouxe tabela com MACs
export function applyWebTable(sw, snap) {
  if (!snap || sw.fdb?.length) return sw;
  const out = { ...sw, webError: snap.error ?? null };
  if (snap.text) Object.assign(out, { fdb: fdbOf(snap.text), collectedAt: snap.at, source: "web" });
  return out;
}

// Liga os computadores aos switches (host.switchPort) e devolve a lista de switches para a tela
export function attachSwitches(hosts, macsByHost, rawSwitches) {
  const located = locateHosts(
    hosts.map((h) => ({ id: h.id, macs: macsByHost.get(h.id) ?? [] })),
    rawSwitches.filter((s) => s.fdb).map((s) => ({ id: s.id, fdb: s.fdb })),
  );
  const byId = new Map(rawSwitches.map((s) => [s.id, s]));
  for (const h of hosts) {
    const at = located.get(h.id);
    h.switchPort = at ? { switchId: at.switchId, switchName: byId.get(at.switchId).name, port: at.port, vlan: at.vlan } : null;
    if (at) h.mac = at.mac;
  }
  return rawSwitches.map(({ fdb, ...s }) => ({
    ...s,
    macs: fdb?.length ?? 0,
    hosts: hosts.filter((h) => h.switchPort?.switchId === s.id).length,
  }));
}

export const LAST_SEEN_DAYS = 30;

// Computador fora da tabela agora (desligado, ou o switch não foi lido) fica na última porta em que foi visto,
// marcado com lastSeenAt, por até 30 dias e só se o switch ainda está no Zabbix
export function applyLastSeen(hosts, rows, switches, nowMs = Date.now()) {
  const byName = new Map(rows.map((r) => [r.hostname, r]));
  const swById = new Map(switches.map((s) => [s.id, s]));
  for (const h of hosts) {
    if (h.switchPort) continue;
    const r = byName.get(h.hostname.toUpperCase());
    const sw = r && swById.get(r.switchId);
    if (!sw || nowMs - new Date(r.seenAt).getTime() > LAST_SEEN_DAYS * 86400000) continue;
    h.switchPort = { switchId: sw.id, switchName: sw.name, port: r.port, vlan: r.vlan, lastSeenAt: new Date(r.seenAt).toISOString() };
    h.mac ??= r.mac;
  }
  for (const s of switches) s.hosts = hosts.filter((h) => h.switchPort?.switchId === s.id).length;
}

// Grava quem foi achado agora; só escreve o que mudou ou tem mais de 1 hora, para não regravar tudo a cada coleta
async function rememberSwitchPorts(hosts, switches) {
  const names = hosts.map((h) => h.hostname.toUpperCase());
  const rows = names.length ? await prisma.hostSwitchSeen.findMany({ where: { hostname: { in: names } } }) : [];
  const byName = new Map(rows.map((r) => [r.hostname, r]));
  const now = new Date();
  const writes = [];
  for (const h of hosts) {
    const at = h.switchPort;
    if (!at) continue;
    const name = h.hostname.toUpperCase();
    const r = byName.get(name);
    if (r && r.switchId === at.switchId && r.port === at.port && now - r.seenAt < 3600000) continue;
    const data = { switchId: at.switchId, port: at.port, vlan: at.vlan ?? null, mac: h.mac, seenAt: now };
    writes.push(prisma.hostSwitchSeen.upsert({ where: { hostname: name }, update: data, create: { hostname: name, ...data } }));
  }
  if (writes.length) await prisma.$transaction(writes);
  applyLastSeen(hosts, rows, switches);
}

// Tombo e setor do parqueamento, ligados pelo hostname; OS de manutenção aberta do ativo
async function hubContext(hostnames) {
  const assets = await prisma.asset.findMany({
    where: { hostname: { in: hostnames } },
    select: {
      id: true, hostname: true, tombo: true, setor: true,
      workOrderLinks: {
        where: { workOrder: { status: { in: ["ABERTA", "EM_ANDAMENTO"] } } },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          workOrder: {
            select: {
              id: true, osNumber: true, status: true, createdAt: true, problema: true,
              tipo: { select: { name: true } },
              tecnicos: { select: { user: { select: { name: true } } } },
            },
          },
        },
      },
    },
  });
  const byHost = new Map();
  for (const a of assets) {
    const key = a.hostname.toUpperCase();
    if (byHost.has(key)) continue;
    const os = a.workOrderLinks[0]?.workOrder;
    byHost.set(key, {
      asset: { id: a.id, tombo: a.tombo, setor: a.setor },
      maintenance: os ? {
        id: os.id, number: os.osNumber, tipo: os.tipo?.name ?? "OS", status: os.status, openedAt: os.createdAt.toISOString(),
        technician: os.tecnicos.map((t) => t.user.name).join(", ") || null, reason: os.problema || null,
      } : null,
    });
  }
  return byHost;
}

// No domínio o login do Windows é o CPF: casa com o cadastro do HUB sem mandar CPFs para o navegador
export async function hubUsersByLogin(logins) {
  const cpfs = [...new Set(logins.map(stripCpf).filter(isValidCpf))];
  if (!cpfs.length) return new Map();
  const users = await prisma.user.findMany({
    where: { cpf: { in: cpfs } },
    select: { id: true, name: true, cpf: true, active: true, department: { select: { name: true } } },
  });
  return new Map(users.map((u) => [u.cpf, { id: u.id, name: u.name, department: u.department?.name ?? null, active: u.active }]));
}

export async function buildHosts(cfg, now = Math.floor(Date.now() / 1000)) {
  const [{ hosts, items, problems, triggerHost }, sw] = await Promise.all([
    fetchHosts(cfg),
    fetchSwitches(cfg).catch((err) => ({ switches: [], items: [], error: err.message })),
  ]);
  const data = itemsByHost(items);
  const problemsByHost = {};
  for (const p of problems) {
    const hid = triggerHost[p.objectid];
    if (hid) (problemsByHost[hid] ??= []).push(p);
  }
  const [hub, deptIndex] = await Promise.all([hubContext(hosts.map((h) => h.host)), hubDepartmentIndex()]);

  const out = { hosts: [], alerts: {}, problems: {}, switches: [], switchError: sw.error ?? null };
  for (const h of hosts) {
    const ctx = hub.get(h.host.toUpperCase());
    const { host, alerts, problems: open } = mapHost(h, data[h.hostid], {
      now, groupNames: (h.hostgroups ?? []).map((g) => g.name), asset: ctx?.asset, maintenance: ctx?.maintenance, deptIndex,
      problems: problemsByHost[h.hostid],
    });
    out.hosts.push(host);
    if (alerts.length) out.alerts[host.id] = alerts;
    if (open.length) out.problems[host.id] = open;
  }
  const fdbItem = new Map(sw.items.map((it) => [it.hostid, it]));
  const macsByHost = new Map(hosts.map((h) => [Number(h.hostid), macsOf(data[h.hostid]?.mac?.value)]));
  out.switches = attachSwitches(out.hosts, macsByHost, sw.switches.map((s) => {
    const mapped = mapSwitch(s, fdbItem.get(s.hostid));
    return applyWebTable(mapped, mapped.ip ? switchWebSnapshot(mapped.ip) : null);
  }));
  if (out.switches.length) await rememberSwitchPorts(out.hosts, out.switches);
  const people = await hubUsersByLogin(out.hosts.map((h) => h.user).filter(Boolean));
  for (const h of out.hosts) h.hubUser = people.get(stripCpf(h.user)) ?? null;
  out.hosts.sort((a, b) => a.hostname.localeCompare(b.hostname));
  out.center = {
    name: "ORGAO",
    description: `${out.hosts.length} computadores monitorados pelo Zabbix`,
    network: commonNetwork(out.hosts.map((h) => h.ip)),
    gateway: null,
  };
  return out;
}

const cacheKey = (cfg) => `${cfg.url}|${cfg.groups.join(",")}|${cfg.switchGroups.join(",")}`;

// refresh ignora o cache, mas nunca chama o Zabbix duas vezes ao mesmo tempo
export async function getHosts({ refresh = false } = {}) {
  const cfg = await getZabbixConfig();
  requireZabbix(cfg);
  const key = cacheKey(cfg);
  const cur = hostsCache.get(key);
  if (cur?.pending) return cur.pending;
  // Tabela nova lida pelo site de um switch também renova (switchWeb.js)
  if (cur?.data && !refresh && cur.web === switchWebVersion() && Date.now() - cur.at < cfg.interval * 60000) return cur.data;

  const web = switchWebVersion();
  const pending = buildHosts(cfg)
    .then((built) => {
      const data = { ...built, syncedAt: new Date().toISOString(), intervalMin: cfg.interval, groups: cfg.groups };
      hostsCache.set(key, { at: Date.now(), web, data });
      return data;
    })
    .catch((err) => {
      hostsCache.set(key, { ...cur, pending: null });
      throw err;
    });
  hostsCache.set(key, { ...cur, pending });
  return pending;
}

export const clearHostsCache = () => hostsCache.clear();
