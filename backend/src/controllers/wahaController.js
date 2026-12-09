import { prisma } from "../config/prisma.js";
import { clientIp } from "../utils/clientIp.js";
import { osWebhookBaseUrl } from "../utils/osWebhookPayload.js";
import {
  AUTO_FOOTER, DEFAULT_POKE_MESSAGE, DEFAULT_RESET_MESSAGE, POKE_PLACEHOLDERS, POKES_PER_HOUR_MAX,
  RESET_PLACEHOLDERS, WahaError, buildAutoMessage, clampPokesPerHour, getWahaConfig, isWahaReady,
  partialCpf, resolveChatId, sendWahaText, wahaRequest,
} from "../utils/waha.js";
import bcrypt from "bcrypt";
import { tempPasswordExpired } from "../utils/session.js";
import { createAuditLog } from "./auditController.js";
import { PRE_SERVICE_STATUSES } from "./ticketController.js";

// Cutucões seguidos no mesmo chamado viram spam para o solicitante e aumentam o risco de o
// número da GTI ser banido pelo WhatsApp (o WAHA não é a API oficial).
const POKE_COOLDOWN_MS = 10 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

// Descrições longas viram um paredão no WhatsApp; o link leva ao texto completo
const PROBLEM_MAX = 300;

const STATUS_LABEL = {
  OPEN: "Aberto", VIEWED: "Visualizado", EN_ROUTE: "Técnico a caminho", IN_SERVICE: "Em atendimento",
  COMPLETED: "Concluído", CANCELADO: "Cancelado", PAUSADO: "Pausado", MANUTENCAO: "Em manutenção",
};
const PRIORITY_LABEL = { LOW: "Baixa", MEDIUM: "Média", HIGH: "Alta", URGENT: "Urgente" };

