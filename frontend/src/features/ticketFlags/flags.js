import { useEffect, useState } from "react";
import { api } from "../../lib/api";

// Flags de pausa do chamado: as duas padrão ("Pausado" e "Em manutenção", status próprios) e as
// criadas pelo ADMIN em Configurações › Flags de chamado, que pausam o chamado em PAUSADO com o nome
// e a cor delas. Cada tela que abre a escolha busca a lista de novo (flag criada em outra aba aparece);
// enquanto isso mostra a que já tinha.

export const BUILT_IN_FLAGS = [
  { key: "pause", label: "Pausado", color: "#71717a", description: "Pausa comum: o SLA para até retomar." },
  { key: "maintenance", label: "Em manutenção", color: "#f97316", description: "Equipamento em manutenção (interna ou externa)." },
];

let cache = null;
const listeners = new Set();

function load() {
  cache ??= api.get("/ticket-flags").then((r) => r.data).catch(() => { cache = null; return []; });
  return cache;
}

export function invalidateTicketFlags() {
  cache = null;
  listeners.forEach((fn) => fn());
}

// Opções para escolher ao pausar: as padrão primeiro, depois as personalizadas ativas, na ordem
export function useTicketFlagOptions() {
  const [custom, setCustom] = useState([]);
  useEffect(() => {
    let alive = true;
    let fresh = false;
    const refresh = () => load().then((list) => { fresh = true; if (alive) setCustom(list); });
    const previous = cache;
    cache = null;
    refresh();
    previous?.then((list) => { if (alive && !fresh) setCustom(list); });
    listeners.add(refresh);
    return () => { alive = false; listeners.delete(refresh); };
  }, []);
  return [...BUILT_IN_FLAGS, ...custom.map((f) => ({ key: `flag:${f.id}`, id: f.id, label: f.label, color: f.color, description: f.description }))];
}

// A mesma chamada da tela do chamado, do quadro e do lote
export function pauseWithFlag(ticketId, option, reason) {
  const body = { reason: reason?.trim() || undefined };
  if (option.key === "maintenance") return api.post(`/tickets/${ticketId}/maintenance`, body);
  return api.post(`/tickets/${ticketId}/pause`, option.id ? { ...body, flagId: option.id } : body);
}

// Chamado já pausado: troca a flag (e o motivo) sem retomar — a pausa segue contando desde o início
export function changePauseFlag(ticketId, option, reason) {
  const kind = option.key === "maintenance" ? "maintenance" : option.id ? "flag" : "pause";
  return api.patch(`/tickets/${ticketId}/pause-flag`, { kind, flagId: option.id, reason: reason ?? "" });
}

// Flag atual de um chamado pausado, na chave das opções
export const currentFlagKey = (t) => (t.status === "MANUTENCAO" ? "maintenance" : t.pauseFlag ? `flag:${t.pauseFlag.id}` : "pause");

export const pausedToast = (option) => (option.key === "maintenance" ? "Chamado em manutenção" : option.key === "pause" ? "Chamado pausado" : `Chamado pausado: ${option.label}`);
