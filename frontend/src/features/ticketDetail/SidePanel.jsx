import { Activity, MessageSquare, Send } from "lucide-react";

// Coluna da direita: conversa, comentários e atividade em abas. Fica fixa ao rolar (em tela
// larga) e cada aba rola por dentro, então o campo de resposta nunca sai da tela. As abas não
// usam o Tabs do kit: aquele rola na horizontal e, aqui, mostrava uma barra de rolagem sobre o chat.

export default function SidePanel({ tab, onTab, unseen, commentsCount, children }) {
  const items = [
    { key: "chat", label: "Conversa", icon: Send, count: unseen },
    { key: "comments", label: "Comentários", icon: MessageSquare, note: commentsCount },
    { key: "activity", label: "Atividade", icon: Activity },
  ];
  return (
    <aside className="card flex h-[75vh] min-h-[28rem] flex-col overflow-hidden xl:sticky xl:top-[8.5rem] xl:h-[calc(100vh-12.5rem)]">
      <div role="tablist" className="flex shrink-0 border-b border-slate-200 dark:border-gray-800">
        {items.map(({ key, label, icon: Icon, count, note }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onTab(key)}
              className={`-mb-px flex min-w-0 flex-1 items-center justify-center gap-1.5 border-b-2 px-2 py-3 text-sm font-medium transition ${
                active
                  ? "border-brand-600 text-brand-700 dark:border-brand-400 dark:text-brand-300"
                  : "border-transparent text-slate-500 hover:text-slate-700 dark:text-gray-400 dark:hover:text-gray-200"
              }`}
            >
              <Icon size={14} className="shrink-0" />
              <span className="truncate">{label}</span>
              {note > 0 && <span className="shrink-0 text-xs font-normal text-slate-400 dark:text-gray-500">{note}</span>}
              {count > 0 && <span className="min-w-[1.1rem] shrink-0 rounded-full bg-brand-600 px-1.5 text-center text-[10px] font-semibold leading-4 text-white">{count}</span>}
            </button>
          );
        })}
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </aside>
  );
}
