import { useCallback, useEffect, useState } from "react";
import { CalendarClock, Paperclip, PartyPopper, UserCheck } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import Avatar from "../../components/kit/Avatar";
import Tag from "../../components/kit/Tag";
import PeekShell, { PeekSection } from "../peek/PeekShell";
import useQuickAction from "../peek/useQuickAction";
import { DeadlineChip, StatusPill, fmtDate, sectorPath, useSectorConfig, useSectorLive } from "./sectorUtils";
import { requestSummary, semanticField } from "./formUtils";
import { ApprovalBadge, FlagCount, PriorityBadge, SlaChip, TagList } from "./badges";

// Resumo da solicitação no painel lateral (mesmo molde do resumo de chamado/OS). Ação rápida: assumir
// a solicitação; mudar de status continua só na página completa.

export default function SectorPeek({ code, id }) {
  const { user } = useAuth();
  const { config, statusOf } = useSectorConfig(code);
  const [req, setReq] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setReq((await api.get(`/sectors/${code}/requests/${id}`)).data);
      setError("");
    } catch (e) {
      setReq(null);
      setError(e.response?.data?.error || "Não foi possível carregar a solicitação");
    }
  }, [code, id]);

  useEffect(() => { setReq(null); setError(""); load(); }, [load]);
  useSectorLive(code, load);

  const action = useQuickAction(load);
  const final = req && !!statusOf(req.status).final;
  const mine = req?.assignedTo?.id === user?.id;
  const assume = () => action.run(() => api.patch(`/sectors/${code}/requests/${id}/assign`, { assignedToId: user.id }), "Você assumiu a solicitação");

  const actions = req?.can.assign && !final && !mine && (
    <button type="button" disabled={action.busy} onClick={assume} className="btn-primary px-3 py-1.5 text-xs"><UserCheck size={14} /> Assumir</button>
  );

  // Primeira resposta de texto longo (ex.: ASCOM → conteúdo do material), como resumo do pedido
  const longField = req && config ? [...(req.type?.fields ?? []), ...config.formFields].find((f) => f.type === "textarea" && req.formData?.[f.key]) : null;
  const content = longField ? req.formData[longField.key] : null;
  const deadlineLabel = semanticField(config, "deliveryDate")?.label ?? "Prazo";
  const eventLabel = semanticField(config, "eventDate")?.label ?? "Data do evento";

  return (
    <PeekShell
      eyebrow={req?.number}
      title={req?.typeName ?? "Solicitação"}
      subtitle={req ? requestSummary(req) || req.categoryName : null}
      fullHref={sectorPath(code, `/solicitacao/${id}`)}
      loading={!req && !error}
      error={error}
      actions={actions}
    >
      {req && config && (
        <>
          {action.error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300">{action.error}</p>}

          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={req.status} statusOf={statusOf} />
            {req.quantity != null && <Tag>{req.quantity} un.</Tag>}
            <ApprovalBadge status={req.approvalStatus} />
            <PriorityBadge priority={req.priority} quiet />
            <SlaChip dueAt={req.dueAt} final={final} />
            <FlagCount count={req.openFlags} />
            <TagList tags={req.tags} max={4} />
          </div>

          {(req.deliveryDate || req.eventDate) && (
            <PeekSection title="Prazos">
              {req.deliveryDate && <p className="flex items-center gap-2 text-sm text-slate-700 dark:text-gray-200"><CalendarClock size={13} className="shrink-0 text-slate-400" /> {deadlineLabel} <DeadlineChip date={req.deliveryDate} final={final} prefix="" /></p>}
              {req.eventDate && <p className="flex items-center gap-2 text-sm text-slate-700 dark:text-gray-200"><PartyPopper size={13} className="shrink-0 text-slate-400" /> {eventLabel} {fmtDate(req.eventDate)}</p>}
            </PeekSection>
          )}

          <PeekSection title="Solicitante">
            <p className="flex items-center gap-2 text-sm text-slate-700 dark:text-gray-200">
              <Avatar name={req.requester?.name ?? req.requesterName} userId={req.requester?.id} src={req.requester?.photoUrl} size="md" /> {req.requester?.name ?? req.requesterName}
            </p>
            {req.requester?.telefone && <p className="text-xs text-slate-500 dark:text-gray-400">{req.requester.telefone}</p>}
          </PeekSection>

          <PeekSection title="Responsável">
            {req.assignedTo
              ? <p className="flex items-center gap-2 text-sm text-slate-700 dark:text-gray-200"><Avatar name={req.assignedTo.name} userId={req.assignedTo.id} src={req.assignedTo.photoUrl} size="md" /> {req.assignedTo.name}</p>
              : <p className="text-sm text-slate-400 dark:text-gray-500">Ninguém assumiu ainda</p>}
          </PeekSection>

          {content && (
            <PeekSection title={longField.label}>
              <p className="line-clamp-6 whitespace-pre-wrap break-words text-sm text-slate-700 [overflow-wrap:anywhere] dark:text-gray-200">{content}</p>
            </PeekSection>
          )}

          {req.files.length > 0 && (
            <PeekSection title="Anexos">
              <p className="flex items-center gap-1.5 text-sm text-slate-700 dark:text-gray-200"><Paperclip size={13} className="text-slate-400" /> {req.files.length} arquivo{req.files.length !== 1 ? "s" : ""}</p>
            </PeekSection>
          )}
        </>
      )}
    </PeekShell>
  );
}
