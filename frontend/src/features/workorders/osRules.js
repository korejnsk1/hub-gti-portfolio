import { useSyncExternalStore } from "react";
import { api } from "../../lib/api";

// Regras de OS ligadas em Configurações › Sistema (GET /config), lidas uma vez por carregamento da página e
// compartilhadas por todos os cartões. O servidor confere de novo a cada ação; aqui é só o que mostrar.

let rules = { workTime: false, requireTeam: false };
let pending = null;
const listeners = new Set();

export function loadOsRules({ force = false } = {}) {
  if (pending && !force) return pending;
  pending = api.get("/config")
    .then((r) => {
      rules = { workTime: !!r.data.osWorkTimeEnabled, requireTeam: !!r.data.osRequireTeam };
      listeners.forEach((l) => l());
    })
    .catch(() => { pending = null; });
  return pending;
}

function subscribe(listener) {
  listeners.add(listener);
  loadOsRules();
  return () => listeners.delete(listener);
}

export const useOsRules = () => useSyncExternalStore(subscribe, () => rules);
