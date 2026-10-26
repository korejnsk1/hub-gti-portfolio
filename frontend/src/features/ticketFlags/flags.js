import { useEffect, useState } from "react";
import { api } from "../../lib/api";

// Flags de pausa do chamado: as duas padrão ("Pausado" e "Em manutenção", status próprios) e as
// criadas pelo ADMIN em Configurações › Flags de chamado, que pausam o chamado em PAUSADO com o nome
// e a cor delas. Também o catálogo das flags de OS (etiquetas que separam as OS no painel).

export const BUILT_IN_FLAGS = [
  // Pausa comum, sem etiqueta: é a opção marcada ao pausar (o status e a coluna já dizem "Pausado")
  { key: "pause", label: "Nenhuma flag", filterLabel: "Pausado sem flag", color: "#71717a", none: true, description: "Só pausa, sem etiqueta: o SLA para até retomar." },
  { key: "maintenance", label: "Em manutenção", color: "#f97316", description: "Equipamento em manutenção (interna ou externa)." },
];

// Catálogo de flags vindo de um endpoint (chamados: /ticket-flags; OS: /os-flag-types). Cada tela que
// usa a lista busca de novo ao abrir — mostra a anterior enquanto a nova chega — e a tela de
// administração avisa quando algo muda.
function createCatalog(url) {
  let cache = null;
  const listeners = new Set();
  const load = () => (cache ??= api.get(url).then((r) => r.data).catch(() => { cache = null; return []; }));
  function invalidate() {
    cache = null;
    listeners.forEach((fn) => fn());
  }
  function useList() {
    const [list, setList] = useState([]);
    useEffect(() => {
      let alive = true;
      let fresh = false;
      const refresh = () => load().then((l) => { fresh = true; if (alive) setList(l); });
      const previous = cache;
      cache = null;
      refresh();
      previous?.then((l) => { if (alive && !fresh) setList(l); });
      listeners.add(refresh);
      return () => { alive = false; listeners.delete(refresh); };
    }, []);
    return list;
  }
  return { useList, invalidate };
}

const ticketCatalog = createCatalog("/ticket-flags");
const osCatalog = createCatalog("/os-flag-types");
export const invalidateTicketFlags = ticketCatalog.invalidate;
export const invalidateOsFlagTypes = osCatalog.invalidate;
// Flags de OS ativas do catálogo, na ordem
export const useOsFlagTypes = osCatalog.useList;

// Opções para escolher ao pausar: as padrão primeiro, depois as personalizadas ativas, na ordem
export function useTicketFlagOptions() {
  const custom = ticketCatalog.useList();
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
