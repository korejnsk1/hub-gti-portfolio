import { Monitor, Wifi, KeyRound, HelpCircle, MonitorSmartphone, Printer, Server, BookOpen, Tag, Calendar, Database, Shield, Phone, Package } from "lucide-react";

// Constantes das categorias de chamado: prioridades, formulários, núcleos, ícones e cores.
// ── Constantes ────────────────────────────────────────────────────────────────
export const NUCLEO_OPTIONS = [
  { value: "NMT", label: "NMT" },
  { value: "NIR", label: "NIR" },
  { value: "NSS", label: "NSS" },
];

export const PRIORITY_OPTIONS = [
  { value: "LOW",    label: "Baixa",   cls: "bg-slate-100 dark:bg-gray-700 text-slate-600 dark:text-gray-300",  active: "bg-slate-500 text-white" },
  { value: "MEDIUM", label: "Média",   cls: "bg-blue-50   dark:bg-blue-900/30 text-blue-600 dark:text-blue-300",  active: "bg-blue-500  text-white" },
  { value: "HIGH",   label: "Alta",    cls: "bg-orange-50 dark:bg-orange-900/30 text-orange-600 dark:text-orange-300", active: "bg-orange-500 text-white" },
  { value: "URGENT", label: "Urgente", cls: "bg-red-50    dark:bg-red-900/30 text-red-600 dark:text-red-300",    active: "bg-red-500   text-white" },
];

export const FORM_TYPE_OPTIONS = [
  { value: "",               label: "Sem formulário extra" },
  { value: "freetext",       label: "Texto livre" },
  { value: "custom",         label: "Campos personalizados" },
  { value: "whatsapp_print", label: "Envio de arquivo via WhatsApp (impressão)" },
];

export const FORM_TYPE_LABELS = {
  ...Object.fromEntries(FORM_TYPE_OPTIONS.filter(o => o.value).map(o => [o.value, o.label])),
  // legados (não aparecem no select mas ainda existem em subcategorias antigas)
  printer:            "Impressora — identificação + bloco",
  printer_counter:    "Impressora — com contador de páginas",
  net_user_create:    "Rede — criar usuário",
  net_user_delete:    "Rede — excluir usuário",
  net_password_reset: "Rede — resetar senha",
  siged_user_create:  "SIGED — criar usuário",
  siged_sector_move:  "SIGED — mover setor",
  siged_user_delete:  "SIGED — excluir usuário",
};

export const CUSTOM_FIELD_TYPES = [
  { value: "text",           label: "Texto" },
  { value: "textarea",       label: "Parágrafo" },
  { value: "number",         label: "Número" },
  { value: "select",         label: "Lista de opções" },
  { value: "inventory_item", label: "Item de inventário" },
];

export const CAT_ICONS = {
  HARDWARE:  Monitor,
  NETWORK:   Wifi,
  NETSERVER: Server,
  ACCESS:    KeyRound,
  REMOTE:    MonitorSmartphone,
  PRINTER:   Printer,
  SIGED:     BookOpen,
  OTHER:     HelpCircle,
};

export const CAT_COLORS = {
  HARDWARE:  "bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400",
  NETWORK:   "bg-blue-100   dark:bg-blue-900/30   text-blue-600   dark:text-blue-400",
  NETSERVER: "bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400",
  ACCESS:    "bg-violet-100 dark:bg-violet-900/30 text-violet-600 dark:text-violet-400",
  REMOTE:    "bg-cyan-100   dark:bg-cyan-900/30   text-cyan-600   dark:text-cyan-400",
  PRINTER:   "bg-green-100  dark:bg-green-900/30  text-green-600  dark:text-green-400",
  SIGED:     "bg-amber-100  dark:bg-amber-900/30  text-amber-600  dark:text-amber-400",
  OTHER:     "bg-slate-100  dark:bg-gray-800      text-slate-500  dark:text-gray-400",
};

