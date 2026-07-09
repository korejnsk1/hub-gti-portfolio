export const STATUS = {
  OPEN: "OPEN",
  VIEWED: "VIEWED",
  EN_ROUTE: "EN_ROUTE",
  IN_SERVICE: "IN_SERVICE",
  COMPLETED: "COMPLETED",
  CANCELADO: "CANCELADO",
  PAUSADO: "PAUSADO",
  MANUTENCAO: "MANUTENCAO",
};

export const STATUS_LABEL_PT = {
  OPEN: "Aberto",
  VIEWED: "Visualizado",
  EN_ROUTE: "Técnico a caminho",
  IN_SERVICE: "Em atendimento",
  COMPLETED: "Concluído",
  CANCELADO: "Cancelado",
  PAUSADO: "Pausado",
  MANUTENCAO: "Em manutenção",
};

// Status a partir dos quais um chamado pode ser pausado ou colocado em manutenção
export const ACTIVE_STATUSES = ["OPEN", "VIEWED", "EN_ROUTE", "IN_SERVICE"];

const TRANSITIONS = {
  OPEN: ["VIEWED"],
  VIEWED: ["EN_ROUTE", "IN_SERVICE"],
  EN_ROUTE: ["IN_SERVICE"],
  IN_SERVICE: ["COMPLETED"],
  COMPLETED: [],
  CANCELADO: [],
  PAUSADO: [],
  MANUTENCAO: [],
};

// Reabrir é uma transição especial — não aparece em allowedNext (para técnicos)
export function canReopen(status) {
  return status === "COMPLETED" || status === "CANCELADO";
}

// Pausar/colocar em manutenção — só a partir de um status ativo
export function canPause(status) {
  return ACTIVE_STATUSES.includes(status);
}

// Retomar — só a partir de PAUSADO ou MANUTENCAO
export function canResume(status) {
  return status === "PAUSADO" || status === "MANUTENCAO";
}

export function canTransition(from, to) {
  return (TRANSITIONS[from] || []).includes(to);
}

export function allowedNext(from) {
  return TRANSITIONS[from] || [];
}
