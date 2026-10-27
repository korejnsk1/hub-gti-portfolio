import { describe, it, expect } from "vitest";
import { applyColumnView, matchesQuery, nextSort } from "./columnView";

const tools = { date: (i) => i.at, text: (i) => [i.name, i.tags] };
const items = [
  { id: 1, name: "Manutenção de rede", at: "2026-10-02T10:00:00Z" },
  { id: 2, name: "Entrega", at: "2026-10-03T10:00:00Z", tags: ["Sala 12"] },
  { id: 3, name: "Recolhimento", at: null },
  { id: 4, name: "Entrega urgente", at: "2026-10-01T10:00:00Z" },
];
const ids = (list) => list.map((i) => i.id);

describe("ordenação da coluna", () => {
  it("cicla padrão → mais recentes → mais antigos → padrão", () => {
    expect([nextSort(null), nextSort("desc"), nextSort("asc"), nextSort(undefined)]).toEqual(["desc", "asc", null, "desc"]);
  });

  it("sem direção mantém a ordem da tela", () => {
    expect(ids(applyColumnView(items, { dir: null, query: "" }, tools))).toEqual([1, 2, 3, 4]);
  });

  it("ordena pela data; sem data vai para o fim nas duas direções", () => {
    expect(ids(applyColumnView(items, { dir: "desc", query: "" }, tools))).toEqual([2, 1, 4, 3]);
    expect(ids(applyColumnView(items, { dir: "asc", query: "" }, tools))).toEqual([4, 1, 2, 3]);
  });

  it("não altera a lista recebida", () => {
    const copy = [...items];
    applyColumnView(items, { dir: "asc", query: "" }, tools);
    expect(items).toEqual(copy);
  });
});

describe("busca da coluna", () => {
  it("ignora acento e maiúsculas e procura em todos os textos do item", () => {
    expect(matchesQuery(items[0], "MANUTENCAO", tools.text)).toBe(true);
    expect(matchesQuery(items[1], "sala 12", tools.text)).toBe(true);
    expect(matchesQuery(items[2], "sala", tools.text)).toBe(false);
  });

  it("todas as palavras precisam aparecer, em qualquer ordem", () => {
    expect(ids(applyColumnView(items, { dir: null, query: "urgente entrega" }, tools))).toEqual([4]);
    expect(ids(applyColumnView(items, { dir: null, query: "entrega" }, tools))).toEqual([2, 4]);
  });

  it("busca vazia ou só espaços não filtra", () => {
    expect(ids(applyColumnView(items, { dir: null, query: "   " }, tools))).toEqual([1, 2, 3, 4]);
  });

  it("busca e ordenação juntas; itens marcados com keep sempre aparecem", () => {
    expect(ids(applyColumnView(items, { dir: "asc", query: "entrega" }, tools))).toEqual([4, 2]);
    expect(ids(applyColumnView(items, { dir: null, query: "entrega" }, tools, (i) => i.id === 3))).toEqual([2, 3, 4]);
  });

  it("sem ferramentas do quadro, devolve a lista como veio", () => {
    expect(applyColumnView(items, { dir: "asc", query: "x" }, null)).toBe(items);
  });
});
