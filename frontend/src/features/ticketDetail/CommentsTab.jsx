import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { Linkify, Spinner } from "../../components/ui";
import Avatar from "../../components/kit/Avatar";
import { fmtDateTime } from "./utils";

// Comentários do chamado (visíveis a quem acompanha o chamado), com o campo na base.

export default function CommentsTab({ comments, canWrite, onAdd }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const listRef = useRef(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [comments.length]);

  async function submit() {
    const content = text.trim();
    if (!content || sending) return;
    setSending(true);
    setError("");
    try {
      await onAdd(content);
      setText("");
    } catch (e) {
      setError(e.response?.data?.error || "Erro ao adicionar comentário");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {comments.length === 0 && <p className="py-8 text-center text-sm text-slate-400 dark:text-gray-500">Nenhum comentário ainda.</p>}
        {comments.map((c) => {
          const staff = ["ADMIN", "TECHNICIAN"].includes(c.author?.role);
          return (
            <div key={c.id} className="flex gap-2.5">
              <Avatar name={c.author?.name} userId={c.author?.id} size="lg" zoomable />
              <div className="min-w-0 flex-1">
                <p className="text-xs">
                  <span className="font-medium text-slate-800 dark:text-gray-100">{c.author?.name}</span>
                  {staff && <span className="ml-1.5 text-[10px] text-slate-400 dark:text-gray-500">equipe</span>}
                  <span className="ml-1.5 text-slate-400 dark:text-gray-500">{fmtDateTime(c.createdAt)}</span>
                </p>
                <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-slate-700 dark:text-gray-200"><Linkify text={c.text} /></p>
              </div>
            </div>
          );
        })}
      </div>

      {canWrite && (
        <div className="border-t border-slate-200 p-3 dark:border-gray-800">
          <div className="flex gap-2">
            <input
              type="text"
              className="field-input flex-1 text-sm"
              placeholder="Escreva um comentário…"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }}
            />
            <button type="button" onClick={submit} disabled={!text.trim() || sending} aria-label="Enviar comentário" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white transition hover:bg-brand-700 disabled:opacity-50">
              {sending ? <Spinner className="h-4 w-4 !text-white" /> : <Send size={15} />}
            </button>
          </div>
          {error && <p className="mt-1.5 text-xs text-red-500 dark:text-red-400">{error}</p>}
        </div>
      )}
    </div>
  );
}
