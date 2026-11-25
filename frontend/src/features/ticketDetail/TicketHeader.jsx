import { useState } from "react";
import { ArrowLeft, Ban, CheckCircle2, ChevronDown, ChevronUp, Clock, Flag, Link2, MoreHorizontal, Pin, PinOff, RotateCcw, Trash2, UserCheck, Users2, Wrench } from "lucide-react";
import { ActiveOsTag, Spinner, StatusBadge } from "../../components/ui";
import Avatar from "../../components/kit/Avatar";
import Popover from "../../components/kit/Popover";
import SlaChip from "../sla/SlaChip";
import PriorityIcon from "../tickets/components/PriorityIcon";
import NucleoCheck, { nucleoChange } from "../tickets/components/NucleoCheck";
import { PRIORITY_OPTIONS } from "../tickets/constants";
import { copyText } from "../../lib/clipboard";
import { formatTicketOpenElapsed } from "../../lib/statuses";
import { serverNow } from "../../lib/serverTime";
import { DONE_STATUSES, NUCLEO_LABEL, PAUSED_STATUSES, RUNNING_STATUSES, TRANSITION_LABEL, TRANSITION_LABEL_REMOTE } from "./constants";

// Cabeçalho do chamado, fixo ao rolar: título e situação à esquerda; à direita o próximo passo
// em destaque e um menu "⋯" com as ações menos frequentes (pausar, cancelar, excluir…).

const IN_PROGRESS = ["VIEWED", "EN_ROUTE", "IN_SERVICE", "PAUSADO", "MANUTENCAO"];

