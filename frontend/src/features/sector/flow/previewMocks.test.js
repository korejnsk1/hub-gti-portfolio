import { describe, expect, it } from "vitest";
import ascom from "../../../../../backend/src/sectors/ascom.js";
import { applyMockApproval, applyMockTransition, buildMockCards, makeMockCard, mockContext, nextMockId, reconcileMocks } from "./previewMocks";

const NOW = new Date("2026-10-20T15:00:00Z").getTime();
const clone = (v) => JSON.parse(JSON.stringify(v));
const statuses = clone(ascom.statuses);

const plain = {
  code: "JURIDICO", prefix: "JUR", statuses,
  formFields: [{ key: "descricao", label: "Descrição", type: "textarea" }],
  types: [{ id: 1, name: "Parecer", photo: null, priority: "MEDIUM", slaHours: null, requiresApproval: false, active: true }],
  tags: [],
};
const rich = {
  ...plain,
  formFields: [
    { key: "unidade", label: "Unidade", type: "select", options: ["Sede", "Anexo"], highlight: true },
    { key: "antigo", label: "Antigo", type: "text", highlight: true, archived: true },
    { key: "prazo", label: "Prazo", type: "date", semantic: "deliveryDate" },
  ],
  types: [
    { id: 1, name: "Banner", photo: "/foto.jpg", priority: "HIGH", slaHours: 48, requiresApproval: true, active: true },
    { id: 2, name: "Inativo", photo: null, priority: "LOW", active: false },
  ],
  tags: [{ id: 7, label: "Urgente", color: "#dc2626", active: true }],
};

