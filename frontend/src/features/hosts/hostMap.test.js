import { describe, expect, it } from "vitest";
import {
  GROUP_PAD, assignHost, autoLayout, hostMatches, sanitizePrefs, toggleId, bounds, fitView, gather, groupCircle, groupsByDepartment,
  loadMapState, sanitizeState, saveMapState, setMembers, storageKey, withDefaults, zoomAt,
} from "./hostMap";

const hosts = [
  { id: 1, department: "RH" }, { id: 2, department: "RH" }, { id: 3, department: "RH" },
  { id: 4, department: "GTI" }, { id: 5, department: "GTI" }, { id: 6, department: "Gabinete" },
];

const memoryStorage = () => {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
};

describe("autoLayout", () => {
  it("dá posição a todos os hosts, com a ORGAO na origem", () => {
    const pos = autoLayout(hosts, []);
    expect(pos.center).toEqual({ x: 0, y: 0 });
    for (const h of hosts) expect(Number.isFinite(pos[h.id].x)).toBe(true);
  });

  it("deixa os membros de um grupo mais perto entre si do que da ORGAO", () => {
    const pos = autoLayout(hosts, [{ id: "g", name: "RH", color: "#f00", hostIds: [1, 2, 3] }]);
    const c = groupCircle([pos[1], pos[2], pos[3]]);
    expect(Math.hypot(c.cx, c.cy)).toBeGreaterThan(c.r);
  });
});

describe("withDefaults", () => {
  it("mantém o que foi arrumado e completa o que falta", () => {
    const pos = withDefaults({ 1: { x: 999, y: 5 }, 2: { x: "x", y: 0 } }, hosts, []);
    expect(pos[1]).toEqual({ x: 999, y: 5 });
    expect(Number.isFinite(pos[2].x)).toBe(true);
    expect(pos.center).toEqual({ x: 0, y: 0 });
  });
});

describe("groupCircle", () => {
  it("envolve todos os membros com folga", () => {
    const pts = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 100, y: 150 }];
    const c = groupCircle(pts);
    for (const p of pts) expect(Math.hypot(p.x - c.cx, p.y - c.cy)).toBeLessThanOrEqual(c.r - GROUP_PAD + 0.001);
  });
  it("grupo sem membros não tem círculo", () => {
    expect(groupCircle([])).toBeNull();
  });
});

describe("gather", () => {
  it("junta os hosts longe da ORGAO", () => {
    const out = gather([1, 2], { center: { x: 0, y: 0 }, 1: { x: -10, y: 0 }, 2: { x: 10, y: 0 } });
    const c = groupCircle([out[1], out[2]]);
    expect(Math.hypot(c.cx, c.cy)).toBeGreaterThan(c.r);
  });
});

describe("grupos", () => {
  const groups = [{ id: "a", name: "A", color: "#000", hostIds: [1, 2] }, { id: "b", name: "B", color: "#111", hostIds: [3] }];

  it("um host fica em um grupo só", () => {
    const next = assignHost(groups, 1, "b");
    expect(next[0].hostIds).toEqual([2]);
    expect(next[1].hostIds).toEqual([3, 1]);
    expect(assignHost(groups, 1, null).flatMap((g) => g.hostIds)).not.toContain(1);
  });

  it("definir membros tira os hosts dos outros grupos", () => {
    const next = setMembers(groups, "b", [2, 3]);
    expect(next[0].hostIds).toEqual([1]);
    expect(next[1].hostIds).toEqual([2, 3]);
  });

  it("agrupar por setor cria só setores com 2+ hosts soltos e não repete nome", () => {
    const next = groupsByDepartment(hosts, [{ id: "x", name: "gti", color: "#000", hostIds: [] }], ["#1", "#2"]);
    expect(next.map((g) => g.name)).toEqual(["gti", "RH"]);
    expect(next[1].hostIds).toEqual([1, 2, 3]);
  });
});

