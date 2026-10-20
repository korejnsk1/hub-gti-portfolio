import { useState } from "react";
import { CheckCircle2, Clock, ShieldCheck, ShieldX, SkipForward } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import SectionCard from "../../components/kit/SectionCard";
import RejectDialog from "../requester/RejectDialog";
import { fmtDateTime } from "./sectorUtils";

// Aprovação da solicitação: as etapas (chefe de quem pede; gestor do módulo na dupla), quem decidiu e
// quando, e os botões para quem decide a etapa atual.

const STATUS = {
  PENDING: { label: "Aguardando", icon: Clock, cls: "text-violet-600 dark:text-violet-300" },
  APPROVED: { label: "Aprovada", icon: CheckCircle2, cls: "text-emerald-600 dark:text-emerald-400" },
  REJECTED: { label: "Reprovada", icon: ShieldX, cls: "text-red-600 dark:text-red-400" },
  SKIPPED: { label: "Não se aplica", icon: SkipForward, cls: "text-slate-400" },
};

export default function ApprovalPanel({ code, req, onChanged }) {
  const toast = useToast();
  const [acting, setActing] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [error, setError] = useState("");
  if (!req.approvals?.length) return null;

  async function decide(decision, note) {
    setActing(true); setError("");
    try {
      await api.post(`/sectors/${code}/requests/${req.id}/approval`, { decision, note });
      toast({ message: decision === "APPROVE" ? "Etapa aprovada." : "Solicitação reprovada.", type: "success" });
      setRejecting(false);
      await onChanged();
    } catch (err) {
      const msg = err.response?.data?.error || "Não foi possível registrar a decisão.";
      if (decision === "REJECT") setError(msg); else toast({ message: msg, type: "error" });
    } finally {
      setActing(false);
    }
  }

  return (
    <SectionCard icon={ShieldCheck} title="Aprovação" label="Aprovação">
      <ol className="space-y-2.5">
        {req.approvals.map((a) => {
          const s = STATUS[a.status] ?? STATUS.PENDING;
          const Icon = s.icon;
          return (
            <li key={a.id} className={`flex items-start gap-2.5 rounded-xl px-3 py-2 text-sm ${a.current ? "bg-violet-50 dark:bg-violet-900/20" : ""}`}>
              <Icon size={16} className={`mt-0.5 shrink-0 ${s.cls}`} />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-800 dark:text-gray-100">{a.label} <span className={`ml-1 text-xs font-normal ${s.cls}`}>· {s.label}</span></p>
                {a.decidedAt && <p className="text-xs text-slate-500 dark:text-gray-400">{a.decidedBy ? `${a.decidedBy.name} · ` : ""}{fmtDateTime(a.decidedAt)}</p>}
                {a.note && <p className="mt-0.5 whitespace-pre-line text-xs text-slate-600 dark:text-gray-300">{a.note}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      {req.can.approve && (
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3 dark:border-gray-700/60">
          <button type="button" disabled={acting} onClick={() => { setError(""); setRejecting(true); }} className="btn-secondary px-4 py-2 text-sm text-red-600">Reprovar</button>
          <button type="button" disabled={acting} onClick={() => decide("APPROVE")} className="btn-primary px-4 py-2 text-sm"><CheckCircle2 size={15} /> Aprovar</button>
        </div>
      )}
      {rejecting && (
        <RejectDialog
          title="Reprovar solicitação" placeholder="Motivo da reprovação (obrigatório)..." confirmLabel="Reprovar"
          acting={acting} error={error} onConfirm={(note) => decide("REJECT", note)} onCancel={() => setRejecting(false)}
        />
      )}
    </SectionCard>
  );
}
