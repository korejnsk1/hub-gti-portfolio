import { describe, expect, it } from "vitest";
import { hasInventoryRequests, ticketCanMove, ticketMove } from "./boardMoves";

const tech = { id: 1, role: "TECHNICIAN" };
const admin = { id: 9, role: "ADMIN" };
const chefe = { id: 5, role: "CHEFE_SETOR" };
const t = (status, extra = {}) => ({ id: 10, status, approvalStatus: "NOT_REQUIRED", technician: null, ...extra });

describe("arrastar chamados", () => {
  it("soltar em Em atendimento inicia o atendimento (assume e retoma junto); respeita a aprovação", () => {
    expect(ticketMove(t("OPEN"), "OPEN", "EM_ATENDIMENTO", tech)).toEqual({ action: "start" });
    expect(ticketMove(t("OPEN", { technician: { id: 2 } }), "OPEN", "EM_ATENDIMENTO", tech)).toEqual({ action: "start" });
    expect(ticketMove(t("PAUSADO"), "PAUSADO", "EM_ATENDIMENTO", tech)).toEqual({ action: "start" });
    expect(ticketMove(t("MANUTENCAO", { technician: { id: 2 } }), "PAUSADO", "EM_ATENDIMENTO", admin)).toEqual({ action: "start" });
    expect(ticketMove(t("OPEN", { approvalStatus: "PENDING" }), "OPEN", "EM_ATENDIMENTO", tech).reason).toMatch(/aprovação/);
    expect(ticketMove(t("OPEN", { approvalStatus: "REJECTED" }), "OPEN", "EM_ATENDIMENTO", tech).reason).toMatch(/Reprovado/);
    expect(ticketMove(t("OPEN"), "OPEN", "EM_ATENDIMENTO", chefe).reason).toMatch(/técnicos e administradores/);
    expect(ticketMove(t("PAUSADO"), "PAUSADO", "EM_ATENDIMENTO", chefe).reason).toMatch(/técnicos e administradores/);
  });

  it("pausar a partir de qualquer status em andamento (chefe também)", () => {
    for (const s of ["OPEN", "VIEWED", "EN_ROUTE", "IN_SERVICE"]) expect(ticketMove(t(s), "X", "PAUSADO", chefe)).toEqual({ action: "pause" });
    expect(ticketMove(t("COMPLETED"), "COMPLETED", "PAUSADO", tech).reason).toBeTruthy();
  });

  it("concluir só em atendimento, e não chamado de outro técnico", () => {
    expect(ticketMove(t("IN_SERVICE", { technician: { id: 1 } }), "EM_ATENDIMENTO", "COMPLETED", tech)).toEqual({ action: "complete" });
    expect(ticketMove(t("IN_SERVICE", { technician: { id: 2 } }), "EM_ATENDIMENTO", "COMPLETED", tech).reason).toMatch(/outro técnico/);
    expect(ticketMove(t("IN_SERVICE", { technician: { id: 2 } }), "EM_ATENDIMENTO", "COMPLETED", admin)).toEqual({ action: "complete" });
    expect(ticketMove(t("VIEWED"), "EM_ATENDIMENTO", "COMPLETED", tech).reason).toMatch(/Inicie/);
    expect(ticketMove(t("OPEN"), "OPEN", "COMPLETED", tech).reason).toMatch(/Assuma/);
    expect(ticketMove(t("PAUSADO"), "PAUSADO", "COMPLETED", tech).reason).toMatch(/Retome/);
  });

  it("cancelar o que não está encerrado; reabrir só encerrados, em Aberto", () => {
    expect(ticketMove(t("VIEWED"), "EM_ATENDIMENTO", "CANCELADO", tech)).toEqual({ action: "cancel" });
    expect(ticketMove(t("COMPLETED"), "COMPLETED", "CANCELADO", tech).reason).toMatch(/concluído/);
    expect(ticketMove(t("COMPLETED"), "COMPLETED", "OPEN", tech)).toEqual({ action: "reopen" });
    expect(ticketMove(t("CANCELADO"), "CANCELADO", "OPEN", tech)).toEqual({ action: "reopen" });
    expect(ticketMove(t("IN_SERVICE"), "EM_ATENDIMENTO", "OPEN", tech).reason).toMatch(/não volta/);
    expect(ticketMove(t("COMPLETED"), "COMPLETED", "EM_ATENDIMENTO", tech).reason).toMatch(/Aberto/);
  });

  it("formato do quadro: true ou motivo; mesma coluna não é movimento", () => {
    expect(ticketCanMove(t("OPEN"), "OPEN", "EM_ATENDIMENTO", tech)).toBe(true);
    expect(typeof ticketCanMove(t("OPEN"), "OPEN", "COMPLETED", tech)).toBe("string");
    expect(ticketCanMove(t("OPEN"), "OPEN", "OPEN", tech)).toBe(false);
  });

  it("itens do estoque no chamado (lista ou formato antigo)", () => {
    expect(hasInventoryRequests({ a: [{ __type: "inventory_item", itemId: 3 }] })).toBe(true);
    expect(hasInventoryRequests({ a: { __type: "inventory_item", itemId: 3 } })).toBe(true);
    expect(hasInventoryRequests({ a: "texto", b: { __type: "outro" } })).toBe(false);
    expect(hasInventoryRequests(null)).toBe(false);
  });
});