function truncate(text, max) {
  const clean = String(text || "").trim().replace(/\s+/g, " ");
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

// GET /admin/waha — a API key nunca volta para o navegador, só se está definida
export async function getWahaSettings(req, res) {
  const cfg = await getWahaConfig();
  res.json({
    enabled:            cfg.enabled,
    url:                cfg.url,
    session:            cfg.session,
    pokeMessage:        cfg.pokeMessage,
    publicUrl:          cfg.publicUrl,
    fallbackPublicUrl:  osWebhookBaseUrl(),
    apiKeySet:          !!cfg.apiKey,
    defaultPokeMessage: DEFAULT_POKE_MESSAGE,
    pokePlaceholders:   POKE_PLACEHOLDERS,
    pokesPerHour:       cfg.pokesPerHour,
    pokesPerHourMax:    POKES_PER_HOUR_MAX,
    resetMessage:        cfg.resetMessage,
    defaultResetMessage: DEFAULT_RESET_MESSAGE,
    resetPlaceholders:   RESET_PLACEHOLDERS,
    footer:             AUTO_FOOTER,
  });
}

function validUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

// PUT /admin/waha — apiKey vazia ou ausente mantém a chave atual
export async function setWahaSettings(req, res) {
  const { enabled, url, apiKey, session, pokeMessage, publicUrl, pokesPerHour, resetMessage } = req.body || {};
  const data = {};

  if (pokesPerHour !== undefined) {
    const n = Number(pokesPerHour);
    if (!Number.isInteger(n) || n < 1 || n > POKES_PER_HOUR_MAX) {
      return res.status(400).json({ error: `Limite de cutucadas por hora deve ser de 1 a ${POKES_PER_HOUR_MAX}` });
    }
    data.WAHA_POKES_PER_HOUR = String(clampPokesPerHour(n));
  }

  if (publicUrl !== undefined) {
    const clean = String(publicUrl).trim();
    if (clean && !validUrl(clean)) return res.status(400).json({ error: "URL pública do HubGTI inválida (use http:// ou https://)" });
    data.WAHA_PUBLIC_URL = clean;
  }

  if (enabled !== undefined) data.WAHA_ENABLED = enabled ? "true" : "false";
  if (url !== undefined) {
    const clean = String(url).trim();
    if (clean && !validUrl(clean)) return res.status(400).json({ error: "URL do WAHA inválida (use http:// ou https://)" });
    data.WAHA_URL = clean;
  }
  if (typeof apiKey === "string" && apiKey.trim()) data.WAHA_API_KEY = apiKey.trim();
  if (session !== undefined) data.WAHA_SESSION = String(session).trim();
  if (pokeMessage !== undefined) {
    if (String(pokeMessage).length > 1000) return res.status(400).json({ error: "Mensagem muito longa (máx. 1000 caracteres)" });
    data.WAHA_POKE_MESSAGE = String(pokeMessage);
  }
  if (resetMessage !== undefined) {
    if (String(resetMessage).length > 1000) return res.status(400).json({ error: "Mensagem de redefinição muito longa (máx. 1000 caracteres)" });
    data.WAHA_RESET_MESSAGE = String(resetMessage);
  }

  await prisma.$transaction(
    Object.entries(data).map(([key, value]) =>
      prisma.configFlag.upsert({ where: { key }, update: { value }, create: { key, value } })
    )
  );
  return getWahaSettings(req, res);
}

// POST /admin/waha/test — testa os dados do formulário (ainda não salvos); campos omitidos
// caem no que já está salvo, assim a chave não precisa ser redigitada a cada teste
export async function testWaha(req, res) {
  const saved = await getWahaConfig();
  const body = req.body || {};
  const cfg = {
    ...saved,
    url:     (body.url ?? saved.url).trim().replace(/\/+$/, ""),
    apiKey:  body.apiKey?.trim() || saved.apiKey,
    session: body.session?.trim() || saved.session,
  };
  if (!cfg.url || !validUrl(cfg.url)) return res.status(400).json({ error: "Informe a URL do WAHA" });
  if (!cfg.apiKey) return res.status(400).json({ error: "Informe a API key" });

  try {
    const s = await wahaRequest(cfg, `/api/sessions/${encodeURIComponent(cfg.session)}`);
    res.json({
      ok:      s?.status === "WORKING",
      status:  s?.status ?? "DESCONHECIDO",
      account: s?.me ? { id: s.me.id, name: s.me.pushName ?? null } : null,
    });
  } catch (err) {
    if (err instanceof WahaError && err.status === 404) {
      return res.json({ ok: false, status: "SESSAO_INEXISTENTE" });
    }
    res.status(502).json({ error: err.message });
  }
}

// POST /tickets/:id/poke — "cutucar": avisa o solicitante pelo WhatsApp que a equipe aguarda
// o retorno dele no chat do chamado
export async function pokeTicket(req, res) {
  const id = Number(req.params.id);
  const cfg = await getWahaConfig();
  if (!isWahaReady(cfg)) return res.status(503).json({ error: "WhatsApp não está configurado (Sistema → WhatsApp)" });

  const ticket = await prisma.ticket.findUnique({
    where: { id },
    select: {
      id: true, ticketNumber: true, trackToken: true, status: true, priority: true, openedAt: true,
      requesterName: true, requesterCpf: true, department: true, freeTextDescription: true,
      category:     { select: { name: true } },
      subcategory:  { select: { name: true } },
      assignedTech: { select: { name: true } },
      openedBy:     { select: { id: true, name: true, telefone: true } },
    },
  });
  if (!ticket) return res.status(404).json({ error: "Chamado não encontrado" });
  if (["COMPLETED", "CANCELADO"].includes(ticket.status)) {
    return res.status(400).json({ error: "Chamado encerrado" });
  }
  if (req.user.role === "TECHNICIAN" && PRE_SERVICE_STATUSES.includes(ticket.status)) {
    return res.status(403).json({ error: "Coloque o chamado em atendimento antes de cutucar o solicitante" });
  }

  const last = await prisma.auditLog.findFirst({
    where: { action: "WHATSAPP_POKE", targetType: "Ticket", targetId: String(id) },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true, actorName: true },
  });
  const wait = last ? POKE_COOLDOWN_MS - (Date.now() - last.createdAt.getTime()) : 0;
  if (wait > 0) {
    const min = Math.ceil(wait / 60_000);
    return res.status(429).json({ error: `${last.actorName} já cutucou o solicitante. Aguarde ${min} min para cutucar de novo.` });
  }

  // Janela móvel de 1h por pessoa, contada na auditoria (sobrevive a restart do backend)
  const recent = await prisma.auditLog.findMany({
    where: { action: "WHATSAPP_POKE", actorId: req.user.id, createdAt: { gte: new Date(Date.now() - HOUR_MS) } },
    orderBy: { createdAt: "asc" },
    select: { createdAt: true },
  });
  if (recent.length >= cfg.pokesPerHour) {
    // Libera quando a cutucada que abriu a janela completar 1h
    const freeAt = recent[recent.length - cfg.pokesPerHour].createdAt.getTime() + HOUR_MS;
    const min = Math.max(1, Math.ceil((freeAt - Date.now()) / 60_000));
    const plural = cfg.pokesPerHour === 1 ? "cutucada" : "cutucadas";
    return res.status(429).json({
      error: `Você atingiu o limite de ${cfg.pokesPerHour} ${plural} por hora. Próxima liberada em ${min} min.`,
    });
  }

  // Chamados abertos em nome de outra pessoa (balcão) não têm openedBy do solicitante; o CPF
  // identifica a conta dele quando existe
  let recipient = ticket.openedBy;
  if (!recipient?.telefone && ticket.requesterCpf) {
    recipient = await prisma.user.findUnique({
      where: { cpf: ticket.requesterCpf.replace(/\D/g, "") },
      select: { id: true, name: true, telefone: true },
    }) ?? recipient;
  }
  if (!recipient?.telefone) {
    return res.status(422).json({ error: "O solicitante não tem telefone cadastrado" });
  }

  // O link vai para o celular do solicitante: precisa ser o endereço público do HubGTI, que em
  // dev/homologação não costuma bater com o CORS_ORIGIN (localhost)
  const base = cfg.publicUrl || osWebhookBaseUrl();
  const solicitante = ticket.requesterName || recipient.name || "";
  const text = buildAutoMessage(cfg.pokeMessage, {
    nome:        solicitante.split(" ")[0],
    solicitante,
    chamado:     ticket.ticketNumber,
    titulo:      ticket.subcategory?.name ?? ticket.category?.name ?? "Chamado",
    categoria:   ticket.category?.name ?? "",
    problema:    truncate(ticket.freeTextDescription, PROBLEM_MAX) || "não informada",
    setor:       ticket.department || "",
    status:      STATUS_LABEL[ticket.status] ?? ticket.status,
    prioridade:  PRIORITY_LABEL[ticket.priority] ?? ticket.priority,
    abertura:    ticket.openedAt.toLocaleString("pt-BR", {
      timeZone: "America/Manaus", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
    }).replace(",", ""),
    responsavel: ticket.assignedTech?.name ?? "a definir",
    tecnico:     req.user.name,
    link:        base ? `${base}/acompanhar/${ticket.ticketNumber}/${ticket.trackToken}` : "o HubGTI",
  });

  try {
    const chatId = await resolveChatId(cfg, recipient.telefone);
    if (!chatId) return res.status(422).json({ error: "O telefone do solicitante não tem WhatsApp" });
    await sendWahaText(cfg, chatId, text);
  } catch (err) {
    console.error("[waha] poke:", err.message);
    return res.status(502).json({ error: err instanceof WahaError ? err.message : "Falha ao enviar pelo WhatsApp" });
  }

  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name,
    action: "WHATSAPP_POKE", targetType: "Ticket", targetId: id,
    ip: clientIp(req),
    details: `Cutucou ${recipient.name} pelo WhatsApp no chamado ${ticket.ticketNumber}`,
    metadata: { chamado: ticket.ticketNumber, solicitante: { id: recipient.id, nome: recipient.name } },
  });

  res.json({ ok: true, recipient: recipient.name });
}

