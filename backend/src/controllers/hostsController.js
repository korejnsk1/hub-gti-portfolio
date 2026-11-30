import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { createAuditLog } from "./auditController.js";
import { clientIp } from "../utils/clientIp.js";
import { HOSTS_ENABLED_FLAG } from "../utils/hostsModule.js";
import { ZABBIX_INTERVALS, ZabbixError, getHosts, getZabbixConfig, saveZabbixConfig, zabbixCall } from "../utils/zabbix.js";
import { applyAutoGroups, listGroups, normHost, setGroupMembers } from "../utils/hostGroups.js";

const MIN_REFRESH_MS = 30000;
let lastForced = 0;

async function hostsEnabled() {
  const flag = await prisma.configFlag.findUnique({ where: { key: HOSTS_ENABLED_FLAG } });
  return flag?.value === "true";
}

function zabbixFailure(res, err, where) {
  if (err instanceof ZabbixError) return res.status(err.status).json({ error: err.message, code: err.status === 409 ? "ZABBIX_NOT_READY" : "ZABBIX_ERROR" });
  console.error(`[zabbix] ${where}:`, err.message);
  return res.status(500).json({ error: "Erro ao consultar o Zabbix" });
}

const disabled = (res) => res.status(403).json({ error: "Módulo Hosts desligado", code: "HOSTS_DISABLED" });

// GET /hosts?refresh=1 — computadores do Zabbix no formato da tela Hosts, com os grupos do banco
// (os grupos não passam pelo cache do Zabbix: mudança de um ADMIN aparece na hora para os outros)
export async function listHosts(req, res) {
  if (!(await hostsEnabled())) return disabled(res);
  let refresh = req.query.refresh === "1";
  if (refresh) {
    if (Date.now() - lastForced < MIN_REFRESH_MS) refresh = false;
    else lastForced = Date.now();
  }
  try {
    const [data, groups] = await Promise.all([getHosts({ refresh }), listGroups()]);
    res.json({ ...data, groups });
  } catch (err) {
    zabbixFailure(res, err, "hosts");
  }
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
  if (result.assigned) await audit(req, `Agrupamento pelo nome: ${result.assigned} computadores, ${result.created} grupos novos`);
  res.json({ ...result, groups: await listGroups() });
}

const urlSchema = z.string().trim().max(300).refine((v) => v === "" || /^https?:\/\/[^\s]+$/i.test(v), "URL inválida: use http(s)://servidor/api_jsonrpc.php");
const settingsSchema = z.object({
  url: urlSchema,
  token: z.string().trim().max(200),
  groups: z.array(z.string().trim().min(1).max(100)).min(1, "Informe pelo menos um grupo de hosts").max(20),
  interval: z.coerce.number().refine((v) => ZABBIX_INTERVALS.includes(v), "Intervalo inválido"),
}).partial();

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
  if (input.url !== undefined && input.url !== before.url) changed.push(`URL: ${input.url || "vazia"}`);
  if (input.token && input.token !== before.token) changed.push("token trocado");
  if (input.groups && input.groups.join(",") !== before.groups.join(",")) changed.push(`grupos: ${input.groups.join(", ")}`);
  if (input.interval !== undefined && input.interval !== before.interval) changed.push(`atualiza a cada ${input.interval} min`);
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
  const saved = await getZabbixConfig();
  const url = String(req.body?.url ?? "").trim() || saved.url;
  const token = String(req.body?.token ?? "").trim() || saved.token;
  const groups = Array.isArray(req.body?.groups) && req.body.groups.length ? req.body.groups.map((g) => String(g).trim()).filter(Boolean) : saved.groups;
  if (!urlSchema.safeParse(url).success || !url) return res.status(400).json({ error: "Informe a URL da API do Zabbix" });
  if (!token) return res.status(400).json({ error: "Informe o token de API" });

  const cfg = { url, token, groups };
  try {
    const version = await zabbixCall(cfg, "apiinfo.version");
    const found = await zabbixCall(cfg, "hostgroup.get", { output: ["name"], filter: { name: groups }, selectHosts: "count" });
    const missing = groups.filter((g) => !found.some((f) => f.name === g));
    const hosts = found.reduce((sum, g) => sum + Number(g.hosts || 0), 0);
    res.json({ ok: true, version, hosts, groups: found.map((g) => ({ name: g.name, hosts: Number(g.hosts || 0) })), missing });
  } catch (err) {
    zabbixFailure(res, err, "teste");
  }
}