describe("vista", () => {
  it("zoom mantém parado o ponto do cursor", () => {
    const v = { x: 100, y: 50, k: 1 };
    const z = zoomAt(v, 300, 200, 2);
    expect((300 - v.x) / v.k).toBeCloseTo((300 - z.x) / z.k);
    expect((200 - v.y) / v.k).toBeCloseTo((200 - z.y) / z.k);
  });

  it("zoom respeita os limites", () => {
    expect(zoomAt({ x: 0, y: 0, k: 1 }, 0, 0, 100).k).toBe(2.5);
    expect(zoomAt({ x: 0, y: 0, k: 1 }, 0, 0, 0.001).k).toBe(0.25);
  });

  it("enquadrar coloca tudo dentro da tela", () => {
    const box = bounds({ center: { x: 0, y: 0 }, 1: { x: 800, y: 600 } });
    const v = fitView(box, 1000, 700);
    expect(box.minX * v.k + v.x).toBeGreaterThanOrEqual(0);
    expect(box.maxX * v.k + v.x).toBeLessThanOrEqual(1000);
    expect(box.maxY * v.k + v.y).toBeLessThanOrEqual(700);
  });
});

describe("salvar no navegador", () => {
  it("guarda por usuário e lê de volta", () => {
    const s = memoryStorage();
    const state = { positions: { 1: { x: 1, y: 2 } }, groups: [{ id: "a", name: "RH", color: "#f00", hostIds: [1] }], view: { x: 0, y: 0, k: 1 }, prefs: { layout: "dynamic", mode: "list" } };
    saveMapState(7, state, s);
    expect(loadMapState(7, s)).toEqual(state);
    expect(loadMapState(8, s)).toBeNull();
    expect(storageKey(7)).not.toBe(storageKey(8));
  });

  it("ignora conteúdo estragado sem quebrar", () => {
    const s = memoryStorage();
    s.setItem(storageKey(1), "{não é json");
    expect(loadMapState(1, s)).toBeNull();
    const throwing = { getItem: () => { throw new Error("bloqueado"); }, setItem: () => { throw new Error("cheio"); } };
    expect(loadMapState(1, throwing)).toBeNull();
    expect(saveMapState(1, {}, throwing)).toBe(false);
  });

  it("limpa dados inválidos e repetição de host entre grupos", () => {
    const out = sanitizeState({
      positions: { 1: { x: 1, y: 1 }, 2: { x: null, y: 1 } },
      groups: [{ id: "a", name: "A", color: "#0", hostIds: [1, 2] }, { id: "b", name: "B", color: "#1", hostIds: [2, 3, "4"] }, { name: "sem id" }],
      view: { x: 0, y: 0, k: 99 },
    });
    expect(out.positions).toEqual({ 1: { x: 1, y: 1 } });
    expect(out.groups.map((g) => g.hostIds)).toEqual([[1, 2], [3]]);
    expect(out.view.k).toBe(2.5);
  });
});

describe("busca de computadores", () => {
  const rh = { hostname: "ORGAO-RH-01", ip: "10.20.3.14", user: "carla", department: "Recursos Humanos", nucleo: "NIR" };
  const fin = { hostname: "ORGAO-FIN-01", ip: "10.20.4.10", user: "lucas", department: "Financeiro", nucleo: "NSS" };

  it("acha pelo pedaço do hostname, sem diferenciar maiúsculas", () => {
    expect(hostMatches(rh, "rh")).toBe(true);
    expect(hostMatches(fin, "rh")).toBe(false);
  });

  it("todas as palavras precisam aparecer; acento não importa", () => {
    expect(hostMatches(rh, "rh nir")).toBe(true);
    expect(hostMatches(rh, "rh nss")).toBe(false);
    expect(hostMatches(fin, "financeíro")).toBe(true);
    expect(hostMatches(fin, "  ")).toBe(true);
  });
});

describe("seleção e preferências", () => {
  it("shift alterna o computador na seleção", () => {
    expect(toggleId([1, 2], 3)).toEqual([1, 2, 3]);
    expect(toggleId([1, 2, 3], 2)).toEqual([1, 3]);
  });

  it("preferência desconhecida volta ao padrão", () => {
    expect(sanitizePrefs({ layout: "x", mode: "list" })).toEqual({ layout: "standard", mode: "list" });
    expect(sanitizePrefs(undefined)).toEqual({ layout: "standard", mode: "map" });
  });
});
