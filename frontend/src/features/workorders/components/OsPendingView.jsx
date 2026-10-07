import { CheckCircle2 } from "lucide-react";
import EmptyState from "../../../components/kit/EmptyState";
import Tag from "../../../components/kit/Tag";
import OsRow from "./OsRow";

// Aba "Pendências" das OS: as que estão travadas esperando alguém — autorização, aceite do
// termo de recebimento ou devolução de itens. `items` = [{ os, blockers }], já ordenadas.

export default function OsPendingView({ items }) {
  if (items.length === 0) {
    return (
      <EmptyState
        icon={CheckCircle2}
        title="Nenhuma OS travada"
        description="OS aguardando autorização, aceite do termo de recebimento ou devolução de itens aparecem aqui."
      />
    );
  }
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">OS aguardando alguém ({items.length})</h2>
      <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
        {items.map(({ os, blockers }) => (
          <OsRow key={os.id} os={os} extra={blockers.map((b) => <Tag key={b.key}>{b.label}</Tag>)} />
        ))}
      </div>
    </section>
  );
}
