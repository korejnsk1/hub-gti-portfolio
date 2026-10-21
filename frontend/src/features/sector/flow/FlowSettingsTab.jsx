import { ArrowDown, ArrowRight, ArrowUp, ChevronDown, GitBranch, Plus, Trash2 } from "lucide-react";
import Segmented from "../../../components/kit/Segmented";

// Aba Configurações do fluxo: um cartão por status (nome, tipo, cor, aviso e transições) e, ao lado, o
// mapa do fluxo em texto. Só edita o rascunho; salvar fica na página (FlowEditorPage).

const COLORS = ["#3b82f6", "#8b5cf6", "#0ea5e9", "#14b8a6", "#16a34a", "#f59e0b", "#f97316", "#dc2626", "#ec4899", "#6b7280"];
const KINDS = [
  { key: "initial", label: "Inicial" },
  { key: "active", label: "Em andamento" },
  { key: "done", label: "Concluído" },
  { key: "closed", label: "Encerrado" },
];
const KIND_HELP = {
  initial: "Onde os pedidos entram. Só pode haver um.",
  active: "Pedido em andamento: precisa ter para onde seguir.",
  done: "Fim do trabalho com o pedido atendido. Conta como concluído nos relatórios.",
  closed: "Fim sem atender o pedido (ex.: cancelado, recusado). O motivo fica registrado.",
};
const WHO = [{ value: "staff", label: "Equipe" }, { value: "requester", label: "Solicitante" }, { value: "both", label: "Equipe e solicitante" }];
const WHO_SHORT = { staff: "equipe", requester: "solicitante", both: "ambos" };

const kindOf = (s) => (s.initial ? "initial" : s.final ? (s.done ? "done" : "closed") : "active");

function FlowMap({ statuses }) {
  const label = (k) => statuses.find((s) => s.key === k)?.label ?? k;
  return (
    <aside aria-label="Mapa do fluxo" className="card space-y-3 p-4 xl:sticky xl:top-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-300"><GitBranch size={14} className="text-slate-400" /> Mapa do fluxo</h2>
      {statuses.length === 0 && <p className="text-xs italic text-slate-400 dark:text-gray-500">Nenhum status.</p>}
      <ul className="space-y-2.5">
        {statuses.map((s) => (
          <li key={s.key} className="text-xs">
            <span className="inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-0.5 font-medium" style={{ backgroundColor: `${s.color}1f`, color: s.color, boxShadow: `inset 0 0 0 1px ${s.color}40` }}>
              <span className="truncate">{s.label || "Sem nome"}</span>{s.initial ? " · início" : s.final ? (s.done ? " · concluído" : " · encerrado") : ""}
            </span>
            {s.next?.length > 0 && (
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 pl-2 text-slate-500 dark:text-gray-400">
                {s.next.map((e, i) => (
                  <span key={`${e.to}-${i}`} className="inline-flex items-center gap-1" title={WHO.find((w) => w.value === e.by)?.label}>
                    <ArrowRight size={11} /> {label(e.to)}
                    <span className="text-[10px] text-slate-400">({WHO_SHORT[e.by] ?? WHO_SHORT.staff})</span>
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
          {targets.map((s) => <option key={s.key} value={s.key}>{s.label || "Sem nome"}</option>)}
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
    <section className="card overflow-hidden" aria-label={s.label || "Status sem nome"}>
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
                  <button key={c} type="button" disabled={disabled} onClick={() => onChange({ ...s, color: c })} aria-label={`Cor ${c}`} aria-pressed={s.color === c}
                    className={`h-6 w-6 rounded-full border-2 transition ${s.color === c ? "scale-110 border-slate-700 dark:border-gray-200" : "border-transparent"}`} style={{ backgroundColor: c }} />
                ))}
                <input disabled={disabled} type="color" value={s.color} onChange={(e) => onChange({ ...s, color: e.target.value })} aria-label="Outra cor" className="h-6 w-8 cursor-pointer rounded border border-slate-200 bg-transparent p-0 dark:border-gray-700" />
              </div>
            </div>
          </div>

          <div>
            <label className="field-label">Aviso para quem pediu <span className="font-normal text-slate-400">(opcional)</span></label>
            <textarea disabled={disabled} rows={2} maxLength={400} className="field-input resize-none text-sm" placeholder="Mostrado ao solicitante enquanto o pedido estiver neste status. Ex.: Está pronto para a sua conferência." value={s.requesterNotice ?? ""} onChange={(e) => onChange({ ...s, requesterNotice: e.target.value })} />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-gray-300">Para onde o pedido pode ir daqui</h3>
              {!disabled && <button type="button" onClick={addEdge} disabled={s.next.length >= statuses.length - 1} className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline disabled:opacity-40 dark:text-brand-400"><Plus size={12} /> Transição</button>}
            </div>
            {s.next.length === 0 && <p className="text-xs italic text-slate-400 dark:text-gray-500">{s.final ? "Nenhuma: o pedido termina aqui." : "Nenhuma transição ainda — um status em andamento precisa ter para onde seguir."}</p>}
            {s.next.map((e, i) => (
              <EdgeRow key={i} edge={e} statuses={statuses} self={s} disabled={disabled} onChange={(v) => setEdge(i, v)} onRemove={() => onChange({ ...s, next: s.next.filter((_, j) => j !== i) })} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export default function FlowSettingsTab({ draft, counts, editable, openKey, onOpen, onUpdate, onMove, onRemove }) {
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="motion-stagger space-y-3">
        {draft.length === 0 && <div className="card px-6 py-10 text-center text-sm text-slate-500 dark:text-gray-400">Nenhum status. Use “Novo status” para começar.</div>}
        {draft.map((s, i) => (
          <StatusCard
            key={s.key} status={s} index={i} total={draft.length} statuses={draft} count={counts[s.key] ?? 0}
            disabled={!editable} open={openKey === s.key} onToggle={() => onOpen(openKey === s.key ? null : s.key)}
            onChange={(next, becameInitial) => onUpdate(i, next, becameInitial)} onMove={(dir) => onMove(i, dir)} onRemove={() => onRemove(i)}
          />
        ))}
      </div>
      <FlowMap statuses={draft} />
    </div>
  );
}
