import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, CalendarClock, Clock, FileText, Info, User, Users } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { useReadWhileViewing } from "../../context/NotificationsContext";
import Avatar from "../../components/kit/Avatar";
import SectionCard, { KV } from "../../components/kit/SectionCard";
import { Spinner } from "../../components/ui";
import { InfoRow } from "../osDetail/format";
import { Lightbox } from "../osDetail/ImageDialogs";
import { usePeek } from "../peek/PeekContext";
import RequestFiles from "./RequestFiles";
import RequestHeader, { DeleteRequestModal, TransitionModal } from "./RequestHeader";
import RequestTalk from "./RequestTalk";
import { DeadlineChip, canViewSector, fmtDate, fmtDateTime, sectorPath, useSectorConfig, useSectorLive } from "./sectorUtils";
import RequestTriage from "./RequestTriage";
import ApprovalPanel from "./ApprovalPanel";
import { answerText, isFileField, semanticField } from "./formUtils";

// Detalhe da solicitação — mesmo molde da OS: cabeçalho fixo com as ações do momento, os dados e a
// conversa à esquerda e, à direita, o andamento (prazos, solicitante, responsável, histórico).
// As regras (quem pode o quê, em que ordem) vêm do servidor em `transitions` e `can`.

export default function RequestDetailPage() {
  const { code, id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const peek = usePeek();
  const { config, statusOf } = useSectorConfig(code);
  const [req, setReq] = useState(null);
  const [team, setTeam] = useState([]);
  const [loadErr, setLoadErr] = useState("");
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const [lightbox, setLightbox] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const navigate = useNavigate();

  useReadWhileViewing(`/setor/${String(code).toLowerCase()}/solicitacao/${id}`);

  const load = useCallback(async () => {
    try {
      setReq((await api.get(`/sectors/${code}/requests/${id}`)).data);
      setLoadErr("");
    } catch (err) {
      setLoadErr(err.response?.status === 404 ? "Solicitação não encontrada." : "Não foi possível carregar a solicitação.");
    }
  }, [code, id]);

  useEffect(() => { load(); }, [load]);
  useSectorLive(code, load);
  useEffect(() => {
    if (req?.can.assign) api.get(`/sectors/${code}/team`).then((r) => setTeam(r.data)).catch(() => {});
  }, [code, req?.can.assign]);

  if (loadErr) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-canvas dark:bg-gray-950">
        <AlertTriangle size={32} className="text-red-400" />
        <p className="text-slate-600 dark:text-gray-400">{loadErr}</p>
        <button type="button" onClick={load} className="btn-secondary px-4 py-2 text-sm">Tentar novamente</button>
      </div>
    );
  }
  if (!req || !config) return <div className="flex min-h-screen items-center justify-center bg-canvas dark:bg-gray-950"><Spinner className="h-8 w-8" /></div>;

  // Campos desta subcategoria e gerais, inclusive arquivados: as respostas antigas continuam legíveis
  const allFields = [...(req.type?.fields ?? []), ...config.formFields];
  const fieldByKey = Object.fromEntries(allFields.map((f) => [f.key, f]));
  const final = !!statusOf(req.status).final;
  const staff = req.can.viewerRole === "staff";
  const watching = !staff && user.role === "ADMIN";
  const fallbackBack = staff || watching ? sectorPath(code) : sectorPath(code, "/minhas");
  const peekBack = peek.backPath();
  const backTo = peekBack.startsWith("/setor") ? peekBack : fallbackBack;

  async function runTransition(note) {
    setBusy(true);
    try {
      await api.post(`/sectors/${code}/requests/${id}/transition`, { to: pending.to, note });
      setPending(null);
      await load();
    } catch (err) {
      toast({ message: err.response?.data?.error || "Não foi possível atualizar o status.", type: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function removeRequest(reason) {
    setDeleting(true);
    try {
      await api.delete(`/sectors/${code}/requests/${id}`, { data: reason ? { reason } : {} });
      toast({ message: `${req.number} excluída`, type: "success" });
      navigate(backTo, { replace: true });
    } catch (err) {
      toast({ message: err.response?.data?.error || "Não foi possível excluir a solicitação.", type: "error" });
      setDeleting(false);
    }
  }

  async function assign(value) {
    try {
      await api.patch(`/sectors/${code}/requests/${id}/assign`, { assignedToId: value || null });
      await load();
    } catch (err) {
      toast({ message: err.response?.data?.error || "Não foi possível atribuir.", type: "error" });
    }
  }

  async function sendFiles(list) {
    const body = new FormData();
    list.forEach((f) => body.append("files", f));
    try {
      await api.post(`/sectors/${code}/requests/${id}/files`, body);
      await load();
    } catch (err) {
      toast({ message: err.response?.data?.error || "Falha ao enviar arquivos.", type: "error" });
    }
  }

  async function removeFile(f) {
    if (!window.confirm(`Remover "${f.originalName}"?`)) return;
    try {
      await api.delete(`/sectors/${code}/requests/${id}/files/${f.id}`);
      await load();
    } catch (err) {
      toast({ message: err.response?.data?.error || "Não foi possível remover.", type: "error" });
    }
  }

  // Na ordem do formulário (o JSON do MySQL reordena as chaves)
  const answered = allFields.filter((f) => req.formData[f.key] !== undefined && !isFileField(f));
  // Pedidos feitos antes de nome e contato virarem campos separados guardam os dois juntos em "responsavel"
  const legacyContact = req.formData.responsavel;
  const kindLabel = (k) => (k === "ENTREGA" ? "Enviados pela equipe" : k === "COMPLEMENTO" ? "Complementos" : k === "CONVERSA" ? "Enviados na conversa" : k === "COMENTARIO" ? "Nos comentários (só a equipe)" : fieldByKey[k]?.label ?? k);

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <RequestHeader
        req={req} statusOf={statusOf} onAction={setPending} onDelete={() => setConfirmDelete(true)}
        backTo={backTo} backLabel={backTo.startsWith("/setor") && backTo.endsWith("/minhas") ? "Meus pedidos" : config.name}
      />

      <main className="mx-auto max-w-[81.25rem] space-y-4 p-4 md:p-6">
        {statusOf(req.status).final && !statusOf(req.status).done && req.cancelNote && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" /> <span><b>{statusOf(req.status).label}:</b> {req.cancelNote}</span>
          </div>
        )}
        {statusOf(req.status).requesterNotice && !staff && !watching && (
          <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
            <Info size={15} className="mt-0.5 shrink-0" />
            <span>{statusOf(req.status).requesterNotice}</span>
          </div>
        )}

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="min-w-0 space-y-4">
            <ApprovalPanel code={code} req={req} onChanged={load} />

            <SectionCard icon={FileText} title="Dados do pedido" label="Dados do pedido">
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <div className="mb-0.5 text-xs text-slate-400 dark:text-gray-500">{req.categoryName ?? config.settings.catalogLabel}</div>
                    <div className="mt-0.5 flex items-center gap-2 text-sm text-slate-800 dark:text-gray-100">
                      {req.typePhoto && <img src={req.typePhoto} alt="" className="h-8 w-12 rounded object-cover" />}
                      <span>{req.typeName}{req.type?.specs ? <span className="text-slate-400 dark:text-gray-500"> · {req.type.specs}</span> : null}</span>
                    </div>
                  </div>
                  {legacyContact && <InfoRow label="Responsável / contato" value={String(legacyContact)} />}
                  {answered.filter((f) => f.type !== "textarea").map((f) => {
                    const v = req.formData[f.key];
                    return <InfoRow key={f.key} label={f.label} value={answerText(f, v) ?? "—"} />;
                  })}
                </div>
                {answered.filter((f) => f.type === "textarea").map((f) => <InfoRow key={f.key} label={f.label} value={String(req.formData[f.key])} />)}
              </div>
            </SectionCard>

            <RequestFiles
              code={code} req={req} labels={kindLabel} onOpen={setLightbox}
              canUpload={req.can.upload} uploadLabel={staff ? "Enviar arquivos do resultado" : "Enviar complemento"}
              canRemove={staff} onUpload={sendFiles} onRemove={removeFile}
            />

            <RequestTalk
              code={code} id={id} req={req} myId={user.id} onOpen={setLightbox} onSent={load}
              showMessages={config.settings.features?.messages !== false}
            />
          </div>

          <aside aria-label="Andamento da solicitação" className="space-y-4">
            {/* Histórico primeiro: é o que mais se consulta ao abrir a solicitação (o mais recente no topo) */}
            <SectionCard compact icon={Clock} title="Histórico">
              <ol className="max-h-[22rem] space-y-4 overflow-y-auto pl-1 pr-1 pt-0.5">
                {[...req.history].reverse().map((h, i, all) => (
                  <li key={h.id} className="relative pl-5">
                    {i < all.length - 1 && <span aria-hidden="true" className="absolute -bottom-4 left-[5px] top-4 w-px bg-slate-200 dark:bg-gray-700" />}
                    <span aria-hidden="true" className="absolute left-0 top-1 h-[11px] w-[11px] rounded-full ring-4 ring-white dark:ring-gray-900" style={{ backgroundColor: statusOf(h.toStatus).color }} />
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-sm font-semibold text-slate-800 dark:text-gray-100">{statusOf(h.toStatus).label}</span>
                      {h.fromStatus && <span className="text-[11px] text-slate-400 dark:text-gray-500">de {statusOf(h.fromStatus).label}</span>}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400 dark:text-gray-500">
                      {fmtDateTime(h.createdAt)}{h.actor ? ` · ${h.actor.name}` : ""}
                    </div>
                    {h.note && (
                      <div className="mt-1.5 whitespace-pre-wrap break-words rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600 [overflow-wrap:anywhere] dark:bg-gray-800/60 dark:text-gray-300">{h.note}</div>
                    )}
                  </li>
                ))}
              </ol>
            </SectionCard>
            <SectionCard compact icon={CalendarClock} title="Prazos">
              {req.deliveryDate && <KV label={semanticField(config, "deliveryDate")?.label ?? "Prazo"}><DeadlineChip date={req.deliveryDate} final={final} prefix="" /></KV>}
              <KV label={semanticField(config, "eventDate")?.label ?? "Data do evento"}>{req.eventDate && fmtDate(req.eventDate)}</KV>
              <KV label={semanticField(config, "quantity")?.label ?? "Quantidade"}>{req.quantity}</KV>
              <div className="mt-1 space-y-2 border-t border-slate-100 pt-2 dark:border-gray-700/60">
                <KV label="Aberto em">{fmtDateTime(req.createdAt)}</KV>
                <KV label="Iniciado em">{req.startedAt && fmtDateTime(req.startedAt)}</KV>
                <KV label="Concluído em">{req.completedAt && fmtDateTime(req.completedAt)}</KV>
              </div>
            </SectionCard>

            {canViewSector(user, code) && <RequestTriage code={code} req={req} config={config} final={final} onChanged={load} />}

            <SectionCard compact icon={User} title="Solicitante">
              <div className="flex items-center gap-2.5">
                <Avatar name={req.requester?.name ?? req.requesterName} userId={req.requester?.id} src={req.requester?.photoUrl} size="xl" zoomable />
                <div className="min-w-0 text-sm">
                  <div className="truncate font-medium text-slate-800 dark:text-gray-100">{req.requester?.name ?? req.requesterName}</div>
                  {req.requester?.department && <div className="truncate text-xs text-slate-500 dark:text-gray-400">{req.requester.department}</div>}
                </div>
              </div>
              <KV label="Telefone">{req.requester?.telefone}</KV>
              <KV label="E-mail">{req.requester?.email}</KV>
            </SectionCard>

            <SectionCard compact icon={Users} title="Responsável">
              {req.can.assign ? (
                <select value={req.assignedTo?.id ?? ""} onChange={(e) => assign(e.target.value)} aria-label="Responsável" className="field-input w-full py-1.5 text-xs">
                  <option value="">Sem responsável</option>
                  {team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              ) : req.assignedTo ? (
                <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-2.5 py-1.5 dark:bg-gray-800/60">
                  <Avatar name={req.assignedTo.name} userId={req.assignedTo.id} src={req.assignedTo.photoUrl} size="md" />
                  <span className="truncate text-sm font-medium text-slate-800 dark:text-gray-100">{req.assignedTo.name}</span>
                </div>
              ) : <p className="text-sm text-slate-400 dark:text-gray-500">Aguardando a equipe assumir.</p>}
            </SectionCard>

          </aside>
        </div>
      </main>

      {pending && <TransitionModal action={pending} busy={busy} onClose={() => setPending(null)} onConfirm={runTransition} />}
      {lightbox && <Lightbox image={lightbox} onClose={() => setLightbox(null)} />}
      {confirmDelete && <DeleteRequestModal req={req} busy={deleting} onClose={() => setConfirmDelete(false)} onConfirm={removeRequest} />}
    </div>
  );
}
