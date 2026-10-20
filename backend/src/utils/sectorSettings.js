import { z } from "zod";

// Configuração de interface de um módulo (coluna Sector.settings). Tudo opcional no banco: o que faltar
// vem destes padrões, então módulos antigos continuam válidos quando surgem chaves novas.
export const FEATURE_KEYS = ["calendar", "reports", "messages", "deliveryFiles"];

export const DEFAULT_SETTINGS = {
  icon: "Megaphone",
  color: "#3b82f6",
  // Nome do catálogo no menu ("Materiais", "Serviços"...) e de um item dele, no singular
  catalogLabel: "Catálogo",
  itemLabel: "item",
  // Título da coluna do catálogo na tela "Abrir chamado"
  catalogTitle: "",
  notice: "",
  contact: { label: "", phone: "" },
  features: { calendar: true, reports: true, messages: true, deliveryFiles: true },
  // Visualização padrão das solicitações em aberto no painel: quadro (kanban) ou lista
  panelView: "board",
  // Pendências prontas para a equipe abrir com um clique (ex.: "Aguardando fornecedor")
  flagPresets: [],
};

export function sectorSettings(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    contact: { ...DEFAULT_SETTINGS.contact, ...(s.contact ?? {}) },
    features: { ...DEFAULT_SETTINGS.features, ...(s.features ?? {}) },
  };
}

export const hasFeature = (sector, key) => sectorSettings(sector.settings).features[key] !== false;

const text = (max) => z.string().trim().max(max);

export const settingsSchema = z.object({
  icon: z.string().regex(/^[A-Za-z0-9]{1,40}$/, "Ícone inválido"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida (use #RRGGBB)"),
  catalogLabel: text(30).min(2, "Informe o nome do catálogo"),
  itemLabel: text(30).min(2, "Informe o nome de um item"),
  catalogTitle: text(80),
  notice: text(1000),
  contact: z.object({ label: text(80), phone: text(40) }),
  features: z.object(Object.fromEntries(FEATURE_KEYS.map((k) => [k, z.boolean()]))).partial(),
  panelView: z.enum(["board", "list"]),
  flagPresets: z.array(text(60).min(1)).max(20),
}).partial().strict();

// Fluxo e formulário com que nasce um módulo criado pela tela — o gestor ajusta depois
export const STARTER_FLOW = [
  {
    key: "SOLICITADO", label: "Solicitado", color: "#3b82f6", initial: true,
    next: [
      { to: "EM_ANDAMENTO", by: "staff", label: "Iniciar atendimento" },
      { to: "CANCELADO", by: "both", label: "Cancelar", requiresNote: true, danger: true },
    ],
  },
  {
    key: "EM_ANDAMENTO", label: "Em andamento", color: "#0ea5e9",
    next: [
      { to: "CONCLUIDO", by: "staff", label: "Concluir" },
      { to: "CANCELADO", by: "staff", label: "Cancelar", requiresNote: true, danger: true },
    ],
  },
  { key: "CONCLUIDO", label: "Concluído", color: "#16a34a", final: true, done: true, next: [{ to: "EM_ANDAMENTO", by: "staff", label: "Reabrir", requiresNote: true }] },
  { key: "CANCELADO", label: "Cancelado", color: "#6b7280", final: true, next: [] },
];

export const STARTER_FORM = [
  { key: "descricao", label: "Descreva o que você precisa", type: "textarea", required: true },
];

// Prioridade das solicitações (nasce da subcategoria; a equipe pode mudar)
export const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"];
export const PRIORITY_LABEL = { LOW: "Baixa", MEDIUM: "Média", HIGH: "Alta", URGENT: "Urgente" };

// O que vai para as telas: sem as chaves internas (formVersion controla a conversão no boot e não
// pode voltar no PATCH, que só aceita as chaves de settingsSchema)
export function publicSettings(raw) {
  const { formVersion: _, ...settings } = sectorSettings(raw);
  return settings;
}
