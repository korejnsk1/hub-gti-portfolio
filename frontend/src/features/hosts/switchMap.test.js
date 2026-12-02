import { describe, expect, it } from "vitest";
import {
  SWITCH_COLOR, SWITCH_OFFLINE_COLOR, autoLayout, bubbleIndex, groupNetworkId, hostMatches, hubKey, mapLayout, netKey, relocateSwitchMoves, sanitizePrefs, sanitizeState,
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

const groups2 = [...groups, { id: 9, name: "SEM", color: "#333", hostIds: [] }];
const lay = (hs = hosts) => mapLayout(groups, switches, hs);
const ix = (l) => bubbleIndex(l.groups, l.hosts);

describe("Hierarquia ORGAO → switch → grupos → computadores", () => {
  it("cada switch com computador vira uma bolha ligada à ORGAO; o grupo aparece dentro do switch", () => {
    const l = lay();
    expect(l.networks).toEqual([
      { id: "sw:50", kind: "switch", switchId: 50, name: "Core", cidrs: [], color: SWITCH_COLOR },
      { id: "sw:60", kind: "switch", switchId: 60, name: "2º andar", cidrs: [], color: SWITCH_OFFLINE_COLOR },
    ]);
    expect(l.groups).toEqual([
      { id: "7@sw:50", baseId: 7, switchId: 50, name: "GTI", color: "#111", hostIds: [1, 2] },
      { id: 7, name: "GTI", color: "#111", hostIds: [3] },
      { id: "8@sw:60", baseId: 8, switchId: 60, name: "RH", color: "#222", hostIds: [4] },
    ]);
    expect(l.hosts.map((h) => h.networkId ?? null)).toEqual(["sw:50", "sw:50", null, "sw:60"]);
    const byId = new Map(l.hosts.map((h) => [h.id, h]));
    expect(groupNetworkId(l.groups[0], byId)).toBe("sw:50");
    expect(groupNetworkId(l.groups[1], byId)).toBeNull();
    // os grupos de setor não mudam (cor e filtro usam eles inteiros)
    expect(groups[0].hostIds).toEqual([1, 2, 3]);
  });

  it("computador num switch e sem grupo liga direto no switch; grupo vazio some", () => {
    const l = mapLayout(groups2.map((g) => (g.id === 8 ? { ...g, hostIds: [] } : g)), switches, hosts);
    expect(l.groups.map((g) => g.id)).toEqual(["7@sw:50", 7]);
    expect(ix(l)).toEqual({ 1: "7@sw:50", 2: "7@sw:50", 3: "7", 4: "sw:60" });
  });

  it("o automático põe o switch em volta da ORGAO e o grupo em volta do switch", () => {
    const l = lay();
    const pos = autoLayout(l.hosts, l.groups, l.networks);
    const sw = pos[netKey("sw:50")];
    const g = pos[hubKey("7@sw:50")];
    expect(Math.hypot(sw.x, sw.y)).toBeGreaterThan(300);
    expect(Math.hypot(g.x - sw.x, g.y - sw.y)).toBeLessThan(Math.hypot(g.x, g.y));
  });

  it("sem switches, o mapa fica como antes", () => {
    const l = mapLayout(groups, [], hosts.map((h) => ({ ...h, switchPort: null })));
    expect(l.groups).toEqual(groups);
    expect(l.networks).toEqual([]);
  });

  it("a busca acha pelo switch, pela porta e pelo MAC", () => {
    expect(hostMatches({ ...hosts[0], mac: "00:50:56:A3:5F:12" }, "core")).toBe(false);
    expect(hostMatches(hosts[0], "sw 50 gi1/0/3")).toBe(true);
    expect(hostMatches({ ...hosts[2], mac: "00:50:56:A3:5F:12" }, "a3:5f")).toBe(true);
  });

  it("recolher a bolha do switch fica salvo", () => {
    expect(sanitizePrefs({ collapsed: [7, "sw:50", "7@sw:50", "x", "sw:abc"] }).collapsed).toEqual([7, "sw:50", "7@sw:50"]);
    expect(sanitizeState({ bubbles: { 1: "sw:50", 2: 9 } }).bubbles).toEqual({ 1: "sw:50" });
  });
});

describe("Posições quando o computador entra ou sai de um switch", () => {
  const pos = { center: { x: 0, y: 0 }, 1: { x: 500, y: 0 }, 2: { x: 600, y: 0 }, 3: { x: 700, y: 0 }, 4: { x: 0, y: 900 }, [hubKey(7)]: { x: 600, y: -100 } };

  it("nada mudou: devolve o mesmo objeto", () => {
    const l = lay();
    expect(relocateSwitchMoves(pos, ix(l), l.groups, l.hosts)).toBe(pos);
  });

  it("mapa salvo antes dos switches: quem caiu num switch perde a posição (o automático põe a bolha nova)", () => {
    const l = lay();
    const out = relocateSwitchMoves(pos, null, l.groups, l.hosts);
    expect(out[1]).toBeUndefined();
    expect(out[2]).toBeUndefined();
    expect(out[4]).toBeUndefined();
    expect(out[3]).toEqual(pos[3]);
    expect(out[hubKey(7)]).toEqual(pos[hubKey(7)]);
  });

  it("entrou num switch que já existia: vai para perto dos outros dele", () => {
    const before = { 1: "7@sw:50", 2: "7@sw:50", 3: "7", 4: "8@sw:60" };
    const l = lay(hosts.map((h) => (h.id === 3 ? { ...h, switchPort: at(50) } : h)));
    const out = relocateSwitchMoves(pos, before, l.groups, l.hosts);
    expect(out[3]).not.toEqual(pos[3]);
    expect(Math.hypot(out[3].x - 550, out[3].y)).toBeLessThan(400);
    expect(out[1]).toEqual(pos[1]);
  });

  it("mudar entre grupos de setor é da pessoa: não mexe", () => {
    const l = mapLayout(groups.map((g) => ({ ...g, hostIds: g.hostIds.filter((id) => id !== 3) })).concat({ id: 9, name: "X", color: "#999", hostIds: [3] }), switches, hosts);
    const before = { ...ix(lay()), 3: "7" };
    expect(relocateSwitchMoves(pos, before, l.groups, l.hosts)).toBe(pos);
  });
});
