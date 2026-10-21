import { useEffect, useRef, useState } from "react";
import { EyeOff, ImageIcon, LogIn, MessageSquare, Send } from "lucide-react";
import { Link } from "react-router-dom";
import { Linkify, Spinner } from "../../components/ui";
import Avatar from "../../components/kit/Avatar";
import { formatSentTime } from "../../lib/statuses";
import { isImageMessage } from "../../lib/messages";
import { readImage } from "../ticketDetail/utils";

// Conversa do solicitante com o técnico. As mensagens dele ficam à direita; o campo de resposta
// fica sempre à vista na base. Sem sessão ativa, o histórico fica oculto (a API também exige login).

export function TrackChatLoggedOut() {
  return (
    <div className="card flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
      <EyeOff size={28} className="text-slate-200 dark:text-gray-700" />
      <p className="text-sm font-medium text-slate-500 dark:text-gray-400">Histórico de conversas ocultado.</p>
      <p className="max-w-[220px] text-xs leading-relaxed text-slate-400 dark:text-gray-500">Entre na sua conta para ver e responder as mensagens do técnico.</p>
      <Link to="/" className="btn-primary mt-2 justify-center"><LogIn size={15} /> Entrar</Link>
    </div>
  );
}

export default function TrackChat({ ticket, messages, canReply, isCounter, hasTechMessage, hasNew, scrollSignal, onSend, onLightbox }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const listRef = useRef(null);
  const imgRef = useRef(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [scrollSignal]);

  async function send(content) {
    setSending(true);
    setError("");
    try {
      await onSend(content);
      return true;
    } catch (e) {
      setError(e.response?.data?.error || e.message || "Erro ao enviar");
      return false;
    } finally {
      setSending(false);
    }
  }
  async function submit() {
    const content = text.trim();
    if (!content || sending) return;
    if (await send(content)) setText("");
  }
  async function sendFile(file) {
    try { await send(await readImage(file)); } catch (e) { setError(e.message); }
  }
  function onPaste(e) {
    const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith("image/"));
    if (!item) return;
    e.preventDefault();
    sendFile(item.getAsFile());
  }

  return (
    <section className={`card flex h-[70vh] min-h-[24rem] flex-col overflow-hidden transition-shadow duration-500 lg:h-[calc(100vh-9rem)] ${hasNew ? "ring-2 ring-brand-400 dark:ring-brand-500" : ""}`}>
      <header className="flex shrink-0 items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-gray-700/60">
        <MessageSquare size={14} className="text-slate-400" />
        <h2 className="flex-1 text-sm font-semibold text-slate-900 dark:text-gray-100">{isCounter ? "Envio do contador" : "Conversa com o técnico"}</h2>
        {hasNew && <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[10px] font-semibold text-white">Nova mensagem</span>}
      </header>

      <div ref={listRef} className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 py-8 text-center">
            <MessageSquare size={28} className="text-slate-200 dark:text-gray-700" />
            <p className="max-w-[200px] text-xs leading-relaxed text-slate-400 dark:text-gray-500">
              {isCounter ? "Envie o screenshot do contador da impressora pelo campo abaixo." : "O técnico pode enviar atualizações por aqui durante o atendimento."}
            </p>
          </div>
        ) : messages.map((m) => {
          const mine = m.fromUser;
          const name = mine ? ticket.requesterName : m.author?.name;
          const image = isImageMessage(m.content);
          return (
            <div key={m.id} className={`flex gap-2 ${mine ? "flex-row-reverse" : ""}`}>
              <Avatar name={name || "Técnico"} src={mine ? undefined : m.author?.photoUrl} size="lg" zoomable />
              <div className={`flex max-w-[80%] flex-col ${mine ? "items-end" : "items-start"}`}>
                <div className={`overflow-hidden rounded-2xl text-sm leading-relaxed ${
                  image ? "p-1" : mine ? "rounded-tr-sm bg-brand-600 px-3 py-2 text-white" : "rounded-tl-sm bg-slate-100 px-3 py-2 text-slate-800 dark:bg-gray-800 dark:text-gray-100"
                }`}>
                  {image
                    ? <img src={m.content} alt="imagem" className="max-h-60 max-w-[220px] cursor-zoom-in rounded-xl object-contain" onClick={() => onLightbox(m.content)} />
                    : <span className="whitespace-pre-wrap break-words [&_a]:underline"><Linkify text={m.content} /></span>}
                </div>
                <span className="mt-0.5 cursor-default px-1 text-[10px] text-slate-400 dark:text-gray-500" title={new Date(m.createdAt).toLocaleString("pt-BR")}>
                  {(name || "Técnico GTI").split(" ")[0]} · {formatSentTime(m.createdAt)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {canReply ? (
        <div className="shrink-0 space-y-1.5 border-t border-slate-100 p-3 dark:border-gray-700/60">
          <input ref={imgRef} type="file" accept="image/*" className="sr-only" onChange={(e) => { sendFile(e.target.files[0]); e.target.value = ""; }} />
          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              className="field-input flex-1 resize-none text-sm"
              placeholder={isCounter && !hasTechMessage ? "Descreva e envie o screenshot do contador..." : "Responder ao técnico..."}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }}
              onPaste={onPaste}
            />
            <button type="button" onClick={() => imgRef.current?.click()} disabled={sending} title="Enviar imagem (máx. 3 MB)" aria-label="Enviar imagem" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-700"><ImageIcon size={15} /></button>
            <button type="button" onClick={submit} disabled={!text.trim() || sending} title="Enviar (Enter)" aria-label="Enviar" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white transition hover:bg-brand-700 disabled:opacity-50">
              {sending ? <Spinner className="h-4 w-4 !text-white" /> : <Send size={15} />}
            </button>
          </div>
          {error && <p className="text-xs text-red-500 dark:text-red-400">{error}</p>}
          <p className="text-[10px] text-slate-400 dark:text-gray-500">Enter envia · Shift+Enter nova linha · cole uma imagem para enviar</p>
        </div>
      ) : (
        ticket.status !== "CANCELADO" && (
          <p className="shrink-0 border-t border-slate-100 px-4 py-3 text-center text-xs text-slate-400 dark:border-gray-700/60 dark:text-gray-500">Você poderá responder depois que o técnico enviar a primeira mensagem.</p>
        )
      )}
    </section>
  );
}
