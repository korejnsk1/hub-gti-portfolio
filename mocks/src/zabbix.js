import { GROUPS as FLEET_GROUPS, PRESETS, addProblem, findHost, getState, itemsOf, resolveProblem, setOnline } from "./fleet.js";
import { SERVER, SERVER_GROUP, SERVER_PROBLEM, serverItems, serverSeries } from "./server.js";
import { nowSec, searchMatcher } from "./util.js";
import { SWITCH_GROUP, switchItems } from "./switches.js";

export const VERSION = "7.0.5";

class RpcError extends Error {
  constructor(code, message, data) {
    super(message);
    this.code = code;
    this.data = data;
  }
}
const notAuthorized = () => new RpcError(-32602, "Invalid params.", "Not authorized.");

// output: "extend" (tudo), lista de campos ou ausente (só o id, como no Zabbix)
function pickOutput(obj, output, idField) {
  if (output === "extend") return { ...obj };
  const fields = Array.isArray(output) ? output : [idField];
  return Object.fromEntries(fields.filter((f) => f in obj).map((f) => [f, obj[f]]));
}

const asList = (v) => (v === undefined || v === null ? null : (Array.isArray(v) ? v : [v]).map(String));

// filter: igualdade exata em cada campo (valor ou lista de valores aceitos)
function passesFilter(obj, filter) {
  if (!filter) return true;
  return Object.entries(filter).every(([field, wanted]) => {
    const list = asList(wanted);
    return !list || list.includes(String(obj[field]));
  });
}

// search: { campo: padrão | [padrões] }; searchByAny = basta um casar; sem ele, todos precisam casar
function passesSearch(obj, params) {
  const search = params.search;
  if (!search) return true;
  const any = params.searchByAny === true;
  const checks = Object.entries(search).flatMap(([field, patterns]) =>
    (Array.isArray(patterns) ? patterns : [patterns]).map((p) => searchMatcher(p, params.searchWildcardsEnabled === true)(obj[field])));
  return any ? checks.some(Boolean) : checks.every(Boolean);
}

function finish(rows, params) {
  if (params.countOutput) return String(rows.length);
  const limit = Number(params.limit);
  return limit > 0 ? rows.slice(0, limit) : rows;
}

const GROUPS = [...FLEET_GROUPS, SERVER_GROUP];
const visibleHosts = () => [...getState().hosts, ...getState().switches, SERVER];
const visibleProblems = () => [...getState().problems, SERVER_PROBLEM];
const isSwitch = (h) => h.groupid === SWITCH_GROUP.groupid;
const hostGroupIds = (h) => [h.groupid];

