// Contrato do JSON enviado pelos webhooks de OS. A documentação (OS_WEBHOOK_FIELDS) e o
// exemplo exibidos em Config → Webhooks saem deste mesmo arquivo — o exemplo é gerado pela
// própria buildOsWebhookPayload — então o que a tela descreve e o que é enviado não divergem.

const STATUS_DESCRICAO = {
  ABERTA:       "Aberta",
  EM_ANDAMENTO: "Em Andamento",
  CONCLUIDA:    "Concluída",
  CANCELADA:    "Cancelada",
};

// Include do Prisma com exatamente o que o payload usa (sem imagens, histórico etc.)
export const osWebhookInclude = {
  tipo:      { select: { name: true, fields: true } },
  unit:      { select: { name: true } },
  createdBy: { select: { id: true, name: true } },
  recipient: { select: { id: true, name: true, telefone: true } },
  tecnicos:  { include: { user: { select: { id: true, name: true, matricula: true, email: true } } } },
  tickets:   { include: { ticket: { select: { id: true, ticketNumber: true, requesterName: true, department: true, status: true } } } },
  assets:    {
    include: {
      asset: {
        select: {
          id: true, tombo: true, hostname: true, status: true, setor: true, responsavel: true, attributes: true,
          subcategory: { select: { name: true, fields: true, category: { select: { name: true } } } },
        },
      },
    },
  },
};

// Campos dinâmicos (do tipo de OS ou da subcategoria do ativo) viram { chave: { rotulo, valor } }.
// Todas as chaves definidas aparecem, mesmo vazias (valor null), para que templates no destino
// não quebrem quando um campo não foi preenchido. Campos de imagem ficam de fora: são data URIs
// de vários MB.
function camposComRotulo(definicoes, valores) {
  const dados = valores && typeof valores === "object" ? valores : {};
  const out = {};
  for (const f of Array.isArray(definicoes) ? definicoes : []) {
    if (!f?.key || f.type === "image") continue;
    const v = dados[f.key];
    out[f.key] = { rotulo: f.label ?? f.key, valor: v === undefined || v === "" ? null : v };
  }
  return out;
}

// Link da OS no payload. Vem do CORS_ORIGIN (origem pública do frontend, definida no servidor)
// e não do header Origin da requisição, que o cliente pode forjar.
export function osWebhookBaseUrl() {
  const origin = process.env.CORS_ORIGIN?.trim();
  if (!origin || origin === "*") return null;
  try {
    return new URL(origin).origin;
  } catch {
    return null;
  }
}

export function buildOsWebhookPayload({ os, webhook, actor, baseUrl, now = new Date() }) {
  return {
    evento:       "os.webhook",
    enviadoEm:    now.toISOString(),
    webhook:      { id: webhook.id, texto: webhook.label },
    disparadoPor: actor ? { id: actor.id, nome: actor.name } : null,
    os: {
      id:              os.id,
      numero:          os.osNumber,
      link:            baseUrl ? `${baseUrl}/painel/os/${os.id}` : null,
      tipo:            os.tipo?.name ?? null,
      status:          os.status,
      statusDescricao: STATUS_DESCRICAO[os.status] ?? os.status,
      unidade:         os.unit?.name ?? null,
      problema:        os.problema ?? null,
      solucao:         os.solucao ?? null,
      relatorio:       os.relatorio ?? null,
      campos:          camposComRotulo(os.tipo?.fields, os.formData),
      criadaPor:       os.createdBy ? { id: os.createdBy.id, nome: os.createdBy.name } : null,
      criadaEm:        os.createdAt ?? null,
      iniciadaEm:      os.startedAt ?? null,
      concluidaEm:     os.concludedAt ?? null,
      canceladaEm:     os.cancelledAt ?? null,
    },
    tecnicos: (os.tecnicos ?? []).map(({ user: u }) => ({
      id:        u.id,
      nome:      u.name,
      matricula: u.matricula ?? null,
      email:     u.email ?? null,
    })),
    ativos: (os.assets ?? []).map(({ asset: a }) => ({
      id:           a.id,
      tombo:        a.tombo ?? null,
      hostname:     a.hostname ?? null,
      status:       a.status,
      setor:        a.setor ?? null,
      responsavel:  a.responsavel ?? null,
      categoria:    a.subcategory?.category?.name ?? null,
      subcategoria: a.subcategory?.name ?? null,
      atributos:    camposComRotulo(a.subcategory?.fields, a.attributes),
    })),
    chamados: (os.tickets ?? []).map(({ ticket: t }) => ({
      id:          t.id,
      numero:      t.ticketNumber,
      solicitante: t.requesterName ?? null,
      setor:       t.department ?? null,
      status:      t.status,
    })),
    destinatario: os.recipient
      ? { id: os.recipient.id, nome: os.recipient.name, telefone: os.recipient.telefone ?? null }
      : null,
    retiradaPor: os.guestRecipientName
      ? { nome: os.guestRecipientName, setor: os.guestRecipientSetor ?? null, contato: os.guestRecipientContact ?? null }
      : null,
  };
}

// GET: o mesmo payload vira pares [chave, valor] em notação de colchetes (os[numero],
// tecnicos[0][nome]) — formato que PHP, Express/qs, Laravel e n8n remontam como objeto, então
// o destino recebe a mesma estrutura do JSON. null vira valor vazio para a chave continuar
// presente; arrays e objetos vazios não geram parâmetro.
export function flattenToQueryParams(value, prefix = "", out = []) {
  if (value === null || value === undefined) {
    if (prefix) out.push([prefix, ""]);
  } else if (value instanceof Date) {
    out.push([prefix, value.toISOString()]);
  } else if (Array.isArray(value)) {
    value.forEach((item, i) => flattenToQueryParams(item, `${prefix}[${i}]`, out));
  } else if (typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      flattenToQueryParams(item, prefix ? `${prefix}[${key}]` : key, out);
    }
  } else {
    out.push([prefix, String(value)]);
  }
  return out;
}

