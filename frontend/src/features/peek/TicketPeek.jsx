import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Pin, PinOff, Plus, UserCheck } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useSocket, useOnReconnect } from "../../context/SocketContext";
import { Linkify, StatusBadge } from "../../components/ui";
import Avatar from "../../components/kit/Avatar";
import Tag from "../../components/kit/Tag";
import { PRIORITY_OPTIONS } from "../tickets/constants";
import OsLine, { shownOs } from "../tickets/components/OsLine";
import OsProgress, { stepTone } from "../tickets/components/OsProgress";
import LinkedCreateOsModal from "../workorders/LinkedCreateOsModal";
import OsFlagChips from "../ticketFlags/OsFlagChips";
import { useToast } from "../../context/ToastContext";
import { shortOsNumber } from "../../lib/osConstants";
import SlaMeters from "../sla/SlaMeters";
import { useSlaView } from "../sla/useSla";
import PriorityIcon from "../tickets/components/PriorityIcon";
import NucleoCheck, { nucleoChange } from "../tickets/components/NucleoCheck";
import { useDock } from "../dock/DockContext";
import PeekShell, { PeekSection } from "./PeekShell";
import { usePeek } from "./PeekContext";
import useQuickAction from "./useQuickAction";

// Resumo do chamado no painel lateral. As ações rápidas reaproveitam as chamadas e as regras
// que já existem no servidor (mudar de status continua só na tela completa):
//  - Assumir: Aberto → Visualizado com quem clicou; o chamado fica no núcleo dele, a menos que
//    "Levar para o meu núcleo" esteja marcada. O servidor recusa se houver aprovação pendente.
//  - Transferir: troca o técnico de um chamado já em andamento ("Transferir para o núcleo do
//    técnico", marcada por padrão, leva o chamado junto).

const IN_PROGRESS = ["VIEWED", "EN_ROUTE", "IN_SERVICE", "PAUSADO", "MANUTENCAO"];
const when = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// extraData de formulários personalizados: só valores simples e curtos viram linhas
function extraRows(extraData) {
  if (!extraData || typeof extraData !== "object") return [];
  return Object.entries(extraData)
    .filter(([, v]) => ["string", "number"].includes(typeof v) && String(v).trim() !== "" && String(v).length <= 200)
    .slice(0, 6)
    .map(([k, v]) => [k.replace(/_/g, " "), String(v)]);
}

function Row({ label, children }) {
  return (
    <div className="flex gap-2 text-sm">
      <span className="w-24 shrink-0 text-xs text-slate-400 dark:text-gray-500">{label}</span>
      <span className="min-w-0 flex-1 text-slate-700 dark:text-gray-200">{children}</span>
    </div>
  );
}

// Etapa da barra de OS escolhida na visualização rápida: tipo, situação, número e atalho para a OS
function OsStepInfo({ step, onCreate }) {
  const tone = stepTone(step);
  return (
    <div className="mt-2 space-y-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-gray-700 dark:bg-gray-800/60">
      <p className="flex items-center justify-between gap-2">
        <span className="font-semibold text-slate-800 dark:text-gray-100">{step.label}</span>
        <span className={`font-medium ${tone.text}`}>{tone.label}</span>
      </p>
      {step.id ? (
        <>
          <p className="text-slate-600 dark:text-gray-300">{step.tipo?.name} · <span className="font-mono">{step.osNumber}</span> <span className="text-slate-400">({shortOsNumber(step.osNumber)})</span></p>
          {step.flags?.length > 0 && <div><OsFlagChips flags={step.flags} max={6} /></div>}
          <Link to={`/painel/os/${step.id}`} className="inline-block font-medium text-brand-600 hover:underline dark:text-brand-400">Abrir OS</Link>
        </>
      ) : (
        <>
          <p className="text-slate-500 dark:text-gray-400">Ainda não há OS de {step.label.toLowerCase()} neste chamado.</p>
          {onCreate && (
            <button type="button" onClick={onCreate} className="btn-primary mt-1 px-3 py-1.5 text-xs">
              <Plus size={13} /> Criar OS de {step.label.toLowerCase()}
            </button>
          )}
        </>
      )}
    </div>
  );
}

