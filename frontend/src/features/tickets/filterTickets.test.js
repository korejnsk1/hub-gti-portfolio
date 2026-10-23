import { describe, expect, it } from "vitest";
import { applyFilters, matchesFlag } from "./filterTickets";

const t = (id, status, pauseFlag = null) => ({ id, status, pauseFlag, openedAt: "2026-10-20T10:00:00Z" });
const list = [
  t(1, "IN_SERVICE"),
  t(2, "PAUSADO"),
  t(3, "MANUTENCAO"),
  t(4, "PAUSADO", { id: 7, label: "Aguardando peça", color: "#0ea5e9" }),
  t(5, "PAUSADO", { id: 8, label: "Aguardando usuário", color: "#8b5cf6" }),
];
const ids = (flagFilter) => applyFilters(list, { flagFilter }).map((x) => x.id);

describe("filtro de flag de pausa", () => {
  it("sem filtro traz tudo", () => expect(ids("")).toEqual([1, 2, 3, 4, 5]));
  it("qualquer pausa: pausados (com ou sem flag) e em manutenção", () => expect(ids("any")).toEqual([2, 3, 4, 5]));
  it("Pausado é só a pausa comum, sem flag personalizada", () => expect(ids("pause")).toEqual([2]));
  it("Em manutenção", () => expect(ids("maintenance")).toEqual([3]));
  it("flag personalizada pelo id", () => expect(ids("flag:8")).toEqual([5]));
  it("flag de uma pausa antiga não conta se o chamado já foi retomado", () => {
    expect(matchesFlag(t(9, "IN_SERVICE", { id: 7 }), "flag:7")).toBe(false);
  });
  it("vale também no histórico (filtrado no servidor só por categoria, setor, núcleo e técnico)", () => {
    expect(applyFilters(list, { flagFilter: "maintenance" }, { serverFiltered: true }).map((x) => x.id)).toEqual([3]);
  });
});
