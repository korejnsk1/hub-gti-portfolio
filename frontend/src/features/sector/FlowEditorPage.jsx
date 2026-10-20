import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { AlertTriangle, ArrowDown, ArrowRight, ArrowUp, ChevronDown, GitBranch, Info, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { Spinner } from "../../components/ui";
import Segmented from "../../components/kit/Segmented";
import { SectorLoading, canManageSector, useSectorConfig } from "./sectorUtils";

// Fluxo e status do setor: a própria equipe decide quais são os status dos pedidos e quem pode mover
// o pedido de um para outro. O servidor valida o fluxo (um status inicial, ao menos uma entrega, sem
// becos sem saída) e não deixa remover um status que ainda tem pedidos. O ADMIN da GTI só vê.

const COLORS = ["#3b82f6", "#8b5cf6", "#0ea5e9", "#14b8a6", "#16a34a", "#f59e0b", "#f97316", "#dc2626", "#ec4899", "#6b7280"];
const KINDS = [
  { key: "initial", label: "Inicial" },
  { key: "active", label: "Em andamento" },
  { key: "done", label: "Entregue" },
  { key: "closed", label: "Encerrado" },
];
const KIND_HELP = {
  initial: "Onde os pedidos entram. Só pode haver um.",
  active: "Pedido em andamento: precisa ter para onde seguir.",
  done: "Fim do trabalho com o material entregue. Conta como entrega nos relatórios.",
  closed: "Fim sem entrega (ex.: cancelado, recusado). O motivo fica registrado.",
};
const WHO = [{ value: "staff", label: "Equipe" }, { value: "requester", label: "Solicitante" }, { value: "both", label: "Equipe e solicitante" }];

const kindOf = (s) => (s.initial ? "initial" : s.final ? (s.done ? "done" : "closed") : "active");
const clone = (v) => JSON.parse(JSON.stringify(v));

function slugKey(label, taken) {
  const base = String(label || "STATUS").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30) || "STATUS";
  let key = /^[A-Z]/.test(base) ? base : `S_${base}`;
  let n = 2;
  while (taken.has(key)) key = `${base}_${n++}`.slice(0, 40);
  return key;
}

