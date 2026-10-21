import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarDays, Check, ClipboardList, Package, Plus, RotateCcw, ShieldCheck, Trash2 } from "lucide-react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import FieldEditor, { PRESET_COLORS } from "./FieldEditor";

// Editor de um tipo de OS, em seções na própria página (antes era um modal): identidade, regras de
// aceite e de ativos, campos do formulário e calendário. Salvar grava tudo de uma vez.

const fromType = (t) => ({
  name: t?.name ?? "",
  color: t?.color ?? "#6366f1",
  active: t?.active ?? true,
  requiresRecipientAuth: t?.requiresRecipientAuth ?? false,
  authorizationLabel: t?.authorizationLabel ?? "",
  requiresDeliveryTerm: t?.requiresDeliveryTerm ?? false,
  releasesAssetOnLink: t?.releasesAssetOnLink ?? false,
  assetStatusOnConclude: t?.assetStatusOnConclude ?? "",
  fields: (t?.fields ?? []).map((f, i) => ({ ...f, _keyEdited: true, _uid: `f${i}` })),
  calendarDateField: t?.calendarDateField ?? "",
  calendarEndDateField: t?.calendarEndDateField ?? "",
  calendarTitleField: t?.calendarTitleField ?? "",
});
const comparable = (f) => JSON.stringify({ ...f, fields: f.fields.map(({ _keyEdited, _uid, ...x }) => x) });

