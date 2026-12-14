import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { createAuditLog } from "./auditController.js";
import { clientIp } from "../utils/clientIp.js";
import { hostsDisabled as disabled, hostsEnabled } from "../utils/hostsModule.js";
import { getServerMonitor, probeServer, SERVER_RANGES } from "../utils/serverMonitor.js";
import { ZABBIX_INTERVALS, ZabbixError, getHosts, getZabbixConfig, saveZabbixConfig, zabbixCall } from "../utils/zabbix.js";
import { applyAutoGroups, listGroups, normHost, setGroupMembers } from "../utils/hostGroups.js";
import { listNetworks, normalizeCidr, withNetworks } from "../utils/hostNetworks.js";
import { fdbOf } from "../utils/switchMap.js";
import {
  IPV4, SWITCH_WEB_COMMAND, SWITCH_WEB_INTERVAL_MIN, SwitchWebError, collectSwitchWeb, fetchMacTable, getSwitchWebConfig, saveSwitchWebConfig,
  switchWebSnapshot,
} from "../utils/switchWeb.js";

const MIN_REFRESH_MS = 30000;
function refreshGuard() {
  let lastForced = 0;
  return value => {
    const now = Date.now();
    if (value !== "1" || now - lastForced < MIN_REFRESH_MS) return false;
    lastForced = now;
    return true;
  };
}
const refreshHosts = refreshGuard();
const refreshServer = refreshGuard();

function zabbixFailure(res, err, where) {
  if (err instanceof ZabbixError) return res.status(err.status).json({ error: err.message, code: err.status === 409 ? "ZABBIX_NOT_READY" : "ZABBIX_ERROR" });
  console.error(`[zabbix] ${where}:`, err.message);
  return res.status(500).json({ error: "Erro ao consultar o Zabbix" });
}

const serverQuery = z.object({
  range: z.enum(SERVER_RANGES).default(SERVER_RANGES[0]),
  refresh: z.enum(["0", "1"]).optional(),
});

export async function monitoringServer(req, res) {
  if (!(await hostsEnabled())) return disabled(res);
  const parsed = serverQuery.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: "Período ou atualização inválida" });
  try {
    const cfg = await getZabbixConfig();
    if (!cfg.serverHost) return res.status(409).json({ code: "SERVER_NOT_CONFIGURED", error: "Configure o servidor em Sistema › Zabbix / AD" });
    const data = await getServerMonitor(cfg, parsed.data.range, refreshServer(parsed.data.refresh));
    if (!data) return res.status(404).json({ code: "SERVER_HOST_NOT_FOUND", error: "Servidor não encontrado no Zabbix" });
    return res.json(data);
  } catch (err) {
    return zabbixFailure(res, err, "servidor");
  }
}

// GET /hosts?refresh=1 — computadores do Zabbix no formato da tela Hosts, com os grupos do banco
// (os grupos não passam pelo cache do Zabbix: mudança de um ADMIN aparece na hora para os outros)
export async function listHosts(req, res) {
  if (!(await hostsEnabled())) return disabled(res);
  const refresh = refreshHosts(req.query.refresh);
  try {
    const [data, groups, networks, cfg] = await Promise.all([getHosts({ refresh }), listGroups(), listNetworks(), getZabbixConfig()]);
    // O cache do Zabbix é o mesmo para todos; o que cada pessoa já viu vem do banco a cada pedido
    const openIds = Object.values(data.problems ?? {}).flat().map((p) => p.eventId);
    const seen = openIds.length
      ? (await prisma.hostProblemView.findMany({ where: { userId: req.user.id, eventId: { in: openIds } }, select: { eventId: true } })).map((v) => v.eventId)
      : [];
    res.json({ ...data, hosts: withNetworks(data.hosts, networks), groups, networks, notify: cfg.notify, seen });
  } catch (err) {
    zabbixFailure(res, err, "hosts");
  }
}

