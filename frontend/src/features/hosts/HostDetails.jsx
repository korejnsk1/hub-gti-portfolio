import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, Building2, Clock, Cpu, ExternalLink, HardDrive, History, Info, MapPin, MemoryStick, Monitor,
  Network, Router, ShieldAlert, User, UserRound, Usb, Wifi, WifiOff, X,
} from "lucide-react";
import Tabs from "../../components/kit/Tabs";
import Segmented from "../../components/kit/Segmented";
import { ACCESSORY_LABEL, KIND_LABEL } from "./hostMocks";
import { groupOf } from "./hostMap";
import { OS_STATUS_LABEL, SEVERITY, loginLabel, mitreUrl, personOf } from "./hostSignals";
import { ACCESSORY_ICON, GroupDot, KIND_ICON, MaintenanceBadge, ProblemBadge, STATUS, SecurityBadge } from "./hostUi";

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
      <div className="text-slate-800 dark:text-gray-100">{fmtGb(disk.used)} de {fmtGb(disk.total)} {disk.type && <span className="text-slate-400">· {disk.type}</span>}</div>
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

function InfoTab({ host, signals, groups, people, onGroup, onOpenUser, onShowZabbix }) {
  const person = personOf(host, people?.users);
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
        <Row icon={Router} label="Switch">
          {host.switchPort
            ? `${host.switchPort.switchName} · porta ${host.switchPort.port}${host.switchPort.vlan != null ? ` · VLAN ${host.switchPort.vlan}` : ""}${host.switchPort.lastSeenAt ? ` (visto por último em ${fmtDate(host.switchPort.lastSeenAt)})` : ""}`
            : null}
        </Row>
        <Row icon={host.status === "offline" ? WifiOff : Wifi} label="Última vez">{host.lastSeen ? fmtDate(host.lastSeen) : "sem coleta nas últimas 24h"}{host.stale && host.lastSeen ? " · sem contato há mais de 24h" : ""}</Row>
        <Row icon={Clock} label="Ligado há">{host.uptime ?? "desligado"}</Row>
      </Block>

      <Block title="Máquina">
        <Row icon={Icon} label="Tipo">{KIND_LABEL[host.kind]}</Row>
        <Row icon={Monitor} label="Modelo">{[host.vendor, host.model].filter(Boolean).join(" ") || null}</Row>
        <Row icon={Monitor} label="Sistema">{host.os}</Row>
        <Row icon={Cpu} label="Processador">{host.cpu}</Row>
        <Row icon={MemoryStick} label="Memória">{host.ram ? `${host.ram} GB` : null}</Row>
        <Row icon={HardDrive} label="Disco">{host.disk && <DiskBar disk={host.disk} />}</Row>
        {host.agentVersion && <Row icon={Info} label="Agente">Zabbix {host.agentVersion}</Row>}
      </Block>

      <Block title="Local e uso">
        <Row icon={MapPin} label="Setor">{[host.department, host.nucleo].filter(Boolean).join(" · ") || null}</Row>
        <Row icon={User} label="Usuário">
          {host.user ? (
            <>
              {person ? `${person.name} (${loginLabel(host.user)})` : loginLabel(host.user)}
              <ProfileButton person={person} onOpenUser={onOpenUser} />
            </>
          ) : null}
        </Row>
        <Row icon={Building2} label="Tombo" mono>{host.tombo ?? (host.assetId == null ? "fora do parqueamento" : null)}</Row>
      </Block>

      {host.accessories == null ? (
        <Block title="Acessórios">
          <p className="text-sm text-slate-500 dark:text-gray-400">Ainda não coletados pelo Zabbix.</p>
        </Block>
      ) : (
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
      )}
    </div>
  );
}

