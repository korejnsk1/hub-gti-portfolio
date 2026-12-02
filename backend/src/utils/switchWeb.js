import crypto from "node:crypto";
import { prisma } from "../config/prisma.js";

// Tabela MAC dos switches que não a entregam ao Zabbix (Intelbras SG 2404 MR: sem BRIDGE-MIB no SNMP e sem o
// comando no modo ">" do SSH). O HUB faz o mesmo que a tela "Tabela MAC" do site do switch: entra, roda
// "show mac-address all" pelo /EXCU_SHELL e sai. Só leitura; a configuração (IPs, usuário e senha) fica em
// ConfigFlag e a senha nunca volta para o navegador. Resultado em memória, coletado por jobs/switchWebJob.js.

const KEYS = { hosts: "SWITCH_WEB_HOSTS", user: "SWITCH_WEB_USER", password: "SWITCH_WEB_PASSWORD" };
export const SWITCH_WEB_COMMAND = "show mac-address all";
export const SWITCH_WEB_INTERVAL_MIN = 15;
const TIMEOUT_MS = 10_000;

// Chave e vetor fixos do login.js do firmware (não protegem nada: o site é HTTP e a chave vai na página)
const AES_KEY = Buffer.from("UDqwyh673ebuy7GFsuaJUDFUYW67qcGH", "utf8");
const AES_IV = Buffer.from("1029384756103856", "utf8");

export function encryptPassword(password) {
  const c = crypto.createCipheriv("aes-256-cbc", AES_KEY, AES_IV);
  return Buffer.concat([c.update(String(password), "utf8"), c.final()]).toString("base64");
}

const b64 = (s) => Buffer.from(String(s), "utf8").toString("base64");

export const sessionOf = (text) => /Session\s*=\s*\[(\S+)\]/.exec(String(text ?? ""))?.[1] ?? null;
// 1 = entrou; 8 = limite de sessões do switch; o resto = usuário ou senha errados
export const loginStateOf = (text) => {
  const m = /login\s?check\s?state\s*=\s*(\d+)/i.exec(String(text ?? ""));
  return m ? Number(m[1]) : null;
};
export const cleanOutput = (text) => String(text ?? "").replace(/@@@@@@/g, "").trim();

export class SwitchWebError extends Error {}

export const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const list = (v) => String(v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export async function getSwitchWebConfig() {
  const rows = await prisma.configFlag.findMany({ where: { key: { in: Object.values(KEYS) } } });
  const db = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { hosts: list(db[KEYS.hosts]), user: db[KEYS.user] || "", password: db[KEYS.password] || "" };
}

export async function saveSwitchWebConfig(patch) {
  const data = {};
  if (patch.hosts) data[KEYS.hosts] = patch.hosts.join(",");
  if (patch.user !== undefined) data[KEYS.user] = patch.user;
  if (patch.password) data[KEYS.password] = patch.password;
  for (const [key, value] of Object.entries(data)) {
    await prisma.configFlag.upsert({ where: { key }, update: { value }, create: { key, value } });
  }
  // IP que saiu da lista não fica com a tabela antiga
  const cfg = await getSwitchWebConfig();
  for (const ip of [...snapshots.keys()]) if (!cfg.hosts.includes(ip)) snapshots.delete(ip);
  version++;
}

export const switchWebReady = (cfg) => cfg.hosts.length > 0 && !!cfg.user && !!cfg.password;

// Um pedido ao /EXCU_SHELL, como o xmlhttp.js do site: comando nos cabeçalhos, sessão no cookie
async function shell(ip, command, cookie, fetchImpl) {
  const res = await fetchImpl(`http://${ip}/EXCU_SHELL?${Date.now()}`, {
    headers: { mode: "EN", cmdnum: "1", command1: encodeURI(command), confirm1: "n", ...(cookie ? { cookie } : {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await res.text();
  if (!res.ok) throw new SwitchWebError(`O switch respondeu HTTP ${res.status}`);
  if (/Access Denied/i.test(text)) throw new SwitchWebError("O switch recusou o acesso (muitos logins seguidos); tenta de novo na próxima coleta");
  return text;
}

const cookieHeader = (pairs) => Object.entries(pairs).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; ");

// Entra, roda o comando e sai (sempre, mesmo com erro, para não ocupar uma das sessões do switch)
export async function fetchMacTable(ip, { user, password }, fetchImpl = fetch) {
  let cookie = null;
  try {
    const session = sessionOf(await shell(ip, "logChallenge", null, fetchImpl));
    if (session) cookie = cookieHeader({ Session: session });
    const enc = encryptPassword(password);
    const state = loginStateOf(await shell(ip, `logCheck ${b64(user)} ${enc} `, cookie, fetchImpl));
    if (state === 8) throw new SwitchWebError("O switch chegou ao limite de sessões abertas na web");
    if (state !== 1) throw new SwitchWebError("Usuário ou senha da web do switch recusados");
    // Os mesmos cookies que o site grava depois do login
    cookie = cookieHeader({
      ...(session ? { Session: session } : {}),
      auth: b64(`${user}:${enc}`), userManage: b64(user), passManage: enc, pass: "loginsuccess", adminLevel: "0",
    });
    const out = cleanOutput(await shell(ip, SWITCH_WEB_COMMAND, cookie, fetchImpl));
    if (/unknown command|invalid input/i.test(out)) throw new SwitchWebError(`O switch não reconhece "${SWITCH_WEB_COMMAND}"`);
    return out;
  } catch (err) {
    if (err instanceof SwitchWebError) throw err;
    const why = err.name === "TimeoutError" ? "sem resposta" : err.cause?.code || err.message;
    throw new SwitchWebError(`Não foi possível falar com o site do switch (${why})`);
  } finally {
    if (cookie) await shell(ip, "logOut", cookie, fetchImpl).catch(() => {});
  }
}

// ── Resultado da última coleta, por IP ─────────────────────────────────────────────────────────────
const snapshots = new Map(); // ip → { text, at, error, errorAt }
let version = 0;
let running = null;

export const switchWebSnapshot = (ip) => snapshots.get(ip) ?? null;
// Entra na chave do cache de /hosts: tabela nova aparece na próxima leitura
export const switchWebVersion = () => version;

// Um switch por vez; uma coleta só por vez
export function collectSwitchWeb(fetchImpl = fetch) {
  if (running) return running;
  running = (async () => {
    const cfg = await getSwitchWebConfig();
    if (!switchWebReady(cfg)) return;
    for (const ip of cfg.hosts) {
      const prev = snapshots.get(ip) ?? {};
      try {
        const text = await fetchMacTable(ip, cfg, fetchImpl);
        snapshots.set(ip, { text, at: new Date().toISOString(), error: null, errorAt: null });
      } catch (err) {
        // A tabela anterior continua valendo; o erro aparece no painel do switch
        snapshots.set(ip, { ...prev, error: err.message, errorAt: new Date().toISOString() });
        console.error(`[switch-web] ${ip}:`, err.message);
      }
    }
    version++;
  })().finally(() => { running = null; });
  return running;
}

export const resetSwitchWeb = () => { snapshots.clear(); version++; };
