import { Clock, ShieldCheck } from "lucide-react";
import { OS_STATUS_LABEL, OS_STATUS_STYLE } from "../../../lib/osConstants";

const PRIORITY_MAP = {
  LOW:    { label: "Baixa",   cls: "bg-slate-100 dark:bg-gray-700 text-slate-500 dark:text-gray-400" },
  MEDIUM: { label: "Média",   cls: "bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400" },
  HIGH:   { label: "Alta",    cls: "bg-orange-50 dark:bg-orange-900/20 text-orange-600 dark:text-orange-400" },
  URGENT: { label: "Urgente", cls: "bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 font-semibold" },
};

export function PriorityBadge({ priority }) {
  if (!priority || priority === "MEDIUM") return null;
  const p = PRIORITY_MAP[priority];
  if (!p) return null;
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${p.cls}`}>
      {p.label}
    </span>
  );
}

export function ApprovalBadge({ approvalStatus, compact = false }) {
  if (approvalStatus === "PENDING") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 px-2 py-0.5 text-[10px] font-medium">
        <Clock size={10} /> {compact ? "Pendente" : "Aguardando aprovação do chefe"}
      </span>
    );
  }
  if (approvalStatus === "APPROVED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 text-[10px] font-medium">
        <ShieldCheck size={10} /> Aprovado
      </span>
    );
  }
  return null;
}

export function OsStatusBadge({ status }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${OS_STATUS_STYLE[status] || "bg-slate-100 text-slate-600"}`}>
      {OS_STATUS_LABEL[status] || status}
    </span>
  );
}
