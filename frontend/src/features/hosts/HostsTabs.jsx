import { useSearchParams } from "react-router-dom";
import { Network, ShieldCheck } from "lucide-react";
import Tabs from "../../components/kit/Tabs";

export const HOSTS_TABS = [
  { key: "mapa", label: "Mapa da rede", icon: Network },
  { key: "ad", label: "Gerenciamento AD", icon: ShieldCheck },
];

export function useHostsTab() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("aba") === "ad" ? "ad" : "mapa";
  const setTab = (next) => setParams(next === "mapa" ? {} : { aba: next });
  return [tab, setTab];
}

export default function HostsTabs({ className = "" }) {
  const [tab, setTab] = useHostsTab();
  return <div className={className}><Tabs items={HOSTS_TABS} value={tab} onChange={setTab} /></div>;
}