export default function TicketPeek({ id }) {
  const { user } = useAuth();
  const socket = useSocket();
  const dock = useDock();
  const [t, setT] = useState(null);
  const [error, setError] = useState("");
  const [technicians, setTechnicians] = useState(null);
  const [transferTo, setTransferTo] = useState("");
  const [moveNucleo, setMoveNucleo] = useState(true);
  const [bringNucleo, setBringNucleo] = useState(false);
  const [osStep, setOsStep] = useState(null);
  const [createStep, setCreateStep] = useState(null);
  const addToast = useToast();
  const peek = usePeek();

  const hadAccess = useRef(false);
  const transferred = useRef(false);
  // Em ref: `peek` muda a cada atualização da lista do quadro e o `load` não pode mudar junto (zeraria o painel)
  const leave = useRef(null);
  leave.current = (notify) => {
    if (notify) addToast({ message: "Você não tem mais acesso a este chamado", type: "info" });
    peek.close();
  };

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/tickets/${id}`);
      setT(data);
      setError("");
      hadAccess.current = true;
      transferred.current = false;
    } catch (e) {
      // Chamado que estava aberto aqui e saiu do escopo (transferido por mim ou por outra pessoa para outro
      // núcleo): fecha o painel em vez de trocar o resumo por um erro
      if (e.response?.status === 403 && hadAccess.current) {
        leave.current(!transferred.current);
        return;
      }
      setT(null);
      setError(e.response?.data?.error || "Não foi possível carregar o chamado");
    }
  }, [id]);

  useEffect(() => {
    hadAccess.current = false;
    transferred.current = false;
    setT(null); setError(""); setTransferTo(""); setMoveNucleo(true); setBringNucleo(false); setOsStep(null); load();
  }, [load]);

  const osIdsRef = useRef(new Set());
  osIdsRef.current = new Set([...(t?.osSteps ?? []).map((s) => s.id), t?.activeWorkOrder?.id].filter(Boolean));

  // Mantém o resumo em dia quando o chamado muda (inclusive por ações feitas aqui mesmo) e quando uma
  // OS dele muda de status ou de flags — isso nem sempre dispara ticket:updated
  useEffect(() => {
    const s = socket?.current;
    if (!s) return undefined;
    let timer;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(load, 400); };
    const onOsUpdated = ({ id: osId } = {}) => { if (osIdsRef.current.has(Number(osId))) refresh(); };
    s.on("ticket:updated", refresh);
    s.on("workorder:updated", onOsUpdated);
    s.on("workorder:created", refresh);
    return () => {
      clearTimeout(timer);
      s.off("ticket:updated", refresh);
      s.off("workorder:updated", onOsUpdated);
      s.off("workorder:created", refresh);
    };
  }, [socket, load]);

  useOnReconnect(load);
  const action = useQuickAction(load);
  const slaInfo = useSlaView(t);
  const mine = t?.technician?.id === user?.id;
  const approvalOk = !!t && t.approvalStatus !== "PENDING" && t.approvalStatus !== "REJECTED";
  // Aberto sem técnico: assume pela transição. Em andamento com outro técnico: toma o chamado dele.
  const takeover = !!t && !!t.technician && !mine && IN_PROGRESS.includes(t.status);
  const canAssume = approvalOk && ((t.status === "OPEN" && !t.technician) || takeover);
  const canTransfer = !!t && IN_PROGRESS.includes(t.status) && (mine || user?.role === "ADMIN");
  // Criar OS (etapa sem OS na barra): só técnicos e administradores, como na tela de OS
  const canCreateOs = ["TECHNICIAN", "ADMIN"].includes(user?.role);
  const canPin = !!t && mine && !["COMPLETED", "CANCELADO"].includes(t.status);
  const pinned = dock.isPinned(id);
  const showBring = canAssume && nucleoChange(t?.nucleoResponsavel, user?.nucleoResponsavel);

  function assume() {
    // Assumir mantém o núcleo e a unidade do chamado, a menos que "Levar para o meu núcleo" esteja marcada
    const bring = showBring && bringNucleo;
    if (takeover) {
      return action.run(async () => {
        await api.patch(`/tickets/${id}/assign`, { assignedTechId: user.id, moveToTechNucleo: bring });
        dock.pin(t, { open: false });
      }, "Chamado assumido");
    }
    return action.run(async () => {
      await api.post(`/tickets/${id}/transition`, { toStatus: "VIEWED", assignedTechId: user.id, moveToTechNucleo: bring || undefined });
      dock.pin(t, { open: false }); // chamado assumido já vai para a barra de fixados
    }, "Chamado assumido");
  }

  async function openTransfer() {
    if (technicians) return;
    try { setTechnicians((await api.get("/technicians")).data); } catch { setTechnicians([]); }
  }

  function transfer() {
    return action.run(async () => {
      await api.patch(`/tickets/${id}/assign`, { assignedTechId: Number(transferTo), moveToTechNucleo: moveNucleo });
      transferred.current = true;
      setTransferTo("");
    }, "Chamado transferido");
  }

  const title = t ? (t.subcategory?.name ?? t.category?.name ?? "Chamado") : "Chamado";
  const extra = t ? extraRows(t.extraData) : [];
  const history = t ? [...(t.history ?? [])].reverse().slice(0, 5) : [];

  const actions = t && (
    <>
      {canAssume && (
        <button type="button" disabled={action.busy} onClick={assume} className="btn-primary px-3 py-1.5 text-xs">
          <UserCheck size={14} /> Assumir
        </button>
      )}
      {showBring && (
        <NucleoCheck checked={bringNucleo} onChange={setBringNucleo} label="Levar para o meu núcleo" nucleo={user.nucleoResponsavel} />
      )}
      {canPin && (
        <button
          type="button"
          onClick={() => (pinned ? dock.unpin(id) : dock.pin(t))}
          className="btn-secondary px-3 py-1.5 text-xs"
          title={pinned ? "Remover da barra inferior" : "Fixar na barra inferior para conversar com o solicitante"}
        >
          {pinned ? <><PinOff size={14} /> Desafixar</> : <><Pin size={14} /> Fixar</>}
        </button>
      )}
    </>
  );

  return (
    <PeekShell
      eyebrow={t?.ticketNumber}
      title={title}
      subtitle={t ? `${t.category?.name ?? ""}${t.subcategory ? ` › ${t.subcategory.name}` : ""}` : null}
      fullHref={`/painel/chamado/${id}`}
      loading={!t && !error}
      error={error}
      actions={actions}
    >
      {t && (
        <>
          {action.error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300">{action.error}</p>}

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={t.status} flag={t.pauseFlag} />
            <span className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-gray-300">
              <PriorityIcon priority={t.priority} /> {PRIORITY_OPTIONS.find((p) => p.value === t.priority)?.label ?? "Média"}
            </span>
            {t.approvalStatus === "PENDING" && <Tag>Aguardando aprovação do chefe</Tag>}
            {t.approvalStatus === "REJECTED" && <Tag>Reprovado pelo chefe</Tag>}
          </div>

          <PeekSection title="Solicitante">
            <Row label="Nome">{t.requesterName}</Row>
            <Row label="Setor">{t.department}</Row>
            {t.requesterEmail && <Row label="E-mail"><span className="break-all">{t.requesterEmail}</span></Row>}
            {t.requesterMatricula && <Row label="Matrícula">{t.requesterMatricula}</Row>}
            {t.beneficiaryName && <Row label="Aberto para">{t.beneficiaryName}{t.beneficiaryDept ? ` · ${t.beneficiaryDept}` : ""}</Row>}
          </PeekSection>

          <PeekSection title="Atendimento">
            <Row label="Técnico">
              {t.technician ? <span className="inline-flex items-center gap-2"><Avatar name={t.technician.name} userId={t.technician.id} size="md" /> {t.technician.name}</span> : <span className="text-slate-400 dark:text-gray-500">Sem técnico</span>}
            </Row>
            <Row label="Núcleo">{t.nucleoResponsavel ?? "GTI"}{t.unit ? ` · ${t.unit.name}` : ""}</Row>
            <Row label="Aberto em">{when(t.openedAt)}</Row>
          </PeekSection>

          {slaInfo && <PeekSection title="SLA"><SlaMeters view={slaInfo} /></PeekSection>}

          {(t.freeTextDescription || extra.length > 0 || t.anyDeskCode) && (
            <PeekSection title="Descrição">
              {t.freeTextDescription && <p className="line-clamp-6 whitespace-pre-wrap text-sm text-slate-700 dark:text-gray-200"><Linkify text={t.freeTextDescription} /></p>}
              {t.anyDeskCode && <Row label="AnyDesk"><span className="font-mono">{t.anyDeskCode}</span></Row>}
              {extra.map(([k, v]) => <Row key={k} label={<span className="capitalize">{k}</span>}>{v}</Row>)}
            </PeekSection>
          )}

          {(t.activeWorkOrder || t.osSteps) && (
            <PeekSection title="Ordem de serviço">
              <OsLine
                activeWorkOrder={t.activeWorkOrder} osSteps={t.osSteps}
                progress={t.osSteps ? <OsProgress steps={t.osSteps} selectedKey={osStep} onSelect={setOsStep} className="mt-0.5" /> : null}
              />
              {t.osSteps && !osStep && <p className="mt-1.5 text-[11px] text-slate-400 dark:text-gray-500">Clique numa etapa da barra para ver a OS dela.</p>}
              {(() => {
                const step = t.osSteps?.find((s) => s.key === osStep);
                if (step) return <OsStepInfo step={step} onCreate={canCreateOs ? () => setCreateStep(step.key) : null} />;
                const os = shownOs(t.activeWorkOrder, t.osSteps);
                return os && !t.osSteps ? <Link to={`/painel/os/${os.id}`} className="mt-1.5 inline-block text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">Abrir OS</Link> : null;
              })()}
            </PeekSection>
          )}

          {history.length > 0 && (
            <PeekSection title="Histórico recente">
              <ul className="space-y-1.5">
                {history.map((h) => (
                  <li key={h.id} className="text-xs text-slate-600 dark:text-gray-300">
                    <span className="font-medium">{h.actor?.name ?? "Sistema"}</span>
                    <span className="text-slate-400 dark:text-gray-500"> · {when(h.createdAt)}</span>
                    {h.internalNote && <p className="line-clamp-2 text-slate-500 dark:text-gray-400">{h.internalNote}</p>}
                  </li>
                ))}
              </ul>
            </PeekSection>
          )}

          {canTransfer && (
            <PeekSection title="Transferir para outro técnico">
              <div className="flex gap-2">
                <select
                  className="field-input flex-1 py-1.5 text-sm"
                  value={transferTo}
                  onFocus={openTransfer}
                  onChange={(e) => setTransferTo(e.target.value)}
                  aria-label="Técnico"
                >
                  <option value="">Escolha o técnico…</option>
                  {(technicians ?? []).filter((x) => x.id !== t.technician?.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
                <button type="button" disabled={!transferTo || action.busy} onClick={transfer} className="btn-secondary px-3 py-1.5 text-xs">Transferir</button>
              </div>
              {(() => {
                const target = (technicians ?? []).find((x) => String(x.id) === String(transferTo))?.nucleoResponsavel;
                return (
                  <label className="mt-2 flex items-center gap-2 text-xs text-slate-600 dark:text-gray-300">
                    <input type="checkbox" checked={moveNucleo} onChange={(e) => setMoveNucleo(e.target.checked)} />
                    Transferir para o núcleo do técnico{target ? ` (${target})` : ""}
                  </label>
                );
              })()}
            </PeekSection>
          )}
        </>
      )}
      {/* No body: o painel lateral tem transform (animação de entrada), que prenderia o modal dentro dele */}
      {createStep && t && createPortal(
        <LinkedCreateOsModal
          ticketId={t.id} stepKey={createStep}
          onClose={() => setCreateStep(null)}
          onCreate={() => {
            const step = createStep;
            setCreateStep(null);
            addToast({ message: "OS criada e vinculada ao chamado", type: "success" });
            load().then(() => setOsStep(step)).catch(() => {});
          }}
        />,
        document.body,
      )}
    </PeekShell>
  );
}
