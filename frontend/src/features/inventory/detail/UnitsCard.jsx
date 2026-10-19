import { useState } from "react";
import { Edit2, Hash, Plus, Save, Trash2, User, X } from "lucide-react";
import { Spinner } from "../../../components/ui";
import { InventoryAttributesChips, InventoryAttributesForm } from "../../../components/inventoryFields";

// Tombos/unidades de um item controlado por unidade: situação de cada um, detalhes do tipo, observação
// e quem cadastrou. A edição é na própria linha; apagar pede confirmação (feita pela página).

const UNIT_STATUS = {
  DISPONIVEL: { cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300", label: "Disponível" },
  EM_USO: { cls: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300", label: "Em uso" },
  INATIVO: { cls: "bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400", label: "Inativo" },
};

const fmtDate = (d) => new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
const TH = "px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-gray-400";
const CELL_INPUT = "field-input py-1 text-sm";

function UnitRow({ unit, fields, onSave, onAskDelete }) {
  const [editing, setEditing] = useState(false);
  const [tombo, setTombo] = useState(unit.tombo || "");
  const [status, setStatus] = useState(unit.status);
  const [note, setNote] = useState(unit.note || "");
  const [attrs, setAttrs] = useState(unit.attributes || {});
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    const updated = await onSave(unit.id, { tombo: tombo.trim() || null, status, note: note.trim() || null, attributes: attrs });
    setSaving(false);
    if (updated) setEditing(false);
  }

  if (editing) {
    return (
      <tr className="bg-brand-50/60 dark:bg-brand-900/10" data-unit={unit.id}>
        <td className="px-3 py-2 align-top"><input className={CELL_INPUT} aria-label="Tombo ou SN" value={tombo} onChange={(e) => setTombo(e.target.value)} placeholder="Tombo / SN" autoFocus /></td>
        <td className="px-3 py-2 align-top">
          <select className={CELL_INPUT} aria-label="Situação" value={status} onChange={(e) => setStatus(e.target.value)}>
            {Object.entries(UNIT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </td>
        {fields.length > 0 && <td className="hidden px-3 py-2 align-top lg:table-cell"><InventoryAttributesForm fields={fields} values={attrs} onChange={setAttrs} /></td>}
        <td className="hidden px-3 py-2 align-top md:table-cell"><input className={CELL_INPUT} aria-label="Observação" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Observação" /></td>
        <td className="hidden px-3 py-2 sm:table-cell" />
        <td className="px-3 py-2 align-top">
          <div className="flex items-center gap-1">
            <button type="button" onClick={save} disabled={saving} aria-label="Salvar tombo" className="flex h-7 w-7 items-center justify-center rounded bg-brand-600 text-white transition hover:bg-brand-700 disabled:opacity-50">{saving ? <Spinner className="h-3.5 w-3.5 !text-white" /> : <Save size={13} />}</button>
            <button type="button" onClick={() => setEditing(false)} aria-label="Cancelar edição" className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-500 transition hover:bg-slate-50 dark:border-gray-700 dark:hover:bg-gray-800"><X size={13} /></button>
          </div>
        </td>
      </tr>
    );
  }

  const st = UNIT_STATUS[unit.status] ?? UNIT_STATUS.INATIVO;
  return (
    <tr className="group transition hover:bg-slate-50 dark:hover:bg-gray-800/50" data-unit={unit.id}>
      <td className="px-3 py-2.5">
        {unit.tombo
          ? <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-sm text-slate-700 dark:bg-gray-800 dark:text-gray-300">{unit.tombo}</span>
          : <span className="text-xs italic text-slate-400 dark:text-gray-500">Sem tombo</span>}
      </td>
      <td className="px-3 py-2.5"><span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${st.cls}`}>{st.label}</span></td>
      {fields.length > 0 && <td className="hidden max-w-[240px] px-3 py-2.5 lg:table-cell"><InventoryAttributesChips fields={fields} attributes={unit.attributes} /></td>}
      <td className="hidden px-3 py-2.5 text-xs text-slate-500 dark:text-gray-400 md:table-cell">{unit.note || <span className="italic text-slate-300 dark:text-gray-600">—</span>}</td>
      <td className="hidden px-3 py-2.5 text-xs text-slate-400 dark:text-gray-500 sm:table-cell">
        <span className="flex items-center gap-1"><User size={10} /> {unit.createdBy?.name}<span className="ml-1 text-slate-300 dark:text-gray-600">{fmtDate(unit.createdAt)}</span></span>
      </td>
      <td className="px-3 py-2.5">
        <div className="flex items-center gap-1 opacity-0 transition focus-within:opacity-100 group-hover:opacity-100">
          <button type="button" onClick={() => setEditing(true)} aria-label={`Editar ${unit.tombo || "tombo"}`} className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-500 transition hover:bg-slate-50 dark:border-gray-700 dark:hover:bg-gray-800"><Edit2 size={12} /></button>
          <button type="button" onClick={() => onAskDelete(unit)} aria-label={`Remover ${unit.tombo || "tombo"}`} className="flex h-7 w-7 items-center justify-center rounded border border-red-200 text-red-500 transition hover:bg-red-50 dark:border-red-900/50 dark:hover:bg-red-900/20"><Trash2 size={12} /></button>
        </div>
      </td>
    </tr>
  );
}

export default function UnitsCard({ units, fields, counts, onAdd, onSave, onAskDelete }) {
  return (
    <section aria-label="Tombos" className="card overflow-hidden">
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-gray-700/60">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-200"><Hash size={15} className="text-slate-400" /> Tombos / Unidades</h2>
        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-gray-400">
          <span className="font-medium text-emerald-600 dark:text-emerald-400">{counts.disponivel} disponível</span>
          {counts.emUso > 0 && <span className="font-medium text-amber-600 dark:text-amber-400">{counts.emUso} em uso</span>}
          {counts.inativo > 0 && <span>{counts.inativo} inativo</span>}
          <button type="button" onClick={onAdd} className="flex items-center gap-1 font-medium text-brand-600 hover:underline dark:text-brand-400"><Plus size={12} /> Adicionar</button>
        </div>
      </header>

      {units.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
          <Hash size={28} className="text-slate-200 dark:text-gray-700" />
          <p className="text-sm text-slate-400 dark:text-gray-500">Nenhum tombo cadastrado.</p>
          <button type="button" onClick={onAdd} className="flex items-center gap-1 text-sm font-medium text-brand-600 hover:underline"><Plus size={13} /> Adicionar primeiro tombo</button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 dark:border-gray-700/60">
                <th className={TH}>Tombo / SN</th>
                <th className={TH}>Status</th>
                {fields.length > 0 && <th className={`${TH} hidden lg:table-cell`}>Detalhes</th>}
                <th className={`${TH} hidden md:table-cell`}>Observação</th>
                <th className={`${TH} hidden sm:table-cell`}>Cadastrado por</th>
                <th className="w-20" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 dark:divide-gray-700/40">
              {units.map((u) => <UnitRow key={u.id} unit={u} fields={fields} onSave={onSave} onAskDelete={onAskDelete} />)}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
