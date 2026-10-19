import { Monitor, Wifi, Server, FileText, MonitorSmartphone, Printer, KeyRound, BookOpen, HelpCircle, Calendar, Database, Shield, Phone, Package } from "lucide-react";

// ── Ícones e cores por código de categoria (fallback quando a categoria não tem ícone/cor customizados) ──
const CATEGORY_ICONS = {
  HARDWARE:  Monitor,
  NETWORK:   Wifi,
  NETSERVER: Server,
  SIGED:     FileText,
  REMOTE:    MonitorSmartphone,
  PRINTER:   Printer,
};

const CATEGORY_COLORS = {
  HARDWARE:  "bg-orange-50  dark:bg-orange-900/30  text-orange-600  dark:text-orange-400  border-orange-200  dark:border-orange-700",
  NETWORK:   "bg-blue-50    dark:bg-blue-900/30    text-blue-600    dark:text-blue-400    border-blue-200    dark:border-blue-700",
  NETSERVER: "bg-indigo-50  dark:bg-indigo-900/30  text-indigo-600  dark:text-indigo-400  border-indigo-200  dark:border-indigo-700",
  SIGED:     "bg-teal-50    dark:bg-teal-900/30    text-teal-600    dark:text-teal-400    border-teal-200    dark:border-teal-700",
  REMOTE:    "bg-cyan-50    dark:bg-cyan-900/30    text-cyan-600    dark:text-cyan-400    border-cyan-200    dark:border-cyan-700",
  PRINTER:   "bg-green-50   dark:bg-green-900/30   text-green-600   dark:text-green-400   border-green-200   dark:border-green-700",
};

// Ícones e cores customizáveis via CategoriesPage (mesmos nomes salvos em cat.icon / cat.color)
const CUSTOM_ICON_BY_NAME = {
  Monitor, Wifi, Server, KeyRound, MonitorSmartphone, Printer, BookOpen, HelpCircle,
  Calendar, Database, Shield, Phone, Package,
};

const CUSTOM_COLOR_BY_NAME = {
  orange:  "bg-orange-50  dark:bg-orange-900/30  text-orange-600  dark:text-orange-400  border-orange-200  dark:border-orange-700",
  amber:   "bg-amber-50   dark:bg-amber-900/30   text-amber-600   dark:text-amber-400   border-amber-200   dark:border-amber-700",
  lime:    "bg-lime-50    dark:bg-lime-900/30    text-lime-600    dark:text-lime-400    border-lime-200    dark:border-lime-700",
  green:   "bg-green-50   dark:bg-green-900/30   text-green-600   dark:text-green-400   border-green-200   dark:border-green-700",
  emerald: "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-700",
  teal:    "bg-teal-50    dark:bg-teal-900/30    text-teal-600    dark:text-teal-400    border-teal-200    dark:border-teal-700",
  cyan:    "bg-cyan-50    dark:bg-cyan-900/30    text-cyan-600    dark:text-cyan-400    border-cyan-200    dark:border-cyan-700",
  sky:     "bg-sky-50     dark:bg-sky-900/30     text-sky-600     dark:text-sky-400     border-sky-200     dark:border-sky-700",
  blue:    "bg-blue-50    dark:bg-blue-900/30    text-blue-600    dark:text-blue-400    border-blue-200    dark:border-blue-700",
  indigo:  "bg-indigo-50  dark:bg-indigo-900/30  text-indigo-600  dark:text-indigo-400  border-indigo-200  dark:border-indigo-700",
  violet:  "bg-violet-50  dark:bg-violet-900/30  text-violet-600  dark:text-violet-400  border-violet-200  dark:border-violet-700",
  purple:  "bg-purple-50  dark:bg-purple-900/30  text-purple-600  dark:text-purple-400  border-purple-200  dark:border-purple-700",
  pink:    "bg-pink-50    dark:bg-pink-900/30    text-pink-600    dark:text-pink-400    border-pink-200    dark:border-pink-700",
  rose:    "bg-rose-50    dark:bg-rose-900/30    text-rose-600    dark:text-rose-400    border-rose-200    dark:border-rose-700",
  red:     "bg-red-50     dark:bg-red-900/30     text-red-600     dark:text-red-400     border-red-200     dark:border-red-700",
  slate:   "bg-slate-50   dark:bg-gray-800       text-slate-500   dark:text-gray-400     border-slate-200   dark:border-gray-700",
};

export function getCategoryIcon(c) {
  if (c?.icon && CUSTOM_ICON_BY_NAME[c.icon]) return CUSTOM_ICON_BY_NAME[c.icon];
  return CATEGORY_ICONS[c?.code] || FileText;
}
export function getCategoryColorClass(c) {
  if (c?.color && CUSTOM_COLOR_BY_NAME[c.color]) return CUSTOM_COLOR_BY_NAME[c.color];
  return CATEGORY_COLORS[c?.code] || "";
}
