// Cartões fictícios da prévia do fluxo. Tudo vem da configuração do módulo: subcategorias (nome e foto),
// campos destacados (com valores tirados das próprias opções), tags e os recursos que o módulo usa de
// fato — prazo, SLA e aprovação só aparecem se existirem. Nada disso vai para o servidor: os IDs são
// negativos para nunca se confundirem com solicitações reais.

import { answerText, semanticField } from "../formUtils";
import { initialStatus, statusByKey } from "./flowRules";

const PEOPLE = ["Ana Souza", "Carlos Lima", "Joana Prado", "Marcos Reis", "Paula Nunes", "Rafael Costa", "Beatriz Alves", "Diego Martins"];
const TEAM = ["Fernanda Rocha", "Gustavo Pires", "Helena Dias"];
export const MAX_MOCKS = 40;

const pad = (n, size) => String(n).padStart(size, "0");
const ymd = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1, 2)}${pad(d.getDate(), 2)}`;
const isoDay = (offset, now) => {
  const d = new Date(now + offset * 86400000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)}`;
};

// Valor de exemplo de um campo destacado, como texto (o mesmo que o servidor manda em `highlights`)
function sampleValue(field, n, now) {
  const options = field.options ?? [];
  switch (field.type) {
    case "select":
    case "multiselect":
      return options.length ? options[n % options.length] : null;
    case "checkbox":
      return answerText(field, n % 2 === 0);
    case "number":
      return String(Math.max(field.min ?? 1, 1) + (n % 5) * 10);
    case "date":
      return answerText(field, isoDay(3 + n, now));
    default:
      return `${field.label} ${n + 1}`;
  }
}

// Recursos do módulo que mudam o cartão
export function mockContext(config) {
  const types = (config?.types ?? []).filter((t) => t.active !== false);
  return {
    prefix: config?.prefix || String(config?.code ?? "EX").slice(0, 3).toUpperCase(),
    types: types.length ? types : [{ id: 0, name: "Item de exemplo", photo: null, priority: "MEDIUM" }],
    highlights: (config?.formFields ?? []).filter((f) => f.highlight && !f.archived),
    hasDeadline: !!semanticField(config, "deliveryDate"),
    tags: (config?.tags ?? []).filter((t) => t.active !== false),
  };
}

// Um cartão de exemplo. `n` = posição (dá variedade aos valores) e `id` < 0.
export function makeMockCard(ctx, statuses, { id, n, statusKey, typeId, now = Date.now() }) {
  const type = ctx.types.find((t) => t.id === typeId) ?? ctx.types[n % ctx.types.length];
  const status = statusByKey(statuses, statusKey) ?? initialStatus(statuses);
  const atStart = !!status?.initial;
  const seq = Math.abs(id);
  const card = {
    id, mock: true,
    number: `${ctx.prefix}-${ymd(new Date(now))}-${pad(seq, 4)}`,
    status: status?.key ?? null,
    typeId: type.id, typeName: type.name, typePhoto: type.photo ?? null,
    requesterName: PEOPLE[n % PEOPLE.length],
    highlights: ctx.highlights.map((f) => ({ key: f.key, label: f.label, value: sampleValue(f, n, now) })),
    priority: n % 7 === 3 ? "URGENT" : n % 5 === 2 ? "HIGH" : type.priority ?? "MEDIUM",
    approvalStatus: type.requiresApproval && atStart && n % 2 === 0 ? "PENDING" : type.requiresApproval ? "APPROVED" : "NOT_REQUIRED",
    // um atrasado, um perto de vencer e os demais com folga
    deliveryDate: ctx.hasDeadline ? isoDay([-1, 1, 6, 12][n % 4], now) : null,
    dueAt: type.slaHours ? new Date(now + (n % 3 === 0 ? -2 : type.slaHours) * 3600000).toISOString() : null,
    tags: ctx.tags.length && n % 3 !== 1 ? ctx.tags.slice(n % ctx.tags.length, (n % ctx.tags.length) + 1 + (n % 2)) : [],
    openFlags: n % 4 === 1 ? 1 : 0,
    assignedTo: atStart ? null : { id: -(1 + (n % TEAM.length)), name: TEAM[n % TEAM.length] },
    createdAt: new Date(now - (n + 1) * 3600000).toISOString(),
    completedAt: status?.final ? new Date(now).toISOString() : null,
    history: [],
  };
  return card;
}

// Conjunto inicial: dois no status inicial, um em cada status em andamento, um em cada entrega e um em
// cada encerramento (esses vão para o histórico, como no painel)
export function buildMockCards(config, statuses, now = Date.now()) {
  if (!statuses?.length) return [];
  const ctx = mockContext(config);
  const plan = [];
  const first = initialStatus(statuses);
  plan.push(first.key, first.key);
  for (const s of statuses) if (s.key !== first.key) plan.push(s.key);
  return plan.slice(0, MAX_MOCKS).map((statusKey, i) => makeMockCard(ctx, statuses, { id: -(i + 1), n: i, statusKey, now }));
}

export const nextMockId = (cards) => Math.min(0, ...cards.map((c) => c.id)) - 1;

// O rascunho mudou: cartão em status que deixou de existir volta para o inicial; a data de conclusão
// acompanha o tipo do status (as colunas de entrega só mostram as concluídas há pouco)
export function reconcileMocks(cards, statuses, now = Date.now()) {
  if (!statuses?.length) return cards.map((c) => (c.status === null ? c : { ...c, status: null }));
  const fallback = initialStatus(statuses);
  let changed = false;
  const out = cards.map((c) => {
    const status = statusByKey(statuses, c.status) ?? fallback;
    const completedAt = status.final ? c.completedAt ?? new Date(now).toISOString() : null;
    if (status.key === c.status && completedAt === c.completedAt) return c;
    changed = true;
    return { ...c, status: status.key, completedAt };
  });
  return changed ? out : cards;
}

// Aplica uma transição simulada (o cartão ganha a linha no histórico da simulação)
export function applyMockTransition(card, edge, statuses, { viewer, note = "", now = Date.now() }) {
  const target = statusByKey(statuses, edge.to);
  if (!target) return card;
  const from = statusByKey(statuses, card.status);
  const entry = { from: from?.label ?? card.status, to: target.label, by: viewer, note, at: new Date(now).toISOString() };
  return {
    ...card,
    status: target.key,
    // quem pediu cancelou antes da decisão: a aprovação deixa de valer
    approvalStatus: card.approvalStatus === "PENDING" && target.final ? "CANCELED" : card.approvalStatus,
    completedAt: target.final ? new Date(now).toISOString() : null,
    assignedTo: card.assignedTo ?? (viewer === "staff" && !target.final ? { id: -1, name: TEAM[0] } : null),
    history: [entry, ...card.history].slice(0, 20),
  };
}

// Decisão simulada do aprovador: aprovada segue o fluxo; reprovada vai para o primeiro encerramento sem entrega
export function applyMockApproval(card, approved, statuses, now = Date.now()) {
  if (card.approvalStatus !== "PENDING") return card;
  const entry = { from: null, to: approved ? "Aprovada" : "Reprovada", by: "approver", note: "", at: new Date(now).toISOString() };
  if (approved) return { ...card, approvalStatus: "APPROVED", history: [entry, ...card.history].slice(0, 20) };
  const closing = statuses.find((s) => s.final && !s.done);
  return {
    ...card,
    approvalStatus: "REJECTED",
    status: closing?.key ?? card.status,
    completedAt: closing ? new Date(now).toISOString() : card.completedAt,
    history: [entry, ...card.history].slice(0, 20),
  };
}
