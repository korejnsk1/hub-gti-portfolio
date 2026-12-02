import { Monitor, Laptop, Server, Keyboard, Mouse, Printer, Headphones, Webcam, Speaker, Usb } from "lucide-react";
import { ACCESSORY_LABEL } from "./hostMocks";

export const KIND_ICON = { DESKTOP: Monitor, NOTEBOOK: Laptop, SERVER: Server };
export const ACCESSORY_ICON = { MONITOR: Monitor, KEYBOARD: Keyboard, MOUSE: Mouse, PRINTER: Printer, HEADSET: Headphones, WEBCAM: Webcam, SPEAKER: Speaker };

export const STATUS = {
  online:  { label: "Online",  dot: "bg-emerald-500", text: "text-emerald-700 dark:text-emerald-400", pill: "bg-emerald-50 ring-emerald-200 dark:bg-emerald-900/20 dark:ring-emerald-800", line: "#10b981" },
  warning: { label: "Alerta",  dot: "bg-amber-500",   text: "text-amber-700 dark:text-amber-400",     pill: "bg-amber-50 ring-amber-200 dark:bg-amber-900/20 dark:ring-amber-800",         line: "#f59e0b" },
  offline: { label: "Offline", dot: "bg-slate-400",   text: "text-slate-500 dark:text-gray-400",      pill: "bg-slate-100 ring-slate-200 dark:bg-gray-800 dark:ring-gray-700",             line: "#94a3b8" },
  stale:   { label: "Sem contato 24h+", dot: "bg-slate-600", text: "text-slate-600 dark:text-gray-500", pill: "bg-slate-200 ring-slate-300 dark:bg-gray-800 dark:ring-gray-600", line: "#475569" },
};

export function AccessoryIcons({ items, size = 12 }) {
  if (items == null) return null;
  if (!items.length) return <span className="text-[10px] text-slate-400 dark:text-gray-500">sem acessórios</span>;
  return (
    <span className="flex flex-wrap items-center justify-center gap-1">
      {items.map((a, i) => {
        const Icon = ACCESSORY_ICON[a.type] ?? Usb;
        return (
          <span key={i} title={`${ACCESSORY_LABEL[a.type] ?? a.type} · ${a.model}`}
            className="flex h-5 w-5 items-center justify-center rounded-md bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400">
            <Icon size={size} />
          </span>
        );
      })}
    </span>
  );
}

// ! numa bolinha vermelha: OS de manutenção aberta
export function MaintenanceBadge({ size = 16, title = "Em manutenção (OS aberta)" }) {
  return (
    <span role="img" aria-label={title} title={title}
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-red-600 font-extrabold leading-none text-white ring-2 ring-white dark:ring-gray-900"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.68) }}>
      !
    </span>
  );
}

// ! num triângulo amarelo: problema de segurança aberto no Zabbix
export function SecurityBadge({ size = 18, title = "Aviso de segurança do Zabbix" }) {
  return (
    <svg role="img" aria-label={title} width={size} height={size} viewBox="0 0 24 24" className="shrink-0 drop-shadow-sm">
      <title>{title}</title>
      <path d="M12 2.2 23 21.5H1Z" fill="#facc15" stroke="#ffffff" strokeWidth="2.4" strokeLinejoin="round" className="dark:stroke-gray-900" />
      <path d="M12 2.2 23 21.5H1Z" fill="#facc15" stroke="#b45309" strokeWidth="1.2" strokeLinejoin="round" />
      <rect x="10.9" y="8.2" width="2.2" height="7.4" rx="1.1" fill="#78350f" />
      <circle cx="12" cy="18.4" r="1.35" fill="#78350f" />
    </svg>
  );
}

// Os dois lado a lado quando a máquina tem manutenção e aviso de segurança
// Losango na cor da severidade: problema do Zabbix que pede aviso (fica até ser resolvido)
const SEVERITY_COLOR = { 5: "#e45959", 4: "#e97659", 3: "#ffa059", 2: "#ffc859", 1: "#7499ff" };
export function ProblemBadge({ severity, count, size = 16 }) {
  const title = `Problema no Zabbix (${count})`;
  return (
    <span role="img" aria-label={title} title={title} className="inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <span className="flex items-center justify-center rounded-[3px] ring-2 ring-white dark:ring-gray-900"
        style={{ width: size * 0.72, height: size * 0.72, transform: "rotate(45deg)", backgroundColor: SEVERITY_COLOR[severity] ?? "#97aab3" }}>
        <span className="font-extrabold leading-none text-slate-900" style={{ transform: "rotate(-45deg)", fontSize: Math.round(size * 0.62) }}>!</span>
      </span>
    </span>
  );
}

export function HostIndicators({ signals, size = 16 }) {
  // Os de segurança já têm o triângulo; o losango é para os demais que pedem aviso
  const other = signals?.flagged?.filter((p) => !p.security) ?? [];
  if (!signals?.maintenance && !signals?.open.length && !other.length) return null;
  return (
    <span className="inline-flex items-center gap-0.5">
      {signals.maintenance && <MaintenanceBadge size={size} />}
      {other.length > 0 && <ProblemBadge size={size} count={other.length} severity={other.reduce((m, p) => Math.max(m, p.severity), 0)} />}
      {signals.open.length > 0 && <SecurityBadge size={size + 3} title={`Aviso de segurança do Zabbix (${signals.open.length})`} />}
    </span>
  );
}

export function GroupDot({ color, size = 10 }) {
  return <span className="inline-block shrink-0 rounded-full" style={{ backgroundColor: color, width: size, height: size }} />;
}
