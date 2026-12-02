// Em que switch e porta cada computador está, pela tabela MAC (FDB) que o switch aprende. O Zabbix coleta
// a tabela por SNMP num item de texto (walk[] do template "HUB - Switch MAC table by SNMP", em
// docs/zabbix/) e o MAC do computador pelo agente do Windows. Funções puras, testadas em tests/switchMap.test.js.

export const FDB_ITEM_KEY = "hub.switch.fdb";

// A porta que liga um switch a outro aprende os MACs de tudo o que está atrás dela. Computador visto só
// em portas assim está num switch que o Zabbix não lê: fica sem switch, em vez de cair no switch errado.
export const UPLINK_MIN_MACS = 20;

const OID = {
  qFdbPort: "1.3.6.1.2.1.17.7.1.2.2.1.2.", // dot1qTpFdbPort.<fdbId (VLAN)>.<MAC em 6 números>
  fdbPort: "1.3.6.1.2.1.17.4.3.1.2.", // dot1dTpFdbPort.<MAC em 6 números>
  portIfIndex: "1.3.6.1.2.1.17.1.4.1.2.", // dot1dBasePortIfIndex.<porta da bridge> = ifIndex
  ifName: "1.3.6.1.2.1.31.1.1.1.1.", // ifName.<ifIndex> = "Gi1/0/12"
};

export function normMac(s) {
  const hex = String(s ?? "").replace(/[^0-9a-f]/gi, "");
  if (hex.length !== 12 || /^0+$/.test(hex) || /^f+$/i.test(hex)) return null;
  return hex.toUpperCase().match(/../g).join(":");
}

// Todos os MACs que aparecem num texto (o item WMI devolve JSON ou lista, conforme o template)
export function macsOf(text) {
  const found = String(text ?? "").match(/\b[0-9a-f]{2}(?:[:-][0-9a-f]{2}){5}\b/gi) ?? [];
  return [...new Set(found.map(normMac).filter(Boolean))];
}

// Linhas do walk[] do Zabbix: ".1.3.6.1.2.1.31.1.1.1.1.10101 = STRING: "Gi1/0/1""
export function parseWalk(text) {
  const out = [];
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const m = /^\s*\.?((?:iso|\d+)(?:\.\d+)+)\s*=\s*(?:[A-Za-z][\w-]*:\s*)?(.*?)\s*$/.exec(line);
    if (!m) continue;
    out.push({ oid: m[1].replace(/^iso\./, "1."), value: m[2].replace(/^"(.*)"$/, "$1") });
  }
  return out;
}

const macFromOid = (parts) => (parts.length === 6 && parts.every((n) => n >= 0 && n <= 255)
  ? normMac(parts.map((n) => n.toString(16).padStart(2, "0")).join(""))
  : null);

// Tabela MAC de um switch: [{ mac, port (nome da interface), vlan }]. Q-BRIDGE (com VLAN) quando o switch
// tem; senão a BRIDGE-MIB antiga. Porta 0 é o próprio switch e fica de fora.
export function fdbOf(text) {
  const rows = parseWalk(text);
  const ifIndexOf = new Map();
  const ifName = new Map();
  const q = [];
  const plain = [];
  for (const { oid, value } of rows) {
    const num = (prefix) => oid.slice(prefix.length).split(".").map(Number);
    if (oid.startsWith(OID.qFdbPort)) {
      const parts = num(OID.qFdbPort);
      const mac = macFromOid(parts.slice(-6));
      if (mac && parts.length === 7) q.push({ mac, bridgePort: Number(value), vlan: parts[0] || null });
    } else if (oid.startsWith(OID.fdbPort)) {
      const mac = macFromOid(num(OID.fdbPort));
      if (mac) plain.push({ mac, bridgePort: Number(value), vlan: null });
    } else if (oid.startsWith(OID.portIfIndex)) {
      ifIndexOf.set(Number(oid.slice(OID.portIfIndex.length)), Number(value));
    } else if (oid.startsWith(OID.ifName)) {
      ifName.set(Number(oid.slice(OID.ifName.length)), value);
    }
  }
  const seen = new Set();
  const out = [];
  for (const e of q.length ? q : plain) {
    if (!(e.bridgePort > 0)) continue;
    const ifIndex = ifIndexOf.get(e.bridgePort) ?? e.bridgePort;
    const port = ifName.get(ifIndex) || `Porta ${e.bridgePort}`;
    const key = `${e.mac}|${port}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ mac: e.mac, port, vlan: e.vlan });
  }
  return out;
}

// hosts: [{ id, macs }]; switches: [{ id, fdb }] → Map(id do host → { switchId, port, vlan, mac }).
// O computador fica na porta que vê menos MACs (a porta de acesso dele, não a ligação entre switches).
export function locateHosts(hosts, switches) {
  const where = new Map();
  for (const sw of switches) {
    const perPort = new Map();
    for (const e of sw.fdb) perPort.set(e.port, (perPort.get(e.port) ?? 0) + 1);
    for (const e of sw.fdb) {
      const list = where.get(e.mac) ?? [];
      list.push({ switchId: sw.id, port: e.port, vlan: e.vlan, macs: perPort.get(e.port) });
      where.set(e.mac, list);
    }
  }
  const out = new Map();
  for (const h of hosts) {
    let best = null;
    for (const mac of h.macs ?? []) {
      for (const c of where.get(mac) ?? []) {
        if (c.macs >= UPLINK_MIN_MACS) continue;
        if (!best || c.macs < best.macs) best = { ...c, mac };
      }
    }
    if (best) out.set(h.id, { switchId: best.switchId, port: best.port, vlan: best.vlan, mac: best.mac });
  }
  return out;
}
