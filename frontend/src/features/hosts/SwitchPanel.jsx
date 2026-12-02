import { AlertTriangle, Clock, EthernetPort, Network, Router, X } from "lucide-react";
import { Block, Row } from "./HostDetails";
import { STATUS } from "./hostUi";

const fmt = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Manaus", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : null);

// "Gi1/0/10" depois de "Gi1/0/9"
const byPort = (a, b) => a.switchPort.port.localeCompare(b.switchPort.port, "pt-BR", { numeric: true });

export function SwitchDetails({ sw, hosts, onPick, onClose }) {
  const attached = hosts.filter((h) => h.switchPort?.switchId === sw.id).sort(byPort);
  const st = STATUS[sw.status === "offline" ? "offline" : "online"];
  return (
    <div className="space-y-5">
      <header className="flex items-center gap-3">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white ${sw.status === "offline" ? "bg-slate-500" : "bg-teal-700"}`}><Router size={22} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold text-slate-900 dark:text-gray-100">{sw.name}</h2>
          <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-gray-400">
            <span className={`h-2 w-2 rounded-full ${st.dot}`} /> {sw.status === "offline" ? "SNMP sem resposta" : "SNMP respondendo"}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/10 dark:hover:text-gray-200">
          <X size={16} />
        </button>
      </header>
      <Block title="Switch">
        <Row icon={Router} label="Host no Zabbix" mono>{sw.hostname}</Row>
        <Row icon={Network} label="IP" mono>{sw.ip}</Row>
        <Row icon={EthernetPort} label="MACs na tabela">{sw.collectedAt ? String(sw.macs) : null}</Row>
        <Row icon={Clock} label="Tabela lida em">
          {sw.collectedAt ? `${fmt(sw.collectedAt)}${sw.source === "web" ? " (pelo site do switch)" : ""}` : "Ainda não coletada"}
        </Row>
      </Block>
      {sw.webError && (
        <p className="flex gap-2 rounded-lg bg-red-50 p-3 text-xs text-red-700 dark:bg-red-900/20 dark:text-red-300">
          <AlertTriangle size={15} className="shrink-0" />
          Leitura pelo site: {sw.webError}{sw.collectedAt ? " Mostrando a última tabela lida." : ""}
        </p>
      )}
      {!sw.collectedAt && !sw.webError && (
        <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
          <AlertTriangle size={15} className="shrink-0" />
          Ainda não há tabela MAC deste switch. Ligue nele o template "HUB - Switch MAC table by SNMP" (docs/zabbix) ou, se ele não a entrega por SNMP, cadastre o IP em Configurações › Sistema › Zabbix / AD › Switches pela web.
        </p>
      )}
      <Block title={`Computadores nas portas (${attached.length})`}>
        {attached.length ? (
          <ul className="divide-y divide-slate-100 text-sm dark:divide-gray-800">
            {attached.map((h) => (
              <li key={h.id}>
                <button type="button" onClick={() => onPick(h.id)}
                  className="flex w-full items-center gap-2 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-gray-800/60">
                  <span className="w-24 shrink-0 font-mono text-xs text-slate-500 dark:text-gray-400">{h.switchPort.port}</span>
                  <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS[h.status].dot}`} />
                  <span className="min-w-0 flex-1 truncate font-medium text-slate-800 dark:text-gray-100">{h.hostname}</span>
                  {h.switchPort.lastSeenAt
                    ? <span className="shrink-0 text-[11px] text-slate-400 dark:text-gray-500" title="Fora da tabela do switch agora (desligado): é a última porta em que foi visto">visto {fmt(h.switchPort.lastSeenAt)}</span>
                    : h.switchPort.vlan != null && <span className="shrink-0 text-[11px] text-slate-400 dark:text-gray-500">VLAN {h.switchPort.vlan}</span>}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-500 dark:text-gray-400">Nenhum computador monitorado foi achado nas portas deste switch.</p>
        )}
      </Block>
    </div>
  );
}

// Lista do painel "Rede e grupos": todos os switches do Zabbix, inclusive os sem computador achado
export function SwitchList({ switches, hosts, error, onSelect }) {
  if (!switches.length && !error) return null;
  const unlocated = hosts.filter((h) => !h.switchPort).length;
  return (
    <Block title={`Switches (${switches.length})`}>
      {error && <p className="mb-2 flex gap-1.5 text-xs text-amber-700 dark:text-amber-400"><AlertTriangle size={14} className="shrink-0" /> {error}</p>}
      <ul className="flex flex-wrap gap-1.5">
        {switches.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => onSelect(s.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 py-1 pl-1.5 pr-2.5 text-xs text-slate-700 ring-1 ring-inset ring-slate-200 transition hover:bg-slate-100 dark:bg-gray-800/60 dark:text-gray-200 dark:ring-gray-700 dark:hover:bg-gray-800">
              <Router size={13} className={s.status === "offline" ? "text-slate-400" : "text-teal-600 dark:text-teal-400"} />
              {s.name}
              <span className="tabular-nums text-slate-400 dark:text-gray-500">{s.collectedAt ? s.hosts : "sem tabela"}</span>
            </button>
          </li>
        ))}
      </ul>
      {switches.length > 0 && unlocated > 0 && (
        <p className="mt-2 text-[11px] text-slate-400 dark:text-gray-500">
          {unlocated} computador{unlocated > 1 ? "es" : ""} sem switch achado (sem o MAC no Zabbix ou ligado num switch que o Zabbix não lê): ficam no grupo do setor.
        </p>
      )}
    </Block>
  );
}
