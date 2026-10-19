import { useState } from "react";
import { AlertTriangle, Clock, PackageCheck, Trash2, UserCheck, Users } from "lucide-react";
import { Spinner } from "../../components/ui";
import Avatar from "../../components/kit/Avatar";
import { AUTH_STATUS_LABEL, AUTH_STATUS_STYLE, DELIVERY_STATUS_LABEL, DELIVERY_STATUS_STYLE, STATUS_LABEL } from "./constants";
import { fmtDate } from "./format";
import PersonPicker from "./PersonPicker";
import SectionCard, { KV, LinkAction } from "../../components/kit/SectionCard";

// Cartões da coluna lateral da OS: datas, autorização, termo de recebimento, equipe e histórico.

function Pill({ tone, children }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${tone || "bg-slate-100 text-slate-600"}`}>{children}</span>;
}

export function DatesCard({ os }) {
  const prazo = os.formData?.prazo;
  return (
    <SectionCard compact icon={Clock} title="Datas">
      <KV label="Criada">{os.createdAt && fmtDate(os.createdAt)}</KV>
      <KV label="Iniciada">{os.startedAt && fmtDate(os.startedAt)}</KV>
      <KV label="Concluída">{os.concludedAt && fmtDate(os.concludedAt)}</KV>
      <KV label="Cancelada">{os.cancelledAt && fmtDate(os.cancelledAt)}</KV>
      <KV label="Prazo">{prazo && new Date(prazo + "T00:00:00").toLocaleDateString("pt-BR")}</KV>
      {os.createdBy && (
        <div className="mt-1 border-t border-slate-100 pt-2 dark:border-gray-700/60"><KV label="Aberta por">{os.createdBy.name.split(" ")[0]}</KV></div>
      )}
    </SectionCard>
  );
}

export function AuthorizationCard({ os, canEdit, onSetAuthorizer }) {
  const [picking, setPicking] = useState(false);
  if (os.authorizationStatus === "NOT_REQUIRED" && !canEdit) return null;
  const required = os.authorizationStatus !== "NOT_REQUIRED";
  return (
    <SectionCard
      compact
      icon={UserCheck}
      title={os.tipo?.authorizationLabel || "Autorização"}
      label="Autorização"
      action={canEdit && !picking && <LinkAction onClick={() => setPicking(true)}>{os.authorizer ? "Trocar" : "Definir"}</LinkAction>}
    >
      {required && !picking && (
        <>
          <Pill tone={AUTH_STATUS_STYLE[os.authorizationStatus]}>{AUTH_STATUS_LABEL[os.authorizationStatus] || os.authorizationStatus}</Pill>
          <KV label="Responsável">{os.authorizer?.name}</KV>
          <KV label="Decidido em">{os.authorizationDecidedAt && fmtDate(os.authorizationDecidedAt)}</KV>
          {os.authorizationStatus === "REJECTED" && os.authorizationNote && (
            <div className="flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-xs text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {os.authorizationNote}
            </div>
          )}
        </>
      )}
      {!required && !picking && <p className="text-xs text-slate-400 dark:text-gray-500">Nenhum autorizador definido.</p>}
      {picking && <PersonPicker onSave={(p) => onSetAuthorizer(p.id)} onCancel={() => setPicking(false)} />}
    </SectionCard>
  );
}

export function DeliveryTermCard({ os, user, canEdit, generatingTerm, onSetRecipient, onAccept, onGuestPickup, onGeneratePdf, onOpenPhoto }) {
  const [picking, setPicking] = useState(false);
  if (os.deliveryTermStatus === "NOT_REQUIRED" && !canEdit) return null;
  const required = os.deliveryTermStatus !== "NOT_REQUIRED";
  const guest = !os.recipient && os.guestRecipientName;
  const btn = "mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-60 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800";
  return (
    <SectionCard
      compact
      icon={PackageCheck}
      title="Termo de recebimento"
      action={canEdit && !picking && <LinkAction onClick={() => setPicking(true)}>{os.recipient ? "Trocar" : "Definir"}</LinkAction>}
    >
      {required && !picking && (
        <>
          <Pill tone={DELIVERY_STATUS_STYLE[os.deliveryTermStatus]}>{DELIVERY_STATUS_LABEL[os.deliveryTermStatus] || os.deliveryTermStatus}</Pill>
          {os.recipient && (<><KV label="Destinatário">{os.recipient.name}</KV><KV label="Telefone">{os.recipient.telefone}</KV></>)}
          {guest && (
            <>
              <KV label="Retirado por">{`${os.guestRecipientName} (sem cadastro)`}</KV>
              <KV label="Setor">{os.guestRecipientSetor}</KV>
              <KV label="Contato">{os.guestRecipientContact}</KV>
            </>
          )}
          <KV label="Aceito em">{os.deliveryTermDecidedAt && fmtDate(os.deliveryTermDecidedAt)}</KV>
          {os.deliveryTermStatus === "APPROVED" && os.deliveryPhotoUrl && (
            <button type="button" onClick={() => onOpenPhoto({ url: os.deliveryPhotoUrl, originalName: "Foto do recebimento" })} className="mt-1.5 block w-full">
              <img src={os.deliveryPhotoUrl} alt="Foto do recebimento" className="max-h-40 w-full rounded-lg border border-slate-200 object-cover transition hover:opacity-90 dark:border-gray-700" />
            </button>
          )}
          {os.tipo?.name === "Entrega" && os.deliveryTermStatus === "APPROVED" && os.recipient && !os.guestRecipientName && (
            <button type="button" onClick={onGeneratePdf} disabled={generatingTerm} className={btn}>
              {generatingTerm && <Spinner className="h-3.5 w-3.5" />} Gerar Termo de Entrega (PDF)
            </button>
          )}
          {os.deliveryTermStatus === "PENDING" && os.recipient?.id === user?.id && (
            <button type="button" onClick={onAccept} className="mt-1.5 w-full rounded-lg bg-brand-600 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-700">Aceitar termo e confirmar recebimento</button>
          )}
          {os.deliveryTermStatus === "PENDING" && canEdit && (
            <button type="button" onClick={onGuestPickup} className={btn}>Retirada por terceiro (sem cadastro)</button>
          )}
        </>
      )}
      {!required && !picking && <p className="text-xs text-slate-400 dark:text-gray-500">Nenhum destinatário definido.</p>}
      {picking && <PersonPicker onSave={(p) => onSetRecipient(p.id)} onCancel={() => setPicking(false)} />}
    </SectionCard>
  );
}

export function TeamCard({ os, techs, canEdit, onAdd, onRemove }) {
  const assigned = new Set(os.tecnicos.map((t) => t.id));
  const available = techs.filter((t) => !assigned.has(t.id));
  return (
    <SectionCard compact icon={Users} title="Equipe">
      {os.tecnicos.length === 0 && <p className="text-sm text-slate-400 dark:text-gray-500">Nenhum técnico atribuído.</p>}
      <ul className="space-y-1.5">
        {os.tecnicos.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-2.5 py-1.5 dark:bg-gray-800/60">
            <span className="flex min-w-0 items-center gap-2">
              <Avatar name={t.name} userId={t.id} size="md" />
              <span className="truncate text-sm font-medium text-slate-800 dark:text-gray-100">{t.name}</span>
            </span>
            {canEdit && <button type="button" onClick={() => onRemove(t.id)} title="Remover da equipe" aria-label={`Remover ${t.name}`} className="shrink-0 text-slate-400 transition hover:text-red-500"><Trash2 size={13} /></button>}
          </li>
        ))}
      </ul>
      {canEdit && available.length > 0 && (
        <select defaultValue="" aria-label="Adicionar técnico" onChange={(e) => { if (e.target.value) { onAdd(Number(e.target.value)); e.target.value = ""; } }} className="field-input w-full py-1.5 text-xs">
          <option value="">+ Adicionar técnico</option>
          {available.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      )}
    </SectionCard>
  );
}

export function HistoryCard({ os }) {
  if (!os.history?.length) return null;
  return (
    <SectionCard compact icon={Clock} title="Histórico">
      <ol className="space-y-2.5 border-l border-slate-200 pl-3 dark:border-gray-700">
        {os.history.map((h) => (
          <li key={h.id} className="text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-400">{new Date(h.createdAt).toLocaleDateString("pt-BR")}</span>
              {h.fromStatus && <span className="text-slate-400">{STATUS_LABEL[h.fromStatus]} →</span>}
              <span className="font-medium text-slate-700 dark:text-gray-300">{STATUS_LABEL[h.toStatus]}</span>
              {h.actor && <span className="text-slate-400">por {h.actor.name.split(" ")[0]}</span>}
            </div>
            {h.note && <div className="mt-0.5 text-slate-500 dark:text-gray-400">{h.note}</div>}
          </li>
        ))}
      </ol>
    </SectionCard>
  );
}
