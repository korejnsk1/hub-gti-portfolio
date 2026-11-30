import { useMemo, useState } from "react";
import {
  AlertTriangle, Building2, Clock, Cpu, ExternalLink, HardDrive, History, Info, MapPin, MemoryStick, Monitor,
  Network, ShieldAlert, User, Usb, Wifi, WifiOff, X,
} from "lucide-react";
import Tabs from "../../components/kit/Tabs";
import Segmented from "../../components/kit/Segmented";
import { ACCESSORY_LABEL, KIND_LABEL } from "./hostMocks";
import { groupOf } from "./hostMap";
import { ACCESS_KIND, OS_STATUS_LABEL, SEVERITY, accessHistory, accessPeople, mitreUrl } from "./hostSignals";
import { ACCESSORY_ICON, GroupDot, KIND_ICON, MaintenanceBadge, STATUS, SecurityBadge } from "./hostUi";

export const fmtDate = (iso) => new Date(iso).toLocaleString("pt-BR", {
  timeZone: "America/Manaus", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
});
const fmtShort = (iso) => new Date(iso).toLocaleString("pt-BR", {
  timeZone: "America/Manaus", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
});
const fmtGb = (gb) => (gb >= 1024 ? `${(gb / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} TB` : `${gb} GB`);
const initials = (name) => name.split(/[\s.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();

export function StatusPill({ status }) {
  const s = STATUS[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${s.pill} ${s.text}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} /> {s.label}
    </span>
  );
}

export function Row({ icon: Icon, label, children, mono }) {
  return (
    <div className="flex items-start gap-2.5 text-sm">
      <Icon size={14} className="mt-0.5 shrink-0 text-slate-400 dark:text-gray-500" />
      <span className="w-24 shrink-0 text-slate-500 dark:text-gray-400">{label}</span>
      <span className={`min-w-0 flex-1 break-words text-slate-800 dark:text-gray-100 ${mono ? "font-mono text-[13px]" : ""}`}>{children ?? "—"}</span>
    </div>
  );
}

export function Block({ title, children, action }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-gray-500">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function DiskBar({ disk }) {
  const pct = Math.round((disk.used / disk.total) * 100);
  const color = pct >= 90 ? "bg-red-500" : pct >= 75 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className="space-y-1">
      <div className="text-slate-800 dark:text-gray-100">{fmtGb(disk.used)} de {fmtGb(disk.total)} <span className="text-slate-400">· {disk.type}</span></div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-gray-800" role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Uso do disco">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function MaintenanceBox({ os }) {
  return (
    <div className="space-y-1.5 rounded-xl bg-red-50 p-3 text-xs text-red-900 ring-1 ring-inset ring-red-200 dark:bg-red-900/20 dark:text-red-200 dark:ring-red-900">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <MaintenanceBadge size={16} /> Em manutenção
        <span className="ml-auto rounded-full bg-white/70 px-2 py-0.5 text-[11px] font-medium dark:bg-black/20">{OS_STATUS_LABEL[os.status]}</span>
      </div>
      <p><span className="font-mono">OS {os.number}</span> · {os.tipo}</p>
      <p>{os.reason}</p>
      <p className="text-red-700/80 dark:text-red-300/80">Aberta em {fmtDate(os.openedAt)} · {os.technician ?? "sem técnico ainda"}</p>
    </div>
  );
}

function InfoTab({ host, signals, groups, onGroup, onShowZabbix }) {
  const Icon = KIND_ICON[host.kind] ?? Monitor;
  const current = groupOf(groups, host.id);
  return (
    <div className="space-y-5">
      {signals.maintenance && <MaintenanceBox os={signals.maintenance} />}
      {signals.open.length > 0 && (
        <button type="button" onClick={onShowZabbix}
          className="flex w-full items-center gap-2 rounded-xl bg-amber-50 p-3 text-left text-xs text-amber-900 ring-1 ring-inset ring-amber-200 transition hover:bg-amber-100 dark:bg-amber-900/20 dark:text-amber-200 dark:ring-amber-800 dark:hover:bg-amber-900/30">
          <SecurityBadge size={18} />
          <span className="flex-1"><span className="font-semibold">{signals.open.length} aviso{signals.open.length > 1 ? "s" : ""} de segurança aberto{signals.open.length > 1 ? "s" : ""}</span> no Zabbix · pior: {SEVERITY[signals.worst].label}</span>
          <span className="font-medium underline-offset-2 hover:underline">Ver</span>
        </button>
      )}
      {host.alert && (
        <div className="flex gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-700 ring-1 ring-inset ring-slate-200 dark:bg-gray-800/60 dark:text-gray-300 dark:ring-gray-700">
          <AlertTriangle size={14} className="mt-px shrink-0 text-amber-500" /> {host.alert}
        </div>
      )}

      <Block title="Grupo no mapa">
        <div className="flex items-center gap-2">
          {current && <GroupDot color={current.color} size={12} />}
          <select className="field-input py-1.5 text-sm" value={current?.id ?? ""} onChange={(e) => onGroup(e.target.value || null)} aria-label="Grupo do computador">
            <option value="">Sem grupo</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </div>
      </Block>

      <Block title="Rede">
        <Row icon={Network} label="IP" mono>{host.ip}</Row>
        <Row icon={Usb} label="MAC" mono>{host.mac}</Row>
        <Row icon={host.status === "offline" ? WifiOff : Wifi} label="Última vez">{fmtDate(host.lastSeen)}</Row>
        <Row icon={Clock} label="Ligado há">{host.uptime ?? "desligado"}</Row>
      </Block>

      <Block title="Máquina">
        <Row icon={Icon} label="Tipo">{KIND_LABEL[host.kind]}</Row>
        <Row icon={Monitor} label="Sistema">{host.os}</Row>
        <Row icon={Cpu} label="Processador">{host.cpu}</Row>
        <Row icon={MemoryStick} label="Memória">{host.ram} GB</Row>
        <Row icon={HardDrive} label="Disco"><DiskBar disk={host.disk} /></Row>
      </Block>

      <Block title="Local e uso">
        <Row icon={MapPin} label="Setor">{host.department} · {host.nucleo}</Row>
        <Row icon={User} label="Usuário">{host.user}</Row>
        <Row icon={Building2} label="Tombo" mono>{host.tombo}</Row>
      </Block>

      <Block title={`Acessórios (${host.accessories.length})`}>
        {host.accessories.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-gray-400">Nenhum acessório conectado.</p>
        ) : (
          <ul className="space-y-1.5">
            {host.accessories.map((a, i) => {
              const AIcon = ACCESSORY_ICON[a.type] ?? Usb;
              return (
                <li key={i} className="flex items-center gap-2.5 rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-gray-800/60">
                  <AIcon size={15} className="shrink-0 text-slate-500 dark:text-gray-400" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-slate-800 dark:text-gray-100">{ACCESSORY_LABEL[a.type] ?? a.type}</span>
                    <span className="block truncate text-xs text-slate-500 dark:text-gray-400">{a.model}</span>
                  </span>
                  <span className="shrink-0 rounded-md bg-white px-1.5 py-0.5 text-[10.5px] text-slate-500 ring-1 ring-slate-200 dark:bg-gray-900 dark:text-gray-400 dark:ring-gray-700">{a.connection}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Block>
    </div>
  );
}

// Nome da pessoa: com cadastro no HUB GTI vira botão que abre a ficha dela
function PersonName({ user, onOpenUser, className = "" }) {
  if (user.id == null) return <span className={`font-medium text-slate-800 dark:text-gray-100 ${className}`}>{user.name}</span>;
  return (
    <button type="button" onClick={() => onOpenUser(user.id)} aria-label={`Abrir o cadastro de ${user.name}`}
      className={`rounded font-medium text-brand-600 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:text-brand-400 ${className}`}>
      {user.name}
    </button>
  );
}

function AccessTab({ host, people, onOpenUser }) {
  const events = useMemo(() => accessHistory(host, people.users), [host, people.users]);
  const who = useMemo(() => accessPeople(events), [events]);

  if (people.status === "loading") return <p className="py-6 text-center text-sm text-slate-500 dark:text-gray-400">Carregando as pessoas do HUB GTI…</p>;

  return (
    <div className="space-y-5">
      <p className="flex gap-1.5 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] text-slate-500 dark:bg-gray-800/60 dark:text-gray-400">
        <Info size={13} className="mt-px shrink-0" />
        {people.status === "error"
          ? "Não deu para carregar as pessoas do HUB GTI; mostrando os nomes de usuário da máquina."
          : "Acessos de demonstração, com pessoas cadastradas no HUB GTI. Clique no nome para abrir o cadastro."}
      </p>

      <Block title={`Quem acessou (${who.length})`}>
        <ul className="space-y-1">
          {who.map(({ user, count, last }) => (
            <li key={user.id ?? user.name} className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5">
              <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[11px] font-semibold text-brand-700 dark:bg-brand-900/40 dark:text-brand-300">
                {initials(user.name)}
              </span>
              <span className="min-w-0 flex-1 text-sm">
                <PersonName user={user} onOpenUser={onOpenUser} className="block max-w-full truncate text-left" />
                <span className="block truncate text-xs text-slate-500 dark:text-gray-400">{user.department ?? "Sem setor"} · último em {fmtShort(last)}</span>
              </span>
              <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] tabular-nums text-slate-600 dark:bg-gray-800 dark:text-gray-300" title="Acessos no período">{count}×</span>
            </li>
          ))}
        </ul>
      </Block>

      <Block title={`Linha do tempo (${events.length})`}>
        <ol className="relative space-y-3 border-l border-slate-200 pl-4 dark:border-gray-700">
          {events.map((e) => {
            const kind = ACCESS_KIND[e.kind];
            return (
              <li key={e.id} className="relative text-sm">
                <span aria-hidden="true" className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-gray-900 ${kind.fail ? "bg-red-500" : "bg-slate-300 dark:bg-gray-600"}`} />
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <time dateTime={e.at} className="text-xs tabular-nums text-slate-400 dark:text-gray-500">{fmtShort(e.at)}</time>
                  <span className={`text-xs font-medium ${kind.fail ? "text-red-600 dark:text-red-400" : "text-slate-600 dark:text-gray-300"}`}>{kind.label}</span>
                </div>
                <div className="flex flex-wrap items-baseline gap-x-1.5">
                  <PersonName user={e.user} onOpenUser={onOpenUser} />
                  <span className="text-xs text-slate-400 dark:text-gray-500">· {e.source === "Console" ? "no próprio computador" : <>de <span className="font-mono">{e.source}</span></>}</span>
                </div>
              </li>
            );
          })}
        </ol>
      </Block>
    </div>
  );
}

function MitreLink({ id, name, kind }) {
  const url = mitreUrl(id);
  return (
    <a href={url} target="_blank" rel="noopener noreferrer"
      title={`Abrir ${id} no MITRE ATT&CK (nova aba)`}
      className="inline-flex max-w-full items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700 transition hover:bg-slate-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700">
      <span className="shrink-0 text-slate-400 dark:text-gray-500">{kind}</span>
      <span className="shrink-0 font-mono font-semibold">{id}</span>
      <span className="truncate">{name}</span>
      <ExternalLink size={11} className="shrink-0 text-slate-400" />
    </a>
  );
}

function ZabbixTab({ signals }) {
  const [filter, setFilter] = useState(signals.open.length ? "open" : "all");
  const list = filter === "open" ? signals.open : signals.alerts;
  const resolved = signals.alerts.length - signals.open.length;

  if (!signals.alerts.length) {
    return (
      <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-slate-500 dark:text-gray-400">
        <ShieldAlert size={22} className="text-emerald-500" />
        Nenhum aviso de segurança do Zabbix para este computador.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-gray-400">
          <span className="font-semibold text-slate-700 dark:text-gray-200">{signals.open.length}</span> aberto{signals.open.length === 1 ? "" : "s"} · {resolved} resolvido{resolved === 1 ? "" : "s"}
        </p>
        <Segmented options={[{ key: "open", label: "Abertos" }, { key: "all", label: "Todos" }]} value={filter} onChange={setFilter} />
      </div>

      {list.length === 0 && <p className="py-4 text-center text-sm text-slate-500 dark:text-gray-400">Nenhum aviso aberto.</p>}

      <ul className="space-y-2.5">
        {list.map((a) => {
          const sev = SEVERITY[a.severity] ?? SEVERITY[0];
          const open = a.status === "PROBLEM";
          return (
            <li key={a.eventId} className={`space-y-2 rounded-xl border-l-4 bg-slate-50 p-3 dark:bg-gray-800/60 ${open ? "" : "opacity-75"}`} style={{ borderLeftColor: sev.color }}>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="rounded px-1.5 py-0.5 font-semibold text-slate-900" style={{ backgroundColor: sev.color }}>{sev.label}</span>
                <span className={`rounded px-1.5 py-0.5 font-medium ${open ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300" : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"}`}>
                  {open ? "Problema" : "Resolvido"}
                </span>
                <time dateTime={a.at} className="ml-auto tabular-nums text-slate-400 dark:text-gray-500">{fmtShort(a.at)}</time>
              </div>
              <p className="text-sm font-medium text-slate-800 dark:text-gray-100">{a.name}</p>
              {a.detail && <p className="text-xs text-slate-500 dark:text-gray-400">{a.detail}</p>}
              <div className="flex flex-col items-start gap-1">
                <MitreLink kind="Tática" id={a.tactic.id} name={a.tactic.name} />
                <MitreLink kind="Técnica" id={a.technique.id} name={a.technique.name} />
              </div>
              <p className="text-[11px] text-slate-400 dark:text-gray-500">
                Evento #{a.eventId}{a.resolvedAt ? ` · resolvido em ${fmtShort(a.resolvedAt)}` : ""}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function HostDetails({ host, signals, groups, people, onGroup, onOpenUser, onClose }) {
  const [tab, setTab] = useState("info");
  const Icon = KIND_ICON[host.kind] ?? Monitor;
  return (
    <div className="space-y-4">
      <header className="flex items-start gap-3">
        <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-gray-800 dark:text-gray-200"><Icon size={22} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold text-slate-900 dark:text-gray-100">{host.hostname}</h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-xs text-slate-500 dark:text-gray-400">{host.ip}</span>
            <StatusPill status={host.status} />
            {signals.maintenance && (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-50 py-0.5 pl-0.5 pr-2 text-[11px] font-medium text-red-700 ring-1 ring-inset ring-red-200 dark:bg-red-900/20 dark:text-red-300 dark:ring-red-900">
                <MaintenanceBadge size={14} /> Manutenção
              </span>
            )}
            {signals.open.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 py-0.5 pl-1 pr-2 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:ring-amber-800">
                <SecurityBadge size={14} /> Segurança
              </span>
            )}
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar detalhes" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/10 dark:hover:text-gray-200">
          <X size={16} />
        </button>
      </header>

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { key: "info", label: "Detalhes", icon: Info },
          { key: "access", label: "Acessos", icon: History },
          { key: "zabbix", label: "Zabbix", icon: ShieldAlert, count: signals.open.length },
        ]}
      />

      <div role="tabpanel">
        {tab === "info" && <InfoTab host={host} signals={signals} groups={groups} onGroup={onGroup} onShowZabbix={() => setTab("zabbix")} />}
        {tab === "access" && <AccessTab host={host} people={people} onOpenUser={onOpenUser} />}
        {tab === "zabbix" && <ZabbixTab signals={signals} />}
      </div>
    </div>
  );
}
