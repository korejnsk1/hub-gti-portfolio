// Regras puras dos módulos de setor: fluxo de status e validação do formulário de abertura.
// Tudo é guiado pelos JSON de Sector.statuses / Sector.formFields — nenhuma regra de um setor
// específico mora aqui.

export const statusByKey = (statuses, key) => statuses.find((s) => s.key === key) ?? null;
export const initialStatus = (statuses) => statuses.find((s) => s.initial) ?? statuses[0];
export const isFinalStatus = (statuses, key) => !!statusByKey(statuses, key)?.final;

// viewer: "staff" (equipe do setor) ou "requester" (quem abriu a solicitação)
export function availableTransitions(statuses, fromKey, viewer) {
  const from = statusByKey(statuses, fromKey);
  if (!from) return [];
  return (from.next ?? []).filter((e) => e.by === viewer || e.by === "both");
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(str) {
  if (!DATE_RE.test(str)) return false;
  const d = new Date(`${str}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === str;
}

// O campo aparece para este item do catálogo? (showWhen / onlyIfType)
export function fieldApplies(field, type) {
  if (field.showWhen?.typeName && field.showWhen.typeName !== type?.name) return false;
  if (field.onlyIfType && !type?.[field.onlyIfType]) return false;
  return true;
}

// Valida as respostas e separa o que vira coluna indexada (semantic). Retorna { errors, formData, columns }.
// `fileCounts` = quantos arquivos chegaram por campo; `today` = YYYY-MM-DD no fuso do órgão.
export function validateRequestForm(formFields, type, answers, fileCounts, today) {
  const errors = {};
  const formData = {};
  const columns = { quantity: null, deliveryDate: null, eventDate: null };
  const input = answers && typeof answers === "object" ? answers : {};

  for (const field of formFields) {
    if (!fieldApplies(field, type)) continue;

    if (field.type === "files") {
      const count = fileCounts?.[field.key] ?? 0;
      if (field.required && count === 0) errors[field.key] = "Anexe ao menos um arquivo";
      if (count > (field.maxFiles ?? 10)) errors[field.key] = `Máximo de ${field.maxFiles ?? 10} arquivos`;
      continue;
    }

    const raw = input[field.key];
    const value = typeof raw === "string" ? raw.trim() : raw;
    const empty = value === undefined || value === null || value === "";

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
      case "number": {
        const n = Number(value);
        if (!Number.isInteger(n) || n < (field.min ?? 0) || n > 1_000_000) { errors[field.key] = "Número inválido"; continue; }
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

    if (field.semantic === "quantity") columns.quantity = formData[field.key];
    if (field.semantic === "deliveryDate") columns.deliveryDate = formData[field.key];
    if (field.semantic === "eventDate") columns.eventDate = formData[field.key];
  }

  return { errors, formData, columns };
}

// ── Fluxo editável ──────────────────────────────────────────────────────────────
// A equipe do setor monta o próprio fluxo (status e transições). Aqui ele é validado e normalizado
// (só as propriedades conhecidas), para um fluxo quebrado nunca chegar ao banco.

const KEY_RE = /^[A-Z][A-Z0-9_]{1,39}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const WHO = ["staff", "requester", "both"];
export const MAX_STATUSES = 20;
export const MAX_EDGES = 12;

// Retorna { errors: string[], flow } — `flow` só vale quando `errors` está vazio
export function validateFlow(input) {
  const errors = [];
  if (!Array.isArray(input) || input.length === 0) return { errors: ["Informe ao menos um status"], flow: [] };
  if (input.length > MAX_STATUSES) return { errors: [`No máximo ${MAX_STATUSES} status`], flow: [] };

  const keys = new Set();
  const flow = [];
  for (const [i, raw] of input.entries()) {
    const where = `Status ${i + 1}`;
    const label = String(raw?.label ?? "").trim();
    const key = String(raw?.key ?? "").trim();
    if (!label || label.length > 40) { errors.push(`${where}: informe um nome de até 40 caracteres`); continue; }
    if (!KEY_RE.test(key)) { errors.push(`"${label}": identificador inválido`); continue; }
    if (keys.has(key)) { errors.push(`"${label}": identificador repetido`); continue; }
    keys.add(key);
    const color = COLOR_RE.test(String(raw.color ?? "")) ? raw.color : "#64748b";
    const final = !!raw.final;
    const notice = String(raw.requesterNotice ?? "").trim().slice(0, 400);
    flow.push({
      key, label, color,
      ...(raw.initial && !final ? { initial: true } : {}),
      ...(final ? { final: true } : {}),
      ...(final && raw.done ? { done: true } : {}),
      ...(notice ? { requesterNotice: notice } : {}),
      next: Array.isArray(raw.next) ? raw.next.slice(0, MAX_EDGES) : [],
    });
  }
  if (errors.length) return { errors, flow: [] };

  for (const s of flow) {
    const edges = [];
    const seen = new Set();
    for (const e of s.next) {
      const to = String(e?.to ?? "");
      if (!keys.has(to)) { errors.push(`"${s.label}": transição para um status que não existe`); continue; }
      if (to === s.key) { errors.push(`"${s.label}": uma transição não pode voltar para o mesmo status`); continue; }
      if (seen.has(to)) { errors.push(`"${s.label}": transição repetida para "${flow.find((x) => x.key === to).label}"`); continue; }
      seen.add(to);
      const by = WHO.includes(e.by) ? e.by : "staff";
      const label = String(e.label ?? "").trim().slice(0, 40);
      edges.push({ to, by, ...(label ? { label } : {}), ...(e.requiresNote ? { requiresNote: true } : {}), ...(e.danger ? { danger: true } : {}) });
    }
    s.next = edges;
  }
  if (errors.length) return { errors, flow: [] };

  const initials = flow.filter((s) => s.initial);
  if (initials.length !== 1) errors.push("Defina exatamente um status inicial (onde os pedidos entram)");
  if (!flow.some((s) => s.final && s.done)) errors.push("Defina ao menos um status final de entrega (pedido entregue)");
  for (const s of flow) {
    if (!s.final && s.next.length === 0) errors.push(`"${s.label}" não tem para onde seguir: adicione uma transição ou marque-o como final`);
  }

  if (initials.length === 1) {
    const reach = new Set([initials[0].key]);
    const queue = [initials[0].key];
    while (queue.length) {
      const curKey = queue.shift();
      const cur = flow.find((s) => s.key === curKey);
      for (const e of cur.next) if (!reach.has(e.to)) { reach.add(e.to); queue.push(e.to); }
    }
    for (const s of flow) if (!reach.has(s.key)) errors.push(`"${s.label}" não é alcançável a partir do status inicial`);
  }
  return { errors, flow };
}
