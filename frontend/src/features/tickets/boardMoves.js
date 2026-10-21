// Arrastar chamados entre as colunas do quadro: qual ação cada movimento dispara e por que um movimento
// não é possível. Espelha as regras do servidor (ticketStateMachine.js e os endpoints de pausa,
// retomada, cancelamento e reabertura); quem decide de fato continua sendo o servidor.
//
// Colunas (TICKET_BOARD_COLUMNS): OPEN · EM_ATENDIMENTO (VIEWED/EN_ROUTE/IN_SERVICE) ·
// PAUSADO (PAUSADO/MANUTENCAO) · COMPLETED · CANCELADO

const RUNNING = ["OPEN", "VIEWED", "EN_ROUTE", "IN_SERVICE"];
const PAUSED = ["PAUSADO", "MANUTENCAO"];
const CLOSED = ["COMPLETED", "CANCELADO"];
const ACTS = ["TECHNICIAN", "ADMIN"];
const PAUSES = ["TECHNICIAN", "ADMIN", "CHEFE_SETOR"];

// → { action: "start" | "pause" | "complete" | "cancel" | "reopen" } ou { reason }
export function ticketMove(t, fromKey, toKey, user) {
  if (fromKey === toKey) return { reason: null };
  const role = user?.role;
  const s = t.status;
  const onlyStaff = "Só técnicos e administradores mudam o status do chamado";

  // Soltar em Em atendimento = quem arrastou assume (se não for dele), retoma (se pausado) e inicia o
  // atendimento, numa ação só no servidor (POST /tickets/:id/start). Fora do escopo do técnico, o
  // servidor recusa e o cartão volta.
  if (toKey === "EM_ATENDIMENTO") {
    if (CLOSED.includes(s)) return { reason: "Para reabrir, solte em Aberto" };
    if (!ACTS.includes(role)) return { reason: "Só técnicos e administradores iniciam atendimento" };
    if (s === "OPEN" && t.approvalStatus === "PENDING") return { reason: "Aguardando aprovação do chefe" };
    if (s === "OPEN" && t.approvalStatus === "REJECTED") return { reason: "Reprovado pelo chefe" };
    return { action: "start" };
  }

  if (toKey === "PAUSADO") {
    if (!RUNNING.includes(s)) return { reason: CLOSED.includes(s) ? "Chamado encerrado" : "Só chamados em andamento podem ser pausados" };
    return PAUSES.includes(role) ? { action: "pause" } : { reason: onlyStaff };
  }

  if (toKey === "COMPLETED") {
    if (!ACTS.includes(role)) return { reason: onlyStaff };
    if (s === "IN_SERVICE") {
      if (role === "TECHNICIAN" && t.technician && t.technician.id !== user.id) return { reason: "Chamado atribuído a outro técnico" };
      return { action: "complete" };
    }
    if (s === "OPEN") return { reason: "Assuma o chamado antes de concluir" };
    if (s === "VIEWED" || s === "EN_ROUTE") return { reason: "Inicie o atendimento antes de concluir" };
    if (PAUSED.includes(s)) return { reason: "Retome o chamado antes de concluir" };
    return { reason: "Chamado encerrado" };
  }

  if (toKey === "CANCELADO") {
    if (!ACTS.includes(role)) return { reason: onlyStaff };
    if (CLOSED.includes(s)) return { reason: s === "COMPLETED" ? "Chamado concluído não pode ser cancelado" : "Já está cancelado" };
    return { action: "cancel" };
  }

  if (toKey === "OPEN") {
    if (CLOSED.includes(s)) return { action: "reopen" };
    return { reason: "Um chamado em andamento não volta para Aberto" };
  }

  return { reason: "Movimento não permitido" };
}

// Formato que o KanbanBoard espera: true, ou o motivo
export const ticketCanMove = (t, fromKey, toKey, user) => {
  const r = ticketMove(t, fromKey, toKey, user);
  return r.action ? true : (r.reason ?? false);
};

// O chamado tem itens do estoque para dar baixa ao concluir (escolha de tombos): só pela tela do chamado
export function hasInventoryRequests(extraData) {
  return Object.values(extraData || {})
    .flatMap((v) => (Array.isArray(v) ? v : [v]))
    .some((v) => v && typeof v === "object" && v.__type === "inventory_item" && v.itemId);
}
