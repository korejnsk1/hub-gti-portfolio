import { useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Activity, Bell, BellOff, CheckCheck, ClipboardList, KeyRound, MessageSquare, ShieldCheck, Ticket, Timer, Trash2, UserCheck, X } from "lucide-react";
import { useNotifications } from "../../context/NotificationsContext";
import { useSidebar } from "../../context/SidebarContext";

// Painel da central de notificações: lista por dia, lidas e não lidas, com atalhos. Abre ao lado da
// barra lateral (no celular, ocupa a largura da tela).

const ICON = {
  new_ticket: Ticket, message: MessageSquare, status: Activity, approval: ShieldCheck,
  password_reset: KeyRound, assignment: UserCheck, os_authorization: ClipboardList, os_term: ClipboardList, sla: Timer,
};

function timeAgo(iso) {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return "agora";
  if (diff < 3600) return `há ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `há ${Math.floor(diff / 3600)} h`;
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function dayLabel(iso) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(); yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Hoje";
  if (d.toDateString() === yesterday.toDateString()) return "Ontem";
  return "Anteriores";
}

function Item({ n, onOpen, onRemove }) {
  const Icon = ICON[n.type] ?? Bell;
  const unread = !n.readAt;
  return (
    <li className={`group relative flex gap-3 px-4 py-3 transition hover:bg-slate-50 dark:hover:bg-gray-800/60 ${unread ? "bg-brand-50/40 dark:bg-brand-900/10" : ""}`}>
      <button type="button" onClick={() => onOpen(n)} className="flex min-w-0 flex-1 gap-3 text-left">
        <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${unread ? "bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300" : "bg-slate-100 text-slate-400 dark:bg-gray-800 dark:text-gray-500"}`}>
          <Icon size={15} />
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block text-sm leading-snug ${unread ? "font-semibold text-slate-900 dark:text-gray-50" : "text-slate-600 dark:text-gray-300"}`}>
            {n.title}{n.count > 1 && <span className="ml-1.5 rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-gray-700 dark:text-gray-300">{n.count}</span>}
          </span>
          {n.body && <span className="mt-0.5 line-clamp-2 block text-xs text-slate-500 dark:text-gray-400">{n.body}</span>}
          <span className="mt-1 block text-[11px] text-slate-400 dark:text-gray-500">{timeAgo(n.createdAt)}</span>
        </span>
        {unread && <span aria-label="Não lida" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-brand-600" />}
      </button>
      <button
        type="button"
        onClick={() => onRemove(n.id)}
        title="Remover"
        aria-label="Remover notificação"
        className="absolute right-2 top-2 hidden rounded-md p-1 text-slate-300 transition hover:bg-slate-200 hover:text-slate-600 group-hover:block dark:hover:bg-gray-700"
      >
        <X size={12} />
      </button>
    </li>
  );
}

export default function NotificationPanel() {
  const { items, unread, hasMore, open, setOpen, markRead, markAllRead, remove, clearRead, loadMore } = useNotifications();
  const sidebar = useSidebar();
  const navigate = useNavigate();
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      // o sino tem o próprio clique (abre/fecha); fora do painel e do sino, fecha
      if (ref.current && !ref.current.contains(e.target) && !e.target.closest?.("[aria-label^='Notificações']")) setOpen(false);
    };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open, setOpen]);

  const groups = useMemo(() => {
    const out = [];
    for (const n of items) {
      const label = dayLabel(n.createdAt);
      const last = out[out.length - 1];
      if (last?.label === label) last.items.push(n); else out.push({ label, items: [n] });
    }
    return out;
  }, [items]);

  if (!open) return null;

  function openItem(n) {
    markRead(n.id);
    setOpen(false);
    if (n.href) navigate(n.href);
  }

  const left = sidebar?.collapsed ? "md:left-[4.25rem]" : "md:left-[16.25rem]";
  const hasRead = items.some((n) => n.readAt);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Central de notificações"
      className={`motion-pop fixed inset-x-2 top-16 z-40 flex max-h-[calc(100vh-6rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900 md:inset-x-auto md:top-2 md:w-[24rem] md:max-h-[calc(100vh-3.5rem)] ${left}`}
    >
      <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-gray-800">
        <h2 className="flex-1 text-sm font-semibold text-slate-900 dark:text-gray-100">Notificações{unread > 0 && <span className="ml-1.5 text-xs font-normal text-slate-400 dark:text-gray-500">{unread} não lida{unread !== 1 ? "s" : ""}</span>}</h2>
        <button type="button" onClick={markAllRead} disabled={unread === 0} title="Marcar todas como lidas" aria-label="Marcar todas como lidas" className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-brand-600 disabled:opacity-30 dark:hover:bg-gray-800"><CheckCheck size={16} /></button>
        <button type="button" onClick={clearRead} disabled={!hasRead} title="Limpar as já lidas" aria-label="Limpar as já lidas" className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-red-600 disabled:opacity-30 dark:hover:bg-gray-800"><Trash2 size={15} /></button>
        <button type="button" onClick={() => setOpen(false)} title="Fechar" aria-label="Fechar notificações" className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-gray-800"><X size={16} /></button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
            <BellOff size={30} className="text-slate-300 dark:text-gray-700" />
            <p className="text-sm font-medium text-slate-600 dark:text-gray-300">Você está em dia</p>
            <p className="text-xs text-slate-400 dark:text-gray-500">Os avisos de chamados, mensagens, aprovações e OS aparecem aqui.</p>
          </div>
        ) : (
          groups.map((g) => (
            <section key={g.label}>
              <h3 className="sticky top-0 z-10 bg-white/95 px-4 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400 backdrop-blur dark:bg-gray-900/95 dark:text-gray-500">{g.label}</h3>
              <ul className="divide-y divide-slate-100 dark:divide-gray-800">
                {g.items.map((n) => <Item key={n.id} n={n} onOpen={openItem} onRemove={remove} />)}
              </ul>
            </section>
          ))
        )}
        {hasMore && (
          <div className="p-3 text-center">
            <button type="button" onClick={loadMore} className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">Carregar mais</button>
          </div>
        )}
      </div>
    </div>
  );
}
