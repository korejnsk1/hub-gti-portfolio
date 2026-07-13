export const OS_STATUS = {
  ABERTA:       "ABERTA",
  EM_ANDAMENTO: "EM_ANDAMENTO",
  CONCLUIDA:    "CONCLUIDA",
  CANCELADA:    "CANCELADA",
};

const TRANSITIONS = {
  ABERTA:       ["EM_ANDAMENTO", "CANCELADA"],
  EM_ANDAMENTO: ["CONCLUIDA",    "CANCELADA"],
  CONCLUIDA:    [],
  CANCELADA:    [],
};

export function canOsTransition(from, to) {
  return (TRANSITIONS[from] || []).includes(to);
}

export function allowedOsNext(from) {
  return TRANSITIONS[from] || [];
}

// Reabrir é uma transição especial — não aparece em allowedNext, mesma
// abordagem usada para reabertura de chamados (ticketStateMachine.js)
export function canOsReopen(status) {
  return status === "CONCLUIDA" || status === "CANCELADA";
}
