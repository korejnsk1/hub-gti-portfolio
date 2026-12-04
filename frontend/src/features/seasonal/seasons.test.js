import { describe, expect, it } from "vitest";
import { activeSeason } from "./seasons";

const at = (iso) => new Date(iso);

describe("activeSeason", () => {
  it("liga o Natal de 1º a 31 de dezembro no horário de Manaus", () => {
    expect(activeSeason(at("2026-12-01T04:00:00Z"))?.id).toBe("natal");
    expect(activeSeason(at("2026-12-15T12:00:00Z"))?.id).toBe("natal");
    expect(activeSeason(at("2026-12-31T23:00:00Z"))?.id).toBe("natal");
  });

  it("segue a data de Manaus, não a UTC, nas viradas", () => {
    // 01/12 00:30 UTC ainda é 30/11 em Manaus
    expect(activeSeason(at("2026-12-01T00:30:00Z"))).toBeNull();
    // 01/01 02:00 UTC ainda é 31/12 em Manaus
    expect(activeSeason(at("2027-01-01T02:00:00Z"))?.id).toBe("natal");
    // 01/01 04:00 UTC já é 01/01 em Manaus: desligado
    expect(activeSeason(at("2027-01-01T04:00:00Z"))).toBeNull();
  });

  it("fica desligado fora da janela", () => {
    expect(activeSeason(at("2026-11-30T15:00:00Z"))).toBeNull();
    expect(activeSeason(at("2026-06-10T15:00:00Z"))).toBeNull();
  });

  it("aceita janela que vira o ano", () => {
    const seasons = [{ id: "festas", from: [12, 20], to: [1, 6] }];
    expect(activeSeason(at("2026-12-25T15:00:00Z"), seasons)?.id).toBe("festas");
    expect(activeSeason(at("2027-01-05T15:00:00Z"), seasons)?.id).toBe("festas");
    expect(activeSeason(at("2027-01-07T15:00:00Z"), seasons)).toBeNull();
  });
});
