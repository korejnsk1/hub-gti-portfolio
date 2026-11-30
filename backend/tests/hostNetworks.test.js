import { describe, expect, it } from "vitest";
import { ipInCidr, networkForIp, normalizeCidr, parseCidr, withNetworks } from "../src/utils/hostNetworks.js";

describe("faixas de IP das redes do mapa", () => {
  it("lê e normaliza a faixa", () => {
    expect(normalizeCidr("10.0.4.77/24")).toBe("10.0.4.0/24");
    expect(normalizeCidr(" 10.0.0.5 ")).toBe("10.0.0.5/32");
    expect(normalizeCidr("10.0.0.0/16")).toBe("10.0.0.0/16");
    expect(parseCidr("300.1.1.1/24")).toBeNull();
    expect(parseCidr("10.0.4.0/40")).toBeNull();
    expect(parseCidr("10.0.4.0/4")).toBeNull();
    expect(parseCidr("abc")).toBeNull();
  });

  it("confere se o IP está na faixa", () => {
    expect(ipInCidr("10.0.4.200", "10.0.4.0/24")).toBe(true);
    expect(ipInCidr("10.0.5.1", "10.0.4.0/24")).toBe(false);
    expect(ipInCidr("10.0.5.1", "10.0.0.0/16")).toBe(true);
    expect(ipInCidr(null, "10.0.0.0/16")).toBe(false);
  });

  it("a faixa mais específica ganha; sem faixa, rede principal (null)", () => {
    const nets = [
      { id: 1, name: "Sede", cidrs: ["10.0.0.0/16"] },
      { id: 2, name: "Anexo", cidrs: ["10.0.47.0/24", "10.0.0.0/24"] },
    ];
    expect(networkForIp("10.0.47.10", nets).id).toBe(2);
    expect(networkForIp("10.0.4.10", nets).id).toBe(1);
    expect(networkForIp("10.0.0.115", nets).id).toBe(2);
    expect(networkForIp("192.168.56.1", nets)).toBeNull();
    expect(withNetworks([{ id: 9, ip: "10.0.0.7" }, { id: 8, ip: null }], nets).map((h) => h.networkId)).toEqual([2, null]);
  });
});
