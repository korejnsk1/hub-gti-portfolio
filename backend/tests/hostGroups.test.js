import { describe, expect, it } from "vitest";
import { GENERIC_PREFIX, OTHERS_PREFIX, planAutoGroups, prefixKey } from "../src/utils/hostGroups.js";

describe("agrupamento pelo nome do computador", () => {
  it("usa o prefixo antes do hífen; nomes do Windows e sem hífen são genéricos", () => {
    expect(prefixKey("ORG-ADM001")).toBe("ORG");
    expect(prefixKey("sedh_gdg002")).toBe("SEDH");
    expect(prefixKey("DESKTOP-49L0I9D")).toBe(GENERIC_PREFIX);
    expect(prefixKey("LAPTOP-ABC")).toBe(GENERIC_PREFIX);
    expect(prefixKey("SRVAPPSR")).toBe(GENERIC_PREFIX);
    expect(prefixKey("123-ABC")).toBe(GENERIC_PREFIX);
  });

  it("cria um grupo por prefixo com 2+ computadores; os sozinhos vão para Outros", () => {
    const plan = planAutoGroups(["ORG-1", "org-2", "GTI-1", "GTI-2", "PPD-1", "DESKTOP-X", "USUARIO"], []);
    expect(plan.assign).toEqual([]);
    expect(plan.create.map((g) => [g.prefix, g.name, g.hostnames])).toEqual([
      [GENERIC_PREFIX, "Nome genérico", ["DESKTOP-X", "USUARIO"]],
      [OTHERS_PREFIX, "Outros", ["PPD-1"]],
      ["GTI", "GTI", ["GTI-1", "GTI-2"]],
      ["ORG", "ORG", ["ORG-1", "ORG-2"]],
    ]);
    expect(new Set(plan.create.map((g) => g.color)).size).toBe(4);
  });

  it("não mexe em quem já tem grupo e completa o grupo do mesmo prefixo, mesmo renomeado", () => {
    const groups = [
      { id: 1, name: "Sede", prefix: "ORG", hostnames: ["ORG-1"] },
      { id: 2, name: "Manual", prefix: null, hostnames: ["ORG-2"] },
    ];
    const plan = planAutoGroups(["ORG-1", "ORG-2", "ORG-3", "PPD-1"], groups);
    expect(plan.assign).toEqual([{ groupId: 1, hostnames: ["ORG-3"] }]);
    expect(plan.create.map((g) => g.name)).toEqual(["Outros"]);
  });

  it("não repete o nome de um grupo que já existe", () => {
    const plan = planAutoGroups(["GTI-1", "GTI-2"], [{ id: 1, name: "gti", prefix: null, hostnames: [] }]);
    expect(plan.create[0].name).toBe("GTI (nome)");
  });
});
