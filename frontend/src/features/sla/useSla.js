import { useMemo, useSyncExternalStore } from "react";
import { api } from "../../lib/api";
import { serverNow } from "../../lib/serverTime";
import { compileCalendar, slaView } from "./slaCore";

// Política de SLA para as telas (GET /config), lida uma vez por carregamento e compartilhada por todos os cartões.
// Desligado = nenhuma tela mostra prazo. O servidor é quem grava os prazos; aqui é só exibição.

const OFF = { enabled: false, cal: compileCalendar({ mode: "24X7" }), warnPct: 75, goalPct: 90, showToRequester: false };
let state = OFF;
let pending = null;
const listeners = new Set();

export function loadSla({ force = false } = {}) {
  if (pending && !force) return pending;
  pending = api.get("/config")
    .then((r) => {
      const s = r.data.sla;
      state = s ? { ...s, cal: compileCalendar(s.calendar) } : OFF;
      listeners.forEach((l) => l());
    })
    .catch(() => { pending = null; });
  return pending;
}

function subscribe(listener) {
  listeners.add(listener);
  loadSla();
  return () => listeners.delete(listener);
}

export const useSla = () => useSyncExternalStore(subscribe, () => state);

export const viewFor = (sla, ticket, now = serverNow()) => (sla.enabled ? slaView(ticket, now, sla.cal, sla.warnPct) : null);

// Situação do chamado agora. Quem usa precisa re-renderizar com o tempo (useServerTick na tela).
export function useSlaView(ticket) {
  const sla = useSla();
  return viewFor(sla, ticket);
}

// Map id → situação de uma lista; null com o SLA desligado. Refeito quando a lista, a política ou o minuto mudam.
export function useSlaViews(tickets, minuteTick) {
  const sla = useSla();
  return useMemo(() => {
    if (!sla.enabled) return null;
    const now = serverNow();
    return new Map(tickets.map((t) => [t.id, viewFor(sla, t, now)]));
  }, [tickets, sla, minuteTick]); // eslint-disable-line react-hooks/exhaustive-deps
}