// POST /hosts/problems/seen { eventIds } — quem abriu o computador viu os problemas: para de piscar para ela
export async function markProblemsSeen(req, res) {
  if (!(await hostsEnabled())) return disabled(res);
  const parsed = z.object({ eventIds: z.array(z.string().trim().regex(/^\d{1,24}$/)).min(1).max(500) }).safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: "Lista de problemas inválida" });
  const eventIds = [...new Set(parsed.data.eventIds)];
  await prisma.hostProblemView.createMany({ data: eventIds.map((eventId) => ({ userId: req.user.id, eventId })), skipDuplicates: true });
  // Problema resolvido some da tela; o registro de visto dele não serve para mais nada depois de um tempo
  await prisma.hostProblemView.deleteMany({ where: { userId: req.user.id, viewedAt: { lt: new Date(Date.now() - 90 * 86400000) } } });
  res.json({ ok: true, seen: eventIds });
}

// ── Grupos do mapa ───────────────────────────────────────────────────────────────────────────────

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida");
const hostnames = z.array(z.string().trim().min(1).max(100)).max(5000);
const groupSchema = z.object({ name: z.string().trim().min(2, "Nome muito curto").max(60), color, hostnames: hostnames.default([]) });
const groupPatch = groupSchema.partial();

const audit = (req, details, targetId) => createAuditLog(prisma, {
  actorId: req.user.id, actorName: req.user.name, action: "HOST_GROUPS", targetType: "HostGroup", targetId, ip: clientIp(req), details,
});
const duplicateName = (err) => err?.code === "P2002";

// POST /hosts/groups
export async function createHostGroup(req, res) {
  if (!(await hostsEnabled())) return disabled(res);
  const parsed = groupSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  try {
    await prisma.$transaction(async (tx) => {
      const g = await tx.hostGroup.create({ data: { name: parsed.data.name, color: parsed.data.color } });
      await setGroupMembers(tx, g.id, parsed.data.hostnames);
    });
  } catch (err) {
    if (duplicateName(err)) return res.status(409).json({ error: "Já existe um grupo com esse nome" });
    throw err;
  }
  res.status(201).json({ groups: await listGroups() });
}

// PATCH /hosts/groups/:id — hostnames, quando vem, é a lista completa do grupo
export async function updateHostGroup(req, res) {
  if (!(await hostsEnabled())) return disabled(res);
  const id = Number(req.params.id);
  const parsed = groupPatch.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  if (!(await prisma.hostGroup.findUnique({ where: { id } }))) return res.status(404).json({ error: "Grupo não encontrado" });
  const { hostnames: list, ...data } = parsed.data;
  try {
    await prisma.$transaction(async (tx) => {
      if (Object.keys(data).length) await tx.hostGroup.update({ where: { id }, data });
      if (list) await setGroupMembers(tx, id, list);
    });
  } catch (err) {
    if (duplicateName(err)) return res.status(409).json({ error: "Já existe um grupo com esse nome" });
    throw err;
  }
  res.json({ groups: await listGroups() });
}

// DELETE /hosts/groups/:id — os computadores ficam sem grupo
export async function deleteHostGroup(req, res) {
  if (!(await hostsEnabled())) return disabled(res);
  const id = Number(req.params.id);
  const g = await prisma.hostGroup.findUnique({ where: { id }, include: { _count: { select: { members: true } } } });
  if (!g) return res.status(404).json({ error: "Grupo não encontrado" });
  await prisma.hostGroup.delete({ where: { id } });
  await audit(req, `Grupo de hosts excluído: ${g.name} (${g._count.members} computadores)`, id);
  res.json({ groups: await listGroups() });
}

// PUT /hosts/members/:hostname { groupId | null } — muda um computador de grupo
export async function setHostGroup(req, res) {
  if (!(await hostsEnabled())) return disabled(res);
  const hostname = normHost(req.params.hostname);
  const groupId = req.body?.groupId == null ? null : Number(req.body.groupId);
  if (!hostname) return res.status(400).json({ error: "Hostname inválido" });
  if (groupId != null && !(await prisma.hostGroup.findUnique({ where: { id: groupId } }))) return res.status(404).json({ error: "Grupo não encontrado" });
  await prisma.$transaction(async (tx) => {
    await tx.hostGroupMember.deleteMany({ where: { hostname } });
    if (groupId != null) await tx.hostGroupMember.create({ data: { hostname, groupId } });
  });
  res.json({ groups: await listGroups() });
}

