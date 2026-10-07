import { OS_STATUS_LABEL } from "../../lib/osConstants";

// Constantes da página de Ordens de Serviço (quadro, lista, histórico e filtros).

// Chaves do localStorage (as três primeiras iguais às da versão anterior, para não perder preferências)
export const OS_FILTERS_KEY = "hd_os_filters";
export const VIEW_MODE_KEY = "hd_os_view_mode";
export const OS_CACHE_KEY = "hd_os_cache";
export const GROUP_BY_KEY = "hd_os_group_by";

// Quantos dias de OS concluídas/canceladas ficam no quadro e na lista. O que for mais antigo
// fica na aba Histórico — assim o quadro mostra tudo o que está em aberto sem se afogar em
// concluídas, e o limite de resultados do servidor deixa de esconder OS antigas em aberto.
export const CLOSED_WINDOW_DAYS = 7;

// Colunas do quadro, na ordem do fluxo. `dot` é a cor do status (ponto no cabeçalho e fatia
// da barra de distribuição). Cancelada só aparece quando há OS cancelada.
export const OS_COLUMNS = [
  { key: "ABERTA", label: OS_STATUS_LABEL.ABERTA, dot: "bg-slate-400" },
  { key: "EM_ANDAMENTO", label: OS_STATUS_LABEL.EM_ANDAMENTO, dot: "bg-violet-500" },
  { key: "CONCLUIDA", label: `${OS_STATUS_LABEL.CONCLUIDA} · ${CLOSED_WINDOW_DAYS} dias`, dot: "bg-emerald-500" },
  { key: "CANCELADA", label: OS_STATUS_LABEL.CANCELADA, dot: "bg-red-400", hideWhenEmpty: true },
];

export const STATUS_ORDER = { ABERTA: 0, EM_ANDAMENTO: 1, CONCLUIDA: 2, CANCELADA: 3 };
export const ACTIVE_OS_STATUSES = ["ABERTA", "EM_ANDAMENTO"];

// Subfiltros de status da visão em lista
export const STATUS_TABS = [
  { key: "", label: "Todas" },
  { key: "ABERTA", label: "Abertas" },
  { key: "EM_ANDAMENTO", label: "Em andamento" },
  { key: "CONCLUIDA", label: "Concluídas" },
];

export const SORT_FIELDS = [
  { key: "createdAt", label: "Data de criação" },
  { key: "prazo", label: "Prazo" },
  { key: "tipo", label: "Tipo" },
  { key: "status", label: "Status" },
  { key: "osNumber", label: "Número da OS" },
];

// Períodos do histórico (0 = tudo)
export const HISTORY_RANGES = [
  { key: "30", label: "30 dias" },
  { key: "90", label: "90 dias" },
  { key: "365", label: "1 ano" },
  { key: "0", label: "Tudo" },
];

export const GROUP_OPTIONS = [
  { key: "", label: "Sem agrupar" },
  { key: "tipo", label: "Por tipo" },
  { key: "tecnico", label: "Por técnico" },
];
