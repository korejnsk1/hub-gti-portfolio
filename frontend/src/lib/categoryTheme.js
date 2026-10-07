import {
  Monitor, Wifi, Server, KeyRound, MonitorSmartphone, Printer, BookOpen, HelpCircle,
  Calendar, Database, Shield, Phone, Package, Tag,
} from "lucide-react";

// Ícone e cor de uma categoria de chamado. O administrador escolhe `icon` e `color` em
// Categorias; sem escolha, valem os padrões por código. Os nomes das cores vêm da mesma
// paleta da tela de Categorias. Cada cor tem um tom suave (fundo) e um forte (ícone) —
// as classes ficam completas aqui para o Tailwind enxergá-las.

const ICONS = { Monitor, Wifi, Server, KeyRound, MonitorSmartphone, Printer, BookOpen, HelpCircle, Calendar, Database, Shield, Phone, Package };

const ICON_BY_CODE = {
  HARDWARE: Monitor, NETWORK: Wifi, NETSERVER: Server, ACCESS: KeyRound,
  REMOTE: MonitorSmartphone, PRINTER: Printer, SIGED: BookOpen, OTHER: HelpCircle,
};

const TONES = {
  orange:  "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300",
  amber:   "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  lime:    "bg-lime-100 text-lime-700 dark:bg-lime-900/30 dark:text-lime-300",
  green:   "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
  emerald: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
  teal:    "bg-teal-100 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300",
  cyan:    "bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-300",
  sky:     "bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300",
  blue:    "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  indigo:  "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300",
  violet:  "bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300",
  purple:  "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300",
  pink:    "bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-300",
  rose:    "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300",
  red:     "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
  slate:   "bg-slate-200 text-slate-600 dark:bg-gray-700/60 dark:text-gray-300",
};

const TONE_BY_CODE = {
  HARDWARE: "orange", NETWORK: "blue", NETSERVER: "indigo", ACCESS: "violet",
  REMOTE: "cyan", PRINTER: "green", SIGED: "amber", OTHER: "slate",
};

export function categoryIcon(cat) {
  return ICONS[cat?.icon] ?? ICON_BY_CODE[cat?.code] ?? Tag;
}

export function categoryTone(cat) {
  return TONES[cat?.color] ?? TONES[TONE_BY_CODE[cat?.code]] ?? TONES.slate;
}
