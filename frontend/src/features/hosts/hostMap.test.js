import { describe, expect, it } from "vitest";
import {
  GROUP_PAD, NO_FILTERS, autoLayout, groupHub, groupNetworkId, hubKey, netKey, ringSlots, filtersOn, hostMatches, hostPasses, nextMatch, sanitizePrefs, toggleId, bounds, fitView, gather, groupCircle, groupsFromServer, hostnamesOf,
  loadMapState, sanitizeState, saveMapState, storageKey, withDefaults, zoomAt,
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

describe("bolhas dos grupos", () => {
  it("cada grupo ganha uma bolha, com os computadores em volta dela", () => {
    const pos = autoLayout(hosts, [{ id: 7, name: "RH", color: "#f00", hostIds: [1, 2, 3] }]);
    const hub = pos[hubKey(7)];
    expect(Number.isFinite(hub.x)).toBe(true);
    for (const id of [1, 2, 3]) expect(Math.round(Math.hypot(pos[id].x - hub.x, pos[id].y - hub.y))).toBe(140);
    expect(Math.hypot(hub.x, hub.y)).toBeGreaterThan(300);
  });

  it("grupo grande vira anéis sem cartões encostados", () => {
    const slots = ringSlots(38);
    expect(slots).toHaveLength(38);
    let min = Infinity;
    for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) min = Math.min(min, Math.hypot(slots[i].x - slots[j].x, slots[i].y - slots[j].y));
    expect(min).toBeGreaterThanOrEqual(130);
    expect(Math.max(...slots.map((s) => Math.hypot(s.x, s.y)))).toBeLessThan(600);
  });

  it("sem posição salva, a bolha fica no meio dos computadores (com um só, acima dele)", () => {
    const g = { id: 3, hostIds: [1, 2] };
    expect(groupHub(g, { [hubKey(3)]: { x: 5, y: 6 } })).toEqual({ x: 5, y: 6 });
    expect(groupHub(g, { 1: { x: 0, y: 0 }, 2: { x: 200, y: 100 } })).toEqual({ x: 100, y: 50 });
    expect(groupHub({ id: 4, hostIds: [1] }, { 1: { x: 10, y: 300 } })).toEqual({ x: 10, y: 160 });
    expect(groupHub({ id: 5, hostIds: [] }, {})).toBeNull();
  });

  it("withDefaults guarda a bolha arrumada e não inventa uma para computadores já arrumados", () => {
    const groups = [{ id: 1, hostIds: [1, 2] }, { id: 2, hostIds: [3] }];
    const pos = withDefaults({ [hubKey(1)]: { x: 1, y: 2 }, 3: { x: 50, y: 50 } }, hosts, groups);
    expect(pos[hubKey(1)]).toEqual({ x: 1, y: 2 });
    expect(pos[hubKey(2)]).toBeUndefined();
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

describe("grupos do banco", () => {
  const list = [{ id: 1, hostname: "ORG-ADM001" }, { id: 2, hostname: "gti-002" }, { id: 3, hostname: "PPD-01" }];

  it("liga os hostnames gravados aos computadores do Zabbix, sem diferenciar maiúsculas", () => {
    const groups = groupsFromServer([
      { id: 10, name: "ORG", color: "#111", prefix: "ORG", hostnames: ["ORG-ADM001", "ORG-SAIU999"] },
      { id: 11, name: "GTI", color: "#222", prefix: null, hostnames: ["GTI-002"] },
    ], list);
    expect(groups).toEqual([
      { id: 10, name: "ORG", color: "#111", prefix: "ORG", hostIds: [1] },
      { id: 11, name: "GTI", color: "#222", prefix: null, hostIds: [2] },
    ]);
    expect(groupsFromServer(undefined, list)).toEqual([]);
  });

  it("converte os ids marcados no mapa de volta em hostnames", () => {
    expect(hostnamesOf([3, 1, 99], list)).toEqual(["PPD-01", "ORG-ADM001"]);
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
    expect(zoomAt({ x: 0, y: 0, k: 1 }, 0, 0, 0.001).k).toBe(0.1);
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
    const state = { positions: { 1: { x: 1, y: 2 } }, groups: [{ id: "a", name: "RH", color: "#f00", hostIds: [1] }], view: { x: 0, y: 0, k: 1 }, prefs: { colorBy: "disk", collapsed: [3], tv: true, minimap: false } };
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
    expect(sanitizePrefs({ colorBy: "x", collapsed: [1, 1, "a", 2], tv: "sim" })).toEqual({ colorBy: "status", collapsed: [1, 2], tv: false, minimap: true });
    expect(sanitizePrefs(undefined)).toEqual({ colorBy: "status", collapsed: [], tv: false, minimap: true });
    // Preferências antigas (Padrão/Dinâmica, Mapa/Lista) são ignoradas
    expect(sanitizePrefs({ layout: "standard", mode: "list" })).toEqual({ colorBy: "status", collapsed: [], tv: false, minimap: true });
  });
});

describe("filtros rápidos", () => {
  const on = { id: 1, hostname: "ORG-ADM001", ip: "10.0.2.8", status: "online", user: null, department: "ORG" };
  const warn = { id: 2, hostname: "GTI-002", ip: "10.0.4.2", status: "warning", alert: "Disco quase cheio", department: "GTI" };
  const off = { id: 3, hostname: "GTI-003", ip: "10.0.4.3", status: "offline", department: "GTI" };
  const grp = { id: 7, name: "Sede", hostIds: [1] };
  const pass = (h, f, ctx = {}) => hostPasses(h, "", { ...NO_FILTERS, ...f }, ctx);

  it("sem filtro, todos passam; o texto continua valendo", () => {
    expect(filtersOn(NO_FILTERS)).toBe(false);
    expect([on, warn, off].every((h) => pass(h, {}))).toBe(true);
    expect(hostPasses(warn, "gti 002", NO_FILTERS)).toBe(true);
    expect(hostPasses(on, "gti", NO_FILTERS)).toBe(false);
  });

  it("status: online inclui quem está com alerta", () => {
    expect([on, warn, off].filter((h) => pass(h, { status: "online" })).map((h) => h.id)).toEqual([1, 2]);
    expect([on, warn, off].filter((h) => pass(h, { status: "offline" })).map((h) => h.id)).toEqual([3]);
    const old = { ...off, id: 4, stale: true };
    expect([on, off, old].filter((h) => pass(h, { status: "offline" })).map((h) => h.id)).toEqual([3]);
    expect([on, off, old].filter((h) => pass(h, { status: "stale" })).map((h) => h.id)).toEqual([4]);
    expect([on, off, old].filter((h) => pass(h, { status: "online" })).map((h) => h.id)).toEqual([1]);
  });

  it("manutenção, segurança e alerta usam os sinais do computador", () => {
    expect(pass(on, { maintenance: true }, { signals: { maintenance: { status: "ABERTA" }, open: [] } })).toBe(true);
    expect(pass(on, { maintenance: true }, { signals: { maintenance: null, open: [] } })).toBe(false);
    expect(pass(on, { security: true }, { signals: { open: [{}] } })).toBe(true);
    expect(pass(on, { security: true }, { signals: { open: [] } })).toBe(false);
    expect(pass(warn, { alert: true })).toBe(true);
    expect(pass(on, { alert: true })).toBe(false);
  });

  it("grupo: um grupo, sem grupo ou todos", () => {
    expect(filtersOn({ ...NO_FILTERS, group: "7" })).toBe(true);
    expect(pass(on, { group: "7" }, { group: grp })).toBe(true);
    expect(pass(warn, { group: "7" }, { group: null })).toBe(false);
    expect(pass(warn, { group: "none" }, { group: null })).toBe(true);
    expect(pass(on, { group: "none" }, { group: grp })).toBe(false);
  });

  it("Enter vai para o próximo resultado e volta ao primeiro no fim", () => {
    expect(nextMatch([4, 8, 9], null)).toBe(4);
    expect(nextMatch([4, 8, 9], 8)).toBe(9);
    expect(nextMatch([4, 8, 9], 9)).toBe(4);
    expect(nextMatch([4, 8, 9], 99)).toBe(4);
    expect(nextMatch([], 4)).toBeNull();
  });
});

describe("redes (bolhas separadas por faixa de IP)", () => {
  const list = [
    { id: 1, hostname: "A1", networkId: null }, { id: 2, hostname: "A2", networkId: null },
    { id: 3, hostname: "B1", networkId: 9 }, { id: 4, hostname: "B2", networkId: 9 }, { id: 5, hostname: "B3", networkId: 9 },
    { id: 6, hostname: "SOLTO", networkId: 9 },
  ];
  const groups = [{ id: 1, hostIds: [1, 2] }, { id: 2, hostIds: [3, 4, 5] }];
  const nets = [{ id: 9, name: "Anexo" }];

  it("o grupo é da rede da maioria dos computadores", () => {
    const byId = new Map(list.map((h) => [h.id, h]));
    expect(groupNetworkId({ id: 7, hostIds: [1, 3, 4] }, byId)).toBe(9);
    expect(groupNetworkId({ id: 7, hostIds: [1, 2, 3] }, byId)).toBeNull();
    expect(groupNetworkId({ id: 7, hostIds: [] }, byId)).toBeNull();
  });

  it("cada rede ganha uma bolha longe da ORGAO, com os grupos e computadores dela em volta", () => {
    const pos = autoLayout(list, groups, nets);
    const net = pos[netKey(9)];
    const d = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
    expect(d(net, pos.center)).toBeGreaterThan(500);
    expect(d(pos[hubKey(2)], net)).toBeLessThan(d(pos[hubKey(2)], pos.center));
    expect(d(pos[6], net)).toBeLessThan(d(pos[6], pos.center));
    expect(d(pos[hubKey(1)], pos.center)).toBeLessThan(d(pos[hubKey(1)], net));
  });

  it("sem redes, a disposição é a mesma de antes", () => {
    expect(autoLayout(list, groups, [])).toEqual(autoLayout(list, groups));
    expect(autoLayout(list, groups)[netKey(9)]).toBeUndefined();
  });

  it("withDefaults guarda a bolha da rede arrumada e cria a que falta", () => {
    const pos = withDefaults({ [netKey(9)]: { x: 7, y: 8 } }, list, groups, [...nets, { id: 10, name: "Outra" }]);
    expect(pos[netKey(9)]).toEqual({ x: 7, y: 8 });
    expect(Number.isFinite(pos[netKey(10)].x)).toBe(true);
  });
});
