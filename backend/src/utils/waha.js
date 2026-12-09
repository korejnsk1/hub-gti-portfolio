import { prisma } from "../config/prisma.js";

// Integração com o WAHA (WhatsApp HTTP API). A configuração fica em ConfigFlag (Sistema →
// WhatsApp), e não em variável de ambiente, para o admin trocar servidor/chave sem redeploy.
export const WAHA_KEYS = [
  "WAHA_ENABLED", "WAHA_URL", "WAHA_API_KEY", "WAHA_SESSION", "WAHA_POKE_MESSAGE", "WAHA_PUBLIC_URL",
  "WAHA_POKES_PER_HOUR", "WAHA_RESET_MESSAGE",
];

// Volume alto de mensagens é o que leva o WhatsApp a banir o número (o WAHA não é a API
// oficial), por isso o padrão é baixo
export const POKES_PER_HOUR_DEFAULT = 3;
export const POKES_PER_HOUR_MAX = 99;

export function clampPokesPerHour(value) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return POKES_PER_HOUR_DEFAULT;
  return Math.min(POKES_PER_HOUR_MAX, Math.max(1, n));
}

export const DEFAULT_POKE_MESSAGE =
  "Olá, {nome}! A equipe da GTI está aguardando seu retorno no chamado *{chamado}*.\n\n" +
  "*Assunto:* {titulo}\n" +
  "*Descrição:* {problema}\n\n" +
  "Responda pelo link: {link}";

export const DEFAULT_RESET_MESSAGE =
  "Olá, {nome}! Sua senha do HubGTI foi redefinida pela equipe da GTI.\n\n" +
  "*Como entrar:*\n" +
  "1. Acesse {link}\n" +
  "2. Informe seu CPF ({cpf})\n" +
  "3. Use a senha temporária: *{senha}*\n" +
  "4. Cadastre uma nova senha — o sistema pede isso no primeiro acesso\n\n" +
  "Se você não pediu essa redefinição, avise a GTI.";

// Fica fora dos textos editáveis para nenhuma mensagem sair sem ele: o número do WAHA não tem
// ninguém lendo as respostas. "_..._" é itálico no WhatsApp.
export const AUTO_FOOTER = "_Esta é uma mensagem automática do HubGTI, por favor não responda._";

// Fonte única dos campos de cada mensagem: os controllers preenchem os valores e a aba
// Sistema → WhatsApp lista as descrições e monta a prévia com os exemplos.
export const POKE_PLACEHOLDERS = [
  { key: "nome",        description: "primeiro nome do solicitante",      example: "Maria" },
  { key: "solicitante", description: "nome completo do solicitante",      example: "Maria da Silva Souza" },
  { key: "chamado",     description: "número do chamado",                 example: "20261013-0042" },
  { key: "titulo",      description: "subcategoria (título do chamado)",  example: "Impressora não imprime" },
  { key: "categoria",   description: "categoria",                         example: "Impressoras" },
  { key: "problema",    description: "descrição escrita pelo solicitante", example: "A impressora do 2º andar está travando o papel." },
  { key: "setor",       description: "setor do solicitante",              example: "Gabinete" },
  { key: "status",      description: "status atual",                      example: "Em atendimento" },
  { key: "prioridade",  description: "prioridade",                        example: "Média" },
  { key: "abertura",    description: "data e hora de abertura",           example: "13/10/2026 09:15" },
  { key: "responsavel", description: "técnico responsável pelo chamado",  example: "João Pereira" },
  { key: "tecnico",     description: "quem cutucou",                      example: "Ana Lima" },
  { key: "link",        description: "link de acompanhamento do chamado", example: "https://hubgti.orgao.gov.br/acompanhar/20261013-0042/…" },
];

export const RESET_PLACEHOLDERS = [
  { key: "nome",    description: "primeiro nome do usuário",                    example: "Maria" },
  { key: "usuario", description: "nome completo do usuário",                    example: "Maria da Silva Souza" },
  { key: "cpf",     description: "CPF parcialmente oculto (login é pelo CPF)", example: "***.456.789-**" },
  { key: "senha",   description: "senha temporária (válida por 24 h)",           example: "k7m2-p9qx-a4tn" },
  { key: "link",    description: "página de login do HubGTI",                   example: "https://hubgti.orgao.gov.br/" },
  { key: "admin",   description: "quem redefiniu a senha",                      example: "Ana Lima" },
];

// Mostra só o miolo do CPF: basta para a pessoa reconhecer a conta sem o número inteiro ficar
// guardado no histórico do WhatsApp
export function partialCpf(cpf) {
  const d = String(cpf || "").replace(/\D/g, "");
  return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : "";
}

export async function getWahaConfig() {
  const rows = await prisma.configFlag.findMany({ where: { key: { in: WAHA_KEYS } } });
  const db = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    enabled:     db.WAHA_ENABLED === "true",
    url:         (db.WAHA_URL || "").trim().replace(/\/+$/, ""),
    apiKey:      db.WAHA_API_KEY || "",
    session:     (db.WAHA_SESSION || "").trim() || "default",
    pokeMessage: db.WAHA_POKE_MESSAGE?.trim() ? db.WAHA_POKE_MESSAGE : DEFAULT_POKE_MESSAGE,
    publicUrl:   (db.WAHA_PUBLIC_URL || "").trim().replace(/\/+$/, ""),
    pokesPerHour: clampPokesPerHour(db.WAHA_POKES_PER_HOUR),
    resetMessage: db.WAHA_RESET_MESSAGE?.trim() ? db.WAHA_RESET_MESSAGE : DEFAULT_RESET_MESSAGE,
  };
}

export function isWahaReady(cfg) {
  return cfg.enabled && !!cfg.url && !!cfg.apiKey;
}

export class WahaError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function wahaRequest(cfg, path, { method = "GET", body } = {}) {
  let res;
  try {
    res = await fetch(`${cfg.url}${path}`, {
      method,
      headers: { "Content-Type": "application/json", "X-Api-Key": cfg.apiKey },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    throw new WahaError(`Não foi possível conectar ao WAHA (${err.cause?.code || err.name})`);
  }
  if (res.status === 401) throw new WahaError("WAHA recusou a API key", 401);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new WahaError(`WAHA respondeu ${res.status}${text ? `: ${text.slice(0, 200)}` : ""}`, res.status);
  }
  return res.status === 204 ? null : res.json();
}

// Celulares de DDD ≥ 31 (o 92 incluso) costumam estar registrados no WhatsApp sem o nono
// dígito; montar "55" + telefone + "@c.us" na mão falha para eles. O check-exists devolve o
// chatId real do número.
export async function resolveChatId(cfg, telefone) {
  let digits = String(telefone || "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  if (digits.length <= 11) digits = `55${digits}`;
  const r = await wahaRequest(cfg, `/api/contacts/check-exists?phone=${digits}&session=${encodeURIComponent(cfg.session)}`);
  return r?.numberExists ? r.chatId : null;
}

export async function sendWahaText(cfg, chatId, text) {
  return wahaRequest(cfg, "/api/sendText", {
    method: "POST",
    body: { session: cfg.session, chatId, text },
  });
}

// O WhatsApp só entende quebra de linha real; <br> e "\n" digitados no texto do Sistema
// chegariam como texto literal
export function fillTemplate(template, vars) {
  return template
    .replace(/\r\n?/g, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m));
}

export function buildAutoMessage(template, vars) {
  return `${fillTemplate(template, vars).trimEnd()}\n\n${AUTO_FOOTER}`;
}
