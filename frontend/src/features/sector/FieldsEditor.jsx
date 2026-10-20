import { useState } from "react";
import { Archive, ArrowDown, ArrowUp, ChevronDown, Eye, Plus, RotateCcw, Star, Trash2 } from "lucide-react";
import {
  CONDITION_TYPES, FIELD_TYPES, HIGHLIGHT_TYPES, MAX_HIGHLIGHTS, PREFILLS, SEMANTICS, conditionValues, fieldKey, fieldTypeLabel, isFileField, FILE_FIELDS,
} from "./formUtils";

// Construtor de campos — o mesmo para os campos gerais do módulo e os de cada subcategoria.
// Cada campo carrega `_id` (estável na tela) e, enquanto não foi salvo, `_new`: o identificador
// acompanha o nome até salvar e daí não muda mais (é a chave das respostas guardadas).
//   usage        = { key: nº de solicitações com resposta } — campo usado não muda de tipo e é arquivado
//   types        = subcategorias para a condição "só para" (null = sem essa condição)
//   takenSemantic= campos especiais já usados fora desta lista
//   reservedKeys = identificadores que não podem repetir (a outra lista)

let seq = 0;
export const withIds = (fields) => (fields ?? []).map((f) => ({ ...f, _id: `f${++seq}` }));
export const cleanFields = (fields) => fields.map(({ _id, _new, ...f }) => f);

const chip = (on) => `rounded-full border px-2.5 py-1 text-xs font-medium transition ${on
  ? "border-brand-300 bg-brand-100 text-brand-700 dark:border-brand-700 dark:bg-brand-900/40 dark:text-brand-300"
  : "border-slate-200 bg-white text-slate-500 hover:border-slate-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400"}`;

function OptionsInput({ options, onChange, disabled }) {
  const [text, setText] = useState((options ?? []).join("\n"));
  return (
    <textarea
      className="field-input resize-y text-sm" rows={4} value={text} disabled={disabled} placeholder={"Uma opção por linha\nEx.: Baixa\nMédia\nAlta"}
      onChange={(e) => { setText(e.target.value); onChange(e.target.value.split("\n").map((o) => o.trim()).filter(Boolean)); }}
    />
  );
}

