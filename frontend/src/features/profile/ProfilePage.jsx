import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import NotificationPreferences from "../../components/NotificationPreferences";
import ChipGroup from "../../components/kit/ChipGroup";
import Tabs from "../../components/kit/Tabs";
import IdentityCard from "./IdentityCard";
import ModuleRequestsList from "./ModuleRequestsList";
import MyTicketsList from "./MyTicketsList";
import SoundPicker from "./SoundPicker";
import DiscordLink from "./DiscordLink";

// Meu perfil: seus dados ao lado e, em abas, seus chamados e as preferências de aviso. A aba
// escolhida fica na URL (?tab=avisos), então o link abre direto nela. "Meus chamados" junta os da GTI
// e as solicitações feitas aos módulos (ASCOM, GERH...), um de cada vez (?origem=ascom).

export default function ProfilePage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "avisos" ? "avisos" : "chamados";
  const [tickets, setTickets] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get("/users/me/tickets").then((r) => setTickets(r.data)).catch(() => {}),
      api.get("/sectors/requests/mine").then((r) => setRequests(r.data)).catch(() => {}),
    ]).finally(() => setLoading(false));
  }, []);

  // Um módulo por origem, na ordem em que aparecem (a lista vem do mais recente para o mais antigo)
  const modules = useMemo(() => {
    const map = new Map();
    for (const r of requests) {
      const m = map.get(r.sector.code) ?? { ...r.sector, items: [] };
      m.items.push(r);
      map.set(r.sector.code, m);
    }
    return [...map.values()];
  }, [requests]);
  const originParam = params.get("origem")?.toUpperCase();
  const origin = modules.find((m) => m.code === originParam) ?? null;
  const setOrigin = (key) => {
    const next = new URLSearchParams(params);
    if (key === "GTI") next.delete("origem"); else next.set("origem", key.toLowerCase());
    setParams(next, { replace: true });
  };

  const gtiOpen = tickets.filter((t) => ["OPEN", "VIEWED", "EN_ROUTE", "IN_SERVICE"].includes(t.status)).length;
  const openCount = gtiOpen + requests.filter((r) => !r.status.final).length;
  const tabs = [
    { key: "chamados", label: "Meus chamados", count: openCount },
    { key: "avisos", label: "Avisos e sons" },
  ];

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-5 p-4 md:p-6">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Meu perfil</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">Seus dados, chamados e preferências</p>
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
          <IdentityCard />

          <div className="min-w-0 space-y-4">
            <Tabs items={tabs} value={tab} onChange={(k) => setParams(k === "chamados" ? {} : { tab: k }, { replace: true })} />
            <div key={tab} className="motion-rise">
            {tab === "chamados" ? (
              loading ? (
                <div className="flex items-center justify-center py-12"><Spinner className="h-6 w-6" /></div>
              ) : (
                <div className="space-y-3">
                  {modules.length > 0 && (
                    <ChipGroup
                      label="Onde"
                      value={origin?.code ?? "GTI"}
                      onChange={setOrigin}
                      options={[
                        { key: "GTI", label: "GTI", count: tickets.length },
                        ...modules.map((m) => ({ key: m.code, label: m.name, count: m.items.length })),
                      ]}
                    />
                  )}
                  {origin
                    ? <ModuleRequestsList key={origin.code} sector={origin} requests={origin.items} />
                    : <MyTicketsList tickets={tickets} onRated={(id) => setTickets((prev) => prev.map((x) => (x.id === id ? { ...x, hasFeedback: true } : x)))} />}
                </div>
              )
            ) : (
              <div className="space-y-4">
                <DiscordLink
                  token={params.get("discord")}
                  onDone={() => { const next = new URLSearchParams(params); next.delete("discord"); setParams(next, { replace: true }); }}
                />
                <NotificationPreferences />
                <SoundPicker />
              </div>
            )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
