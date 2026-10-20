// Formulário dos módulos (espelho de backend/src/utils/sectorForm.js): tipos de campo, visibilidade
// condicional e leitura das respostas. Quem manda é o servidor — aqui é só para a tela responder na hora.

export const FIELD_TYPES = [
  { key: "text", label: "Texto curto" },
  { key: "textarea", label: "Texto longo" },
  { key: "number", label: "Número" },
  { key: "date", label: "Data" },
  { key: "select", label: "Lista (uma opção)" },
  { key: "multiselect", label: "Múltipla escolha" },
  { key: "checkbox", label: "Caixa de seleção (sim/não)" },
  { key: "images", label: "Imagens" },
  { key: "documents", label: "Documentos" },
  { key: "files", label: "Arquivos (todos)" },
];
export const fieldTypeLabel = (type) => FIELD_TYPES.find((t) => t.key === type)?.label ?? type;

// Campos de anexo: extensões aceitas por tipo (espelho de FILE_FIELD_EXTS em backend/src/utils/sectorFiles.js)
const IMAGE_EXTS = ["jpg", "jpeg", "png", "gif", "webp"];
const DOCUMENT_EXTS = ["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "odt", "ods", "odp"];
const ALL_EXTS = [...IMAGE_EXTS, ...DOCUMENT_EXTS, "svg", "zip", "rar", "psd", "ai", "eps", "cdr", "mp4"];
export const FILE_FIELDS = {
  images: { exts: IMAGE_EXTS, add: "Adicionar imagem", hint: "Aceita imagens: JPG, PNG, GIF ou WEBP" },
  documents: { exts: DOCUMENT_EXTS, add: "Adicionar documento", hint: "Aceita documentos: PDF, Word, Excel, PowerPoint, TXT ou OpenDocument" },
  files: { exts: ALL_EXTS, add: "Adicionar arquivo", hint: "Aceita imagens, documentos, ZIP/RAR, arquivos de design (PSD, AI, EPS, CDR, SVG) e MP4" },
};
export const isFileField = (field) => Object.prototype.hasOwnProperty.call(FILE_FIELDS, field?.type ?? "");
export const fileAccept = (type) => FILE_FIELDS[type].exts.map((e) => `.${e}`).join(",");
export function fileAccepted(type, name) {
  const ext = String(name).split(".").pop().toLowerCase();
  return String(name).includes(".") && FILE_FIELDS[type].exts.includes(ext);
}

// Campo especial → tipo exigido e o que ele alimenta
export const SEMANTICS = [
  { key: "deliveryDate", type: "date", label: "Prazo", help: "Vira o prazo da solicitação: atrasos, \"vencem em 7 dias\", calendário e relatórios." },
  { key: "eventDate", type: "date", label: "Data do evento", help: "Aparece no calendário da equipe." },
  { key: "quantity", type: "number", label: "Quantidade", help: "Somada nos relatórios." },
];

export const PREFILLS = [
  { key: "name", label: "Nome de quem pede" },
  { key: "phone", label: "Telefone de quem pede" },
  { key: "department", label: "Setor de quem pede" },
  { key: "email", label: "E-mail de quem pede" },
];

export const CONDITION_TYPES = ["select", "multiselect", "checkbox"];
export const HIGHLIGHT_TYPES = ["text", "number", "date", "select", "multiselect", "checkbox"];
export const MAX_HIGHLIGHTS = 3;

// Valores possíveis de um campo usado como condição ("mostrar se ... for")
export const conditionValues = (field) => (field.type === "checkbox"
  ? [{ value: "true", label: "Marcado" }, { value: "false", label: "Desmarcado" }]
  : (field.options ?? []).map((o) => ({ value: o, label: o })));

function matches(dep, value, values) {
  if (dep.type === "checkbox") return values.includes(value === true || value === "true" ? "true" : "false");
  if (value === undefined || value === null || value === "") return false;
  if (Array.isArray(value)) return value.some((v) => values.includes(String(v)));
  return values.includes(String(value));
}

// Campos que aparecem para esta subcategoria e estas respostas: os da subcategoria, depois os gerais
export function visibleFields(generalFields, type, answers) {
  const shown = new Map();
  for (const f of [...(type?.fields ?? []), ...(generalFields ?? [])]) {
    if (f.archived) continue;
    const typeIds = f.showWhen?.typeIds;
    if (typeIds?.length && !typeIds.includes(type?.id)) continue;
    if (f.showWhen?.field) {
      const dep = shown.get(f.showWhen.field);
      if (!dep || !matches(dep, answers?.[dep.key], f.showWhen.values ?? [])) continue;
    }
    shown.set(f.key, f);
  }
  return [...shown.values()];
}

export function answerText(field, value) {
  if (value === undefined || value === null || value === "") return null;
  if (field?.type === "checkbox") return value === true ? "Sim" : "Não";
  if (Array.isArray(value)) return value.join(", ");
  if (field?.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split("-").reverse().join("/");
  return String(value);
}

// Campo especial do módulo (Prazo, Data do evento, Quantidade): o campo geral ou de alguma subcategoria
// marcado com ele. O rótulo vem do próprio campo; sem campo, a tela esconde o que depende dele.
export function semanticField(config, key) {
  const all = [...(config?.formFields ?? []), ...(config?.types ?? []).flatMap((t) => t.fields ?? [])];
  return all.find((f) => f.semantic === key && !f.archived) ?? null;
}
export const semanticLabel = (config, key, fallback) => semanticField(config, key)?.label ?? fallback;

// Resumo de uma solicitação nas listas: as respostas dos campos destacados no painel
export const requestSummary = (r) => (r.highlights ?? []).map((h) => h.value).filter(Boolean).join(" · ");

// Identificador de um campo novo, a partir do nome ("Número do contrato" → numeroDoContrato)
export function fieldKey(label, taken) {
  const words = String(label || "campo").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  let base = words.map((w, i) => (i === 0 ? w : w[0].toUpperCase() + w.slice(1))).join("").slice(0, 36) || "campo";
  if (!/^[a-z]/.test(base)) base = `c${base}`;
  let key = base;
  let n = 2;
  while (taken.has(key)) key = `${base}${n++}`;
  return key;
}
