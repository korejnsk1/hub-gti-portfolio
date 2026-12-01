import { describe, expect, it } from "vitest";
import { GENERIC_PREFIX, OTHERS_PREFIX, departmentIndex, groupKeyOf, planAutoGroups, resolveSector, sectorOfHostname } from "../src/utils/hostGroups.js";

describe("agrupamento pelo nome do computador", () => {
  it("usa o prefixo antes do hífen; nomes do Windows e sem hífen são genéricos", () => {
    expect(groupKeyOf("CDF-ASJUR001")).toEqual({ key: "CDF", name: "CDF" });
    expect(groupKeyOf("sedh_gdg002").key).toBe("SEDH");
    expect(groupKeyOf("DESKTOP-49L0I9D").key).toBe(GENERIC_PREFIX);
    expect(groupKeyOf("LAPTOP-ABC").key).toBe(GENERIC_PREFIX);
    expect(groupKeyOf("SRVAPPSR").key).toBe(GENERIC_PREFIX);
    expect(groupKeyOf("123-ABC").key).toBe(GENERIC_PREFIX);
  });

  it("na sede (ORG) o grupo é o setor que vem depois do prefixo", () => {
    expect(groupKeyOf("ORG-ASCOM009")).toEqual({ key: "ASCOM", name: "ASCOM", sector: true });
    expect(groupKeyOf("org-gti-0021")).toEqual({ key: "GTI", name: "GTI", sector: true });
    expect(groupKeyOf("ORG-GERH000001").key).toBe("GERH");
    expect(groupKeyOf("ORG-001")).toEqual({ key: "ORG", name: "ORG" });
    expect(sectorOfHostname("ORG-PROT003")).toBe("PROT");
    expect(sectorOfHostname("CAB-PSC0003")).toBe("CAB");
    expect(sectorOfHostname("DESKTOP-X")).toBeNull();
  });

  it("setor da sede vira grupo mesmo com um computador só e junta com o prefixo de mesmo nome", () => {
    const plan = planAutoGroups(["ORG-ASCOM001", "ORG-ASCOM002", "ORG-CEDIM001", "PPD-1", "ORG-GTI015", "GTI-211"], []);
    expect(plan.create.map((g) => [g.prefix, g.name, g.hostnames])).toEqual([
      [OTHERS_PREFIX, "Outros", ["PPD-1"]],
      ["ASCOM", "ASCOM", ["ORG-ASCOM001", "ORG-ASCOM002"]],
      ["CEDIM", "CEDIM", ["ORG-CEDIM001"]],
      ["GTI", "GTI", ["GTI-211", "ORG-GTI015"]],
    ]);
  });

  it("cria um grupo por prefixo com 2+ computadores; os sozinhos vão para Outros", () => {
    const plan = planAutoGroups(["CAB-1", "cab-2", "GTI-1", "GTI-2", "PPD-1", "DESKTOP-X", "USUARIO"], []);
    expect(plan.assign).toEqual([]);
    expect(plan.create.map((g) => [g.prefix, g.name, g.hostnames])).toEqual([
      [GENERIC_PREFIX, "Nome genérico", ["DESKTOP-X", "USUARIO"]],
      [OTHERS_PREFIX, "Outros", ["PPD-1"]],
      ["CAB", "CAB", ["CAB-1", "CAB-2"]],
      ["GTI", "GTI", ["GTI-1", "GTI-2"]],
    ]);
    expect(new Set(plan.create.map((g) => g.color)).size).toBe(4);
  });

  it("não mexe em quem já tem grupo e completa o grupo do mesmo prefixo, mesmo renomeado", () => {
    const groups = [
      { id: 1, name: "Comunicação", prefix: "ASCOM", hostnames: ["ORG-ASCOM001"] },
      { id: 2, name: "Manual", prefix: null, hostnames: ["ORG-ASCOM002"] },
    ];
    const plan = planAutoGroups(["ORG-ASCOM001", "ORG-ASCOM002", "ORG-ASCOM003", "PPD-1"], groups);
    expect(plan.assign).toEqual([{ groupId: 1, hostnames: ["ORG-ASCOM003"] }]);
    expect(plan.create.map((g) => g.name)).toEqual(["Outros"]);
  });

  it("não repete o nome de um grupo que já existe", () => {
    const plan = planAutoGroups(["GTI-1", "GTI-2"], [{ id: 1, name: "gti", prefix: null, hostnames: [] }]);
    expect(plan.create[0].name).toBe("GTI (nome)");
  });
});