function MenuItem({ icon: Icon, danger, onClick, close, children }) {
  return (
    <button
      type="button"
      onClick={() => { close(); onClick(); }}
      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition hover:bg-slate-100 dark:hover:bg-gray-700 ${danger ? "text-red-600 dark:text-red-400" : "text-slate-700 dark:text-gray-200"}`}
    >
      <Icon size={14} className="shrink-0" /> {children}
    </button>
  );
}

function Meta({ children }) {
  return <span className="inline-flex min-w-0 items-center gap-1.5">{children}</span>;
}

export default function TicketHeader({
  ticket, user, canTransition, canPauseOrResume, isAdmin, primary, loading, dock, neighbors, onChangeFlag,
  onBack, onAssume, onTakeover, onAdvance, onGoToCompletion, onResume, onReopen,
  onPause, onMaintenance, onCancel, onDelete, onTransfer,
}) {
  const t = ticket;
  const mine = t.technician?.id === user?.id;
  const done = DONE_STATUSES.includes(t.status);
  const paused = PAUSED_STATUSES.includes(t.status);
  const labels = t.isRemote ? TRANSITION_LABEL_REMOTE : TRANSITION_LABEL;
  const canAssume = canTransition && !t.technician && (t.allowedNext ?? []).includes("VIEWED");
  const canTakeover = canTransition && !!t.technician && !mine && IN_PROGRESS.includes(t.status);
  const canPin = mine && !done;
  const canTransfer = canTransition && t.status !== "OPEN" && !done;
  const pinned = dock.isPinned(t.id);
  // "Levar para o meu núcleo" ao lado do Assumir: desmarcada por padrão (assumir mantém o núcleo do chamado)
  const [bringNucleo, setBringNucleo] = useState(false);
  const showBring = (canAssume || canTakeover) && nucleoChange(t.nucleoResponsavel, user?.nucleoResponsavel);

  // O botão principal: um só, conforme a situação do chamado
  let main = null;
  if (canPauseOrResume && paused) main = { label: "Retomar chamado", icon: RotateCcw, run: onResume };
  else if (canTransition && done) main = { label: "Reabrir chamado", icon: RotateCcw, run: onReopen };
  else if (canAssume) main = { label: "Assumir", icon: UserCheck, run: () => onAssume(showBring && bringNucleo) };
  else if (canTransition && primary === "COMPLETED") main = { label: labels.COMPLETED, icon: CheckCircle2, run: onGoToCompletion };
  else if (canTransition && primary) main = { label: labels[primary], icon: CheckCircle2, run: () => onAdvance(primary) };

  const hasMenu = canTransition || canPauseOrResume || isAdmin;
  const priorityLabel = PRIORITY_OPTIONS.find((p) => p.value === t.priority)?.label ?? "Média";

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-gray-800 dark:bg-gray-900/95">
      <div className="mx-auto max-w-[81.25rem] space-y-2 px-4 py-3 md:px-6">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onBack} className="flex items-center gap-1.5 text-sm text-slate-500 transition hover:text-slate-800 dark:text-gray-400 dark:hover:text-gray-100">
            <ArrowLeft size={14} /> Painel
          </button>
          {neighbors.hasList && (
            <span className="flex items-center">
              <button type="button" disabled={!neighbors.prev} onClick={() => neighbors.go(neighbors.prev)} title="Chamado anterior" aria-label="Chamado anterior" className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-gray-800"><ChevronUp size={15} /></button>
              <button type="button" disabled={!neighbors.next} onClick={() => neighbors.go(neighbors.next)} title="Próximo chamado" aria-label="Próximo chamado" className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-gray-800"><ChevronDown size={15} /></button>
            </span>
          )}

          <div className="ml-auto flex items-center gap-2">
            {canPin && (
              <button type="button" onClick={() => (pinned ? dock.unpin(t.id) : dock.pin(t))} title={pinned ? "Remover da barra inferior" : "Fixar na barra inferior"} className="btn-secondary px-3 py-1.5 text-xs">
                {pinned ? <><PinOff size={14} /> <span className="hidden sm:inline">Desafixar</span></> : <><Pin size={14} /> <span className="hidden sm:inline">Fixar</span></>}
              </button>
            )}
            {canTransfer && (
              <button type="button" onClick={onTransfer} disabled={loading} title="Passar o chamado para outro técnico" className="btn-secondary px-3 py-1.5 text-xs">
                <Users2 size={14} /> <span className="hidden sm:inline">Transferir</span>
              </button>
            )}
            {showBring && (
              <NucleoCheck checked={bringNucleo} onChange={setBringNucleo} label="Levar para o meu núcleo" nucleo={user.nucleoResponsavel} />
            )}
            {canTakeover && (
              <button type="button" onClick={() => onTakeover(showBring && bringNucleo)} disabled={loading} title={`Tirar o chamado de ${t.technician.name} e assumir`} className="btn-secondary px-3 py-1.5 text-xs">
                <UserCheck size={14} /> Assumir
              </button>
            )}
            {main && (
              <button type="button" onClick={main.run} disabled={loading} className="btn-primary px-4 py-1.5 text-sm disabled:opacity-60">
                {loading ? <Spinner className="h-4 w-4 !text-white" /> : <main.icon size={15} />} {main.label}
              </button>
            )}
            {hasMenu && (
              <Popover
                align="right"
                width="w-56"
                trigger={({ toggle }) => (
                  <button type="button" onClick={toggle} title="Mais ações" aria-label="Mais ações" className="btn-secondary px-2 py-1.5"><MoreHorizontal size={16} /></button>
                )}
              >
                {({ close }) => (
                  <div className="-m-2 space-y-0.5">
                    <MenuItem icon={Link2} close={close} onClick={() => copyText(window.location.href)}>Copiar link</MenuItem>
                    {canPauseOrResume && RUNNING_STATUSES.includes(t.status) && (
                      <>
                        <MenuItem icon={Flag} close={close} onClick={onPause}>Pausar com flag…</MenuItem>
                        <MenuItem icon={Wrench} close={close} onClick={onMaintenance}>Colocar em manutenção</MenuItem>
                      </>
                    )}
                    {canPauseOrResume && paused && onChangeFlag && <MenuItem icon={Flag} close={close} onClick={onChangeFlag}>Trocar flag…</MenuItem>}
                    {canTransition && !done && <MenuItem icon={Ban} close={close} onClick={onCancel}>Cancelar chamado</MenuItem>}
                    {isAdmin && <MenuItem icon={Trash2} danger close={close} onClick={onDelete}>Excluir chamado</MenuItem>}
                  </div>
                )}
              </Popover>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-lg font-semibold leading-tight text-slate-900 dark:text-gray-100">{t.subcategory?.name ?? t.category?.name ?? "Chamado"}</h1>
          <StatusBadge status={t.status} flag={t.pauseFlag} />
          <ActiveOsTag activeWorkOrder={t.activeWorkOrder} />
          <SlaChip ticket={t} />
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-gray-400">
          <Meta><span className="font-mono">{t.ticketNumber}</span></Meta>
          <Meta><PriorityIcon priority={t.priority} /> {priorityLabel}</Meta>
          <Meta>{t.beneficiaryName ?? t.requesterName}{(t.beneficiaryDept || t.department) ? ` · ${t.beneficiaryDept || t.department}` : ""}</Meta>
          <Meta><Avatar name={t.technician?.name} userId={t.technician?.id} size="sm" /> {t.technician?.name ?? "Sem técnico"}</Meta>
          {t.nucleoResponsavel && <Meta>{NUCLEO_LABEL[t.nucleoResponsavel]?.split(" – ")[0] ?? t.nucleoResponsavel}</Meta>}
          <Meta><Clock size={11} /> Aberto há {formatTicketOpenElapsed(t, serverNow())}</Meta>
        </div>
      </div>
    </header>
  );
}
