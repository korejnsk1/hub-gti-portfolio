import { useCallback, useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";
import { api } from "../../lib/api";
import { Linkify, Spinner } from "../../components/ui";
import Avatar from "../../components/kit/Avatar";
import { Attachments, Composer, postWithFiles } from "./RequestMessages";
import { fmtDateTime, useSectorLive } from "./sectorUtils";

// Comentários da solicitação — o mesmo da aba Comentários do chamado da GTI: anotações da equipe
// do módulo, que quem pediu não vê. Aceitam imagens e documentos, vários de uma vez.

export default function RequestComments({ code, id, canWrite, onOpen, onSent, onCount }) {
  const [items, setItems] = useState(null);
  const end = useRef(null);

  const load = useCallback(async () => setItems((await api.get(`/sectors/${code}/requests/${id}/comments`)).data), [code, id]);
  useEffect(() => { load().catch(() => setItems([])); }, [load]);
  useSectorLive(code, () => load().catch(() => {}));
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); onCount?.(items?.length ?? 0); }, [items?.length]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(content, files) {
    await postWithFiles(`/sectors/${code}/requests/${id}/comments`, content, files);
    await load();
    if (files.length) onSent?.();
  }

  return (
    <div className="space-y-3">
      <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-gray-400">
        <Lock size={12} className="shrink-0" /> Só a equipe do módulo vê os comentários — quem pediu não tem acesso.
      </p>
      <div className="max-h-96 space-y-3 overflow-y-auto pr-1">
        {items === null && <Spinner />}
        {items?.length === 0 && <p className="py-4 text-center text-sm text-slate-400 dark:text-gray-500">Nenhum comentário ainda.</p>}
        {items?.map((c) => (
          <div key={c.id} className="flex gap-2.5">
            <Avatar name={c.author?.name} userId={c.author?.id} src={c.author?.photoUrl} size="lg" zoomable />
            <div className="min-w-0 flex-1">
              <p className="text-xs">
                <span className="font-medium text-slate-800 dark:text-gray-100">{c.author?.name ?? "—"}</span>
                <span className="ml-1.5 text-slate-400 dark:text-gray-500">{fmtDateTime(c.createdAt)}</span>
              </p>
              {c.content && <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-slate-700 dark:text-gray-200"><Linkify text={c.content} /></p>}
              {c.files?.length > 0 && <div className="max-w-md"><Attachments code={code} id={id} files={c.files} plain onOpen={onOpen} /></div>}
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {canWrite && <Composer onSend={send} placeholder="Escreva um comentário…" sendLabel="Enviar comentário" pickLabel="Escolher arquivos do comentário" />}
    </div>
  );
}
