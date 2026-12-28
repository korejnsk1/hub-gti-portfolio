import { Ban, CalendarDays, CheckCircle2, Clock, MonitorSmartphone, Shield, ShieldCheck, ShieldX, Wrench } from "lucide-react";
import { Linkify } from "../../components/ui";
import { OS_STATUS_LABEL } from "../../lib/osConstants";

// Avisos do chamado em linhas discretas (ícone + texto), em vez de cartões coloridos: só o
// que muda o que o solicitante precisa fazer ou esperar.

function Notice({ icon: Icon, title, tone = "neutral", children }) {
  const border = tone === "danger" ? "border-red-200 bg-red-50/60 dark:border-red-800/60 dark:bg-red-900/15" : "border-line bg-white dark:bg-gray-900";
  return (
    <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${border}`}>
      <Icon size={16} className={`mt-0.5 shrink-0 ${tone === "danger" ? "text-red-500" : "text-slate-400 dark:text-gray-500"}`} />
      <div className="min-w-0 text-sm">
        <p className="font-medium text-slate-800 dark:text-gray-100">{title}</p>
        {children && <div className="mt-0.5 text-slate-600 dark:text-gray-300">{children}</div>}
      </div>
    </div>
  );
}

export default function TrackNotices({ ticket: t }) {
  const needsApproval = t.approvalStatus && t.approvalStatus !== "NOT_REQUIRED";
  const paused = t.status === "PAUSADO" || t.status === "MANUTENCAO";
  return (
    <div className="space-y-2.5">
      {t.status === "COMPLETED" && t.completionNote && (
        <div className="rounded-2xl border border-brand-200 bg-brand-50/60 px-5 py-4 dark:border-brand-800/60 dark:bg-brand-900/15">
          <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-gray-400"><CheckCircle2 size={14} /> Instruções do técnico</p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-gray-100"><Linkify text={t.completionNote} /></p>
        </div>
      )}

      {needsApproval && t.approvalStatus === "PENDING" && (
        <Notice icon={Shield} title="Aguardando aprovação">Esta solicitação precisa da autorização do <strong>Chefe de Setor</strong> antes de ser processada pela GTI.</Notice>
      )}
      {needsApproval && t.approvalStatus === "APPROVED" && (
        <Notice icon={ShieldCheck} title="Solicitação autorizada">O Chefe de Setor autorizou. A GTI irá processá-la em breve.</Notice>
      )}
      {needsApproval && t.approvalStatus === "REJECTED" && (
        <Notice icon={ShieldX} tone="danger" title="Solicitação reprovada">
          O Chefe de Setor não autorizou esta solicitação.
          {t.approvalNote && <p className="mt-1"><strong>Motivo:</strong> {t.approvalNote}</p>}
        </Notice>
      )}

      {t.status === "CANCELADO" && t.cancelNote && <Notice icon={Ban} tone="danger" title="Motivo do cancelamento">{t.cancelNote}</Notice>}

      {paused && (
        <Notice icon={Clock} title={t.status === "PAUSADO" ? (t.pauseFlag ? `Chamado pausado: ${t.pauseFlag.label}` : "Chamado pausado") : "Chamado em manutenção"}>{t.pauseNote}</Notice>
      )}

      {t.isRemote && !["COMPLETED", "CANCELADO"].includes(t.status) && (
        <Notice icon={MonitorSmartphone} title="Atendimento remoto (AnyDesk)">
          Mantenha o <strong>AnyDesk aberto</strong> no seu computador. Quando o técnico se conectar, aparecerá uma notificação — clique em <strong>Aceitar</strong>.
          {t.status === "IN_SERVICE" && <p className="mt-1 font-medium text-slate-800 dark:text-gray-100">Atendimento em andamento.</p>}
        </Notice>
      )}
    </div>
  );
}

// ── Equipamento (OS ligadas) e dados da solicitação de evento ────────────────
export function EquipmentChain({ chain }) {
  if (!chain?.length) return null;
  return (
    <div className="card p-5">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-gray-100"><Wrench size={14} className="text-slate-400" /> Andamento do equipamento</h2>
      <ol className="space-y-1.5">
        {chain.map((os, i) => (
          <li key={i} className="flex items-center gap-2 text-sm">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-micro font-semibold text-slate-500 dark:bg-gray-800 dark:text-gray-400">{i + 1}</span>
            <span className="text-slate-800 dark:text-gray-100">{os.tipo}</span>
            <span className="text-xs text-slate-400 dark:text-gray-500">· {OS_STATUS_LABEL[os.status] || os.status}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// Datas chegam cruas do backend de propósito, para serem exibidas no fuso do usuário
function fmtEventValue({ type, value }) {
  if (type === "image") return `${value} ${value === 1 ? "imagem anexada" : "imagens anexadas"}`;
  if (type === "multiselect") return Array.isArray(value) ? value.join(", ") : String(value);
  if (type === "checkbox") return value ? "Sim" : "Não";
  if (type === "date") return new Date(`${value}T00:00:00`).toLocaleDateString("pt-BR");
  if (type === "datetime") return new Date(value).toLocaleString("pt-BR");
  return String(value);
}

export function EventFields({ fields, typeName }) {
  if (!fields?.length) return null;
  return (
    <div className="card p-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-gray-100"><CalendarDays size={14} className="text-slate-400" /> Dados da solicitação</h2>
      {typeName && <p className="mb-3 text-xs text-slate-400 dark:text-gray-500">{typeName}</p>}
      <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        {fields.map((f, i) => (
          <div key={i}>
            <dt className="text-micro text-slate-400 dark:text-gray-500">{f.label}</dt>
            <dd className="break-words text-sm text-slate-800 dark:text-gray-100">{fmtEventValue(f)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
