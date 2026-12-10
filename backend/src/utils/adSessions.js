import crypto from "node:crypto";
import { Attribute, Change, Client, EqualityFilter } from "ldapts";
import { AD_USER_ATTRIBUTES, AD_USER_FILTER, adBindError, adBindLogin, adModifyError, adPasswordValue, cpfDigits, dnInside, mapAdUser, ouCounts } from "./adDirectory.js";
import { adEndpoint, adTlsOptions } from "./adTls.js";

// Sessões do Gerenciamento AD (modo "ldaps"). Quem entra manda só a senha; o login é o CPF do cadastro
// no HUB. A senha serve para o bind e é descartada: o que fica na memória do servidor é a conexão LDAPS
// já autenticada, presa a um token aleatório que o navegador guarda só na memória da página.
// Reinício do backend, troca da configuração, "Sair", tempo sem uso ou queda da conexão encerram a sessão.

const MAX_USERS = 5000;
const sessions = new Map();
let makeClient = (opts) => new Client(opts);

// Só para os testes: troca o cliente LDAP por um falso
export function setAdClientFactory(fn) {
  makeClient = fn ?? ((opts) => new Client(opts));
}

export class AdError extends Error {
  constructor({ status, code, error, reason = null }) {
    super(error);
    Object.assign(this, { status, code, reason });
  }
}

const expired = () => new AdError({ status: 409, code: "AD_SESSION_EXPIRED", error: "Sessão do AD encerrada. Entre de novo" });

function clientFor(cfg) {
  return makeClient({
    url: adEndpoint(cfg).url,
    timeout: 20000,
    connectTimeout: 8000,
    tlsOptions: adTlsOptions(cfg),
  });
}

async function drop(token) {
  const s = sessions.get(token);
  if (!s) return;
  sessions.delete(token);
  try { await s.client.unbind(); } catch { /* conexão já caiu */ }
}

export async function openAdSession({ cfg, userId, cpf, password }) {
  cpf = cpfDigits(cpf);
  const client = clientFor(cfg);
  const login = adBindLogin(cfg, cpf);
  try {
    await client.bind(login, password);
  } catch (err) {
    try { await client.unbind(); } catch { /* nada a fechar */ }
    const problem = adBindError(err, new URL(cfg.server).hostname);
    if (problem.code !== "AD_BAD_CREDENTIALS") console.warn(`[ad] bind em ${cfg.server}:`, err?.code ?? "", err?.message);
    throw new AdError(problem);
  }

  let account = { sam: cpf, name: cpf, dn: null };
  try {
    const { searchEntries } = await client.search(cfg.baseDn, {
      scope: "sub",
      filter: new EqualityFilter({ attribute: "sAMAccountName", value: cpf }),
      attributes: ["displayName", "cn"],
      sizeLimit: 1,
    });
    const e = searchEntries[0];
    if (e) account = { sam: cpf, name: String((Array.isArray(e.displayName) ? e.displayName[0] : e.displayName) || e.cn || cpf), dn: e.dn };
  } catch (err) {
    console.warn("[ad] conta de quem entrou não encontrada:", err.message);
  }

  // Uma sessão por pessoa do HUB: entrar de novo encerra a anterior
  for (const [t, s] of sessions) if (s.userId === userId) await drop(t);
  const token = crypto.randomBytes(32).toString("base64url");
  const now = Date.now();
  sessions.set(token, { userId, client, account, since: now, lastActivity: now, idleMs: cfg.idleMin * 60000 });
  return { token, account, since: now };
}

// Sessão válida do token para esta pessoa, ou erro 409 (o front volta para o login)
export async function activeAdSession(token, userId, now = Date.now()) {
  const s = token ? sessions.get(token) : null;
  if (!s || s.userId !== userId) throw expired();
  if (now - s.lastActivity > s.idleMs || !s.client.isBound) {
    await drop(token);
    throw expired();
  }
  s.lastActivity = now;
  return s;
}

export async function closeAdSession(token, userId) {
  const s = sessions.get(token);
  if (s && s.userId === userId) await drop(token);
}

// Saiu da lista de quem pode entrar: a conexão aberta cai na hora, sem esperar o tempo sem uso
export async function closeAdSessionsOf(userIds) {
  const ids = new Set(userIds);
  await Promise.all([...sessions].filter(([, s]) => ids.has(s.userId)).map(([t]) => drop(t)));
}

// Mudou a configuração do AD: as conexões abertas podem ser de outro servidor ou outra base
export async function closeAllAdSessions() {
  await Promise.all([...sessions.keys()].map(drop));
}

// Leitura barata (RootDSE) para o controlador não derrubar a conexão parada enquanto a pessoa usa a tela
export async function pingAdSession(s) {
  try {
    await s.client.search("", { scope: "base", filter: "(objectClass=*)", attributes: ["currentTime"] });
  } catch (err) {
    for (const [t, v] of sessions) if (v === s) await drop(t);
    throw expired();
  }
}

async function modifyOrThrow(s, dn, changes, action) {
  try {
    await s.client.modify(dn, changes);
  } catch (err) {
    if (!s.client.isBound) {
      for (const [t, v] of sessions) if (v === s) await drop(t);
      throw expired();
    }
    throw new AdError(adModifyError(err, action));
  }
}

const replace = (type, value) => new Change({ operation: "replace", modification: new Attribute({ type, values: [value] }) });
const first = (v) => (Array.isArray(v) ? v[0] : v);

