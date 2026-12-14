import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, ChevronRight, Megaphone } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import { useSocket, useSocketConnected, useOnReconnect } from "../../context/SocketContext";
import RejectDialog from "../requester/RejectDialog";
import { sectorPath } from "./sectorUtils";

// Solicitações de módulos (ASCOM...) esperando a decisão de quem está logado — no painel do chefe,
// ao lado das aprovações de chamados da GTI.

export function useModuleApprovals() {
  const [items, setItems] = useState([]);
  // useSocket devolve a ref do socket (o socket em si fica em .current e muda a cada reconexão)
  const socket = useSocket();
  const connected = useSocketConnected();
  const reload = useCallback(() => api.get("/sectors/approvals/pending").then((r) => setItems(r.data)).catch(() => {}), []);
  useEffect(() => { reload(); }, [reload]);
  useOnReconnect(reload);
  // Qualquer mudança em solicitação de módulo pode tirar (ou pôr) algo na caixa
  useEffect(() => {
    const s = socket?.current;
    if (!s) return undefined;
    s.on("sector:request-updated", reload);
    return () => s.off("sector:request-updated", reload);
  }, [socket, connected, reload]);
  return { items, reload };
}

export default function ModuleApprovals({ data }) {
  const toast = useToast();
  const [acting, setActing] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [error, setError] = useState("");

  async function decide(item, decision, note) {
    setActing(item.id); setError("");
    try {
      await api.post(`/sectors/${item.request.sectorCode.toLowerCase()}/requests/${item.request.id}/approval`, { decision, note });
      toast({ message: decision === "APPROVE" ? `${item.request.number} aprovada.` : `${item.request.number} reprovada.`, type: "success" });
      setRejecting(null);
      await data.reload();
    } catch (err) {
      const msg = err.response?.data?.error || "Não foi possível registrar a decisão.";
      if (decision === "REJECT") setError(msg); else toast({ message: msg, type: "error" });
    } finally {
      setActing(null);
    }
  }

  if (data.items.length === 0) return null;

  return (
    <section aria-label="Solicitações de módulos aguardando aprovação">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-gray-100">
        <Megaphone size={15} className="text-slate-400 dark:text-gray-500" /> Solicitações de setores aguardando sua aprovação
        <span className="rounded-full bg-slate-200 px-2 text-[11px] font-semibold leading-5 text-slate-600 dark:bg-gray-700 dark:text-gray-300">{data.items.length}</span>
      </h2>
      <ul className="motion-stagger grid gap-3 xl:grid-cols-2">
        {data.items.map((item) => (
          <li key={item.id} className="card space-y-3 p-4">
            <Link to={sectorPath(item.request.sectorCode, `/solicitacao/${item.request.id}`)} className="group flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-xs text-slate-400 dark:text-gray-500">
                  <span className="font-mono">{item.request.number}</span>
                  <span className="rounded-full bg-brand-50 px-2 py-0.5 font-medium text-brand-700 dark:bg-brand-900/30 dark:text-brand-300">{item.request.sectorName}</span>
                  <span>{item.label}</span>
                </p>
                <p className="mt-1 truncate text-sm font-semibold text-slate-800 dark:text-gray-100">{item.request.summary || item.request.typeName}</p>
                <p className="truncate text-xs text-slate-500 dark:text-gray-400">{item.request.requesterName} · {new Date(item.request.createdAt).toLocaleDateString("pt-BR")}</p>
              </div>
              <ChevronRight size={16} className="mt-1 shrink-0 text-slate-300 transition group-hover:text-brand-500" />
            </Link>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={acting === item.id} onClick={() => { setError(""); setRejecting(item); }} className="btn-secondary px-3 py-1.5 text-sm text-red-600">Reprovar</button>
              <button type="button" disabled={acting === item.id} onClick={() => decide(item, "APPROVE")} className="btn-primary px-3 py-1.5 text-sm"><CheckCircle2 size={14} /> Aprovar</button>
            </div>
          </li>
        ))}
      </ul>
      {rejecting && (
        <RejectDialog
          title={`Reprovar ${rejecting.request.number}`} placeholder="Motivo da reprovação (obrigatório)..." confirmLabel="Reprovar"
          acting={acting === rejecting.id} error={error} onConfirm={(note) => decide(rejecting, "REJECT", note)} onCancel={() => setRejecting(null)}
        />
      )}
    </section>
  );
}
