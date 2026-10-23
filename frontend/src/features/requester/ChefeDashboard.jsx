import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, ChevronRight, Plus, RefreshCw, Search, ShieldCheck, Ticket, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { Spinner, StatusBadge } from "../../components/ui";
import Avatar from "../../components/kit/Avatar";
import EmptyState from "../../components/kit/EmptyState";
import Tabs from "../../components/kit/Tabs";
import AlertBalloon from "../tickets/components/AlertBalloon";
import ApprovalCard from "../tickets/components/ApprovalCard";
import PendingTasks from "./PendingTasks";
import RejectDialog from "./RejectDialog";
import useChefeData from "./useChefeData";
import useRequesterTasks from "./useRequesterTasks";
import ModuleApprovals, { useModuleApprovals } from "../sector/ModuleApprovals";

// Painel do chefe de setor. Em "Pendências" fica tudo que espera uma decisão dele (aprovar chamados
// do setor, eventos da GTI, autorizar OS, aceitar termos); em "Chamados do setor", o acompanhamento
// dos chamados abertos. A aba fica na URL (?tab=setor).

function SectionTitle({ icon: Icon, children, count }) {
  return (
    <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-gray-100">
      <Icon size={15} className="text-slate-400 dark:text-gray-500" /> {children}
      <span className="rounded-full bg-slate-200 px-2 text-[11px] font-semibold leading-5 text-slate-600 dark:bg-gray-700 dark:text-gray-300">{count}</span>
    </h2>
  );
}

function SectorRow({ t }) {
  // trackToken só vem quando o próprio chefe abriu o chamado: só nesse caso ele entra no acompanhamento
  const own = !!t.trackToken;
  const Row = own ? Link : "div";
  return (
    <li>
      <Row {...(own ? { to: `/acompanhar/${t.ticketNumber}/${t.trackToken}` } : {})} className={`flex items-center gap-3 px-4 py-3 ${own ? "transition hover:bg-slate-50 dark:hover:bg-gray-800/60" : ""}`}>
        <Avatar name={t.requesterName} size="xl" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-slate-400 dark:text-gray-500">{t.ticketNumber}</span>
            <StatusBadge status={t.status} flag={t.pauseFlag} />
            {own && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700 dark:bg-brand-900/30 dark:text-brand-400">Aberto por você</span>}
          </div>
          <p className="mt-0.5 truncate text-sm font-medium text-slate-800 dark:text-gray-100">{t.category?.name}{t.subcategory ? ` · ${t.subcategory.name}` : ""}</p>
          <p className="truncate text-xs text-slate-500 dark:text-gray-400">{t.requesterName}{t.technician ? ` · técnico: ${t.technician.name}` : ""}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 text-xs text-slate-400 dark:text-gray-500">
          {t.openedAt ? new Date(t.openedAt).toLocaleDateString("pt-BR") : ""}
          {own && <ChevronRight size={14} />}
        </div>
      </Row>
    </li>
  );
}

export default function ChefeDashboard() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "setor" ? "setor" : "pendencias";
  const data = useChefeData();
  const tasks = useRequesterTasks();
  const modules = useModuleApprovals();
  const [query, setQuery] = useState("");

  const pending = data.approvals.length + data.gti.length + tasks.count + modules.items.length;
  const tabs = [
    { key: "pendencias", label: "Pendências", count: pending },
    { key: "setor", label: "Chamados do setor", count: data.open.length },
  ];

  const sector = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.open.filter((t) => !q || [t.ticketNumber, t.requesterName, t.category?.name, t.subcategory?.name].some((v) => String(v ?? "").toLowerCase().includes(q)));
  }, [data.open, query]);

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <AlertBalloon />
      <main className="space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Olá, {user?.name?.split(" ")[0]}</h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">Painel de aprovações — Chefe de Setor</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => { data.reload(); tasks.reload(); modules.reload(); }} title="Atualizar" aria-label="Atualizar" className="rounded-xl p-2 text-slate-500 transition hover:bg-white hover:text-brand-600 dark:text-gray-400 dark:hover:bg-gray-800"><RefreshCw size={16} /></button>
            <Link to="/novo-chamado" className="btn-primary px-4 py-2 text-sm"><Plus size={15} /> Abrir chamado</Link>
          </div>
        </div>

        <Tabs items={tabs} value={tab} onChange={(k) => setParams(k === "pendencias" ? {} : { tab: k }, { replace: true })} />

        {data.loading ? (
          <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
        ) : tab === "pendencias" ? (
          <div key="p" className="motion-rise space-y-6">
            <PendingTasks tasks={tasks} />

            {data.approvals.length > 0 && (
              <section aria-label="Chamados aguardando aprovação">
                <SectionTitle icon={ShieldCheck} count={data.approvals.length}>Chamados aguardando sua aprovação</SectionTitle>
                <div className="motion-stagger grid gap-3 xl:grid-cols-2">
                  {data.approvals.map((t) => <ApprovalCard key={t.id} ticket={t} acting={data.acting} onApprove={() => data.approve(t)} onReject={() => data.startReject(t)} />)}
                </div>
              </section>
            )}

            <ModuleApprovals data={modules} />

            {data.isGtiChief && data.gti.length > 0 && (
              <section aria-label="Eventos aguardando a GTI">
                <SectionTitle icon={ShieldCheck} count={data.gti.length}>Aprovações de eventos — GTI</SectionTitle>
                <div className="motion-stagger grid gap-3 xl:grid-cols-2">
                  {data.gti.map((t) => <ApprovalCard key={t.id} ticket={t} acting={data.acting} onApprove={() => data.approve(t, true)} onReject={() => data.startReject(t, true)} />)}
                </div>
              </section>
            )}

            {pending === 0 && (
              <EmptyState icon={CheckCircle2} title="Nada aguardando você" description="Quando um chamado do seu setor precisar de aprovação, ou uma OS de autorização, ele aparece aqui." />
            )}
          </div>
        ) : (
          <div key="s" className="motion-rise space-y-3">
            {data.open.length > 0 && (
              <div className="relative max-w-sm">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Número, solicitante ou categoria" aria-label="Buscar chamado do setor" className="field-input rounded-full py-1.5 pl-8 pr-8 text-sm" />
                {query && <button type="button" onClick={() => setQuery("")} aria-label="Limpar busca" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500"><X size={14} /></button>}
              </div>
            )}
            {data.open.length === 0 ? (
              <EmptyState icon={Ticket} title="Nenhum chamado aberto no seu setor" description="Os chamados em andamento do seu setor aparecem aqui, só para acompanhamento." />
            ) : sector.length === 0 ? (
              <EmptyState icon={Search} title="Nenhum chamado encontrado" />
            ) : (
              <ul className="card divide-y divide-slate-100 overflow-hidden dark:divide-gray-700/60">{sector.map((t) => <SectorRow key={t.id} t={t} />)}</ul>
            )}
          </div>
        )}
      </main>

      {data.rejecting && (
        <RejectDialog
          title={data.rejecting.gti ? "Reprovar evento" : "Reprovar solicitação"}
          placeholder="Motivo da reprovação..."
          confirmLabel="Reprovar"
          acting={data.acting}
          error={data.err}
          onConfirm={data.confirmReject}
          onCancel={data.cancelReject}
        />
      )}
    </div>
  );
}
