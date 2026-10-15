import { useState } from "react";
import { Check } from "lucide-react";
import { Spinner } from "../../components/ui";
import { NUCLEO_OPTIONS, PREFIXO_LABEL } from "./constants";

// Formulário de edição dos dados cadastrais, dentro do painel de detalhes.

function Field({ id, label, children }) {
  return (
    <div>
      <label htmlFor={id} className="field-label text-xs">{label}</label>
      {children}
    </div>
  );
}

function Toggle({ checked, onChange, label }) {
  return (
    <label className="flex cursor-pointer select-none items-center gap-2 text-sm text-slate-700 dark:text-gray-300">
      <input type="checkbox" className="h-4 w-4 rounded accent-brand-600" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export default function UserEditForm({ user, units, departments, onSave, onCancel }) {
  const [f, setF] = useState({
    name: user.name,
    matricula: user.matricula ?? "",
    email: user.email ?? "",
    telefone: user.telefone ?? "",
    prefixo: user.prefixo ?? "",
    unitId: user.unit?.id ?? "",
    departmentId: user.department?.id ?? "",
    isChefe: user.isChefe ?? false,
    isGtiChief: user.isGtiChief ?? false,
    nucleoResponsavel: user.nucleoResponsavel ?? "",
    chiefDeptIds: (user.chiefDepartments ?? []).map((d) => d.id),
  });
  const [saving, setSaving] = useState(false);
  const set = (k) => (v) => setF((p) => ({ ...p, [k]: v }));
  const text = (k) => (e) => set(k)(e.target.value);
  const toggleChiefDept = (id) => set("chiefDeptIds")(f.chiefDeptIds.includes(id) ? f.chiefDeptIds.filter((d) => d !== id) : [...f.chiefDeptIds, id]);

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    await onSave({
      name: f.name.trim(),
      matricula: f.matricula.trim() || null,
      email: f.email.trim() || null,
      telefone: f.telefone.replace(/\D/g, "") || null,
      prefixo: f.prefixo || null,
      unitId: f.unitId || null,
      departmentId: f.departmentId || null,
      isChefe: f.isChefe,
      isGtiChief: f.isGtiChief,
      nucleoResponsavel: f.nucleoResponsavel || null,
      ...(user.role === "CHEFE_SETOR" && { chiefDepartmentIds: f.chiefDeptIds }),
    });
    setSaving(false);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <Field id="uf-name" label="Nome"><input id="uf-name" className="field-input w-full text-sm" value={f.name} onChange={text("name")} /></Field>
      <Field id="uf-mat" label="Matrícula"><input id="uf-mat" className="field-input w-full text-sm" placeholder="—" value={f.matricula} onChange={text("matricula")} /></Field>
      <Field id="uf-pref" label="Vínculo funcional">
        <select id="uf-pref" className="field-input w-full text-sm" value={f.prefixo} onChange={text("prefixo")}>
          <option value="">—</option>
          {Object.entries(PREFIXO_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      <Field id="uf-dept" label="Setor">
        <select id="uf-dept" className="field-input w-full text-sm" value={f.departmentId} onChange={text("departmentId")}>
          <option value="">Sem setor</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </Field>
      {user.role === "CHEFE_SETOR" && (
        <div>
          <span className="field-label text-xs">Setores sob chefia (aprovação)</span>
          <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2 dark:border-gray-700">
            {departments.map((d) => (
              <label key={d.id} className="flex cursor-pointer select-none items-center gap-2 rounded px-1 py-0.5 text-sm text-slate-700 hover:bg-slate-50 dark:text-gray-300 dark:hover:bg-gray-800">
                <input type="checkbox" className="h-3.5 w-3.5 rounded accent-brand-600" checked={f.chiefDeptIds.includes(d.id)} onChange={() => toggleChiefDept(d.id)} />
                {d.name}
              </label>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-slate-400 dark:text-gray-500">Chamados que exigem aprovação nesses setores aparecem para este chefe.</p>
        </div>
      )}
      <Field id="uf-unit" label="Núcleo">
        <select id="uf-unit" className="field-input w-full text-sm" value={f.unitId} onChange={text("unitId")}>
          <option value="">Sem unidade</option>
          {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </Field>
      <Field id="uf-mail" label="E-mail"><input id="uf-mail" type="email" className="field-input w-full text-sm" placeholder="—" value={f.email} onChange={text("email")} /></Field>
      <Field id="uf-tel" label="Telefone"><input id="uf-tel" type="tel" className="field-input w-full text-sm" placeholder="—" value={f.telefone} onChange={text("telefone")} /></Field>
      <Field id="uf-nuc" label="Responsável de núcleo">
        <select id="uf-nuc" className="field-input w-full text-sm" value={f.nucleoResponsavel} onChange={text("nucleoResponsavel")}>
          <option value="">Nenhum</option>
          {NUCLEO_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </Field>
      <Toggle checked={f.isChefe} onChange={set("isChefe")} label="Chefe de Setor" />
      <Toggle checked={f.isGtiChief} onChange={set("isGtiChief")} label="Chefe da GTI" />
      <div className="flex gap-2 pt-1">
        <button type="submit" disabled={saving || !f.name.trim()} className="btn-primary flex items-center gap-1.5 px-4 py-2 text-sm disabled:opacity-50">
          {saving ? <Spinner className="h-3.5 w-3.5" /> : <Check size={13} />} Salvar
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary px-4 py-2 text-sm">Cancelar</button>
      </div>
    </form>
  );
}
