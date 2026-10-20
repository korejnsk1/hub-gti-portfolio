import { describe, expect, it } from "vitest";
import { validateFlow } from "../../../../../backend/src/utils/sectorFlow.js";
import ascom from "../../../../../backend/src/sectors/ascom.js";
import { availableEdges, flowProblems } from "./flowRules";

const clone = (v) => JSON.parse(JSON.stringify(v));
const base = () => clone(ascom.statuses);

// Gerador determinístico (os casos aleatórios se repetem a cada execução)
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

describe("flowProblems espelha validateFlow do servidor", () => {
  const cases = {
    "fluxo da ASCOM": base(),
    vazio: [],
    "não é lista": null,
    "sem inicial": base().map(({ initial, ...s }) => s),
    "dois iniciais": base().map((s, i) => (i === 1 ? { ...s, initial: true } : s)),
    "sem entrega": base().map(({ done, ...s }) => s),
    "beco sem saída": base().map((s) => (s.key === "EM_ANALISE" ? { ...s, next: [] } : s)),
    "status inalcançável": [...base(), { key: "SOLTO", label: "Solto", color: "#000000", final: true, next: [] }],
    "transição para o próprio status": base().map((s, i) => (i === 0 ? { ...s, next: [...s.next, { to: s.key, by: "staff" }] } : s)),
    "transição repetida": base().map((s, i) => (i === 0 ? { ...s, next: [...s.next, s.next[0]] } : s)),
    "transição para status inexistente": base().map((s, i) => (i === 0 ? { ...s, next: [{ to: "NAO_EXISTE", by: "staff" }] } : s)),
    "identificador inválido": base().map((s, i) => (i === 2 ? { ...s, key: "minusculo" } : s)),
    "identificador repetido": base().map((s, i) => (i === 2 ? { ...s, key: base()[1].key } : s)),
    "nome vazio": base().map((s, i) => (i === 3 ? { ...s, label: "   " } : s)),
    "nome longo": base().map((s, i) => (i === 3 ? { ...s, label: "x".repeat(41) } : s)),
    "status demais": Array.from({ length: 21 }, (_, i) => ({ key: `S_${i}`, label: `S${i}`, next: [] })),
    "final marcado como inicial": base().map((s, i) => (i === 0 ? { ...s, final: true } : s)),
    "quem pode inválido vira equipe": base().map((s) => ({ ...s, next: s.next.map((e) => ({ ...e, by: "ninguem" })) })),
  };

  for (const [name, flow] of Object.entries(cases)) {
    it(name, () => {
      expect(flowProblems(clone(flow))).toEqual(validateFlow(clone(flow)).errors);
    });
  }

  it("300 fluxos aleatórios derivados da ASCOM dão as mesmas mensagens", () => {
    const rand = rng(42);
    const pick = (list) => list[Math.floor(rand() * list.length)];
    for (let n = 0; n < 300; n++) {
      let flow = base().filter(() => rand() > 0.15);
      const keys = flow.map((s) => s.key);
      flow = flow.map((s) => {
        const out = { ...s, next: s.next.filter(() => rand() > 0.25) };
        if (rand() < 0.1) out.initial = !out.initial;
        if (rand() < 0.1) out.final = !out.final;
        if (rand() < 0.1) out.done = !out.done;
        if (rand() < 0.1 && keys.length) out.next = [...out.next, { to: pick(keys), by: pick(["staff", "requester", "both"]) }];
        return out;
      });
      expect(flowProblems(clone(flow)), `caso ${n}`).toEqual(validateFlow(clone(flow)).errors);
    }
  });
});

describe("availableEdges (quem move o quê, como allowedEdges no servidor)", () => {
  const flow = [
    { key: "NOVO", label: "Novo", initial: true, next: [
      { to: "FAZENDO", by: "staff", label: "Começar" }, { to: "CANCELADO", by: "requester", requiresNote: true, danger: true }, { to: "ENTREGUE", by: "both" },
    ] },
    { key: "FAZENDO", label: "Fazendo", next: [{ to: "ENTREGUE", by: "staff" }, { to: "SUMIU", by: "staff" }] },
    { key: "ENTREGUE", label: "Entregue", final: true, done: true, next: [] },
    { key: "CANCELADO", label: "Cancelado", final: true, next: [] },
  ];
  const at = (status, approvalStatus = "NOT_REQUIRED") => ({ status, approvalStatus });

  it("separa equipe e quem pediu; 'ambos' vale para os dois", () => {
    expect(availableEdges(flow, at("NOVO"), "staff").map((e) => e.to)).toEqual(["FAZENDO", "ENTREGUE"]);
    expect(availableEdges(flow, at("NOVO"), "requester").map((e) => e.to)).toEqual(["CANCELADO", "ENTREGUE"]);
  });

  it("texto do botão: o da transição ou o nome do status de destino", () => {
    const [start, deliver] = availableEdges(flow, at("NOVO"), "staff");
    expect(start).toMatchObject({ label: "Começar", final: false, done: false });
    expect(deliver).toMatchObject({ label: "Entregue", final: true, done: true });
    expect(availableEdges(flow, at("NOVO"), "requester")[0]).toMatchObject({ requiresNote: true, danger: true });
  });

  it("aguardando aprovação: equipe parada, quem pediu só cancela", () => {
    expect(availableEdges(flow, at("NOVO", "PENDING"), "staff")).toEqual([]);
    expect(availableEdges(flow, at("NOVO", "PENDING"), "requester").map((e) => e.to)).toEqual(["CANCELADO"]);
  });

  it("reprovada não sai do lugar; transição para status removido some", () => {
    expect(availableEdges(flow, at("NOVO", "REJECTED"), "requester")).toEqual([]);
    expect(availableEdges(flow, at("FAZENDO"), "staff").map((e) => e.to)).toEqual(["ENTREGUE"]);
    expect(availableEdges(flow, at("NAO_EXISTE"), "staff")).toEqual([]);
  });
});
