export const NAV_STORAGE_KEY = "hd_ativos_nav"; // mesma chave usada por AssetDetailPage para lembrar o catálogo
export const PAGE_SIZE = 50;

export const STATUS_ORDER = ["ATIVO", "MANUTENCAO", "RECOLHIDO", "INATIVO"];
export const STATUS_LABEL = { ATIVO: "Ativo", MANUTENCAO: "Em manutenção", RECOLHIDO: "Recolhido", INATIVO: "Inativo" };
// Uma cor discreta por status (ponto), no mesmo espírito dos quadros de chamados e OS
export const STATUS_DOT = { ATIVO: "bg-emerald-500", MANUTENCAO: "bg-amber-500", RECOLHIDO: "bg-red-400", INATIVO: "bg-slate-400" };
