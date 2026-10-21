import { describe, expect, it } from "vitest";
import ascom from "../../../../backend/src/sectors/ascom.js";
import { needsConfirm, sectorCanMove, sectorMove } from "./boardMoves";

const statuses = JSON.parse(JSON.stringify(ascom.statuses));
const req = (status, approvalStatus = "NOT_REQUIRED") => ({ id: 1, status, approvalStatus });

describe("arrastar solicitações do módulo", () => {
  it("só o que o fluxo permite para quem arrasta", () => {
    const { edge } = sectorMove(statuses, req("SOLICITADO"), "SOLICITADO", "EM_ANALISE", "staff");
    expect(edge).toMatchObject({ to: "EM_ANALISE" });
    expect(sectorMove(statuses, req("SOLICITADO"), "SOLICITADO", "CONCLUIDO", "staff").reason).toMatch(/O fluxo não leva de "Solicitado" para "Concluído"/);
    // Solicitante não move para Em análise (transição da equipe)
    expect(sectorMove(statuses, req("SOLICITADO"), "SOLICITADO", "EM_ANALISE", "requester").reason).toBeTruthy();
  });

  it("aprovação pendente trava a equipe; reprovada trava todos", () => {
    expect(sectorMove(statuses, req("SOLICITADO", "PENDING"), "SOLICITADO", "EM_ANALISE", "staff").reason).toMatch(/aprovação/);
    expect(sectorMove(statuses, req("SOLICITADO", "REJECTED"), "SOLICITADO", "EM_ANALISE", "staff").reason).toMatch(/Reprovada/);
  });

  it("confirmação para motivo, destrutiva ou encerramento sem entrega", () => {
    expect(needsConfirm({ requiresNote: true })).toBe(true);
    expect(needsConfirm({ danger: true })).toBe(true);
    expect(needsConfirm({ final: true, done: false })).toBe(true);
    expect(needsConfirm({ final: true, done: true })).toBe(false);
    expect(needsConfirm({})).toBe(false);
  });

  it("formato do quadro", () => {
    expect(sectorCanMove(statuses, req("SOLICITADO"), "SOLICITADO", "EM_ANALISE", "staff")).toBe(true);
    expect(sectorCanMove(statuses, req("SOLICITADO"), "SOLICITADO", "SOLICITADO", "staff")).toBe(false);
  });
});
