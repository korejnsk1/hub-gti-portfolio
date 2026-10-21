// Regras do fluxo de status (espelho de backend/src/utils/sectorFlow.js e de allowedEdges no
// sectorController): a tela avisa os problemas enquanto se edita e a prévia simula quem move o quê.
// Quem manda é o servidor; flowRules.test.js confere que as duas versões dão o mesmo resultado.

const KEY_RE = /^[A-Z][A-Z0-9_]{1,39}$/;
const WHO = ["staff", "requester", "both"];
export const MAX_STATUSES = 20;
export const MAX_EDGES = 12;

export const statusByKey = (statuses, key) => statuses.find((s) => s.key === key) ?? null;
export const initialStatus = (statuses) => statuses.find((s) => s.initial) ?? statuses[0] ?? null;

// Mesma ordem e texto das mensagens do servidor; devolve só a lista de problemas
export function flowProblems(input) {
  const errors = [];
  if (!Array.isArray(input) || input.length === 0) return ["Informe ao menos um status"];
  if (input.length > MAX_STATUSES) return [`No máximo ${MAX_STATUSES} status`];

  const keys = new Set();
  const flow = [];
  for (const [i, raw] of input.entries()) {
    const label = String(raw?.label ?? "").trim();
    const key = String(raw?.key ?? "").trim();
    if (!label || label.length > 40) { errors.push(`Status ${i + 1}: informe um nome de até 40 caracteres`); continue; }
    if (!KEY_RE.test(key)) { errors.push(`"${label}": identificador inválido`); continue; }
    if (keys.has(key)) { errors.push(`"${label}": identificador repetido`); continue; }
    keys.add(key);
    const final = !!raw.final;
    flow.push({ key, label, initial: !!raw.initial && !final, final, done: final && !!raw.done, next: Array.isArray(raw.next) ? raw.next.slice(0, MAX_EDGES) : [] });
  }
  if (errors.length) return errors;

  for (const s of flow) {
    const edges = [];
    const seen = new Set();
    for (const e of s.next) {
      const to = String(e?.to ?? "");
      if (!keys.has(to)) { errors.push(`"${s.label}": transição para um status que não existe`); continue; }
      if (to === s.key) { errors.push(`"${s.label}": uma transição não pode voltar para o mesmo status`); continue; }
      if (seen.has(to)) { errors.push(`"${s.label}": transição repetida para "${flow.find((x) => x.key === to).label}"`); continue; }
      seen.add(to);
      edges.push({ to, by: WHO.includes(e.by) ? e.by : "staff" });
    }
    s.next = edges;
  }
  if (errors.length) return errors;

  const initials = flow.filter((s) => s.initial);
  if (initials.length !== 1) errors.push("Defina exatamente um status inicial (onde os pedidos entram)");
  if (!flow.some((s) => s.final && s.done)) errors.push("Defina ao menos um status final de conclusão (pedido atendido)");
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
  return errors;
}

// Transições que `viewer` ("staff" | "requester") vê numa solicitação. Com aprovação pendente a equipe
// não move e quem pediu só encerra sem entrega (cancelar); reprovada não sai do lugar.
export function availableEdges(statuses, request, viewer) {
  if (request.approvalStatus === "REJECTED") return [];
  const from = statusByKey(statuses, request.status);
  if (!from) return [];
  const pending = request.approvalStatus === "PENDING";
  const closesWithoutDelivery = (e) => { const s = statusByKey(statuses, e.to); return !!s?.final && !s.done; };
  return (from.next ?? [])
    .filter((e) => statusByKey(statuses, e.to))
    .filter((e) => e.by === viewer || e.by === "both")
    .filter((e) => !pending || (viewer === "requester" && closesWithoutDelivery(e)))
    .map((e) => {
      const target = statusByKey(statuses, e.to);
      return {
        to: e.to, label: String(e.label ?? "").trim() || target.label, requiresNote: !!e.requiresNote, danger: !!e.danger,
        final: !!target.final, done: !!target.done,
      };
    });
}