describe("setores do HUB no agrupamento", () => {
  const index = departmentIndex(["ASCOM", "Protocolo", "Recepção ORGAO", "GTRAN", "GTI", "SEDH", "CIPDI"]);

  it("na sede vale a sigla exata depois do ORG-: sem nome do HUB e sem juntar variantes", () => {
    expect(groupKeyOf("ORG-ASCOM003", index)).toEqual({ key: "ASCOM", name: "ASCOM", sector: true });
    expect(groupKeyOf("ORG-ASCOMM002", index)).toEqual({ key: "ASCOMM", name: "ASCOMM", sector: true });
    expect(groupKeyOf("ORG-PROT001", index).name).toBe("PROT");
    expect(groupKeyOf("ORG-RCP002", index).name).toBe("RCP");
    expect(groupKeyOf("ORG-GTRANS001", index).name).toBe("GTRANS");
    expect(groupKeyOf("ORG-ASJUR001", index).name).toBe("ASJUR");
  });

  it("fora da sede, prefixo igual a um setor do HUB ganha o nome cadastrado e junta com a sede", () => {
    expect(groupKeyOf("CIPDI-001", index)).toMatchObject({ name: "CIPDI", hub: true, sector: true });
    expect(groupKeyOf("GTI-211", index).key).toBe(groupKeyOf("ORG-GTI015", index).key);
    expect(groupKeyOf("CDF-ASJUR001", index)).toEqual({ key: "CDF", name: "CDF" });
  });

  it("a ficha continua mostrando o setor do HUB, com as variantes conhecidas", () => {
    expect(sectorOfHostname("ORG-RCP002", index)).toBe("Recepção ORGAO");
    expect(sectorOfHostname("ORG-GTRANS001", index)).toBe("GTRAN");
    expect(sectorOfHostname("ORG-SECDH01", index)).toBe("SECDH");
    expect(sectorOfHostname("SEDH-GDG002", index)).toBe("SEDH");
    expect(resolveSector("CDF", index)).toBeNull();
  });

  it("cada sigla da sede vira o próprio grupo, mesmo com um computador só", () => {
    const plan = planAutoGroups(["CIPDI-001", "PPD-1", "ORG-ASCOM001", "ORG-ASCOMM002", "ORG-PROT001", "ORG-PROT003"], [], 2, index);
    expect(plan.create.map((g) => [g.name, g.hostnames])).toEqual([
      ["Outros", ["PPD-1"]],
      ["ASCOM", ["ORG-ASCOM001"]],
      ["ASCOMM", ["ORG-ASCOMM002"]],
      ["CIPDI", ["CIPDI-001"]],
      ["PROT", ["ORG-PROT001", "ORG-PROT003"]],
    ]);
    expect(plan.release).toEqual([]);
  });

  it("corrige computador da sede que está em grupo automático de outra sigla e apaga o grupo que esvazia", () => {
    const groups = [
      { id: 1, name: "ASCOM", prefix: "ASCOM", hostnames: ["ORG-ASCOM009", "ORG-ASCOMM002"] },
      { id: 2, name: "GTRAN", prefix: "GTRAN", hostnames: ["ORG-GTRANS001"] },
      { id: 3, name: "Equipe da TV", prefix: null, hostnames: ["ORG-GERH001"] },
      { id: 4, name: "Outros", prefix: "_OUTROS", hostnames: ["PPD-1", "ORG-CEDH001"] },
    ];
    const hosts = ["ORG-ASCOM009", "ORG-ASCOMM002", "ORG-GTRANS001", "ORG-GERH001", "PPD-1", "ORG-CEDH001"];
    const plan = planAutoGroups(hosts, groups, 2, index);
    expect(plan.release).toEqual(["ORG-ASCOMM002", "ORG-CEDH001", "ORG-GTRANS001"]);
    expect(plan.emptied).toEqual([2]);
    expect(plan.create.map((g) => [g.name, g.hostnames])).toEqual([
      ["ASCOMM", ["ORG-ASCOMM002"]],
      ["CEDH", ["ORG-CEDH001"]],
      ["GTRANS", ["ORG-GTRANS001"]],
    ]);
    expect(plan.assign).toEqual([]);
  });
});
