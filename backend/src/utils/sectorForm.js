// Formulário dos módulos de setor: a definição dos campos (montada pelo gestor no construtor) e a
// validação das respostas de quem abre a solicitação. Os campos gerais ficam em Sector.formFields e os
// de cada subcategoria em SectorRequestType.fields, no mesmo formato:
//   { key, label, type, required?, help?, options?, min?, max?, maxFiles?, prefill?, semantic?,
//     highlight?, archived?, showWhen?: { typeIds?: [id], field?: key, values?: [texto] } }

// Anexos: `images` e `documents` aceitam só o seu grupo de extensões (utils/sectorFiles.js); `files`, todas
export const FILE_FIELD_TYPES = ["images", "documents", "files"];
export const FIELD_TYPES = ["text", "textarea", "number", "date", "select", "multiselect", "checkbox", ...FILE_FIELD_TYPES];
export const isFileField = (field) => FILE_FIELD_TYPES.includes(field?.type);
// Campo especial → coluna indexada de SectorRequest (calendário, atrasos, relatórios) e o tipo exigido
export const SEMANTICS = { deliveryDate: "date", eventDate: "date", quantity: "number" };
export const PREFILLS = ["name", "phone", "department", "email"];
export const MAX_FIELDS = 40;
export const MAX_HIGHLIGHTS = 3;

const KEY_RE = /^[a-z][a-zA-Z0-9_]{0,39}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CONDITION_TYPES = ["select", "multiselect", "checkbox"];
const HIGHLIGHT_TYPES = ["text", "number", "date", "select", "multiselect", "checkbox"];

