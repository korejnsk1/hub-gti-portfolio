import { useCallback, useEffect, useState } from "react";
import { Paperclip, UserCheck } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import Avatar from "../../components/kit/Avatar";
import Tag from "../../components/kit/Tag";
import PeekShell, { PeekSection } from "../peek/PeekShell";
import useQuickAction from "../peek/useQuickAction";
import { DeadlineChip, StatusPill, fmtDate, fmtDateTime, sectorPath, useSectorConfig, useSectorLive } from "./sectorUtils";
import { requestSummary, semanticField } from "./formUtils";
import { ApprovalBadge, PriorityBadge, SlaChip, TagList } from "./badges";

// Resumo da solicitação no painel lateral, no mesmo molde do resumo de chamado da GTI (linhas
// rótulo → valor), mas com menos dados de quem pediu: só nome, setor e telefone. Ação rápida:
// assumir a solicitação; mudar de status continua só na página completa.

function Row({ label, children }) {
  return (
    <div className="flex gap-2 text-sm">
      <span className="w-24 shrink-0 text-xs text-slate-400 dark:text-gray-500">{label}</span>
      <span className="min-w-0 flex-1 text-slate-700 dark:text-gray-200">{children}</span>
    </div>
  );
}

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
  const history = req ? [...(req.history ?? [])].reverse().slice(0, 5) : [];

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
            <TagList tags={req.tags} max={4} />
          </div>

          <PeekSection title="Solicitante">
            <Row label="Nome">{req.requester?.name ?? req.requesterName}</Row>
            <Row label="Setor">{req.requester?.department ?? req.requesterDept ?? <span className="text-slate-400 dark:text-gray-500">—</span>}</Row>
            <Row label="Telefone">{req.requester?.telefone ?? <span className="text-slate-400 dark:text-gray-500">—</span>}</Row>
          </PeekSection>

          <PeekSection title="Atendimento">
            <Row label="Responsável">
              {req.assignedTo
                ? <span className="inline-flex items-center gap-2"><Avatar name={req.assignedTo.name} userId={req.assignedTo.id} src={req.assignedTo.photoUrl} size="md" /> {req.assignedTo.name}</span>
                : <span className="text-slate-400 dark:text-gray-500">Ninguém assumiu ainda</span>}
            </Row>
            <Row label="Aberto em">{fmtDateTime(req.createdAt)}</Row>
            {req.deliveryDate && <Row label={deadlineLabel}><DeadlineChip date={req.deliveryDate} final={final} prefix="" /></Row>}
            {req.eventDate && <Row label={eventLabel}>{fmtDate(req.eventDate)}</Row>}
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

          {history.length > 0 && (
            <PeekSection title="Histórico recente">
              <ul className="space-y-1.5">
                {history.map((h) => (
                  <li key={h.id} className="text-xs text-slate-600 dark:text-gray-300">
                    <span className="font-medium">{statusOf(h.toStatus).label}</span>
                    <span className="text-slate-400 dark:text-gray-500"> · {h.actor?.name ?? "Sistema"} · {fmtDateTime(h.createdAt)}</span>
                    {h.note && <p className="line-clamp-2 text-slate-500 dark:text-gray-400">{h.note}</p>}
                  </li>
                ))}
              </ul>
            </PeekSection>
          )}
        </>
      )}
    </PeekShell>
  );
}
