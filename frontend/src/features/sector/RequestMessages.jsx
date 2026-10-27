import { useCallback, useEffect, useRef, useState } from "react";
import { Download, FileText, Paperclip, Send, X } from "lucide-react";
import { api } from "../../lib/api";
import { Linkify, Spinner } from "../../components/ui";
import Avatar from "../../components/kit/Avatar";
import { fileAccept, fileAccepted } from "./formUtils";
import { fmtDateTime, formatBytes, useSectorLive } from "./sectorUtils";

// Conversa entre quem pediu e a equipe do setor (ex.: pedir complemento de informações). Aceita
// imagens e documentos, vários de uma vez; os anexos também entram na lista de arquivos do pedido.
// O campo de envio (Composer) e os anexos (Attachments) servem também aos comentários da equipe.

const MAX_FILES = 10;
const MAX_BYTES = 15 * 1024 * 1024;
const fileUrl = (code, id, fileId) => `/api/sectors/${code}/requests/${id}/files/${fileId}`;
const isImage = (f) => /^image\/(jpeg|png|gif|webp)$/.test(f.mime);

export function Attachments({ code, id, files, mine, plain, onOpen }) {
  const images = files.filter(isImage);
  const docs = files.filter((f) => !isImage(f));
  return (
    <div className="mt-1.5 space-y-1.5">
      {images.length > 0 && (
        <div className={`grid gap-1.5 ${images.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
          {images.map((f) => (
            <button key={f.id} type="button" onClick={() => onOpen?.({ url: fileUrl(code, id, f.id), originalName: f.originalName, size: f.size })} className="block overflow-hidden rounded-xl" aria-label={`Ampliar ${f.originalName}`}>
              <img src={fileUrl(code, id, f.id)} alt={f.originalName} loading="lazy" className="max-h-48 w-full cursor-zoom-in object-cover transition hover:brightness-95" />
            </button>
          ))}
        </div>
      )}
      {docs.map((f) => (
        <a
          key={f.id} href={fileUrl(code, id, f.id)} target="_blank" rel="noopener noreferrer" download={f.originalName}
          className={`flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs transition ${mine ? "bg-white/15 hover:bg-white/25" : plain ? "bg-slate-50 ring-1 ring-inset ring-slate-200 hover:bg-slate-100 dark:bg-gray-800/60 dark:ring-gray-700 dark:hover:bg-gray-800" : "bg-white hover:bg-slate-50 dark:bg-gray-900/60 dark:hover:bg-gray-900"}`}
        >
          <FileText size={16} className="shrink-0 opacity-70" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{f.originalName}</span>
            <span className="opacity-70">{formatBytes(f.size)}</span>
          </span>
          <Download size={14} className="shrink-0 opacity-70" />
        </a>
      ))}
    </div>
  );
}

// Texto + anexos (imagens e documentos, até 10 de 15 MB, por botão ou arrastando). `onSend(texto,
// arquivos)` faz o envio; erro do servidor aparece aqui mesmo.
export function Composer({ onSend, placeholder = "Escreva uma mensagem…", sendLabel = "Enviar mensagem", pickLabel = "Escolher arquivos" }) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState([]);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const picker = useRef(null);

  function addFiles(list) {
    setError("");
    const next = [...files];
    for (const f of list) {
      if (!fileAccepted("files", f.name)) { setError(`Tipo de arquivo não permitido: ${f.name}`); continue; }
      if (f.size > MAX_BYTES) { setError(`"${f.name}" passa de 15 MB`); continue; }
      if (next.length >= MAX_FILES) { setError(`Até ${MAX_FILES} arquivos por envio`); break; }
      if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f);
    }
    setFiles(next);
  }

  async function send(e) {
    e.preventDefault();
    if (!text.trim() && files.length === 0) return;
    setSending(true); setError("");
    try {
      await onSend(text.trim(), files);
      setText(""); setFiles([]);
    } catch (err) {
      setError(err.response?.data?.error || "Não foi possível enviar.");
    } finally {
      setSending(false);
    }
  }

  return (
    <form
      onSubmit={send} className="space-y-2"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); addFiles([...e.dataTransfer.files]); }}
    >
      {files.length > 0 && (
        <ul aria-label="Anexos a enviar" className="flex flex-wrap gap-1.5">
          {files.map((f, i) => (
            <li key={`${f.name}-${f.size}`} className="inline-flex max-w-[16rem] items-center gap-1.5 rounded-full bg-slate-100 py-1 pl-2.5 pr-1 text-xs text-slate-700 dark:bg-gray-800 dark:text-gray-200">
              <Paperclip size={11} className="shrink-0 text-slate-400" />
              <span className="truncate">{f.name}</span>
              <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={`Remover ${f.name}`} className="rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-red-500 dark:hover:bg-gray-700"><X size={12} /></button>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex items-end gap-2">
        <button type="button" onClick={() => picker.current?.click()} disabled={sending} aria-label="Anexar imagens ou documentos" title="Anexar imagens ou documentos (até 10)" className="btn-secondary !px-2.5"><Paperclip size={15} /></button>
        <input ref={picker} type="file" multiple accept={fileAccept("files")} className="hidden" aria-label={pickLabel} onChange={(e) => { addFiles([...e.target.files]); e.target.value = ""; }} />
        <textarea className="field-input min-h-[2.75rem] flex-1 resize-none text-sm" rows={2} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} />
        <button className="btn-primary" disabled={sending || (!text.trim() && files.length === 0)} aria-label={sendLabel}>{sending ? <Spinner className="h-4 w-4 !text-white" /> : <Send size={15} />}</button>
      </div>
    </form>
  );
}

// JSON quando é só texto; multipart quando há anexos
export function postWithFiles(url, content, files) {
  if (!files.length) return api.post(url, { content });
  const body = new FormData();
  body.append("content", content);
  files.forEach((f) => body.append("files", f));
  return api.post(url, body);
}

export default function RequestMessages({ code, id, canWrite, myId, statusKey, onOpen, onSent, onCount }) {
  const [items, setItems] = useState(null);
  const end = useRef(null);

  const load = useCallback(async () => setItems((await api.get(`/sectors/${code}/requests/${id}/messages`)).data), [code, id]);
  useEffect(() => { load().catch(() => setItems([])); }, [load, statusKey]);
  useSectorLive(code, () => load().catch(() => {}));
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); onCount?.(items?.length ?? 0); }, [items?.length]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(content, files) {
    await postWithFiles(`/sectors/${code}/requests/${id}/messages`, content, files);
    await load();
    if (files.length) onSent?.();
  }

  return (
    <div className="space-y-3">
      <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
        {items === null && <Spinner />}
        {items?.length === 0 && <p className="text-sm text-slate-400 dark:text-gray-500">Nenhuma mensagem ainda. Use este espaço para tirar dúvidas, complementar informações ou enviar imagens e documentos.</p>}
        {items?.map((m) => {
          const mine = m.author?.id === myId;
          return (
            <div key={m.id} className={`flex gap-2 ${mine ? "flex-row-reverse" : ""}`}>
              <Avatar name={m.author?.name} userId={m.author?.id} src={m.author?.photoUrl} size="lg" zoomable />
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${mine ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-800 dark:bg-gray-800 dark:text-gray-100"}`}>
                <div className={`mb-0.5 text-[11px] ${mine ? "text-white/70" : "text-slate-400"}`}>{m.author?.name ?? "—"} · {fmtDateTime(m.createdAt)}</div>
                {m.content && <div className="whitespace-pre-wrap break-words"><Linkify text={m.content} /></div>}
                {m.files?.length > 0 && <Attachments code={code} id={id} files={m.files} mine={mine} onOpen={onOpen} />}
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {canWrite && <Composer onSend={send} />}
    </div>
  );
}
