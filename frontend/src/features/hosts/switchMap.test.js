import { describe, expect, it } from "vitest";
import {
  SWITCH_COLOR, SWITCH_OFFLINE_COLOR, bubbleIndex, hostMatches, hubKey, mapGroups, relocateSwitchMoves, sanitizePrefs, sanitizeState,
} from "./hostMap";

const at = (switchId, port = "Gi1/0/1") => ({ switchId, switchName: `SW ${switchId}`, port, vlan: 10 });
const hosts = [
  { id: 1, hostname: "ORG-GTI001", switchPort: at(50, "Gi1/0/3") },
  { id: 2, hostname: "ORG-GTI002", switchPort: at(50) },
  { id: 3, hostname: "ORG-GTI003", switchPort: null },
  { id: 4, hostname: "ORG-RH001", switchPort: at(60) },
];
const switches = [
  { id: 50, name: "Core", status: "online" },
  { id: 60, name: "2º andar", status: "offline" },
  { id: 70, name: "Sem ninguém", status: "online" },
];
const groups = [{ id: 7, name: "GTI", color: "#111", hostIds: [1, 2, 3] }, { id: 8, name: "RH", color: "#222", hostIds: [4] }];

describe("Bolhas dos switches", () => {
  it("ORGAO → switch → PCs; quem não tem switch fica no grupo do setor", () => {
    const out = mapGroups(groups, switches, hosts);
    expect(out).toEqual([
      { id: "sw:50", kind: "switch", switchId: 50, name: "Core", color: SWITCH_COLOR, hostIds: [1, 2] },
      { id: "sw:60", kind: "switch", switchId: 60, name: "2º andar", color: SWITCH_OFFLINE_COLOR, hostIds: [4] },
      { id: 7, name: "GTI", color: "#111", hostIds: [3] },
    ]);
    // os grupos de setor não mudam (cor e filtro usam eles inteiros)
    expect(groups[0].hostIds).toEqual([1, 2, 3]);
  });

  it("sem switches, o mapa fica como antes", () => {
    expect(mapGroups(groups, [], hosts.map((h) => ({ ...h, switchPort: null })))).toEqual(groups);
  });

  it("a busca acha pelo switch, pela porta e pelo MAC", () => {
    expect(hostMatches({ ...hosts[0], mac: "00:50:56:A3:5F:12" }, "core")).toBe(false);
    expect(hostMatches(hosts[0], "sw 50 gi1/0/3")).toBe(true);
    expect(hostMatches({ ...hosts[2], mac: "00:50:56:A3:5F:12" }, "a3:5f")).toBe(true);
  });

  it("recolher a bolha do switch fica salvo", () => {
    expect(sanitizePrefs({ collapsed: [7, "sw:50", "x", "sw:abc"] }).collapsed).toEqual([7, "sw:50"]);
    expect(sanitizeState({ bubbles: { 1: "sw:50", 2: 9 } }).bubbles).toEqual({ 1: "sw:50" });
  });
});

describe("Posições quando o computador entra ou sai de um switch", () => {
  const pos = { center: { x: 0, y: 0 }, 1: { x: 500, y: 0 }, 2: { x: 600, y: 0 }, 3: { x: 700, y: 0 }, 4: { x: 0, y: 900 }, [hubKey(7)]: { x: 600, y: -100 } };

  it("nada mudou: devolve o mesmo objeto", () => {
    const layout = mapGroups(groups, switches, hosts);
    expect(relocateSwitchMoves(pos, bubbleIndex(layout), layout)).toBe(pos);
  });

  it("mapa salvo antes dos switches: quem caiu num switch perde a posição (o automático põe a bolha nova)", () => {
    const layout = mapGroups(groups, switches, hosts);
    const out = relocateSwitchMoves(pos, null, layout);
    expect(out[1]).toBeUndefined();
    expect(out[2]).toBeUndefined();
    expect(out[4]).toBeUndefined();
    expect(out[3]).toEqual(pos[3]);
    expect(out[hubKey(7)]).toEqual(pos[hubKey(7)]);
  });

  it("entrou num switch que já existia: vai para perto dos outros dele", () => {
    const before = { 1: "sw:50", 2: "sw:50", 3: "7", 4: "sw:60" };
    const moved = hosts.map((h) => (h.id === 3 ? { ...h, switchPort: at(50) } : h));
    const layout = mapGroups(groups, switches, moved);
    const out = relocateSwitchMoves(pos, before, layout);
    expect(out[3]).not.toEqual(pos[3]);
    expect(Math.hypot(out[3].x - 550, out[3].y)).toBeLessThan(400);
    expect(out[1]).toEqual(pos[1]);
  });

  it("mudar entre grupos de setor é da pessoa: não mexe", () => {
    const before = { 1: "sw:50", 2: "sw:50", 3: "8", 4: "sw:60" };
    const layout = mapGroups(groups, switches, hosts);
    expect(relocateSwitchMoves(pos, before, layout)).toBe(pos);
  });
});
