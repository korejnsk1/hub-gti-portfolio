import { useSyncExternalStore } from "react";

// Sessão do Gerenciamento AD. Fica só na memória da página: recarregar, sair ou ficar parado o tempo
// configurado em Sistema › Zabbix / AD desconecta. A senha nunca entra aqui — vai só para a verificação do login
// e é descartada; na API real o servidor faz o bind LDAPS a cada pedido e também não a guarda.

const OUT = { status: "out", account: null, since: null, lastActivity: null, error: null, notice: null };
let state = OUT;
const listeners = new Set();

function publish(next) {
  state = next;
  listeners.forEach((l) => l());
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

// Modo de demonstração (mock): toda conta entra, inclusive as que aparecem desabilitadas ou bloqueadas
// no diretório de exemplo; só a senha "errada" mostra o erro de credencial, para ver a mensagem.
export async function adLogin(login, password, findAccount) {
  const sam = String(login ?? "").replace(/\D/g, "") || String(login ?? "").trim();
  if (!sam || !password) {
    publish({ ...OUT, error: "Informe o login e a senha do AD" });
    return false;
  }
  publish({ ...OUT, status: "connecting" });
  await delay(700);
  const account = findAccount?.(sam);
  if (password === "errada") {
    publish({ ...OUT, error: "Login ou senha do AD incorretos" });
    return false;
  }
  const now = Date.now();
  publish({ status: "in", account: { sam, name: account?.name ?? sam, dn: account?.dn ?? null }, since: now, lastActivity: now, error: null, notice: null });
  return true;
}

export function adLogout(notice = null) {
  publish({ ...OUT, notice });
}

// Chamado em cliques e teclas dentro da aba; no máximo uma atualização a cada 20 s
export function touchAd() {
  if (state.status !== "in") return;
  const now = Date.now();
  if (now - state.lastActivity > 20000) publish({ ...state, lastActivity: now });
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
