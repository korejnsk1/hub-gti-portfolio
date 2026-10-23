import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Pin, PinOff, UserCheck } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useSocket } from "../../context/SocketContext";
import { Linkify, StatusBadge } from "../../components/ui";
import Avatar from "../../components/kit/Avatar";
import Tag from "../../components/kit/Tag";
import { PRIORITY_OPTIONS } from "../tickets/constants";
import OsLine from "../tickets/components/OsLine";
import PriorityIcon from "../tickets/components/PriorityIcon";
import NucleoCheck, { nucleoChange } from "../tickets/components/NucleoCheck";
import { useDock } from "../dock/DockContext";
import PeekShell, { PeekSection } from "./PeekShell";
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

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/tickets/${id}`);
      setT(data);
      setError("");
    } catch (e) {
      setT(null);
      setError(e.response?.data?.error || "Não foi possível carregar o chamado");
    }
  }, [id]);

  useEffect(() => { setT(null); setError(""); setTransferTo(""); setMoveNucleo(true); setBringNucleo(false); load(); }, [load]);

  // Mantém o resumo em dia quando o chamado muda (inclusive por ações feitas aqui mesmo)
  useEffect(() => {
    const s = socket?.current;
    if (!s) return undefined;
    let timer;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(load, 400); };
    s.on("ticket:updated", refresh);
    return () => { clearTimeout(timer); s.off("ticket:updated", refresh); };
  }, [socket, load]);

  const action = useQuickAction(load);
  const mine = t?.technician?.id === user?.id;
  const approvalOk = !!t && t.approvalStatus !== "PENDING" && t.approvalStatus !== "REJECTED";
  // Aberto sem técnico: assume pela transição. Em andamento com outro técnico: toma o chamado dele.
  const takeover = !!t && !!t.technician && !mine && IN_PROGRESS.includes(t.status);
  const canAssume = approvalOk && ((t.status === "OPEN" && !t.technician) || takeover);
  const canTransfer = !!t && IN_PROGRESS.includes(t.status) && (mine || user?.role === "ADMIN");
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

          {(t.freeTextDescription || extra.length > 0 || t.anyDeskCode) && (
            <PeekSection title="Descrição">
              {t.freeTextDescription && <p className="line-clamp-6 whitespace-pre-wrap text-sm text-slate-700 dark:text-gray-200"><Linkify text={t.freeTextDescription} /></p>}
              {t.anyDeskCode && <Row label="AnyDesk"><span className="font-mono">{t.anyDeskCode}</span></Row>}
              {extra.map(([k, v]) => <Row key={k} label={<span className="capitalize">{k}</span>}>{v}</Row>)}
            </PeekSection>
          )}

          {t.activeWorkOrder && (
            <PeekSection title="Ordem de serviço">
              <Link to={`/painel/os/${t.activeWorkOrder.id}`} className="block hover:underline"><OsLine activeWorkOrder={t.activeWorkOrder} /></Link>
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
    </PeekShell>
  );
}
