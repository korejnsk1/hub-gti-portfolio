import { useSyncExternalStore } from "react";
import { api } from "../../../lib/api";

// Sessão do Gerenciamento AD. Fica só na memória da página: recarregar, sair ou ficar parado o tempo
// configurado em Sistema › Zabbix / AD desconecta. O login é sempre o CPF do cadastro no HUB; a senha
// nunca entra aqui. No modo "ldaps" ela vai só no POST /ad/session: o servidor faz o bind, descarta a
// senha e devolve um token que só vale enquanto a conexão LDAPS dele estiver aberta.

const OUT = { status: "out", mode: null, token: null, account: null, since: null, lastActivity: null, error: null, notice: null };
const PING_MS = 60000;
let state = OUT;
let lastPing = 0;
const listeners = new Set();

function publish(next) {
  state = next;
  listeners.forEach((l) => l());
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const digits = (v) => String(v ?? "").replace(/\D/g, "");

export const adHeaders = () => (state.token ? { "X-AD-Session": state.token } : {});

export async function adLogin(password, { mode, myCpf, findAccount } = {}) {
  const sam = digits(myCpf);
  if (sam.length !== 11) {
    publish({ ...OUT, error: "Seu cadastro no HUB não tem CPF: peça para um administrador completar" });
    return false;
  }
  if (!password) {
    publish({ ...OUT, error: "Informe a senha do AD" });
    return false;
  }
  publish({ ...OUT, status: "connecting" });

  if (mode === "ldaps") {
    try {
      const { data } = await api.post("/ad/session", { password });
      const now = Date.now();
      lastPing = now;
      publish({ ...OUT, status: "in", mode, token: data.token, account: data.account, since: now, lastActivity: now });
      return true;
    } catch (ex) {
      publish({ ...OUT, error: ex.response?.data?.error || "Não foi possível entrar no AD" });
      return false;
    }
  }

  // Modo de demonstração (mock): qualquer senha entra, inclusive nas contas que aparecem desabilitadas ou
  // bloqueadas no diretório de exemplo; só a senha "errada" mostra o erro de credencial, para ver a mensagem.
  await delay(700);
  if (password === "errada") {
    publish({ ...OUT, error: "Senha do AD incorreta" });
    return false;
  }
  const account = findAccount?.(sam);
  const now = Date.now();
  publish({ ...OUT, status: "in", mode: "mock", account: { sam, name: account?.name ?? sam, dn: account?.dn ?? null }, since: now, lastActivity: now });
  return true;
}

export function adLogout(notice = null) {
  const headers = adHeaders();
  if (headers["X-AD-Session"]) api.delete("/ad/session", { headers }).catch(() => {});
  publish({ ...OUT, notice });
}

// Chamada à API do AD com o token da sessão; sessão que o servidor já encerrou volta para o login
export async function adGet(url) {
  try {
    return (await api.get(url, { headers: adHeaders() })).data;
  } catch (ex) {
    if (ex.response?.data?.code === "AD_SESSION_EXPIRED") adLogout(ex.response.data.error);
    throw ex;
  }
}

export async function adPost(url, body) {
  try {
    return (await api.post(url, body, { headers: adHeaders() })).data;
  } catch (ex) {
    if (ex.response?.data?.code === "AD_SESSION_EXPIRED") adLogout(ex.response.data.error);
    throw ex;
  }
}

// Chamado em cliques e teclas dentro da aba; no máximo uma atualização a cada 20 s. No modo "ldaps"
// avisa o servidor no máximo uma vez por minuto, para a conexão com o AD não cair com a pessoa usando a tela.
export function touchAd() {
  if (state.status !== "in") return;
  const now = Date.now();
  if (now - state.lastActivity > 20000) publish({ ...state, lastActivity: now });
  if (state.mode === "ldaps" && now - lastPing > PING_MS) {
    lastPing = now;
    adGet("/ad/session").catch(() => {});
  }
}

export function checkAdIdle(idleMin, now = Date.now()) {
  if (state.status === "in" && now - state.lastActivity > idleMin * 60000) {
    adLogout(`Sessão do AD encerrada após ${idleMin} minutos sem uso`);
  }
}

const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useAdSession = () => useSyncExternalStore(subscribe, () => state);