// Conta-alvo de uma ação: o DN vem do navegador, então só dentro da base e só se for mesmo uma conta de usuário
async function loadTarget(s, cfg, dn, selfError) {
  if (!dnInside(dn, cfg.baseDn)) throw new AdError({ status: 400, code: "AD_OUT_OF_BASE", error: "Conta fora da base configurada do AD" });
  let entry;
  try {
    const { searchEntries } = await s.client.search(dn, {
      scope: "base", filter: AD_USER_FILTER, attributes: ["sAMAccountName", "displayName", "cn", "userAccountControl", "isCriticalSystemObject"],
    });
    entry = searchEntries[0];
  } catch (err) {
    if (!s.client.isBound) {
      for (const [t, v] of sessions) if (v === s) await drop(t);
      throw expired();
    }
    throw new AdError(adModifyError(err));
  }
  if (!entry) throw new AdError({ status: 404, code: "AD_NO_USER", error: "A conta não existe mais no AD" });
  const sam = String(first(entry.sAMAccountName) ?? "");
  if (sam && sam.toLowerCase() === String(s.account.sam).toLowerCase()) throw new AdError({ status: 400, code: "AD_SELF", error: selfError });
  return {
    sam,
    name: String(first(entry.displayName) || first(entry.cn) || sam),
    uac: Number.parseInt(first(entry.userAccountControl), 10),
    critical: String(first(entry.isCriticalSystemObject) ?? "").toUpperCase() === "TRUE",
  };
}

// Redefinição feita com a conta de quem entrou: o que ela pode fazer é o que o AD deixa essa conta fazer
export async function resetAdPassword(s, cfg, { dn, password, mustChange, unlock }) {
  const { sam, name } = await loadTarget(s, cfg, dn, "Para trocar a sua própria senha, use Ctrl+Alt+Del no Windows");
  await modifyOrThrow(s, dn, replace("unicodePwd", adPasswordValue(password)));
  const after = [];
  if (mustChange) after.push(replace("pwdLastSet", "0"));
  if (unlock) after.push(replace("lockoutTime", "0"));
  if (after.length) {
    try {
      await modifyOrThrow(s, dn, after);
    } catch (err) {
      throw new AdError({ status: err.status ?? 502, code: "AD_PARTIAL", error: `A senha foi redefinida, mas não deu para ${[mustChange && "exigir a troca no logon", unlock && "desbloquear"].filter(Boolean).join(" nem ")}: ${err.message}` });
    }
  }
  return { sam, name, mustChange: !!mustChange, unlock: !!unlock };
}

// Liga/desliga só o bit ACCOUNTDISABLE do userAccountControl lido agora, sem mexer nos outros
export async function setAdAccountEnabled(s, cfg, { dn, enabled }) {
  const t = await loadTarget(s, cfg, dn, "Você não pode desativar nem reativar a sua própria conta por aqui");
  if (!Number.isInteger(t.uac)) throw new AdError({ status: 502, code: "AD_ERROR", error: "O AD não devolveu o userAccountControl da conta" });
  if (!enabled && t.critical) {
    throw new AdError({ status: 400, code: "AD_PROTECTED", error: "Conta interna do Windows (isCriticalSystemObject): não pode ser desativada por aqui" });
  }
  const was = (t.uac & ADS_ACCOUNTDISABLE) === 0;
  if (was !== enabled) {
    const uac = enabled ? t.uac & ~ADS_ACCOUNTDISABLE : t.uac | ADS_ACCOUNTDISABLE;
    await modifyOrThrow(s, dn, replace("userAccountControl", String(uac)), enabled ? "reativar esta conta" : "desativar esta conta");
  }
  return { sam: t.sam, name: t.name, enabled, changed: was !== enabled };
}

const ADS_ACCOUNTDISABLE = 0x2;

async function searchUsers(s, base) {
  try {
    const res = await s.client.search(base, {
      scope: "sub",
      filter: AD_USER_FILTER,
      attributes: AD_USER_ATTRIBUTES,
      paged: { pageSize: 500 },
    });
    return res.searchEntries;
  } catch (err) {
    if (!s.client.isBound) {
      for (const [t, v] of sessions) if (v === s) await drop(t);
      throw expired();
    }
    if (err?.code === 32) return null;
    throw new AdError(adBindError(err));
  }
}

// OU configurada que não existe não trava a tela: lista o domínio inteiro e diz onde estão as contas
export async function listAdUsers(s, cfg) {
  let entries = await searchUsers(s, cfg.usersOu);
  let ouMissing = null;
  if (entries === null) {
    ouMissing = cfg.usersOu;
    entries = await searchUsers(s, cfg.baseDn);
    if (entries === null) throw new AdError({ status: 400, code: "AD_NO_OU", error: `O base DN não existe no AD (${cfg.baseDn})` });
  }
  const users = entries.slice(0, MAX_USERS).map(mapAdUser);
  return { users, truncated: entries.length > MAX_USERS, ...(ouMissing && { ouMissing, searchedIn: cfg.baseDn, ous: ouCounts(users) }) };
}

// Fecha as sessões paradas mesmo sem ninguém pedir nada (a conexão LDAPS não fica aberta à toa)
const sweep = setInterval(() => {
  const now = Date.now();
  for (const [t, s] of sessions) if (now - s.lastActivity > s.idleMs) drop(t);
}, 60000);
sweep.unref?.();

export const adSessionCount = () => sessions.size;
