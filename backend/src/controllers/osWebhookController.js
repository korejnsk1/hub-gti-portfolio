import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { createAuditLog } from "./auditController.js";
import {
  buildOsWebhookPayload, buildGetUrl, flattenToQueryParams, osWebhookBaseUrl, osWebhookInclude,
  OS_WEBHOOK_FIELDS, OS_WEBHOOK_EXAMPLE_OS,
} from "../utils/osWebhookPayload.js";

const TIMEOUT_MS = 10_000;

const webhookSchema = z.object({
  label: z.string().trim().min(1, "Informe o texto do botão").max(60, "O texto do botão deve ter no máximo 60 caracteres"),
  url: z.string().trim().max(2048, "URL longa demais").refine((value) => {
    try {
      return ["http:", "https:"].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }, "Informe uma URL válida começando com http:// ou https://"),
  method: z.enum(["GET", "POST"], { errorMap: () => ({ message: "Método deve ser GET ou POST" }) }).default("POST"),
  openInBrowser: z.boolean().default(false),
});

function fmt(w) {
  return {
    id: w.id, label: w.label, url: w.url, method: w.method, openInBrowser: w.openInBrowser,
    createdAt: w.createdAt, updatedAt: w.updatedAt,
  };
}

// Só o host vai para a auditoria: URLs de webhook costumam carregar token na query string
function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return "?";
  }
}

const target = (w) => `${w.method} ${hostOf(w.url)}${w.openInBrowser ? " (abre no navegador)" : ""}`;

function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// fetch() rejeita com TypeError genérico ("fetch failed"); a causa real fica em err.cause
function describeFetchError(err) {
  if (err?.name === "TimeoutError") return `O destino não respondeu em ${TIMEOUT_MS / 1000} segundos.`;
  const code = err?.cause?.code ?? "";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "O endereço do destino não foi encontrado (DNS).";
  if (code === "ECONNREFUSED") return "O destino recusou a conexão.";
  if (code === "ECONNRESET") return "O destino encerrou a conexão.";
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY/.test(code)) return "O certificado HTTPS do destino não é válido.";
  // Portas da lista "bad ports" do padrão Fetch (ex: 25, 6000) são recusadas antes de conectar
  if (err?.cause?.message === "bad port") return "A porta da URL é bloqueada para requisições HTTP. Use outra porta no destino.";
  return "Não foi possível conectar ao destino.";
}

export async function listOsWebhooks(req, res) {
  const webhooks = await prisma.osWebhook.findMany({ orderBy: { id: "asc" } });
  const exemplo  = buildOsWebhookPayload({
    os:      OS_WEBHOOK_EXAMPLE_OS,
    webhook: webhooks[0] ?? { id: 1, label: "Enviar para integração" },
    actor:   req.user,
    baseUrl: osWebhookBaseUrl(),
  });
  res.json({
    webhooks:   webhooks.map(fmt),
    envio:      { timeoutSegundos: TIMEOUT_MS / 1000 },
    campos:     OS_WEBHOOK_FIELDS,
    exemplo,
    exemploGet: flattenToQueryParams(exemplo),
  });
}

// Versão para a tela da OS: técnicos veem os botões, mas não as URLs
export async function listOsWebhookButtons(req, res) {
  const webhooks = await prisma.osWebhook.findMany({
    orderBy: { id: "asc" },
    select:  { id: true, label: true, openInBrowser: true },
  });
  res.json(webhooks);
}

export async function createOsWebhook(req, res) {
  const parsed = webhookSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const data = parsed.data;
  if (data.method === "POST") data.openInBrowser = false;

  const webhook = await prisma.osWebhook.create({ data });
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name,
    action: "OS_WEBHOOK_CREATE", targetType: "OsWebhook", targetId: webhook.id,
    details: `Botão "${webhook.label}" → ${target(webhook)}`,
  });
  res.status(201).json(fmt(webhook));
}

