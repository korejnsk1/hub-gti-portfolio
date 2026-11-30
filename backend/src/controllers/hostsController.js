import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { createAuditLog } from "./auditController.js";
import { clientIp } from "../utils/clientIp.js";
import { HOSTS_ENABLED_FLAG } from "../utils/hostsModule.js";
import { ZABBIX_INTERVALS, ZabbixError, getHosts, getZabbixConfig, saveZabbixConfig, zabbixCall } from "../utils/zabbix.js";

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

// GET /hosts?refresh=1 — computadores do Zabbix no formato da tela Hosts
export async function listHosts(req, res) {
  if (!(await hostsEnabled())) return res.status(403).json({ error: "Módulo Hosts desligado", code: "HOSTS_DISABLED" });
  let refresh = req.query.refresh === "1";
  if (refresh) {
    if (Date.now() - lastForced < MIN_REFRESH_MS) refresh = false;
    else lastForced = Date.now();
  }
  try {
    res.json(await getHosts({ refresh }));
  } catch (err) {
    zabbixFailure(res, err, "hosts");
  }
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
