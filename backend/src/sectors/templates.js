import { STARTER_FLOW, STARTER_FORM } from "../utils/sectorSettings.js";

// Modelos de partida para um módulo novo (assistente em Configurações › Módulos). Cada um traz fluxo,
// formulário, textos, catálogo com itens de exemplo e tags; tudo vira configuração do próprio módulo e
// o gestor edita depois. Ícone e cor vêm da identidade escolhida no assistente, não do modelo.

const staff = "staff";
const both = "both";
const edge = (to, by = staff, extra = {}) => ({ to, by, ...extra });
const cancel = (by = both) => edge("CANCELADO", by, { label: "Cancelar", requiresNote: true, danger: true });
const CANCELADO = { key: "CANCELADO", label: "Cancelado", color: "#6b7280", final: true, next: [] };

const WAITING_NOTICE = "Precisamos de mais informações. Responda pela conversa (ou anexe o que faltou) e clique no botão para devolver o pedido à equipe.";

export const TEMPLATES = [
  {
    key: "blank",
    name: "Em branco",
    summary: "Fluxo simples e um campo de descrição. Você monta o restante.",
    settings: {},
    statuses: STARTER_FLOW,
    formFields: STARTER_FORM,
    categories: [{ name: "Geral", types: [] }],
    tags: [],
  },
  {
    key: "material",
    name: "Pedido de material",
    summary: "Para quem produz ou entrega itens: quantidade, data de entrega e retirada.",
    settings: {
      catalogLabel: "Materiais", itemLabel: "material", catalogTitle: "Qual material você precisa?",
      flagPresets: ["Aguardando fornecedor", "Aguardando estoque"],
    },
    statuses: [
      {
        key: "SOLICITADO", label: "Solicitado", color: "#3b82f6", initial: true,
        next: [
          edge("EM_ANALISE", staff, { label: "Iniciar análise" }),
          edge("AGUARDANDO_SOLICITANTE", staff, { label: "Pedir complemento", requiresNote: true }),
          edge("RECUSADO", staff, { label: "Recusar", requiresNote: true, danger: true }),
          cancel(),
        ],
      },
      {
        key: "EM_ANALISE", label: "Em análise", color: "#8b5cf6",
        next: [
          edge("EM_PRODUCAO", staff, { label: "Iniciar produção" }),
          edge("AGUARDANDO_SOLICITANTE", staff, { label: "Pedir complemento", requiresNote: true }),
          edge("RECUSADO", staff, { label: "Recusar", requiresNote: true, danger: true }),
          cancel(),
        ],
      },
      {
        key: "AGUARDANDO_SOLICITANTE", label: "Aguardando solicitante", color: "#f59e0b", requesterNotice: WAITING_NOTICE,
        next: [edge("EM_ANALISE", both, { label: "Complemento enviado" }), cancel()],
      },
      {
        key: "EM_PRODUCAO", label: "Em produção", color: "#0ea5e9",
        next: [edge("PRONTO", staff, { label: "Marcar como pronto" }), cancel(staff)],
      },
      {
        key: "PRONTO", label: "Pronto para retirada", color: "#14b8a6",
        requesterNotice: "Seu pedido está pronto. Combine a retirada com a equipe pela conversa.",
        next: [edge("ENTREGUE", staff, { label: "Confirmar entrega" })],
      },
      {
        key: "ENTREGUE", label: "Entregue", color: "#16a34a", final: true, done: true,
        next: [edge("EM_PRODUCAO", staff, { label: "Reabrir", requiresNote: true })],
      },
      { key: "RECUSADO", label: "Recusado", color: "#dc2626", final: true, next: [] },
      CANCELADO,
    ],
    formFields: [
      { key: "quantidade", label: "Quantidade", type: "number", required: true, min: 1, semantic: "quantity", highlight: true },
      { key: "dataEntrega", label: "Para quando você precisa?", type: "date", required: true, semantic: "deliveryDate", highlight: true },
      { key: "localEntrega", label: "Local de entrega ou retirada", type: "text" },
      { key: "responsavel", label: "Quem vai receber", type: "text", required: true, prefill: "name" },
      { key: "contato", label: "Telefone para contato", type: "text", required: true, prefill: "phone" },
      { key: "observacoes", label: "Observações", type: "textarea" },
    ],
    categories: [{
      name: "Materiais",
      types: [
        { name: "Material de expediente", specs: "Exemplo — edite ou substitua pelos itens reais", slaHours: 72 },
        { name: "Material sob medida", specs: "Exemplo — descreva o tamanho e o acabamento", instructions: "Informe nas observações as medidas e o acabamento desejados.", slaHours: 120 },
      ],
    }],
    tags: [{ label: "Urgente", color: "#dc2626" }, { label: "Recorrente", color: "#8b5cf6" }],
  },
  {
    key: "service",
    name: "Prestação de serviço",
    summary: "Para atendimentos e serviços: descrição, local, data desejada e anexos.",
    settings: {
      catalogLabel: "Serviços", itemLabel: "serviço", catalogTitle: "Qual serviço você precisa?",
      flagPresets: ["Aguardando terceiros"],
    },
    statuses: [
      {
        key: "SOLICITADO", label: "Solicitado", color: "#3b82f6", initial: true,
        next: [
          edge("EM_ATENDIMENTO", staff, { label: "Iniciar atendimento" }),
          edge("AGUARDANDO_SOLICITANTE", staff, { label: "Pedir informações", requiresNote: true }),
          cancel(),
        ],
      },
      {
        key: "EM_ATENDIMENTO", label: "Em atendimento", color: "#0ea5e9",
        next: [
          edge("AGUARDANDO_SOLICITANTE", staff, { label: "Pedir informações", requiresNote: true }),
          edge("CONCLUIDO", staff, { label: "Concluir" }),
          cancel(staff),
        ],
      },
      {
        key: "AGUARDANDO_SOLICITANTE", label: "Aguardando solicitante", color: "#f59e0b", requesterNotice: WAITING_NOTICE,
        next: [edge("EM_ATENDIMENTO", both, { label: "Informações enviadas" }), cancel()],
      },
      {
        key: "CONCLUIDO", label: "Concluído", color: "#16a34a", final: true, done: true,
        next: [edge("EM_ATENDIMENTO", staff, { label: "Reabrir", requiresNote: true })],
      },
      CANCELADO,
    ],
    formFields: [
      { key: "descricao", label: "Descreva o que você precisa", type: "textarea", required: true },
      { key: "local", label: "Local do atendimento", type: "text", prefill: "department", highlight: true },
      { key: "dataDesejada", label: "Data desejada", type: "date", semantic: "deliveryDate", highlight: true },
      { key: "contato", label: "Telefone para contato", type: "text", required: true, prefill: "phone" },
      { key: "anexos", label: "Arquivos de apoio", type: "files", help: "Fotos, documentos ou o que ajudar a entender o pedido." },
    ],
    categories: [{
      name: "Serviços",
      types: [
        { name: "Atendimento geral", specs: "Exemplo — edite ou substitua pelos serviços reais", slaHours: 48 },
        { name: "Orientação ou consulta", specs: "Exemplo — dúvidas e pareceres rápidos", slaHours: 24, priority: "LOW" },
      ],
    }],
    tags: [{ label: "Prioritário", color: "#dc2626" }],
  },
  {
    key: "approval",
    name: "Solicitação com aprovação",
    summary: "O chefe de quem pede aprova antes da equipe começar; há opção de dupla aprovação.",
    settings: {
      catalogLabel: "Solicitações", itemLabel: "solicitação", catalogTitle: "O que você quer solicitar?",
    },
    statuses: [
      {
        key: "SOLICITADO", label: "Solicitado", color: "#3b82f6", initial: true,
        next: [edge("EM_ANALISE", staff, { label: "Iniciar análise" }), cancel()],
      },
      {
        key: "EM_ANALISE", label: "Em análise", color: "#8b5cf6",
        next: [
          edge("DEFERIDO", staff, { label: "Deferir" }),
          edge("INDEFERIDO", staff, { label: "Indeferir", requiresNote: true, danger: true }),
          edge("AGUARDANDO_SOLICITANTE", staff, { label: "Pedir documentos", requiresNote: true }),
        ],
      },
      {
        key: "AGUARDANDO_SOLICITANTE", label: "Aguardando documentos", color: "#f59e0b", requesterNotice: WAITING_NOTICE,
        next: [edge("EM_ANALISE", both, { label: "Documentos enviados" }), cancel()],
      },
      { key: "DEFERIDO", label: "Deferido", color: "#16a34a", final: true, done: true, next: [] },
      { key: "INDEFERIDO", label: "Indeferido", color: "#dc2626", final: true, next: [] },
      CANCELADO,
    ],
    formFields: [
      { key: "justificativa", label: "Justificativa", type: "textarea", required: true },
      { key: "processo", label: "Número do processo ou memorando", type: "text", highlight: true },
      { key: "dataLimite", label: "Prazo necessário", type: "date", semantic: "deliveryDate", highlight: true },
      { key: "documentos", label: "Documentos", type: "documents", help: "Ofícios, memorandos, formulários e demais documentos do pedido." },
    ],
    categories: [{
      name: "Solicitações",
      types: [
        { name: "Solicitação padrão", specs: "Exemplo — aprovada pelo chefe de quem pede", requiresApproval: true, slaHours: 120 },
        { name: "Solicitação com dupla aprovação", specs: "Exemplo — chefe de quem pede e depois o gestor do módulo", requiresApproval: true, dualApproval: true, slaHours: 168 },
      ],
    }],
    tags: [],
  },
];

export const TEMPLATE_KEYS = TEMPLATES.map((t) => t.key);
export const getTemplate = (key) => TEMPLATES.find((t) => t.key === key) ?? null;
