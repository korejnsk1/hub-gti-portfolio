import { CheckCircle2, Play, XCircle } from "lucide-react";
import { OS_STATUS_LABEL, OS_STATUS_STYLE } from "../../lib/osConstants";

export const STATUS_STYLE = OS_STATUS_STYLE;
export const STATUS_LABEL = OS_STATUS_LABEL;

export const ASSET_STATUS_LABEL = { ATIVO: "Ativo", INATIVO: "Inativo", MANUTENCAO: "Em manutenção", RECOLHIDO: "Recolhido" };
export const ASSET_STATUS_STYLE = {
  ATIVO:      "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  INATIVO:    "bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400",
  MANUTENCAO: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  RECOLHIDO:  "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
};

export const AUTH_STATUS_LABEL = { PENDING: "Aguardando autorização", APPROVED: "Autorizada", REJECTED: "Recusada" };
export const AUTH_STATUS_STYLE = {
  PENDING:  "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  APPROVED: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  REJECTED: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
};

export const DELIVERY_STATUS_LABEL = { PENDING: "Aguardando aceite", APPROVED: "Recebimento confirmado" };
export const DELIVERY_STATUS_STYLE = {
  PENDING:  "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  APPROVED: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
};

// Cada transição possível da OS: rótulo, ícone e a cor do botão (o de "Iniciar" é o principal)
export const TRANSITION_CONFIG = {
  EM_ANDAMENTO: { label: "Iniciar",  icon: Play,         cls: "bg-blue-600 hover:bg-blue-700 text-white" },
  CONCLUIDA:    { label: "Concluir", icon: CheckCircle2,  cls: "bg-emerald-600 hover:bg-emerald-700 text-white" },
  CANCELADA:    { label: "Cancelar", icon: XCircle,       cls: "bg-red-600 hover:bg-red-700 text-white" },
};
