import { useSyncExternalStore } from "react";
import { api } from "../../lib/api";

// Liga/desliga do módulo Hosts (Configurações › Sistema › Zabbix / AD), lido do GET /config uma vez
// por carregamento e compartilhado pelo menu, pela rota e pela tela de configuração.

export const HOSTS_FLAG_KEY = "HOSTS_ENABLED";

let state = { loaded: false, enabled: false };
let pending = null;
const listeners = new Set();

function publish(next) {
  state = next;
  listeners.forEach((l) => l());
}

export function loadHostsModule({ force = false } = {}) {
  if (pending && !force) return pending;
  pending = api.get("/config")
    .then((r) => publish({ loaded: true, enabled: !!r.data.hostsEnabled }))
    .catch(() => { pending = null; publish({ loaded: true, enabled: state.enabled }); });
  return pending;
}

// Depois de salvar na configuração: menu e rota mudam na hora, sem esperar outro GET
export function setHostsModuleEnabled(enabled) {
  publish({ loaded: true, enabled });
}

function subscribe(listener) {
  listeners.add(listener);
  loadHostsModule();
  return () => listeners.delete(listener);
}

export const useHostsModule = () => useSyncExternalStore(subscribe, () => state);
