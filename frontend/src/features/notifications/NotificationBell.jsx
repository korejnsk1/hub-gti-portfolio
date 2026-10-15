import { Bell } from "lucide-react";
import { useNotifications } from "../../context/NotificationsContext";

// Sino da central de notificações, com o número de avisos não lidos. Abre/fecha o painel.

export default function NotificationBell({ className = "" }) {
  const { unread, open, setOpen } = useNotifications();
  return (
    <button
      type="button"
      onClick={() => setOpen(!open)}
      aria-label={unread > 0 ? `Notificações: ${unread} não lida${unread !== 1 ? "s" : ""}` : "Notificações"}
      aria-expanded={open}
      title="Notificações"
      className={`relative flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-white/10 ${open ? "bg-slate-100 dark:bg-white/10" : ""} ${className}`}
    >
      <Bell size={18} />
      {unread > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white dark:ring-gray-900">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </button>
  );
}
