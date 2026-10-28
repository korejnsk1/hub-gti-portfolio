import { describe, expect, it } from "vitest";
import { osCanMove, osMove } from "./boardMoves";

const os = (status, extra = {}) => ({ id: 1, status, authorizationStatus: "NOT_REQUIRED", deliveryTermStatus: "NOT_REQUIRED", ...extra });

describe("arrastar OS", () => {
  it("iniciar respeita a autorização", () => {
    expect(osMove(os("ABERTA"), "ABERTA", "EM_ANDAMENTO")).toEqual({ action: "start" });
    expect(osMove(os("ABERTA", { authorizationStatus: "PENDING" }), "ABERTA", "EM_ANDAMENTO").reason).toMatch(/autorização/);
    expect(osMove(os("ABERTA", { authorizationStatus: "REJECTED" }), "ABERTA", "EM_ANDAMENTO").reason).toMatch(/recusada/);
    expect(osMove(os("ABERTA", { authorizationStatus: "APPROVED" }), "ABERTA", "EM_ANDAMENTO")).toEqual({ action: "start" });
  });

  it("concluir só em andamento, com alguém na equipe (regra ligada) e com o termo resolvido", () => {
    const team = { tecnicos: [{ id: 7, name: "Ana" }] };
    const rules = { requireTeam: true };
    expect(osMove(os("EM_ANDAMENTO", team), "EM_ANDAMENTO", "CONCLUIDA", rules)).toEqual({ action: "conclude" });
    expect(osMove(os("EM_ANDAMENTO"), "EM_ANDAMENTO", "CONCLUIDA", rules).reason).toMatch(/equipe/);
    expect(osMove(os("EM_ANDAMENTO", { tecnicos: [] }), "EM_ANDAMENTO", "CONCLUIDA", rules).reason).toMatch(/equipe/);
    expect(osMove(os("EM_ANDAMENTO"), "EM_ANDAMENTO", "CONCLUIDA")).toEqual({ action: "conclude" });
    expect(osMove(os("EM_ANDAMENTO", { ...team, deliveryTermStatus: "PENDING" }), "EM_ANDAMENTO", "CONCLUIDA").reason).toMatch(/termo/);
    expect(osMove(os("ABERTA"), "ABERTA", "CONCLUIDA").reason).toMatch(/Inicie/);
  });

  it("cancelar abertas e em andamento; reabrir fechadas", () => {
    expect(osMove(os("ABERTA"), "ABERTA", "CANCELADA")).toEqual({ action: "cancel" });
    expect(osMove(os("EM_ANDAMENTO"), "EM_ANDAMENTO", "CANCELADA")).toEqual({ action: "cancel" });
    expect(osMove(os("CONCLUIDA"), "CONCLUIDA", "CANCELADA").reason).toMatch(/concluída/);
    expect(osMove(os("CONCLUIDA"), "CONCLUIDA", "ABERTA")).toEqual({ action: "reopen" });
    expect(osMove(os("CANCELADA"), "CANCELADA", "ABERTA")).toEqual({ action: "reopen" });
    expect(osMove(os("EM_ANDAMENTO"), "EM_ANDAMENTO", "ABERTA").reason).toMatch(/não volta/);
    expect(osMove(os("CANCELADA"), "CANCELADA", "EM_ANDAMENTO").reason).toMatch(/Aberta/);
  });

  it("formato do quadro", () => {
    expect(osCanMove(os("ABERTA"), "ABERTA", "EM_ANDAMENTO")).toBe(true);
    expect(osCanMove(os("ABERTA"), "ABERTA", "ABERTA")).toBe(false);
    expect(typeof osCanMove(os("ABERTA"), "ABERTA", "CONCLUIDA")).toBe("string");
  });
});
