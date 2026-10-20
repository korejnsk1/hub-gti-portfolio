import { useState } from "react";
import { Check, Flag, Gauge, Plus, RotateCcw, Tags, Trash2 } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import SectionCard from "../../components/kit/SectionCard";
import { PRIORITIES, PriorityBadge, SlaChip, TagChip, TagList } from "./badges";
import { fmtDateTime } from "./sectorUtils";

// Lateral da solicitação, só para a equipe/gestor/supervisão: prioridade e SLA, tags e pendências.
// Quem atende (can.manage) altera; supervisão só vê.

export default function RequestTriage({ code, req, config, final, onChanged }) {
  const toast = useToast();
  const canEdit = !!req.can.manage;
  const [newFlag, setNewFlag] = useState("");
  const [busy, setBusy] = useState(false);
  const base = `/sectors/${code}/requests/${req.id}`;

  async function run(fn, ok) {
    setBusy(true);
    try {
      await fn();
      if (ok) toast({ message: ok, type: "success" });
      await onChanged();
    } catch (err) {
      toast({ message: err.response?.data?.error || "Não foi possível salvar.", type: "error" });
    } finally {
      setBusy(false);
    }
  }

  const tagIds = req.tags.map((t) => t.id);
  const toggleTag = (id) => run(() => api.put(`${base}/tags`, { tagIds: tagIds.includes(id) ? tagIds.filter((x) => x !== id) : [...tagIds, id] }));
  const addFlag = (label) => {
    const text = label.trim();
    if (!text) return;
    run(async () => { await api.post(`${base}/flags`, { label: text }); setNewFlag(""); }, "Pendência registrada.");
  };

  const open = req.flags.filter((f) => !f.resolvedAt);
  const resolved = req.flags.filter((f) => f.resolvedAt);
  const presets = (config.settings.flagPresets ?? []).filter((p) => !open.some((f) => f.label === p));
  // Tags inativas continuam visíveis na solicitação que já as tem
  const tagChoices = [...config.tags, ...req.tags.filter((t) => !config.tags.some((c) => c.id === t.id))];

  return (
    <>
      <SectionCard compact icon={Gauge} title="Atendimento">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-400 dark:text-gray-500">Prioridade</span>
          {canEdit ? (
            <select value={req.priority} disabled={busy} aria-label="Prioridade" className="field-input w-32 py-1 text-xs"
              onChange={(e) => run(() => api.patch(`${base}/priority`, { priority: e.target.value }))}>
              {PRIORITIES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          ) : <PriorityBadge priority={req.priority} />}
        </div>
        {req.dueAt && (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-400 dark:text-gray-500">SLA</span>
            {final ? <span className="text-slate-500 dark:text-gray-400">até {fmtDateTime(req.dueAt)}</span> : <SlaChip dueAt={req.dueAt} final={final} />}
          </div>
        )}
      </SectionCard>

      {(tagChoices.length > 0 || req.tags.length > 0) && (
        <SectionCard compact icon={Tags} title="Tags">
          {canEdit ? (
            <div className="flex flex-wrap gap-1.5">
              {tagChoices.map((t) => <TagChip key={t.id} tag={t} active={tagIds.includes(t.id)} onClick={() => !busy && toggleTag(t.id)} />)}
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">{req.tags.length ? <TagList tags={req.tags} max={10} /> : <span className="text-xs text-slate-400">Nenhuma</span>}</div>
          )}
        </SectionCard>
      )}

      <SectionCard compact icon={Flag} title="Pendências" count={open.length}>
        {open.length === 0 && resolved.length === 0 && <p className="text-xs text-slate-400 dark:text-gray-500">Nenhuma pendência.</p>}
        <ul className="space-y-1.5">
          {open.map((f) => (
            <li key={f.id} className="flex items-start gap-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs dark:bg-amber-900/20">
              <Flag size={12} className="mt-0.5 shrink-0 text-amber-600" />
              <span className="min-w-0 flex-1 text-slate-700 dark:text-gray-200">
                {f.label}
                <span className="block text-[10px] text-slate-400">{f.createdBy?.name ?? "—"} · {fmtDateTime(f.createdAt)}</span>
              </span>
              {canEdit && (
                <button type="button" disabled={busy} title="Resolver" aria-label={`Resolver ${f.label}`} className="rounded p-0.5 text-emerald-600 hover:bg-emerald-100 dark:hover:bg-emerald-900/30"
                  onClick={() => run(() => api.patch(`${base}/flags/${f.id}`, { resolved: true }), "Pendência resolvida.")}><Check size={14} /></button>
              )}
            </li>
          ))}
        </ul>
        {resolved.length > 0 && (
          <details className="text-xs">
            <summary className="cursor-pointer text-slate-400 dark:text-gray-500">Resolvidas ({resolved.length})</summary>
            <ul className="mt-1.5 space-y-1">
              {resolved.map((f) => (
                <li key={f.id} className="flex items-start gap-2 text-slate-400 dark:text-gray-500">
                  <span className="min-w-0 flex-1 line-through">{f.label}<span className="block text-[10px] no-underline">resolvida por {f.resolvedBy?.name ?? "—"} · {fmtDateTime(f.resolvedAt)}</span></span>
                  {canEdit && (
                    <>
                      <button type="button" disabled={busy} title="Reabrir" aria-label={`Reabrir ${f.label}`} className="rounded p-0.5 hover:text-slate-700" onClick={() => run(() => api.patch(`${base}/flags/${f.id}`, { resolved: false }))}><RotateCcw size={12} /></button>
                      <button type="button" disabled={busy} title="Excluir" aria-label={`Excluir ${f.label}`} className="rounded p-0.5 hover:text-red-600" onClick={() => run(() => api.delete(`${base}/flags/${f.id}`))}><Trash2 size={12} /></button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
        {canEdit && (
          <div className="space-y-1.5 border-t border-slate-100 pt-2 dark:border-gray-700/60">
            {presets.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {presets.map((p) => (
                  <button key={p} type="button" disabled={busy} onClick={() => addFlag(p)} className="rounded-full border border-dashed border-amber-300 px-2 py-0.5 text-[11px] text-amber-700 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-300 dark:hover:bg-amber-900/20">+ {p}</button>
                ))}
              </div>
            )}
            <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); addFlag(newFlag); }}>
              <input className="field-input min-w-0 flex-1 py-1 text-xs" value={newFlag} maxLength={120} placeholder="Nova pendência" aria-label="Nova pendência" onChange={(e) => setNewFlag(e.target.value)} />
              <button type="submit" disabled={busy || !newFlag.trim()} className="btn-secondary !px-2 !py-1" aria-label="Adicionar pendência"><Plus size={13} /></button>
            </form>
          </div>
        )}
      </SectionCard>
    </>
  );
}