// Evita duas mensagens iguais por clique duplo ou dois admins no mesmo pedido
const RESET_NOTIFY_COOLDOWN_MS = 2 * 60 * 1000;

// POST /users/:id/notify-reset — depois que o admin redefine a senha, envia por WhatsApp como
// entrar com a senha temporária. Vai sempre para o telefone do cadastro, nunca para o informado
// em "Esqueci minha senha": aquele formulário é público e aceita o número de qualquer pessoa.
// A senha provisória vem do admin ({ password }, que ele acabou de receber): o banco só tem o hash.
export async function notifyResetWhatsapp(req, res) {
  const id = Number(req.params.id);
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!password) return res.status(400).json({ error: "Informe a senha provisória" });
  const cfg = await getWahaConfig();
  if (!isWahaReady(cfg)) return res.status(503).json({ error: "WhatsApp não está configurado (Sistema → WhatsApp)" });

  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, name: true, cpf: true, telefone: true, active: true, mustChangePassword: true, tempPasswordExpiresAt: true, passwordHash: true },
  });
  if (!user || !user.active) return res.status(404).json({ error: "Usuário não encontrado ou inativo" });
  // Só as redefinições ligam mustChangePassword; desligado, a senha já não é a temporária e a
  // mensagem mandaria a pessoa tentar uma senha errada
  if (!user.mustChangePassword) {
    return res.status(409).json({ error: "Este usuário já cadastrou uma nova senha. Redefina de novo para enviar o aviso." });
  }
  if (tempPasswordExpired(user)) {
    return res.status(409).json({ error: "A senha provisória expirou. Redefina de novo para enviar o aviso." });
  }
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(409).json({ error: "Esta não é a senha provisória atual. Redefina de novo para enviar o aviso." });
  }
  if (!user.telefone) return res.status(422).json({ error: "O usuário não tem telefone cadastrado" });

  const last = await prisma.auditLog.findFirst({
    where: { action: "WHATSAPP_RESET_NOTIFY", targetType: "User", targetId: String(id) },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true, actorName: true },
  });
  if (last && Date.now() - last.createdAt.getTime() < RESET_NOTIFY_COOLDOWN_MS) {
    return res.status(429).json({ error: `${last.actorName} acabou de enviar este aviso. Aguarde alguns minutos para reenviar.` });
  }

  const base = cfg.publicUrl || osWebhookBaseUrl();
  const text = buildAutoMessage(cfg.resetMessage, {
    nome:    user.name.split(" ")[0],
    usuario: user.name,
    cpf:     partialCpf(user.cpf),
    senha:   password,
    link:    base ? `${base}/` : "o HubGTI",
    admin:   req.user.name,
  });

  try {
    const chatId = await resolveChatId(cfg, user.telefone);
    if (!chatId) return res.status(422).json({ error: "O telefone cadastrado do usuário não tem WhatsApp" });
    await sendWahaText(cfg, chatId, text);
  } catch (err) {
    console.error("[waha] notify-reset:", err.message);
    return res.status(502).json({ error: err instanceof WahaError ? err.message : "Falha ao enviar pelo WhatsApp" });
  }

  await createAuditLog(prisma, {
    actorId: req.user.id, actorName: req.user.name,
    action: "WHATSAPP_RESET_NOTIFY", targetType: "User", targetId: id,
    ip: clientIp(req),
    details: `Enviou a ${user.name} pelo WhatsApp as instruções de acesso com a senha temporária`,
    metadata: { conta: { id: user.id, nome: user.name } },
  });

  res.json({ ok: true, recipient: user.name });
}