// POST /hosts/groups/auto — agrupa pelo prefixo do hostname os computadores do Zabbix que estão sem grupo
export async function autoGroupHosts(req, res) {
  if (!(await hostsEnabled())) return disabled(res);
  let data;
  try {
    data = await getHosts();
  } catch (err) {
    return zabbixFailure(res, err, "agrupar");
  }
  const result = await applyAutoGroups(data.hosts.map((h) => h.hostname));
  if (result.assigned) await audit(req, `Agrupamento pelo nome: ${result.assigned} computadores, ${result.created} grupos novos${result.moved ? `, ${result.moved} da sede trocados de grupo, ${result.removed} grupos vazios apagados` : ""}`);
  res.json({ ...result, groups: await listGroups() });
}

const urlSchema = z.string().trim().max(300).refine((v) => v === "" || /^https?:\/\/[^\s]+$/i.test(v), "URL inválida: use http(s)://servidor/api_jsonrpc.php");
const settingsSchema = z.object({
  serverHost: z.string().trim().max(128, "O nome do servidor deve ter até 128 caracteres"),
  url: urlSchema,
  token: z.string().trim().max(200),
  groups: z.array(z.string().trim().min(1).max(100)).min(1, "Informe pelo menos um grupo de hosts").max(20),
  interval: z.coerce.number().refine((v) => ZABBIX_INTERVALS.includes(v), "Intervalo inválido"),
  // Vazio = não ler switches
  switchGroups: z.array(z.string().trim().min(1).max(100)).max(20),
  notify: z.object({
    blink: z.boolean(),
    minSeverity: z.number().int().min(1).max(5),
    securityMinSeverity: z.number().int().min(1).max(5),
  }),
}).partial();

const SEVERITY_PT = { 1: "Informação", 2: "Atenção", 3: "Média", 4: "Alta", 5: "Desastre" };

// GET /admin/zabbix — o token nunca volta para o navegador, só se está definido
export async function getZabbixSettings(req, res) {
  const { token, ...cfg } = await getZabbixConfig();
  res.json({ ...cfg, tokenSet: !!token, intervals: ZABBIX_INTERVALS });
}

// PUT /admin/zabbix — token vazio ou ausente mantém o atual
export async function setZabbixSettings(req, res) {
  const parsed = settingsSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const before = await getZabbixConfig();
  const input = parsed.data;
  await saveZabbixConfig(input);

  const changed = [];
  if (input.serverHost !== undefined && input.serverHost !== before.serverHost) changed.push(`servidor: ${input.serverHost || "não configurado"}`);
  if (input.url !== undefined && input.url !== before.url) changed.push(`URL: ${input.url || "vazia"}`);
  if (input.token && input.token !== before.token) changed.push("token trocado");
  if (input.groups && input.groups.join(",") !== before.groups.join(",")) changed.push(`grupos: ${input.groups.join(", ")}`);
  if (input.switchGroups && input.switchGroups.join(",") !== before.switchGroups.join(",")) {
    changed.push(input.switchGroups.length ? `grupos de switches: ${input.switchGroups.join(", ")}` : "sem switches");
  }
  if (input.interval !== undefined && input.interval !== before.interval) changed.push(`atualiza a cada ${input.interval} min`);
  if (input.notify && JSON.stringify(input.notify) !== JSON.stringify(before.notify)) {
    const n = input.notify;
    changed.push(n.blink ? `aviso no mapa: ${SEVERITY_PT[n.minSeverity]} ou pior, segurança ${SEVERITY_PT[n.securityMinSeverity]} ou pior` : "aviso no mapa desligado");
  }
  if (changed.length) {
    await createAuditLog(prisma, {
      actorId: req.user.id, actorName: req.user.name, action: "ZABBIX_CONFIG", targetType: "Config",
      ip: clientIp(req), details: `Zabbix: ${changed.join("; ")}`,
    });
  }
  return getZabbixSettings(req, res);
}