// Anexa os parâmetros sem reescrever a query que já existe na URL cadastrada (ex: ?token=...):
// searchParams.append re-serializaria tudo e poderia alterar a codificação do token.
export function buildGetUrl(baseUrl, payload) {
  const url   = new URL(baseUrl);
  const extra = new URLSearchParams(flattenToQueryParams(payload)).toString();
  if (extra) url.search = url.search ? `${url.search}&${extra}` : `?${extra}`;
  return url.toString();
}

export const OS_WEBHOOK_FIELDS = [
  {
    grupo: "Ordem de serviço",
    campos: [
      { campo: "os.numero",          descricao: "Número da OS (ex: OS-20260922-0042)" },
      { campo: "os.link",            descricao: "Link direto para a OS no HUB GTI" },
      { campo: "os.tipo",            descricao: "Tipo da OS (ex: Entrega, Manutenção)" },
      { campo: "os.status",          descricao: "ABERTA, EM_ANDAMENTO, CONCLUIDA ou CANCELADA — o texto exibido na tela vai em os.statusDescricao" },
      { campo: "os.unidade",         descricao: "Unidade de atendimento" },
      { campo: "os.problema · os.solucao · os.relatorio", descricao: "Textos registrados na OS" },
      { campo: "os.campos",          descricao: "Campos específicos do tipo de OS, por chave: { rotulo, valor }" },
      { campo: "os.criadaPor",       descricao: "Quem abriu a OS" },
      { campo: "os.criadaEm · iniciadaEm · concluidaEm · canceladaEm", descricao: "Datas em ISO 8601 (UTC); null enquanto não ocorreram" },
    ],
  },
  {
    grupo: "Técnicos",
    campos: [
      { campo: "tecnicos[].nome",      descricao: "Nome de cada técnico atribuído à OS" },
      { campo: "tecnicos[].matricula · email", descricao: "Matrícula e e-mail, quando cadastrados" },
    ],
  },
  {
    grupo: "Equipamentos",
    campos: [
      { campo: "ativos[].tombo",       descricao: "Tombo patrimonial" },
      { campo: "ativos[].hostname",    descricao: "Nome do equipamento na rede" },
      { campo: "ativos[].categoria · subcategoria", descricao: "Classificação no catálogo (ex: Computadores › Notebook)" },
      { campo: "ativos[].status · setor · responsavel", descricao: "Situação e localização do equipamento" },
      { campo: "ativos[].atributos",   descricao: "Atributos do catálogo (marca, modelo, nº de série…), por chave: { rotulo, valor }" },
    ],
  },
  {
    grupo: "Chamados e destinatário",
    campos: [
      { campo: "chamados[].numero",    descricao: "Número de cada chamado vinculado à OS" },
      { campo: "chamados[].solicitante · setor · status", descricao: "Quem abriu o chamado, o setor e o status atual" },
      { campo: "destinatario",         descricao: "Usuário que recebe o equipamento (entregas): nome e telefone" },
      { campo: "retiradaPor",          descricao: "Retirada por terceiro sem cadastro: nome, setor e contato" },
    ],
  },
  {
    grupo: "Disparo",
    campos: [
      { campo: "disparadoPor.nome",    descricao: "Quem clicou no botão" },
      { campo: "webhook.texto",        descricao: "Texto do botão que originou o envio" },
      { campo: "enviadoEm",            descricao: "Data e hora do envio em ISO 8601 (UTC)" },
    ],
  },
];

// OS fictícia, no mesmo formato que o Prisma devolve com osWebhookInclude, usada só para
// gerar o exemplo exibido na tela de configuração.
export const OS_WEBHOOK_EXAMPLE_OS = {
  id:          42,
  osNumber:    "OS-20260922-0042",
  status:      "EM_ANDAMENTO",
  problema:    "Notebook não liga após queda de energia.",
  solucao:     null,
  relatorio:   null,
  formData:    { local: "Bloco B, sala 12" },
  tipo:        { name: "Manutenção", fields: [{ key: "local", label: "Local do atendimento", type: "text" }] },
  unit:        { name: "Sede" },
  createdBy:   { id: 7, name: "Maria Souza" },
  createdAt:   new Date("2026-09-22T12:40:00.000Z"),
  startedAt:   new Date("2026-09-22T13:05:00.000Z"),
  concludedAt: null,
  cancelledAt: null,
  tecnicos: [
    { user: { id: 3, name: "João Lima", matricula: "0123456", email: "joao.lima@exemplo.gov.br" } },
  ],
  assets: [
    {
      asset: {
        id: 10, tombo: "045872", hostname: "ORGAO-GTI-NB01", status: "MANUTENCAO",
        setor: "GTI", responsavel: "Carlos Mendes",
        attributes: { marca: "Dell", modelo: "Latitude 5420", serie: "7HX2K13" },
        subcategory: {
          name: "Notebook",
          category: { name: "Computadores" },
          fields: [
            { key: "marca",  label: "Marca",       type: "text" },
            { key: "modelo", label: "Modelo",      type: "text" },
            { key: "serie",  label: "Nº de série", type: "text" },
          ],
        },
      },
    },
  ],
  tickets: [
    { ticket: { id: 5, ticketNumber: "20260922-0001", requesterName: "Carlos Mendes", department: "Gerência de TI", status: "IN_SERVICE" } },
  ],
  recipient:          null,
  guestRecipientName: null,
};