// Paleta de cores selecionáveis
export const COLOR_PALETTE = [
  { name: "orange",  dot: "bg-orange-400",  cls: "bg-orange-100  dark:bg-orange-900/30  text-orange-600  dark:text-orange-400"  },
  { name: "amber",   dot: "bg-amber-400",   cls: "bg-amber-100   dark:bg-amber-900/30   text-amber-600   dark:text-amber-400"   },
  { name: "lime",    dot: "bg-lime-400",    cls: "bg-lime-100    dark:bg-lime-900/30    text-lime-600    dark:text-lime-400"    },
  { name: "green",   dot: "bg-green-500",   cls: "bg-green-100   dark:bg-green-900/30   text-green-600   dark:text-green-400"   },
  { name: "emerald", dot: "bg-emerald-500", cls: "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400" },
  { name: "teal",    dot: "bg-teal-400",    cls: "bg-teal-100    dark:bg-teal-900/30    text-teal-600    dark:text-teal-400"    },
  { name: "cyan",    dot: "bg-cyan-400",    cls: "bg-cyan-100    dark:bg-cyan-900/30    text-cyan-600    dark:text-cyan-400"    },
  { name: "sky",     dot: "bg-sky-400",     cls: "bg-sky-100     dark:bg-sky-900/30     text-sky-600     dark:text-sky-400"     },
  { name: "blue",    dot: "bg-blue-400",    cls: "bg-blue-100    dark:bg-blue-900/30    text-blue-600    dark:text-blue-400"    },
  { name: "indigo",  dot: "bg-indigo-400",  cls: "bg-indigo-100  dark:bg-indigo-900/30  text-indigo-600  dark:text-indigo-400"  },
  { name: "violet",  dot: "bg-violet-400",  cls: "bg-violet-100  dark:bg-violet-900/30  text-violet-600  dark:text-violet-400"  },
  { name: "purple",  dot: "bg-purple-400",  cls: "bg-purple-100  dark:bg-purple-900/30  text-purple-600  dark:text-purple-400"  },
  { name: "pink",    dot: "bg-pink-400",    cls: "bg-pink-100    dark:bg-pink-900/30    text-pink-600    dark:text-pink-400"    },
  { name: "rose",    dot: "bg-rose-400",    cls: "bg-rose-100    dark:bg-rose-900/30    text-rose-600    dark:text-rose-400"    },
  { name: "red",     dot: "bg-red-400",     cls: "bg-red-100     dark:bg-red-900/30     text-red-600     dark:text-red-400"     },
  { name: "slate",   dot: "bg-slate-400",   cls: "bg-slate-100   dark:bg-gray-800       text-slate-500   dark:text-gray-400"    },
];
export const COLOR_BY_NAME = Object.fromEntries(COLOR_PALETTE.map(({ name, cls }) => [name, cls]));

// Paleta completa de ícones disponíveis para seleção
export const ICON_PALETTE = [
  { name: "Monitor",           label: "Hardware",    Component: Monitor },
  { name: "Wifi",              label: "Rede",        Component: Wifi },
  { name: "Server",            label: "Servidor",    Component: Server },
  { name: "KeyRound",          label: "Acesso",      Component: KeyRound },
  { name: "MonitorSmartphone", label: "Remoto",      Component: MonitorSmartphone },
  { name: "Printer",           label: "Impressora",  Component: Printer },
  { name: "BookOpen",          label: "Sistema",     Component: BookOpen },
  { name: "HelpCircle",        label: "Outros",      Component: HelpCircle },
  { name: "Calendar",          label: "Evento",      Component: Calendar },
  { name: "Database",          label: "Banco",       Component: Database },
  { name: "Shield",            label: "Segurança",   Component: Shield },
  { name: "Phone",             label: "Telefonia",   Component: Phone },
  { name: "Package",           label: "Entrega",     Component: Package },
];
export const ICON_BY_NAME = Object.fromEntries(ICON_PALETTE.map(({ name, Component }) => [name, Component]));

export function getCatIcon(cat) {
  if (cat?.icon && ICON_BY_NAME[cat.icon]) return ICON_BY_NAME[cat.icon];
  return CAT_ICONS[cat?.code] || Tag;
}
export function getCatColor(cat) {
  if (cat?.color && COLOR_BY_NAME[cat.color]) return COLOR_BY_NAME[cat.color];
  return CAT_COLORS[cat?.code] || CAT_COLORS.OTHER;
}
