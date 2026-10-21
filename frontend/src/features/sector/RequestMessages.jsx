import { useCallback, useEffect, useRef, useState } from "react";
import { MessageSquare, Send } from "lucide-react";
import { api } from "../../lib/api";
import { Linkify, Spinner } from "../../components/ui";
import Avatar from "../../components/kit/Avatar";
import SectionCard from "../../components/kit/SectionCard";
import { fmtDateTime, useSectorLive } from "./sectorUtils";

// Conversa entre quem pediu e a equipe do setor (ex.: pedir complemento de informações)

export default function RequestMessages({ code, id, canWrite, myId, statusKey }) {
  const [items, setItems] = useState(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const end = useRef(null);

  const load = useCallback(async () => setItems((await api.get(`/sectors/${code}/requests/${id}/messages`)).data), [code, id]);
  useEffect(() => { load().catch(() => setItems([])); }, [load, statusKey]);
  useSectorLive(code, () => load().catch(() => {}));
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [items?.length]);

  async function send(e) {
    e.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    try {
      await api.post(`/sectors/${code}/requests/${id}/messages`, { content: text.trim() });
      setText("");
      await load();
    } finally {
      setSending(false);
    }
  }

  return (
    <SectionCard icon={MessageSquare} title="Conversa" count={items?.length}>
      <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
        {items === null && <Spinner />}
        {items?.length === 0 && <p className="text-sm text-slate-400 dark:text-gray-500">Nenhuma mensagem ainda. Use este espaço para tirar dúvidas ou complementar informações.</p>}
        {items?.map((m) => {
          const mine = m.author?.id === myId;
          return (
            <div key={m.id} className={`flex gap-2 ${mine ? "flex-row-reverse" : ""}`}>
              <Avatar name={m.author?.name} userId={m.author?.id} src={m.author?.photoUrl} size="lg" zoomable />
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${mine ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-800 dark:bg-gray-800 dark:text-gray-100"}`}>
                <div className={`mb-0.5 text-[11px] ${mine ? "text-white/70" : "text-slate-400"}`}>{m.author?.name ?? "—"} · {fmtDateTime(m.createdAt)}</div>
                <div className="whitespace-pre-wrap break-words"><Linkify text={m.content} /></div>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {canWrite && (
        <form onSubmit={send} className="flex items-end gap-2">
          <textarea className="field-input min-h-[2.75rem] flex-1 resize-none text-sm" rows={2} placeholder="Escreva uma mensagem…" value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} />
          <button className="btn-primary" disabled={sending || !text.trim()} aria-label="Enviar mensagem">{sending ? <Spinner className="h-4 w-4 !text-white" /> : <Send size={15} />}</button>
        </form>
      )}
    </SectionCard>
  );
}
