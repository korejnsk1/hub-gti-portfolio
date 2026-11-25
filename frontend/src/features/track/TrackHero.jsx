import { useState } from "react";
import { CalendarClock, Check, Clock, Copy, MapPin, Star } from "lucide-react";
import Avatar from "../../components/kit/Avatar";
import PriorityIcon from "../tickets/components/PriorityIcon";
import { deadlineLabel } from "../sla/slaText";
import { copyText } from "../../lib/clipboard";
import { formatTicketOpenElapsed } from "../../lib/statuses";
import { serverNow } from "../../lib/serverTime";
import { PRIORITY_LABEL, headline } from "./constants";
import StepTrail from "./StepTrail";

// Topo da página: o assunto, uma frase com o estado atual, quem atende e a trilha de etapas.
// O protocolo fica discreto (com botão de copiar), já que o solicitante raramente precisa dele.

export default function TrackHero({ ticket: t, canRate, onRate }) {
  const [copied, setCopied] = useState(false);
  const { title, sub } = headline(t);
  const subject = t.subcategory || t.category || "Chamado";
  const active = !["COMPLETED", "CANCELADO"].includes(t.status);

  async function copy() {
    if (!(await copyText(t.ticketNumber))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="card space-y-5 p-5">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-gray-400">
          <span className="text-sm font-medium text-slate-900 dark:text-gray-100">{subject}</span>
          <button type="button" onClick={copy} title="Copiar protocolo" className="inline-flex items-center gap-1 font-mono text-slate-400 transition hover:text-brand-600 dark:text-gray-500 dark:hover:text-brand-400">
            {t.ticketNumber} {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
          </button>
          {t.priority && (
            <span className="inline-flex items-center gap-1"><PriorityIcon priority={t.priority} size={12} /> {PRIORITY_LABEL[t.priority] ?? t.priority}</span>
          )}
          {active && <span className="inline-flex items-center gap-1"><Clock size={11} /> Aberto há {formatTicketOpenElapsed(t, serverNow())}</span>}
          {/* Só quando a GTI liga a previsão (Configurações › SLA); passada a data, não promete mais nada */}
          {active && t.expectedBy && new Date(t.expectedBy).getTime() > serverNow() && (
            <span className="inline-flex items-center gap-1"><CalendarClock size={11} /> Previsão: até {deadlineLabel(t.expectedBy, serverNow())}</span>
          )}
        </div>
        {/* key = título: a frase troca com um leve "subir e aparecer" quando o estado muda */}
        <div key={title} className="animate-fade-up">
          <h1 className="text-xl font-semibold leading-snug text-slate-900 dark:text-gray-50">{title}</h1>
          {sub && <p className="text-sm text-slate-500 dark:text-gray-400">{sub}</p>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-3">
          <Avatar name={t.technician} src={t.technicianPhotoUrl} size="xl" zoomable title={t.technician || "Aguardando um técnico"} />
          <div className="min-w-0">
            <p className="text-[11px] text-slate-400 dark:text-gray-500">Técnico responsável</p>
            <p className="truncate text-sm font-medium text-slate-800 dark:text-gray-100">{t.technician || "Aguardando atribuição"}</p>
          </div>
        </div>
        {t.unit && (
          <div className="flex items-center gap-1.5 text-sm text-slate-600 dark:text-gray-300">
            <MapPin size={13} className="text-slate-400" /> {t.unit}
          </div>
        )}
        {canRate && (
          <button type="button" onClick={onRate} className="btn-primary ml-auto px-4 py-2 text-sm"><Star size={15} /> Avaliar atendimento</button>
        )}
      </div>

      <StepTrail ticket={t} />
    </section>
  );
}
