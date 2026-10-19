// Mesma chave usada pela página de Parqueamento para lembrar a posição navegada no catálogo
export const NAV_STORAGE_KEY = "hd_ativos_nav";

export const STATUS_LABEL = {
  ATIVO: "Ativo",
  INATIVO: "Inativo",
  MANUTENCAO: "Em Manutenção",
  RECOLHIDO: "Recolhido",
};
export const STATUS_STYLE = {
  ATIVO: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  INATIVO: "bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400",
  MANUTENCAO: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  RECOLHIDO: "bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-400",
};
export const STATUS_OPTIONS = ["ATIVO", "INATIVO", "MANUTENCAO", "RECOLHIDO"];