function isValidDate(str) {
  if (!DATE_RE.test(str)) return false;
  const d = new Date(`${str}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === str;
}

// Resposta como texto legível (destaques no painel, CSV, relatórios)
export function answerText(field, value) {
  if (value === undefined || value === null || value === "") return null;
  if (field.type === "checkbox") return value === true ? "Sim" : "Não";
  if (Array.isArray(value)) return value.join(", ");
  if (field.type === "date" && DATE_RE.test(value)) return value.split("-").reverse().join("/");
  return String(value);
}

// A resposta de `dep` está entre `values`? (condição "mostrar se o campo X for ...")
function matches(dep, value, values) {
  if (dep.type === "checkbox") return values.includes(value === true || value === "true" ? "true" : "false");
  if (value === undefined || value === null || value === "") return false;
  if (Array.isArray(value)) return value.some((v) => values.includes(String(v)));
  return values.includes(String(value));
}

// Campos que aparecem para esta subcategoria e estas respostas, na ordem do formulário: os da
// subcategoria primeiro, depois os gerais. Campo condicionado a outro só aparece se o outro estiver
// visível e com um dos valores escolhidos.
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

// Valida as respostas dos campos visíveis e separa o que vira coluna indexada (semantic).
// `fileCounts` = quantos arquivos chegaram por campo; `today` = YYYY-MM-DD no fuso do órgão.
export function validateRequestForm(fields, answers, fileCounts, today) {
  const errors = {};
  const formData = {};
  const columns = { quantity: null, deliveryDate: null, eventDate: null };
  const input = answers && typeof answers === "object" ? answers : {};

  for (const field of fields) {
    if (isFileField(field)) {
      const count = fileCounts?.[field.key] ?? 0;
      if (field.required && count === 0) errors[field.key] = "Anexe ao menos um arquivo";
      if (count > (field.maxFiles ?? 10)) errors[field.key] = `Máximo de ${field.maxFiles ?? 10} arquivos`;
      continue;
    }

    const raw = input[field.key];
    if (field.type === "checkbox") {
      const checked = raw === true || raw === "true";
      if (field.required && !checked) { errors[field.key] = "Marque para continuar"; continue; }
      formData[field.key] = checked;
      continue;
    }

    const value = typeof raw === "string" ? raw.trim() : raw;
    const empty = value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);
    if (empty) {
      if (field.required) errors[field.key] = "Campo obrigatório";
      continue;
    }

    switch (field.type) {
      case "text":
        if (typeof value !== "string" || value.length > 191) { errors[field.key] = "Texto inválido (máx. 191 caracteres)"; continue; }
        formData[field.key] = value;
        break;
      case "textarea":
        if (typeof value !== "string" || value.length > 8000) { errors[field.key] = "Texto muito longo (máx. 8000 caracteres)"; continue; }
        formData[field.key] = value;
        break;
      case "select":
        if (!field.options?.includes(value)) { errors[field.key] = "Opção inválida"; continue; }
        formData[field.key] = value;
        break;
      case "multiselect": {
        const list = Array.isArray(value) ? [...new Set(value.map(String))] : null;
        if (!list || list.some((v) => !field.options?.includes(v))) { errors[field.key] = "Opção inválida"; continue; }
        formData[field.key] = field.options.filter((o) => list.includes(o));
        break;
      }
      case "number": {
        const n = Number(value);
        const min = field.min ?? 0;
        const max = field.max ?? 1_000_000;
        if (!Number.isInteger(n) || n < min || n > max) { errors[field.key] = `Informe um número inteiro entre ${min} e ${max}`; continue; }
        formData[field.key] = n;
        break;
      }
      case "date":
        if (typeof value !== "string" || !isValidDate(value)) { errors[field.key] = "Data inválida"; continue; }
        if (field.semantic && value < today) { errors[field.key] = "A data não pode estar no passado"; continue; }
        formData[field.key] = value;
        break;
      default:
        errors[field.key] = "Tipo de campo desconhecido";
        continue;
    }

    if (field.semantic && field.semantic in columns) columns[field.semantic] = formData[field.key];
  }

  return { errors, formData, columns };
}

// ── Construtor de campos ────────────────────────────────────────────────────────
// Valida e normaliza a lista montada pelo gestor (só as propriedades conhecidas). Campo que já tem
// respostas não muda de tipo e, se for removido, volta como arquivado (as respostas antigas seguem
// legíveis nas solicitações).
//  ctx.previous      = lista salva antes (para tipo e arquivamento)
//  ctx.usage         = { key: nº de solicitações com resposta }
//  ctx.typeIds       = subcategorias válidas para "mostrar só para" (null = não permitido: campos de subcategoria)
//  ctx.reservedKeys  = chaves já usadas na outra lista (gerais × da subcategoria)
//  ctx.takenSemantic = campos especiais já usados na outra lista
//  ctx.allowHighlight
export function validateFormFields(input, ctx = {}) {
  const errors = [];
  const previous = new Map((ctx.previous ?? []).map((f) => [f.key, f]));
  const usage = ctx.usage ?? {};
  if (!Array.isArray(input)) return { errors: ["Lista de campos inválida"], fields: [] };

  const fields = [];
  const keys = new Set();
  const semantics = new Set(ctx.takenSemantic ?? []);
  let highlights = 0;

  for (const [i, raw] of input.entries()) {
    const label = String(raw?.label ?? "").trim();
    const where = label ? `"${label}"` : `Campo ${i + 1}`;
    const key = String(raw?.key ?? "");
    if (!label || label.length > 80) { errors.push(`${where}: informe um nome de até 80 caracteres`); continue; }
    if (!KEY_RE.test(key)) { errors.push(`${where}: identificador inválido`); continue; }
    if (keys.has(key) || ctx.reservedKeys?.has(key)) { errors.push(`${where}: identificador repetido`); continue; }
    keys.add(key);

    const type = String(raw.type ?? "");
    if (!FIELD_TYPES.includes(type)) { errors.push(`${where}: tipo de campo inválido`); continue; }
    const before = previous.get(key);
    if (before && before.type !== type && (usage[key] ?? 0) > 0) {
      errors.push(`${where}: já tem respostas, então o tipo não pode mudar (crie um campo novo)`);
      continue;
    }

    const f = { key, label, type };
    if (raw.required === true) f.required = true;
    const help = String(raw.help ?? "").trim();
    if (help) {
      if (help.length > 300) { errors.push(`${where}: a ajuda passa de 300 caracteres`); continue; }
      f.help = help;
    }
    if (raw.archived === true) f.archived = true;

    if (type === "select" || type === "multiselect") {
      const options = Array.isArray(raw.options) ? [...new Set(raw.options.map((o) => String(o).trim()).filter(Boolean))] : [];
      if (options.length === 0) { errors.push(`${where}: adicione ao menos uma opção`); continue; }
      if (options.length > 50 || options.some((o) => o.length > 80)) { errors.push(`${where}: até 50 opções de até 80 caracteres`); continue; }
      f.options = options;
    }
    if (type === "number") {
      const min = raw.min === "" || raw.min == null ? null : Number(raw.min);
      const max = raw.max === "" || raw.max == null ? null : Number(raw.max);
      if ((min !== null && !Number.isInteger(min)) || (max !== null && !Number.isInteger(max)) || (min !== null && max !== null && min > max)) {
        errors.push(`${where}: mínimo e máximo devem ser inteiros (mínimo ≤ máximo)`);
        continue;
      }
      if (min !== null) f.min = min;
      if (max !== null) f.max = max;
    }
    if (FILE_FIELD_TYPES.includes(type)) {
      const maxFiles = raw.maxFiles == null || raw.maxFiles === "" ? 10 : Number(raw.maxFiles);
      if (!Number.isInteger(maxFiles) || maxFiles < 1 || maxFiles > 10) { errors.push(`${where}: de 1 a 10 arquivos`); continue; }
      f.maxFiles = maxFiles;
    }
    if (raw.prefill) {
      if (!["text", "textarea"].includes(type) || !PREFILLS.includes(raw.prefill)) { errors.push(`${where}: preenchimento automático inválido`); continue; }
      f.prefill = raw.prefill;
    }
    if (raw.semantic) {
      if (SEMANTICS[raw.semantic] !== type) { errors.push(`${where}: este campo especial exige outro tipo de campo`); continue; }
      if (!f.archived) {
        if (semantics.has(raw.semantic)) { errors.push(`${where}: já existe outro campo marcado como este campo especial`); continue; }
        semantics.add(raw.semantic);
      }
      f.semantic = raw.semantic;
    }
    if (raw.highlight === true && !f.archived) {
      if (!ctx.allowHighlight || !HIGHLIGHT_TYPES.includes(type)) { errors.push(`${where}: este campo não pode ser destacado no painel`); continue; }
      if (++highlights > MAX_HIGHLIGHTS) { errors.push(`Destaque no painel no máximo ${MAX_HIGHLIGHTS} campos`); continue; }
      f.highlight = true;
    }

    const sw = raw.showWhen;
    if (sw && (sw.typeIds?.length || sw.field)) {
      const showWhen = {};
      if (sw.typeIds?.length) {
        const ids = [...new Set(sw.typeIds.map(Number))];
        if (!ctx.typeIds || ids.some((id) => !ctx.typeIds.has(id))) { errors.push(`${where}: subcategoria inválida na condição`); continue; }
        showWhen.typeIds = ids;
      }
      if (sw.field) {
        const dep = fields.find((x) => x.key === sw.field && !x.archived);
        if (!dep || !CONDITION_TYPES.includes(dep.type)) { errors.push(`${where}: a condição precisa de um campo de escolha ou caixa de seleção que venha antes`); continue; }
        const allowed = dep.type === "checkbox" ? ["true", "false"] : dep.options;
        const values = Array.isArray(sw.values) ? [...new Set(sw.values.map(String))] : [];
        if (values.length === 0 || values.some((v) => !allowed.includes(v))) { errors.push(`${where}: escolha a(s) resposta(s) que mostram o campo`); continue; }
        showWhen.field = dep.key;
        showWhen.values = values;
      }
      f.showWhen = showWhen;
    }

    fields.push(f);
  }

  if (fields.filter((f) => !f.archived).length > MAX_FIELDS) errors.push(`No máximo ${MAX_FIELDS} campos`);

  // Removido mas com respostas: volta arquivado, no fim da lista
  const archivedNow = [];
  for (const [key, old] of previous) {
    if (!keys.has(key) && (usage[key] ?? 0) > 0) {
      fields.push({ ...old, archived: true, highlight: undefined, semantic: undefined });
      archivedNow.push(old.label);
    }
  }
  return { errors, fields: fields.map((f) => JSON.parse(JSON.stringify(f))), archived: archivedNow };
}
