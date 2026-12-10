import { useSearchParams } from "react-router-dom";
import { Network, ShieldCheck } from "lucide-react";
import Tabs from "../../components/kit/Tabs";
import { useAdConfig } from "./ad/adConfig";

export const HOSTS_TABS = [
  { key: "mapa", label: "Mapa da rede", icon: Network },
  { key: "ad", label: "Gerenciamento AD", icon: ShieldCheck },
];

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
  const tab = params.get("aba") === "ad" ? "ad" : "mapa";
  const setTab = (next) => setParams(next === "mapa" ? {} : { aba: next });
  return [tab, setTab];
}

export default function HostsTabs({ className = "" }) {
  const [tab, setTab] = useHostsTab();
  const items = useHostsTabList();
  if (items.length < 2 && tab !== "ad") return null;
  return <div className={className}><Tabs items={tab === "ad" ? HOSTS_TABS : items} value={tab} onChange={setTab} /></div>;
}
