import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarClock, Hourglass, LogOut, MapPin, Monitor, UserCheck } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useSocket, useOnReconnect } from "../../context/SocketContext";
import Avatar from "../../components/kit/Avatar";
import Tag from "../../components/kit/Tag";
import { OS_STATUS_LABEL } from "../../lib/osConstants";
import { OS_COLUMNS } from "../workorders/constants";
import { osBlockers } from "../workorders/blockers";
import { useOsRules } from "../workorders/osRules";
import { fmtDate, osCardMeta, osHeading } from "../workorders/utils";
import PeekShell, { PeekSection } from "./PeekShell";
import useQuickAction from "./useQuickAction";
import OsFlagChips from "../ticketFlags/OsFlagChips";

// Resumo da OS no painel lateral. Ações rápidas: assumir a OS (entrar na equipe), sair dela e
// adicionar outro técnico — mudar de status continua só na tela completa.

const DOT = Object.fromEntries(OS_COLUMNS.map((c) => [c.key, c.dot]));

export default function OsPeek({ id }) {
  const { user } = useAuth();
  const socket = useSocket();
  const [os, setOs] = useState(null);
  const [error, setError] = useState("");
  const [technicians, setTechnicians] = useState(null);
  const [addId, setAddId] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/work-orders/${id}`);
      setOs(data);
      setError("");
    } catch (e) {
      setOs(null);
      setError(e.response?.data?.error || "Não foi possível carregar a OS");
    }
  }, [id]);

  useEffect(() => { setOs(null); setError(""); setAddId(""); load(); }, [load]);

  useEffect(() => {
    const s = socket?.current;
    if (!s) return undefined;
    let timer;
    const refresh = (p) => { if (p?.id != null && p.id !== id) return; clearTimeout(timer); timer = setTimeout(load, 400); };
    s.on("workorder:updated", refresh);
    return () => { clearTimeout(timer); s.off("workorder:updated", refresh); };
  }, [socket, load, id]);

  useOnReconnect(load);
  const action = useQuickAction(load);
  const finished = os && ["CONCLUIDA", "CANCELADA"].includes(os.status);
  const iAmIn = !!os?.tecnicos?.some((t) => t.id === user?.id);

  // A listagem traz a contagem pronta; no detalhe ela sai das linhas de itens ainda sem devolução
  const osRules = useOsRules();
  const blockers = useMemo(() => (os ? osBlockers({
    ...os,
    pendingItemReturns: (os.requestedItems ?? []).filter((r) => !r.removedAt && !r.returnedAt).length,
  }, osRules) : []), [os, osRules]);

  const heading = os ? osHeading(os) : null;
  const { prazo, overdue } = os ? osCardMeta(os) : {};

  const join = () => action.run(() => api.post(`/work-orders/${id}/tecnicos`, { userId: user.id }), "Você entrou na OS");
  const leave = () => action.run(() => api.delete(`/work-orders/${id}/tecnicos/${user.id}`), "Você saiu da OS");
  async function openAdd() {
    if (technicians) return;
    try { setTechnicians((await api.get("/technicians")).data); } catch { setTechnicians([]); }
  }
  const add = () => action.run(async () => {
    await api.post(`/work-orders/${id}/tecnicos`, { userId: Number(addId) });
    setAddId("");
  }, "Técnico adicionado");

  const actions = os && !finished && (
    iAmIn ? (
      <button type="button" disabled={action.busy} onClick={leave} className="btn-secondary px-3 py-1.5 text-xs"><LogOut size={14} /> Sair da OS</button>
    ) : (
      <button type="button" disabled={action.busy} onClick={join} className="btn-primary px-3 py-1.5 text-xs"><UserCheck size={14} /> Assumir</button>
    )
  );

  return (
    <PeekShell
      eyebrow={os?.osNumber}
      title={heading ? (heading.name ? `${heading.title} · ${heading.name}` : heading.title) : "Ordem de serviço"}
      subtitle={heading?.secondary || null}
      fullHref={`/painel/os/${id}`}
      loading={!os && !error}
      error={error}
      actions={actions}
    >
      {os && (
        <>
          {action.error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300">{action.error}</p>}

          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700 dark:text-gray-200">
            <span className="inline-flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${DOT[os.status] ?? "bg-slate-400"}`} /> {OS_STATUS_LABEL[os.status] ?? os.status}
            </span>
            {os.unit && <Tag>{os.unit.name}</Tag>}
            <OsFlagChips flags={os.flags} max={6} size="md" />
          </div>

          {blockers.length > 0 && (
            <p className="flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
              <Hourglass size={13} className="shrink-0" /> {blockers.map((b) => b.label).join(" · ")}
            </p>
          )}

          {(heading.place || heading.start || prazo) && (
            <PeekSection title="Quando e onde">
              {heading.place && <p className="flex items-start gap-1.5 text-sm text-slate-700 dark:text-gray-200"><MapPin size={13} className="mt-0.5 shrink-0 text-slate-400" /> {heading.place}</p>}
              {heading.start && <p className="flex items-center gap-1.5 text-sm text-slate-700 dark:text-gray-200"><CalendarClock size={13} className="shrink-0 text-slate-400" /> Início {heading.start}</p>}
              {prazo && <p className={`text-sm ${overdue ? "font-medium text-red-600 dark:text-red-400" : "text-slate-700 dark:text-gray-200"}`}>Prazo {fmtDate(prazo)}{overdue && " · vencido"}</p>}
            </PeekSection>
          )}

          <PeekSection title={`Técnicos (${os.tecnicos?.length ?? 0})`}>
            {os.tecnicos?.length ? (
              <ul className="space-y-1.5">
                {os.tecnicos.map((t) => (
                  <li key={t.id} className="flex items-center gap-2 text-sm text-slate-700 dark:text-gray-200"><Avatar name={t.name} userId={t.id} size="md" /> {t.name}</li>
                ))}
              </ul>
            ) : <p className="text-sm text-slate-400 dark:text-gray-500">Nenhum técnico atribuído</p>}
            {!finished && (
              <div className="flex gap-2 pt-1">
                <select className="field-input flex-1 py-1.5 text-sm" value={addId} onFocus={openAdd} onChange={(e) => setAddId(e.target.value)} aria-label="Adicionar técnico">
                  <option value="">Adicionar técnico…</option>
                  {(technicians ?? []).filter((x) => !os.tecnicos?.some((t) => t.id === x.id)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
                <button type="button" disabled={!addId || action.busy} onClick={add} className="btn-secondary px-3 py-1.5 text-xs">Adicionar</button>
              </div>
            )}
          </PeekSection>

          {os.assets?.length > 0 && (
            <PeekSection title={`Equipamentos (${os.assets.length})`}>
              <ul className="space-y-1">
                {os.assets.slice(0, 5).map((a) => (
                  <li key={a.id} className="flex items-center gap-1.5 text-sm text-slate-700 dark:text-gray-200"><Monitor size={12} className="shrink-0 text-slate-400" /><span className="font-mono text-xs">{a.tombo}</span> {a.hostname}</li>
                ))}
                {os.assets.length > 5 && <li className="text-xs text-slate-400">+ {os.assets.length - 5} equipamentos</li>}
              </ul>
            </PeekSection>
          )}

          {os.tickets?.length > 0 && (
            <PeekSection title={`Chamados vinculados (${os.tickets.length})`}>
              <ul className="space-y-1">
                {os.tickets.map((t) => (
                  <li key={t.id} className="text-sm"><Link to={`/painel/chamado/${t.id}`} className="font-mono text-xs text-brand-600 hover:underline dark:text-brand-400">{t.ticketNumber}</Link> <span className="text-slate-600 dark:text-gray-300">{t.requesterName}</span></li>
                ))}
              </ul>
            </PeekSection>
          )}
        </>
      )}
    </PeekShell>
  );
}
