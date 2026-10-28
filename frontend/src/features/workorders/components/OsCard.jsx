import { Link } from "react-router-dom";
import { CalendarClock, ClipboardList, Clock, Hourglass, MapPin, Monitor, PackageCheck } from "lucide-react";
import Avatar from "../../../components/kit/Avatar";
import Tag from "../../../components/kit/Tag";
import { serverNow } from "../../../lib/serverTime";
import { usePeek } from "../../peek/PeekContext";
import SelectCheck from "../../selection/SelectCheck";
import { useSelection } from "../../selection/SelectionContext";
import { osAge } from "../age";
import { osBlockers } from "../blockers";
import { useOsRules } from "../osRules";
import { fmtDate, osCardMeta, osHeading, tipoTint } from "../utils";
import ChainDots from "./ChainDots";
import OsFlagChips from "../../ticketFlags/OsFlagChips";

// Cartão do quadro de OS (estilo Jira). Disposição:
//   ┌ ícone  Categoria (título)                    [avatar do técnico] ┐
//   │        Nome do evento (só em evento, mesmo estilo do título)     │
//   │        local · início (evento) ou linha secundária (demais)      │
//   │ prazo, equipamento, destinatário e bloqueios (se houver)         │
//   └ número da OS  [idade]                       [etapas da cadeia] ┘
// A coluna já diz o status, então o cartão não o repete. O clique abre a OS; mudar de status
// continua só pela tela de detalhe (transitionWorkOrder tem regras que uma UI de
// arrastar-e-soltar não pode contornar sem replicá-las).

// Técnico atribuído no canto superior direito. Mostra o primeiro; com mais de um, um contador.
// `photoUrl` ainda não existe na API: quando houver foto personalizada, é só preenchê-lo.
function TechAvatar({ techs }) {
  if (techs.length === 0) return <Avatar name={null} size="xl" title="Sem técnico atribuído" />;
  const [first] = techs;
  return (
    <span className="relative shrink-0">
      <Avatar name={first.name} userId={first.id} src={first.photoUrl} size="xl" title={techs.map((t) => t.name).join(", ")} />
      {techs.length > 1 && (
        <span className="absolute -bottom-1 -right-1 rounded-full bg-slate-600 px-1 text-[9px] font-semibold leading-4 text-white ring-2 ring-white dark:bg-gray-500 dark:ring-gray-800">
          +{techs.length - 1}
        </span>
      )}
    </span>
  );
}

export default function OsCard({ os }) {
  const peek = usePeek();
  const sel = useSelection();
  const osRules = useOsRules();
  const picked = sel.has(os.id);
  const selected = peek.current?.kind === "os" && peek.current.id === os.id;
  const { prazo, overdue } = osCardMeta(os);
  const heading = osHeading(os);
  const recipient = os.recipient?.name || os.guestRecipientName;
  const techs = os.tecnicos ?? [];
  const age = osAge(os, serverNow());
  const blockers = osBlockers(os, osRules);
  const titleCls = "line-clamp-2 text-sm leading-snug text-slate-800 dark:text-gray-100";

  return (
    <Link
      to={`/painel/os/${os.id}`}
      onClick={(e) => { if (sel.handleClick(e, os.id)) return; peek.handleClick(e, "os", os.id); }}
      title={`Criada em ${fmtDate(os.createdAt)}`}
      className={`relative block space-y-2 rounded-lg border bg-white p-2.5 transition ${picked ? "!border-brand-500 !bg-brand-50 dark:!bg-brand-900/20" : ""} hover:border-brand-300 hover:shadow-card dark:bg-gray-800 dark:hover:border-brand-700 ${selected ? "border-brand-400 ring-1 ring-brand-300 dark:border-brand-600 dark:ring-brand-700" : "border-slate-200 dark:border-gray-700/50"}`}
    >
      <SelectCheck id={os.id} label={`Selecionar ${os.osNumber}`} />
      <div className="flex items-start gap-2">
        <span title={os.tipo?.name} style={tipoTint(os.tipo)} className="mt-px inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md">
          <ClipboardList size={14} />
        </span>
        <div className="min-w-0 flex-1">
          <p className={titleCls}>{heading.title}</p>
          <OsFlagChips flags={os.flags} className="mt-1" />
          {heading.name && <p className={titleCls}>{heading.name}</p>}
          {heading.secondary && <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-gray-500">{heading.secondary}</p>}
        </div>
        <TechAvatar techs={techs} />
      </div>

      {heading.isEvent && (heading.place || heading.start) && (
        <div className="space-y-0.5 text-[11px] text-slate-500 dark:text-gray-400">
          {heading.place && (
            <p className="flex items-start gap-1">
              <MapPin size={11} className="mt-0.5 shrink-0" />
              <span className="line-clamp-2">{heading.place}</span>
            </p>
          )}
          {heading.start && (
            <p className="flex items-center gap-1">
              <CalendarClock size={11} className="shrink-0" />
              <span>Início {heading.start}</span>
            </p>
          )}
        </div>
      )}

      {(prazo || os.assets?.length > 0 || recipient) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-gray-500">
          {prazo && (
            <span className={`inline-flex items-center gap-1 ${overdue ? "font-medium text-red-600 dark:text-red-400" : ""}`}>
              <Clock size={11} /> Prazo {fmtDate(prazo)}{overdue && " · vencido"}
            </span>
          )}
          {os.assets?.length > 0 && (
            <span className="inline-flex min-w-0 items-center gap-1">
              <Monitor size={11} className="shrink-0" />
              <span className="truncate">{os.assets[0].hostname || os.assets[0].tombo}{os.assets.length > 1 && ` +${os.assets.length - 1}`}</span>
            </span>
          )}
          {recipient && (
            <span className="inline-flex min-w-0 items-center gap-1">
              <PackageCheck size={11} className="shrink-0" />
              <span className="truncate">{recipient}</span>
            </span>
          )}
        </div>
      )}

      {blockers.length > 0 && (
        <p
          className="flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400"
          title={blockers.map((b) => b.label).join(" · ")}
        >
          <Hourglass size={11} className="shrink-0" />
          <span className="truncate">{blockers[0].label}{blockers.length > 1 && ` +${blockers.length - 1}`}</span>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span className="font-mono text-[11px] text-slate-400 dark:text-gray-500">{os.osNumber}</span>
        {age && <Tag title={age.title}>{age.label}</Tag>}
        {os.chain && <span className="ml-auto"><ChainDots chain={os.chain} /></span>}
      </div>
    </Link>
  );
}