const METHODS = {
  "hostgroup.get"(params) {
    const ids = asList(params.groupids);
    const rows = GROUPS
      .filter((g) => !ids || ids.includes(g.groupid))
      .filter((g) => passesFilter(g, params.filter) && passesSearch(g, params))
      .map((g) => {
        const out = pickOutput({ ...g, flags: "0", uuid: `mock-${g.groupid}` }, params.output, "groupid");
        const members = visibleHosts().filter((h) => hostGroupIds(h).includes(g.groupid));
        if (params.selectHosts === "count") out.hosts = String(members.length);
        else if (params.selectHosts) out.hosts = members.map((h) => pickOutput(h, params.selectHosts, "hostid"));
        return out;
      });
    return finish(rows, params);
  },

  "host.get"(params) {
    const groupIds = asList(params.groupids);
    const hostIds = asList(params.hostids);
    const rows = visibleHosts()
      .filter((h) => !groupIds || hostGroupIds(h).some((g) => groupIds.includes(g)))
      .filter((h) => !hostIds || hostIds.includes(h.hostid))
      .filter((h) => !params.monitored_hosts || h.status === "0")
      .filter((h) => passesFilter(h, params.filter) && passesSearch(h, params))
      .map((h) => {
        const out = pickOutput({ hostid: h.hostid, host: h.host, name: h.name, status: h.status, description: "" }, params.output, "hostid");
        if (params.selectInterfaces) {
          // Switch: interface SNMP (tipo 2), available 2 = sem resposta
          const iface = isSwitch(h)
            ? { interfaceid: String(Number(h.hostid) + 5000), hostid: h.hostid, main: "1", type: "2", useip: "1", ip: h.ip, dns: "", port: "161", available: h.snmpAvailable }
            : { interfaceid: String(Number(h.hostid) + 5000), hostid: h.hostid, main: "1", type: "1", useip: "1", ip: h.ip, dns: "", port: "10050", available: "1" };
          out.interfaces = [pickOutput(iface, params.selectInterfaces, "interfaceid")];
        }
        const groups = GROUPS.filter((g) => hostGroupIds(h).includes(g.groupid));
        if (params.selectHostGroups) out.hostgroups = groups.map((g) => pickOutput(g, params.selectHostGroups, "groupid"));
        // Nome antigo (6.x), removido no 7.0: quem ainda pede recebe erro, como no Zabbix de verdade
        if (params.selectGroups) throw new RpcError(-32602, "Invalid params.", 'Invalid parameter "/": unexpected parameter "selectGroups".');
        return out;
      });
    return finish(rows, params);
  },

  "item.get"(params) {
    const hostIds = asList(params.hostids);
    const now = nowSec();
    const rows = visibleHosts()
      .filter((h) => !hostIds || hostIds.includes(h.hostid))
      .filter((h) => !params.monitored || h.status === "0")
      .flatMap((h) => {
        if (h === SERVER) return serverItems(now);
        return isSwitch(h) ? switchItems(h, now) : itemsOf(h, now);
      })
      .filter((it) => passesFilter(it, params.filter) && passesSearch(it, params))
      .map((it) => pickOutput(it, params.output, "itemid"));
    return finish(rows, params);
  },

  "history.get"(params) {
    return finish(serverSeries(params, asList(params.itemids), false), params);
  },

  "trend.get"(params) {
    return finish(serverSeries(params, asList(params.itemids), true), params);
  },

  "problem.get"(params) {
    const hostIds = asList(params.hostids);
    const severities = asList(params.severities);
    const rows = visibleProblems()
      .filter((p) => !severities || severities.includes(p.severity))
      .filter((p) => !hostIds || hostIds.includes(p.hostid))
      .filter((p) => passesFilter(p, params.filter))
      .map((p) => {
        const base = {
          eventid: p.eventid, source: "0", object: "0", objectid: p.objectid, clock: p.clock, ns: "0",
          r_eventid: "0", r_clock: "0", r_ns: "0", correlationid: "0", userid: "0",
          name: p.name, acknowledged: "0", severity: p.severity, suppressed: "0", opdata: "", cause_eventid: "0",
        };
        const out = pickOutput(base, params.output, "eventid");
        if (params.selectTags) out.tags = p.tags.map((t) => ({ ...t }));
        return out;
      });
    return finish(rows, params);
  },

  "trigger.get"(params) {
    const ids = asList(params.triggerids);
    const rows = visibleProblems()
      .filter((p) => !ids || ids.includes(p.objectid))
      .map((p) => {
        const out = pickOutput({ triggerid: p.objectid, description: p.name, priority: p.severity, value: "1", status: "0" }, params.output, "triggerid");
        if (params.selectHosts) out.hosts = [pickOutput({ hostid: p.hostid, host: findHostById(p.hostid)?.host ?? "", name: findHostById(p.hostid)?.name ?? "" }, params.selectHosts, "hostid")];
        return out;
      });
    return finish(rows, params);
  },
};

const findHostById = (hostid) => visibleHosts().find((h) => h.hostid === hostid);

function callRpc(body, headers) {
  const { method, params = {}, id = null } = body ?? {};
  const reply = (payload) => ({ jsonrpc: "2.0", ...payload, id });
  try {
    if (body?.jsonrpc !== "2.0" || typeof method !== "string") throw new RpcError(-32600, "Invalid request.", "Invalid JSON-RPC request.");
    const bearer = /^Bearer\s+(.+)$/i.exec(headers.authorization ?? "")?.[1]?.trim();
    const token = bearer ?? (typeof body.auth === "string" ? body.auth : null);

    if (method === "apiinfo.version") {
      if (token) throw new RpcError(-32602, "Invalid params.", 'The "apiinfo.version" method must be called without the "auth" parameter.');
      return reply({ result: VERSION });
    }
    if (!token || token !== (process.env.ZABBIX_MOCK_TOKEN || "hubgti-mock-token")) throw notAuthorized();

    const [api] = method.split(".");
    const handler = METHODS[method];
    if (!handler) {
      const knownApi = Object.keys(METHODS).some((m) => m.startsWith(`${api}.`));
      throw new RpcError(-32601, "Method not found.", knownApi ? `Incorrect method "${method}".` : `Incorrect API "${api}".`);
    }
    return reply({ result: handler(params) });
  } catch (err) {
    if (err instanceof RpcError) return reply({ error: { code: err.code, message: err.message, data: err.data } });
    console.error("[mock] erro interno:", err);
    return reply({ error: { code: -32500, message: "Application error.", data: err.message } });
  }
}

