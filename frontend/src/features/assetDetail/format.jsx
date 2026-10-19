export function fmtDate(d) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function fmtAttrValue(field, val) {
  if (val === undefined || val === null || val === "") return null;
  if (field.type === "checkbox") return val ? "Sim" : "Não";
  if (field.type === "multiselect") return Array.isArray(val) ? val.join(", ") : val;
  if (field.type === "image") return null; // renderizado à parte
  return String(val);
}

// Rótulo pequeno + valor; "—" quando vazio
export function InfoRow({ label, value }) {
  return (
    <div>
      <div className="mb-0.5 text-xs text-slate-400 dark:text-gray-500">{label}</div>
      <div className="text-sm text-slate-800 dark:text-gray-100">{value || "—"}</div>
    </div>
  );
}

export function InputField({ label, value, onChange, required, placeholder }) {
  return (
    <div>
      <label className="field-label">{label}{required && " *"}</label>
      <input type="text" value={value ?? ""} onChange={(e) => onChange(e.target.value)} required={required} placeholder={placeholder} className="field-input text-sm" />
    </div>
  );
}
