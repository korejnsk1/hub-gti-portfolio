import { RotateCcw, CheckCircle2 } from "lucide-react";
import EmptyState from "../../../components/kit/EmptyState";
import ApprovalSection from "./ApprovalSection";
import MyEventsCard from "./MyEventsCard";
import TicketRow from "./TicketRow";

// Aba "Pendências": tudo o que pede uma ação do usuário e antes ficava empilhado acima do
// quadro — chamados reabertos, aprovações (GTI e do setor) e os eventos que ele atende.

export default function PendingView({ reopened, unreadMsgs, onClearUnread, gtiQueue, deptQueue, orphanQueue, showEvents, showEmpty }) {
  const total = reopened.length + gtiQueue.items.length + deptQueue.items.length + (orphanQueue?.items.length ?? 0);

  return (
    <div className="space-y-6">
      {showEmpty && total === 0 && (
        <EmptyState icon={CheckCircle2} title="Nada pendente por aqui" description="Chamados reabertos e aprovações que precisarem de você aparecem nesta aba." />
      )}

      {reopened.length > 0 && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-gray-100">
            <RotateCcw size={15} className="text-amber-500" />
            Chamados reabertos ({reopened.length})
          </h2>
          <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
            {reopened.map((t) => (
              <TicketRow key={t.id} ticket={t} unreadMsgCount={unreadMsgs[t.id] || 0} onClearUnread={() => onClearUnread(t.id)} />
            ))}
          </div>
        </section>
      )}

      <ApprovalSection title="Aprovações de eventos — GTI" queue={gtiQueue} rejectTitle="Reprovar solicitação de evento" />
      <ApprovalSection title="Aprovações pendentes do seu setor" queue={deptQueue} rejectTitle="Reprovar solicitação" />
      {orphanQueue && (
        <ApprovalSection
          title="Aprovações paradas — setor sem chefe validado" queue={orphanQueue} rejectTitle="Reprovar solicitação" tone="amber"
          hint="Nenhum chefe ativo e validado responde por esses setores, então ninguém além dos administradores vê estes pedidos. Aprove ou reprove aqui, ou valide o chefe em Usuários (função Chefe de Setor)."
        />
      )}

      {showEvents && <MyEventsCard />}
    </div>
  );
}
