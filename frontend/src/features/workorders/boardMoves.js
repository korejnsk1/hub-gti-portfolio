// Arrastar OS entre as colunas do quadro: qual ação cada movimento dispara e por que um movimento não é
// possível. Espelha osStateMachine.js e as checagens de transitionWorkOrder no servidor (autorização,
// termo de recebimento); o que só o servidor sabe (pré-visita, itens de evento) volta como erro.

const OPEN = ["ABERTA", "EM_ANDAMENTO"];
const CLOSED = ["CONCLUIDA", "CANCELADA"];

// → { action: "start" | "conclude" | "cancel" | "reopen" } ou { reason }. `rules` = useOsRules()
export function osMove(os, fromKey, toKey, rules = {}) {
  if (fromKey === toKey) return { reason: null };
  const s = os.status;

  if (toKey === "EM_ANDAMENTO") {
    if (s === "ABERTA") {
      if (os.authorizationStatus === "PENDING") return { reason: "Aguardando autorização" };
      if (os.authorizationStatus === "REJECTED") return { reason: "Autorização recusada" };
      return { action: "start" };
    }
    if (CLOSED.includes(s)) return { reason: "Para reabrir, solte em Aberta" };
  }

  if (toKey === "CONCLUIDA") {
    if (s === "EM_ANDAMENTO") {
      if (rules.requireTeam && !os.tecnicos?.length) return { reason: "Adicione um técnico à equipe antes de concluir" };
      if (os.deliveryTermStatus === "PENDING") return { reason: "Aguardando aceite do termo" };
      return { action: "conclude" };
    }
    if (s === "ABERTA") return { reason: "Inicie a OS antes de concluir" };
    return { reason: "OS cancelada" };
  }

  if (toKey === "CANCELADA") {
    if (OPEN.includes(s)) return { action: "cancel" };
    return { reason: "OS concluída não pode ser cancelada" };
  }

  if (toKey === "ABERTA") {
    if (CLOSED.includes(s)) return { action: "reopen" };
    return { reason: "Uma OS em andamento não volta para Aberta" };
  }

  return { reason: "Movimento não permitido" };
}

export const osCanMove = (os, fromKey, toKey, rules) => {
  const r = osMove(os, fromKey, toKey, rules);
  return r.action ? true : (r.reason ?? false);
};
