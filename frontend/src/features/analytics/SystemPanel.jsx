import { Bell, ShieldCheck } from "lucide-react";
import { ACTION_LABELS } from "../../lib/auditLabels";
import { ChartCard, DailyChart, KpiCard } from "./charts";
import { rangeQuery } from "./format";
import useRemote from "./useRemote";
import { LoadError, Loading } from "./widgets";

const NOTIFICATION_LABEL = {
  os_authorization: "Autorização de OS",
  os_term: "Termo de recebimento",
  status: "Mudança de status",
};
const notificationLabel = (t) => NOTIFICATION_LABEL[t] ?? t.replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase());

function Heading({ icon: Icon, children }) {
  return <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-300"><Icon size={14} className="text-slate-400 dark:text-gray-500" />{children}</h2>;
}

// Aba Sistema (só administradores): quem faz o quê no sistema e como as notificações são recebidas
export default function SystemPanel({ range }) {
  const params = rangeQuery(range);
  const audit = useRemote("/analytics/audit/summary", { params });
  const notif = useRemote("/analytics/notifications/summary", { params });
  const a = audit.data;
  const n = notif.data;

  return (
    <div className="space-y-8">
      <section className="space-y-5" aria-label="Auditoria">
        <Heading icon={ShieldCheck}>Auditoria</Heading>
        {audit.error ? <LoadError onRetry={audit.reload} /> : audit.loading && !a ? <Loading height="h-48" /> : a && (
          <>
            <div className="grid grid-cols-2 gap-4 md:max-w-xl">
              <KpiCard label="Ações registradas" value={a.total} hint="no período" />
              <KpiCard label="Tipos de ação" value={a.byAction.length} hint="mais frequentes listadas abaixo" />
            </div>
            <DailyChart data={a.daily} title="Ações por dia" label="Ações" />
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <ChartCard title="Ações mais frequentes" data={a.byAction.map((r) => ({ ...r, label: ACTION_LABELS[r.action] ?? r.action }))} xKey="label" onlyBar />
              <ChartCard title="Quem mais registra ações (Top 10)" data={a.byActor} xKey="actor" onlyBar />
            </div>
          </>
        )}
      </section>

      <section className="space-y-5" aria-label="Notificações">
        <Heading icon={Bell}>Notificações</Heading>
        {notif.error ? <LoadError onRetry={notif.reload} /> : notif.loading && !n ? <Loading height="h-32" /> : n && (
          <>
            <div className="grid grid-cols-2 gap-4 md:max-w-xl">
              <KpiCard label="Notificações enviadas" value={n.total} hint="no sino do sistema" />
              <KpiCard label="Lidas" value={n.readPct == null ? "—" : `${n.readPct}%`} hint={`${n.read} de ${n.total}`} />
            </div>
            <ChartCard title="Por tipo" data={n.byType.map((r) => ({ ...r, label: notificationLabel(r.type) }))} xKey="label" />
          </>
        )}
      </section>
    </div>
  );
}
