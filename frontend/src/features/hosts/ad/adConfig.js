import { useSyncExternalStore } from "react";
import { api } from "../../../lib/api";
import { AD_DEFAULT_CONFIG } from "./adModel";

// Configuração do AD salva em Sistema › Zabbix / AD (GET /admin/ad), lida uma vez por carregamento e
// trocada na hora quando é salva lá. Sem resposta, vale o padrão (modo de demonstração).

let state = { loaded: false, error: null, config: AD_DEFAULT_CONFIG };
let pending = null;
const listeners = new Set();

function publish(next) {
  state = next;
  listeners.forEach((l) => l());
}

export function loadAdConfig({ force = false } = {}) {
  if (pending && !force) return pending;
  pending = api.get("/admin/ad")
    .then((r) => publish({ loaded: true, error: null, config: { ...AD_DEFAULT_CONFIG, ...r.data } }))
    .catch((ex) => { pending = null; publish({ loaded: true, error: ex.response?.data?.error || "Não foi possível carregar a configuração do AD", config: state.config }); });
  return pending;
}

export function setAdConfig(config) {
  publish({ loaded: true, error: null, config: { ...AD_DEFAULT_CONFIG, ...config } });
}

function subscribe(l) {
  listeners.add(l);
  loadAdConfig();
  return () => listeners.delete(l);
}

export const useAdConfig = () => useSyncExternalStore(subscribe, () => state);
