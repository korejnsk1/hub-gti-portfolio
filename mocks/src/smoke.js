// Faz as mesmas chamadas que o backend do HUB faz (backend/src/utils/zabbix.js › fetchHosts e o
// "Testar conexão") e confere o formato das respostas. Uso: npm run smoke  (MOCK_URL para outro endereço)

const URL_ = process.env.MOCK_URL || `http://localhost:${process.env.PORT || 8080}/api_jsonrpc.php`;
const TOKEN = process.env.ZABBIX_MOCK_TOKEN || "hubgti-mock-token";

// Cópia de ITEM_PATTERNS do backend
const ITEM_PATTERNS = [
  "agent.ping", "agent.version", "system.uname", "system.uptime", "vm.memory.size[total]",
  "vfs.fs.dependent.size[C:,total]", "vfs.fs.dependent.size[C:,used]",
  "*from Win32_Processor*", "*from Win32_ComputerSystem*", "*from Win32_BIOS*", "*ChassisTypes*",
  "*Win32_NetworkAdapterConfiguration*", "*from Win32_DiskDrive*",
];

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "ok  " : "FALHOU"} ${label}`);
  if (!ok) failures++;
};

async function rpc(method, params = {}, token = TOKEN) {
  const headers = { "Content-Type": "application/json-rpc" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(URL_, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", method, params, id: 1 }) });
  return res.json();
}

const version = await rpc("apiinfo.version", {}, null);
check(version.result === "7.0.5", `apiinfo.version sem token → ${version.result}`);
check(!!(await rpc("apiinfo.version")).error, "apiinfo.version com token é recusado (como no 7.x)");
const bad = await rpc("host.get", {}, "token-errado");
check(bad.error?.code === -32602 && bad.error?.data === "Not authorized.", "token errado → Not authorized.");
check((await rpc("host.nada")).error?.code === -32601, "método desconhecido → -32601");

const test = (await rpc("hostgroup.get", { output: ["name"], filter: { name: ["PCs", "Servidores", "Inexistente"] }, selectHosts: "count" })).result;
check(test.length === 2 && test.every((g) => typeof g.hosts === "string"), `Testar conexão: ${test.map((g) => `${g.name}=${g.hosts}`).join(", ")}`);

const groups = (await rpc("hostgroup.get", { output: ["groupid", "name"], filter: { name: ["PCs", "Servidores"] } })).result;
const hosts = (await rpc("host.get", {
  groupids: groups.map((g) => g.groupid), output: ["hostid", "host", "name", "status"],
  filter: { status: 0 }, selectInterfaces: ["ip"], selectHostGroups: ["name"],
})).result;
check(hosts.length > 20, `host.get: ${hosts.length} hosts ativos`);
check(hosts.every((h) => h.status === "0"), "host.get: o host desativado no Zabbix ficou de fora");
check(hosts.every((h) => h.interfaces?.[0]?.ip && h.hostgroups?.[0]?.name), "host.get: interfaces e hostgroups preenchidos");

const hostids = hosts.map((h) => h.hostid);
const items = (await rpc("item.get", {
  hostids, output: ["hostid", "key_", "lastvalue", "lastclock"], monitored: true,
  search: { key_: ITEM_PATTERNS }, searchByAny: true, searchWildcardsEnabled: true,
})).result;
check(!items.some((i) => /^proc\.num|^system\.cpu\.util|service\.discovery/.test(i.key_)), "item.get: itens fora dos padrões não vieram");
check(items.every((i) => typeof i.lastvalue === "string" && typeof i.lastclock === "string"), "item.get: valores e horários como string");
const perHost = items.filter((i) => i.hostid === hostids[0]).length;
check(perHost === 16, `item.get: ${perHost} itens por host (esperado 16)`);
check(items.some((i) => /select MACAddress/.test(i.key_) && /MACAddress/.test(i.lastvalue)), "item.get: MAC das placas (template HUB - Windows MAC)");

// fetchSwitches: grupo Switches, interface SNMP e o item da tabela MAC
const swGroups = (await rpc("hostgroup.get", { output: ["groupid"], filter: { name: ["Switches"] } })).result;
const sws = (await rpc("host.get", { groupids: swGroups.map((g) => g.groupid), output: ["hostid", "host", "name"], filter: { status: 0 }, selectInterfaces: ["ip", "type", "available"] })).result;
check(sws.length === 5 && sws.every((s) => s.interfaces[0].type === "2"), `switches: ${sws.map((s) => s.host).join(", ")}`);
check(!sws.some((s) => hostids.includes(s.hostid)), "switches não aparecem entre os computadores");
const fdb = (await rpc("item.get", { hostids: sws.map((s) => s.hostid), output: ["hostid", "key_", "lastvalue", "lastclock"], monitored: true, search: { key_: "hub.switch.fdb" } })).result;
const snmpFdb = fdb.filter((i) => i.key_ === "hub.switch.fdb");
const sshFdb = fdb.filter((i) => i.key_.startsWith("ssh.run[hub.switch.fdb"));
check(snmpFdb.length === 3 && snmpFdb.every((i) => /^\.1\.3\.6\.1\.2\.1\.17\.7\.1\.2\.2\.1\.2\./m.test(i.lastvalue)), `tabela MAC por SNMP em ${snmpFdb.length} switches`);
check(sshFdb.length === 1 && /DYNAMIC\s+GigabitEthernet \d/.test(sshFdb[0].lastvalue), "tabela MAC por SSH no switch do térreo (o do PAC Leste está sem o template)");

const now = Math.floor(Date.now() / 1000);
const [server] = (await rpc("host.get", {
  filter: { host: ["SRV-COOLIFY"] }, output: ["hostid", "host"], selectInterfaces: ["available"],
})).result;
check(server?.interfaces[0].available === "1" && !hostids.includes(server.hostid), "Servidor disponível fora dos grupos do mapa");
const serverItems = (await rpc("item.get", {
  hostids: [server.hostid], monitored: true, filter: { status: 0, state: 0 },
  output: ["itemid", "key_", "name", "lastvalue", "lastclock", "units", "value_type", "state"],
})).result;
const cpu = serverItems.find(it => it.key_ === "system.cpu.util");
check(["vfs.fs.dependent.size", "smart.disk.temperature", "docker.container_info.state.running", "net.if.in"]
  .every(key => serverItems.some(it => it.key_.startsWith(key))), "Linux, SMART, Docker e rede do servidor");
const series = (await rpc("history.get", {
  itemids: [cpu.itemid], history: Number(cpu.value_type), time_from: now - 86400, sortfield: "clock", sortorder: "DESC", limit: 3000,
})).result;
check(series.length > 288 && Number(series[0].clock) > Number(series[1].clock) && Number(series[0].value) > 0, "history.get com valores por minuto");
const hourly = (await rpc("trend.get", { itemids: [cpu.itemid], time_from: now - 7 * 86400, output: ["clock", "value_avg"] })).result;
check(hourly.length === 168 && hourly.every(row => Number(row.value_avg) > 0), "trend.get com sete dias de médias horárias");

const pings = items.filter((i) => i.key_ === "agent.ping");
const online = pings.filter((i) => now - Number(i.lastclock) < 600).length;
check(online > 0 && online < pings.length, `agent.ping: ${online} online, ${pings.length - online} offline`);

const problems = (await rpc("problem.get", { hostids, output: ["eventid", "objectid", "name", "severity", "clock"], selectTags: "extend" })).result;
const security = problems.filter((p) => p.tags.some((t) => t.tag === "scope" && t.value === "security"));
check(security.length >= 5, `problem.get: ${problems.length} problemas, ${security.length} de segurança`);
check(security.every((p) => p.tags.some((t) => t.tag === "mitre_tactic") && p.tags.some((t) => t.tag === "mitre_technique")), "segurança com tags do MITRE");
check(problems.every((p) => / em \S+$/.test(p.name)), "nomes terminam em \"em <HOSTNAME>\"");

const triggers = (await rpc("trigger.get", { triggerids: [...new Set(problems.map((p) => p.objectid))], output: ["triggerid"], selectHosts: ["hostid"] })).result;
check(triggers.length === problems.length && triggers.every((t) => hostids.includes(t.hosts?.[0]?.hostid)), "trigger.get: cada problema aponta para um host");

const users = items.filter((i) => /UserName from Win32_ComputerSystem/i.test(i.key_) && i.lastvalue);
check(users.length > 10 && users.some((u) => /^ORGAO\\\d{11}$/.test(u.lastvalue)), `logins do Windows: ${users.length} (ex.: ${users[0]?.lastvalue})`);

console.log(failures ? `\n${failures} verificação(ões) falharam` : "\nTudo certo");
process.exit(failures ? 1 : 0);
