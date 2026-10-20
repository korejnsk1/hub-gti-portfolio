import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertCircle, Inbox, Plus, RefreshCw, Search, X } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import EmptyState from "../../components/kit/EmptyState";
import Segmented from "../../components/kit/Segmented";
import { Spinner } from "../../components/ui";
import RequesterRequestCard from "./RequesterRequestCard";
import { newRequestPath, useSectorConfig, useSectorLive } from "./sectorUtils";
import { requestSummary } from "./formUtils";

// Meus pedidos — o que a própria pessoa pediu ao setor, em cartões com o andamento de relance
// (mesmo desenho da tela "Meus chamados").

export default function MyRequestsPage() {
  const { code } = useParams();
  const { user } = useAuth();
  const { config, statusOf } = useSectorConfig(code);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [group, setGroup] = useState("");
  const [search, setSearch] = useState("");

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      setItems((await api.get(`/sectors/${code}/requests`, { params: { scope: "mine" } })).data);
    } catch {
      setError("Não foi possível carregar seus pedidos.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [code]);

  useEffect(() => { load(); }, [load]);
  useSectorLive(code, () => load(true));

  const finals = useMemo(() => new Set((config?.statuses ?? []).filter((s) => s.final).map((s) => s.key)), [config]);
  const doneKeys = useMemo(() => new Set((config?.statuses ?? []).filter((s) => s.done).map((s) => s.key)), [config]);

  const counts = useMemo(() => ({
    "": items.length,
    active: items.filter((r) => !finals.has(r.status)).length,
    done: items.filter((r) => doneKeys.has(r.status)).length,
  }), [items, finals, doneKeys]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((r) => group === "" || (group === "active" ? !finals.has(r.status) : doneKeys.has(r.status)))
      .filter((r) => !q || [r.number, r.typeName, r.categoryName, requestSummary(r)].some((v) => String(v ?? "").toLowerCase().includes(q)));
  }, [items, group, search, finals, doneKeys]);

  const options = [
    { key: "", label: `Todos ${counts[""]}` },
    { key: "active", label: `Em aberto ${counts.active}` },
    { key: "done", label: `Concluídos ${counts.done}` },
  ];

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-5 p-4 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Meus pedidos{config ? ` · ${config.name}` : ""}</h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">Olá, {user?.name?.split(" ")[0]}. Acompanhe o andamento dos materiais que você solicitou.</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => load(true)} disabled={refreshing} title="Atualizar" aria-label="Atualizar" className="rounded-xl p-2 text-slate-500 transition hover:bg-white hover:text-brand-600 disabled:opacity-50 dark:text-gray-400 dark:hover:bg-gray-800">
              <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
            </button>
            <Link to={newRequestPath(code)} className="btn-primary px-4 py-2 text-sm"><Plus size={15} /> Abrir chamado</Link>
          </div>
        </div>

        {!loading && !error && items.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Segmented options={options} value={group} onChange={setGroup} />
            <div className="relative min-w-[200px] flex-1 sm:max-w-sm">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Número ou o que foi pedido" aria-label="Buscar pedido" className="field-input rounded-full py-1.5 pl-8 pr-8 text-sm" />
              {search && <button type="button" onClick={() => setSearch("")} aria-label="Limpar busca" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500"><X size={14} /></button>}
            </div>
          </div>
        )}

        {loading || !config ? (
          <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
        ) : error ? (
          <EmptyState icon={AlertCircle} tone="warning" title={error} action={<button type="button" onClick={() => load()} className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">Tentar novamente</button>} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Inbox} title="Você ainda não fez nenhum pedido"
            description={`Precisa de banner, flyer, card ou outro material? Abra um chamado para a ${config.name} e acompanhe tudo por aqui.`}
            action={<Link to={newRequestPath(code)} className="btn-primary"><Plus size={15} /> Abrir chamado</Link>}
          />
        ) : visible.length === 0 ? (
          <EmptyState icon={Search} title={search ? "Nenhum pedido encontrado para esta busca" : "Nenhum pedido nesta categoria"} action={<button type="button" onClick={() => { setSearch(""); setGroup(""); }} className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">Limpar filtros</button>} />
        ) : (
          <div className="motion-stagger grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {visible.map((r) => <RequesterRequestCard key={r.id} code={code} request={r} config={config} statusOf={statusOf} />)}
          </div>
        )}
      </main>
    </div>
  );
}
