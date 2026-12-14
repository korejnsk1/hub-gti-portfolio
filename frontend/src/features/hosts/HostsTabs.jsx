import { useSearchParams } from "react-router-dom";
import { DatabaseBackup, Network, Server, ShieldCheck } from "lucide-react";
import Tabs from "../../components/kit/Tabs";
import { useAdConfig } from "./ad/adConfig";

// Abas do Monitoramento (antiga tela Hosts). A chave de cada aba vai na URL: /painel/monitoramento?aba=backups
export const HOSTS_TABS = [
  { key: "mapa", label: "Mapa da rede", icon: Network },
  { key: "servidor", label: "Servidor", icon: Server },
  { key: "backups", label: "Backups", icon: DatabaseBackup },
  { key: "ad", label: "Gerenciamento AD", icon: ShieldCheck },
];

const TAB_KEYS = new Set(HOSTS_TABS.map((t) => t.key));

// O Gerenciamento AD só aparece para quem está na lista de Sistema › Zabbix / AD (GET /admin/ad › canEnter)
export function useAdAllowed() {
  const { loaded, config } = useAdConfig();
  return { loaded, allowed: !!config.canEnter };
}

export function useHostsTabList() {
  const { allowed } = useAdAllowed();
  return allowed ? HOSTS_TABS : HOSTS_TABS.filter((t) => t.key !== "ad");
}

export function useHostsTab() {
  const [params, setParams] = useSearchParams();
  const raw = params.get("aba");
  const tab = TAB_KEYS.has(raw) ? raw : "mapa";
  const setTab = (next) => setParams(next === "mapa" ? {} : { aba: next });
  return [tab, setTab];
}

export default function HostsTabs({ className = "" }) {
  const [tab, setTab] = useHostsTab();
  const items = useHostsTabList();
  return <div className={className}><Tabs items={tab === "ad" ? HOSTS_TABS : items} value={tab} onChange={setTab} /></div>;
}
