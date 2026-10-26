import { describe, expect, it } from "vitest";
import { shortOsNumber, shortOsTipoName } from "./osConstants";

describe("número curto da OS", () => {
  it("tira o século, o prefixo e os zeros à esquerda da sequência", () => {
    expect(shortOsNumber("20261023-0005")).toBe("261023-5");
    expect(shortOsNumber("OS-20261023-0005")).toBe("261023-5");
    expect(shortOsNumber("OS-20261231-0120")).toBe("261231-120");
    expect(shortOsNumber("OS-20270101-1000")).toBe("270101-1000");
  });
  it("formato inesperado volta como veio", () => {
    expect(shortOsNumber("ABC")).toBe("ABC");
    expect(shortOsNumber(null)).toBe("");
  });
});

describe("nome curto do tipo de OS", () => {
  it("usa o apelido sem depender de maiúsculas e acentos", () => {
    expect(shortOsTipoName("Recolhimento de Equipamento")).toBe("Recolhimento");
    expect(shortOsTipoName("recolhimento de equipamento ")).toBe("Recolhimento");
    expect(shortOsTipoName("Infraestrutura de Redes")).toBe("Redes");
    expect(shortOsTipoName("INFRAESTRUTURA DE REDES")).toBe("Redes");
  });
  it("tipo sem apelido fica como está", () => {
    expect(shortOsTipoName("Visita Técnica")).toBe("Visita Técnica");
    expect(shortOsTipoName(undefined)).toBe(undefined);
  });
});