describe("cartões de exemplo", () => {
  it("dois no status inicial e um em cada um dos outros, com IDs negativos únicos", () => {
    const cards = buildMockCards(plain, statuses, NOW);
    expect(cards).toHaveLength(statuses.length + 1);
    const initial = statuses.find((s) => s.initial).key;
    expect(cards.filter((c) => c.status === initial)).toHaveLength(2);
    for (const s of statuses.filter((x) => !x.initial)) expect(cards.some((c) => c.status === s.key)).toBe(true);
    const ids = cards.map((c) => c.id);
    expect(ids.every((id) => id < 0)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    expect(cards[0].number).toBe("JUR-20261020-0001");
  });

  it("só mostra prazo, SLA, aprovação e tags se o módulo usa", () => {
    const cards = buildMockCards(plain, statuses, NOW);
    expect(cards.every((c) => c.deliveryDate === null && c.dueAt === null && c.tags.length === 0)).toBe(true);
    expect(cards.every((c) => c.approvalStatus === "NOT_REQUIRED" && c.highlights.length === 0)).toBe(true);

    const withAll = buildMockCards(rich, statuses, NOW);
    expect(withAll.every((c) => c.typeName === "Banner")).toBe(true);
    expect(withAll.every((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.deliveryDate) && c.dueAt)).toBe(true);
    expect(withAll.some((c) => c.approvalStatus === "PENDING")).toBe(true);
    expect(withAll.filter((c) => c.approvalStatus === "PENDING").every((c) => c.status === "SOLICITADO")).toBe(true);
    expect(withAll.some((c) => c.tags.length > 0)).toBe(true);
    // destaque arquivado fica de fora; o valor sai das opções do campo
    expect(withAll[0].highlights).toEqual([{ key: "unidade", label: "Unidade", value: "Sede" }]);
  });

  it("módulo sem catálogo ainda gera cartões; sem status, nenhum", () => {
    expect(buildMockCards({ ...plain, types: [] }, statuses, NOW)[0].typeName).toBe("Item de exemplo");
    expect(buildMockCards(plain, [], NOW)).toEqual([]);
    expect(mockContext({ code: "ab" }).prefix).toBe("AB");
  });

  it("cartão adicionado escolhe status e item; ID segue negativo", () => {
    const cards = buildMockCards(rich, statuses, NOW);
    const id = nextMockId(cards);
    expect(id).toBe(-(cards.length + 1));
    const card = makeMockCard(mockContext(rich), statuses, { id, n: cards.length, statusKey: "EM_CRIACAO", typeId: 1, now: NOW });
    expect(card).toMatchObject({ id, status: "EM_CRIACAO", typeName: "Banner", typePhoto: "/foto.jpg", completedAt: null });
    expect(card.assignedTo.name).toBeTruthy();
    expect(nextMockId([])).toBe(-1);
  });
});

describe("rascunho mudou", () => {
  it("cartão em status removido volta para o inicial; entrega ganha data de conclusão", () => {
    const cards = buildMockCards(plain, statuses, NOW);
    const without = statuses.filter((s) => s.key !== "EM_CRIACAO");
    const out = reconcileMocks(cards, without, NOW);
    expect(out.some((c) => c.status === "EM_CRIACAO")).toBe(false);
    expect(out.filter((c) => c.status === "SOLICITADO")).toHaveLength(3);

    const asDone = statuses.map((s) => (s.key === "EM_CRIACAO" ? { ...s, final: true, done: true } : s));
    expect(reconcileMocks(cards, asDone, NOW).find((c) => c.status === "EM_CRIACAO").completedAt).toBeTruthy();
  });

  it("sem mudanças devolve a mesma lista (evita re-render à toa)", () => {
    const cards = buildMockCards(plain, statuses, NOW);
    expect(reconcileMocks(cards, statuses, NOW)).toBe(cards);
  });

  it("todos os status removidos: cartões ficam sem status (fora do quadro)", () => {
    const cards = buildMockCards(plain, statuses, NOW);
    expect(reconcileMocks(cards, [], NOW).every((c) => c.status === null)).toBe(true);
  });
});

describe("simulação", () => {
  const card = () => makeMockCard(mockContext(rich), statuses, { id: -1, n: 0, statusKey: "SOLICITADO", now: NOW });

  it("transição move o cartão e registra quem fez", () => {
    const moved = applyMockTransition({ ...card(), approvalStatus: "APPROVED" }, { to: "EM_ANALISE" }, statuses, { viewer: "staff", note: "ok", now: NOW });
    expect(moved.status).toBe("EM_ANALISE");
    expect(moved.history[0]).toMatchObject({ from: "Solicitado", to: "Em análise", by: "staff", note: "ok" });
    expect(moved.assignedTo).toBeTruthy();
    expect(moved.completedAt).toBeNull();
  });

  it("cancelar com aprovação pendente encerra e cancela a aprovação", () => {
    const pending = { ...card(), approvalStatus: "PENDING" };
    const closing = statuses.find((s) => s.final && !s.done);
    const out = applyMockTransition(pending, { to: closing.key }, statuses, { viewer: "requester", now: NOW });
    expect(out).toMatchObject({ status: closing.key, approvalStatus: "CANCELED" });
    expect(out.completedAt).toBeTruthy();
  });

  it("aprovação: aprovada libera; reprovada vai para o primeiro encerramento sem entrega", () => {
    const pending = { ...card(), approvalStatus: "PENDING" };
    expect(applyMockApproval(pending, true, statuses, NOW).approvalStatus).toBe("APPROVED");
    const rejected = applyMockApproval(pending, false, statuses, NOW);
    expect(rejected).toMatchObject({ approvalStatus: "REJECTED", status: statuses.find((s) => s.final && !s.done).key });
    expect(applyMockApproval({ ...pending, approvalStatus: "APPROVED" }, false, statuses, NOW).approvalStatus).toBe("APPROVED");
  });

  it("transição para status que não existe não faz nada", () => {
    const c = card();
    expect(applyMockTransition(c, { to: "NAO_EXISTE" }, statuses, { viewer: "staff", now: NOW })).toBe(c);
  });
});
