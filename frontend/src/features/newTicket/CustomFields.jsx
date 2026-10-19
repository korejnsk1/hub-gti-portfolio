import InventoryItemPicker from "./InventoryItemPicker";

// Campos personalizados da subcategoria (formType "custom"): texto, número, seleção, parágrafo ou
// itens do estoque. Os valores ficam em extraFields com a chave "custom_<campo>".

export default function CustomFields({ fields, extraFields, setExtraFields }) {
  if (fields.length === 0) return null;
  return (
    <div className="space-y-3">
      {fields.map((field) => {
        const key = `custom_${field.key}`;
        const val = extraFields[key] || "";
        const set = (v) => setExtraFields((prev) => ({ ...prev, [key]: v }));
        return (
          <div key={field.key}>
            <label className="field-label">{field.label} {field.required && <span className="text-red-500">*</span>}</label>
            {field.type === "inventory_item" ? (
              <InventoryItemPicker allowedItems={field.inventoryItems} value={extraFields[key]} onChange={set} />
            ) : field.type === "select" ? (
              <select className="field-input" value={val} onChange={(e) => set(e.target.value)}>
                <option value="">Selecione...</option>
                {(field.options || []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
              </select>
            ) : field.type === "textarea" ? (
              <textarea rows={3} className="field-input resize-none" placeholder={`${field.label}...`} value={val} onChange={(e) => set(e.target.value)} />
            ) : (
              <input type={field.type === "number" ? "number" : "text"} className="field-input" placeholder={field.type === "number" ? "Ex: 123" : `${field.label}...`} value={val} onChange={(e) => set(e.target.value)} />
            )}
          </div>
        );
      })}
    </div>
  );
}