function Preview({ statuses }) {
  const label = (k) => statuses.find((s) => s.key === k)?.label ?? k;
  return (
    <aside aria-label="Mapa do fluxo" className="card space-y-3 p-4 xl:sticky xl:top-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-300"><GitBranch size={14} className="text-slate-400" /> Mapa do fluxo</h2>
      <ul className="space-y-2.5">
        {statuses.map((s) => (
          <li key={s.key} className="text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-medium" style={{ backgroundColor: `${s.color}1f`, color: s.color, boxShadow: `inset 0 0 0 1px ${s.color}40` }}>
              {s.label}{s.initial ? " · início" : s.final ? (s.done ? " · entrega" : " · fim") : ""}
            </span>
            {s.next?.length > 0 && (
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 pl-2 text-slate-500 dark:text-gray-400">
                {s.next.map((e) => (
                  <span key={e.to} className="inline-flex items-center gap-1" title={WHO.find((w) => w.value === e.by)?.label}>
                    <ArrowRight size={11} /> {label(e.to)}
                    <span className="text-[10px] text-slate-400">({e.by === "staff" ? "equipe" : e.by === "requester" ? "solicitante" : "ambos"})</span>
                  </span>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}

function EdgeRow({ edge, statuses, self, disabled, onChange, onRemove }) {
  const targets = statuses.filter((s) => s.key !== self.key);
  const target = statuses.find((s) => s.key === edge.to);
  return (
    <div className="grid gap-2 rounded-xl border border-slate-200 p-2.5 dark:border-gray-700 md:grid-cols-[1fr_1fr_11rem_auto]">
      <div>
        <label className="mb-0.5 block text-[10px] font-medium uppercase tracking-wide text-slate-400">Texto do botão</label>
        <input disabled={disabled} className="field-input py-1.5 text-sm" maxLength={40} placeholder={target?.label ?? "Ex.: Iniciar criação"} value={edge.label ?? ""} onChange={(e) => onChange({ ...edge, label: e.target.value })} />
      </div>
      <div>
        <label className="mb-0.5 block text-[10px] font-medium uppercase tracking-wide text-slate-400">Leva para</label>
        <select disabled={disabled} className="field-input py-1.5 text-sm" value={edge.to} onChange={(e) => onChange({ ...edge, to: e.target.value })}>
          {targets.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </div>
      <div>
        <label className="mb-0.5 block text-[10px] font-medium uppercase tracking-wide text-slate-400">Quem pode</label>
        <select disabled={disabled} className="field-input py-1.5 text-sm" value={edge.by} onChange={(e) => onChange({ ...edge, by: e.target.value })}>
          {WHO.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
        </select>
      </div>
      <div className="flex items-end justify-between gap-3 md:justify-end">
        <div className="flex flex-col gap-1 text-xs text-slate-600 dark:text-gray-300">
          <label className="flex items-center gap-1.5"><input disabled={disabled} type="checkbox" checked={!!edge.requiresNote} onChange={(e) => onChange({ ...edge, requiresNote: e.target.checked })} /> Exige motivo</label>
          <label className="flex items-center gap-1.5" title="Aparece no menu ⋯ em vermelho"><input disabled={disabled} type="checkbox" checked={!!edge.danger} onChange={(e) => onChange({ ...edge, danger: e.target.checked })} /> Destrutiva</label>
        </div>
        {!disabled && <button type="button" onClick={onRemove} aria-label="Remover transição" className="rounded p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-900/20"><Trash2 size={14} /></button>}
      </div>
    </div>
  );
}

function StatusCard({ status: s, index, total, statuses, count, disabled, open, onToggle, onChange, onMove, onRemove }) {
  const kind = kindOf(s);

  function setKind(next) {
    // sem flags "false" soltas (o fluxo salvo só traz as verdadeiras, e isso evita um falso "alterado")
    const { initial, final, done, ...rest } = s;
    onChange({
      ...rest,
      ...(next === "initial" ? { initial: true } : {}),
      ...(next === "done" || next === "closed" ? { final: true } : {}),
      ...(next === "done" ? { done: true } : {}),
    }, next === "initial");
  }
  const setEdge = (i, e) => onChange({ ...s, next: s.next.map((x, j) => (j === i ? e : x)) });
  const addEdge = () => {
    const first = statuses.find((x) => x.key !== s.key && !s.next.some((e) => e.to === x.key));
    if (first) onChange({ ...s, next: [...s.next, { to: first.key, by: "staff" }] });
  };

  return (
    <section className="card overflow-hidden" aria-label={s.label}>
      <header className="flex items-center gap-2 px-3 py-2.5">
        <div className="flex flex-col">
          <button type="button" disabled={disabled || index === 0} onClick={() => onMove(-1)} aria-label="Subir" className="rounded p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 dark:hover:text-gray-200"><ArrowUp size={13} /></button>
          <button type="button" disabled={disabled || index === total - 1} onClick={() => onMove(1)} aria-label="Descer" className="rounded p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 dark:hover:text-gray-200"><ArrowDown size={13} /></button>
        </div>
        <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
        <input
          disabled={disabled} value={s.label} maxLength={40} aria-label="Nome do status" placeholder="Nome do status"
          onChange={(e) => onChange({ ...s, label: e.target.value })}
          className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm font-semibold text-slate-800 hover:border-slate-200 focus:border-brand-500 focus:bg-white dark:text-gray-100 dark:hover:border-gray-700 dark:focus:bg-gray-800"
        />
        <span className="hidden rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-medium text-slate-600 dark:bg-gray-700/50 dark:text-gray-300 sm:inline">{KINDS.find((k) => k.key === kind).label}</span>
        {count > 0 && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10.5px] font-medium text-brand-700 dark:bg-brand-900/30 dark:text-brand-300">{count} pedido{count !== 1 ? "s" : ""}</span>}
        <button type="button" onClick={onToggle} aria-label={open ? "Recolher" : "Editar detalhes"} aria-expanded={open} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 dark:hover:bg-gray-800"><ChevronDown size={16} className={`transition-transform ${open ? "rotate-180" : ""}`} /></button>
        {!disabled && (
          <button type="button" onClick={onRemove} disabled={count > 0} aria-label="Excluir status" title={count > 0 ? "Há pedidos neste status: mova-os antes" : "Excluir status"} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-500 disabled:cursor-not-allowed disabled:opacity-30 dark:hover:bg-red-900/20"><Trash2 size={15} /></button>
        )}
      </header>

      {open && (
        <div className="motion-fade space-y-4 border-t border-slate-100 p-4 dark:border-gray-700/60">
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <label className="field-label">Tipo</label>
              <Segmented options={KINDS} value={kind} onChange={disabled ? () => {} : setKind} />
              <p className="mt-1.5 text-xs text-slate-400 dark:text-gray-500">{KIND_HELP[kind]}</p>
            </div>
            <div>
              <label className="field-label">Cor</label>
              <div className="flex flex-wrap items-center gap-1.5">
                {COLORS.map((c) => (
                  <button key={c} type="button" disabled={disabled} onClick={() => onChange({ ...s, color: c })} aria-label={`Cor ${c}`}
                    className={`h-6 w-6 rounded-full border-2 transition ${s.color === c ? "scale-110 border-slate-700 dark:border-gray-200" : "border-transparent"}`} style={{ backgroundColor: c }} />
                ))}
                <input disabled={disabled} type="color" value={s.color} onChange={(e) => onChange({ ...s, color: e.target.value })} aria-label="Outra cor" className="h-6 w-8 cursor-pointer rounded border border-slate-200 bg-transparent p-0 dark:border-gray-700" />
              </div>
            </div>
          </div>

          <div>
            <label className="field-label">Aviso para quem pediu <span className="font-normal text-slate-400">(opcional)</span></label>
            <textarea disabled={disabled} rows={2} maxLength={400} className="field-input resize-none text-sm" placeholder="Mostrado ao solicitante enquanto o pedido estiver neste status. Ex.: A arte está pronta para a sua aprovação." value={s.requesterNotice ?? ""} onChange={(e) => onChange({ ...s, requesterNotice: e.target.value })} />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-gray-300">Para onde o pedido pode ir daqui</h3>
              {!disabled && <button type="button" onClick={addEdge} disabled={s.next.length >= statuses.length - 1} className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline disabled:opacity-40 dark:text-brand-400"><Plus size={12} /> Transição</button>}
            </div>
            {s.next.length === 0 && <p className="text-xs italic text-slate-400 dark:text-gray-500">{s.final ? "Nenhuma: o pedido termina aqui." : "Nenhuma transição ainda — um status em andamento precisa ter para onde seguir."}</p>}
            {s.next.map((e, i) => (
              <EdgeRow key={`${e.to}-${i}`} edge={e} statuses={statuses} self={s} disabled={disabled} onChange={(v) => setEdge(i, v)} onRemove={() => onChange({ ...s, next: s.next.filter((_, j) => j !== i) })} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export default function FlowEditorPage() {
  const { code } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const editable = canManageSector(user, code);
  const { config, error, reload } = useSectorConfig(code);

  const [server, setServer] = useState(null);
  const [draft, setDraft] = useState(null);
  const [open, setOpen] = useState(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState([]);

  const load = useCallback(async () => {
    const { data } = await api.get(`/sectors/${code}/flow`);
    setServer(data);
    setDraft(clone(data.statuses).map((s) => ({ ...s, next: s.next ?? [] })));
    setErrors([]);
  }, [code]);
  useEffect(() => { load().catch(() => {}); }, [load]);

  const dirty = useMemo(() => !!server && !!draft && JSON.stringify(draft) !== JSON.stringify(server.statuses.map((s) => ({ ...s, next: s.next ?? [] }))), [server, draft]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (!config || !draft || !server) return <SectorLoading error={error} />;

  const update = (i, next, becameInitial) => setDraft((list) => list.map((s, j) => {
    if (j === i) return next;
    // só um status inicial: quem era inicial vira "em andamento"
    if (!(becameInitial && s.initial)) return s;
    const { initial, ...rest } = s;
    return rest;
  }));
  const move = (i, dir) => setDraft((list) => { const l = [...list]; [l[i], l[i + dir]] = [l[i + dir], l[i]]; return l; });
  const remove = (i) => {
    const gone = draft[i];
    if (!window.confirm(`Excluir o status "${gone.label}"? As transições que levam a ele também serão removidas.`)) return;
    setDraft((list) => list.filter((_, j) => j !== i).map((s) => ({ ...s, next: s.next.filter((e) => e.to !== gone.key) })));
  };
  const add = () => {
    const taken = new Set(draft.map((s) => s.key));
    const key = slugKey("Novo status", taken);
    setDraft((list) => [...list, { key, label: "Novo status", color: "#64748b", next: [] }]);
    setOpen(key);
  };

  async function save() {
    setSaving(true);
    setErrors([]);
    try {
      await api.put(`/sectors/${code}/flow`, { statuses: draft });
      await Promise.all([load(), reload()]);
      toast({ message: "Fluxo salvo. Já vale para todos os pedidos.", type: "success" });
    } catch (err) {
      setErrors(err.response?.data?.errors ?? [err.response?.data?.error || "Não foi possível salvar o fluxo."]);
    } finally {
      setSaving(false);
    }
  }

  async function restore() {
    if (!window.confirm("Restaurar o fluxo padrão? As suas alterações nos status e transições serão perdidas.")) return;
    setSaving(true);
    setErrors([]);
    try {
      await api.post(`/sectors/${code}/flow/reset`);
      await Promise.all([load(), reload()]);
      toast({ message: "Fluxo padrão restaurado.", type: "success" });
    } catch (err) {
      setErrors([err.response?.data?.error || "Não foi possível restaurar o fluxo."]);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Fluxo e status · {config.name}</h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-500">Defina os status dos pedidos e quem pode mover cada pedido de um para o outro. Vale para todos os pedidos do setor.</p>
          </div>
          {editable && (
            <div className="flex flex-wrap items-center gap-2">
              {server.hasDefault && server.customized && <button type="button" onClick={restore} disabled={saving} className="btn-secondary px-3.5 py-2 text-sm"><RotateCcw size={14} /> Restaurar padrão</button>}
              <button type="button" onClick={add} disabled={saving || draft.length >= 20} className="btn-secondary px-3.5 py-2 text-sm"><Plus size={14} /> Novo status</button>
              <button type="button" onClick={save} disabled={!dirty || saving} className="btn-primary px-4 py-2 text-sm">{saving ? <Spinner className="h-4 w-4 !text-white" /> : <Save size={14} />} Salvar alterações</button>
            </div>
          )}
        </div>

        {!editable && (
          <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
            <Info size={15} className="mt-0.5 shrink-0" /> <span>Somente leitura: o fluxo é alterado pelo gestor do módulo (chefe do departamento) ou pelo administrador.</span>
          </div>
        )}
        {dirty && editable && (
          <div role="status" className="flex items-start gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-800 dark:border-brand-800 dark:bg-brand-900/20 dark:text-brand-200">
            <Info size={15} className="mt-0.5 shrink-0" /> <span>Há alterações não salvas.</span>
          </div>
        )}
        {errors.length > 0 && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
            <div className="mb-1 flex items-center gap-2 font-medium"><AlertTriangle size={15} /> Não foi possível salvar o fluxo</div>
            <ul className="list-disc space-y-0.5 pl-6">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
          </div>
        )}

        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="motion-stagger space-y-3">
            {draft.map((s, i) => (
              <StatusCard
                key={s.key} status={s} index={i} total={draft.length} statuses={draft} count={server.counts[s.key] ?? 0}
                disabled={!editable} open={open === s.key} onToggle={() => setOpen(open === s.key ? null : s.key)}
                onChange={(next, becameInitial) => update(i, next, becameInitial)} onMove={(dir) => move(i, dir)} onRemove={() => remove(i)}
              />
            ))}
          </div>
          <Preview statuses={draft} />
        </div>
      </main>
    </div>
  );
}
