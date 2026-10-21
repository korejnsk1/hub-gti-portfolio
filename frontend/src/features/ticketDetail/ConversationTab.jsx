import { useEffect, useRef, useState } from "react";
import { ImageIcon, Pointer, Send, Trash2 } from "lucide-react";
import { Linkify, Spinner } from "../../components/ui";
import Avatar from "../../components/kit/Avatar";
import { formatSentTime } from "../../lib/statuses";
import { isImageMessage } from "../../lib/messages";
import { CannedManager, CannedPicker } from "./CannedReplies";
import { fillReply } from "./useCannedReplies";
import { fmtDateTime, firstName, readImage } from "./utils";

// Conversa com o solicitante: mensagens com rolagem própria e o campo de resposta sempre à
// vista na base (Enter envia; Shift+Enter quebra linha; imagens por botão ou colando).

function dayKey(iso) { return new Date(iso).toLocaleDateString("pt-BR"); }

export default function ConversationTab({
  ticket, messages, highlightId, locked, scrollSignal, canned, userId, isAdmin, onSend, onDelete, onLightbox, onPoke,
}) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [poking, setPoking] = useState(false);
  const [error, setError] = useState("");
  const [managing, setManaging] = useState(false);
  const listRef = useRef(null);
  const imgRef = useRef(null);
  const areaRef = useRef(null);

  // Leva a conversa ao fim quando chega ou sai uma mensagem (não a cada atualização silenciosa)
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

  async function submitText() {
    const content = text.trim();
    if (!content || sending) return;
    if (await send(content)) setText("");
  }

  async function poke() {
    setPoking(true);
    try { await onPoke(); } finally { setPoking(false); }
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

  function pickReply(r) {
    const filled = fillReply(r.text, { requester: ticket.beneficiaryName || ticket.requesterName, technician: "" });
    setText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${filled}` : filled));
    areaRef.current?.focus();
  }

  let lastDay = null;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={listRef} className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
        {messages.length === 0 && (
          <p className="py-8 text-center text-sm text-slate-400 dark:text-gray-500">Nenhuma mensagem ainda. O solicitante vê aqui o que você escrever.</p>
        )}
        {messages.map((m) => {
          const day = dayKey(m.createdAt);
          const showDay = day !== lastDay;
          lastDay = day;
          const name = m.fromUser ? ticket.requesterName : m.author?.name;
          const image = isImageMessage(m.content);
          return (
            <div key={m.id}>
              {showDay && <p className="my-2 text-center text-[10px] font-medium uppercase tracking-wide text-slate-400 dark:text-gray-500">{day}</p>}
              <div className={`flex gap-2 rounded-lg transition-colors duration-500 ${m.fromUser ? "" : "flex-row-reverse"} ${highlightId === m.id ? "-m-1 bg-slate-100 p-1 dark:bg-gray-800" : ""}`}>
                <Avatar name={name || "Técnico"} userId={m.fromUser ? ticket.requesterId ?? undefined : m.author?.id} src={m.fromUser ? ticket.requesterPhotoUrl : undefined} size="lg" zoomable />
                <div className={`flex max-w-[82%] flex-col ${m.fromUser ? "items-start" : "items-end"}`}>
                  <div className={`overflow-hidden rounded-2xl text-sm ${
                    image ? "p-1" : m.fromUser
                      ? "rounded-tl-sm bg-slate-100 px-3 py-2 text-slate-800 dark:bg-gray-800 dark:text-gray-100"
                      : "rounded-tr-sm bg-brand-600 px-3 py-2 text-white"
                  }`}>
                    {image
                      ? <img src={m.content} alt="imagem" className="max-h-64 max-w-[260px] cursor-zoom-in rounded-xl object-contain" onClick={() => onLightbox(m.content)} />
                      : <span className="whitespace-pre-wrap break-words [&_a]:underline"><Linkify text={m.content} /></span>}
                  </div>
                  <div className="flex items-center gap-1 px-1">
                    <span className="cursor-default text-[10px] text-slate-400 dark:text-gray-500" title={fmtDateTime(m.createdAt)}>
                      {firstName(name, m.fromUser ? "Solicitante" : "Técnico")} · {formatSentTime(m.createdAt)}
                    </span>
                    {!m.fromUser && (
                      <button type="button" onClick={() => onDelete(m)} title="Excluir mensagem" aria-label="Excluir mensagem" className="text-slate-300 transition hover:text-red-600 dark:text-gray-600 dark:hover:text-red-400">
                        <Trash2 size={10} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="border-t border-slate-200 p-3 dark:border-gray-800">
        {locked ? (
          <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-center text-xs text-slate-500 dark:border-gray-700 dark:text-gray-400">
            Coloque o chamado em atendimento para enviar mensagens ao solicitante.
          </p>
        ) : (
          <>
            <input ref={imgRef} type="file" accept="image/*" className="sr-only" onChange={(e) => { sendFile(e.target.files[0]); e.target.value = ""; }} />
            <div className="flex items-start gap-2">
              <textarea
                ref={areaRef}
                rows={2}
                className="field-input flex-1 resize-none text-sm"
                placeholder="Mensagem ao solicitante…"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submitText(); } }}
                onPaste={onPaste}
              />
              <CannedPicker replies={canned.replies} onPick={pickReply} onManage={() => setManaging(true)} />
              <button type="button" onClick={() => imgRef.current?.click()} disabled={sending} title="Enviar imagem (máx. 3 MB)" aria-label="Enviar imagem" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-700">
                <ImageIcon size={15} />
              </button>
              {onPoke && (
                <button type="button" onClick={poke} disabled={poking} title="Cutucar: avisa o solicitante pelo WhatsApp que você aguarda o retorno dele" aria-label="Cutucar solicitante pelo WhatsApp" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-700">
                  {poking ? <Spinner className="h-4 w-4" /> : <Pointer size={15} />}
                </button>
              )}
              <button type="button" onClick={submitText} disabled={!text.trim() || sending} title="Enviar (Enter)" aria-label="Enviar" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white transition hover:bg-brand-700 disabled:opacity-50">
                {sending ? <Spinner className="h-4 w-4 !text-white" /> : <Send size={15} />}
              </button>
            </div>
            {error && <p className="mt-1.5 text-xs text-red-500 dark:text-red-400">{error}</p>}
            <p className="mt-1 text-[10px] text-slate-400 dark:text-gray-500">Enter envia · Shift+Enter nova linha · cole uma imagem para enviar</p>
          </>
        )}
      </div>

      {managing && (
        <CannedManager replies={canned.replies} userId={userId} isAdmin={isAdmin} onSave={canned.save} onRemove={canned.remove} onClose={() => setManaging(false)} />
      )}
    </div>
  );
}
