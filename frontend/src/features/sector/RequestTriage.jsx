import { useState } from "react";
import { Gauge, Tags } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import SectionCard from "../../components/kit/SectionCard";
import { PRIORITIES, PriorityBadge, SlaChip, TagChip, TagList } from "./badges";
import { fmtDateTime } from "./sectorUtils";

// Lateral da solicitação, só para a equipe/gestor/supervisão: prioridade e SLA e tags.
// Quem atende (can.manage) altera; supervisão só vê.

export default function RequestTriage({ code, req, config, final, onChanged }) {
  const toast = useToast();
  const canEdit = !!req.can.manage;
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
  // Tags inativas continuam visíveis na solicitação que já as tem
  const tagChoices = [...config.tags, ...req.tags.filter((t) => !config.tags.some((c) => c.id === t.id))];

  return (
    <>
      <SectionCard compact icon={Gauge} title="Atendimento">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-400 dark:text-gray-500">Prioridade</span>
          {canEdit ? (
            <select value={req.priority} disabled={busy} aria-label="Prioridade" className="field-input field-sm w-32 text-xs"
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
    </>
  );
}
