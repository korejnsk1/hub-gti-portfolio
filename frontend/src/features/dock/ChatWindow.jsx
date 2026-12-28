import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Minus, PinOff, Send } from "lucide-react";
import { api } from "../../lib/api";
import { Linkify, Spinner } from "../../components/ui";
import Avatar from "../../components/kit/Avatar";
import { useDock } from "./DockContext";

// Janela de conversa de um chamado fixado: mensagens trocadas com o solicitante e o campo para
// responder. Usa as mesmas rotas da tela do chamado (a regra de que o técnico só conversa com
// o chamado já em atendimento continua no servidor — o erro dele aparece aqui).

const isImage = (content) => /^\/api\/tickets\/\d+\/messages\/\d+\/image$/.test(content);
const hhmm = (iso) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const dayLabel = (iso) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

export default function ChatWindow({ pin }) {
  const { refreshTick, closeWindow, unpin } = useDock();
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);
  const tick = refreshTick[pin.id] ?? 0;

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/tickets/${pin.id}/messages`);
      setMessages(data);
      setError("");
    } catch (e) {
      setError(e.response?.data?.error || "Não foi possível carregar a conversa");
      setMessages((prev) => prev ?? []);
    }
  }, [pin.id]);

  useEffect(() => { load(); }, [load, tick]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [messages]);

  async function send() {
    const content = text.trim();
    if (!content || sending) return;
    setSending(true);
    setError("");
    try {
      const { data } = await api.post(`/tickets/${pin.id}/messages`, { content });
      setMessages((prev) => [...(prev ?? []), data]);
      setText("");
    } catch (e) {
      setError(e.response?.data?.error || "Não foi possível enviar a mensagem");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex h-[26rem] w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-t-xl border border-b-0 border-slate-300 bg-white shadow-xl sm:w-80 dark:border-gray-700 dark:bg-gray-900">
      <header className="flex items-center gap-2 border-b border-slate-200 px-3 py-2 dark:border-gray-800">
        <Avatar name={pin.requesterName} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-800 dark:text-gray-100">{pin.requesterName}</p>
          <p className="truncate font-mono text-micro text-slate-400 dark:text-gray-500" title={pin.label}>{pin.ticketNumber} · {pin.label}</p>
        </div>
        <Link to={`/painel/chamado/${pin.id}`} title="Abrir chamado" aria-label="Abrir chamado" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-gray-800"><ArrowUpRight size={14} /></Link>
        <button type="button" onClick={() => unpin(pin.id)} title="Desafixar" aria-label="Desafixar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-gray-800"><PinOff size={14} /></button>
        <button type="button" onClick={() => closeWindow(pin.id)} title="Minimizar" aria-label="Minimizar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-gray-800"><Minus size={14} /></button>
      </header>

      <div className="flex-1 space-y-2 overflow-y-auto bg-slate-50 p-3 dark:bg-gray-950/40">
        {messages === null && <div className="flex justify-center py-8"><Spinner /></div>}
        {messages?.length === 0 && !error && (
          <p className="py-8 text-center text-xs text-slate-400 dark:text-gray-500">Nenhuma mensagem ainda.</p>
        )}
        {messages?.map((m, i) => {
          const mine = !m.fromUser;
          const newDay = i === 0 || dayLabel(messages[i - 1].createdAt) !== dayLabel(m.createdAt);
          return (
            <div key={m.id}>
              {newDay && <p className="my-2 text-center text-micro text-slate-400 dark:text-gray-500">{dayLabel(m.createdAt)}</p>}
              <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-sm ${
                  mine ? "rounded-br-sm bg-brand-600 text-white" : "rounded-bl-sm bg-white text-slate-800 shadow-sm dark:bg-gray-800 dark:text-gray-100"
                }`}>
                  {!mine && <p className="text-micro font-medium text-slate-400 dark:text-gray-400">{m.author?.name ?? pin.requesterName}</p>}
                  {isImage(m.content) ? (
                    <a href={m.content} target="_blank" rel="noopener noreferrer"><img src={m.content} alt="Imagem enviada" className="mt-1 max-h-40 rounded-lg" /></a>
                  ) : (
                    <p className="whitespace-pre-wrap break-words"><Linkify text={m.content} /></p>
                  )}
                  <p className={`mt-0.5 text-right text-micro ${mine ? "text-white/70" : "text-slate-400 dark:text-gray-500"}`}>{hhmm(m.createdAt)}</p>
                </div>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {error && <p className="border-t border-red-100 bg-red-50 px-3 py-1.5 text-xs text-red-700 dark:border-red-900/40 dark:bg-red-900/20 dark:text-red-300">{error}</p>}
      <div className="flex items-end gap-2 border-t border-slate-200 p-2 dark:border-gray-800">
        <textarea
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          placeholder="Escreva uma mensagem…"
          aria-label="Mensagem"
          className="field-input field-sm max-h-24 min-h-[2.25rem] flex-1 resize-none text-sm"
        />
        <button
          type="button"
          onClick={send}
          disabled={!text.trim() || sending}
          aria-label="Enviar"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white transition hover:bg-brand-700 disabled:opacity-40"
        >
          {sending ? <Spinner className="h-4 w-4 !text-white" /> : <Send size={16} />}
        </button>
      </div>
    </div>
  );
}
