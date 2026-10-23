export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
export const COUNTER_SUBCATEGORY_CODES = ["PRINTER_NO_PAPER", "PRINTER_TONER"];

export const PRIORITY_LABEL = { LOW: "Baixa", MEDIUM: "Média", HIGH: "Alta", URGENT: "Urgente" };

export const STEP_HINT = {
  OPEN: "Solicitação registrada",
  VIEWED: "Um técnico assumiu",
  EN_ROUTE: "Técnico a caminho",
  IN_SERVICE: "Atendimento em andamento",
  COMPLETED: "Problema resolvido",
  CANCELADO: "Chamado cancelado",
};

const firstName = (name) => (name ? name.trim().split(/\s+/)[0] : "");
const fmt = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// A frase que responde "e meu chamado?": o estado atual dito em palavras, não só em selo.
export function headline(t) {
  const tech = firstName(t.technician);
  if (t.status === "CANCELADO") return { title: "Chamado cancelado", sub: t.cancelNote ? null : "Este chamado foi encerrado sem atendimento." };
  if (t.approvalStatus === "REJECTED") return { title: "Solicitação reprovada", sub: "O Chefe de Setor não autorizou esta solicitação." };
  if (t.status === "COMPLETED") return { title: "Chamado concluído", sub: t.completedAt ? `Resolvido em ${fmt(t.completedAt)}` : "O problema foi resolvido." };
  if (t.status === "PAUSADO") return { title: t.pauseFlag ? `Chamado pausado: ${t.pauseFlag.label}` : "Chamado pausado", sub: "O atendimento será retomado em breve." };
  if (t.status === "MANUTENCAO") return { title: "Chamado em manutenção", sub: "Aguardando o reparo do equipamento." };
  if (t.approvalStatus === "PENDING") return { title: "Aguardando aprovação", sub: "A solicitação precisa da autorização do Chefe de Setor antes de seguir para a GTI." };
  if (t.status === "OPEN") return { title: "Recebemos sua solicitação", sub: "Aguardando um técnico assumir o chamado." };
  if (t.status === "VIEWED") return { title: tech ? `${tech} assumiu seu chamado` : "Um técnico assumiu seu chamado", sub: "O atendimento começa em breve." };
  if (t.status === "EN_ROUTE") return { title: tech ? `${tech} está a caminho` : "O técnico está a caminho", sub: "Aguarde no seu setor." };
  if (t.status === "IN_SERVICE") {
    return { title: tech ? `${tech} está atendendo você` : "Atendimento em andamento", sub: t.isRemote ? "Mantenha o AnyDesk aberto e aceite a conexão do técnico." : null };
  }
  return { title: "Chamado em andamento", sub: null };
}
