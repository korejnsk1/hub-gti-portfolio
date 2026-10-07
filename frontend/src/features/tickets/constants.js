// Constantes compartilhadas da página de chamados (quadro, lista, filtros e histórico).
// Status e prioridades são definidos só aqui — os componentes importam, não redefinem.

export const ACTIVE_STATUSES = ["OPEN", "VIEWED", "EN_ROUTE", "IN_SERVICE", "PAUSADO", "MANUTENCAO"];

// Chaves do localStorage (mantidas iguais às da versão anterior para não perder preferências)
export const FILTERS_KEY = "hd_dashboard_filters";
export const VIEW_MODE_KEY = "hd_dashboard_view_mode";
export const NUCLEO_TAB_KEY = "hd_dashboard_nucleo_tab";

// Subfiltros da visão em lista
export const LIST_FILTERS = [
  { key: "active", label: "Ativos" },
  { key: "completed", label: "Concluídos" },
  { key: "cancelled", label: "Cancelados" },
  { key: "all", label: "Todos" },
];

export const NUCLEO_TABS = [
  { key: "NMT", label: "NMT" },
  { key: "NIR", label: "NIR" },
  { key: "NSS", label: "NSS" },
  { key: "__null__", label: "GTI" },
];

// Colunas do quadro. Duas delas juntam vários status crus (Em atendimento e Pausado): o
// cartão só mostra o status quando ele difere do `primaryStatus` da coluna (o que a coluna já diz).
export const TICKET_BOARD_COLUMNS = [
  { key: "OPEN", label: "Aberto", statuses: ["OPEN"], primaryStatus: "OPEN", dot: "bg-slate-400" },
  { key: "EM_ATENDIMENTO", label: "Em atendimento", statuses: ["VIEWED", "EN_ROUTE", "IN_SERVICE"], primaryStatus: "IN_SERVICE", dot: "bg-violet-500" },
  { key: "PAUSADO", label: "Pausado", statuses: ["PAUSADO", "MANUTENCAO"], primaryStatus: "PAUSADO", dot: "bg-amber-400" },
  { key: "COMPLETED", label: "Concluído hoje", statuses: ["COMPLETED"], primaryStatus: "COMPLETED", dot: "bg-emerald-500" },
  { key: "CANCELADO", label: "Cancelado", statuses: ["CANCELADO"], primaryStatus: "CANCELADO", dot: "bg-red-400", hideWhenEmpty: true },
];

export const STATUS_TO_COLUMN = TICKET_BOARD_COLUMNS.reduce((acc, col) => {
  col.statuses.forEach((s) => { acc[s] = col.key; });
  return acc;
}, {});

export const HIST_RANGES = [
  { key: "7", label: "7 dias" },
  { key: "30", label: "30 dias" },
  { key: "90", label: "90 dias" },
  { key: "0", label: "Tudo" },
];

export const PRIORITY_WEIGHT = { URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };

export const PRIORITY_OPTIONS = [
  { value: "URGENT", label: "Urgente" },
  { value: "HIGH", label: "Alta" },
  { value: "MEDIUM", label: "Média" },
  { value: "LOW", label: "Baixa" },
];
