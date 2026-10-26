import { Link } from "react-router-dom";
import { CalendarClock, ChevronRight, ClipboardList, Clock, MapPin, Monitor } from "lucide-react";
import Avatar from "../../../components/kit/Avatar";
import { usePeek } from "../../peek/PeekContext";
import { OS_STATUS_LABEL } from "../../../lib/osConstants";
import { OS_COLUMNS } from "../constants";
import { fmtDate, osCardMeta, osHeading, tipoTint } from "../utils";
import OsFlagChips from "../../ticketFlags/OsFlagChips";

// Linha da visão em lista: mesma informação do cartão (categoria como título; em evento, o
// nome do evento logo abaixo, mais local e início), com o status ao lado (ponto + nome) já que
// na lista não há colunas para dizê-lo.
// `extra` (opcional) é renderizado dentro da linha, abaixo dos detalhes — ex.: motivos de bloqueio.

const DOT = Object.fromEntries(OS_COLUMNS.map((c) => [c.key, c.dot]));

export default function OsRow({ os, extra = null }) {
  const peek = usePeek();
  const selected = peek.current?.kind === "os" && peek.current.id === os.id;
  const { prazo, overdue } = osCardMeta(os);
  const heading = osHeading(os);
  const techs = os.tecnicos ?? [];
  const first = techs[0];
  const titleCls = "truncate text-sm font-medium text-slate-800 dark:text-gray-100";

  return (
    <Link
      to={`/painel/os/${os.id}`}
      onClick={(e) => peek.handleClick(e, "os", os.id)}
      className={`group flex items-center gap-3 px-4 py-3 transition hover:bg-slate-50 dark:hover:bg-gray-800/60 ${selected ? "bg-brand-50/60 dark:bg-brand-900/10" : ""}`}
    >
      <span title={os.tipo?.name} style={tipoTint(os.tipo)} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
        <ClipboardList size={16} />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <span className={titleCls}>{heading.title}</span>
          <OsFlagChips flags={os.flags} max={4} />
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-gray-400">
            <span className={`h-2 w-2 rounded-full ${DOT[os.status] ?? "bg-slate-400"}`} />
            {OS_STATUS_LABEL[os.status] ?? os.status}
          </span>
        </div>
        {heading.name && <div className={titleCls}>{heading.name}</div>}
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-gray-500">
          <span className="font-mono">{os.osNumber}</span>
          {heading.secondary && <span>{heading.secondary}</span>}
          {heading.place && (
            <span className="inline-flex min-w-0 items-center gap-1">
              <MapPin size={10} className="shrink-0" /><span className="truncate">{heading.place}</span>
            </span>
          )}
          {heading.start && (
            <span className="inline-flex items-center gap-1"><CalendarClock size={10} className="shrink-0" />Início {heading.start}</span>
          )}
          {os.unit && heading.isEvent && <span>{os.unit.name}</span>}
          {os.assets?.length > 0 && (
            <span className="inline-flex items-center gap-1 font-mono">
              <Monitor size={10} className="shrink-0" />
              {os.assets[0].tombo || os.assets[0].hostname}{os.assets.length > 1 && ` +${os.assets.length - 1}`}
            </span>
          )}
        </div>
        {extra && <div className="mt-1.5 flex flex-wrap gap-1.5">{extra}</div>}
      </div>

      <div className="hidden shrink-0 text-right text-xs sm:block">
        {prazo && (
          <div className={`flex items-center justify-end gap-1 ${overdue ? "font-medium text-red-600 dark:text-red-400" : "text-slate-500 dark:text-gray-400"}`}>
            <Clock size={10} /> {fmtDate(prazo)}{overdue && " · vencido"}
          </div>
        )}
        <div className="text-slate-400 dark:text-gray-500">{fmtDate(os.createdAt)}</div>
      </div>

      <span className="relative shrink-0">
        <Avatar name={first?.name ?? null} userId={first?.id} src={first?.photoUrl} size="lg" title={techs.length ? techs.map((t) => t.name).join(", ") : "Sem técnico atribuído"} />
        {techs.length > 1 && (
          <span className="absolute -bottom-1 -right-1 rounded-full bg-slate-600 px-1 text-[9px] font-semibold leading-4 text-white ring-2 ring-white dark:bg-gray-500 dark:ring-gray-900">
            +{techs.length - 1}
          </span>
        )}
      </span>

      <ChevronRight size={16} className="shrink-0 text-slate-300 transition group-hover:text-brand-500 dark:text-gray-600" />
    </Link>
  );
}