// POST /admin/zabbix/test — testa com os dados do formulário (ainda não salvos), caindo nos salvos
export async function testZabbix(req, res) {
  const parsed = settingsSchema.pick({ serverHost: true }).safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const saved = await getZabbixConfig();
  const url = String(req.body?.url ?? "").trim() || saved.url;
  const token = String(req.body?.token ?? "").trim() || saved.token;
  const groups = Array.isArray(req.body?.groups) && req.body.groups.length ? req.body.groups.map((g) => String(g).trim()).filter(Boolean) : saved.groups;
  if (!urlSchema.safeParse(url).success || !url) return res.status(400).json({ error: "Informe a URL da API do Zabbix" });
  if (!token) return res.status(400).json({ error: "Informe o token de API" });

  const switchGroups = Array.isArray(req.body?.switchGroups) ? req.body.switchGroups.map((g) => String(g).trim()).filter(Boolean) : saved.switchGroups;
  const cfg = { url, token, groups, serverHost: parsed.data.serverHost ?? saved.serverHost };
  try {
    const version = await zabbixCall(cfg, "apiinfo.version");
    const found = await zabbixCall(cfg, "hostgroup.get", { output: ["name"], filter: { name: groups }, selectHosts: "count" });
    const missing = groups.filter((g) => !found.some((f) => f.name === g));
    const hosts = found.reduce((sum, g) => sum + Number(g.hosts || 0), 0);
    const swFound = switchGroups.length
      ? await zabbixCall(cfg, "hostgroup.get", { output: ["name"], filter: { name: switchGroups }, selectHosts: "count" })
      : [];
    res.json({
      ok: true, version, hosts, groups: found.map((g) => ({ name: g.name, hosts: Number(g.hosts || 0) })), missing,
      switches: swFound.reduce((sum, g) => sum + Number(g.hosts || 0), 0),
      missingSwitchGroups: switchGroups.filter((g) => !swFound.some((f) => f.name === g)),
      server: cfg.serverHost ? await probeServer(cfg) : null,
    });
  } catch (err) {
    zabbixFailure(res, err, "teste");
  }
}

// ── Switches lidos pelo site (sem tabela MAC no Zabbix) ──────────────────────────────────────────

const switchWebSchema = z.object({
  hosts: z.array(z.string().trim().regex(IPV4, "IP inválido na lista de switches")).max(50),
  user: z.string().trim().max(64),
  password: z.string().max(64),
}).partial();

// GET /admin/switch-web — a senha nunca volta, só se está definida; cada IP com a última coleta
export async function getSwitchWebSettings(req, res) {
  const { password, ...cfg } = await getSwitchWebConfig();
  const status = cfg.hosts.map((ip) => {
    const s = switchWebSnapshot(ip);
    return { ip, at: s?.at ?? null, macs: s?.text ? fdbOf(s.text).length : null, error: s?.error ?? null, errorAt: s?.errorAt ?? null };
  });
  res.json({ ...cfg, passwordSet: !!password, intervalMin: SWITCH_WEB_INTERVAL_MIN, command: SWITCH_WEB_COMMAND, status });
}

// PUT /admin/switch-web — senha vazia mantém a atual; salvar já dispara uma coleta
export async function setSwitchWebSettings(req, res) {
  const parsed = switchWebSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const before = await getSwitchWebConfig();
  const input = { ...parsed.data, hosts: parsed.data.hosts ? [...new Set(parsed.data.hosts)] : undefined };
  await saveSwitchWebConfig(input);

  const changed = [];
  if (input.hosts && input.hosts.join(",") !== before.hosts.join(",")) changed.push(input.hosts.length ? `switches: ${input.hosts.join(", ")}` : "sem switches");
  if (input.user !== undefined && input.user !== before.user) changed.push(`usuário: ${input.user || "vazio"}`);
  if (input.password && input.password !== before.password) changed.push("senha trocada");
  if (changed.length) {
    await createAuditLog(prisma, {
      actorId: req.user.id, actorName: req.user.name, action: "SWITCH_WEB_CONFIG", targetType: "Config",
      ip: clientIp(req), details: `Switches pela web: ${changed.join("; ")}`,
    });
  }
  collectSwitchWeb().catch(() => {});
  return getSwitchWebSettings(req, res);
}

