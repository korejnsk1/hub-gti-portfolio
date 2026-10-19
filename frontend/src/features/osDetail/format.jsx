import { Linkify } from "../../components/ui";

export function fmtDate(d) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

export function fmtFieldValue(field, raw) {
  if (field.type === "multiselect") {
    return Array.isArray(raw) && raw.length > 0 ? raw.join(", ") : "—";
  }
  if (field.type === "image") {
    if (Array.isArray(raw)) return raw.length > 0 ? `${raw.length} ${raw.length === 1 ? "imagem anexada" : "imagens anexadas"}` : "—";
    return raw ? "Imagem anexada" : "—";
  }
  if (raw === undefined || raw === null || raw === "") return "—";
  if (field.type === "checkbox") return raw ? "Sim" : "Não";
  if (field.type === "date" && raw)
    return new Date(raw + "T00:00:00").toLocaleDateString("pt-BR");
  if (field.type === "datetime" && raw)
    return new Date(raw).toLocaleString("pt-BR");
  return String(raw);
}

// Rótulo pequeno + valor (texto com links clicáveis); "—" quando vazio
export function InfoRow({ label, value }) {
  return (
    <div className="min-w-0">
      <div className="mb-0.5 text-xs text-slate-400 dark:text-gray-500">{label}</div>
      <div className="whitespace-pre-wrap break-words text-sm text-slate-800 [overflow-wrap:anywhere] dark:text-gray-100">{value ? <Linkify text={value} /> : "—"}</div>
    </div>
  );
}
