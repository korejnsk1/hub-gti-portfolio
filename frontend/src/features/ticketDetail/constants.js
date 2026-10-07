export const CHAT_TAB_KEY = "hd_detail_tab";

export const TRANSITION_LABEL = {
  VIEWED: "Marcar como visualizado",
  EN_ROUTE: "Técnico a caminho",
  IN_SERVICE: "Iniciar atendimento",
  COMPLETED: "Concluir chamado",
};

export const TRANSITION_LABEL_REMOTE = {
  ...TRANSITION_LABEL,
  IN_SERVICE: "Iniciar atendimento remoto",
};

export const STATUS_DESC = {
  OPEN: "Chamado registrado, aguardando análise",
  VIEWED: "Técnico visualizou e atribuiu responsável",
  EN_ROUTE: "Técnico a caminho do departamento",
  IN_SERVICE: "Atendimento em andamento",
  COMPLETED: "Problema resolvido",
  PAUSADO: "Chamado pausado temporariamente",
  MANUTENCAO: "Aguardando manutenção",
};

export const NUCLEO_LABEL = {
  NMT: "NMT – Manutenção Técnica",
  NIR: "NIR – Infraestrutura e Redes",
  NSS: "NSS – Núcleo de Suporte e Sistemas",
};

export const DONE_STATUSES = ["COMPLETED", "CANCELADO"];
export const PAUSED_STATUSES = ["PAUSADO", "MANUTENCAO"];
export const RUNNING_STATUSES = ["OPEN", "VIEWED", "EN_ROUTE", "IN_SERVICE"];
// Técnico só conversa com o solicitante depois de colocar o chamado em atendimento
export const PRE_SERVICE_STATUSES = ["OPEN", "VIEWED", "EN_ROUTE"];
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

// Próximo passo "principal" do chamado, mostrado no cabeçalho. Concluir não é feito direto do
// cabeçalho porque exige causa e solução: ele leva ao cartão de próximo passo.
export function primaryTransition(ticket) {
  const next = (ticket.allowedNext ?? []).filter(
    (n) => !(n === "EN_ROUTE" && (ticket.isRemote || ticket.presential === false)),
  );
  return next.find((n) => n !== "COMPLETED" && n !== "VIEWED") ?? (next.includes("COMPLETED") ? "COMPLETED" : null);
}