export async function updateOsWebhook(req, res) {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "ID inválido" });

  const parsed = webhookSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const existing = await prisma.osWebhook.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Webhook não encontrado" });

  // Abrir no navegador só existe no GET: trocar para POST desliga a opção
  const data = parsed.data;
  if ((data.method ?? existing.method) === "POST") data.openInBrowser = false;

  const webhook = await prisma.osWebhook.update({ where: { id }, data });
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name,
    action: "OS_WEBHOOK_UPDATE", targetType: "OsWebhook", targetId: id,
    details: `Botão "${existing.label}" → "${webhook.label}" · ${target(existing)} → ${target(webhook)}`,
  });
  res.json(fmt(webhook));
}

export async function deleteOsWebhook(req, res) {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "ID inválido" });

  const existing = await prisma.osWebhook.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Webhook não encontrado" });

  await prisma.osWebhook.delete({ where: { id } });
  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name,
    action: "OS_WEBHOOK_DELETE", targetType: "OsWebhook", targetId: id,
    details: `Botão "${existing.label}" → ${target(existing)}`,
  });
  res.json({ ok: true });
}

export async function triggerOsWebhook(req, res) {
  const osId      = parseId(req.params.id);
  const webhookId = parseId(req.params.webhookId);
  if (!osId || !webhookId) return res.status(400).json({ error: "Parâmetros inválidos" });

  const [webhook, os] = await Promise.all([
    prisma.osWebhook.findUnique({ where: { id: webhookId } }),
    prisma.workOrder.findUnique({ where: { id: osId }, include: osWebhookInclude }),
  ]);
  if (!webhook) return res.status(404).json({ error: "Webhook não encontrado" });
  if (!os)      return res.status(404).json({ error: "OS não encontrada" });

  const payload = buildOsWebhookPayload({ os, webhook, actor: req.user, baseUrl: osWebhookBaseUrl() });
  const isGet   = webhook.method === "GET";

  // O servidor não chama a URL: devolve o endereço montado para o navegador de quem clicou abrir
  if (isGet && webhook.openInBrowser) {
    await createAuditLog(prisma, {
      actorId: req.user.id, actorName: req.user.name,
      action: "OS_WEBHOOK_TRIGGER", targetType: "WorkOrder", targetId: os.id,
      details: `${os.osNumber} · "${webhook.label}" → ${target(webhook)} · página aberta`,
    });
    return res.json({ ok: true, redirectUrl: buildGetUrl(webhook.url, payload) });
  }

  let status = null;
  let failure = null;
  let timedOut = false;
  try {
    const response = await fetch(isGet ? buildGetUrl(webhook.url, payload) : webhook.url, {
      method:  webhook.method,
      headers: {
        ...(isGet ? {} : { "Content-Type": "application/json" }),
        "User-Agent":      "HUB-GTI-Webhook/1.0",
        "X-HubGTI-Evento": "os.webhook",
      },
      body: isGet ? undefined : JSON.stringify(payload),
      // Redirecionamentos não são seguidos: no POST o fetch reenviaria como GET, sem o corpo, e o
      // destino receberia a chamada sem os dados. O GET segue a mesma regra para o cadastro
      // sempre apontar para a URL final.
      redirect: "manual",
      signal:   AbortSignal.timeout(TIMEOUT_MS),
    });
    status = response.status;
    await response.body?.cancel();
    if (status >= 300 && status < 400) {
      failure = `O destino respondeu com redirecionamento (HTTP ${status}). Cadastre a URL final.`;
    } else if (isGet && (status === 414 || status === 431)) {
      failure = `O destino recusou a URL por ser longa demais (HTTP ${status}). Use POST nesta integração.`;
    } else if (!response.ok) {
      failure = `O destino respondeu com erro (HTTP ${status}).`;
    }
  } catch (err) {
    timedOut = err?.name === "TimeoutError";
    failure = describeFetchError(err);
    console.error(`[osWebhook] ${os.osNumber} → ${target(webhook)}:`, err.cause?.code ?? err.message);
  }

  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name,
    action: "OS_WEBHOOK_TRIGGER", targetType: "WorkOrder", targetId: os.id,
    details: `${os.osNumber} · "${webhook.label}" → ${target(webhook)} · ${failure ? `falhou: ${failure}` : `HTTP ${status}`}`,
  });

  if (failure) return res.status(timedOut ? 504 : 502).json({ error: failure, status });
  res.json({ ok: true, status });
}
