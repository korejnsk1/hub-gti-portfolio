import { useState } from "react";
import { BulkDialog } from "../selection/BulkUi";
import CreateAssetModal from "./CreateAssetModal";

// "Novo item": se já há uma subcategoria escolhida no catálogo vai direto ao formulário; senão
// pergunta primeiro onde o item entra (departamento > categoria > subcategoria).

export default function NewAssetFlow({ catalog, preselected, onClose, onCreate }) {
  const [deptId, setDeptId] = useState(catalog.departments.length === 1 ? String(catalog.departments[0].id) : "");
  const [catId, setCatId] = useState("");
  const [subId, setSubId] = useState("");
  const [chosen, setChosen] = useState(preselected ?? null);

  if (chosen) return <CreateAssetModal subcategory={chosen} onClose={onClose} onCreate={onCreate} />;

  const cats = catalog.categories.filter((c) => String(c.departmentId) === deptId);
  const subs = catalog.subcategories.filter((s) => String(s.categoryId) === catId);

  return (
    <BulkDialog
      title="Novo item"
      subtitle="Onde ele entra no catálogo?"
      onClose={onClose}
      onConfirm={() => setChosen(subs.find((s) => String(s.id) === subId))}
      confirmLabel="Continuar"
      confirmDisabled={!subId}
    >
      <div className="space-y-3">
        {catalog.departments.length > 1 && (
          <div>
            <label className="field-label">Departamento</label>
            <select className="field-input" value={deptId} onChange={(e) => { setDeptId(e.target.value); setCatId(""); setSubId(""); }}>
              <option value="">Selecione…</option>
              {catalog.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
        )}
        <div>
          <label className="field-label">Categoria</label>
          <select className="field-input" value={catId} disabled={!deptId} onChange={(e) => { setCatId(e.target.value); setSubId(""); }}>
            <option value="">Selecione…</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="field-label">Subcategoria</label>
          <select className="field-input" value={subId} disabled={!catId} onChange={(e) => setSubId(e.target.value)}>
            <option value="">Selecione…</option>
            {subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
      </div>
    </BulkDialog>
  );
}
