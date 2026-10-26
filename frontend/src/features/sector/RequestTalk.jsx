import { useState } from "react";
import { MessageSquare, Send } from "lucide-react";
import SectionCard from "../../components/kit/SectionCard";
import RequestComments from "./RequestComments";
import RequestMessages from "./RequestMessages";

// Conversa (com quem pediu) e Comentários (só a equipe) em abas, como no chamado da GTI. Quem não
// vê os comentários (o próprio solicitante, o chefe que aprova) fica só com a conversa, sem abas.
// As duas abas ficam montadas para os contadores valerem mesmo com a outra aberta.

export default function RequestTalk({ code, id, req, showMessages, myId, onOpen, onSent }) {
  const tabs = [
    showMessages && { key: "chat", label: "Conversa", icon: Send },
    req.can.comments && { key: "comments", label: "Comentários", icon: MessageSquare },
  ].filter(Boolean);
  const [tab, setTab] = useState(tabs[0]?.key);
  const [counts, setCounts] = useState({});
  const counter = (key) => (n) => setCounts((c) => (c[key] === n ? c : { ...c, [key]: n }));
  if (tabs.length === 0) return null;

  const panes = {
    chat: <RequestMessages code={code} id={id} canWrite={req.can.message} myId={myId} statusKey={req.status} onOpen={onOpen} onSent={onSent} onCount={counter("chat")} />,
    comments: <RequestComments code={code} id={id} canWrite={req.can.comment} onOpen={onOpen} onSent={onSent} onCount={counter("comments")} />,
  };

  if (tabs.length === 1) {
    const only = tabs[0];
    return <SectionCard icon={only.icon === Send ? MessageSquare : only.icon} title={only.label} count={counts[only.key]}>{panes[only.key]}</SectionCard>;
  }

  return (
    <section aria-label="Conversa e comentários" className="card overflow-hidden">
      <div role="tablist" className="flex border-b border-slate-200 dark:border-gray-800">
        {tabs.map(({ key, label, icon: Icon }) => {
          const active = tab === key;
          return (
            <button
              key={key} type="button" role="tab" aria-selected={active} onClick={() => setTab(key)}
              className={`-mb-px flex min-w-0 flex-1 items-center justify-center gap-1.5 border-b-2 px-2 py-3 text-sm font-medium transition ${
                active
                  ? "border-brand-600 text-brand-700 dark:border-brand-400 dark:text-brand-300"
                  : "border-transparent text-slate-500 hover:text-slate-700 dark:text-gray-400 dark:hover:text-gray-200"
              }`}
            >
              <Icon size={14} className="shrink-0" />
              <span className="truncate">{label}</span>
              {counts[key] > 0 && <span className="shrink-0 text-xs font-normal text-slate-400 dark:text-gray-500">{counts[key]}</span>}
            </button>
          );
        })}
      </div>
      {tabs.map(({ key }) => (
        <div key={key} role="tabpanel" hidden={tab !== key} className="p-5">{panes[key]}</div>
      ))}
    </section>
  );
}