function FieldCard({ field, index, total, list, usage, types, allowHighlight, semanticTaken, highlightCount, open, onToggle, onPatch, onMove, onRemove, disabled }) {
  const used = (usage[field.key] ?? 0) > 0 && !field._new;
  const earlier = list.slice(0, index).filter((f) => CONDITION_TYPES.includes(f.type));
  const dep = earlier.find((f) => f.key === field.showWhen?.field);
  const typeIds = field.showWhen?.typeIds ?? [];
  const sems = SEMANTICS.filter((s) => s.type === field.type);
  const flags = [
    field.required && "obrigatório",
    field.highlight && "destaque",
    field.semantic && SEMANTICS.find((s) => s.key === field.semantic)?.label,
    (typeIds.length || field.showWhen?.field) && "condicional",
  ].filter(Boolean);

  const setShowWhen = (patch) => {
    const next = { ...(field.showWhen ?? {}), ...patch };
    if (!next.typeIds?.length) delete next.typeIds;
    if (!next.field) { delete next.field; delete next.values; }
    onPatch({ showWhen: Object.keys(next).length ? next : undefined });
  };
  const toggleIn = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3">
        <button type="button" onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-expanded={open}>
          <span className="w-5 shrink-0 text-center text-xs font-semibold text-slate-400">{index + 1}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-slate-800 dark:text-gray-100">{field.label || "Sem nome"}</span>
            <span className="block truncate text-xs text-slate-400 dark:text-gray-500">
              {fieldTypeLabel(field.type)}{flags.length ? ` · ${flags.join(" · ")}` : ""}{used ? ` · ${usage[field.key]} resposta(s)` : ""}
            </span>
          </span>
          <ChevronDown size={15} className={`shrink-0 text-slate-400 transition ${open ? "rotate-180" : ""}`} />
        </button>
        {!disabled && (
          <div className="flex shrink-0 items-center">
            <button type="button" disabled={index === 0} onClick={() => onMove(-1)} className="rounded p-1.5 text-slate-400 hover:text-slate-700 disabled:opacity-30" aria-label="Subir"><ArrowUp size={14} /></button>
            <button type="button" disabled={index === total - 1} onClick={() => onMove(1)} className="rounded p-1.5 text-slate-400 hover:text-slate-700 disabled:opacity-30" aria-label="Descer"><ArrowDown size={14} /></button>
            <button type="button" onClick={onRemove} className="rounded p-1.5 text-slate-400 hover:text-red-600" aria-label={used ? "Arquivar campo" : "Excluir campo"} title={used ? "Arquivar (já tem respostas)" : "Excluir"}>
              {used ? <Archive size={14} /> : <Trash2 size={14} />}
            </button>
          </div>
        )}
      </div>

      {open && (
        <fieldset disabled={disabled} className="grid gap-3 border-t border-slate-100 px-4 py-4 dark:border-gray-700/60 sm:grid-cols-2">
          <div>
            <label className="field-label">Nome do campo *</label>
            <input className="field-input text-sm" value={field.label} maxLength={80} onChange={(e) => onPatch({ label: e.target.value })} />
          </div>
          <div>
            <label className="field-label">Tipo</label>
            <select className="field-input text-sm" value={field.type} disabled={used} onChange={(e) => onPatch({ type: e.target.value }, true)}>
              {FIELD_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
            {used && <p className="mt-1 text-[11px] text-slate-400">Já tem respostas: o tipo não muda.</p>}
          </div>
          <div className="sm:col-span-2">
            <label className="field-label">Ajuda</label>
            <input className="field-input text-sm" value={field.help ?? ""} maxLength={300} placeholder="Texto curto abaixo do campo" onChange={(e) => onPatch({ help: e.target.value })} />
          </div>

          {(field.type === "select" || field.type === "multiselect") && (
            <div className="sm:col-span-2">
              <label className="field-label">Opções *</label>
              <OptionsInput key={field._id} options={field.options} onChange={(options) => onPatch({ options })} />
            </div>
          )}
          {field.type === "number" && (
            <div className="grid grid-cols-2 gap-3 sm:col-span-2">
              <div><label className="field-label">Mínimo</label><input type="number" className="field-input text-sm" value={field.min ?? ""} onChange={(e) => onPatch({ min: e.target.value === "" ? undefined : Number(e.target.value) })} /></div>
              <div><label className="field-label">Máximo</label><input type="number" className="field-input text-sm" value={field.max ?? ""} onChange={(e) => onPatch({ max: e.target.value === "" ? undefined : Number(e.target.value) })} /></div>
            </div>
          )}
          {isFileField(field) && (
            <div>
              <label className="field-label">Máximo de arquivos</label>
              <input type="number" min={1} max={10} className="field-input text-sm" value={field.maxFiles ?? 10} onChange={(e) => onPatch({ maxFiles: Number(e.target.value) || 1 })} />
              <p className="mt-1 text-[11px] text-slate-400">{FILE_FIELDS[field.type].hint}.</p>
            </div>
          )}
          {(field.type === "text" || field.type === "textarea") && (
            <div>
              <label className="field-label">Preencher com</label>
              <select className="field-input text-sm" value={field.prefill ?? ""} onChange={(e) => onPatch({ prefill: e.target.value || undefined })}>
                <option value="">Nada (em branco)</option>
                {PREFILLS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
              </select>
            </div>
          )}
          {sems.length > 0 && (
            <div>
              <label className="field-label">Campo especial</label>
              <select className="field-input text-sm" value={field.semantic ?? ""} onChange={(e) => onPatch({ semantic: e.target.value || undefined })}>
                <option value="">Nenhum</option>
                {sems.map((s) => <option key={s.key} value={s.key} disabled={semanticTaken.has(s.key) && field.semantic !== s.key}>{s.label}{semanticTaken.has(s.key) && field.semantic !== s.key ? " (já usado)" : ""}</option>)}
              </select>
              {field.semantic && <p className="mt-1 text-[11px] text-slate-400">{SEMANTICS.find((s) => s.key === field.semantic)?.help}</p>}
            </div>
          )}

          <div className="flex flex-wrap gap-x-5 gap-y-2 sm:col-span-2">
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-gray-200">
              <input type="checkbox" checked={!!field.required} onChange={(e) => onPatch({ required: e.target.checked || undefined })} />
              {field.type === "checkbox" ? "Precisa ser marcado para enviar" : "Obrigatório"}
            </label>
            {allowHighlight && HIGHLIGHT_TYPES.includes(field.type) && (
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-gray-200" title="Aparece nos cartões do painel e vira filtro e gráfico nos relatórios">
                <input type="checkbox" checked={!!field.highlight} disabled={!field.highlight && highlightCount >= MAX_HIGHLIGHTS} onChange={(e) => onPatch({ highlight: e.target.checked || undefined })} />
                <Star size={13} className="text-amber-500" /> Destacar no painel {!field.highlight && highlightCount >= MAX_HIGHLIGHTS && <span className="text-xs text-slate-400">(máx. {MAX_HIGHLIGHTS})</span>}
              </label>
            )}
          </div>

          <div className="space-y-3 rounded-xl bg-slate-50 p-3 dark:bg-gray-800/50 sm:col-span-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-gray-400"><Eye size={12} /> Quando aparece</p>
            {types && (
              <div>
                <p className="mb-1.5 text-xs text-slate-500 dark:text-gray-400">Só para estas subcategorias {typeIds.length === 0 && <span className="text-slate-400">(nenhuma marcada = todas)</span>}</p>
                <div className="flex flex-wrap gap-1.5">
                  {types.map((t) => (
                    <button key={t.id} type="button" className={chip(typeIds.includes(t.id))} onClick={() => setShowWhen({ typeIds: toggleIn(typeIds, t.id) })}>{t.name}</button>
                  ))}
                </div>
              </div>
            )}
            <div className="grid gap-2 sm:grid-cols-[minmax(0,14rem)_1fr] sm:items-start">
              <select className="field-input py-1.5 text-sm" value={field.showWhen?.field ?? ""} aria-label="Depende da resposta de" onChange={(e) => setShowWhen({ field: e.target.value || undefined, values: [] })}>
                <option value="">Sempre (não depende de resposta)</option>
                {earlier.map((f) => <option key={f.key} value={f.key}>Se “{f.label}” for…</option>)}
              </select>
              {dep && (
                <div className="flex flex-wrap gap-1.5">
                  {conditionValues(dep).map((v) => (
                    <button key={v.value} type="button" className={chip(field.showWhen?.values?.includes(v.value))}
                      onClick={() => setShowWhen({ values: toggleIn(field.showWhen?.values ?? [], v.value) })}>{v.label}</button>
                  ))}
                </div>
              )}
            </div>
            {!types && earlier.length === 0 && <p className="text-[11px] text-slate-400">Para condicionar a uma resposta, crie antes um campo de lista, múltipla escolha ou caixa de seleção.</p>}
          </div>
        </fieldset>
      )}
    </div>
  );
}

// Ao trocar de tipo, saem as propriedades que não valem para o novo tipo
function retype(field, type) {
  const { options, min, max, maxFiles, prefill, semantic, highlight, ...rest } = field;
  const next = { ...rest, type };
  if ((type === "select" || type === "multiselect") && options) next.options = options;
  if ((type === "text" || type === "textarea") && prefill) next.prefill = prefill;
  if (HIGHLIGHT_TYPES.includes(type) && highlight) next.highlight = true;
  return next;
}

export default function FieldsEditor({
  fields, onChange, usage = {}, types = null, allowHighlight = false, takenSemantic = [], reservedKeys = new Set(), disabled = false,
}) {
  const [open, setOpen] = useState(null);
  const active = fields.filter((f) => !f.archived);
  const archived = fields.filter((f) => f.archived);
  const semanticTaken = new Set([...takenSemantic, ...active.map((f) => f.semantic).filter(Boolean)]);
  const highlightCount = active.filter((f) => f.highlight).length;

  const commit = (nextActive) => onChange([...nextActive, ...archived]);

  function patch(field, changes, isRetype) {
    let next = isRetype ? retype(field, changes.type) : { ...field, ...changes };
    for (const k of Object.keys(next)) if (k !== "label" && (next[k] === undefined || next[k] === "")) delete next[k];
    let renamed = null;
    if (field._new && changes.label !== undefined) {
      const taken = new Set([...reservedKeys, ...fields.filter((f) => f._id !== field._id).map((f) => f.key)]);
      const key = fieldKey(changes.label, taken);
      if (key !== field.key) { renamed = [field.key, key]; next = { ...next, key }; }
    }
    commit(active.map((f) => {
      if (f._id === field._id) return next;
      // Quem dependia do campo acompanha a nova chave; se ele deixou de ser de escolha, perde a condição
      if (f.showWhen?.field !== field.key) return f;
      if (!CONDITION_TYPES.includes(next.type)) { const { field: _, values, ...sw } = f.showWhen; return { ...f, showWhen: Object.keys(sw).length ? sw : undefined }; }
      return renamed ? { ...f, showWhen: { ...f.showWhen, field: renamed[1] } } : f;
    }));
  }

  function move(i, dir) {
    const next = [...active];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    commit(next);
  }

  function remove(field) {
    const used = (usage[field.key] ?? 0) > 0 && !field._new;
    const rest = active.filter((f) => f._id !== field._id).map((f) => {
      if (f.showWhen?.field !== field.key) return f;
      const { field: _, values, ...sw } = f.showWhen;
      return { ...f, showWhen: Object.keys(sw).length ? sw : undefined };
    });
    if (used) {
      const { highlight, semantic, ...kept } = field;
      onChange([...rest, ...archived, { ...kept, archived: true }]);
    } else {
      commit(rest);
    }
  }

  function add() {
    const taken = new Set([...reservedKeys, ...fields.map((f) => f.key)]);
    const f = { _id: `f${++seq}`, _new: true, key: fieldKey("Novo campo", taken), label: "Novo campo", type: "text" };
    commit([...active, f]);
    setOpen(f._id);
  }

  function restore(field) {
    const { archived: _, ...back } = field;
    onChange([...active, back, ...archived.filter((f) => f._id !== field._id)]);
  }

  return (
    <div className="space-y-2">
      {active.length === 0 && <p className="card px-4 py-6 text-center text-sm text-slate-400">Nenhum campo ainda.</p>}
      {active.map((f, i) => (
        <FieldCard
          key={f._id} field={f} index={i} total={active.length} list={active} usage={usage} types={types}
          allowHighlight={allowHighlight} semanticTaken={new Set([...semanticTaken].filter((s) => s !== f.semantic))} highlightCount={highlightCount}
          open={open === f._id} onToggle={() => setOpen(open === f._id ? null : f._id)}
          onPatch={(changes, isRetype) => patch(f, changes, isRetype)} onMove={(dir) => move(i, dir)} onRemove={() => remove(f)} disabled={disabled}
        />
      ))}
      {!disabled && (
        <button type="button" onClick={add} className="btn-secondary w-full justify-center border-dashed text-sm"><Plus size={14} /> Adicionar campo</button>
      )}
      {archived.length > 0 && (
        <details className="rounded-xl border border-slate-200 px-4 py-2 text-sm dark:border-gray-700">
          <summary className="cursor-pointer text-slate-500 dark:text-gray-400">Arquivados ({archived.length}) — já têm respostas, não aparecem mais no formulário</summary>
          <ul className="mt-2 space-y-1">
            {archived.map((f) => (
              <li key={f._id} className="flex items-center justify-between gap-2">
                <span className="truncate text-slate-600 dark:text-gray-300">{f.label} <span className="text-xs text-slate-400">· {fieldTypeLabel(f.type)}</span></span>
                {!disabled && <button type="button" onClick={() => restore(f)} className="flex items-center gap-1 text-xs text-brand-600 hover:underline dark:text-brand-400"><RotateCcw size={12} /> Restaurar</button>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