// ── Controle do simulador (para testar mudanças ao vivo) ────────────────────────────────────────────

function summary() {
  const s = getState();
  return {
    version: VERSION,
    people: s.peopleSource,
    groups: GROUPS.map((g) => ({ ...g, hosts: visibleHosts().filter((h) => h.groupid === g.groupid).length })),
    switches: s.switches.map((w) => ({ hostid: w.hostid, hostname: w.host, name: w.name, ip: w.ip, snmp: w.snmpAvailable === "1", macs: w.fdb.length })),
    presets: Object.keys(PRESETS),
    hosts: s.hosts.map((h) => ({
      hostid: h.hostid,
      hostname: h.host,
      group: GROUPS.find((g) => g.groupid === h.groupid)?.name,
      disabledInZabbix: h.status === "1",
      online: !h.offlineSince,
      ip: h.ip,
      login: h.login,
      person: h.person?.name ?? null,
      problems: s.problems.filter((p) => p.hostid === h.hostid).map((p) => ({ eventid: p.eventid, preset: p.preset, severity: Number(p.severity), name: p.name })),
    })),
  };
}

async function control(method, path, body, reload) {
  if (method === "GET" && path === "/mock") return [200, summary()];
  if (method === "POST" && path === "/mock/reset") {
    await reload();
    return [200, summary()];
  }
  let m = /^\/mock\/hosts\/([^/]+)\/(online|offline)$/.exec(path);
  if (method === "POST" && m) {
    const h = setOnline(decodeURIComponent(m[1]), m[2] === "online");
    return h ? [200, { hostname: h.host, online: !h.offlineSince }] : [404, { error: "Host não encontrado" }];
  }
  m = /^\/mock\/hosts\/([^/]+)\/problems$/.exec(path);
  if (method === "POST" && m) {
    if (!findHost(decodeURIComponent(m[1]))) return [404, { error: "Host não encontrado" }];
    if (!PRESETS[body?.preset]) return [400, { error: "preset inválido", presets: Object.keys(PRESETS) }];
    return [201, addProblem(decodeURIComponent(m[1]), body.preset)];
  }
  m = /^\/mock\/problems\/(\d+)$/.exec(path);
  if (method === "DELETE" && m) {
    const p = resolveProblem(m[1]);
    return p ? [200, { resolved: p.eventid, name: p.name }] : [404, { error: "Problema não encontrado" }];
  }
  return null;
}

// ── HTTP ─────────────────────────────────────────────────────────────────────────────────────────

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1e6) req.destroy();
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

const send = (res, status, payload, type = "application/json; charset=utf-8") => {
  res.writeHead(status, { "Content-Type": type });
  res.end(typeof payload === "string" ? payload : JSON.stringify(payload, null, 2));
};

export function createHandler({ reload }) {
  return async (req, res) => {
    const path = new URL(req.url, "http://mock").pathname.replace(/\/+$/, "") || "/";
    try {
      if (path === "/api_jsonrpc.php") {
        if (req.method !== "POST") return send(res, 405, "Método não permitido: use POST", "text/plain; charset=utf-8");
        // O Zabbix recusa com 412 o que não vier como JSON
        if (!/application\/json(-rpc)?/i.test(req.headers["content-type"] ?? "")) return send(res, 412, "Precondition Failed", "text/plain");
        const raw = await readBody(req);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          return send(res, 200, { jsonrpc: "2.0", error: { code: -32700, message: "Parse error.", data: "Invalid JSON. An error occurred on the server while parsing the JSON text." }, id: null });
        }
        return send(res, 200, callRpc(body, req.headers));
      }
      if (path === "/") return send(res, 200, { ok: true, api: "/api_jsonrpc.php", control: "/mock", version: VERSION });
      const raw = req.method === "POST" ? await readBody(req) : "";
      let body = null;
      if (raw) {
        try { body = JSON.parse(raw); } catch { return send(res, 400, { error: "JSON inválido" }); }
      }
      const out = await control(req.method, path, body, reload);
      if (out) return send(res, out[0], out[1]);
      return send(res, 404, { error: "Rota não encontrada" });
    } catch (err) {
      console.error("[mock]", err);
      return send(res, 500, { error: err.message });
    }
  };
}

