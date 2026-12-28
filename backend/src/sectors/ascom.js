// Modelo do módulo ASCOM (Assessoria de Comunicação) — pedidos de materiais gráficos.
// Substitui o Google Forms "Pedidos de Materiais Gráficos". É só a semente: cria o módulo na primeira
// subida (ver sectors/index.js); depois disso tudo é editado pela tela de configuração do módulo.

const staff = "staff";
const both = "both";
const edge = (to, by = staff, extra = {}) => ({ to, by, ...extra });

export default {
  code: "ASCOM",
  name: "ASCOM",
  prefix: "ASC",
  description: "Assessoria de Comunicação — banners, flyers, cards, adesivos e demais materiais gráficos",
  sortOrder: 1,
  // Categoria em que o catálogo inicial entra (a equipe cria outras depois)
  category: "Materiais gráficos",

  // Aviso e contato exibidos no topo do formulário de pedido (vieram do Google Forms)
  settings: {
    // Título da coluna do catálogo na tela "Abrir chamado"
    catalogTitle: "Solicitação de material gráfico",
    catalogLabel: "Materiais",
    itemLabel: "material",
    icon: "Megaphone",
    color: "#f97316",
    notice: "A ASCOM avaliará a adequação do formato, a viabilidade de produção e o prazo de atendimento. Solicitações com informações incompletas poderão retornar ao setor para complementação.",
    contact: { label: "Dúvidas? Fale com a ASCOM", phone: "(92) 90000-0000" },
  },

  // Fluxo PADRÃO do setor: a equipe pode editá-lo pela tela (Fluxo e status) e, depois disso, o deploy
  // não o sobrescreve mais.
  // initial = status de entrada · final = encerra a solicitação · done = conta como entregue nos relatórios
  // requesterNotice = aviso mostrado a quem pediu enquanto o pedido está nesse status
  statuses: [
    {
      key: "SOLICITADO", label: "Solicitado", color: "#3b82f6", initial: true,
      next: [
        edge("EM_ANALISE", staff, { label: "Iniciar análise" }),
        edge("EM_CRIACAO", staff, { label: "Iniciar criação" }),
        edge("AGUARDANDO_COMPLEMENTO", staff, { label: "Pedir complemento", requiresNote: true }),
        edge("RECUSADO", staff, { label: "Recusar", requiresNote: true, danger: true }),
        edge("CANCELADO", both, { label: "Cancelar", requiresNote: true, danger: true }),
      ],
    },
    {
      key: "EM_ANALISE", label: "Em análise", color: "#8b5cf6",
      next: [
        edge("EM_CRIACAO", staff, { label: "Iniciar criação" }),
        edge("AGUARDANDO_COMPLEMENTO", staff, { label: "Pedir complemento", requiresNote: true }),
        edge("RECUSADO", staff, { label: "Recusar", requiresNote: true, danger: true }),
        edge("CANCELADO", both, { label: "Cancelar", requiresNote: true, danger: true }),
      ],
    },
    {
      key: "AGUARDANDO_COMPLEMENTO", label: "Aguardando complemento", color: "#f59e0b",
      requesterNotice: "A ASCOM precisa de mais informações. Veja a conversa, responda ou anexe o que faltou e clique em “Complemento enviado”.",
      next: [
        edge("EM_ANALISE", both, { label: "Complemento enviado" }),
        edge("EM_CRIACAO", staff, { label: "Iniciar criação" }),
        edge("CANCELADO", both, { label: "Cancelar", requiresNote: true, danger: true }),
      ],
    },
    {
      key: "EM_CRIACAO", label: "Em criação", color: "#0ea5e9",
      next: [
        edge("AGUARDANDO_APROVACAO", staff, { label: "Enviar para aprovação" }),
        edge("AGUARDANDO_COMPLEMENTO", staff, { label: "Pedir complemento", requiresNote: true }),
        edge("CANCELADO", staff, { label: "Cancelar", requiresNote: true, danger: true }),
      ],
    },
    {
      key: "AGUARDANDO_APROVACAO", label: "Aguardando aprovação", color: "#f97316",
      requesterNotice: "A arte está pronta para a sua aprovação. Confira os arquivos entregues e aprove ou peça ajustes.",
      next: [
        edge("ARTE_APROVADA", both, { label: "Aprovar arte" }),
        edge("EM_CRIACAO", both, { label: "Solicitar ajustes", requiresNote: true }),
      ],
    },
    {
      key: "ARTE_APROVADA", label: "Arte aprovada", color: "#14b8a6",
      next: [
        edge("EM_PRODUCAO", staff, { label: "Enviar para produção" }),
        edge("CONCLUIDO", staff, { label: "Concluir" }),
      ],
    },
    {
      key: "EM_PRODUCAO", label: "Em produção", color: "#6366f1",
      next: [edge("CONCLUIDO", staff, { label: "Concluir" })],
    },
    {
      key: "CONCLUIDO", label: "Concluído", color: "#16a34a", final: true, done: true,
      next: [edge("EM_CRIACAO", staff, { label: "Reabrir", requiresNote: true })],
    },
    { key: "RECUSADO", label: "Recusado", color: "#dc2626", final: true, next: [] },
    { key: "CANCELADO", label: "Cancelado", color: "#6b7280", final: true, next: [] },
  ],

  // `semantic` liga o campo a uma coluna indexada de SectorRequest (filtro, calendário, relatórios).
  // `prefill` sugere o valor a partir do perfil de quem pede. `showWhen.typeName` só exibe o campo
  // para aquele item do catálogo; `onlyIfType: "requiresQuantity"` só para itens impressos. Esses dois
  // são do formato antigo: na primeira subida viram `showWhen.typeIds` (ver upgradeFormV2 em index.js).
  // `highlight` mostra a resposta nos cartões do painel e vira filtro e gráfico nos relatórios.
  formFields: [
    {
      key: "secretaria", label: "Secretaria Executiva", type: "select", required: true, highlight: true,
      options: ["SEDH", "SEDCA", "SECID", "SEPM", "SEADPI"],
    },
    { key: "setor", label: "Setor / Departamento / Gerência", type: "text", required: true, prefill: "department", highlight: true },
    { key: "responsavelNome", label: "Nome do responsável", type: "text", required: true, prefill: "name", help: "Quem a ASCOM deve procurar para tirar dúvidas." },
    { key: "responsavelContato", label: "Contato do responsável", type: "text", required: true, prefill: "phone", help: "Telefone ou WhatsApp." },
    { key: "memorando", label: "Número do memorando ou processo", type: "text", required: true },
    {
      key: "tipoOutro", label: "Qual material?", type: "text", required: true,
      showWhen: { typeName: "Outro" }, help: "Descreva o material e o tamanho desejado.",
    },
    {
      key: "conteudo", label: "Conteúdo do material", type: "textarea", required: true,
      help: "Informe: o que precisa constar (todas as informações obrigatórias) · texto completo para a arte · informações em destaque (data, horário, local, inscrições, serviços) · complementares (endereço, telefone, link, QR Code, programação) · o que deve ser incluído ou evitado.",
    },
    { key: "conteudoArquivos", label: "Arquivos do conteúdo", type: "files", help: "Textos, imagens e demais arquivos que devem constar na arte." },
    { key: "cores", label: "Preferências de cores", type: "text", required: true },
    { key: "referencias", label: "Referências visuais", type: "files", help: "Exemplos ou materiais anteriores. Links podem ir em Observações." },
    { key: "logos", label: "Logos parceiras", type: "files", help: "Se houver." },
    { key: "quantidade", label: "Quantidade", type: "number", min: 1, semantic: "quantity", onlyIfType: "requiresQuantity", help: "Somente para materiais impressos." },
    { key: "dataEntrega", label: "Data de entrega da arte", type: "date", required: true, semantic: "deliveryDate" },
    { key: "dataEvento", label: "Data do evento", type: "date", required: true, semantic: "eventDate" },
    { key: "observacoes", label: "Observações", type: "textarea" },
  ],

  // Fotos: cadastradas pela tela do catálogo (as de exemplo não acompanham esta versão)
  types: [
    { name: "Banner", specs: "90 x 120 cm", photo: "banner", requiresQuantity: true },
    { name: "Lona para Backdrop", photo: "lona-backdrop", requiresQuantity: true },
    { name: "Faixa", photo: "faixa", requiresQuantity: true },
    { name: "Flyer / Panfleto", specs: "Apenas frente ou frente e verso", photo: "flyer", requiresQuantity: true },
    { name: "Folder", specs: "2 dobras, conforme as imagens", photo: "folder", gallery: ["folder-dentro"], requiresQuantity: true },
    { name: "Cartaz", specs: "Tamanho A3 (equivale a 2 folhas de A4)", photo: "cartaz-a3", requiresQuantity: true },
    { name: "Adesivos", specs: "Diversos tamanhos", photo: "adesivo", gallery: ["adesivo-2"], requiresQuantity: true },
    { name: "Credencial", photo: "credencial", requiresQuantity: true },
    { name: "Ventarola", photo: "ventarola", requiresQuantity: true },
    { name: "Convite Institucional", photo: "convite-institucional" },
    { name: "Card para Rede Social", photo: "card-rede-social" },
    { name: "Card para WhatsApp", photo: "card-whatsapp" },
    { name: "Certificado", photo: "certificado", requiresQuantity: true },
    { name: "Cartilha", specs: "A5 (equivale à metade de uma folha A4)", photo: "cartilha-a5", requiresQuantity: true },
    { name: "Bloco de Notas", specs: "15 cm x 10 cm", photo: "bloco-notas", requiresQuantity: true },
    { name: "Outro", specs: "Material não listado — descreva no pedido" },
  ],
};
