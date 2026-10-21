import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowDown, ArrowUp, Blocks, Copy, Eye, GripVertical, Inbox, Plus, Rocket, Settings2, Trash2, Users } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import { Alert, Spinner } from "../../components/ui";
import EmptyState from "../../components/kit/EmptyState";
import DeleteModuleDialog from "./DeleteModuleDialog";
import { SectorBadge } from "./IdentityPickers";
import { ModuleStateChip } from "./ReadinessPanel";
import { notifySectorsChanged, sectorPath } from "./sectorUtils";

// Configurações › Módulos (ADMIN): todos os módulos de setor, na ordem em que aparecem no menu e em
// "Abrir chamado" (arraste ou use as setas). Cada um mostra se é rascunho, publicado ou desativado e,
// no rascunho, quanto da configuração já está pronta. Módulos novos nascem pelo assistente.

function Progress({ readiness }) {
  const pct = Math.round((readiness.done / readiness.total) * 100);
  return (
    <div className="w-full max-w-[14rem]">
      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-gray-400">
        <span>{readiness.ready ? "Pronto para publicar" : `${readiness.done} de ${readiness.total} itens`}</span>
        <span>{pct}%</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-gray-800">
        <div className={`h-full rounded-full ${readiness.ready ? "bg-emerald-500" : "bg-amber-500"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function ModuleRow({ m, index, total, onMove, onPublish, onDelete, publishing, drag }) {
  const draft = m.active && !m.published;
  return (
    <li
      draggable onDragStart={drag.start(index)} onDragOver={drag.over(index)} onDragEnd={drag.end} onDrop={drag.drop}
      className={`card flex flex-wrap items-center gap-4 p-4 transition ${m.active ? "" : "opacity-60"} ${drag.overIndex === index && drag.dragging !== index ? "ring-2 ring-brand-400" : ""} ${drag.dragging === index ? "opacity-40" : ""}`}
      aria-label={m.name}
    >
      <div className="flex items-center gap-1 text-slate-300 dark:text-gray-600">
        <GripVertical size={16} className="cursor-grab" aria-hidden />
        <div className="flex flex-col">
          <button type="button" aria-label={`Subir ${m.name}`} disabled={index === 0} onClick={() => onMove(index, -1)} className="rounded p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 dark:hover:text-gray-200"><ArrowUp size={13} /></button>
          <button type="button" aria-label={`Descer ${m.name}`} disabled={index === total - 1} onClick={() => onMove(index, 1)} className="rounded p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 dark:hover:text-gray-200"><ArrowDown size={13} /></button>
        </div>
      </div>

      <SectorBadge icon={m.icon} color={m.color} />

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link to={sectorPath(m.code, "/configuracoes")} className="truncate font-semibold text-slate-900 hover:text-brand-600 dark:text-gray-100 dark:hover:text-brand-400">{m.name}</Link>
          <ModuleStateChip active={m.active} published={m.published} />
          <span className="font-mono text-[11px] text-slate-400">{m.code} · {m.prefix}</span>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-gray-400">
          {m.department
            ? <span>Gestor: chefe de {m.department.name}</span>
            : <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400"><AlertTriangle size={12} /> Sem departamento: a equipe configura</span>}
          <span className="flex items-center gap-1"><Users size={12} /> {m.members} na equipe</span>
          <span className="flex items-center gap-1"><Inbox size={12} /> {m.openRequests} em aberto · {m.totalRequests} no total</span>
        </div>
      </div>

      {draft && <Progress readiness={m.readiness} />}

      <div className="flex flex-wrap items-center gap-1.5">
        {draft && m.readiness.ready && (
          <button type="button" onClick={() => onPublish(m)} disabled={publishing === m.code} className="btn-primary !px-3 !py-1.5 text-xs">
            {publishing === m.code ? <Spinner className="h-3.5 w-3.5 !text-white" /> : <Rocket size={13} />} Publicar
          </button>
        )}
        <Link to={sectorPath(m.code, "/previa")} className="btn-secondary !px-3 !py-1.5 text-xs" title="Ver a tela de pedido como quem pede"><Eye size={13} /> Prévia</Link>
        <Link to={`/painel/modulos/novo?copiar=${m.code.toLowerCase()}`} className="btn-secondary !px-3 !py-1.5 text-xs" title="Criar um módulo novo a partir deste"><Copy size={13} /> Duplicar</Link>
        <Link to={sectorPath(m.code, "/configuracoes")} className="btn-secondary !px-3 !py-1.5 text-xs"><Settings2 size={13} /> Configurar</Link>
        {m.totalRequests === 0 && (
          <button type="button" onClick={() => onDelete(m)} aria-label={`Excluir ${m.name}`} title="Excluir (nunca recebeu solicitação)" className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20">
            <Trash2 size={15} />
          </button>
        )}
      </div>
    </li>
  );
}

export default function ModulesAdminPage() {
  const toast = useToast();
  const [modules, setModules] = useState(null);
  const [error, setError] = useState("");
  const [publishing, setPublishing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [dragging, setDragging] = useState(null);
  const [overIndex, setOverIndex] = useState(null);
  const saved = useRef(null);

  const load = () => api.get("/sectors/admin/overview")
    .then((r) => { setModules(r.data); saved.current = r.data; })
    .catch(() => setError("Não foi possível carregar os módulos."));
  useEffect(() => { load(); }, []);

  // Grava a ordem nova; se o servidor recusar, volta para a que estava
  async function saveOrder(list) {
    setModules(list);
    try {
      await api.patch("/sectors/admin/reorder", { codes: list.map((m) => m.code) });
      saved.current = list;
      notifySectorsChanged();
    } catch (err) {
      setModules(saved.current);
      toast({ message: err.response?.data?.error || "Não foi possível mudar a ordem.", type: "error" });
    }
  }
  const moveTo = (from, to) => {
    if (to < 0 || to >= modules.length || from === to) return;
    const list = [...modules];
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item);
    saveOrder(list);
  };

  const drag = {
    dragging, overIndex,
    start: (i) => (e) => { setDragging(i); e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", String(i)); } catch { /* alguns navegadores */ } },
    over: (i) => (e) => { e.preventDefault(); if (overIndex !== i) setOverIndex(i); },
    drop: (e) => { e.preventDefault(); if (dragging !== null && overIndex !== null) moveTo(dragging, overIndex); setDragging(null); setOverIndex(null); },
    end: () => { setDragging(null); setOverIndex(null); },
  };

  async function publish(m) {
    if (!window.confirm(`Publicar ${m.name}? O módulo passa a aparecer para todos em "Abrir chamado".`)) return;
    setPublishing(m.code);
    try {
      await api.post(`/sectors/${m.code}/publish`);
      await load();
      notifySectorsChanged();
      toast({ message: `${m.name} publicado.`, type: "success" });
    } catch (err) {
      toast({ message: err.response?.data?.error || "Não foi possível publicar.", type: "error" });
    } finally {
      setPublishing(null);
    }
  }

  const drafts = modules?.filter((m) => m.active && !m.published).length ?? 0;

  return (
    <main className="space-y-5 px-4 py-8 md:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-100 text-brand-600 dark:bg-brand-900/30 dark:text-brand-400"><Blocks size={18} /></div>
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Módulos</h1>
            <p className="text-xs text-slate-500 dark:text-gray-400">
              Setores que recebem solicitações pelo sistema. A ordem aqui é a do menu e da tela de abrir chamado.
              {drafts > 0 && ` ${drafts} rascunho${drafts > 1 ? "s" : ""} ainda não aparece${drafts > 1 ? "m" : ""} para quem pede.`}
            </p>
          </div>
        </div>
        <Link to="/painel/modulos/novo" className="btn-primary px-4 py-2 text-sm"><Plus size={15} /> Novo módulo</Link>
      </div>

      <Alert message={error} />
      {!modules && !error && <div className="flex justify-center py-16"><Spinner className="h-7 w-7" /></div>}
      {modules?.length === 0 && (
        <EmptyState
          icon={Blocks} title="Nenhum módulo ainda" description="Crie o primeiro módulo para um setor começar a receber solicitações."
          action={<Link to="/painel/modulos/novo" className="btn-primary px-4 py-2 text-sm"><Plus size={15} /> Novo módulo</Link>}
        />
      )}
      {modules?.length > 0 && (
        <ol className="motion-stagger space-y-2" aria-label="Módulos">
          {modules.map((m, i) => (
            <ModuleRow key={m.code} m={m} index={i} total={modules.length} onMove={(idx, dir) => moveTo(idx, idx + dir)} onPublish={publish} onDelete={setDeleting} publishing={publishing} drag={drag} />
          ))}
        </ol>
      )}

      {deleting && (
        <DeleteModuleDialog
          module={deleting} onClose={() => setDeleting(null)}
          onDeleted={() => { toast({ message: `Módulo ${deleting.name} excluído.`, type: "success" }); setDeleting(null); notifySectorsChanged(); load(); }}
        />
      )}
    </main>
  );
}