function Section({ icon: Icon, title, description, children, action }) {
  return (
    <section aria-label={title} className="card space-y-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-300"><Icon size={14} className="text-slate-400" /> {title}</h3>
          {description && <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Toggle({ id, checked, onChange, label, help }) {
  return (
    <label htmlFor={id} className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition hover:bg-slate-50 dark:hover:bg-gray-800/50 ${checked ? "border-brand-200 bg-brand-50/50 dark:border-brand-700 dark:bg-brand-900/10" : "border-slate-200 dark:border-gray-700"}`}>
      <input id={id} type="checkbox" className="sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? "bg-brand-600" : "bg-slate-200 dark:bg-gray-600"}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-4" : "translate-x-0.5"}`} />
      </span>
      <span>
        <span className="block text-sm font-medium text-slate-700 dark:text-gray-200">{label}</span>
        {help && <span className="mt-0.5 block text-xs text-slate-400 dark:text-gray-500">{help}</span>}
      </span>
    </label>
  );
}

export default function TypeEditor({ existing, onSaved, onCancel, onDelete }) {
  const isEdit = !!existing;
  const [form, setForm] = useState(() => fromType(existing));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [dragIdx, setDragIdx] = useState(null);
  const [dropIdx, setDropIdx] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => { setForm(fromType(existing)); setErr(""); setConfirmDelete(false); }, [existing]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setFields = (fn) => setForm((f) => ({ ...f, fields: typeof fn === "function" ? fn(f.fields) : fn }));
  const dirty = useMemo(() => comparable(form) !== comparable(fromType(existing)), [form, existing]);

  const dateFieldOptions = form.fields.filter((f) => f.type === "date" || f.type === "datetime");
  const titleFieldOptions = form.fields.filter((f) => f.type === "text" || f.type === "textarea");

  function handleDrop(dropIndex) {
    if (dragIdx === null || dragIdx === dropIndex) { setDragIdx(null); setDropIdx(null); return; }
    setFields((list) => {
      const arr = [...list];
      const [removed] = arr.splice(dragIdx, 1);
      arr.splice(dropIndex, 0, removed);
      return arr;
    });
    setDragIdx(null); setDropIdx(null);
  }
  const addField = () => setFields((list) => [...list, { key: `campo_${list.length + 1}`, label: "", type: "text", required: false, _keyEdited: false, _uid: Math.random().toString(36).slice(2) }]);
  const moveField = (i, dir) => setFields((list) => {
    const arr = [...list];
    const j = i + dir;
    if (j < 0 || j >= arr.length) return arr;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    return arr;
  });

  async function save(e) {
    e?.preventDefault();
    setSaving(true); setErr("");
    const cleanFields = form.fields.map(({ _keyEdited, _uid, ...f }) => f);
    const keys = cleanFields.map((f) => f.key);
    if (new Set(keys).size !== keys.length) { setErr("Há campos com a mesma chave"); setSaving(false); return; }
    const emptyOptions = cleanFields.find((f) => (f.type === "select" || f.type === "multiselect") && (f.options?.length ?? 0) === 0);
    if (emptyOptions) { setErr(`O campo "${emptyOptions.label || emptyOptions.key}" precisa de ao menos uma opção`); setSaving(false); return; }
    // Os campos do calendário só valem se ainda existirem com o tipo certo depois desta edição
    const valid = (list, key) => (list.some((f) => f.key === key) ? key : null);
    try {
      const payload = {
        name: form.name.trim(), color: form.color, active: form.active, fields: cleanFields,
        calendarDateField: valid(dateFieldOptions, form.calendarDateField),
        calendarEndDateField: valid(dateFieldOptions, form.calendarEndDateField),
        calendarTitleField: valid(titleFieldOptions, form.calendarTitleField),
        requiresRecipientAuth: form.requiresRecipientAuth,
        authorizationLabel: form.authorizationLabel.trim() || null,
        requiresDeliveryTerm: form.requiresDeliveryTerm,
        releasesAssetOnLink: form.releasesAssetOnLink,
        assetStatusOnConclude: form.assetStatusOnConclude || null,
      };
      const res = isEdit ? await api.patch(`/work-order-types/${existing.id}`, payload) : await api.post("/work-order-types", payload);
      onSaved(res.data);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Não foi possível salvar o tipo.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="min-w-0 flex-1 space-y-4" aria-label={isEdit ? `Tipo ${existing.name}` : "Novo tipo de OS"}>
      <div className="card sticky top-2 z-10 flex flex-wrap items-center gap-3 px-4 py-3">
        <span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ backgroundColor: form.color }} />
        <h2 className="min-w-0 flex-1 truncate text-base font-semibold text-slate-900 dark:text-gray-100">{isEdit ? existing.name : "Novo tipo de OS"}</h2>
        {err && <span role="alert" className="flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400"><AlertTriangle size={13} /> {err}</span>}
        {isEdit && dirty && <button type="button" onClick={() => setForm(fromType(existing))} className="btn-secondary px-3 py-1.5 text-sm"><RotateCcw size={13} /> Descartar</button>}
        {!isEdit && <button type="button" onClick={onCancel} className="btn-secondary px-3 py-1.5 text-sm">Cancelar</button>}
        <button type="submit" disabled={saving || !form.name.trim() || (isEdit && !dirty)} className="btn-primary px-4 py-1.5 text-sm">
          {saving ? <Spinner className="h-4 w-4 !text-white" /> : <Check size={14} />} {isEdit ? "Salvar alterações" : "Criar tipo"}
        </button>
      </div>

      <Section icon={ClipboardList} title="Identidade">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ot-name" className="field-label">Nome *</label>
            <input id="ot-name" className="field-input" value={form.name} required placeholder="Ex.: Visita técnica" onChange={(e) => set({ name: e.target.value })} />
          </div>
          <div>
            <p className="field-label">Cor</p>
            <div className="flex flex-wrap items-center gap-1.5">
              {PRESET_COLORS.map((c) => (
                <button key={c} type="button" onClick={() => set({ color: c })} aria-label={`Cor ${c}`} aria-pressed={form.color === c}
                  className={`h-6 w-6 rounded-full border-2 transition ${form.color === c ? "scale-110 border-slate-700 dark:border-gray-200" : "border-transparent"}`} style={{ backgroundColor: c }} />
              ))}
              <input type="color" aria-label="Outra cor" value={form.color} onChange={(e) => set({ color: e.target.value })} className="h-7 w-8 cursor-pointer rounded border border-slate-200 bg-transparent dark:border-gray-700" />
            </div>
          </div>
        </div>
        <Toggle id="ot-active" checked={form.active} onChange={(v) => set({ active: v })} label="Tipo ativo" help="Aparece na criação de OS. Desativado, as OS antigas continuam como estão." />
      </Section>

      <Section icon={ShieldCheck} title="Aceites" description="Etapas que dependem de alguém fora da equipe antes de a OS andar.">
        <Toggle id="ot-auth" checked={form.requiresRecipientAuth} onChange={(v) => set({ requiresRecipientAuth: v })} label="Autorização do responsável antes de iniciar" help="Ex.: Recolhimento de equipamento — o responsável autoriza a retirada." />
        {form.requiresRecipientAuth && (
          <div className="ml-12">
            <label htmlFor="ot-auth-label" className="field-label">Nome da autorização <span className="font-normal text-slate-400">(opcional)</span></label>
            <input id="ot-auth-label" className="field-input text-sm" placeholder="Autorização" value={form.authorizationLabel} onChange={(e) => set({ authorizationLabel: e.target.value })} />
          </div>
        )}
        <Toggle id="ot-term" checked={form.requiresDeliveryTerm} onChange={(v) => set({ requiresDeliveryTerm: v })} label="Termo eletrônico de recebimento antes de concluir" help="Quem recebe aceita o termo (com foto) pelo sistema." />
      </Section>

      <Section icon={Package} title="Ativos do Parqueamento" description="O que acontece com os ativos vinculados a uma OS deste tipo.">
        <Toggle id="ot-release" checked={form.releasesAssetOnLink} onChange={(v) => set({ releasesAssetOnLink: v })} label='Ao vincular, o ativo fica "Ativo" (e não "Recolhido")' help="Para entregas: o equipamento vai para uso." />
        <div className="max-w-sm">
          <label htmlFor="ot-asset-status" className="field-label">Ao concluir a OS, o ativo fica</label>
          <select id="ot-asset-status" className="field-input text-sm" value={form.assetStatusOnConclude} onChange={(e) => set({ assetStatusOnConclude: e.target.value })}>
            <option value="">Como estava (não alterar)</option>
            <option value="ATIVO">Ativo</option>
            <option value="RECOLHIDO">Recolhido</option>
            <option value="MANUTENCAO">Em manutenção</option>
            <option value="INATIVO">Inativo</option>
          </select>
        </div>
      </Section>

      <Section
        icon={ClipboardList} title={`Campos do formulário (${form.fields.length})`} description="O que o técnico preenche ao abrir uma OS deste tipo. Arraste para mudar a ordem."
        action={<button type="button" onClick={addField} className="btn-secondary px-3 py-1.5 text-xs"><Plus size={13} /> Campo</button>}
      >
        {form.fields.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-sm text-slate-400 dark:border-gray-700">Nenhum campo ainda.</p>
        ) : (
          <div className="space-y-2">
            {form.fields.map((field, i) => (
              <FieldEditor
                key={field._uid} field={field} index={i} total={form.fields.length}
                onChange={(val) => setFields((list) => list.map((x, idx) => (idx === i ? val : x)))}
                onRemove={(idx) => setFields((list) => list.filter((_, j) => j !== idx))}
                onMoveUp={(idx) => moveField(idx, -1)} onMoveDown={(idx) => moveField(idx, 1)}
                onDragStart={() => setDragIdx(i)} onDragOver={(e) => { e.preventDefault(); setDropIdx(i); }} onDrop={() => handleDrop(i)}
                onDragEnd={() => { setDragIdx(null); setDropIdx(null); }} isDragging={dragIdx === i} isDropTarget={dropIdx === i && dragIdx !== i}
              />
            ))}
          </div>
        )}
      </Section>

      <Section icon={CalendarDays} title="Calendário" description="Escolha um campo de data para as OS deste tipo aparecerem no calendário.">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="ot-cal-date" className="field-label">Data</label>
            <select id="ot-cal-date" className="field-input text-sm" value={form.calendarDateField} onChange={(e) => set({ calendarDateField: e.target.value })}>
              <option value="">Não aparece no calendário</option>
              {dateFieldOptions.map((f) => <option key={f._uid} value={f.key}>{f.label || f.key}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="ot-cal-end" className="field-label">Término (opcional)</label>
            <select id="ot-cal-end" className="field-input text-sm" disabled={!form.calendarDateField} value={form.calendarEndDateField} onChange={(e) => set({ calendarEndDateField: e.target.value })}>
              <option value="">Evento de um dia</option>
              {dateFieldOptions.filter((f) => f.key !== form.calendarDateField).map((f) => <option key={f._uid} value={f.key}>{f.label || f.key}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="ot-cal-title" className="field-label">Título do evento</label>
            <select id="ot-cal-title" className="field-input text-sm" disabled={!form.calendarDateField} value={form.calendarTitleField} onChange={(e) => set({ calendarTitleField: e.target.value })}>
              <option value="">Número da OS</option>
              {titleFieldOptions.map((f) => <option key={f._uid} value={f.key}>{f.label || f.key}</option>)}
            </select>
          </div>
        </div>
        {dateFieldOptions.length === 0 && <p className="text-xs text-slate-400 dark:text-gray-500">Adicione um campo "Data" ou "Data e hora" para usar o calendário.</p>}
      </Section>

      {isEdit && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {confirmDelete ? (
            <>
              <span className="text-sm text-slate-600 dark:text-gray-300">Excluir o tipo {existing.name}?</span>
              <button type="button" onClick={() => setConfirmDelete(false)} className="btn-secondary px-3 py-1.5 text-sm">Cancelar</button>
              <button type="button" onClick={() => onDelete(existing)} className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700"><Trash2 size={13} /> Excluir</button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20"><Trash2 size={13} /> Excluir tipo</button>
          )}
        </div>
      )}
    </form>
  );
}