// POST /admin/switch-web/test { ip, user?, password? } — entra num switch com os dados do formulário
// (ou os salvos), lê a tabela e sai, sem salvar nada
export async function testSwitchWeb(req, res) {
  const saved = await getSwitchWebConfig();
  const ip = String(req.body?.ip ?? "").trim() || saved.hosts[0];
  const user = String(req.body?.user ?? "").trim() || saved.user;
  const password = String(req.body?.password ?? "") || saved.password;
  if (!ip || !IPV4.test(ip)) return res.status(400).json({ error: "Informe o IP de um switch" });
  if (!user || !password) return res.status(400).json({ error: "Informe o usuário e a senha da web do switch" });
  try {
    const text = await fetchMacTable(ip, { user, password });
    const fdb = fdbOf(text);
    const ports = new Set(fdb.map((e) => e.port));
    res.json({ ok: true, ip, macs: fdb.length, ports: ports.size, sample: fdb.slice(0, 3) });
  } catch (err) {
    if (err instanceof SwitchWebError) return res.status(422).json({ error: `${ip}: ${err.message}` });
    console.error("[switch-web] teste:", err.message);
    res.status(500).json({ error: "Erro ao testar o switch" });
  }
}

// ── Redes (faixas de IP / switch) ────────────────────────────────────────────────────────────────

const networkSchema = z.object({
  name: z.string().trim().min(2, "Nome muito curto").max(60),
  color,
  cidrs: z.array(z.string().trim()).min(1, "Informe pelo menos uma faixa de IP").max(20, "No máximo 20 faixas"),
  switchHost: z.string().trim().max(100).nullable().optional(),
});

function cleanNetwork(data) {
  const cidrs = (data.cidrs ?? []).map(normalizeCidr);
  if (cidrs.some((c) => !c)) return { error: "Faixa de IP inválida: use o formato 10.0.4.0/24" };
  const joined = [...new Set(cidrs)].join(",");
  if (joined.length > 500) return { error: "Faixas demais para uma rede" };
  return { data: { ...data, ...(data.cidrs ? { cidrs: joined } : {}), ...(data.switchHost !== undefined ? { switchHost: data.switchHost || null } : {}) } };
}

async function networksReply(res, status = 200) {
  res.status(status).json({ networks: await listNetworks() });
}

// POST /hosts/networks
export async function createHostNetwork(req, res) {
  if (!(await hostsEnabled())) return disabled(res);
  const parsed = networkSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const clean = cleanNetwork(parsed.data);
  if (clean.error) return res.status(400).json({ error: clean.error });
  try {
    const n = await prisma.hostNetwork.create({ data: clean.data });
    await createAuditLog(prisma, { actorId: req.user.id, actorName: req.user.name, action: "HOST_NETWORKS", targetType: "HostNetwork", targetId: n.id, ip: clientIp(req), details: `Rede criada: ${n.name} (${n.cidrs})` });
  } catch (err) {
    if (duplicateName(err)) return res.status(409).json({ error: "Já existe uma rede com esse nome" });
    throw err;
  }
  return networksReply(res, 201);
}

// PATCH /hosts/networks/:id
export async function updateHostNetwork(req, res) {
  if (!(await hostsEnabled())) return disabled(res);
  const id = Number(req.params.id);
  const parsed = networkSchema.partial().safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const clean = cleanNetwork(parsed.data);
  if (clean.error) return res.status(400).json({ error: clean.error });
  if (!(await prisma.hostNetwork.findUnique({ where: { id } }))) return res.status(404).json({ error: "Rede não encontrada" });
  try {
    const n = await prisma.hostNetwork.update({ where: { id }, data: clean.data });
    await createAuditLog(prisma, { actorId: req.user.id, actorName: req.user.name, action: "HOST_NETWORKS", targetType: "HostNetwork", targetId: id, ip: clientIp(req), details: `Rede alterada: ${n.name} (${n.cidrs})` });
  } catch (err) {
    if (duplicateName(err)) return res.status(409).json({ error: "Já existe uma rede com esse nome" });
    throw err;
  }
  return networksReply(res);
}

// DELETE /hosts/networks/:id — os computadores dela voltam para a rede principal
export async function deleteHostNetwork(req, res) {
  if (!(await hostsEnabled())) return disabled(res);
  const id = Number(req.params.id);
  const n = await prisma.hostNetwork.findUnique({ where: { id } });
  if (!n) return res.status(404).json({ error: "Rede não encontrada" });
  await prisma.hostNetwork.delete({ where: { id } });
  await createAuditLog(prisma, { actorId: req.user.id, actorName: req.user.name, action: "HOST_NETWORKS", targetType: "HostNetwork", targetId: id, ip: clientIp(req), details: `Rede excluída: ${n.name}` });
  return networksReply(res);
}
