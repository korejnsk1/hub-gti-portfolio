import { ChevronUp, MessageSquare, X } from "lucide-react";
import Avatar from "../../components/kit/Avatar";
import { usePeek } from "../peek/PeekContext";
import ChatWindow from "./ChatWindow";
import { useDock } from "./DockContext";

// Barra de chamados fixados, na base da tela (como a de mensagens do LinkedIn). Até
// INLINE_MAX fixados, cada um é uma aba na própria barra; acima disso as abas se recolhem num
// único botão "Fixados (N)" cuja lista sobe na vertical. As janelas de conversa abertas ficam
// logo acima da barra. Com o painel lateral aberto, tudo fica à esquerda dele.

const INLINE_MAX = 5;

function UnreadBadge({ count }) {
  if (!count) return null;
  return <span className="rounded-full bg-red-500 px-1.5 text-[10px] font-semibold leading-4 text-white">{count > 9 ? "9+" : count}</span>;
}

function PinTab({ pin, isOpen, unread, onToggle, onUnpin }) {
  return (
    <div className={`group relative flex w-40 shrink-0 items-center border-r border-slate-200 last:border-r-0 dark:border-gray-800 ${isOpen ? "bg-brand-50/70 dark:bg-brand-900/15" : "hover:bg-slate-50 dark:hover:bg-gray-800"}`}>
      <button type="button" onClick={onToggle} title={`${pin.requesterName} · ${pin.ticketNumber}`} className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left">
        <Avatar name={pin.requesterName} size="sm" />
        <span className={`min-w-0 flex-1 truncate text-xs ${unread ? "font-semibold text-slate-900 dark:text-gray-50" : "text-slate-700 dark:text-gray-200"}`}>{pin.requesterName}</span>
        <UnreadBadge count={unread} />
      </button>
      <button
        type="button"
        onClick={onUnpin}
        title="Desafixar"
        aria-label={`Desafixar ${pin.ticketNumber}`}
        className="absolute right-0.5 top-0.5 hidden rounded-md bg-white p-0.5 text-slate-400 shadow-sm hover:text-slate-700 group-hover:block dark:bg-gray-800 dark:hover:text-gray-100"
      >
        <X size={11} />
      </button>
    </div>
  );
}

export default function ChatDock() {
  const dock = useDock();
  const { current: peeking } = usePeek();
  if (!dock.enabled || dock.pinned.length === 0) return null;

  const { pinned, openIds, unread, totalUnread, trayOpen, setTrayOpen } = dock;
  const openPins = openIds.map((id) => pinned.find((p) => p.id === id)).filter(Boolean);
  const toggle = (id) => (openIds.includes(id) ? dock.closeWindow(id) : dock.openWindow(id));
  const inline = pinned.length <= INLINE_MAX;

  return (
    <div
      className={`pointer-events-none fixed bottom-9 right-2 z-40 flex flex-col items-end transition-[right] duration-200 sm:right-4 ${peeking ? "sm:right-[27rem]" : ""}`}
      aria-label="Chamados fixados"
    >
      {openPins.length > 0 && (
        <div className="pointer-events-auto flex items-end gap-3">
          {openPins.map((p) => <ChatWindow key={p.id} pin={p} />)}
        </div>
      )}

      {inline ? (
        <div className="pointer-events-auto flex max-w-[calc(100vw-1rem)] overflow-x-auto rounded-t-xl border border-b-0 border-slate-300 bg-white shadow-xl dark:border-gray-700 dark:bg-gray-900">
          {pinned.map((p) => (
            <PinTab key={p.id} pin={p} isOpen={openIds.includes(p.id)} unread={unread[p.id]} onToggle={() => toggle(p.id)} onUnpin={() => dock.unpin(p.id)} />
          ))}
        </div>
      ) : (
        <div className="pointer-events-auto w-64 overflow-hidden rounded-t-xl border border-b-0 border-slate-300 bg-white shadow-xl dark:border-gray-700 dark:bg-gray-900">
          {trayOpen && (
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto border-b border-slate-100 dark:divide-gray-800 dark:border-gray-800">
              {pinned.map((p) => {
                const isOpen = openIds.includes(p.id);
                return (
                  <li key={p.id} className={`group flex items-center gap-2 px-3 py-2 ${isOpen ? "bg-brand-50/60 dark:bg-brand-900/10" : "hover:bg-slate-50 dark:hover:bg-gray-800"}`}>
                    <button type="button" onClick={() => toggle(p.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      <Avatar name={p.requesterName} size="md" />
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate text-sm ${unread[p.id] ? "font-semibold text-slate-900 dark:text-gray-50" : "text-slate-700 dark:text-gray-200"}`}>{p.requesterName}</span>
                        <span className="block truncate font-mono text-[10px] text-slate-400 dark:text-gray-500">{p.ticketNumber} · {p.label}</span>
                      </span>
                      <UnreadBadge count={unread[p.id]} />
                    </button>
                    <button type="button" onClick={() => dock.unpin(p.id)} title="Desafixar" aria-label={`Desafixar ${p.ticketNumber}`} className="rounded-md p-1 text-slate-300 opacity-0 transition hover:bg-slate-100 hover:text-slate-600 group-hover:opacity-100 focus:opacity-100 dark:hover:bg-gray-700">
                      <X size={13} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <button
            type="button"
            onClick={() => setTrayOpen(!trayOpen)}
            aria-expanded={trayOpen}
            className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-gray-800"
          >
            <span className="relative">
              <MessageSquare size={16} className="text-slate-600 dark:text-gray-300" />
              {totalUnread > 0 && <span className="absolute -right-1.5 -top-1.5 h-2.5 w-2.5 animate-pulse rounded-full bg-red-500 ring-2 ring-white dark:ring-gray-900" />}
            </span>
            <span className="flex-1 text-sm font-medium text-slate-800 dark:text-gray-100">Fixados ({pinned.length})</span>
            <UnreadBadge count={totalUnread} />
            <ChevronUp size={14} className={`text-slate-400 transition ${trayOpen ? "" : "rotate-180"}`} />
          </button>
        </div>
      )}
    </div>
  );
}