// "Ver perfil": só aparece quando a pessoa tem cadastro no HUB GTI
export function ProfileButton({ person, onOpenUser }) {
  if (person?.id == null) return null;
  return (
    <button type="button" onClick={() => onOpenUser(person.id)} title={`Abrir o perfil de ${person.name} no HUB GTI`}
      className="ml-2 inline-flex shrink-0 items-center gap-1 rounded-md bg-brand-50 px-1.5 py-0.5 align-middle text-[11px] font-medium text-brand-700 ring-1 ring-inset ring-brand-200 transition hover:bg-brand-100 dark:bg-brand-900/30 dark:text-brand-300 dark:ring-brand-800 dark:hover:bg-brand-900/50">
      <UserRound size={11} /> Ver perfil
    </button>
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

// O Zabbix só informa quem está conectado agora; o histórico de logons depende dos eventos do Windows
function AccessTab({ host, people, onOpenUser }) {
  const match = useMemo(() => personOf(host, people.users), [host, people.users]);
  const login = loginLabel(host.user);
  return (
    <div className="space-y-5">
      <Block title="Conectado agora">
        {host.user ? (
          <div className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5">
            <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[11px] font-semibold text-brand-700 dark:bg-brand-900/40 dark:text-brand-300">
              {match ? initials(match.name) : <User size={14} />}
            </span>
            <span className="min-w-0 flex-1 text-sm">
              {match ? (
                <span className="flex items-center">
                  <PersonName user={{ id: match.id, name: match.name }} onOpenUser={onOpenUser} className="min-w-0 truncate text-left" />
                  <ProfileButton person={match} onOpenUser={onOpenUser} />
                </span>
              ) : <span className="block font-medium text-slate-800 dark:text-gray-100">{login}</span>}
              <span className="block truncate text-xs text-slate-500 dark:text-gray-400">
                {match
                  ? `${login} · ${(typeof match.department === "string" ? match.department : match.department?.name) ?? "Sem setor"}${match.active === false ? " · cadastro inativo" : ""}`
                  : "Sem cadastro no HUB GTI com este login"}
                {host.status === "offline" && " · última leitura antes de desligar"}
              </span>
            </span>
          </div>
        ) : (
          <p className="text-sm text-slate-500 dark:text-gray-400">Ninguém conectado no console (ou o Zabbix não informou).</p>
        )}
      </Block>
      <p className="flex gap-1.5 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] text-slate-500 dark:bg-gray-800/60 dark:text-gray-400">
        <Info size={13} className="mt-px shrink-0" />
        O histórico de acessos ainda não é coletado. Ele depende dos eventos de logon do Windows (4624/4625) chegarem ao Zabbix.
      </p>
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

const SCOPE_LABEL = { security: "Segurança", availability: "Disponibilidade", capacity: "Capacidade", performance: "Desempenho", notice: "Aviso" };

function ageOf(iso, now = Date.now()) {
  const min = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.floor(h / 24)} dias`;
}

// Todos os problemas abertos do computador no Zabbix; os que pedem aviso primeiro. Ao aparecer, marca os
// novos como vistos (o computador para de piscar para quem abriu, e o sinal fica até resolver)
function ProblemsTab({ signals, onSeen }) {
  const flaggedIds = new Set(signals.flagged.map((p) => p.eventId));
  // Guardado na abertura: marcar como visto tira da lista na hora, mas o "Novo" fica enquanto a aba estiver aberta
  const [openedUnseen] = useState(() => signals.unseen.map((p) => p.eventId));
  const unseenIds = new Set([...openedUnseen, ...signals.unseen.map((p) => p.eventId)]);
  const [filter, setFilter] = useState(signals.flagged.length ? "flagged" : "all");
  const list = filter === "flagged" ? signals.flagged : signals.problems;
  const unseenKey = signals.unseen.map((p) => p.eventId).join(",");

  useEffect(() => {
    if (unseenKey) onSeen?.(unseenKey.split(","));
  }, [unseenKey, onSeen]);

  if (!signals.problems.length) {
    return (
      <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-slate-500 dark:text-gray-400">
        <ShieldAlert size={22} className="text-emerald-500" />
        Nenhum problema aberto no Zabbix para este computador.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-gray-400">
          <span className="font-semibold text-slate-700 dark:text-gray-200">{signals.problems.length}</span> aberto{signals.problems.length === 1 ? "" : "s"}
          {signals.flagged.length > 0 && <> · <span className="font-semibold text-red-600 dark:text-red-400">{signals.flagged.length}</span> com aviso</>}
        </p>
        <Segmented options={[{ key: "flagged", label: `Com aviso (${signals.flagged.length})` }, { key: "all", label: "Todos" }]} value={filter} onChange={setFilter} />
      </div>

      {list.length === 0 && <p className="py-4 text-center text-sm text-slate-500 dark:text-gray-400">Nenhum problema com aviso. Veja "Todos".</p>}

      <ul className="space-y-2.5">
        {list.map((a) => {
          const sev = SEVERITY[a.severity] ?? SEVERITY[0];
          const fresh = unseenIds.has(a.eventId);
          return (
            <li key={a.eventId} className={`space-y-2 rounded-xl border-l-4 bg-slate-50 p-3 dark:bg-gray-800/60 ${fresh ? "ring-2 ring-red-400/70" : ""}`} style={{ borderLeftColor: sev.color }}>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="rounded px-1.5 py-0.5 font-semibold text-slate-900" style={{ backgroundColor: sev.color }}>{sev.label}</span>
                {fresh && <span className="rounded bg-red-600 px-1.5 py-0.5 font-bold text-white">Novo</span>}
                {!fresh && flaggedIds.has(a.eventId) && <span className="rounded bg-red-100 px-1.5 py-0.5 font-medium text-red-700 dark:bg-red-900/40 dark:text-red-300">Com aviso</span>}
                {a.scopes?.map((sc) => (
                  <span key={sc} className="rounded bg-white px-1.5 py-0.5 text-slate-600 ring-1 ring-inset ring-slate-200 dark:bg-gray-900 dark:text-gray-300 dark:ring-gray-700">{SCOPE_LABEL[sc] ?? sc}</span>
                ))}
                {a.acknowledged && <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-medium text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300" title="Alguém já reconheceu no Zabbix">Reconhecido</span>}
                <time dateTime={a.at} title={fmtShort(a.at)} className="ml-auto tabular-nums text-slate-400 dark:text-gray-500">{ageOf(a.at)}</time>
              </div>
              <p className="text-sm font-medium text-slate-800 dark:text-gray-100">{a.name}</p>
              {(a.tactic || a.technique) && (
                <div className="flex flex-col items-start gap-1">
                  {a.tactic && <MitreLink kind="Tática" id={a.tactic.id} name={a.tactic.name} />}
                  {a.technique && <MitreLink kind="Técnica" id={a.technique.id} name={a.technique.name} />}
                </div>
              )}
              <p className="text-[11px] text-slate-400 dark:text-gray-500">Evento #{a.eventId} · desde {fmtShort(a.at)}</p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function HostDetails({ host, signals, groups, people, onGroup, onOpenUser, onSeen, onClose }) {
  // Computador piscando abre direto nos problemas: é ali que o aviso é visto
  const [tab, setTab] = useState(() => (signals.unseen?.length ? "zabbix" : "info"));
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
            {signals.flagged?.length > 0 && (
              <button type="button" onClick={() => setTab("zabbix")}
                className={`inline-flex items-center gap-1 rounded-full py-0.5 pl-1 pr-2 text-[11px] font-medium ring-1 ring-inset ${signals.blink ? "host-blink-dot bg-red-600 text-white ring-red-600" : "bg-red-50 text-red-700 ring-red-200 dark:bg-red-900/20 dark:text-red-300 dark:ring-red-900"}`}>
                <ProblemBadge size={14} count={signals.flagged.length} severity={signals.worstFlagged} />
                {signals.blink ? "Problema novo" : `${signals.flagged.length} problema${signals.flagged.length > 1 ? "s" : ""}`}
              </button>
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
          { key: "zabbix", label: "Problemas", icon: ShieldAlert, count: signals.problems?.length ?? signals.open.length },
        ]}
      />

      <div role="tabpanel">
        {tab === "info" && <InfoTab host={host} signals={signals} groups={groups} people={people} onGroup={onGroup} onOpenUser={onOpenUser} onShowZabbix={() => setTab("zabbix")} />}
        {tab === "access" && <AccessTab host={host} people={people} onOpenUser={onOpenUser} />}
        {tab === "zabbix" && <ProblemsTab signals={signals} onSeen={onSeen} />}
      </div>
    </div>
  );
}
